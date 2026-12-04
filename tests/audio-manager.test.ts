import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@nanostores/persistent', async () => {
  const {atom} = await import('nanostores');
  return {persistentAtom: (_key: string, value: unknown) => atom(value)};
});
vi.mock('../src/lib/config', () => ({apiUrl: (path: string) => `/${path}`}));
vi.mock('../src/lib/tuning-sound', () => ({getTuningSound: () => ({start() {}, stop() {}, tuneIn() {}})}));

class FakeAudio extends EventTarget {
  static instance: FakeAudio;
  src = ''; loop = false; paused = true; ended = false; duration = 100; currentTime = 0;
  // A healthy stream unless a test says otherwise: plenty downloaded ahead.
  readyState = 4; bufferedSeconds = Infinity;
  get buffered() {
    const end = this.currentTime + this.bufferedSeconds;
    return {length: 1, start: () => 0, end: () => end};
  }
  play = vi.fn(async () => {
    this.paused = false;
    this.dispatchEvent(new Event('playing'));
  });
  pause = vi.fn(() => { this.paused = true; this.dispatchEvent(new Event('pause')); });
  load() {}
  setAttribute() {}
  removeAttribute(name: string) { if (name === 'src') this.src = ''; }
  constructor() { super(); FakeAudio.instance = this; }
}
const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => {resolve = r;});
  return {promise, resolve};
};
const response = (body: unknown) => Response.json(body);
const track = (id: string) => ({identifier: id, title: id, filename: `${id}.mp3`});
let manager: import('../src/lib/audio-manager').AudioManager;
let player: typeof import('../src/stores/player');
let queue: typeof import('../src/stores/queue');
let filters: typeof import('../src/stores/filters');

beforeEach(async () => {
  vi.resetModules(); vi.useFakeTimers();
  vi.stubGlobal('window', {});
  vi.stubGlobal('navigator', {userAgent: 'iPhone', maxTouchPoints: 1});
  vi.stubGlobal('document', {querySelector: vi.fn(() => null), body: {append: vi.fn()}});
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('fetch', vi.fn(async () => response({items: []})));
  player = await import('../src/stores/player');
  queue = await import('../src/stores/queue');
  filters = await import('../src/stores/filters');
  // The radio starts off; these tests are about it once it's on.
  expect(player.$isPoweredOn.get()).toBe(false);
  player.powerOn();
  const {AudioManager} = await import('../src/lib/audio-manager');
  manager = new AudioManager();
});
afterEach(() => { manager.pause(); vi.useRealTimers(); vi.unstubAllGlobals(); });

it('starts the first fetched recording on one gesture, without priming pausing it', async () => {
  vi.mocked(fetch).mockImplementation(async url => String(url).includes('metadata')
    ? response({title: 'A', audioFiles: [{name: 'a.mp3'}]})
    : response({items: [{identifier: 'a', title: 'A'}]}));
  await manager.toggle();
  expect(player.$currentTrack.get()?.identifier).toBe('a');
  expect(player.$isPlaying.get()).toBe(true);
  expect(FakeAudio.instance.paused).toBe(false);
  expect(FakeAudio.instance.loop).toBe(false);
});

it('plays a prepared track immediately and ignores late priming completion', async () => {
  const prime = deferred<void>();
  FakeAudio.instance.play.mockImplementationOnce(() => prime.promise);
  queue.addToQueue([track('ready')]);
  await manager.toggle();
  prime.resolve();
  await Promise.resolve();
  expect(player.$isPlaying.get()).toBe(true);
  expect(FakeAudio.instance.paused).toBe(false);
});

it('starts on the first metadata response, without waiting for a slow one', async () => {
  const slow = deferred<Response>();
  vi.mocked(fetch).mockImplementation(async url => {
    if (String(url).includes('metadata/slow')) return slow.promise;
    if (String(url).includes('metadata/fast')) return response({audioFiles: [{name: 'fast.mp3'}]});
    return response({items: [track('slow'), track('fast')]});
  });
  const starting = manager.toggle();
  await vi.advanceTimersByTimeAsync(0);
  expect(player.$currentTrack.get()?.identifier).toBe('fast');
  expect(player.$isPlaying.get()).toBe(true);
  slow.resolve(response({audioFiles: []}));
  await starting;
});

it('discards old search responses after changing stations', async () => {
  const old = deferred<Response>();
  vi.mocked(fetch).mockReturnValueOnce(old.promise);
  const pending = manager.fetchMoreTracks();
  filters.$location.set('Antarctica');
  old.resolve(response({items: [track('stale')]}));
  await pending;
  expect(queue.$queue.get()).toEqual([]);
  expect(player.$currentTrack.get()).toBeNull();
});

