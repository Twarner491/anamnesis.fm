import { useStore } from '@nanostores/react';
import { $favourites, $favouritesOpen, $favouriteSearch, matchFavourites, removeFavourite, favouriteYear, type Favourite } from '../../stores/favourites';
import { $currentTrack, $isPoweredOn } from '../../stores/player';
import { getAudioManager } from '../../lib/audio-manager';
import './FavouritesPanel.css';

/**
 * Favourites: a list that opens under the timeline. Opening it never changes what's playing;
 * tapping one plays it (the current broadcast drifts into static first), and afterwards the
 * radio carries on by the dials.
 */
export function FavouritesPanel() {
  const open = useStore($favouritesOpen);
  const favourites = useStore($favourites);
  const search = useStore($favouriteSearch);
  const current = useStore($currentTrack);
  const isPoweredOn = useStore($isPoweredOn);
  // Every favourite, narrowed only by the search box.
  const shown = matchFavourites(null, null, null, search, favourites);

  const play = (f: Favourite) => { if (isPoweredOn) void getAudioManager().playFavourite(f); };
  const remove = (f: Favourite) => removeFavourite(f);

  return (
    <section className={`favourites-panel ${open ? 'open' : ''}`} aria-label="Favourite broadcasts">
      <button type="button" className="favourites-toggle" aria-expanded={open}
        onClick={() => $favouritesOpen.set(!open)}>
        <svg viewBox="0 0 24 24" className="favourites-toggle-heart" aria-hidden="true">
          <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="currentColor" />
        </svg>
        FAVOURITES
        <span className="favourites-toggle-count">{favourites.length}</span>
        <span className="favourites-toggle-arrow" aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (<>
      <div className="favourites-search">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="6" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M16 16l4 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          value={search}
          onChange={(e) => $favouriteSearch.set(e.target.value)}
          placeholder="SEARCH FAVOURITES"
          aria-label="Search favourites by title, station or year"
          spellCheck={false}
        />
        <span className="favourites-count" title="Shown / all favourites">
          {shown.length}/{favourites.length}
        </span>
      </div>

      {favourites.length === 0 ? (
        <p className="favourites-empty">
          No favourites yet. Press the heart while a broadcast plays to keep it here.
        </p>
      ) : shown.length === 0 ? (
        <p className="favourites-empty">Nothing matches that search.</p>
      ) : (
        <ul className="favourites-list">
          {shown.map(f => {
            const playing = current?.identifier === f.identifier && current?.filename === f.filename;
            const year = favouriteYear(f);
            return (
              <li key={`${f.identifier}/${f.filename}`} className={`favourite ${playing ? 'playing' : ''}`}>
                <button type="button" className="favourite-play" onClick={() => play(f)} disabled={!isPoweredOn}
                  aria-label={`Play ${f.title}`}>
                  <span className="favourite-marker" aria-hidden="true">{playing ? '▶' : ''}</span>
                  <span className="favourite-text">
                    <span className="favourite-title">{f.title}</span>
                    <span className="favourite-meta">
                      {[f.station || f.creator, year ?? 'YEAR UNKNOWN'].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </button>
                <button type="button" className="favourite-remove" onClick={() => remove(f)}
                  aria-label={`Remove ${f.title} from favourites`} title="Remove from favourites">
                  <svg viewBox="0 0 24 24" aria-hidden="true">
                    <path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" fill="currentColor" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      </>)}
    </section>
  );
}
