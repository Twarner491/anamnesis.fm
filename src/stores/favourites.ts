import { atom, computed } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import { parseEra } from '../../shared/stations';
import { LOCATIONS } from '../lib/constants';
import type { Track } from '../types';
import { apiUrl } from '../lib/config';
import { BACKUP_CODE, cleanBackup, mergeBackups, newBackupCode, sameBackup, type FavouritesBackup } from '../../shared/favourites-backup';

/** A broadcast the listener has hearted. Kept in this browser, and backed up online (see below). */
export interface Favourite {
  identifier: string;
  filename: string;
  title: string;
  creator?: string;
  /** Broadcast year, when known */
  date?: string;
  duration?: string;
  station?: string;
  regions: string[];
  genres: string[];
  /** Outside archive.org: where the audio lives */
  audioUrl?: string;
  /** A broadcast in several files */
  parts?: Track['parts'];
  savedAt: number;
}

const keyOf = (t: {identifier: string; filename: string}) => `${t.identifier}/${t.filename}`;

export const $favourites = persistentAtom<Favourite[]>('radio:favourites', [], {
  encode: JSON.stringify,
  decode: (value) => {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.filter(f => f && typeof f.identifier === 'string' && typeof f.filename === 'string') : [];
    } catch {
      return [];
    }
  },
});

/** Favourites removed, and when: so a backup or another device doesn't bring them back. */
export const $favouritesRemoved = persistentAtom<Record<string, number>>('radio:favourites-removed', {}, {
  encode: JSON.stringify,
  decode: (value) => {
    try { const parsed = JSON.parse(value); return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}; } catch { return {}; }
  },
});

/** Whether the favourites list under the timeline is open (it never changes what's playing). */
export const $favouritesOpen = persistentAtom<boolean>('radio:favourites-open', false, {
  encode: String,
  decode: (value: string) => value === 'true',
});

/** Text typed into the favourites search box. */
export const $favouriteSearch = atom('');

export const $favouriteKeys = computed($favourites, (list) => new Set(list.map(keyOf)));

export function isFavourite(track: {identifier: string; filename: string} | null): boolean {
  return !!track && $favouriteKeys.get().has(keyOf(track));
}

export function canFavourite(track: Track | null): track is Track {
  return !!track && !track.soundcloudId && !track.isPenguinRadio && !!track.filename;
}

export function toggleFavourite(track: Track | null) {
  if (!canFavourite(track)) return;
  if (isFavourite(track)) return removeFavourite(track);
  const favourite: Favourite = {
    identifier: track.identifier, filename: track.filename, title: track.title,
    creator: track.creator, date: track.date, duration: track.duration, station: track.station,
    regions: track.regions ?? [], genres: track.genres ?? [],
    ...(track.audioUrl ? {audioUrl: track.audioUrl} : {}), ...(track.parts ? {parts: track.parts} : {}), savedAt: Date.now(),
  };
  $favourites.set([favourite, ...$favourites.get()]);
}

export function removeFavourite(track: {identifier: string; filename: string}) {
  const key = keyOf(track);
  // Remembered, so the backup (or another device) doesn't bring it back.
  $favouritesRemoved.set({...$favouritesRemoved.get(), [key]: Date.now()});
  $favourites.set($favourites.get().filter(f => keyOf(f) !== key));
}

/** Add favourites to the list, skipping any already there. Returns how many were new. */
function mergeFavourites(incoming: Favourite[]): number {
  const have = new Set($favourites.get().map(keyOf));
  const fresh = incoming.filter(f => !have.has(keyOf(f)) && have.add(keyOf(f)))
    .map(f => ({...f, regions: f.regions ?? [], genres: f.genres ?? []}));
  if (fresh.length) {
    $favourites.set([...$favourites.get(), ...fresh].sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0)));
  }
  return fresh.length;
}

/**
 * A favourites inbox: public/favourites-inbox.json (kept out of git), a list of favourites that someone
 * working on the radio can drop in for you. Each is added once; one you later remove doesn't come back.
 */