it('does not resume when a pending request completes after power off', async () => {
  const old = deferred<Response>();
  vi.mocked(fetch).mockReturnValueOnce(old.promise);
  const pending = manager.toggle();
  player.powerOff();
  old.resolve(response({items: [track('stale')]}));
  await pending;
  expect(player.$isPlaying.get()).toBe(false);
  expect(player.$isLoading.get()).toBe(false);
  expect(queue.$queue.get()).toEqual([]);
  expect(FakeAudio.instance.src).toBe('');
});

it('a second click cancels loading and late results do not autoplay', async () => {
  const pendingSearch = deferred<Response>();
  vi.mocked(fetch).mockReturnValueOnce(pendingSearch.promise).mockResolvedValue(response({audioFiles: [{name:'a.mp3'}]}));
  const starting = manager.toggle();
  await manager.toggle();
  pendingSearch.resolve(response({items: [track('a')]}));
  await starting;
  expect(player.$isPlaying.get()).toBe(false);
  expect(player.$isLoading.get()).toBe(false);
  expect(FakeAudio.instance.paused).toBe(true);
});

it('resumes the current recording without replacing it with silence', async () => {
  queue.addToQueue([track('a')]);
  await manager.toggle();
  manager.pause();
  const src = FakeAudio.instance.src;
  await manager.toggle();
  expect(FakeAudio.instance.src).toBe(src);
  expect(player.$isPlaying.get()).toBe(true);
});

it('does not autoplay a station selection before the first play gesture', async () => {
  filters.$location.set('Antarctica');
  vi.mocked(fetch).mockResolvedValue(response({items: [{...track('penguin'), soundcloudId: 123}]}));
  await vi.advanceTimersByTimeAsync(250);
  expect(queue.$queue.get()).toHaveLength(1);
  expect(FakeAudio.instance.play).not.toHaveBeenCalled();
});

it('reports empty stations instead of silently dropping the selected region', async () => {
  filters.$location.set('Asia');
  await manager.toggle();
  expect(player.$playbackError.get()).toMatch(/No recordings match/);
  expect(player.$isLoading.get()).toBe(false);
  expect(vi.mocked(fetch).mock.calls.every(([url]) => String(url).includes('location=Asia'))).toBe(true);
});

it('leaves era matching to the API and shows the broadcast year, not the upload year', async () => {
  filters.$era.set('1930-1939');
  const urls: string[] = [];
  vi.mocked(fetch).mockImplementation(async url => {
    urls.push(String(url));
    return String(url).includes('metadata')
      ? response({date: '2015', audioFiles: [{name: 'show.mp3'}]})
      : response({items: [{...track('show'), date: '1938', shortEpisodes: true}]});
  });
  await manager.toggle();
  expect(urls.find(u => u.includes('api/search'))).toContain('era=1930-1939');
  expect(urls.find(u => u.includes('metadata'))).toContain('?short=1');
  expect(player.$currentTrack.get()).toMatchObject({identifier: 'show', date: '1938'});
});

it('keeps tuning after repeated failures, pausing between tries instead of skipping forever', async () => {
  queue.addToQueue(['a','b','c','d','e'].map(track));
  FakeAudio.instance.play.mockImplementation(async () => {throw new DOMException('failed','NotSupportedError');});
  await manager.toggle();
  await vi.advanceTimersByTimeAsync(0);
  expect(player.$playbackError.get()).toBeNull();     // no error, just static
  expect(player.$isLoading.get()).toBe(true);
  const tries = FakeAudio.instance.play.mock.calls.length;
  expect(tries).toBeLessThanOrEqual(6);                  // bounded burst...
  await vi.advanceTimersByTimeAsync(2100);
  expect(FakeAudio.instance.play.mock.calls.length).toBeGreaterThan(tries); // ...then it tries again
});

it('deduplicates the error event and rejection from the same play attempt', async () => {
  queue.addToQueue(['a','b','c'].map(track));
  FakeAudio.instance.play.mockImplementationOnce(async () => {}) // priming
    .mockImplementationOnce(async () => {
      FakeAudio.instance.dispatchEvent(new Event('error'));
      throw new DOMException('failed','NotSupportedError');
    });
  await manager.toggle();
  await vi.advanceTimersByTimeAsync(0);
  expect(player.$currentTrack.get()?.identifier).toBe('b');
});

