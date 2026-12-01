import { useStore } from '@nanostores/react';
import { $isPlaying, $isLoading, $isPoweredOn, $currentTrack, powerOn, powerOff } from '../../stores/player';
import { $favouriteKeys, canFavourite, toggleFavourite } from '../../stores/favourites';
import { $queueLength } from '../../stores/queue';
import { getAudioManager } from '../../lib/audio-manager';
import './ControlButtons.css';

export function ControlButtons() {
  const isPlaying = useStore($isPlaying);
  const isLoading = useStore($isLoading);
  const isPoweredOn = useStore($isPoweredOn);
  const queueLength = useStore($queueLength);
  const currentTrack = useStore($currentTrack);
  const favouriteKeys = useStore($favouriteKeys);
  const heartable = isPoweredOn && canFavourite(currentTrack);
  const hearted = heartable && favouriteKeys.has(`${currentTrack!.identifier}/${currentTrack!.filename}`);

  const handlePowerToggle = async () => {
    if (isPoweredOn) {
      powerOff();
    } else {
      powerOn();
      // Start fetching tracks when powered on
      if (typeof window !== 'undefined') {
        const audioManager = getAudioManager();
        await audioManager.start();
      }
    }
  };

  const handlePlayPause = async () => {
    if (!isPoweredOn) return;

    if (typeof window !== 'undefined') {
      const audioManager = getAudioManager();
      await audioManager.toggle();
    }
  };

  const handleSkip = async () => {
    if (!isPoweredOn) return;

    if (typeof window !== 'undefined') {
      const audioManager = getAudioManager();
      await audioManager.skip();
    }
  };

  return (
    <div className={`control-buttons ${!isPoweredOn ? 'power-off' : ''}`}>
      {/* Power button */}
      <button
        className={`control-button power-button ${isPoweredOn ? 'active' : ''}`}
        onClick={handlePowerToggle}
        type="button"
        aria-label={isPoweredOn ? 'Power off' : 'Power on'}
      >
        <svg viewBox="0 0 24 24" className="button-icon">
          <path
            d="M12 3v9M18.36 6.64a9 9 0 1 1-12.73 0"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </button>

      {/* Playback and loading cancellation */}
      <button
        className={`control-button play-button ${isPlaying ? 'playing' : ''} ${!isPoweredOn ? 'disabled' : ''}`}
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
      </button>

      {/* Skip button */}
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
      </button>

      {/* Heart: keep this broadcast in favourites */}
      <button
        className={`control-button heart-button ${hearted ? 'hearted' : ''} ${!heartable ? 'disabled' : ''}`}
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
      </button>

      {/* Queue indicator */}
      <div className="queue-indicator">
        <span className="queue-count">{queueLength}</span>
        <span className="queue-label">QUEUE</span>
      </div>
    </div>
  );
}