const $inboxDone = persistentAtom<string[]>('radio:inbox-done', [], {
  encode: JSON.stringify,
  decode: (value) => {
    try { const parsed = JSON.parse(value); return Array.isArray(parsed) ? parsed : []; } catch { return []; }
  },
});

export async function checkFavouritesInbox(): Promise<number> {
  // Only for a radio running on your own computer, never the public site.
  if (typeof location === 'undefined' || !/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) return 0;
  let list: unknown;
  try {
    const response = await fetch(`/favourites-inbox.json?t=${Date.now()}`, {cache: 'no-store'});
    if (!response.ok) return 0;
    list = await response.json();
  } catch {
    return 0;
  }
  if (!Array.isArray(list)) return 0;
  const done = new Set($inboxDone.get());
  const fresh = list.filter((f): f is Favourite => !!f && typeof f.identifier === 'string' &&
    typeof f.filename === 'string' && typeof f.title === 'string' && !done.has(keyOf(f)));
  if (!fresh.length) return 0;
  const added = mergeFavourites(fresh);
  $inboxDone.set([...done, ...fresh.map(keyOf)]);
  return added;
}


export function favouriteYear(f: Favourite): number | null {
  const year = Number(f.date?.slice(0, 4));
  return Number.isInteger(year) && year > 1800 ? year : null;
}

/** Favourites under the dials' current settings, optionally narrowed by search text. */
export function matchFavourites(era: string | null, location: string | null, genre: string | null, text = '', list = $favourites.get()): Favourite[] {
  const range = parseEra(era);
  const region = location ? LOCATIONS.find(l => l.query === location)?.id : null;
  const words = text.toLowerCase().split(/\s+/).filter(Boolean);
  return list.filter(f => {
    if (range) {
      const year = favouriteYear(f);
      if (year === null || year < range[0] || year > range[1]) return false;
    }
    if (region && region !== 'all' && !f.regions.includes(region)) return false;
    if (genre && !f.genres.includes(genre)) return false;
    if (words.length) {
      const haystack = [f.title, f.creator, f.station, f.date].filter(Boolean).join(' ').toLowerCase();
      if (!words.every(w => haystack.includes(w))) return false;
    }
    return true;
  });
}

export const favouriteToTrack = (f: Favourite): Track => ({
  identifier: f.identifier, filename: f.filename, title: f.title, creator: f.creator,
  date: f.date, duration: f.duration, station: f.station, regions: f.regions, genres: f.genres,
  ...(f.audioUrl ? {audioUrl: f.audioUrl} : {}), ...(f.parts ? {parts: f.parts} : {}),
});


// ── Backing up ────────────────────────────────────────────────────────────────────────────────
// Nothing to see or do: favourites are kept safe quietly. They're saved on the radio's server under a
// private code kept in this browser, every time they change, and checked against it whenever the radio is
// opened. A second copy (with the code) is kept in another of the browser's stores (IndexedDB), since
// browsers sometimes clear one and not the other (Safari, after a week without a visit), and the radio
// restores from whichever survives. The radio's address with ?favourites=<code> also brings them back on
// any device. Copies are always merged, never overwritten (shared/favourites-backup.ts).

/** This browser's private backup code ('' until the first backup). */
export const $backupCode = persistentAtom<string>('radio:favourites-code', '');

export type BackupState = 'idle' | 'saving' | 'saved' | 'offline' | 'unavailable';
/** How the backup is doing: saved, saving, offline (will try again), or unavailable on this server. */
export const $backupState = atom<BackupState>('idle');

export function backupLink(code = $backupCode.get()): string {
  if (!code || typeof location === 'undefined') return '';
  return `${location.origin}${location.pathname}?favourites=${code}`;
}

const localCopy = (): FavouritesBackup => ({
  favourites: $favourites.get() as unknown as FavouritesBackup['favourites'],
  removed: $favouritesRemoved.get(),
});