it('ignores metadata that arrives after retuning, even when fetch ignores abort', async () => {
  const old = deferred<Response>();
  vi.mocked(fetch).mockImplementation(async url => String(url).includes('metadata') ? old.promise : response({items:[track('old')]}));
  const pending = manager.toggle();
  await vi.advanceTimersByTimeAsync(0);
  filters.$location.set('Antarctica');
  old.resolve(response({audioFiles:[{name:'old.mp3'}]}));
  await pending;
  expect(queue.$queue.get()).toEqual([]);
  expect(player.$currentTrack.get()).toBeNull();
});

it('keeps user-blocked audio loaded for the next gesture', async () => {
  queue.addToQueue([track('a')]);
  FakeAudio.instance.play.mockImplementationOnce(async () => {})
    .mockRejectedValueOnce(new DOMException('gesture required','NotAllowedError'));
  await manager.toggle();
  expect(player.$isPaused.get()).toBe(true);
  expect(player.$currentTrack.get()?.identifier).toBe('a');
  await manager.toggle();
  expect(player.$isPlaying.get()).toBe(true);
});

it('keeps gesture-priming audio alive while the initial search is pending', async () => {
  const search = deferred<Response>();
  vi.mocked(fetch).mockReturnValue(search.promise);
  const starting = manager.toggle();
  expect(FakeAudio.instance.pause).not.toHaveBeenCalled();
  search.resolve(response({items:[]}));
  await starting;
});

it('reuses the layout audio element so page navigation can preserve playback', async () => {
  const audio = FakeAudio.instance;
  Object.assign(audio, {isConnected: true});
  vi.mocked(document.querySelector).mockReturnValue(audio as unknown as Element);
  vi.mocked(document.body.append).mockClear();
  const {AudioManager} = await import('../src/lib/audio-manager');
  new AudioManager();
  expect(FakeAudio.instance).toBe(audio);
  expect(document.body.append).not.toHaveBeenCalled();
});

