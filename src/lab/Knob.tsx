import type { WheelEvent, MouseEvent, KeyboardEvent } from 'react';

/**
 * A rotary knob for the lab skins. Click its right half (or scroll up, or press →) to turn it up a
 * step, its left half to turn it down. `turn` is how far round it is, 0 to 1.
 */
export function Knob({ turn, onStep, label, className = '', size = 64 }: {
  turn: number; onStep: (by: number) => void; label: string; className?: string; size?: number;
}) {
  const angle = -135 + Math.max(0, Math.min(1, turn)) * 270;
  const click = (e: MouseEvent<HTMLButtonElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onStep(e.clientX - r.left < r.width / 2 ? -1 : 1);
  };
  const wheel = (e: WheelEvent<HTMLButtonElement>) => onStep(e.deltaY > 0 || e.deltaX > 0 ? 1 : -1);
  const key = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); onStep(1); }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); onStep(-1); }
  };
  return (
    <button type="button" className={`lab-knob ${className}`} style={{ width: size, height: size }}
      onClick={click} onWheel={wheel} onKeyDown={key} aria-label={`${label}: click the left or right side to turn`}>
      <span className="lab-knob-cap" style={{ transform: `rotate(${angle}deg)` }}>
        <span className="lab-knob-mark" />
      </span>
    </button>
  );
}