let applying = false;
function applyLocally(merged: FavouritesBackup) {
  if (sameBackup(merged, localCopy())) return;
  applying = true;
  try {
    $favourites.set(merged.favourites.map(f => ({...f, regions: (f.regions as string[]) ?? [], genres: (f.genres as string[]) ?? []})) as unknown as Favourite[]);
    $favouritesRemoved.set(merged.removed);
  } finally {
    applying = false;
  }
}

let syncing: Promise<void> | null = null;
let again = false;

/** Merge this browser's favourites with the backup, both ways. Safe to call any time. */
export function syncFavourites(): Promise<void> {
  if (syncing) { again = true; return syncing; }
  syncing = (async () => {
    do {
      again = false;
      const local = localCopy();
      let code = $backupCode.get();
      // Nothing to back up yet, and no backup to fetch: wait until there's a first favourite.
      if (!code && !local.favourites.length && !Object.keys(local.removed).length) { $backupState.set('idle'); return; }
      if (!BACKUP_CODE.test(code)) { code = newBackupCode(); $backupCode.set(code); }
      $backupState.set('saving');
      try {
        const url = apiUrl(`api/favourites/${code}`);
        const fetched = await fetch(url, {cache: 'no-store'});
        if (fetched.status === 404 || fetched.status === 503) { $backupState.set('unavailable'); return; }
        if (!fetched.ok) throw new Error(`backup ${fetched.status}`);
        const saved = cleanBackup(await fetched.json());
        const merged = mergeBackups(saved, localCopy());
        applyLocally(merged);
        if (!sameBackup(merged, saved)) {
          const posted = await fetch(url, {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(merged)});
          if (!posted.ok) throw new Error(`backup ${posted.status}`);
          applyLocally(mergeBackups(cleanBackup(await posted.json()), localCopy()));
        }
        $backupState.set('saved');
      } catch {
        $backupState.set('offline');
      }
    } while (again);
  })().finally(() => { syncing = null; });
  return syncing;
}