describe('favourites', () => {
  let favs: typeof import('../src/stores/favourites');
  const fav = (id: string, extra: Record<string, unknown> = {}) => ({
    identifier: id, filename: `${id}.mp3`, title: `Show ${id}`, regions: ['europe'], genres: ['hiphop'], date: '1994', ...extra,
  });
  beforeEach(async () => { favs = await import('../src/stores/favourites'); });

  it('hearts the playing broadcast with its station, region and genre, and unhearts it', async () => {
    vi.mocked(fetch).mockImplementation(async url => String(url).includes('metadata')
      ? response({title: 'A', audioFiles: [{name: 'a.mp3'}]})
      : response({items: [{identifier: 'a', title: 'A', date: '1994', station: 'Kiss FM', regions: ['europe'], genres: ['hiphop']}]}));
    await manager.toggle();
    favs.toggleFavourite(player.$currentTrack.get());
    expect(favs.$favourites.get()[0]).toMatchObject({identifier: 'a', filename: 'a.mp3', station: 'Kiss FM', regions: ['europe'], genres: ['hiphop'], date: '1994'});
    expect(favs.isFavourite(player.$currentTrack.get())).toBe(true);
    favs.toggleFavourite(player.$currentTrack.get());
    expect(favs.$favourites.get()).toEqual([]);
  });

  it('adds favourites dropped in the inbox once, and not again after they are removed', async () => {
    favs.$favourites.set([]);
    vi.mocked(fetch).mockImplementation(async () => response([fav('wake-up-1994')]));
    vi.stubGlobal('location', {hostname: 'anamnesis.fm'});
    expect(await favs.checkFavouritesInbox()).toBe(0); // never on the public site
    expect(fetch).not.toHaveBeenCalled();
    vi.stubGlobal('location', {hostname: 'localhost'});
    expect(await favs.checkFavouritesInbox()).toBe(1);
    expect(favs.$favourites.get().map(f => f.identifier)).toEqual(['wake-up-1994']);
    favs.removeFavourite(fav('wake-up-1994'));
    expect(await favs.checkFavouritesInbox()).toBe(0);
    expect(favs.$favourites.get()).toEqual([]);
    vi.mocked(fetch).mockImplementation(async () => new Response('', {status: 404}));
    expect(await favs.checkFavouritesInbox()).toBe(0);
    vi.unstubAllGlobals();
  });

  it('finds favourites by dials and by search text', () => {
    favs.$favourites.set([fav('a', {station: 'Kiss FM'}), fav('b', {regions: ['north-america'], genres: ['rock'], date: '1977'}), fav('c', {date: undefined})] as never);
    expect(favs.matchFavourites('1990-1999', 'Europe', 'hiphop').map(f => f.identifier)).toEqual(['a']);
    expect(favs.matchFavourites(null, 'North America', null).map(f => f.identifier)).toEqual(['b']);
    // A favourite with no known year only plays under ALL eras.
    expect(favs.matchFavourites(null, null, 'hiphop').map(f => f.identifier)).toEqual(['a', 'c']);
    expect(favs.matchFavourites(null, null, null, 'kiss').map(f => f.identifier)).toEqual(['a']);
  });

  it('plays a tapped favourite after the broadcast playing now drifts into static', async () => {
    vi.mocked(fetch).mockImplementation(async url => String(url).includes('metadata')
      ? response({title: 'A', audioFiles: [{name: 'a.mp3'}]})
      : response({items: [{identifier: 'a', title: 'A', station: 'One'}]}));
    await manager.toggle();
    expect(player.$currentTrack.get()?.identifier).toBe('a');
    const tapping = manager.playFavourite(fav('wake-up-1994') as never);
    expect(player.$isLoading.get()).toBe(true); // says TUNING straight away
    expect(player.$currentTrack.get()?.identifier).toBe('a'); // still fading out
    await vi.advanceTimersByTimeAsync(3000);
    await tapping;
    expect(player.$currentTrack.get()?.identifier).toBe('wake-up-1994');
  });

  it("turns the dials and globe to the favourite's region, genre and decade, without retuning", async () => {
    const favourites = await import('../src/stores/favourites');
    void favourites;
    filters.$location.set('Asia');
    await vi.advanceTimersByTimeAsync(300);
    vi.mocked(fetch).mockClear();
    await manager.playFavourite({...fav('wake-up-1994'), date: '1994-11-18', regions: ['north-america'], genres: ['hiphop']} as never);
    expect(filters.$location.get()).toBe('North America');
    expect(filters.$genre.get()).toBe('hiphop');
    expect(filters.$era.get()).toBe('1990-1999');
    expect(player.$currentTrack.get()?.identifier).toBe('wake-up-1994'); // the dials moving didn't retune it away
    await vi.advanceTimersByTimeAsync(3000);
    expect(player.$currentTrack.get()?.identifier).toBe('wake-up-1994');
    // ...and what comes next is looked for under the new dials.
    const search = vi.mocked(fetch).mock.calls.map(([u]) => String(u)).find(u => u.includes('api/search'));
    expect(search).toMatch(/location=North\+America/);
  });

  it('a shared broadcast waits for play, then plays first', async () => {
    const favourites = await import('../src/stores/favourites');
    favourites.$sharedBroadcast.set(fav('shared-one') as never);
    expect(FakeAudio.instance.play).not.toHaveBeenCalled();
    await manager.toggle();
    expect(player.$currentTrack.get()?.identifier).toBe('shared-one');
    expect(favourites.$sharedBroadcast.get()).toBeNull();
  });
});

it('stops tuning when the only recordings under the dials have no whole broadcast to play', async () => {
  vi.mocked(fetch).mockImplementation(async url => {
    if (String(url).includes('metadata')) return response({audioFiles: []}); // only short pieces
    return response({items: [track('songs-only')]});
  });
  void manager.toggle();
  await vi.advanceTimersByTimeAsync(30000); // a few more searches first, in case the next finds one
  expect(player.$isLoading.get()).toBe(false);
  expect(player.$playbackError.get()).toMatch(/No recordings match/);
});

it('looks through the whole search when the first dozen are all clips', async () => {
  vi.mocked(fetch).mockImplementation(async url => {
    if (String(url).includes('metadata/the-one')) return response({audioFiles: [{name: 'show.mp3', duration: '1800'}]});
    if (String(url).includes('metadata')) return response({audioFiles: []});
    return response({items: [...Array.from({length: 30}, (_, i) => track(`clip-${i}`)), track('the-one')]});
  });
  vi.spyOn(Math, 'random').mockReturnValue(0.999); // shuffle leaves 'the-one' near the end
  void manager.toggle();
  await vi.advanceTimersByTimeAsync(500);
  vi.mocked(Math.random).mockRestore();
  expect(player.$currentTrack.get()?.identifier).toBe('the-one');
});

