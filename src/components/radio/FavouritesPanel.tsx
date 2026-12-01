import { useStore } from '@nanostores/react';
import { $mode, $favourites, $favouriteSearch, matchFavourites, removeFavourite, favouriteYear, type Favourite } from '../../stores/favourites';
import { $era, $location, $genre, loosenFilters } from '../../stores/filters';
import { $currentTrack, $isPoweredOn } from '../../stores/player';
import { getAudioManager } from '../../lib/audio-manager';
import './FavouritesPanel.css';

export function FavouritesPanel() {
  const mode = useStore($mode);
  const favourites = useStore($favourites);
  const search = useStore($favouriteSearch);
  const era = useStore($era);
  const location = useStore($location);
  const genre = useStore($genre);
  const current = useStore($currentTrack);
  const isPoweredOn = useStore($isPoweredOn);
  if (mode !== 'favourites') return null;

  const underDials = matchFavourites(era, location, genre, '', favourites);
  const shown = matchFavourites(era, location, genre, search, favourites);
  const filtered = !!(era || location || genre);

  const play = (f: Favourite) => { if (isPoweredOn) void getAudioManager().playFavourite(f); };
  const remove = (f: Favourite) => {
    removeFavourite(f);
    // If that was the last one under these dials, widen them rather than leave a dead position.
    loosenFilters();
  };

  return (
    <section className="favourites-panel" aria-label="Favourite broadcasts">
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
        <span className="favourites-count">
          {shown.length}/{filtered ? underDials.length : favourites.length}
        </span>
      </div>

      {favourites.length === 0 ? (
        <p className="favourites-empty">
          No favourites yet. On the radio tab, press the heart while a broadcast plays to keep it here.
        </p>
      ) : shown.length === 0 ? (
        <p className="favourites-empty">
          {search ? 'Nothing matches that search' : 'Nothing under these dials'}
          {filtered ? '. Turn the dials to ALL to see every favourite.' : '.'}
        </p>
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
    </section>
  );
}