// The second copy, in IndexedDB.
type Mirror = FavouritesBackup & {code: string};
function openMirror(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise(resolve => {
    try {
      const request = indexedDB.open('anamnesis-favourites', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('copy');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
async function readMirror(): Promise<Mirror | null> {
  const db = await openMirror();
  if (!db) return null;
  return new Promise(resolve => {
    try {
      const get = db.transaction('copy').objectStore('copy').get('latest');
      get.onsuccess = () => resolve(get.result ?? null);
      get.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}
async function writeMirror() {
  const db = await openMirror();
  if (!db) return;
  try {
    const copy: Mirror = {code: $backupCode.get(), ...localCopy()};
    db.transaction('copy', 'readwrite').objectStore('copy').put(JSON.parse(JSON.stringify(copy)), 'latest');
  } catch { /* the server copy still stands */ }
}
/** Take back anything the second copy has that this browser's main store has lost (the code included). */
async function restoreFromMirror() {
  const mirror = await readMirror();
  if (!mirror) return;
  if (!BACKUP_CODE.test($backupCode.get()) && BACKUP_CODE.test(mirror.code ?? '')) $backupCode.set(mirror.code);
  applyLocally(mergeBackups(cleanBackup(mirror), localCopy()));
}

let started = false;
/**
 * Start backing up: take in a backup link the radio was opened with, ask the browser to keep this site's
 * storage, sync now, after every change, and when the radio comes back into view.
 */
export function startFavouritesBackup() {
  if (started || typeof window === 'undefined') return;
  started = true;
  const params = new URLSearchParams(location.search);
  const linked = params.get('favourites');
  if (linked !== null) {
    // Opened with a backup link: use that backup from now on (what's here is merged into it, not lost).
    if (BACKUP_CODE.test(linked)) $backupCode.set(linked);
    params.delete('favourites');
    const rest = params.toString();
    history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
  }
  // Ask the browser not to clear this site's storage to make room (granted quietly, or not at all).
  void navigator.storage?.persist?.().catch(() => {});
  void restoreFromMirror().finally(() => { void syncFavourites().finally(() => void writeMirror()); });
  let timer: ReturnType<typeof setTimeout> | undefined;
  const soon = () => {
    void writeMirror();
    if (applying) return;
    clearTimeout(timer);
    timer = setTimeout(() => void syncFavourites().finally(() => void writeMirror()), 1500);
  };
  $favourites.listen(soon);
  $favouritesRemoved.listen(soon);
  // Pick up changes made on another device when the radio comes back into view (at most once a minute),
  // and try again after being offline.
  let last = Date.now();
  const back = () => {
    if (document.visibilityState !== 'visible') return;
    if ($backupState.get() === 'offline' || Date.now() - last > 60_000) { last = Date.now(); void syncFavourites(); }
  };
  window.addEventListener('focus', back);
  window.addEventListener('online', back);
  document.addEventListener('visibilitychange', back);
}

// ── Sharing ───────────────────────────────────────────────────────────────────────────────────
// A favourite's share link opens the public radio ready to play that broadcast (?listen=...). Everything
// needed to play and show it travels in the link itself, so it works for anyone, without an account.

/** Where shared links point: the public radio, even from a copy running on your own computer. */
export const PUBLIC_SITE = 'https://anamnesis.fm/';

/** A broadcast someone shared, waiting for play to be pressed (browsers won't start sound by themselves). */
export const $sharedBroadcast = atom<Favourite | null>(null);

const toBase64Url = (text: string) => {
  let binary = '';
  for (const b of new TextEncoder().encode(text)) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromBase64Url = (value: string) => {
  const binary = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
  return new TextDecoder().decode(Uint8Array.from(binary, c => c.charCodeAt(0)));
};

export function shareLink(f: Favourite): string {
  const compact: Record<string, unknown> = {i: f.identifier, f: f.filename, t: f.title};
  if (f.creator) compact.c = f.creator;
  if (f.station) compact.s = f.station;
  if (f.date) compact.d = f.date;
  if (f.duration) compact.l = f.duration;
  if (f.regions?.length) compact.r = f.regions;
  if (f.genres?.length) compact.g = f.genres;
  if (f.audioUrl) compact.a = f.audioUrl;
  if (f.parts?.length) compact.p = f.parts.map(p => [p.name, p.duration ?? '']);
  return `${PUBLIC_SITE}?listen=${toBase64Url(JSON.stringify(compact))}`;
}

/** The broadcast in a share link's ?listen= value, or null if it isn't one. */
export function readShared(value: string): Favourite | null {
  try {
    const c = JSON.parse(fromBase64Url(value)) as Record<string, unknown>;
    const parts = Array.isArray(c.p) ? (c.p as unknown[]).map(p => Array.isArray(p) ? {name: String(p[0]), duration: String(p[1] ?? '')} : null) : undefined;
    const cleaned = cleanBackup({favourites: [{
      identifier: c.i, filename: c.f, title: c.t, creator: c.c, station: c.s, date: c.d, duration: c.l,
      regions: c.r, genres: c.g, audioUrl: c.a, parts: parts?.filter(Boolean).map(p => p!.duration ? p : {name: p!.name}), savedAt: 0,
    }]}).favourites[0];
    return cleaned ? (cleaned as unknown as Favourite) : null;
  } catch {
    return null;
  }
}

/** If the radio was opened with a share link, take the broadcast out of the address and return it. */
export function takeSharedLink(): Favourite | null {
  if (typeof location === 'undefined') return null;
  const params = new URLSearchParams(location.search);
  const value = params.get('listen');
  if (value === null) return null;
  params.delete('listen');
  const rest = params.toString();
  history.replaceState(history.state, '', `${location.pathname}${rest ? `?${rest}` : ''}${location.hash}`);
  return readShared(value);
}
