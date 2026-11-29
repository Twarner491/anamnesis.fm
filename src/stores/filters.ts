import { computed } from 'nanostores';
import { persistentAtom } from '@nanostores/persistent';
import { GENRES } from '../lib/constants';
import { isAvailable } from '../lib/availability';

// Era filter (persisted to localStorage)
export const $era = persistentAtom<string | null>('radio:era', null, {
  encode: JSON.stringify,
  decode: JSON.parse,
});

// Location filter (persisted)
export const $location = persistentAtom<string | null>('radio:location', null, {
  encode: JSON.stringify,
  decode: JSON.parse,
});

// Genre filter (persisted)
export const $genre = persistentAtom<string | null>('radio:genre', null, {
  encode: JSON.stringify,
  decode: JSON.parse,
});

// Safety check: Clear "penguin-radio" genre if location is not Antarctica
// This handles edge cases where users got into a bad state
if (typeof window !== 'undefined') {
  setTimeout(() => {
    const location = $location.get();
    const genre = $genre.get();
    if (genre === 'penguin-radio' && location !== 'Antarctica') {
      console.log('[Filters] Clearing invalid penguin-radio genre (not in Antarctica)');
      $genre.set(null);
    } else if (genre && genre !== 'penguin-radio' && !GENRES.some(g => g.query === genre)) {
      // A genre saved before the dial changed (e.g. 'talk', 'jazz', 'country/blues').
      $genre.set(null);
    }
    // A saved combination may no longer have enough stations: loosen genre, then era.
    if (!isAvailable($era.get(), $location.get(), $genre.get())) $genre.set(null);
    if (!isAvailable($era.get(), $location.get(), $genre.get())) $era.set(null);
    if (!isAvailable($era.get(), $location.get(), $genre.get())) $location.set(null);
  }, 0);
}

// Computed: are any filters active?
export const $hasFilters = computed(
  [$era, $location, $genre],
  (era, location, genre) => !!(era || location || genre)
);

// Computed: build query string for API
export const $filterQuery = computed(
  [$era, $location, $genre],
  (era, location, genre) => {
    const params = new URLSearchParams();
    if (era) params.set('era', era);
    if (location) params.set('location', location);
    if (genre) params.set('genre', genre);
    return params.toString();
  }
);

// Actions
export function setEra(era: string | null) {
  $era.set(era);
}

export function setLocation(location: string | null) {
  $location.set(location);
}

export function setGenre(genre: string | null) {
  $genre.set(genre);
}

export function clearFilters() {
  $era.set(null);
  $location.set(null);
  $genre.set(null);
}
