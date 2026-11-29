// The station list for anamnesis.fm, shared by the API worker and the dials.
// Rules: docs/station-rules.md. Evidence for every entry: docs/station-audit.md.

export type Region =
  | 'north-america' | 'south-america' | 'europe' | 'asia'
  | 'middle-east' | 'africa' | 'australia';

export type Genre =
  | 'folk' | 'jazz-soul' | 'hiphop' | 'classical' | 'country-blues'
  | 'electronic' | 'rock' | 'reggae' | 'drama-comedy' | 'news-talk';

export interface Station {
  /** archive.org collection or item identifier */
  id: string;
  /** Unique key, when several entries share one archive collection (e.g. one per real station). */
  key?: string;
  /**
   * The real radio station this is, for counting. Entries with the same broadcaster
   * count once (e.g. a show on 2MBS and 2MBS's own uploads).
   */
  broadcaster?: string;
  name: string;
  /** Where it was broadcast. Border places may list two regions. */
  regions: Region[];
  /** Genres that apply to the whole station. */
  genres: Genre[];
  /**
   * First and last broadcast years, when known to ~90% certainty.
   * null: the station only plays when the era dial is on ALL.
   */
  years: [number, number] | null;
  /**
   * true: archive.org's year field is the broadcast year, so it can be searched on.
   * false: it's missing or an upload year; dates come from titles/identifiers instead.
   */
  yearField: boolean;
  /** Complete episodes shorter than 20 minutes are allowed (e.g. 15-minute shows). */
  shortEpisodes?: boolean;
  /** Extra archive query that every search of this station must match. */
  only?: string;
  /** Recordings in a sub-collection get that show's genres (freeform stations). */
  shows?: Record<string, Genre[]>;
  /** Per-recording genre, matched by an archive query on that recording. */
  genreQueries?: Partial<Record<Genre, string>>;
  /** Per-recording region, matched by an archive query on that recording. */
  regionQueries?: Partial<Record<Region, string>>;
}

export const MIN_RECORDING_SECONDS = 20 * 60;
/** A dial combination needs this many real stations behind it to be shown. */
export const MIN_STATIONS = 5;
/** A station needs at least this many full recordings to be on the list at all. */
export const MIN_RECORDINGS = 5;

const EVR = 'eastvillageradio-';

