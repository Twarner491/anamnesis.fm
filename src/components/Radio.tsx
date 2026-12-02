import { $queue } from '../stores/queue';
import { useEffect } from 'react';
import { getAudioManager } from '../lib/audio-manager';
import { DisplayPanel } from './radio/DisplayPanel';
import { WaveformVisualizer } from './radio/WaveformVisualizer';
import { Globe } from './radio/Globe';
import { PageMeta } from './radio/PageMeta';
import { TimelineDial } from './controls/TimelineDial';
import { FilterDial } from './controls/FilterDial';
import { ControlButtons } from './controls/ControlButtons';
import { ListenerCount } from './ListenerCount';
import { RadioTabs } from './radio/RadioTabs';
import { FavouritesPanel } from './radio/FavouritesPanel';
import { checkFavouritesInbox } from '../stores/favourites';
import './Radio.css';

export function Radio() {
  useEffect(() => {
    if ($queue.get().length < 3) void getAudioManager().fetchMoreTracks();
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
    <div className="radio">
      <PageMeta />
      {/* Listener count - positioned in titlebar via CSS */}
      <div className="radio-listener-count">
        <ListenerCount />
      </div>
      {/* Radio or favourites */}
      <RadioTabs />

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

      {/* Hearted broadcasts, filtered by the dials and a search box */}
      <FavouritesPanel />
    </div>
  );
}
