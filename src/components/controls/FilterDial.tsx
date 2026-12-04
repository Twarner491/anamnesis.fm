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

  // Sync currentIndex when options array changes (e.g., switching to/from Antarctica)
  // This prevents out-of-bounds access when options array shrinks
  useEffect(() => {
    const newIndex = getCurrentIndex();
    if (newIndex !== currentIndex || currentIndex >= options.length) {
      setCurrentIndex(newIndex);
      latestIndexRef.current = newIndex;
    }
  }, [options, currentValue]);

  // Where the press started, so a click that wobbles a pixel or two isn't taken for a drag
  const pressRef = useRef<{ x: number; y: number } | null>(null);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!isPoweredOn) return; // Disable when powered off
    setIsDragging(true);
    wasDraggingRef.current = false; // Reset on new interaction
    pressRef.current = { x: e.clientX, y: e.clientY };
    // Captured on the knob itself (not whichever mark was pressed), so the drag follows the pointer
    // all the way round, even outside the knob
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging || !dialRef.current) return;
    const press = pressRef.current;
    if (!wasDraggingRef.current && press && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 5) return;

    // Mark that we actually moved (dragged), not just clicked
    wasDraggingRef.current = true;

    const rect = dialRef.current.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    // The pointer's angle around the knob, measured clockwise from the top, as the indicator is
    const deltaX = e.clientX - centerX;
    const deltaY = e.clientY - centerY;
    const angle = (Math.atan2(deltaY, deltaX) * (180 / Math.PI) + 90 + 360) % 360;

    // Map angle to index
    const step = 360 / options.length;
    const index = Math.round(angle / step) % options.length;

    setCurrentIndex(index);
    latestIndexRef.current = index;
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);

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

  const rotation = (currentIndex / options.length) * 360;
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
      <div className="filter-value">{currentOption.query ? currentOption.label : (type === 'location' ? 'REGION' : 'GENRE')}</div>
    </div>
  );
}