it('keeps looking when a search turns up only clips, and plays the whole broadcast the next one finds', async () => {
  let searches = 0;
  vi.mocked(fetch).mockImplementation(async url => {
    if (String(url).includes('metadata/clip')) return response({audioFiles: []});
    if (String(url).includes('metadata')) return response({audioFiles: [{name: 'show.mp3', duration: '1800'}]});
    return response({items: [track(++searches === 1 ? 'clip' : 'whole-show')]});
  });
  void manager.toggle();
  await vi.advanceTimersByTimeAsync(2000);
  expect(player.$currentTrack.get()?.identifier).toBe('whole-show');
  expect(player.$playbackError.get()).toBeNull();
});

it('plays a broadcast stored in parts one after another, as one broadcast', async () => {
  vi.mocked(fetch).mockImplementation(async url => {
    if (String(url).includes('metadata')) return response({audioFiles: [], parts: [
      {name: '01-Introduction.mp3', duration: '600'}, {name: '02-Autumn Leaves.mp3', duration: '900'},
    ]});
    return response({items: [track('jazz-fest')]});
  });
  await manager.toggle();
  await vi.advanceTimersByTimeAsync(0);
  expect(player.$currentTrack.get()?.identifier).toBe('jazz-fest');
  expect(player.$currentTrack.get()?.duration).toBe('1500');
  expect(FakeAudio.instance.src).toContain('01-Introduction.mp3');
  FakeAudio.instance.ended = true;
  FakeAudio.instance.dispatchEvent(new Event('ended'));
  await vi.advanceTimersByTimeAsync(0);
  expect(player.$currentTrack.get()?.identifier).toBe('jazz-fest');
  expect(FakeAudio.instance.src).toContain('02-Autumn%20Leaves.mp3');
  expect(player.$isLoading.get()).toBe(false);
});

it('never plays a broadcast that does not fit the dials, even one already queued', async () => {
  filters.$location.set('South America');
  filters.$era.set('1990-1999');
  const nyc = {...track('forty-deuce'), date: '2009', regions: ['north-america'], station: 'East Village Radio'};
  const brazil = {...track('voz-do-brasil'), date: '1995', regions: ['south-america']};
  expect(manager.fitsDials(nyc)).toBe(false);
  expect(manager.fitsDials(brazil)).toBe(true);
  expect(manager.fitsDials({...brazil, date: '2009'})).toBe(false);
  expect(manager.fitsDials({...brazil, date: undefined})).toBe(true);
});

it('keeps tuning through a failed archive search and plays once it answers', async () => {
  let calls = 0;
  vi.mocked(fetch).mockImplementation(async url => {
    if (String(url).includes('metadata')) return response({audioFiles: [{name: 'a.mp3'}]});
    if (++calls === 1) return new Response('busy', {status: 500});
    return response({items: [track('a')]});
  });
  const starting = manager.toggle();
  await vi.advanceTimersByTimeAsync(0);
  expect(player.$playbackError.get()).toBeNull();
  expect(player.$isLoading.get()).toBe(true);
  await vi.advanceTimersByTimeAsync(1600);
  await starting;
  expect(player.$currentTrack.get()?.identifier).toBe('a');
  expect(player.$playbackError.get()).toBeNull();
});

it('never says the archive is unreachable: it keeps tuning until archive.org answers', async () => {
  let up = false;
  vi.mocked(fetch).mockImplementation(async url => {
    if (!up) return new Response('busy', {status: 500});
    if (String(url).includes('metadata')) return response({audioFiles: [{name: 'a.mp3'}]});
    return response({items: [track('a')]});
  });
  void manager.toggle();
  await vi.advanceTimersByTimeAsync(60000);
  expect(player.$playbackError.get()).toBeNull();
  expect(player.$isLoading.get()).toBe(true);
  up = true;
  await vi.advanceTimersByTimeAsync(21000);
  expect(player.$currentTrack.get()?.identifier).toBe('a');
  expect(player.$playbackError.get()).toBeNull();
});

it("keeps tuning, not 'no recordings match', when recordings are offered but none will load", async () => {
  let metadataUp = false;
  vi.mocked(fetch).mockImplementation(async url => {
    if (String(url).includes('metadata')) return metadataUp ? response({audioFiles: [{name: 'b.mp3'}]}) : new Response('busy', {status: 503});
    return response({items: [track(metadataUp ? 'b' : 'a')]});
  });
  void manager.toggle();
  await vi.advanceTimersByTimeAsync(5000);
  expect(player.$playbackError.get()).toBeNull();
  metadataUp = true;
  await vi.advanceTimersByTimeAsync(20000);
  expect(player.$currentTrack.get()?.identifier).toBe('b');
});

