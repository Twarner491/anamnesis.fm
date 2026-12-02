// What counts as a playable broadcast in an archive.org item. Used by the API (which picks the files
// the player gets) and by the station index (so the dials only offer what will actually play).
import { MIN_RECORDING_SECONDS, lengthSeconds } from './stations.ts';

export interface ArchiveFile {
  name: string;
  format?: string;
  size?: string;
  length?: string;
  title?: string;
  source?: string;
  private?: string | boolean;
}

export interface ArchiveItemData {
  is_dark?: boolean;
  metadata?: Record<string, unknown>;
  files?: ArchiveFile[];
}

export interface PlayableFile { name: string; title: string; duration?: string; size?: string }
export interface BroadcastPart { name: string; duration: string }

export interface Playable {
  /** Files that are each a whole broadcast */
  audioFiles: PlayableFile[];
  /** Or: one broadcast stored as several files, in playing order */
  parts: BroadcastPart[];
}

const AUDIO = /\.(mp3|ogg)$/i;

/**
 * archive.org has taken it down. (Items marked "access-restricted" still stream their MP3s in full,
 * e.g. BBC Radio 6 Music and Pacifica, so that mark alone doesn't rule anything out.)
 */
export function isLocked(data: ArchiveItemData): boolean {
  return data.is_dark === true;
}

/** The whole broadcasts an item holds, by the same rules everywhere. */
export function playableAudio(data: ArchiveItemData, allowShort = false): Playable {
  if (isLocked(data)) return {audioFiles: [], parts: []};
  const minimum = allowShort ? 5 * 60 : MIN_RECORDING_SECONDS;
  const all = (data.files || [])
    .filter(f => AUDIO.test(f.name || '') && !/video/i.test(f.format || '') && f.private !== 'true' && f.private !== true)
    .map(f => ({
      name: f.name, title: f.title || f.name, duration: f.length, size: f.size,
      format: f.format || '', original: f.source === 'original',
    }));
  // Whole broadcasts only: drop clips, idents, adverts and single tracks.
  // Files with no recorded length are kept, since there's no way to tell.
  const audioFiles = all
    .filter(f => {
      const seconds = lengthSeconds(f.duration);
      return seconds === null || seconds >= minimum;
    })
    .map(({name, title, duration, size}) => ({name, title, duration, size}));
  // A whole broadcast stored in numbered parts (introductions, tunes, interviews...) plays as one.
  return {audioFiles, parts: audioFiles.length ? [] : broadcastParts(all, minimum)};
}

export const isPlayable = (data: ArchiveItemData, allowShort = false) => {
  const {audioFiles, parts} = playableAudio(data, allowShort);
  return audioFiles.length > 0 || parts.length > 1;
};

/**
 * A broadcast that archive.org holds as several files, in order: one copy of each part (the uploaded
 * originals, else the most complete MP3 set, else Ogg), sorted by name ("01-…", "02-…"). Only when
 * every part has a known length and together they make a whole broadcast.
 */
export function broadcastParts(
  files: Array<{name: string; duration?: string; format: string; original: boolean}>,
  minimum: number,
): BroadcastPart[] {
  const sets = new Map<string, typeof files>();
  for (const f of files) {
    const key = f.original ? 'original' : f.format.toLowerCase();
    sets.set(key, [...(sets.get(key) || []), f]);
  }
  const isMp3 = (set: typeof files) => set.every(f => /\.mp3$/i.test(f.name));
  const ranked = [...sets.entries()].sort(([a, x], [b, y]) =>
    Number(b === 'original' && isMp3(y)) - Number(a === 'original' && isMp3(x)) ||
    Number(isMp3(y)) - Number(isMp3(x)) || y.length - x.length);
  for (const [, set] of ranked) {
    if (set.length < 2) continue;
    const seconds = set.map(f => lengthSeconds(f.duration));
    if (seconds.some(s => s === null)) continue;
    if (seconds.reduce<number>((sum, s) => sum + (s ?? 0), 0) < minimum) continue;
    return [...set]
      .sort((a, b) => a.name.localeCompare(b.name, undefined, {numeric: true}))
      .map(f => ({name: f.name, duration: f.duration!}));
  }
  return [];
}
