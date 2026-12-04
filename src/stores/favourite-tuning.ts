import { atom } from 'nanostores';
import { $currentTrack } from './player';

/**
 * While a favourite is being tuned in: which one (so the save key is already pressed down), and
 * whether the dials are turning themselves to it (so they glide there rather than jump).
 */
export const $tuningFavourite = atom<string | null>(null);
export const $dialsTurning = atom(false);

const TURN_MS = 1400; // a little longer than the dials' glide
let stopWatching: (() => void) | null = null;
let fallback: ReturnType<typeof setTimeout> | undefined;
let settle: ReturnType<typeof setTimeout> | undefined;

function finish() {
  stopWatching?.();
  stopWatching = null;
  clearTimeout(fallback);
  $tuningFavourite.set(null);
  $dialsTurning.set(false);
}

export function startFavouriteTuning(favourite: { identifier: string; filename: string }) {
  finish();
  clearTimeout(settle);
  const key = `${favourite.identifier}/${favourite.filename}`;
  $tuningFavourite.set(key);
  $dialsTurning.set(true);
  // The dials are set the moment the favourite starts tuning in; let them finish turning, then let go.
  stopWatching = $currentTrack.subscribe(track => {
    if (track && `${track.identifier}/${track.filename}` === key) {
      stopWatching?.();
      stopWatching = null;
      settle = setTimeout(finish, TURN_MS);
    }
  });
  fallback = setTimeout(finish, 12000);
}
