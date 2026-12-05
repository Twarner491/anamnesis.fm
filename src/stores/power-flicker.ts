import { atom } from 'nanostores';

/** The lights flickering on or off after the power key is pressed (null when they're steady). */
export const $powerFlicker = atom<'on' | 'off' | null>(null);

/** How long the off flicker takes to ripple across the radio (see Radio.css). */
const OFF_MS = 1270;
const ON_MS = 1300;
let timer: ReturnType<typeof setTimeout> | undefined;
let pending: ReturnType<typeof setTimeout> | undefined;

export function flickerOn() {
  clearTimeout(timer);
  clearTimeout(pending);
  $powerFlicker.set('on');
  timer = setTimeout(() => $powerFlicker.set(null), ON_MS);
}

/** The lights ripple off while the radio is still on, and only then is it switched off. */
export function flickerOff(switchOff: () => void, fade?: (seconds: number) => void) {
  if ($powerFlicker.get() === 'off') return; // already going off
  fade?.(OFF_MS / 1000);
  clearTimeout(timer);
  clearTimeout(pending);
  $powerFlicker.set('off');
  pending = setTimeout(() => {
    switchOff();
    $powerFlicker.set(null);
  }, OFF_MS);
}
