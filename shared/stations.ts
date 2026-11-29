// The station list for anamnesis.fm, shared by the API worker and the dials.
// Rules: docs/station-rules.md. Evidence for every entry: docs/station-audit.md.
import stationIndex from './station-index.json' with { type: 'json' };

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
  /**
   * For stations spread across archive.org rather than kept in one collection:
   * this query replaces the collection/identifier match (id is then just a label).
   */
  base?: string;
  /** Recordings in a sub-collection get that show's genres (freeform stations). */
  shows?: Record<string, Genre[]>;
  /** Per-recording genre, matched by an archive query on that recording. */
  genreQueries?: Partial<Record<Genre, string>>;
  /** Per-recording region, matched by an archive query on that recording. */
  regionQueries?: Partial<Record<Region, string>>;
}

export const MIN_RECORDING_SECONDS = 20 * 60;
/** A dial combination needs this many real stations with recordings behind it to be shown. */
export const MIN_STATIONS = 1;
/** A station needs at least this many full recordings to be on the list at all. */
export const MIN_RECORDINGS = 5;

const EVR = 'eastvillageradio-';

export const STATIONS: Station[] = [
  // ── North America: old-time radio ─────────────────────────────────
  {
    id: 'oldtimeradio', name: 'Old Time Radio', regions: ['north-america'], genres: ['drama-comedy', 'news-talk'], years: [1930, 1959], yearField: false, shortEpisodes: true,
    // Music broadcasts inside the old-time radio collection
    genreQueries: {
      'country-blues': 'title:("grand ole opry" OR "ole opry")',
      classical: 'title:("bell telephone hour" OR "voice of firestone" OR "nbc symphony" OR toscanini)',
      'jazz-soul': 'title:(jubilee OR "basin street" OR "spotlight bands" OR "one night stand")',
    },
  },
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
  {id: 'hiphopradioarchive', key: 'hiphop-radio1', broadcaster: 'bbc-radio-1', name: 'BBC Radio 1 (Westwood)', regions: ['europe'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:london AND (title:"radio 1" OR subject:"radio 1")'},
  {id: 'hiphopradioarchive', key: 'hiphop-capital', name: 'Capital Radio London', regions: ['europe'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:london AND (title:capital OR subject:"capital radio")'},
  {id: 'hiphopradioarchive', key: 'hiphop-kisslondon', broadcaster: 'kiss-london', name: 'Kiss FM London', regions: ['europe'], genres: ['hiphop'], years: [1982, 2000], yearField: true, only: 'subject:(kiss OR "kiss fm") AND subject:london'},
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

  // ── Shortwave Radio Audio Archive: full broadcasts from state and international stations.
  // One entry per broadcaster with 5+ recordings (archive.org counts, Nov 2026). Dates come from titles.
  {id: 'shortwave-radio-audio-archive', key: 'sraa-radio-australia', name: 'Radio Australia', regions: ['australia'], genres: ['news-talk'], years: [1950, 2026], yearField: false, only: 'title:"Radio Australia"'},
  {id: 'shortwave-radio-audio-archive', key: 'sraa-all-india-radio', name: 'All India Radio', regions: ['asia'], genres: ['news-talk'], years: [1950, 2026], yearField: false, only: 'title:"All India Radio"'},
  {id: 'shortwave-radio-audio-archive', key: 'sraa-china-radio', name: 'China Radio International', regions: ['asia'], genres: ['news-talk'], years: [1950, 2026], yearField: false, only: 'title:"China Radio"'},
  {id: 'shortwave-radio-audio-archive', key: 'sraa-voice-of-korea', name: 'Voice of Korea', regions: ['asia'], genres: ['news-talk'], years: [1950, 2026], yearField: false, only: 'title:"Voice of Korea"'},
  {id: 'shortwave-radio-audio-archive', key: 'sraa-radio-moscow', name: 'Radio Moscow', regions: ['europe', 'asia'], genres: ['news-talk'], years: [1950, 2026], yearField: false, only: 'title:"Radio Moscow"'},
  {id: 'shortwave-radio-audio-archive', key: 'sraa-voice-of-greece', name: 'Voice of Greece', regions: ['europe'], genres: [], years: [1950, 2026], yearField: false, only: 'title:"Voice of Greece"'},
  {id: 'shortwave-radio-audio-archive', key: 'sraa-radio-havana', name: 'Radio Havana Cuba', regions: ['north-america'], genres: ['news-talk'], years: [1950, 2026], yearField: false, only: 'title:"Radio Havana"'},
  {id: 'shortwave-radio-audio-archive', key: 'sraa-hcjb', name: 'HCJB (Ecuador)', regions: ['south-america'], genres: ['news-talk'], years: [1950, 2026], yearField: false, only: 'title:HCJB'},
  {id: 'shortwave-radio-audio-archive', key: 'sraa-radio-cairo', name: 'Radio Cairo', regions: ['africa', 'middle-east'], genres: ['news-talk'], years: [1950, 2026], yearField: false, only: 'title:"Radio Cairo"'},
  {id: 'shortwave-radio-audio-archive', key: 'sraa-nigeria', name: 'Voice of Nigeria', regions: ['africa'], genres: ['news-talk'], years: [1950, 2026], yearField: false, only: 'title:Nigeria'},
  {id: 'shortwave-radio-audio-archive', key: 'sraa-israel', name: 'Kol Israel', regions: ['middle-east'], genres: ['news-talk'], years: [1950, 2026], yearField: false, only: 'title:(Israel OR "Kol Israel")'},
  {id: 'shortwave-radio-audio-archive', key: 'sraa-iran', name: 'IRIB (Iran)', regions: ['middle-east'], genres: ['news-talk'], years: [1950, 2026], yearField: false, only: 'title:(Iran OR IRIB)'},

  // ── BBC national stations, Aug–Dec 2016 recordings. Genres per show, matched on the title.
  {
    id: 'Radio-BBC-Radio-3', name: 'BBC Radio 3', regions: ['europe'], genres: [], years: [2016, 2016], yearField: true,
    genreQueries: {
      classical: 'title:(proms OR "composer of the week" OR breakfast OR concert OR classics OR "in tune" OR "afternoon on 3" OR evensong OR "record review" OR "private passions" OR "new generation" OR "through the night" OR "sunday morning")',
      'jazz-soul': 'title:(jazz OR "j to z")',
      folk: 'title:"late junction"',
      'drama-comedy': 'title:"drama on 3"',
      'news-talk': 'title:(essay OR "free thinking" OR "sunday feature" OR "music matters")',
    },
  },
  {
    id: 'Radio-BBC-Radio-6-Music', name: 'BBC Radio 6 Music', regions: ['europe'], genres: [], years: [2016, 2016], yearField: true,
    genreQueries: {
      rock: 'title:(lamacq OR "marc riley" OR "gideon coe" OR radcliffe OR maconie OR "electric ladyland" OR cerys OR jarvis OR "iggy pop" OR keaveny OR laverne OR garvey)',
      'jazz-soul': 'title:("craig charles" OR "gilles peterson" OR "atlantic records")',
      electronic: 'title:("mary anne hobbs" OR "gilles peterson")',
      reggae: 'title:(trojan OR "tighten up")',
    },
  },
  {
    id: 'Radio-BBC-Radio-1Xtra', name: 'BBC Radio 1Xtra', regions: ['europe'], genres: [], years: [2016, 2016], yearField: true,
    genreQueries: {
      hiphop: 'title:("charlie sloth" OR "a.dot" OR mistajam OR "dj target" OR semtex OR "rap show" OR "twin b" OR "sian anderson" OR "nick bright")',
      'jazz-soul': 'title:"trevor nelson"',
      electronic: 'title:(friction OR "benji b" OR diplo OR "annie nightingale" OR "toddla t" OR monki OR "jamz supernova" OR "yasmin evans")',
      reggae: 'title:(rodigan OR "seani b" OR "toddla t")',
      'news-talk': 'title:(newsbeat OR stories)',
    },
  },
  {
    id: 'Radio-BBC-Radio-2', name: 'BBC Radio 2', regions: ['europe'], genres: [], years: [2016, 2016], yearField: true,
    genreQueries: {
      folk: 'title:"folk show"',
      'country-blues': 'title:("bob harris country" OR "paul jones")',
      'jazz-soul': 'title:("jamie cullum" OR "clare teal" OR stax OR "craig charles")',
      rock: 'title:("sounds of the 60s" OR "sounds of the 70s" OR "sounds of the 80s" OR "pick of the pops" OR "jo whiley")',
      reggae: 'title:rodigan',
      'news-talk': 'title:("jeremy vine" OR "vanessa feltz")',
    },
  },

  // ── David Rodigan's reggae shows, spread across archive.org (1983–2017).
  {id: 'rodigan-kiss', base: 'title:rodigan AND title:kiss AND -collection:stream_only', broadcaster: 'kiss-london', name: 'David Rodigan (Kiss FM London)', regions: ['europe'], genres: ['reggae'], years: [1983, 2017], yearField: true},

  // ── UK rave and club tapes (ravetapes collection): radio sets by station, plus club-night mixtapes.
  {id: 'ravetapes', key: 'rave-kiss', broadcaster: 'kiss-london', name: 'Kiss FM London (rave tapes)', regions: ['europe'], genres: ['electronic'], years: [1988, 2021], yearField: false, only: 'title:kiss'},
  {id: 'ravetapes', key: 'rave-kool', name: 'Kool FM London', regions: ['europe'], genres: ['electronic'], years: [1988, 2021], yearField: false, only: 'title:"kool fm"'},
  {id: 'ravetapes', key: 'rave-radio1', broadcaster: 'bbc-radio-1', name: 'BBC Radio 1 (Essential Mix)', regions: ['europe'], genres: ['electronic'], years: [1988, 2021], yearField: false, only: 'title:("radio 1" OR "essential mix")'},
  {id: 'ravetapes', key: 'rave-hr3', name: 'hr3 Clubnight (Frankfurt)', regions: ['europe'], genres: ['electronic'], years: [1988, 2021], yearField: false, only: 'title:hr3'},
  {id: 'ravetapes', key: 'rave-clubs', name: 'UK Club Night Tapes', regions: ['europe'], genres: ['electronic'], years: [1988, 2021], yearField: false, only: '-title:(kiss OR "kool fm" OR "radio 1" OR "essential mix" OR hr3)'},

  // ── More music
  {id: 'mr-ghost-goes-to-town', name: 'Mr. Ghost Goes to Town (XRAY FM)', regions: ['north-america'], genres: ['rock'], years: [2014, 2024], yearField: true},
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

/**
 * Recording counts per station, genre and decade, measured on archive.org by
 * scripts/build-station-index.ts. Shape: stations[key][genre | 'all'][decade | 'total'].
 */
export interface StationIndex {
  generated: string | null;
  stations: Record<string, Record<string, Record<string, number>>>;
}
const INDEX = stationIndex as StationIndex;
export const DECADES = [1930, 1940, 1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

/** Indexed recordings for a station under these dials, or null if the station isn't indexed yet. */
export function indexedCount(station: Station, genre: Genre | null, era: [number, number] | null, index: StationIndex = INDEX): number | null {
  const entry = index.stations[stationKey(station)];
  if (!entry) return null;
  const bucket = !genre || station.genres.includes(genre) ? entry.all : entry[genre];
  if (!bucket) return 0;
  if (!era) return bucket.total ?? 0;
  return DECADES.filter(d => d >= era[0] && d <= era[1]).reduce((sum, d) => sum + (bucket[String(d)] ?? 0), 0);
}
export const broadcasterOf = (station: Station) => station.broadcaster ?? stationKey(station);

export function matchingStations(region: Region | null, genre: Genre | null, era: [number, number] | null, index: StationIndex = INDEX): Station[] {
  return STATIONS.filter(s => {
    if (region && !stationRegions(s).has(region)) return false;
    if (genre && !stationGenres(s).has(genre)) return false;
    // Measured counts win; unindexed stations fall back to their known broadcast years.
    const counted = indexedCount(s, genre, era, index);
    return counted === null ? overlapsEra(s, era) : counted > 0;
  });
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

// ── Archive queries, shared by the API and the index builder ────────

function textOf(value: unknown): string | undefined {
  if (Array.isArray(value)) return value.filter(v => typeof v === 'string').join(', ') || undefined;
  return typeof value === 'string' ? value : typeof value === 'number' ? String(value) : undefined;
}

/** The archive query for one station under the current dials, or null if it can't match. */
export function stationQuery(station: Station, region: Region | null, genre: Genre | null, era: [number, number] | null): string | null {
  const parts = [station.base ? `(${station.base})` : `(collection:"${station.id}" OR identifier:"${station.id}")`, 'mediatype:audio'];
  if (station.only) parts.push(`(${station.only})`);
  if (region && !station.regions.includes(region)) {
    const regionQuery = station.regionQueries?.[region];
    if (!regionQuery) return null;
    parts.push(regionQuery);
  }
  if (genre && !station.genres.includes(genre)) {
    const showIds = Object.entries(station.shows || {}).filter(([, genres]) => genres.includes(genre)).map(([id]) => `"${id}"`);
    const genreQuery = station.genreQueries?.[genre];
    const options = [...(showIds.length ? [`collection:(${showIds.join(' OR ')})`] : []), ...(genreQuery ? [genreQuery] : [])];
    if (!options.length) return null;
    parts.push(options.length > 1 ? `(${options.join(' OR ')})` : options[0]);
  }
  if (era && station.yearField && station.years && !(station.years[0] >= era[0] && station.years[1] <= era[1])) {
    parts.push(`year:[${era[0]} TO ${era[1]}]`);
  }
  return parts.join(' AND ');
}

/** The broadcast year of a search result, using the station's rules. */
export function broadcastYear(station: Station, doc: Record<string, unknown>): number | null {
  if (!station.years) return null;
  if (station.years[0] === station.years[1]) return station.years[0];
  if (station.yearField) {
    const year = Number(textOf(doc.year));
    if (year >= station.years[0] && year <= station.years[1]) return year;
  }
  const text = [textOf(doc.title), textOf(doc.identifier)].filter(Boolean).join(' ');
  return yearFromText(text, station.years);
}
