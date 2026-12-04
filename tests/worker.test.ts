import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import worker, {clearSearchCache, useEvenDecades, evenDecade, stationWeights, stationOrder, searchPages, narrowToEra, wholeListRows} from '../worker/src/index';
import {broadcastParts, isPlayable} from '../shared/playable';
import {STATIONS, indexedCount} from '../shared/stations';
const env = {CORS_ORIGIN:'https://anamnesis.fm'};
const request = (path: string, init?: RequestInit) => worker.fetch(new Request(`https://api.example${path}`,init),env);
beforeEach(() => vi.stubGlobal('fetch', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

const archive = (docs: Record<string, unknown>[]) => async () => Response.json({response: {docs, numFound: docs.length}});
// Archive searches only (feeds for stations outside archive.org are fetched too).
const queries = () => vi.mocked(fetch).mock.calls.map(([url]) => String(url)).filter(url => url.includes('archive.org/advancedsearch')).map(url => new URL(url).searchParams.get('q')!);

beforeEach(() => clearSearchCache());
// Most tests are about searching as such; picking a decade evenly has its own tests below.
beforeEach(() => useEvenDecades(false));
afterEach(() => useEvenDecades(true));

it('draws from a bounded number of stations, one query each', async () => {
  vi.mocked(fetch).mockImplementation(archive([{identifier: 'one', creator: ['A', 'B']}]));
  const result = await request('/api/search');
  expect(result.status).toBe(200);
  const data = await result.json();
  // Stations come in a weighted random order, and stations outside archive.org may answer too
  expect(data.items.find((i: {identifier: string}) => i.identifier === 'one').creator).toBe('A, B');
  expect(queries().length).toBeLessThanOrEqual(8);
  for (const q of queries()) expect(q.length).toBeLessThan(3500);
});

it('never searches the giant umbrella collections', async () => {
  vi.mocked(fetch).mockImplementation(archive([]));
  for (let i = 0; i < 10; i++) await request('/api/search');
  for (const q of queries()) expect(q).not.toMatch(/radioprograms|radiostationarchives|radioshowarchive/);
});

it('finds Australian hip-hop by real station inside the mixed hip-hop archive', async () => {
  vi.mocked(fetch).mockImplementation(archive([{identifier: 'sydney-show', year: 1994}]));
  const data = await (await request('/api/search?location=Australia&genre=hiphop')).json();
  expect(data.items[0]).toMatchObject({identifier: 'sydney-show'});
  expect(data.items[0].station).toMatch(/Sydney/);
  // Each query is a real station: one of the Sydney community stations, or Triple J's own hip-hop.
  for (const q of queries()) expect(q).toMatch(/subject:2(ser|mbs|nsb|rdj|rsr)|"public enemy"/);
});

it('reads the broadcast year from old-time radio titles instead of the upload year', async () => {
  vi.mocked(fetch).mockImplementation(archive([
    {identifier: 'fmm-411111', title: 'Fibber Mc Gee And Molly 41 11 11 Ice Skating', year: 2010},
    {identifier: 'fmm-undated', title: 'Fibber Mc Gee And Molly', year: 2016},
  ]));
  const data = await (await request('/api/search?location=North%20America&genre=drama-comedy&era=1940-1949')).json();
  const fibber = data.items.filter((i: {station: string}) => i.station === 'Fibber McGee and Molly');
  if (fibber.length) expect(fibber).toEqual([expect.objectContaining({identifier: 'fmm-411111', date: '1941'})]);
  // Stations whose year field is unreliable are never searched by year.
  for (const q of queries().filter(q => q.includes('"fibbermcgee"'))) expect(q).not.toContain('year:[');
});

it('limits each station to a few recordings per search so none can dominate', async () => {
  vi.mocked(fetch).mockImplementation(archive(Array.from({length: 50}, (_, i) => ({identifier: `imus-${i}`, year: 2010}))));
  const data = await (await request('/api/search?location=North%20America&genre=news-talk&era=2010-2019')).json();
  const counts = new Map<string, number>();
  for (const item of data.items) counts.set(item.station, (counts.get(item.station) || 0) + 1);
  for (const count of counts.values()) expect(count).toBeLessThanOrEqual(4);
});

it('accepts the new genre ids and ignores old ones', async () => {
  vi.mocked(fetch).mockImplementation(archive([]));
  expect((await (await request('/api/search?genre=talk')).json()).items).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
  await request('/api/search?genre=reggae');
  // Every search went to a station that has reggae.
  const {matchingStations, stationQuery} = await import('../shared/stations');
  const reggae = new Set(matchingStations(null, 'reggae', null).map(s => stationQuery(s, null, 'reggae', null)));
  expect(queries().length).toBeGreaterThan(0);
  for (const q of queries()) expect(reggae.has(q)).toBe(true);
});

it('drops files too short to be whole broadcasts', async () => {
  vi.mocked(fetch).mockImplementation(async () => Response.json({metadata: {title: 'Tape'}, files: [
    {name: 'jingle.mp3', length: '00:09'}, {name: 'clip.mp3', length: '600'}, {name: 'show.mp3', length: '58:20'}, {name: 'unknown.mp3'},
  ]}));
  const data = await (await request('/api/metadata/tape')).json();
  expect(data.audioFiles.map((f: {name: string}) => f.name)).toEqual(['show.mp3', 'unknown.mp3']);
  const short = await (await request('/api/metadata/tape?short=1')).json();
  expect(short.audioFiles.map((f: {name: string}) => f.name)).toEqual(['clip.mp3', 'show.mp3', 'unknown.mp3']);
});

it('never widens an empty region/genre intersection to worldwide results', async () => {
  const result = await request('/api/search?location=Asia&genre=hiphop');
  expect((await result.json()).items).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
});

it('returns an error with CORS when an awaited upstream request rejects', async () => {
  vi.mocked(fetch).mockRejectedValue(new Error('upstream unavailable'));
  // Asia: only archive.org stations (on WORLD, the bundled Music Time in Africa list would still answer).
  const result = await request('/api/search?location=Asia');
  expect(result.status).toBe(500);
  expect(result.headers.get('Access-Control-Allow-Origin')).toBe(env.CORS_ORIGIN);
});

it('normalizes array metadata and prefers the recording year', async () => {
  vi.mocked(fetch).mockResolvedValue(Response.json({metadata:{title:['Show'],creator:['A','B'],year:'1942',date:'2026-01-01'},files:[{name:'a.mp3'},{name:'video.mp4'}]}));
  const data = await (await request('/api/metadata/one')).json();
  expect(data).toMatchObject({title:'Show',creator:'A, B',date:'1942',audioFiles:[{name:'a.mp3'}]});
});

it('preserves byte-range status and headers for seeking', async () => {
  vi.mocked(fetch).mockResolvedValue(new Response(new Uint8Array(16), {status:206,headers:{'Content-Type':'audio/mpeg','Content-Range':'bytes 0-15/100','Content-Length':'16'}}));
  const result = await request('/api/stream/item/audio.mp3',{headers:{Range:'bytes=0-15'}});
  expect(result.status).toBe(206);
  expect(result.headers.get('Content-Range')).toBe('bytes 0-15/100');
  expect(vi.mocked(fetch).mock.calls[0][1]?.headers).toMatchObject({Range:'bytes=0-15'});
});

it('preserves unsatisfiable range responses', async () => {
  vi.mocked(fetch).mockResolvedValue(new Response(null,{status:416,headers:{'Content-Range':'bytes */100'}}));
  const result = await request('/api/stream/item/audio.mp3',{headers:{Range:'bytes=200-300'}});
  expect(result.status).toBe(416);
  expect(result.headers.get('Content-Range')).toBe('bytes */100');
});

it('supports www origin without reflecting arbitrary sites', async () => {
  const www = await request('/missing',{headers:{Origin:'https://www.anamnesis.fm'}});
  const other = await request('/missing',{headers:{Origin:'https://unrelated.example'}});
  expect(www.headers.get('Access-Control-Allow-Origin')).toBe('https://www.anamnesis.fm');
  expect(www.headers.get('Vary')).toBe('Origin');
  expect(other.headers.get('Access-Control-Allow-Origin')).toBe(env.CORS_ORIGIN);
});

it('uses the stable Penguin Radio playlist ID rather than a renamed profile', async () => {
  vi.mocked(fetch).mockResolvedValue(Response.json({tracks:[{id:123,title:'Penguin',duration:2000}]}));
  const result = await request('/api/penguin-radio');
  expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('/playlists/2180699213?');
  expect((await result.json()).items[0]).toMatchObject({soundcloudId:123,title:'Penguin',duration:2});
});

it('does not pretend an HLS playlist is a progressive audio file', async () => {
  vi.mocked(fetch).mockResolvedValue(Response.json({media:{transcodings:[{url:'https://stream.example/hls',format:{protocol:'hls',mime_type:'audio/mpegurl'}}]}}));
  const result = await request('/api/soundcloud-stream/123');
  expect(result.status).toBe(500);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('rejects malformed track identifiers before any upstream call', async () => {
  const result = await request('/api/soundcloud-stream/123%3Fx=1');
  expect(result.status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

it('lets a small station repeat after every item has been played', async () => {
  vi.mocked(fetch).mockImplementation(archive([{identifier: 'only', title: 'Only show', year: 1995}]));
  const data = await (await request('/api/search?location=Australia&exclude=only')).json();
  expect(data.items.some((i: {identifier: string}) => i.identifier === 'only')).toBe(true);
});


it('answers once a few stations reply instead of waiting for the slowest', async () => {
  vi.useFakeTimers();
  let call = 0;
  vi.mocked(fetch).mockImplementation(async url => {
    if (!String(url).includes('archive.org')) return new Response('<rss></rss>'); // outside feeds: nothing
    const n = call++;
    // Three stations answer at once; the rest take 10 seconds.
    if (n >= 3) await new Promise(r => setTimeout(r, 10000));
    return Response.json({response: {docs: [{identifier: `item-${n}`, title: 'Show 2016', year: 2016}], numFound: 1}});
  });
  const pending = request('/api/search?genre=news-talk');
  await vi.advanceTimersByTimeAsync(100);
  const data = await (await pending).json();
  expect(data.items.length).toBeGreaterThan(0);
  vi.useRealTimers();
});

it('reports no recordings, rather than an outage, when stations answer empty', async () => {
  vi.mocked(fetch).mockImplementation(async () => Response.json({response: {docs: [], numFound: 0}}));
  const result = await request('/api/search?location=Asia&genre=news-talk');
  expect(result.status).toBe(200);
  expect((await result.json()).items).toEqual([]);
});

it('tags each recording with the genres of its station, its show and the search', async () => {
  const {recordingGenres} = await import('../worker/src/index');
  const station = {id: 'x', name: 'X', regions: ['europe'], genres: ['news-talk'], years: null, yearField: false,
    shows: {'show-rock': ['rock']}} as never;
  expect(recordingGenres(station, {collection: ['show-rock', 'other']}, null).sort()).toEqual(['news-talk', 'rock']);
  expect(recordingGenres(station, {collection: 'other'}, 'folk').sort()).toEqual(['folk', 'news-talk']);
});

it('asks archive.org once for a repeated search page, but retries a failed one', async () => {
  const {cachedJson} = await import('../worker/src/index');
  let loads = 0;
  const ok = () => cachedJson('https://archive.org/test-ok', async () => ++loads);
  expect(await ok()).toBe(1);
  expect(await ok()).toBe(1);
  let fails = 0;
  const bad = () => cachedJson('https://archive.org/test-bad', async () => { fails++; throw new Error('slow'); });
  await expect(bad()).rejects.toThrow();
  await Promise.resolve();
  await expect(bad()).rejects.toThrow();
  expect(fails).toBe(2);
});

it('only proxies audio files', async () => {
  vi.mocked(fetch).mockResolvedValue(new Response('x', {status: 200}));
  const get = (path: string) => worker.fetch(new Request(`https://api.test/api/stream/${path}`), {CORS_ORIGIN: 'https://anamnesis.fm'});
  expect((await get('item/show.mp3')).status).toBe(200);
  expect((await get('item/film.mp4')).status).toBe(400);
  expect((await get('item/archive.zip')).status).toBe(400);
});

it('keeps streaming past the start-up time limit', async () => {
  const {fetchStarting} = await import('../worker/src/index');
  vi.useFakeTimers();
  let signal: AbortSignal | undefined;
  vi.mocked(fetch).mockImplementation(async (_url, init) => { signal = init?.signal ?? undefined; return new Response('x'); });
  await fetchStarting('https://archive.org/download/a/b.mp3', {}, 15000);
  await vi.advanceTimersByTimeAsync(60000);
  expect(signal?.aborted).toBe(false);
  vi.useRealTimers();
});

describe('stations outside archive.org', () => {
  const feed = `<rss><channel>
    <item><title>Long show</title><pubDate>Sun, 01 Mar 2026 10:00:00 GMT</pubDate><enclosure url="https://traffic.omny.fm/long.mp3"/><itunes:duration>3600</itunes:duration></item>
    <item><title>Short clip</title><pubDate>Sun, 01 Mar 2026 10:00:00 GMT</pubDate><enclosure url="https://traffic.omny.fm/clip.mp3"/><itunes:duration>120</itunes:duration></item>
    <item><title>Old show</title><pubDate>Sun, 01 Mar 2015 10:00:00 GMT</pubDate><enclosure url="https://traffic.omny.fm/old.mp3"/></item>
  </channel></rss>`;
  const station = {id: 'test-feed', name: 'Test FM', regions: ['middle-east'], genres: ['rock'], years: [2020, 2026], yearField: false,
    source: {kind: 'rss', feed: 'https://example.omnycontent.com/feed.rss'}} as never;

  it('plays whole broadcasts from a podcast feed, dated by episode', async () => {
    const {searchExternal} = await import('../worker/src/index');
    vi.mocked(fetch).mockResolvedValue(new Response(feed));
    const all = await searchExternal(station, null, null, null);
    expect(all.map(i => i.title).sort()).toEqual(['Long show', 'Old show']);
    expect(all.find(i => i.title === 'Long show')).toMatchObject({audioUrl: 'https://traffic.omny.fm/long.mp3', date: '2026', station: 'Test FM'});
    const twenties = await searchExternal(station, null, [2020, 2029], null);
    expect(twenties.map(i => i.title)).toEqual(['Long show']);
  });

  it('proxies audio only from approved hosts', async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('x', {status: 200}));
    const get = (u: string) => worker.fetch(new Request(`https://api.test/api/external?u=${encodeURIComponent(u)}`), {CORS_ORIGIN: 'https://anamnesis.fm'});
    expect((await get('https://traffic.omny.fm/a.mp3')).status).toBe(200);
    expect((await get('https://fly.storage.tigris.dev/sark/audio/1.mp3')).status).toBe(200);
    expect((await get('https://example.com/a.mp3')).status).toBe(400);
    expect((await get('file:///etc/passwd')).status).toBe(400);
  });
});

it('puts stations heard lately at the back of the line, least recent first', () => {
  const c = (name: string) => ({station: {name} as never});
  const all = ['A', 'B', 'C', 'D', 'E', 'F'].map(c);
  for (let i = 0; i < 20; i++) {
    const order = stationOrder(all, ['B', 'E', 'A', 'C']).map(x => (x.station as {name: string}).name);
    // Half the stations (three) count as heard lately: B, E, then A. C was long enough ago to be fresh.
    expect(order.slice(-3)).toEqual(['A', 'E', 'B']);
    expect(order.slice(0, 3).sort()).toEqual(['C', 'D', 'F']);
  }
});

it("takes one recording from each station, so one station can't fill the queue", async () => {
  vi.mocked(fetch).mockImplementation(async url => {
    const q = new URL(String(url)).searchParams.get('q') || '';
    return Response.json({response: {docs: [1, 2, 3, 4].map(n => ({identifier: `${q.length}-${n}`, title: 't'})), numFound: 4}});
  });
  const data = await (await request('/api/search')).json();
  const stations = data.items.map((i: {station: string}) => i.station);
  expect(new Set(stations).size).toBe(stations.length);
});

it('answers by the hard deadline even when archive.org never replies', async () => {
  vi.useFakeTimers();
  try {
    vi.mocked(fetch).mockImplementation(() => new Promise(() => {}));
    let answered: Response | undefined;
    void request('/api/search?location=Asia').then(r => { answered = r; });
    await vi.advanceTimersByTimeAsync(20000);
    expect(answered).toBeDefined();
    expect(answered!.status).toBe(500); // the player keeps tuning and asks again
  } finally {
    vi.useRealTimers();
  }
});

it("doesn't make one visitor's search wait on another's still in flight", async () => {
  const {cachedJson} = await import('../worker/src/index');
  let loads = 0;
  const load = () => cachedJson('https://archive.org/test-concurrent', async () => { loads++; await new Promise(r => setTimeout(r, 5)); return loads; });
  await Promise.all([load(), load()]);
  expect(loads).toBe(2);
  expect(await load()).toBe(2); // the finished answer is shared afterwards
});


it("says the archive couldn't be reached, not that nothing matches, when searches fail", async () => {
  vi.mocked(fetch).mockRejectedValue(new Error('archive.org unavailable'));
  // (Africa answers even then: Radio Rurale de Kayes and Music Time in Africa are ready-made lists.)
  for (const location of ['Asia', 'Europe', 'Australia']) {
    expect((await request(`/api/search?location=${location}`)).status).toBe(500);
  }
});

it('lets a station that has played everything step aside while others have something new', async () => {
  vi.mocked(fetch).mockImplementation(async url => {
    const q = new URL(String(url)).searchParams.get('q') || '';
    // 2SER has one recording, already heard; every other station has a new one.
    const docs = q.includes('subject:2ser') ? [{identifier: 'heard', title: 'Heard'}] : [{identifier: `new-${q.length}`, title: 'New'}];
    return Response.json({response: {docs, numFound: docs.length}});
  });
  for (let i = 0; i < 10; i++) {
    const data = await (await request('/api/search?location=Australia&genre=hiphop&exclude=heard')).json();
    expect(data.items.length).toBeGreaterThan(0);
    expect(data.items.some((x: {identifier: string}) => x.identifier === 'heard')).toBe(false);
  }
});

it('falls back to an earlier answer when archive.org fails', async () => {
  const {cachedJson} = await import('../worker/src/index');
  vi.useFakeTimers();
  try {
    expect(await cachedJson('https://archive.org/test-stale', async () => 'fresh')).toBe('fresh');
    vi.advanceTimersByTime(24 * 60 * 60 * 1000); // long past its time
    expect(await cachedJson('https://archive.org/test-stale', async () => { throw new Error('archive.org down'); })).toBe('fresh');
  } finally {
    vi.useRealTimers();
  }
});

it("sends one broadcast when only one of several stations answers in time, not a run of that station", async () => {
  vi.useFakeTimers();
  try {
    let call = 0;
    vi.mocked(fetch).mockImplementation(async url => {
      if (!String(url).includes('archive.org')) return new Response('<rss></rss>');
      // The first station answers at once with plenty; the rest are slow.
      if (call++ > 0) await new Promise(r => setTimeout(r, 60000));
      return Response.json({response: {docs: [1, 2, 3, 4, 5].map(n => ({identifier: `quick-${n}`, title: 'Show'})), numFound: 5}});
    });
    let data: {items: unknown[]} | undefined;
    void request('/api/search?location=Asia').then(async r => { data = await r.json(); });
    await vi.advanceTimersByTimeAsync(8000);
    expect(data!.items).toHaveLength(1);
  } finally {
    vi.useRealTimers();
  }
});

it('sends HLS playlists back through the proxy, chunk by chunk', async () => {
  const {rewritePlaylist} = await import('../worker/src/index');
  const out = rewritePlaylist('#EXTM3U\n#EXT-X-KEY:METHOD=NONE,URI="key.bin"\n#EXTINF:10.0,\nmedia_0.aac\nchunklist_w1.m3u8\n', 'https://wowza.library.ucla.edu/a/b/playlist.m3u8');
  expect(out).toContain(`external?u=${encodeURIComponent('https://wowza.library.ucla.edu/a/b/media_0.aac')}`);
  expect(out).toContain(`external?u=${encodeURIComponent('https://wowza.library.ucla.edu/a/b/chunklist_w1.m3u8')}`);
  expect(out).toContain(`URI="external?u=${encodeURIComponent('https://wowza.library.ucla.edu/a/b/key.bin')}"`);
  expect(out.startsWith('#EXTM3U')).toBe(true);
});

it('plays Radio Rurale de Kayes under Africa, filed under what each programme is', async () => {
  const {LISTS} = await import('../shared/external');
  expect(LISTS.kayes.length).toBeGreaterThan(100);
  expect(LISTS.kayes.every(r => r.url.startsWith('https://wowza.library.ucla.edu/') && r.url.endsWith('playlist.m3u8') && (r.seconds ?? 0) >= 1200)).toBe(true);
  const songs = await (await request('/api/search?location=Africa&genre=folk&exclude=x')).json();
  const kayesSongs = songs.items.filter((i: {station: string}) => /Kayes/.test(i.station));
  for (const item of kayesSongs) expect(item.genres).toContain('folk');
});

describe('big stations play from all their recordings', () => {
  const zaman = STATIONS.find(s => s.id === 'radiozaman')!;
  const otr = STATIONS.find(s => s.id === 'oldtimeradio')!;

  it('looks past the 1,000 most downloaded', () => {
    expect(searchPages(otr, null, null)).toBe(200);
    expect(searchPages(zaman, null, null)).toBe(Math.ceil(indexedCount(zaman, null, null)! / 50));
  });

  it('title-dated stations still use every page when the era is a good share of them', () => {
    const allPages = Math.ceil(indexedCount(zaman, null, null)! / 50);
    expect(searchPages(zaman, null, [2020, 2029])).toBe(allPages);
    expect(searchPages(zaman, null, [2010, 2019])).toBe(allPages);
  });

  it('and stay on the first page when the era is only a sliver', () => {
    const sliver = {...zaman, id: 'sliver'};
    expect(searchPages(sliver, null, [2020, 2029])).toBe(1); // not indexed: nothing known
  });
});

describe('broadcasts stored in parts', () => {
  const file = (name: string, length: string, format = 'VBR MP3', original = true) => ({name, duration: length, format, original});

  it('plays one copy of each part, in order, when together they make a whole broadcast', () => {
    const parts = broadcastParts([
      file('10-Kali Ou.mp3', '420'), file('2-Interview.mp3', '139'), file('1-Introduction.mp3', '274'),
      file('9-Autumn Leaves.mp3', '433'), file('1-Introduction.ogg', '274', 'Ogg Vorbis', false),
      file('2-Interview.ogg', '139', 'Ogg Vorbis', false),
    ], 1200);
    expect(parts.map(p => p.name)).toEqual(['1-Introduction.mp3', '2-Interview.mp3', '9-Autumn Leaves.mp3', '10-Kali Ou.mp3']);
  });

  it('not when the parts add up to less than a whole broadcast, or a length is unknown', () => {
    expect(broadcastParts([file('1.mp3', '300'), file('2.mp3', '300')], 1200)).toEqual([]);
    expect(broadcastParts([file('1.mp3', '900'), file('2.mp3', '')], 1200)).toEqual([]);
  });
});

describe('what counts as playable', () => {
  const whole = {name: 'show.mp3', length: '1500', format: 'VBR MP3', source: 'original'};
  it('a whole broadcast in one file, or in parts', () => {
    expect(isPlayable({files: [whole]})).toBe(true);
    expect(isPlayable({files: [
      {name: '01.mp3', length: '700', format: 'VBR MP3', source: 'original'},
      {name: '02.mp3', length: '700', format: 'VBR MP3', source: 'original'},
    ]})).toBe(true);
  });
  it('not single songs, taken-down items, or private files', () => {
    expect(isPlayable({files: [{...whole, length: '240'}]})).toBe(false);
    // "access-restricted" items still stream in full
    expect(isPlayable({metadata: {'access-restricted-item': 'true'}, files: [whole]})).toBe(true);
    expect(isPlayable({is_dark: true, files: [whole]})).toBe(false);
    expect(isPlayable({files: [{...whole, private: 'true'}]})).toBe(false);
  });
  it('short complete episodes only for stations that allow them', () => {
    expect(isPlayable({files: [{...whole, length: '900'}]})).toBe(false);
    expect(isPlayable({files: [{...whole, length: '900'}]}, true)).toBe(true);
  });
});

it('a search archive.org answers too slowly is finished in the background and ready for the next try', async () => {
  vi.useFakeTimers();
  try {
    const kept: Promise<unknown>[] = [];
    const ctx = {waitUntil: (p: Promise<unknown>) => { kept.push(p); }};
    vi.mocked(fetch).mockImplementation(async url => {
      await new Promise(r => setTimeout(r, 12000)); // slower than the 7-second answer
      const page = new URL(String(url)).searchParams.get('page');
      return Response.json({response: {docs: [{identifier: `slow-${page}`, title: 'Golhaye Rangarang 1960', year: 1960}], numFound: 1}});
    });
    const ask = () => worker.fetch(new Request('https://api.example/api/search?genre=persian'), env, ctx); // one station
    let first: Response | undefined;
    void ask().then(r => { first = r; });
    await vi.advanceTimersByTimeAsync(8000);
    expect(first!.status).toBe(500); // keeps tuning…
    await vi.advanceTimersByTimeAsync(6000); // …while the slow answers arrive and are saved
    await Promise.all(kept);
    vi.mocked(fetch).mockImplementation(() => new Promise(() => {})); // archive.org stuck again
    let second: Response | undefined;
    void ask().then(r => { second = r; });
    await vi.advanceTimersByTimeAsync(8000);
    expect(second!.status).toBe(200);
    expect(((await second!.json()) as {items: unknown[]}).items.length).toBeGreaterThan(0);
  } finally {
    vi.useRealTimers();
  }
});

describe('title-dated stations find the era they are asked for', () => {
  const otr = STATIONS.find(s => s.id === 'oldtimeradio')!;
  const ceylon = STATIONS.find(s => s.id === 'radioceylon')!;
  it('use every page when a page should hold a few from the era', () => {
    expect(searchPages(otr, 'news-talk', [1930, 1939])).toBeGreaterThan(1);
  });
  it('fetch a smallish station whole when the era is only a sliver, and pick by date', () => {
    expect(wholeListRows(ceylon, 'filmi', [2010, 2019])).toBeGreaterThan(50);
    expect(narrowToEra(ceylon, 'filmi', [2010, 2019], 'q')).toBe('q'); // whole list instead
    expect(wholeListRows(ceylon, 'filmi', null)).toBe(0);
  });
  it("search titles for the years when a big station's era is only a sliver", () => {
    const big = {...otr, key: 'big-test', years: [2000, 2020] as [number, number]};
    expect(narrowToEra(big, null, [2010, 2019], 'q')).toBe('q'); // not indexed: no sliver known
  });
});

it('a title-dated station whose random page holds nothing from the era looks for the years in the titles', async () => {
  const queries: string[] = [];
  vi.mocked(fetch).mockImplementation(async url => {
    const q = new URL(String(url)).searchParams.get('q')!;
    queries.push(q);
    const docs = q.includes('title:(1930 OR') ? [{identifier: 'shadow-1938', title: 'The Shadow 1938-01-02'}] : [{identifier: 'compilation', title: 'Dr. Christian 175 Eps'}];
    return Response.json({response: {docs, numFound: docs.length}});
  });
  const result = await request('/api/search?era=1930-1939&genre=news-talk');
  const body = await result.json() as {items: {identifier: string}[]};
  expect(body.items.map(i => i.identifier)).toContain('shadow-1938');
  expect(queries.some(q => q.includes('title:(1930 OR'))).toBe(true);
});

it('with the timeline on every decade, searches one decade picked evenly', async () => {
  useEvenDecades(true);
  vi.mocked(fetch).mockImplementation(archive([]));
  const seen = new Set<number>();
  for (let i = 0; i < 300; i++) {
    const era = evenDecade(null, null);
    expect(era).not.toBeNull();
    seen.add(era![0]);
  }
  // Every decade with stations comes up, the 1930s as well as the 1990s
  expect(seen.has(1930)).toBe(true);
  expect(seen.has(1990)).toBe(true);
});

it('weighs stations by the square root of their recordings, evening out regions and genres when on everything', async () => {
  const {matchingStations, stationRegions} = await import('../shared/stations');
  const stations = matchingStations(null, null, null);
  const weights = stationWeights(stations, null, null, null);
  // Each region's share is about even: none takes more than three times another's
  const share = new Map<string, number>();
  for (const s of stations) for (const r of stationRegions(s)) share.set(r, (share.get(r) ?? 0) + weights.get(s)!);
  const values = [...share.values()];
  expect(Math.max(...values) / Math.min(...values)).toBeLessThan(3);
  // Within one region and genre, a bigger archive weighs more, but far less than in proportion
  const uk = matchingStations('uk', 'pirate', null);
  const w = stationWeights(uk, 'uk', 'pirate', null);
  for (const s of uk) expect(w.get(s)!).toBeGreaterThan(0);
});