export const STATIONS: Station[] = [
  // ── North America: old-time radio ─────────────────────────────────
  {id: 'oldtimeradio', name: 'Old Time Radio', regions: ['north-america'], genres: ['drama-comedy', 'news-talk'], years: [1930, 1959], yearField: false, shortEpisodes: true},
  {id: 'suspenseradio', name: 'Suspense', regions: ['north-america'], genres: ['drama-comedy'], years: [1942, 1962], yearField: false, shortEpisodes: true},
  {id: 'fibbermcgee', name: 'Fibber McGee and Molly', regions: ['north-america'], genres: ['drama-comedy'], years: [1935, 1959], yearField: false, shortEpisodes: true},
  {id: 'abbottandcostelloradio', name: 'Abbott and Costello', regions: ['north-america'], genres: ['drama-comedy'], years: [1940, 1949], yearField: false, shortEpisodes: true},
  {id: 'armedforcesradioservice', name: 'Armed Forces Radio Service', regions: ['north-america'], genres: ['drama-comedy', 'news-talk'], years: [1942, 1969], yearField: false, shortEpisodes: true},
  {id: 'bobandraytoaster', name: 'Bob and Ray', regions: ['north-america'], genres: ['drama-comedy'], years: [1946, 1987], yearField: false, shortEpisodes: true},
  {id: 'joy-boys', name: 'The Joy Boys (WRC)', regions: ['north-america'], genres: ['drama-comedy'], years: [1955, 1975], yearField: true, shortEpisodes: true},
  {id: 'OrsonWelles_MercuryTheatre', name: 'Mercury Theatre on the Air', regions: ['north-america'], genres: ['drama-comedy'], years: [1938, 1938], yearField: true},
  {id: 'OrsonWelles_CampbellPlayhouse', name: 'Campbell Playhouse', regions: ['north-america'], genres: ['drama-comedy'], years: [1938, 1940], yearField: false},
  {id: 'pacifica_radio_archives_grammy_2013', name: 'Pacifica Radio Archives', regions: ['north-america'], genres: ['drama-comedy'], years: [1960, 1979], yearField: true},
  {id: 'the-fox-pirates-cove', name: "The Fox's Pirates Cove", regions: ['north-america'], genres: ['drama-comedy'], years: [1968, 2023], yearField: true},
  {id: 'radiobooks', name: 'Radio Books', regions: ['north-america', 'europe'], genres: ['drama-comedy'], years: null, yearField: false},

  // ── North America: talk ───────────────────────────────────────────
  {id: 'uprisingradio', name: 'Uprising (Pacifica)', regions: ['north-america'], genres: ['news-talk'], years: [2013, 2016], yearField: true},
  {id: 'imus-in-the-morning', name: 'Imus in the Morning', regions: ['north-america'], genres: ['news-talk'], years: [2010, 2011], yearField: true},
  {id: '2600-off-the-hook', name: 'Off the Hook (WBAI)', regions: ['north-america'], genres: ['news-talk'], years: [1988, 2002], yearField: true},
  {id: 'alanwattarchive', name: 'Alan Watt', regions: ['north-america'], genres: ['news-talk'], years: [2004, 2019], yearField: true},
  {id: 'FM99_WNOR_Tommy_and_Rumble', name: 'Tommy and Rumble (WNOR)', regions: ['north-america'], genres: ['news-talk'], years: [2003, 2004], yearField: true},
  {id: 'wyceradio', name: 'WYCE Grand Rapids', regions: ['north-america'], genres: ['news-talk'], years: [2007, 2018], yearField: true},
  {id: 'lavoladoraradioarchive', name: 'La Voladora (Mexico)', regions: ['north-america'], genres: ['news-talk'], years: [2013, 2025], yearField: true},
  {id: 'ShortwavePirateRadio', name: 'Shortwave Pirate Radio', regions: ['north-america'], genres: [], years: [1990, 2011], yearField: false},
  {id: 'shortwave-pirate-radio-studio-recordings', name: 'Shortwave Pirate Studio Recordings', regions: ['north-america'], genres: [], years: null, yearField: false},

  // ── North America: music ──────────────────────────────────────────
  {
    id: 'eastvillageradio', name: 'East Village Radio', regions: ['north-america'], genres: [], years: [2003, 2014], yearField: true,
    shows: {
      [`${EVR}ballers-eve`]: ['hiphop', 'jazz-soul'],
      [`${EVR}beyond-beyond-is-beyond`]: ['rock'],
      [`${EVR}black-and-blue-take-over`]: ['rock'],
      [`${EVR}cheap-shots`]: ['drama-comedy'],
      [`${EVR}death-by-audio`]: ['rock'],
      [`${EVR}delancey-music-service`]: ['electronic'],
      [`${EVR}domino-records`]: ['rock'],
      [`${EVR}fact`]: ['electronic', 'hiphop'],
      [`${EVR}federation-invasion`]: ['reggae'],
      [`${EVR}forty-deuce`]: ['jazz-soul', 'hiphop'],
      [`${EVR}gay-beach`]: ['drama-comedy'],
      [`${EVR}gold-river-show`]: ['electronic'],
      [`${EVR}guilty-pleasure`]: ['rock'],
      [`${EVR}happy-medium`]: ['rock'],
      [`${EVR}infinite-eargasm`]: ['rock'],
      [`${EVR}invisible-oranges`]: ['rock'],
      [`${EVR}jamaica-rock`]: ['reggae'],
      [`${EVR}just-music`]: ['rock'],
      [`${EVR}minimal-wave`]: ['electronic'],
      [`${EVR}mystic-sound`]: ['reggae'],
      [`${EVR}never-not-working`]: ['jazz-soul'],
      [`${EVR}peer-pressure`]: ['rock'],
      [`${EVR}pizza-party`]: ['rock'],
      [`${EVR}pop-goes-the-future`]: ['rock'],
      [`${EVR}radioingrid`]: ['rock'],
      [`${EVR}the-bobbito-garcia-radio-show`]: ['jazz-soul'],
      [`${EVR}the-holy-sh-t-sound-system`]: ['rock', 'electronic', 'reggae'],
      [`${EVR}the-main-ingredient`]: ['jazz-soul'],
      [`${EVR}the-ragged-phonograph-program`]: ['jazz-soul', 'country-blues'],
      [`${EVR}worldwide-smash`]: ['electronic', 'hiphop'],
    },
  },
  {id: 'wjms-radio', name: 'WWOZ New Orleans', regions: ['north-america'], genres: ['jazz-soul', 'country-blues'], years: [2019, 2021], yearField: true},
  {
    id: 'radiofreecrockett', name: 'Radio Free Crockett', regions: ['north-america'], genres: [], years: [2019, 2023], yearField: true,
    genreQueries: {
      'jazz-soul': 'subject:(jazz OR soul OR funk OR "r&b" OR "rhythm and blues")',
      'country-blues': 'subject:(blues OR country OR americana OR bluegrass)',
      rock: 'subject:(rock OR punk OR garage)',
    },
  },
  {id: 'crapfromthepast', name: 'Crap From The Past', regions: ['north-america'], genres: ['rock'], years: [1992, 2018], yearField: true},
  {id: 'outofthewoods', name: 'Out of the Woods (WSCS)', regions: ['north-america'], genres: ['folk', 'country-blues'], years: [2012, 2019], yearField: true},
  {id: 'radio-eclectica', name: 'Radio Eclectica (WVKR)', regions: ['north-america'], genres: ['folk', 'country-blues'], years: [2014, 2023], yearField: true},
  {id: 'wjzmarchive', name: 'WJZM Clarksville', regions: ['north-america'], genres: ['news-talk', 'rock'], years: [1956, 2022], yearField: true},
  {id: 'quality-radio-productions', name: 'Quality Radio Productions', regions: ['north-america'], genres: ['jazz-soul', 'classical', 'drama-comedy'], years: [2021, 2021], yearField: false},
  {id: 'SchickeleMix', name: 'Schickele Mix', regions: ['north-america'], genres: ['classical'], years: [1992, 1992], yearField: true},
  // The Hip Hop Radio Archive holds shows from many real stations. Each is its own entry,
  // matched by the station tag or title on each recording (counts from archive.org, Nov 2026).
  {id: 'hiphopradioarchive', key: 'hiphop-wprb', name: 'WPRB Princeton', regions: ['north-america'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:wprb'},
  {id: 'hiphopradioarchive', key: 'hiphop-hot97', name: 'Hot 97 New York', regions: ['north-america'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:"hot 97"'},
  {id: 'hiphopradioarchive', key: 'hiphop-wbls', name: 'WBLS New York', regions: ['north-america'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:wbls'},
  {id: 'hiphopradioarchive', key: 'hiphop-wrks', name: '98.7 Kiss FM (WRKS) New York', regions: ['north-america'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:(wrks OR kiss OR "kiss fm") AND -subject:london'},
  {id: 'hiphopradioarchive', key: 'hiphop-wmwc', name: 'WMWC Fredericksburg', regions: ['north-america'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:wmwc'},
  {id: 'hiphopradioarchive', key: 'hiphop-q102', name: 'Q102 Philadelphia', regions: ['north-america'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:q102'},
  {id: 'hiphopradioarchive', key: 'hiphop-wnwk', name: 'WNWK Newark', regions: ['north-america'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:wnwk'},
  {id: 'hiphopradioarchive', key: 'hiphop-radio1', name: 'BBC Radio 1 (Westwood)', regions: ['europe'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:london AND (title:"radio 1" OR subject:"radio 1")'},
  {id: 'hiphopradioarchive', key: 'hiphop-capital', name: 'Capital Radio London', regions: ['europe'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:london AND (title:capital OR subject:"capital radio")'},
  {id: 'hiphopradioarchive', key: 'hiphop-kisslondon', name: 'Kiss FM London', regions: ['europe'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:(kiss OR "kiss fm") AND subject:london'},
  {id: 'hiphopradioarchive', key: 'hiphop-choice', name: 'Choice FM London', regions: ['europe'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: '(title:"choice fm" OR subject:"choice fm")'},
  {id: 'hiphopradioarchive', key: 'hiphop-dutchmasters', name: 'Dutch Masters (Amsterdam)', regions: ['europe'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:(amsterdam OR netherlands OR "the netherlands")'},
  {id: 'hiphopradioarchive', key: 'hiphop-2ser', name: '2SER Sydney', regions: ['australia'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:2ser'},
  {id: 'hiphopradioarchive', key: 'hiphop-2mbs', name: '2MBS Sydney', regions: ['australia'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:2mbs', broadcaster: '2mbs'},
  {id: 'hiphopradioarchive', key: 'hiphop-2nsb', name: '2NSB Sydney', regions: ['australia'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:2nsb'},
  {id: 'hiphopradioarchive', key: 'hiphop-2rdj', name: '2RDJ Sydney', regions: ['australia'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:2rdj'},
  {id: 'hiphopradioarchive', key: 'hiphop-2rsr', name: '2RSR Sydney', regions: ['australia'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:2rsr'},

  // ── Europe ────────────────────────────────────────────────────────
  {id: 'Radio-BBC-Radio-5-Live', name: 'BBC Radio 5 Live', regions: ['europe'], genres: ['news-talk'], years: [2016, 2016], yearField: true},
  {id: 'uk-rave-mixtapes-1988-1993-complete', name: 'UK Rave Mixtapes', regions: ['europe'], genres: ['electronic'], years: [1988, 1993], yearField: false},
  {id: 'PirateYearsRadioShowWithPaulPeters', name: 'The Pirate Years', regions: ['europe'], genres: ['rock'], years: [2014, 2014], yearField: true},
  {
    id: 'johnsinclair-rfa', name: 'Radio Free Amsterdam', regions: ['europe'], genres: [], years: [2013, 2014], yearField: true,
    genreQueries: {
      'jazz-soul': 'title:(jazz OR soul)',
      'country-blues': 'title:(blues OR "highway 61")',
    },
  },
  {
    id: 'concertzender', name: 'Concertzender', regions: ['europe'], genres: [], years: [2000, 2019], yearField: false,
    only: 'identifier:concertzender_*',
    genreQueries: {
      classical: 'subject:(classical OR klassiek OR "early music" OR "oude muziek" OR opera OR baroque OR barok)',
      'jazz-soul': 'subject:jazz',
    },
  },
  {
    id: 'radiotrinitatvella', name: 'Ràdio Trinitat Vella', regions: ['europe'], genres: ['news-talk'], years: [2010, 2015], yearField: false,
    genreQueries: {folk: '(subject:sardana OR title:sardana)'},
  },
  {id: 'radiafm', name: 'Radia', regions: ['europe'], genres: [], years: [2005, 2019], yearField: true},
  {id: 'radiovkarchive', name: 'Radio VK', regions: ['europe', 'asia'], genres: ['news-talk'], years: [2014, 2017], yearField: true},
  {id: 'radiowombat', name: 'Radio Wombat', regions: ['europe'], genres: ['news-talk'], years: [2017, 2024], yearField: true},
  {id: 'utmafolkshow', name: "Under the Mason's Apron", regions: ['europe'], genres: ['folk'], years: [2011, 2018], yearField: true},

  // ── South America ─────────────────────────────────────────────────
  {id: 'osornoradio', name: 'Osorno Radio (Chile)', regions: ['south-america'], genres: ['news-talk'], years: [2015, 2017], yearField: true},
  {id: 'lamosquitera', name: 'La Mosquitera (Argentina)', regions: ['south-america'], genres: ['news-talk'], years: [2018, 2025], yearField: false},
  {id: 'radiocaracasradio', name: 'Radio Caracas Radio', regions: ['south-america'], genres: ['news-talk'], years: [2015, 2017], yearField: false},

  // ── Africa and the Middle East ────────────────────────────────────
  {id: 'radioislaminternational', name: 'Radio Islam (Johannesburg)', regions: ['africa'], genres: ['news-talk'], years: [2013, 2017], yearField: false},
  {id: 'cairopublicradio', name: 'Egyptian Radio', regions: ['africa', 'middle-east'], genres: ['drama-comedy', 'news-talk'], years: null, yearField: false},
  {id: 'GHANAARCHIVES-EMERGINGCOMMUNITYRADIOKAKAGHANAMEDIA-NKWAFM', name: 'NKWA FM (Ghana)', regions: ['africa'], genres: ['news-talk'], years: [2017, 2017], yearField: false},
  {id: 'G.A.DABLEKUMAOPAMFORADIO', name: 'Ghana Radio Mixes', regions: ['africa'], genres: [], years: null, yearField: false},
  {id: 'artsakhtv_audio', name: 'Artsakh Public Radio', regions: ['middle-east', 'asia'], genres: ['news-talk'], years: [2015, 2023], yearField: false},

  // ── Asia and Australia ────────────────────────────────────────────
  {id: 'ujyaaloradio', name: 'Ujyaalo 90 (Nepal)', regions: ['asia'], genres: ['news-talk'], years: [2015, 2024], yearField: true},
  {id: 'hams-radio-japan', name: "Ham's Radio (Japan)", regions: ['asia'], genres: [], years: [2012, 2020], yearField: true},
  {id: 'stalking-the-nightmare-radio', broadcaster: '2mbs', name: 'Stalking the Nightmare (2MBS Sydney)', regions: ['australia'], genres: [], years: [1991, 2004], yearField: true},
];

// ── Helpers used by both the worker and the dials ──────────────────

export function stationGenres(station: Station): Set<Genre> {
  const genres = new Set<Genre>(station.genres);
  for (const show of Object.values(station.shows || {})) show.forEach(g => genres.add(g));
  for (const g of Object.keys(station.genreQueries || {}) as Genre[]) genres.add(g);
  return genres;
}

export function stationRegions(station: Station): Set<Region> {
  const regions = new Set<Region>(station.regions);
  for (const r of Object.keys(station.regionQueries || {}) as Region[]) regions.add(r);
  return regions;
}

/** Does the station have any broadcasts in [start, end]? */
export function overlapsEra(station: Station, era: [number, number] | null): boolean {
  if (!era) return true;
  if (!station.years) return false;
  return station.years[0] <= era[1] && station.years[1] >= era[0];
}

export function parseEra(era: string | null | undefined): [number, number] | null {
  const match = era?.match(/^(\d{4})-(\d{4})$/);
  return match ? [Number(match[1]), Number(match[2])] : null;
}

export const stationKey = (station: Station) => station.key ?? station.id;
export const broadcasterOf = (station: Station) => station.broadcaster ?? stationKey(station);

export function matchingStations(region: Region | null, genre: Genre | null, era: [number, number] | null): Station[] {
  return STATIONS.filter(s =>
    (!region || stationRegions(s).has(region)) &&
    (!genre || stationGenres(s).has(genre)) &&
    overlapsEra(s, era));
}

/** How many different real stations can play under these dials. */
export function stationCount(region: Region | null, genre: Genre | null, era: [number, number] | null): number {
  return new Set(matchingStations(region, genre, era).map(broadcasterOf)).size;
}

/** Read a broadcast year from a title, file name or identifier, if one is clearly there. */
export function yearFromText(text: string, range: [number, number]): number | null {
  const within = (y: number) => y >= range[0] && y <= range[1];
  // 1941-11-11, 1941 11 11, 19411111, 2015_03_09
  for (const m of text.matchAll(/(?<!\d)((?:19|20)\d{2})[-_. ]?(0[1-9]|1[0-2])[-_. ]?(0[1-9]|[12]\d|3[01])(?!\d)/g)) {
    if (within(Number(m[1]))) return Number(m[1]);
  }
  // 41-11-11 or 41 11 11 (old-time radio file names): pick the century that fits the station
  for (const m of text.matchAll(/(?<!\d)(\d{2})[-. ](0[1-9]|1[0-2])[-. ](0[1-9]|[12]\d|3[01])(?!\d)/g)) {
    for (const century of [1900, 2000]) if (within(century + Number(m[1]))) return century + Number(m[1]);
  }
  // A lone four-digit year
  for (const m of text.matchAll(/(?<!\d)((?:19|20)\d{2})(?!\d)/g)) {
    if (within(Number(m[1]))) return Number(m[1]);
  }
  return null;
}

/** Archive file length ("1234.5", "20:31", "1:02:03") in seconds. */
export function lengthSeconds(length: string | undefined): number | null {
  if (!length) return null;
  if (/^\d+(\.\d+)?$/.test(length)) return Number(length);
  const parts = length.split(':').map(Number);
  if (parts.some(n => Number.isNaN(n))) return null;
  return parts.reduce((total, n) => total * 60 + n, 0);
}