it('plays a recording from outside archive.org straight through the proxy, with no metadata lookup', async () => {
  vi.mocked(fetch).mockImplementation(async () => response({items: [{
    identifier: 'x-mtia-1966-05-22', title: 'Music Time in Africa, 22 May 1966', station: 'Music Time in Africa (Voice of America)',
    date: '1966', regions: ['africa'], genres: ['world'], audioUrl: 'https://fly.storage.tigris.dev/sark/audio/1.mp3', seconds: 1850,
  }]}));
  await manager.toggle();
  expect(player.$currentTrack.get()).toMatchObject({identifier: 'x-mtia-1966-05-22', audioUrl: 'https://fly.storage.tigris.dev/sark/audio/1.mp3'});
  expect(FakeAudio.instance.src).toBe(`/api/external?u=${encodeURIComponent('https://fly.storage.tigris.dev/sark/audio/1.mp3')}`);
  expect(vi.mocked(fetch).mock.calls.some(([url]) => String(url).includes('api/metadata'))).toBe(false);
});

it('keeps the audio session open between broadcasts so a locked phone carries on', async () => {
  const next = deferred<Response>();
  vi.mocked(fetch).mockImplementation(async url => String(url).includes('metadata')
    ? response({audioFiles: [{name: 'b.mp3'}]})
    : next.promise);
  queue.addToQueue([track('a')]);
  await manager.toggle();
  expect(player.$currentTrack.get()?.identifier).toBe('a');
  // The broadcast ends and nothing is queued yet: hold the session with silence, never pause.
  FakeAudio.instance.pause.mockClear();
  FakeAudio.instance.ended = true;
  FakeAudio.instance.dispatchEvent(new Event('ended'));
  await vi.advanceTimersByTimeAsync(0);
  expect(FakeAudio.instance.pause).not.toHaveBeenCalled();
  expect(FakeAudio.instance.loop).toBe(true);
  expect(FakeAudio.instance.paused).toBe(false);
  // The next broadcast then starts on the same element.
  next.resolve(response({items: [{identifier: 'b', title: 'B'}]}));
  await vi.advanceTimersByTimeAsync(0);
  expect(player.$currentTrack.get()?.identifier).toBe('b');
  expect(FakeAudio.instance.loop).toBe(false);
});

it('starts each broadcast somewhere in its first ten minutes', async () => {
  const {startOffset} = await import('../src/lib/audio-manager');
  expect(startOffset(3600, () => 0)).toBe(0);
  expect(startOffset(3600, () => 0.999)).toBeLessThan(600);
  expect(startOffset(3600, () => 0.5)).toBe(300);
  expect(startOffset(1200, () => 0.999)).toBeLessThan(480); // short ones keep most of their length
  expect(startOffset(Number.NaN, () => 0.5)).toBe(0);
  vi.mocked(fetch).mockImplementation(async url => String(url).includes('metadata')
    ? response({title: 'A', audioFiles: [{name: 'a.mp3'}]})
    : response({items: [{identifier: 'a', title: 'A'}]}));
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  await manager.toggle();
  FakeAudio.instance.duration = 3600;
  FakeAudio.instance.dispatchEvent(new Event('loadedmetadata'));
  expect(FakeAudio.instance.currentTime).toBe(300);
  // Only once per broadcast: a later metadata event (e.g. after a stall) doesn't jump again.
  FakeAudio.instance.currentTime = 1000;
  FakeAudio.instance.dispatchEvent(new Event('loadedmetadata'));
  expect(FakeAudio.instance.currentTime).toBe(1000);
  vi.mocked(Math.random).mockRestore();
});

it('tunes in differently each time, always ending at full, clear sound', async () => {
  const {tuneInCurves} = await import('../src/lib/audio-manager');
  let seed = 1;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const a = tuneInCurves(1.5, 24000, random);
  const b = tuneInCurves(1.5, 24000, random);
  for (const c of [a, b]) {
    expect(c.gain.at(-1)).toBe(1);
    expect(c.frequency.at(-1)).toBe(24000);
    expect(c.gain[0]).toBeLessThan(0.2);
    expect(c.frequency[0]).toBeLessThan(1500);
    expect([...c.gain].every(v => v >= 0 && v <= 1)).toBe(true);
  }
  expect([...a.gain]).not.toEqual([...b.gain]);
});

