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

/** Which tab the radio is on: the whole archive, or only hearted broadcasts. */
export const $mode = persistentAtom<'radio' | 'favourites'>('radio:mode', 'radio', {
  encode: String,
  decode: (value: string) => value === 'favourites' ? 'favourites' : 'radio',
});
export const $inFavourites = computed($mode, (mode) => mode === 'favourites');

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

/** Favourites as text, to carry them to another browser or the menu bar radio (each keeps its own). */
const CODE_LABEL = 'anamnesis.fm favourites: ';
export function favouritesCode(list = $favourites.get()): string {
  return CODE_LABEL + JSON.stringify(list);
}

/** Add favourites from a copied code. Returns how many were new; throws if the text isn't a favourites code. */
export function addFavourites(text: string): number {
  const json = text.trim().replace(/^anamnesis\.fm favourites:\s*/i, '');
  let parsed: unknown;
  try { parsed = JSON.parse(json); } catch { throw new Error('not a favourites code'); }
  if (!Array.isArray(parsed)) throw new Error('not a favourites code');
  const incoming = parsed.filter((f): f is Favourite =>
    !!f && typeof f.identifier === 'string' && typeof f.filename === 'string' && typeof f.title === 'string');
  if (parsed.length && !incoming.length) throw new Error('not a favourites code');
  const have = new Set($favourites.get().map(keyOf));
  const fresh = incoming.filter(f => !have.has(keyOf(f)) && have.add(keyOf(f)))
    .map(f => ({...f, regions: f.regions ?? [], genres: f.genres ?? []}));
  if (fresh.length) {
    $favourites.set([...$favourites.get(), ...fresh].sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0)));
  }
  return fresh.length;
}

export function setMode(mode: 'radio' | 'favourites') {
  $mode.set(mode);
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
