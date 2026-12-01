import { useStore } from '@nanostores/react';
import { $era, $location, $genre, setEra } from '../../stores/filters';
import { isAvailable } from '../../lib/availability';
import { $isPoweredOn, $currentTrack, $isPlaying, $isLoading } from '../../stores/player';
import { $mode, $favourites } from '../../stores/favourites';
import { ERA_RANGES, FM_RANGE, yearFrequency } from '../../lib/constants';
import { useRef, useState, useCallback, useEffect } from 'react';
import './TimelineDial.css';

export function TimelineDial() {
  const currentEra = useStore($era);
  const location = useStore($location);
  const genre = useStore($genre);
  // Availability depends on the tab and on what has been hearted.
  useStore($mode);
  useStore($favourites);
  // Eras with too few stations for the current region and genre are greyed out and skipped.
  const availableEras = ERA_RANGES.filter((era) => isAvailable(era.query, location, genre));
  const isPoweredOn = useStore($isPoweredOn);
  const currentTrack = useStore($currentTrack);
  const isPlaying = useStore($isPlaying);
  const isLoading = useStore($isLoading);
  const sliderRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  // Initialize with 0 for SSR, then sync after mount
  const [position, setPosition] = useState(0);
  // Track latest position during drag (to avoid React state async issues)
  const latestPositionRef = useRef(0);

  // Get current position from era (0-100%)
  const getCurrentPosition = useCallback(() => {
    if (!currentEra) return 0;
    const era = ERA_RANGES.find((e) => e.query === currentEra);
    return era ? (era.position / 180) * 100 : 0;
  }, [currentEra]);

  // Sync position after mount (fixes hydration mismatch)
  useEffect(() => {
    setIsMounted(true);
    const pos = getCurrentPosition();
    setPosition(pos);
    latestPositionRef.current = pos;
  }, []);

  // Sync position when era changes externally (after mount)
  useEffect(() => {
    if (isMounted) {
      const pos = getCurrentPosition();
      setPosition(pos);
      latestPositionRef.current = pos;
    }
  }, [currentEra, isMounted, getCurrentPosition]);

  const getEraFromPosition = useCallback((pos: number) => {
    // Convert position (0-100) to rotation (0-180)
    const rotation = (pos / 100) * 180;

    // Find closest available era
    let closest = availableEras[0] || ERA_RANGES[0];
    let minDiff = Infinity;

    for (const era of availableEras) {
      const diff = Math.abs(era.position - rotation);
      if (diff < minDiff) {
        minDiff = diff;
        closest = era;
      }
    }

    return closest;
  }, [availableEras]);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (!isPoweredOn) return; // Disable when powered off
    setIsDragging(true);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    updatePositionFromEvent(e);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!isDragging || !sliderRef.current) return;
    updatePositionFromEvent(e);
  };

  const updatePositionFromEvent = (e: React.PointerEvent) => {
    if (!sliderRef.current) return;

    const rect = sliderRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const percent = Math.max(0, Math.min(100, (x / rect.width) * 100));
    setPosition(percent);
    latestPositionRef.current = percent;
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);

    // Use ref to get the latest position (avoids React state async issues)
    const finalPosition = latestPositionRef.current;

    // Snap to nearest era
    const era = getEraFromPosition(finalPosition);
    const newPosition = (era.position / 180) * 100;
    setPosition(newPosition);
    latestPositionRef.current = newPosition;

    // Update store
    console.log('[TimelineDial] Setting era to:', era.query);
    setEra(era.query);
  };

  // Click on era marker to jump to it
  const handleEraClick = (era: typeof ERA_RANGES[number]) => {
    if (!isPoweredOn) return; // Disable when powered off
    if (!availableEras.includes(era)) return;
    const newPosition = (era.position / 180) * 100;
    setPosition(newPosition);
    latestPositionRef.current = newPosition;
    console.log('[TimelineDial] Click - Setting era to:', era.query);
    setEra(era.query);
  };

  // Calculate displayed frequency
  // Once a broadcast is playing, the readout shows its year (1946 → 46 MHz), as on the display.
  const frequency = (isMounted && isPoweredOn && isPlaying && !isLoading && yearFrequency(currentTrack?.date))
    || (FM_RANGE.min + (position / 100) * (FM_RANGE.max - FM_RANGE.min)).toFixed(1);
  const currentEraLabel = getEraFromPosition(position);

  return (
    <div className={`timeline-tuner ${!isPoweredOn ? 'power-off' : ''}`}>
      <div className="tuner-header">
        <span className="tuner-title">Timeline Tuner</span>
      </div>

      {/* Horizontal slider for desktop */}
      <div className="tuner-slider-container">
        {/* Era markers above the track */}
        <div className="era-markers">
          {ERA_RANGES.map((era) => (
            <button
              key={era.id}
              className={`era-marker ${isMounted && era.query === currentEra ? 'active' : ''} ${isMounted && !availableEras.includes(era) ? 'unavailable' : ''}`}
              disabled={isMounted && !availableEras.includes(era)}
              title={isMounted && !availableEras.includes(era) ? 'Not enough stations for this decade yet' : undefined}
              style={{
                '--marker-position': `${(era.position / 180) * 100}%`,
              } as React.CSSProperties}
              onClick={() => handleEraClick(era)}
              type="button"
            >
              {era.label}
            </button>
          ))}
        </div>

        {/* Slider track */}
        <div
          ref={sliderRef}
          className={`tuner-track ${isDragging ? 'dragging' : ''}`}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onPointerLeave={handlePointerUp}
        >
          {/* Track fill */}
          <div
            className="track-fill"
            style={{ width: `${position}%` }}
          />

          {/* Tick marks on track */}
          <div className="track-ticks">
            {ERA_RANGES.map((era) => (
              <div
                key={era.id}
                className={`track-tick ${isMounted && era.query === currentEra ? 'active' : ''} ${isMounted && !availableEras.includes(era) ? 'unavailable' : ''}`}
                style={{
                  '--tick-position': `${(era.position / 180) * 100}%`,
                } as React.CSSProperties}
              />
            ))}
          </div>

          {/* Slider thumb */}
          <div
            className="tuner-thumb"
            style={{ left: `${position}%` }}
          >
            <div className="thumb-indicator" />
          </div>
        </div>
      </div>

      {/* Digital readout */}
      <div className="tuner-readout">
        <div className="frequency-display">
          <span className="freq-value">{frequency}</span>
          <span className="freq-unit">MHz</span>
        </div>
        <div className="era-display">{currentEraLabel.label}</div>
      </div>
    </div>
  );
}