it('fades the station out into static before skipping to the next one', async () => {
  vi.mocked(fetch).mockImplementation(async url => String(url).includes('metadata')
    ? response({title: 'A', audioFiles: [{name: 'a.mp3'}]})
    : response({items: [{identifier: 'a', title: 'A', station: 'One'}, {identifier: 'b', title: 'B', station: 'Two'}]}));
  await manager.toggle();
  await vi.waitFor(() => expect(queue.$queue.get().length).toBeGreaterThan(0));
  const first = player.$currentTrack.get()?.identifier;
  const skipping = manager.skip();
  expect(player.$isLoading.get()).toBe(true); // says TUNING the moment next is pressed
  await vi.advanceTimersByTimeAsync(500);
  expect(player.$currentTrack.get()?.identifier).toBe(first); // still fading
  await vi.advanceTimersByTimeAsync(2500);
  await skipping;
  expect(player.$currentTrack.get()?.identifier).not.toBe(first);
});

it('remembers what was played between visits and steers the next search away from it', async () => {
  vi.mocked(fetch).mockImplementation(async url => String(url).includes('metadata')
    ? response({title: 'A', audioFiles: [{name: 'a.mp3'}]})
    : response({items: [{identifier: 'a', title: 'A', station: 'Radio One'}]}));
  await manager.toggle();
  expect(queue.$recentPlays.get()[0]).toEqual({id: 'a', station: 'Radio One'});
  vi.mocked(fetch).mockClear();
  await manager.fetchMoreTracks();
  const search = vi.mocked(fetch).mock.calls.map(([u]) => String(u)).find(u => u.includes('api/search'))!;
  const params = new URL(search, 'https://x').searchParams;
  expect(params.get('exclude')?.split(',')).toContain('a');
  expect(params.get('heard')?.split('|')).toContain('Radio One');
});

it("doesn't queue a station straight after itself when there's another choice", async () => {
  const {queueApart, $queue} = await import('../src/stores/queue');
  const t = (id: string, station: string) => ({identifier: id, title: id, filename: 'f.mp3', station});
  $queue.set([]);
  queueApart(t('1', 'B'), 'A');
  queueApart(t('2', 'B'), 'A');   // only B is queued: nowhere better, so after it
  queueApart(t('3', 'C'), 'A');
  queueApart(t('4', 'C'), 'A');   // goes between the two Bs
  queueApart(t('5', 'A'), 'A');   // not straight after A, which is playing now
  const order = $queue.get().map(x => x.station);
  for (let i = 1; i < order.length; i++) if (order[i] === order[i - 1]) expect(order.slice(i - 1, i + 1)).toEqual(['B', 'B']);
  expect(order[0]).not.toBe('A');
  expect($queue.get().map(x => x.identifier).sort()).toEqual(['1', '2', '3', '4', '5']);
});

it('fades out as a crossfade: the station falls away from where it is, never cutting to silence', async () => {
  const {tuneOutCurves, trackSeconds} = await import('../src/lib/audio-manager');
  const c = tuneOutCurves(1.5, 24000, 0.9, () => 0.5);
  expect(c.gain[0]).toBeCloseTo(0.9, 2);                     // starts where the sound is now
  expect(c.gain.at(-1)!).toBeGreaterThan(0);                  // a trace stays until the switch
  expect(c.gain.at(-1)!).toBeLessThan(0.1);
  expect(c.frequency[0]).toBeCloseTo(24000, -2);
  expect(c.frequency.at(-1)!).toBeLessThan(1500);             // muffled by the end
  for (let i = 1; i < c.frequency.length; i++) expect(c.frequency[i]).toBeLessThanOrEqual(c.frequency[i - 1]);
  expect(trackSeconds('3600.5')).toBe(3600.5);
  expect(trackSeconds('61:05')).toBe(3665);
  expect(trackSeconds('1:01:05')).toBe(3665);
  expect(trackSeconds(undefined)).toBe(null);
});

it('fades out a few seconds before the end and moves straight on', async () => {
  vi.mocked(fetch).mockImplementation(async url => String(url).includes('metadata')
    ? response({title: 'A', audioFiles: [{name: 'a.mp3', duration: '1800'}]})
    : response({items: [{identifier: 'a', title: 'A', station: 'One'}, {identifier: 'b', title: 'B', station: 'Two'}]}));
  await manager.toggle();
  await vi.waitFor(() => expect(queue.$queue.get().length).toBeGreaterThan(0));
  // The browser thinks the file is longer than it is; the file's own length wins.
  FakeAudio.instance.duration = 1830;
  FakeAudio.instance.currentTime = 1797; // within (fade + 3) seconds of the file's real end
  const first = player.$currentTrack.get()?.identifier;
  FakeAudio.instance.dispatchEvent(new Event('timeupdate'));
  await vi.advanceTimersByTimeAsync(2500);
  expect(player.$currentTrack.get()?.identifier).not.toBe(first);
});

