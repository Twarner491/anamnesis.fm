import { useStore } from '@nanostores/react';
import { useEffect, useState } from 'react';
import { $isPlaying, $isLoading, $isPoweredOn, $currentTrack, powerOn, powerOff } from '../../stores/player';
import { $favouriteKeys, canFavourite, toggleFavourite } from '../../stores/favourites';
import { getAudioManager } from '../../lib/audio-manager';
import { $tuningFavourite } from '../../stores/favourite-tuning';
import { flickerOn, flickerOff, $powerFlicker } from '../../stores/power-flicker';
import { apiUrl } from '../../lib/config';
import type { Track } from '../../types';
import './ControlButtons.css';

/**
 * The transport keys, like a tape deck's: a row of chunky keys under the screen. Power, play and save
 * latch down while they're on; next and download spring back.
 */
export function ControlButtons() {
  const isPlaying = useStore($isPlaying);
  const isLoading = useStore($isLoading);
  // The power key springs up the moment it's pressed off, while the lights are still flickering away
  const goingOff = useStore($powerFlicker) === 'off';
  const isPoweredOn = useStore($isPoweredOn);
  const currentTrack = useStore($currentTrack);
  const favouriteKeys = useStore($favouriteKeys);
  const heartable = isPoweredOn && canFavourite(currentTrack);
  const tuningFavourite = useStore($tuningFavourite);
  // A favourite being tuned in is already saved, so the key is down from the moment it's chosen.
  const hearted = (heartable && favouriteKeys.has(`${currentTrack!.identifier}/${currentTrack!.filename}`))
    || (isPoweredOn && !!tuningFavourite && favouriteKeys.has(tuningFavourite));
  const downloadable = isPoweredOn && canDownload(currentTrack);
  // How far a download has got (0–1), or null when none is under way.
  const [saving, setSaving] = useState<number | null>(null);

  const handlePowerToggle = async () => {
    if (isPoweredOn) {
      // The lights ripple off and the sound fades with them, then it switches off
      flickerOff(powerOff, seconds => getAudioManager().fadeForPowerOff(seconds));
    } else {
      flickerOn();
      powerOn();
      if (typeof window !== 'undefined') await getAudioManager().start();
    }
  };

  const handlePlayPause = async () => {
    if (!isPoweredOn || typeof window === 'undefined') return;
    await getAudioManager().toggle();
  };

  // Next stays held down while it searches, and springs back up once the new broadcast is playing
  const [skipping, setSkipping] = useState(false);
  useEffect(() => {
    if (!isPoweredOn || (isPlaying && !isLoading)) setSkipping(false);
  }, [isPoweredOn, isPlaying, isLoading]);
  useEffect(() => {
    if (!skipping) return;
    const giveUp = setTimeout(() => setSkipping(false), 60000); // never stuck down for good
    return () => clearTimeout(giveUp);
  }, [skipping]);

  const handleSkip = async () => {
    if (!isPoweredOn || typeof window === 'undefined') return;
    setSkipping(true);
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
        className={`control-button power-button ${isPoweredOn && !goingOff ? 'active latched' : ''}`}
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
        className={`control-button play-button ${isPlaying || isLoading ? 'playing latched' : ''} ${!isPoweredOn ? 'disabled' : ''}`}
        onClick={handlePlayPause}
        disabled={!isPoweredOn}
        type="button"
        aria-label={isLoading ? 'Cancel loading' : isPlaying ? 'Pause' : 'Play'}
      >
        {/* While tuning it's already a pause key (pressing it stops the search), so it shows pause */}
        {isLoading || isPlaying ? (
          <svg viewBox="0 0 24 24" className="button-icon">
            <rect x="6" y="5" width="4" height="14" fill="currentColor" />
            <rect x="14" y="5" width="4" height="14" fill="currentColor" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24" className="button-icon">
            <path d="M8 5v14l11-7z" fill="currentColor" />
          </svg>
        )}
        <span className="key-label">{isLoading || isPlaying ? 'PAUSE' : 'PLAY'}</span>
      </button>

      <button
        className={`control-button skip-button ${skipping ? 'latched' : ''} ${!isPoweredOn ? 'disabled' : ''}`}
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
        className={`control-button heart-button ${hearted ? 'hearted latched' : ''} ${!isPoweredOn ? 'disabled' : !heartable ? 'inert' : ''}`}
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
        className={`control-button download-button ${saving !== null ? 'saving' : ''} ${!isPoweredOn ? 'disabled' : !downloadable ? 'inert' : ''}`}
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

/** Broadcasts that are files (not live streams or SoundCloud). */
function canDownload(track: Track | null): track is Track {
  return Boolean(track && !track.soundcloudId && !(track.audioUrl && /\.m3u8($|\?)/i.test(track.audioUrl)));
}

/** The broadcast's files: its parts, in order, or the one file. */
function filesOf(track: Track): string[] {
  return track.parts?.length ? track.parts.map(p => p.name) : [track.filename];
}

function sourceOf(track: Track, filename: string): string {
  return track.audioUrl
    ? apiUrl(`api/external?u=${encodeURIComponent(track.audioUrl)}`)
    : apiUrl(`api/stream/${encodeURIComponent(track.identifier)}/${encodeURIComponent(filename)}`);
}

/** A tidy file name: "Station – Title (1993).mp3", with a part number when there are several. */
function nameFor(track: Track, filename: string, part: number, parts: number): string {
  const year = String(track.date ?? '').slice(0, 4);
  const base = [track.station || track.creator, track.title].filter(Boolean).join(' – ') + (year && !track.title.includes(year) ? ` (${year})` : '');
  const extension = (filename.match(/\.(mp3|ogg|m4a|flac|wav|aac)$/i)?.[1] ?? 'mp3').toLowerCase();
  const safe = base.replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150) || 'anamnesis broadcast';
  return `${safe}${parts > 1 ? ` – part ${part}` : ''}.${extension}`;
}

/**
 * Save the broadcast to the computer. In a browser the file is fetched and saved straight to Downloads.
 * The menu bar app can't save files itself yet, so there each file opens in the web browser to save.
 */
async function downloadBroadcast(track: Track, progress: (share: number) => void) {
  const files = filesOf(track);
  const inMenuBarApp = typeof window !== 'undefined' && 'webkit' in window && !/Safari\//.test(navigator.userAgent);
  if (inMenuBarApp) {
    for (const file of files) {
      const url = track.audioUrl ?? `https://archive.org/download/${encodeURIComponent(track.identifier)}/${encodeURIComponent(file)}`;
      window.open(url, '_blank', 'noopener');
    }
    return;
  }
  for (const [index, file] of files.entries()) {
    const response = await fetch(sourceOf(track, file));
    if (!response.ok || !response.body) throw new Error(`download ${response.status}`);
    const total = Number(response.headers.get('content-length')) || 0;
    const reader = response.body.getReader();
    const chunks: BlobPart[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.length;
      if (total) progress((index + received / total) / files.length);
    }
    const blob = new Blob(chunks, { type: response.headers.get('content-type') ?? 'audio/mpeg' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = nameFor(track, file, index + 1, files.length);
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  }
}
