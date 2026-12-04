import { useStore } from '@nanostores/react';
import { $era, $location, $genre, setLocation, setGenre } from '../../stores/filters';
import { isAvailable } from '../../lib/availability';
import { $isPoweredOn } from '../../stores/player';
import { LOCATIONS, GENRES, PENGUIN_RADIO_GENRE, isAntarctica } from '../../lib/constants';
import { useRef, useState, useEffect } from 'react';
import { $dialsTurning } from '../../stores/favourite-tuning';
import './FilterDial.css';

interface FilterDialProps {
  type: 'location' | 'genre';
}

export function FilterDial({ type }: FilterDialProps) {
  const location = useStore($location);
  const era = useStore($era);
  const genre = useStore($genre);
  const currentValue = useStore(type === 'location' ? $location : $genre);
  const isPoweredOn = useStore($isPoweredOn);
  const dialsTurning = useStore($dialsTurning);
  const setValue = type === 'location' ? setLocation : setGenre;

  // Easter egg: When Antarctica is selected, genre dial only shows Penguin Radio
  const isAntarcticaSelected = isAntarctica(location);
  const options = type === 'location'
    ? LOCATIONS
    : isAntarcticaSelected
      ? [PENGUIN_RADIO_GENRE] // Only Penguin Radio in Antarctica!
      // The genre dial offers only what the chosen region actually has (ALL is always there).
      : GENRES.filter(g => !g.query || ((!g.regional || location) && (!g.home || location === g.home) && isAvailable(null, location, g.query)));

  // A region is skipped only if it has nothing at all: choosing it makes the genre and era give way.
  // A genre is skipped if the chosen region has none of it in any era: the era gives way.
  const available = options.map((option) => type === 'location'
    ? isAvailable(null, option.query, null)
    : isAvailable(null, location, option.query));
  const nearestAvailable = (index: number) => {
    if (available[index]) return index;
    for (let step = 1; step < options.length; step++) {
      for (const candidate of [index + step, index - step]) {
        const i = (candidate + options.length) % options.length;
        if (available[i]) return i;
      }
    }
    return 0;
  };

  // Track previous Antarctica state to detect when leaving
  const wasAntarcticaRef = useRef(isAntarcticaSelected);

  // Auto-set genre to Penguin Radio when Antarctica is selected
  // Reset genre to ALL when leaving Antarctica
  useEffect(() => {
    if (type === 'genre') {
      if (isAntarcticaSelected) {
        setGenre(PENGUIN_RADIO_GENRE.query);
      } else if (wasAntarcticaRef.current && !isAntarcticaSelected) {
        // Leaving Antarctica - reset genre to ALL
        setGenre(null);
      }
      wasAntarcticaRef.current = isAntarcticaSelected;
    }
  }, [type, isAntarcticaSelected]);

  const dialRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  // Track if we just finished a drag to prevent click from firing
  const wasDraggingRef = useRef(false);

  // Find current index
  const getCurrentIndex = () => {
    if (!currentValue) return 0;
    const idx = options.findIndex((o) => o.query === currentValue);
    return idx >= 0 ? idx : 0;
  };

  const [currentIndex, setCurrentIndex] = useState(getCurrentIndex());

  // Track the latest index during drag (to avoid React state async issues)
  const latestIndexRef = useRef(currentIndex);

  // Sync currentIndex when the options really change (e.g. switching to/from Antarctica) or the
  // value is set from elsewhere. Keyed by the options' ids: the genre list is rebuilt on every render,
  // and following the array itself snapped the dial back to its stored value mid-drag.
  const optionsKey = options.map(o => o.id).join('|');
  useEffect(() => {
    const newIndex = getCurrentIndex();
    if (newIndex !== currentIndex || currentIndex >= options.length) {
      setCurrentIndex(newIndex);
      latestIndexRef.current = newIndex;
    }
  }, [optionsKey, currentValue]);

  // Turned like a knob in Logic or an audio plugin: press and drag up to turn it clockwise, down to
  // turn it back (sideways movement is ignored). It moves smoothly under the pointer and settles on the
  // nearest position when let go; it stops at either end rather than wrapping round. Hold Shift for
  // finer control. Option-click the knob, or double-click its readout, to set it back to its start (everything). A click that wobbles a
  // pixel or two isn't taken for a drag.
  const pressRef = useRef<{ x: number; y: number; pos: number; lastY: number } | null>(null);
  const [dragPos, setDragPos] = useState<number | null>(null);
  const STEP_PX = 12;

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!isPoweredOn) return; // Disable when powered off
    if (e.altKey) {
      // Option-click: back to the start, as in Logic
      wasDraggingRef.current = true; // the click that follows does nothing more
      setCurrentIndex(0);
      latestIndexRef.current = 0;
      setValue(options[0].query);
      return;
    }
    setIsDragging(true);
    wasDraggingRef.current = false; // Reset on new interaction
    pressRef.current = { x: e.clientX, y: e.clientY, pos: latestIndexRef.current, lastY: e.clientY };
    // Captured on the knob itself, so the drag carries on even when the pointer leaves it
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const press = pressRef.current;
    if (!isDragging || !press) return;
    if (!wasDraggingRef.current && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 4) return;

    // Mark that we actually moved (dragged), not just clicked
    wasDraggingRef.current = true;

    // Measured from the last move, so holding or letting go of Shift mid-drag doesn't jump
    const step = e.shiftKey ? STEP_PX * 3 : STEP_PX;
    const pos = Math.max(0, Math.min(options.length - 1, press.pos - (e.clientY - press.lastY) / step));
    press.pos = pos;
    press.lastY = e.clientY;
    setDragPos(pos);
    const index = Math.round(pos);
    if (index === latestIndexRef.current) return;

    setCurrentIndex(index);
    latestIndexRef.current = index;
  };

  const handlePointerUp = () => {
    if (!isDragging || !pressRef.current) return;
    pressRef.current = null;
    setIsDragging(false);
    setDragPos(null);

    // Only update value if we actually dragged (moved the pointer)
    if (wasDraggingRef.current) {
      const finalIndex = nearestAvailable(latestIndexRef.current);
      setCurrentIndex(finalIndex);
      latestIndexRef.current = finalIndex;
      const option = options[finalIndex];
      console.log('[FilterDial] Drag complete - Setting', type, 'to:', option.query);
      setValue(option.query);
    }
    // wasDraggingRef stays true until click event processes it
  };

  // Click to cycle through options (only if not dragging)
  const handleClick = () => {
    if (!isPoweredOn) return; // Disable when powered off

    // If we just finished dragging, ignore this click
    if (wasDraggingRef.current) {
      wasDraggingRef.current = false;
      return;
    }

    let newIndex = (currentIndex + 1) % options.length;
    while (!available[newIndex] && newIndex !== currentIndex) newIndex = (newIndex + 1) % options.length;
    setCurrentIndex(newIndex);
    latestIndexRef.current = newIndex;
    const option = options[newIndex];
    console.log('[FilterDial] Click - Setting', type, 'to:', option.query);
    setValue(option.query);
  };

  // Smoothly under the pointer while dragging; on a position otherwise
  const rotation = ((dragPos ?? currentIndex) / options.length) * 360;
  const currentOption = options[currentIndex] || options[0];

  return (
    <div className={`filter-dial ${!isPoweredOn ? 'power-off' : ''} ${dialsTurning ? 'auto-turn' : ''}`}>

      <div
        role="button"
        tabIndex={isPoweredOn ? 0 : -1}
        aria-label={`${type === 'location' ? 'Region' : 'Genre'}: ${currentOption.label}`}
        aria-disabled={!isPoweredOn}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); handleClick(); }
        }}
        ref={dialRef}
        className={`filter-knob ${isDragging ? 'dragging' : ''}`}
        style={{
          '--rotation': `${rotation}deg`,
        } as React.CSSProperties}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onLostPointerCapture={handlePointerUp}
        onClick={handleClick}
      >
        <div className="knob-indicator" />
        <div className="knob-ring">
          {options.map((option, i) => (
            <div
              key={option.id}
              className={`ring-mark ${i === currentIndex ? 'active' : ''} ${available[i] ? '' : 'unavailable'}`}
              style={{
                '--mark-angle': `${(i / options.length) * 360}deg`,
              } as React.CSSProperties}
            />
          ))}
        </div>
      </div>

      {/* No title: at its starting position (everything) the dial names itself */}
      <div
        className="filter-value"
        title="Double-click to reset"
        onDoubleClick={() => {
          // Double-click the readout: back to its starting position (everything). On the knob itself
          // quick clicks step through the positions instead.
          if (!isPoweredOn) return;
          setCurrentIndex(0);
          latestIndexRef.current = 0;
          setValue(options[0].query);
        }}
      >{currentOption.query ? currentOption.label : (type === 'location' ? 'REGION' : 'GENRE')}</div>
    </div>
  );
}
