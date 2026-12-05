import { $queue } from '../stores/queue';
import { $isPoweredOn, powerOn } from '../stores/player';
import { useEffect, useState } from 'react';
import { getAudioManager } from '../lib/audio-manager';
import { DisplayPanel } from './radio/DisplayPanel';
import { Globe } from './radio/Globe';
import { WaveformVisualizer } from './radio/WaveformVisualizer';
import { PageMeta } from './radio/PageMeta';
import { TimelineDial } from './controls/TimelineDial';
import { FilterDial } from './controls/FilterDial';
import { ControlButtons } from './controls/ControlButtons';
import { ListenerCount } from './ListenerCount';
import { FavouritesPanel } from './radio/FavouritesPanel';
import { checkFavouritesInbox, startFavouritesBackup, takeSharedLink, $sharedBroadcast, favouriteToTrack } from '../stores/favourites';
import './Radio.css';

export function Radio() {
  // Pressing power makes the lights flicker on (or off), rippling across the radio. The class is set
  // for the length of the flicker, then taken away; a new press restarts it.
  const [flicker, setFlicker] = useState<{dir: 'on' | 'off'; n: number} | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = $isPoweredOn.listen(on => {
      clearTimeout(timer);
      setFlicker(f => ({dir: on ? 'on' : 'off', n: (f?.n ?? 0) + 1}));
      timer = setTimeout(() => setFlicker(null), 1300);
    });
    return () => { stop(); clearTimeout(timer); };
  }, []);
  useEffect(() => {
    // Opened from a share link: the dials and globe show where that broadcast is from, ready for play.
    const shared = takeSharedLink();
    if (shared) {
      $sharedBroadcast.set(shared);
      getAudioManager().showDialsFor(favouriteToTrack(shared));
    }
    if ($queue.get().length < 3) void getAudioManager().fetchMoreTracks();
    startFavouritesBackup();
    // The radio is off when first opened, but a reload of the same page (the menu bar app's page, say,
    // after the radio restarts in the background) comes back as it was, rather than switched off.
    const KEY = 'radio:on';
    try {
      if (sessionStorage.getItem(KEY) === '1' && !$isPoweredOn.get()) {
        powerOn();
        void getAudioManager().start();
      }
    } catch { /* no session storage: just starts off */ }
    return $isPoweredOn.listen(on => {
      try { sessionStorage.setItem(KEY, on ? '1' : '0'); } catch { /* ignore */ }
    });
  }, []);
  // Pick up favourites dropped into the inbox, now and whenever the radio is brought back into view.
  useEffect(() => {
    const check = () => { if (document.visibilityState === 'visible') void checkFavouritesInbox(); };
    check();
    window.addEventListener('focus', check);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('focus', check);
      document.removeEventListener('visibilitychange', check);
    };
  }, []);
  return (
    <div className={`radio ${flicker ? `power-flicker-${flicker.dir}` : ''}`}>
      <PageMeta />
      {/* Listener count - positioned in titlebar via CSS */}
      <div className="radio-listener-count">
        <ListenerCount />
      </div>
      {/* Top section - display, globe, and visualizer */}
      <div className="radio-top">
        <div className="radio-display">
          <DisplayPanel />
        </div>
        <div className="radio-side-panel">
          <Globe />
          <WaveformVisualizer />
        </div>
      </div>

      {/* Controls row - playback buttons and filter knobs */}
      <div className="radio-controls-row">
        <div className="radio-playback">
          <ControlButtons />
        </div>
        <div className="radio-filters-inline">
          <FilterDial type="location" />
          <FilterDial type="genre" />
        </div>
      </div>

      {/* Divider */}
      <div className="radio-divider" />

      {/* Timeline dial (main feature) */}
      <div className="radio-timeline">
        <TimelineDial />
      </div>

      {/* Hearted broadcasts: a list that opens under the timeline */}
      <FavouritesPanel />
    </div>
  );
}
