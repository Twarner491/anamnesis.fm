import type { EraOption, LocationOption, GenreOption } from '../types';

// FM dial maps to decades (88.0 - 108.0 MHz visual range)
// Note: Collections start from 1930s
export const ERA_RANGES: EraOption[] = [
  { id: 'all', label: 'ALL', query: null, position: 0 },
  { id: '1930s', label: "'30s", query: '1930-1939', position: 16 },
  { id: '1940s', label: "'40s", query: '1940-1949', position: 32 },
  { id: '1950s', label: "'50s", query: '1950-1959', position: 48 },
  { id: '1960s', label: "'60s", query: '1960-1969', position: 64 },
  { id: '1970s', label: "'70s", query: '1970-1979', position: 80 },
  { id: '1980s', label: "'80s", query: '1980-1989', position: 96 },
  { id: '1990s', label: "'90s", query: '1990-1999', position: 112 },
  { id: '2000s', label: "'00s", query: '2000-2009', position: 128 },
  { id: '2010s', label: "'10s", query: '2010-2019', position: 144 },
  { id: '2020s', label: "'20s", query: '2020-2029', position: 160 },
];

// FM frequency display range
export const FM_RANGE = { min: 88.0, max: 108.0 };

/** The dial reads the broadcast's year once one is playing: 1946 reads "46" MHz. Null when undated. */
export function yearFrequency(date: string | undefined): string | null {
  const year = date?.match(/^(1[89]|20)(\d{2})/);
  return year ? year[2] : null;
}

// Location options - continent-based for broader coverage
export const LOCATIONS: LocationOption[] = [
  { id: 'all', label: 'WORLD', query: null },
  { id: 'north-america', label: 'N. AMER', query: 'North America' },
  { id: 'south-america', label: 'S. AMER', query: 'South America' },
  { id: 'europe', label: 'EUROPE', query: 'Europe' },
  { id: 'uk', label: 'UK', query: 'UK' },
  { id: 'asia', label: 'ASIA', query: 'Asia' },
  { id: 'middle-east', label: 'MID EAST', query: 'Middle East' },
  { id: 'africa', label: 'AFRICA', query: 'Africa' },
  { id: 'australia', label: 'OCEANIA', query: 'Australia' }, // Australia, New Zealand and the Pacific islands (id and query kept, so saved dials and links still work)
  { id: 'antarctica', label: 'ANTRCTC', query: 'Antarctica' }, // Easter egg!
];

// Genre options. The query is the genre id used by shared/stations.ts.
// Rules for what goes where: docs/station-rules.md.
export const GENRES: GenreOption[] = [
  { id: 'all', label: 'ALL', query: null },
  { id: 'folk', label: 'FOLK', query: 'folk' },
  { id: 'jazz-soul', label: 'JAZZ/SOUL', query: 'jazz-soul' },
  { id: 'hiphop', label: 'HIP-HOP', query: 'hiphop' },
  { id: 'classical', label: 'CLASS', query: 'classical' },
  { id: 'country-blues', label: 'CNTRY/BL', query: 'country-blues' },
  { id: 'electronic', label: 'ELEC', query: 'electronic' },
  { id: 'rock', label: 'ROCK', query: 'rock' },
  { id: 'reggae', label: 'REGGAE', query: 'reggae' },
  { id: 'world', label: 'WORLD', query: 'world' },
  { id: 'drama-comedy', label: 'DRAMA', query: 'drama-comedy' },
  { id: 'news-talk', label: 'TALK', query: 'news-talk' },
  // The region's own music, named as it is there (shown only once that region is chosen).
  { id: 'tango', label: 'TANGO', query: 'tango', regional: true },
  { id: 'folklore', label: 'FOLKLORE', query: 'folklore', regional: true },
  { id: 'samba', label: 'SAMBA', query: 'samba', regional: true },
  { id: 'highlife', label: 'HIGHLIFE', query: 'highlife', regional: true },
  { id: 'filmi', label: 'FILMI', query: 'filmi', regional: true },
  { id: 'persian', label: 'PERSIAN', query: 'persian', regional: true },
  { id: 'pirate', label: 'PIRATE', query: 'pirate', regional: true, home: 'UK' },
];

// Special genre for Antarctica easter egg
export const PENGUIN_RADIO_GENRE: GenreOption = {
  id: 'penguin-radio',
  label: 'PENGUIN',
  query: 'penguin-radio', // Special marker for SoundCloud playlist
};

// Check if location is Antarctica (easter egg)
export const isAntarctica = (locationQuery: string | null) => locationQuery === 'Antarctica';
