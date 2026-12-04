import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import worker from '../worker/src/index';
import {cleanBackup, mergeBackups, newBackupCode, BACKUP_CODE, type FavouritesBackup} from '../shared/favourites-backup';

const fav = (id: string, savedAt: number) => ({identifier: id, filename: `${id}.mp3`, title: id.toUpperCase(), savedAt, regions: [], genres: []});

describe('merging backups', () => {
  it('keeps every favourite any copy has, newest first', () => {
    const merged = mergeBackups({favourites: [fav('a', 1)], removed: {}}, {favourites: [fav('b', 2)], removed: {}});
    expect(merged.favourites.map(f => f.identifier)).toEqual(['b', 'a']);
  });

  it("an empty or older copy never wipes the saved one", () => {
    const saved: FavouritesBackup = {favourites: [fav('a', 1), fav('b', 2)], removed: {}};
    expect(mergeBackups(saved, {favourites: [], removed: {}}).favourites).toHaveLength(2);
  });

  it('a removal wins over an older copy, but hearting it again afterwards brings it back', () => {
    const removedHere: FavouritesBackup = {favourites: [], removed: {'a/a.mp3': 5}};
    expect(mergeBackups({favourites: [fav('a', 1)], removed: {}}, removedHere).favourites).toHaveLength(0);
    expect(mergeBackups({favourites: [fav('a', 9)], removed: {}}, removedHere).favourites).toHaveLength(1);
  });

  it('keeps only what a favourite is made of', () => {
    const clean = cleanBackup({favourites: [{...fav('a', 1), evil: '<script>', audioUrl: 'javascript:alert(1)'}, {nope: 1}], removed: {x: 'y'}});
    expect(clean.favourites).toHaveLength(1);
    expect(clean.favourites[0]).not.toHaveProperty('evil');
    expect(clean.favourites[0]).not.toHaveProperty('audioUrl');
    expect(clean.removed).toEqual({});
  });

  it('makes long random private codes', () => {
    const a = newBackupCode(), b = newBackupCode();
    expect(a).toMatch(BACKUP_CODE);
    expect(a).not.toBe(b);
  });
});

describe('the server', () => {
  const kv = () => {
    const store = new Map<string, string>();
    return {
      store,
      get: vi.fn(async (k: string) => store.get(k) ?? null),
      put: vi.fn(async (k: string, v: string) => { store.set(k, v); }),
      list: vi.fn(async ({prefix = ''}: {prefix?: string} = {}) => ({keys: [...store.keys()].filter(k => k.startsWith(prefix)).map(name => ({name})), list_complete: true})),
    };
  };
  const code = 'abcdefghijklmnopqrstuv';
  const call = (env: object, path: string, init?: RequestInit, host = 'https://api.example') =>
    worker.fetch(new Request(`${host}${path}`, init), {CORS_ORIGIN: 'https://anamnesis.fm', ...env} as never);

  it('saves favourites under the code, merged with what was there', async () => {
    const LISTENERS = kv();
    const post = (body: FavouritesBackup) => call({LISTENERS}, `/api/favourites/${code}`, {method: 'POST', body: JSON.stringify(body)});
    await post({favourites: [fav('a', 1)], removed: {}});
    await post({favourites: [fav('b', 2)], removed: {}}); // another device, without a
    const saved = await (await call({LISTENERS}, `/api/favourites/${code}`)).json();
    expect(saved.favourites.map((f: {identifier: string}) => f.identifier)).toEqual(['b', 'a']);
  });

  it('refuses codes that are too short to be private', async () => {
    expect((await call({LISTENERS: kv()}, '/api/favourites/short')).status).toBe(400);
  });

  it('says so when there is no storage, so the radio keeps them in the browser', async () => {
    expect((await call({}, `/api/favourites/${code}`)).status).toBe(503);
  });

  it("doesn't count backups as listeners", async () => {
    const LISTENERS = kv();
    LISTENERS.store.set('listener_1', '1');
    LISTENERS.store.set(`favourites_${code}`, '{}');
    const {count} = await (await call({LISTENERS}, '/api/listeners')).json();
    expect(count).toBe(1);
  });

  it('hands every backup to the radio on your own computer only', async () => {
    const LISTENERS = kv();
    LISTENERS.store.set(`favourites_${code}`, JSON.stringify({favourites: [fav('a', 1)], removed: {}}));
    expect((await call({LISTENERS}, '/api/favourites-backup')).status).toBe(404);
    const all = await (await call({LISTENERS}, '/api/favourites-backup', undefined, 'http://localhost:8787')).json();
    expect(all[code].favourites).toHaveLength(1);
  });
});

