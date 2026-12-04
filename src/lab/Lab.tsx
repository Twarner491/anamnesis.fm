import { useEffect } from 'react';
import { persistentAtom } from '@nanostores/persistent';
import { useStore } from '@nanostores/react';
import { getAudioManager } from '../lib/audio-manager';
import { $queue } from '../stores/queue';
import { startFavouritesBackup, takeSharedLink, $sharedBroadcast, favouriteToTrack } from '../stores/favourites';
import { useRadio } from './useRadio';
import { HiFi } from './HiFi';
import { FieldRecorder } from './FieldRecorder';
import './Lab.css';

/** Which look the lab radio is in (remembered). */
const $skin = persistentAtom<'hifi' | 'recorder'>('radio:lab-skin', 'hifi');

const SKINS = [
  {id: 'hifi', label: 'HI-FI'},
  {id: 'recorder', label: 'FIELD RECORDER'},
] as const;

/**
 * The lab: the same radio in experimental looks, with tabs to switch between them. Switching looks
 * never interrupts what's playing (the player lives outside the skins).
 */
export function Lab() {
  const skin = useStore($skin);
  const radio = useRadio();

  useEffect(() => {
    const shared = takeSharedLink();
    if (shared) {
      $sharedBroadcast.set(shared);
      getAudioManager().showDialsFor(favouriteToTrack(shared));
    }
    if ($queue.get().length < 3) void getAudioManager().fetchMoreTracks();
    startFavouritesBackup();
  }, []);

  return (
    <div className={`radio-cabinet lab-cabinet lab-${skin}`}>
      <nav className="lab-tabs" aria-label="Looks">
        {SKINS.map(s => (
          <button key={s.id} type="button" className={skin === s.id ? 'here' : ''} aria-pressed={skin === s.id} onClick={() => $skin.set(s.id)}>
            {s.label}
          </button>
        ))}
        <span className="lab-tag">LAB</span>
      </nav>
      {skin === 'hifi' ? <HiFi radio={radio} /> : <FieldRecorder radio={radio} />}
    </div>
  );
}
