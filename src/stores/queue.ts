import { atom, computed } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import type { Track } from '../types';

// Queue of upcoming tracks
export const $queue = atom<Track[]>([]);

// History of played tracks (most recent first)
export const $history = atom<Track[]>([]);

/** Broadcasts played lately (most recent first), kept between visits so the radio can steer away from repeats. */
export interface RecentPlay { id: string; station?: string }
export const $recentPlays = persistentAtom<RecentPlay[]>('radio:recent', [], {
  encode: JSON.stringify,
  decode: (value) => {
    try {
      const parsed = JSON.parse(value);
      return Array.isArray(parsed) ? parsed.filter(p => p && typeof p.id === 'string') : [];
    } catch {
      return [];
    }
  },
});
export function notePlayed(track: Track) {
  const play: RecentPlay = {id: track.identifier, ...(track.station ? {station: track.station} : {})};
  $recentPlays.set([play, ...$recentPlays.get().filter(p => p.id !== play.id)].slice(0, 300));
}

// Computed: queue length
export const $queueLength = computed($queue, (q) => q.length);

// Computed: has tracks in queue
export const $hasQueue = computed($queue, (q) => q.length > 0);

// Computed: next track preview
export const $nextTrack = computed($queue, (q) => q[0] ?? null);

// Actions
export function addToQueue(tracks: Track[]) {
  $queue.set([...$queue.get(), ...tracks]);
}

/**
 * Queue a broadcast where it won't follow one from the same station, if there's such a place:
 * at the end, or else the latest gap between two other stations. `playing` is the station on now.
 */
export function queueApart(track: Track, playing?: string) {
  const queue = $queue.get();
  const station = track.station;
  const before = (i: number) => (i === 0 ? playing : queue[i - 1].station);
  const fits = (i: number) => !station || (before(i) !== station && (i === queue.length || queue[i].station !== station));
  let at = queue.length;
  if (!fits(at)) for (let i = queue.length - 1; i >= 0; i--) if (fits(i)) { at = i; break; }
  $queue.set([...queue.slice(0, at), track, ...queue.slice(at)]);
}

export function prependToQueue(tracks: Track[]) {
  $queue.set([...tracks, ...$queue.get()]);
}

export function skipToNext(): Track | null {
  const queue = $queue.get();
  if (queue.length === 0) return null;

  const [next, ...rest] = queue;
  $queue.set(rest);
  return next;
}

export function addToHistory(track: Track) {
  const history = $history.get();
  // Keep last 50 tracks in history
  $history.set([track, ...history].slice(0, 50));
}

export function clearQueue() {
  $queue.set([]);
}

export function clearHistory() {
  $history.set([]);
}

export function shuffleQueue() {
  const queue = [...$queue.get()];
  // Fisher-Yates shuffle
  for (let i = queue.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [queue[i], queue[j]] = [queue[j], queue[i]];
  }
  $queue.set(queue);
}

// Remove a specific track from queue by index
export function removeFromQueue(index: number) {
  const queue = $queue.get();
  if (index >= 0 && index < queue.length) {
    $queue.set([...queue.slice(0, index), ...queue.slice(index + 1)]);
  }
}
