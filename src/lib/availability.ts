// Which dial positions have enough stations behind them.
// A position is shown only when the combination of all three dials has at least
// MIN_STATIONS stations (docs/station-rules.md).
import { stationCount as countStations, MIN_STATIONS, parseEra, type Genre, type Region } from '../../shared/stations';
import { LOCATIONS, GENRES, isAntarctica } from './constants';
import { $mode, matchFavourites } from '../stores/favourites';

function toRegion(location: string | null): Region | null {
  if (!location) return null;
  const id = LOCATIONS.find(l => l.query === location)?.id;
  return id && id !== 'all' ? id as Region : null;
}

function toGenre(genre: string | null): Genre | null {
  if (!genre) return null;
  return GENRES.some(g => g.query === genre) ? genre as Genre : null;
}

export function stationCount(era: string | null, location: string | null, genre: string | null): number {
  return countStations(toRegion(location), toGenre(genre), parseEra(era));
}

export function isAvailable(era: string | null, location: string | null, genre: string | null): boolean {
  // On the favourites tab a position is live when at least one hearted broadcast sits under it.
  if ($mode.get() === 'favourites') {
    if (!era && !location && !genre) return true;
    return matchFavourites(era, location, genre).length > 0;
  }
  if (isAntarctica(location)) return true; // Penguin Radio has its own source
  if (!era && !location && !genre) return true;
  return stationCount(era, location, genre) >= MIN_STATIONS;
}