describe('in the radio', () => {
  let favourites: typeof import('../src/stores/favourites');
  let server: Map<string, string>;
  const storage = new Map<string, string>();

  beforeEach(async () => {
    vi.resetModules();
    storage.clear();
    server = new Map();
    vi.stubGlobal('localStorage', {getItem: (k: string) => storage.get(k) ?? null, setItem: (k: string, v: string) => storage.set(k, v), removeItem: (k: string) => storage.delete(k)});
    vi.stubGlobal('location', {origin: 'https://anamnesis.fm', pathname: '/', search: '', hash: '', hostname: 'anamnesis.fm'});
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      const path = new URL(url, 'https://anamnesis.fm').pathname;
      return worker.fetch(new Request(`https://api.example${path}`, init), {CORS_ORIGIN: 'https://anamnesis.fm', LISTENERS: {
        get: async (k: string) => server.get(k) ?? null, put: async (k: string, v: string) => { server.set(k, v); }, list: async () => ({keys: [], list_complete: true}),
      }} as never);
    }));
    favourites = await import('../src/stores/favourites');
  });
  afterEach(() => vi.unstubAllGlobals());

  it('backs up a new favourite, and brings it back into an emptied browser from the backup link', async () => {
    favourites.toggleFavourite({identifier: 'a', filename: 'a.mp3', title: 'A'} as never);
    await favourites.syncFavourites();
    expect(favourites.$backupState.get()).toBe('saved');
    const code = favourites.$backupCode.get();
    expect(code).toMatch(BACKUP_CODE);
    expect(favourites.backupLink()).toBe(`https://anamnesis.fm/?favourites=${code}`);

    // The browser's storage is cleared...
    favourites.$favourites.set([]);
    favourites.$favouritesRemoved.set({});
    favourites.$backupCode.set('');
    expect(favourites.$favourites.get()).toHaveLength(0);
    // ...and the backup link is opened.
    favourites.$backupCode.set(code);
    await favourites.syncFavourites();
    expect(favourites.$favourites.get().map(f => f.identifier)).toEqual(['a']);
  });

  it('a favourite removed here stays removed after syncing', async () => {
    favourites.toggleFavourite({identifier: 'a', filename: 'a.mp3', title: 'A'} as never);
    await favourites.syncFavourites();
    favourites.removeFavourite({identifier: 'a', filename: 'a.mp3'});
    await favourites.syncFavourites();
    expect(favourites.$favourites.get()).toHaveLength(0);
  });

  it("keeps them in the browser when the server can't back up", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response('Not found', {status: 404}));
    favourites.toggleFavourite({identifier: 'a', filename: 'a.mp3', title: 'A'} as never);
    await favourites.syncFavourites();
    expect(favourites.$backupState.get()).toBe('unavailable');
    expect(favourites.$favourites.get()).toHaveLength(1);
  });

  it('share links carry the whole broadcast, to the public radio', () => {
    const f = {identifier: 'wbai-1972', filename: 'part1.mp3', title: 'Folk Show — Ünïcode', station: 'WBAI', date: '1972-03-01',
      regions: ['north-america'], genres: ['folk'], savedAt: 5, parts: [{name: 'part1.mp3', duration: '30:00'}, {name: 'part2.mp3', duration: '29:00'}]};
    const link = favourites.shareLink(f);
    expect(link.startsWith('https://anamnesis.fm/?listen=')).toBe(true);
    const back = favourites.readShared(new URL(link).searchParams.get('listen')!);
    expect(back).toMatchObject({identifier: 'wbai-1972', filename: 'part1.mp3', title: f.title, station: 'WBAI', date: '1972-03-01', regions: ['north-america'], genres: ['folk']});
    expect(back?.parts).toHaveLength(2);
    expect(favourites.readShared('not-a-link')).toBeNull();
  });
});
