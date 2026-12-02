import { atom, computed } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import { parseEra } from '../../shared/stations';
import { LOCATIONS } from '../lib/constants';
import type { Track } from '../types';

/** A broadcast the listener has hearted. Kept in this browser only. */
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