it('holds the static until a slow stream is really flowing, then tunes in', async () => {
  vi.mocked(fetch).mockImplementation(async url => String(url).includes('metadata')
    ? response({title: 'A', audioFiles: [{name: 'a.mp3'}]})
    : response({items: [{identifier: 'a', title: 'A'}]}));
  const audio = FakeAudio.instance;
  audio.readyState = 2; audio.bufferedSeconds = 0.3; // 'playing' fires with almost nothing downloaded
  await manager.toggle();
  expect(player.$currentTrack.get()?.identifier).toBe('a');
  expect(player.$isLoading.get()).toBe(true); // still static: nothing audible yet
  audio.currentTime += 0.6; audio.dispatchEvent(new Event('timeupdate'));
  expect(player.$isLoading.get()).toBe(true); // moving, but no sound in hand yet
  audio.readyState = 4; audio.bufferedSeconds = 6;
  audio.currentTime += 0.3; audio.dispatchEvent(new Event('timeupdate'));
  expect(player.$isLoading.get()).toBe(false);
  expect(player.$isPlaying.get()).toBe(true);
});

it('goes back under the static if it stalls just as it tunes in, and tunes in again', async () => {
  vi.mocked(fetch).mockImplementation(async url => String(url).includes('metadata')
    ? response({title: 'A', audioFiles: [{name: 'a.mp3'}]})
    : response({items: [{identifier: 'a', title: 'A'}]}));
  await manager.toggle();
  expect(player.$isLoading.get()).toBe(false);
  const audio = FakeAudio.instance;
  audio.readyState = 2; audio.bufferedSeconds = 0;
  audio.dispatchEvent(new Event('waiting'));
  expect(player.$isLoading.get()).toBe(true);
  audio.dispatchEvent(new Event('playing'));
  expect(player.$isLoading.get()).toBe(true); // not until it's flowing again
  audio.readyState = 4; audio.bufferedSeconds = 6;
  audio.currentTime += 0.6; audio.dispatchEvent(new Event('timeupdate'));
  expect(player.$isLoading.get()).toBe(false);
});

it('after a pause, carries straight on with no static, picking a stale connection up afresh where it was', async () => {
  queue.addToQueue([track('a')]);
  await manager.toggle();
  const audio = FakeAudio.instance;
  audio.dispatchEvent(new Event('playing'));
  // A short pause: straight back on, not tuning
  manager.pause();
  await manager.toggle();
  expect(player.$isLoading.get()).toBe(false);
  audio.dispatchEvent(new Event('playing'));
  expect(player.$isPlaying.get()).toBe(true);
  // A long pause: the same broadcast is reconnected to (where it was), still with no static
  manager.pause();
  const src = audio.src;
  audio.src = 'stale';
  await vi.advanceTimersByTimeAsync(60000);
  await manager.toggle();
  expect(audio.src).toBe(src);
  expect(player.$isLoading.get()).toBe(false);
  audio.dispatchEvent(new Event('playing'));
  expect(player.$isPlaying.get()).toBe(true);
});

it('turning a dial drifts the broadcast into static instead of cutting it off', async () => {
  vi.mocked(fetch).mockImplementation(async url => String(url).includes('metadata')
    ? response({title: 'A', audioFiles: [{name: 'a.mp3'}]})
    : response({items: [{identifier: 'a', title: 'A', date: '1975'}, {identifier: 'b', title: 'B', date: '1985'}]}));
  await manager.toggle();
  const first = player.$currentTrack.get()?.identifier;
  const audio = FakeAudio.instance;
  filters.$era.set('1980-1989');
  expect(player.$isLoading.get()).toBe(true);           // says TUNING at once
  expect(audio.paused).toBe(false);                      // ...but the broadcast keeps sounding, fading
  filters.$era.set('1970-1979');                         // turned on through another position
  await vi.advanceTimersByTimeAsync(600);
  expect(audio.paused).toBe(false);                      // still fading: not cut off by the second turn
  expect(player.$currentTrack.get()?.identifier).toBe(first);
  await vi.advanceTimersByTimeAsync(3000);
  expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes('era=1970-1979'))).toBe(true);
  expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes('era=1980-1989'))).toBe(false); // only the last turn searches
});

it('turning a dial while paused or tuning retunes straight away (nothing to fade)', async () => {
  filters.$era.set('1980-1989');
  await vi.advanceTimersByTimeAsync(260);
  expect(vi.mocked(fetch).mock.calls.some(([u]) => String(u).includes('era=1980-1989'))).toBe(true);
});
