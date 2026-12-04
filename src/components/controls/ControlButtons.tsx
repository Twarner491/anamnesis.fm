import { useStore } from '@nanostores/react';
import { useState } from 'react';
import { $isPlaying, $isLoading, $isPoweredOn, $currentTrack, powerOn, powerOff } from '../../stores/player';
import { $favouriteKeys, canFavourite, toggleFavourite } from '../../stores/favourites';
import { getAudioManager } from '../../lib/audio-manager';
import { canDownload, downloadBroadcast } from '../../lib/download';
import './ControlButtons.css';

/**
 * The transport keys, like a tape deck's: a row of chunky keys under the screen. Power, play and save
 * latch down while they're on; next and download spring back.
 */
export function ControlButtons() {
  const isPlaying = useStore($isPlaying);
  const isLoading = useStore($isLoading);
  const isPoweredOn = useStore($isPoweredOn);
  const currentTrack = useStore($currentTrack);
  const favouriteKeys = useStore($favouriteKeys);
  const heartable = isPoweredOn && canFavourite(currentTrack);
  const hearted = heartable && favouriteKeys.has(`${currentTrack!.identifier}/${currentTrack!.filename}`);
  const downloadable = isPoweredOn && canDownload(currentTrack);
  // How far a download has got (0–1), or null when none is under way.
  const [saving, setSaving] = useState<number | null>(null);

  const handlePowerToggle = async () => {
    if (isPoweredOn) {
      powerOff();
    } else {
      powerOn();
      if (typeof window !== 'undefined') await getAudioManager().start();
    }
  };

  const handlePlayPause = async () => {
    if (!isPoweredOn || typeof window === 'undefined') return;
    await getAudioManager().toggle();
  };

  const handleSkip = async () => {
    if (!isPoweredOn || typeof window === 'undefined') return;
    await getAudioManager().skip();
  };

  const handleDownload = async () => {
    if (!currentTrack || saving !== null) return;
    setSaving(0);
    try {
      await downloadBroadcast(currentTrack, setSaving);
    } catch {
      // Nothing saved; the key springs back and can be pressed again.
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className={`control-buttons ${!isPoweredOn ? 'power-off' : ''}`}>
      <button
        className={`control-button power-button ${isPoweredOn ? 'active latched' : ''}`}
        onClick={handlePowerToggle}
        type="button"
        aria-pressed={isPoweredOn}
        aria-label={isPoweredOn ? 'Power off' : 'Power on'}
      >
        <svg viewBox="0 0 24 24" className="button-icon">
          <path d="M12 3v9M18.36 6.64a9 9 0 1 1-12.73 0" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <span className="key-label">POWER</span>
      </button>

      <button
        className={`control-button play-button ${isPlaying ? 'playing latched' : ''} ${!isPoweredOn ? 'disabled' : ''}`}
        onClick={handlePlayPause}
        disabled={!isPoweredOn}
        type="button"
        aria-label={isLoading ? 'Cancel loading' : isPlaying ? 'Pause' : 'Play'}
      >
        {isLoading ? (
          <div className="loading-spinner" />
        ) : isPlaying ? (
          <svg viewBox="0 0 24 24" className="button-icon">
            <rect x="6" y="5" width="4" height="14" fill="currentColor" />
            <rect x="14" y="5" width="4" height="14" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="button-icon">
            <path d="M8 5v14l11-7z" fill="currentColor" />
          </svg>
        )}
        <span className="key-label">{isLoading ? 'TUNING' : isPlaying ? 'PAUSE' : 'PLAY'}</span>
      </button>

      <button
        className={`control-button skip-button ${!isPoweredOn ? 'disabled' : ''}`}
        onClick={handleSkip}
        disabled={!isPoweredOn || isLoading}
        type="button"
        aria-label="Skip to next"
      >
        <svg viewBox="0 0 24 24" className="button-icon">
          <path d="M5 5v14l11-7z" fill="currentColor" />
          <rect x="16" y="5" width="3" height="14" fill="currentColor" />
        </svg>
        <span className="key-label">NEXT</span>
      </button>

      <button
        className={`control-button heart-button ${hearted ? 'hearted latched' : ''} ${!heartable ? 'disabled' : ''}`}
        onClick={() => toggleFavourite(currentTrack)}
        disabled={!heartable}
        type="button"
        aria-pressed={hearted}
        aria-label={hearted ? 'Remove from favourites' : 'Add to favourites'}
        title={hearted ? 'Remove from favourites' : 'Add to favourites'}
      >
        <svg viewBox="0 0 24 24" className="button-icon">
          <path
            d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"
            fill={hearted ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
        <span className="key-label">{hearted ? 'SAVED' : 'SAVE'}</span>
      </button>

      <button
        className={`control-button download-button ${saving !== null ? 'saving' : ''} ${!downloadable ? 'disabled' : ''}`}
        onClick={handleDownload}
        disabled={!downloadable}
        type="button"
        aria-label="Download this broadcast"
        title="Download this broadcast"
      >
        <svg viewBox="0 0 24 24" className="button-icon">
          <path d="M12 4v11M7 10l5 5 5-5M5 20h14" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span className="key-label">{saving === null ? 'DOWNLOAD' : `${Math.round(saving * 100)}%`}</span>
      </button>
    </div>
  );
}
