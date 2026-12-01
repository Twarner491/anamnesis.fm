import { useStore } from '@nanostores/react';
import { useRef, useEffect, useState } from 'react';
import { $currentTrack, $currentEra, $timeDisplay, $isPlaying, $isLoading, $isPoweredOn, $playbackError } from '../../stores/player';
import { $era } from '../../stores/filters';
import { $inFavourites, $favouriteKeys, canFavourite, toggleFavourite } from '../../stores/favourites';
import { ERA_RANGES, FM_RANGE, yearFrequency } from '../../lib/constants';
import './DisplayPanel.css';

export function DisplayPanel() {
  const currentTrack = useStore($currentTrack);
  const currentEra = useStore($currentEra);
  const timeDisplay = useStore($timeDisplay);
  const isPlaying = useStore($isPlaying);
  const isLoading = useStore($isLoading);
  const isPoweredOn = useStore($isPoweredOn);
  const selectedEra = useStore($era);
  const playbackError = useStore($playbackError);
  const inFavourites = useStore($inFavourites);
  const favouriteKeys = useStore($favouriteKeys);
  const heartable = isPoweredOn && canFavourite(currentTrack);
  const hearted = heartable && favouriteKeys.has(`${currentTrack!.identifier}/${currentTrack!.filename}`);

  // Check if title needs to scroll
  const titleRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [shouldScroll, setShouldScroll] = useState(false);
  const [isMounted, setIsMounted] = useState(false);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    if (titleRef.current && containerRef.current) {
      const titleWidth = titleRef.current.scrollWidth;
      const containerWidth = containerRef.current.clientWidth;
      setShouldScroll(titleWidth > containerWidth);
    }
  }, [currentTrack?.title]);

  // Calculate FM frequency from selected era (only after mount to avoid hydration mismatch)
  const getFrequency = () => {
    if (!isMounted || !selectedEra) return FM_RANGE.min;
    const era = ERA_RANGES.find(e => e.query === selectedEra);
    if (!era) return FM_RANGE.min;
    const ratio = era.position / 180;
    return FM_RANGE.min + ratio * (FM_RANGE.max - FM_RANGE.min);
  };

  // Once a broadcast is playing (not while tuning), the dial reads its year (1946 → 46 MHz); undated ones keep the era's frequency.
  const frequency = (isMounted && isPoweredOn && isPlaying && !isLoading && yearFrequency(currentTrack?.date)) || getFrequency().toFixed(1);
  const eraLabel = isMounted ? (ERA_RANGES.find(e => e.query === selectedEra)?.label || 'ALL') : 'ALL';

  return (
    <div className={`display-panel ${!isPoweredOn ? 'display-off' : ''}`}>
      <div className="crt-overlay" />
      <div className="display-content">
        {/* Top row: Frequency and era */}
        <div className="display-row display-header">
          <div className="frequency-block">
            <span className="frequency-display">{frequency}</span>
            <span className="frequency-unit">MHz</span>
          </div>
          <div className="era-block">
            {isMounted && inFavourites && <span className="era-favourites" title="Playing from favourites">FAVS</span>}
            <span className="era-label">{eraLabel}</span>
          </div>
        </div>

        {/* Track info */}
        <div className="track-info">
          {!isPoweredOn ? (
            <div className="track-empty">
              <span className="no-signal-text">NO SIGNAL</span>
            </div>
          ) : isLoading ? (
            <div className="track-loading">
              <span className="loading-text">TUNING</span>
              <span className="loading-dots">...</span>
            </div>
          ) : !currentTrack ? (
            <div className="track-empty" />
          ) : (
            <>
              <div className="track-title-container" ref={containerRef}>
                <div
                  className={`track-title ${shouldScroll ? 'scrolling' : ''}`}
                  ref={titleRef}
                >
                  {currentTrack.title}
                  {shouldScroll && <span className="title-spacer"> - </span>}
                  {shouldScroll && currentTrack.title}
                </div>
              </div>
              <div className="track-meta">
                {currentTrack.creator && <span className="track-creator">{currentTrack.creator}</span>}
                {currentTrack.date && <span className="track-date">{currentTrack.date}</span>}
                {heartable && (
                  <button
                    type="button"
                    className={`track-heart ${hearted ? 'hearted' : ''}`}
                    onClick={() => toggleFavourite(currentTrack)}
                    aria-pressed={hearted}
                    title={hearted ? 'Remove from favourites' : 'Keep this broadcast in favourites'}
                  >
                    {hearted ? '♥ SAVED' : '♡ SAVE'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>

        {/* Bottom row: Time and status */}
        <div className="display-row display-footer">
          <div className="time-display">
            <span className="time-current">{timeDisplay.current}</span>
            <span className="time-separator">/</span>
            <span className="time-total">{timeDisplay.total}</span>
          </div>
          <div className="status-display">
            {playbackError ? (
              <span className="status-error">{playbackError}</span>
            ) : isLoading ? (
              <span className="status-loading">TUNING</span>
            ) : isPlaying ? (
              <span className="status-playing">PLAYING</span>
            ) : currentTrack ? (
              <span className="status-paused">PAUSED</span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}
