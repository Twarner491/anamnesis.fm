import { useStore } from '@nanostores/react';
import { $mode, $favourites, setMode } from '../../stores/favourites';
import './RadioTabs.css';

export function RadioTabs() {
  const mode = useStore($mode);
  const count = useStore($favourites).length;
  return (
    <div className="radio-tabs" role="tablist" aria-label="Listen to">
      <button
        type="button" role="tab" aria-selected={mode === 'radio'}
        className={`radio-tab ${mode === 'radio' ? 'active' : ''}`}
        onClick={() => setMode('radio')}
      >
        RADIO
      </button>
      <button
        type="button" role="tab" aria-selected={mode === 'favourites'}
        className={`radio-tab ${mode === 'favourites' ? 'active' : ''}`}
        onClick={() => setMode('favourites')}
      >
        <svg viewBox="0 0 24 24" className="radio-tab-heart" aria-hidden="true">
          <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="currentColor" />
        </svg>
        FAVOURITES
        <span className="radio-tab-count">{count}</span>
      </button>
    </div>
  );
}
