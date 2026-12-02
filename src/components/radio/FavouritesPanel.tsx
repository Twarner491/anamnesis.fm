import { useState } from 'react';
import { useStore } from '@nanostores/react';
import { $mode, $favourites, $favouriteSearch, matchFavourites, removeFavourite, favouriteYear, favouritesCode, addFavourites, type Favourite } from '../../stores/favourites';
import { $era, $location, $genre, loosenFilters } from '../../stores/filters';
import { $currentTrack, $isPoweredOn } from '../../stores/player';
import { getAudioManager } from '../../lib/audio-manager';
import './FavouritesPanel.css';

/**
 * Each browser (and the menu bar radio) keeps its own favourites. Copy them as a code in one, paste it
 * into another, and they're added there.
 */
function FavouritesTransfer({count}: {count: number}) {
  const [note, setNote] = useState('');
  const [box, setBox] = useState<'copy' | 'paste' | null>(null);
  const [pasted, setPasted] = useState('');

  const add = (text: string) => {
    try {
      const added = addFavourites(text);
      setNote(added ? `Added ${added} favourite${added === 1 ? '' : 's'}.` : 'Already had all of those.');
      setBox(null);
      setPasted('');
    } catch {
      setNote("That isn't a favourites code. Press COPY in the other radio first.");
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(favouritesCode());
      setNote(`Copied ${count}. Now press PASTE in the other radio.`);
      setBox(null);
    } catch {
      setBox('copy'); // no clipboard access here: show the code to copy by hand
      setNote('Select the code and copy it (right-click → Copy).');
    }
  };
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) return add(text);
    } catch { /* no clipboard access here: paste by hand below */ }
    setBox('paste');
    setNote('Paste the code here (right-click → Paste), then ADD.');
  };

  return (
    <div className="favourites-transfer">
      <div className="favourites-transfer-buttons">
        <button type="button" onClick={copy} disabled={!count} title="Copy these favourites to paste into another browser or the menu bar radio">COPY ALL</button>
        <button type="button" onClick={paste} title="Add favourites copied from another browser or the menu bar radio">PASTE IN</button>
        {note && <span className="favourites-transfer-note" role="status">{note}</span>}
      </div>
      {box === 'copy' && (
        <textarea readOnly value={favouritesCode()} onFocus={e => e.currentTarget.select()} autoFocus aria-label="Favourites code" />
      )}
      {box === 'paste' && (
        <div className="favourites-transfer-paste">
          <textarea value={pasted} onChange={e => setPasted(e.target.value)} autoFocus placeholder="anamnesis.fm favourites: …" aria-label="Paste favourites code" />
          <button type="button" onClick={() => add(pasted)} disabled={!pasted.trim()}>ADD</button>
        </div>
      )}
    </div>
  );
}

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
        <span className="favourites-count" title="Shown / all favourites">
          {shown.length}/{favourites.length}
        </span>
      </div>
      {filtered && underDials.length < favourites.length && underDials.length > 0 && (
        <p className="favourites-filter-note">
          Showing the {underDials.length} of {favourites.length} that fit the dials. Turn them to ALL to see every favourite.
        </p>
      )}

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
      <FavouritesTransfer count={favourites.length} />
    </section>
  );
}
