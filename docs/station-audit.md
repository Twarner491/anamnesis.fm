# anamnesis.fm station audit

*29 November 2026. All 77 stations in `worker/src/index.ts` were checked against what archive.org actually holds: item count, real dates, language, subject tags and sample titles.*

## Summary

Only **20 of the 77 stations are filed correctly.** The rest have at least one problem:

| Problem | Stations |
|---|---|
| Wrong or missing genre | 31 |
| Era dial can't find them, or finds them in the wrong decade | 14 |
| Wrong region | 12 |
| Shouldn't be in rotation at all (huge uncurated umbrellas) | 3 |
| Content worth a decision from you and Teddy | 4 |
| Needs a filter to strip out junk | 1 |
| Needs tagging show by show | 1 |

(Some stations have more than one problem.)

## The five things causing the bad results

### 1. Three "stations" are really most of archive.org

`radioprograms` (5.1 million items), `radiostationarchives` (934,000) and `radioshowarchive` (220,000) are archive.org's catch-all umbrellas. They contain every other station on this list plus spam, adverts, CD soundtracks (*Apocalypse Now*, *Doctor Who*), video-game series and garbled uploads.

The app asks archive.org for the 100 most-downloaded recordings in each batch of 16 stations, so these giants crowd out the small curated stations. **This is the main source of random, wrong results** when the dials are set to World or All. Recommendation: drop all three.

### 2. Big mislabels

| Station | Filed as | Actually is |
|---|---|---|
| Uprising | Hip-hop | Pacifica political talk show |
| Black And Blue Take Over | Jazz + Country/Blues | Hardcore punk |
| Jamaica Rock | Rock | Jamaican music, five decades of it |
| Radia | Rock | Experimental radio art |
| RADIOINGRID | Electronic | Swedish indie pop |
| Vanzemlja Sounds | Electronic | Classical (RTV Slovenia orchestra) |
| Crap From The Past | Talk/comedy | Music show of old pop hits |
| London pirate-radio adverts | Electronic | Adverts |
| Pirate Years with Paul Peters | Talk | Music show (pirate-era pop/rock) |
| John Sinclair / Radio Free Amsterdam | Rock | Blues, jazz and soul |
| Radio Free Crockett | Rock + Country/Blues | Mostly jazz, blues, soul and funk |
| `wjms-radio` | no genre | WWOZ New Orleans, the best jazz/blues source on the list |
| La Voladora | South America | Mexico (North America) |
| Hip-hop radio archive | North America | Worldwide (London, Sydney, Amsterdam, Paris, Zagreb…) |

### 3. The era dial reads the wrong date

The search filters on archive.org's `year` field. For old radio that field is usually **empty or the upload year**, not the broadcast year:

- Fibber McGee: 2 of 132 recordings have a year, and both are upload years (2010, 2016). Turn the dial to the '40s and Fibber McGee never plays; turn it to the '10s and he does.
- Lux Radio Theatre (1934–55) is dated 2015, Suspense mostly 2020, the UK rave tapes (1988–93) 2022, the 1971 Syrian broadcast 2022, the 1975 Voice of Kenya capture 2020.
- Radio Caracas has no year at all, so it disappears whenever any era is set.

The real broadcast date is usually in the title ("Fibber Mc Gee And Molly 41 11 11 …") or known for the whole station. Fix: give each station its true decades, and read dates from titles where they exist.

### 4. Whole stations carry one label

Every recording inherits its station's label. That's fine for single-genre shows, but wrong for freeform stations like East Village Radio (46+ shows across metal, indie, reggae, hip-hop, synth) and Radio Free Crockett. Several of these have good per-recording subject tags or show names, so tagging can be done per recording.

### 5. Some "stations" are a single recording

Five of the seven Africa entries, two of the four Asia entries, and one of the two Middle East entries are a single upload. They count as a station in the code, but they're one tape. This makes those regions look covered when they aren't.

## Decisions for you and Teddy

- **Alan Watt archive**: conspiracy-theory talks (chemtrails, Freemasonry). Keep or drop?
- **WYCE (`wyceradio`)**: mostly Kent County council meetings, not radio. Drop, or keep only its music items?
- **Psicotropicodelia**: Brazilian netlabel albums, not radio broadcasts. Keep?
- **Radio Pakistan**: station identifications only. Keep as filler or drop?
- **Reggae**: Mystic Sound and Jamaica Rock don't fit any genre on the dial. Add a Reggae position, or fold them into another genre?

## What the dials would have after the fixes

Counting only real stations (not single recordings), with the three umbrellas dropped:

| Region | Folk | Jazz | Hip-hop | Classical | Country/Blues | Electronic | Talk | Rock | Reggae | Any |
|---|---|---|---|---|---|---|---|---|---|---|
| N. America | 2 | 4 | 2 | 1 | 5 | 2 | 17 | 7 | 2 | 35 |
| S. America | 0 | 0 | 0 | 0 | 0 | 1 | 3 | 0 | 0 | 4 |
| Europe | 2 | 2 | 0 | 2 | 1 | 1 | 4 | 0 | 0 | 9 |
| Asia | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 2 |
| Middle East | 0 | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 1 |
| Africa | 0 | 0 | 0 | 0 | 0 | 0 | 2 | 0 | 0 | 2 |
| Australia | 0 | 0 | 0 | 0 | 0 | 1 | 0 | 0 | 0 | 1 |
| World | 0 | 0 | 1 | 0 | 0 | 0 | 1 | 0 | 0 | 2 |

North America is well covered, especially for Talk. Everywhere else is thin. **Shopping list for the next stage (finding more stations):**

1. Music of any kind from Asia, Africa, the Middle East, South America and Australia.
2. Rock, Hip-hop and Electronic radio from Europe.
3. Classical and Folk anywhere.
4. Pre-1960s anything outside North America.

## All 77 stations

| # | Station | Size | Region | Genre | Decades | Action | Notes |
|---|---|---|---|---|---|---|---|
| 1 | `oldtimeradio` | huge | N. America | Talk | 1930s-1950s | keep | Umbrella OTR; mostly drama/comedy/news, some music (Grand Ole Opry, Bell Telephone Hour). Overlaps the OTR stations below. Dates: year field mixed. |
| 2 | `suspenseradio` | 85 | N. America | Talk | 1940s-1950s | fix-era | Suspense drama 1942-62. Dates: upload years (23 items say 2020). |
| 3 | `fibbermcgee` | 132 | N. America | Talk | 1930s-1950s | fix-era | Comedy. Dates: 2/132 have a year, and those are upload years; broadcast date is in the title. |
| 4 | `abbottandcostelloradio` | 66 | N. America | Talk | 1940s | fix-era | Comedy. Dates: 7/66 have a year. |
| 5 | `armedforcesradioservice` | 225 | N. America | Talk | 1940s-1960s | fix-region, fix-era | US military radio: WWII shows, big band, Vietnam era. Was in N. America AND World. Dates: 5/225 have a year. |
| 6 | `bobandraytoaster` | 195 | N. America | Talk | 1950s-1980s | keep | Bob & Ray comedy. Dates: about half have a year. |
| 7 | `joy-boys` | 114 | N. America | Talk | 1950s-1960s | keep | Joy Boys comedy, WRC Washington |
| 8 | `OTRR_Certified_Lux_Radio_Theatre` | 1 item | N. America | Talk | 1930s-1950s | fix-era | Lux Radio Theatre; currently only plays under '10s. Dates: dated 2015 (upload). |
| 9 | `OrsonWelles_MercuryTheatre` | 1 item | N. America | Talk | 1930s | keep | Mercury Theatre on the Air |
| 10 | `OrsonWelles_CampbellPlayhouse` | 1 item | N. America | Talk | 1930s-1940s | keep | Campbell Playhouse |
| 11 | `radiobooks` | several hundred | World | Talk | 1930s-2010s | fix-region | Radio drama adaptations from BBC, NBC, CBS and CBC. Was Europe only. Dates: mostly missing. |
| 12 | `hiphopradioarchive` | 500+ | World | Hip-hop | 1980s-2000s | fix-region | Hip-hop shows from NYC, LA, Philly, DC, London, Sydney, Amsterdam, Paris, Zagreb. Was N. America only; item subjects name the city, so region can be set per recording |
| 13 | `uprisingradio` | 400+ | N. America | Talk | 2010s | fix-genre | Pacifica's political talk show 'Uprising'. WAS FILED AS HIP-HOP |
| 14 | `eastvillageradio-the-bobbito-garcia-ra…` | 26 | N. America | Hip-hop | 2010s | keep | Bobbito Garcia, hip-hop/funk/soul |
| 15 | `eastvillageradio-forty-deuce` | 251 | N. America | Hip-hop | 2000s-2010s | keep | Funk, soul, hip-hop classics |
| 16 | `eastvillageradio` | 5365 | N. America | – | 2000s-2010s | tag-by-show | Parent of every EVR show (46+). Untagged, but show titles identify genre (Invisible Oranges = metal, Death By Audio = indie...) |
| 17 | `eastvillageradio-minimal-wave` | ? | N. America | Electronic | 2000s-2010s | keep | Electronic/minimal synth |
| 18 | `eastvillageradio-mystic-sound` | ? | N. America | Reggae | 2000s-2010s | fix-genre | Roots reggae and dub. No genre currently; needs a REGGAE slot |
| 19 | `eastvillageradio-peer-pressure` | ? | N. America | Rock | 2000s-2010s | keep | Rock, punk, garage, soul |
| 20 | `eastvillageradio-the-holy-sh-t-sound-s…` | ? | N. America | Rock, Electronic | 2000s-2010s | fix-genre | Minimal synth, NZ guitar pop, reggae, lo-fi noise |
| 21 | `eastvillageradio-jamaica-rock` | 47 | N. America | Reggae | 2010s | fix-genre | Queen Majesty's Jamaican music show. WAS FILED AS ROCK |
| 22 | `eastvillageradio-pop-goes-the-future` | ? | N. America | Rock | 2000s-2010s | fix-genre | New pop and indie rock |
| 23 | `eastvillageradio-the-ragged-phonograph…` | ? | N. America | Jazz, Country/Blues | 2000s-2010s | fix-genre | Cylinder and 78 records: ragtime, early jazz, blues, vaudeville. Was FOLK |
| 24 | `eastvillageradio-radioingrid` | ? | N. America | Rock | 2000s-2010s | fix-genre | Swedish indie-pop collective. WAS FILED AS ELECTRONIC |
| 25 | `eastvillageradio-black-and-blue-take-o…` | ? | N. America | Rock | 2000s-2010s | fix-genre | Hardcore punk. WAS FILED AS JAZZ AND COUNTRY/BLUES |
| 26 | `imus-in-the-morning` | 1985 | N. America | Talk | 2010s | keep | Daily Imus talk, 2010-11; repetitive |
| 27 | `Radio-BBC-Radio-5-Live` | 150+ | Europe | Talk | 2010s | keep | BBC 5 Live, Aug-Sep 2016 only |
| 28 | `pacifica_radio_archives_grammy_2013` | 107 | N. America | Talk | 1960s-1970s | fix-era | Pacifica radio plays and sci-fi serials. Dates: 20 items dated 2067-68 (bad data). |
| 29 | `2600-off-the-hook` | 538 | N. America | Talk | 1980s-2000s | keep | WBAI hacker talk show |
| 30 | `alanwattarchive` | 130+ | N. America | Talk | 2000s-2010s | decide | Conspiracy-theory talks (chemtrails, Freemasonry). Your call whether it belongs |
| 31 | `crapfromthepast` | 2034 | N. America | Rock | 1990s-2010s | fix-genre | Music show of old pop hits with jokey hosting. WAS FILED AS TALK/COMEDY |
| 32 | `FM99_WNOR_Tommy_and_Rumble` | 376 | N. America | Talk | 2000s | keep | Rock-station morning talk, Norfolk VA |
| 33 | `uk-rave-mixtapes-1988-1993-complete` | 1 item | Europe | Electronic | 1980s-1990s | fix-era | UK rave tapes; currently only under '20s. Dates: dated 2022 (upload). |
| 34 | `death-is-not-the-end-london-pirate-rad…` | 1 item | Europe | Talk | 1980s-1990s | fix-genre, fix-era | London pirate-radio ADVERTS. WAS FILED AS ELECTRONIC Dates: dated 2021 (upload). |
| 35 | `PirateYearsRadioShowWithPaulPeters` | 1 item | Europe | Rock | 2010s | fix-genre | Weekly show of pirate-era pop/rock. WAS FILED AS TALK |
| 36 | `EdMorenosTributeToTomPepperChairmanRad…` | 1 item | Europe | Rock | 1960s | fix-era | 1960s UK offshore pirate off-air clips; currently plays under '10s. Dates: dated 2014 (upload). |
| 37 | `ShortwavePirateRadio` | 1 item | N. America | – | 1990s-2010s | fix-region | US shortwave pirates recorded in Florida. Was World. Dates: dated 2009. |
| 38 | `shortwave-pirate-radio-studio-recordings` | 1 item | N. America | – | 1990s-2010s | fix-region, fix-era | Shortwave pirate studio recordings. Was World. Dates: dated 2023 (upload). |
| 39 | `radiofreecrockett` | 1622 | N. America | Jazz, Country/Blues | 2010s-2020s | fix-genre | Freeform: mostly jazz, blues, soul, funk; some Americana/rock. Was ROCK + COUNTRY/BLUES with no JAZZ. Good item subjects |
| 40 | `concertzender` | 8940 | Europe | Classical, Jazz | 2010s | filter | Dutch Concertzender: early music, contemporary classical, jazz, world. ALSO holds junk (YouTube rips, sitemaps, NPO news, podcasts) - restrict to concertzender_* items. Dates: missing (date in identifier). |
| 41 | `radiotrinitatvella` | 941 | Europe | Folk, Talk | 2010s | fix-genre | Barcelona community radio: sardana (Catalan folk) + local talk. Dates: in titles. |
| 42 | `radiafm` | 1048 | Europe | Electronic | 2000s-2010s | fix-genre | Radia radio-art network: experimental sound art. WAS FILED AS ROCK Dates: unchecked. |
| 43 | `radiovkarchive` | 924 | Europe | Talk | 2010s | fix-genre | Russian Radio VK shows |
| 44 | `radiowombat` | 3182 | Europe | Talk | 2010s-2020s | fix-genre | Florence radical/antifascist talk and history + some music shows |
| 45 | `johnsinclair-rfa` | 2686 | Europe | Jazz, Country/Blues | 2010s | fix-genre | John Sinclair's Radio Free Amsterdam: blues, jazz, soul. WAS FILED AS ROCK |
| 46 | `osornoradio` | 1520 | S. America | Talk | 2010s | fix-genre | Osorno, Chile: news and interviews |
| 47 | `lamosquitera` | 8657 | S. America | Talk | 2010s-2020s | fix-genre | Mendoza, Argentina community talk. Dates: in identifiers. |
| 48 | `radiocaracasradio` | 1096 | S. America | Talk | 2010s | fix-genre, fix-era | Venezuelan political talk. Dates: NONE (never plays with an era set). |
| 49 | `lavoladoraradioarchive` | 1841 | N. America | Talk | 2010s-2020s | fix-region | La Voladora, Amecameca, MEXICO. WAS FILED AS SOUTH AMERICA |
| 50 | `psicotropicodelia` | 48 | S. America | Electronic | 2000s-2010s | decide | Brazilian netlabel ALBUMS, not radio broadcasts |
| 51 | `cairopublicradio` | 100+ | Africa | Talk | 2000s-2010s | fix-region | Egyptian Radio: radio plays, poetry, Quran, some music. Was Middle East AND Africa. Dates: partial. |
| 52 | `sraa-voice-of-kenya-circa-1975` | 1 recording | Africa | – | 1970s | fix-era | One shortwave capture. Dates: dated 2020 (upload). |
| 53 | `modernghanaradiocenterrewind-2010-daas…` | 1 item | Africa | – | 2010s | keep | Ghana highlife radio. Dates: upload year. |
| 54 | `2ModernGhanaRadioCenteronlineAudioConv…` | 1 item | Africa | – | 2010s | keep | Ghana highlife radio. Dates: upload year. |
| 55 | `GHANAARCHIVES-EMERGINGCOMMUNITYRADIOKA…` | 1 item | Africa | – | 2010s | keep | NKWA FM community radio. Dates: upload year. |
| 56 | `G.A.DABLEKUMAOPAMFORADIO` | 1 item | Africa | – | 2010s | keep | Ghana radio music mix. Dates: upload year. |
| 57 | `ujyaaloradio` | 2568 | Asia | Talk | 2010s-2020s | fix-genre | Ujyaalo 90 Network, Nepal: interviews |
| 58 | `hams-radio-japan` | 700 | Asia | Talk | 2010s | fix-genre | Japanese 'Ham's Radio' episode series |
| 59 | `radio-pakistan-general-overseas-svc-han` | 1 item | Asia | – | unknown | decide | Station identifications only. Dates: dated 2021 (upload). |
| 60 | `sraa-radio-thailand-june-13-2016` | 1 recording | Asia | Talk | 2010s | keep | One Radio Thailand shortwave capture |
| 61 | `radioislaminternational` | 6072 | Africa | Talk | 2010s | fix-region | Radio Islam lectures/Q&A. Filed Middle East; studio references point to South Africa (worth confirming). Dates: in titles. |
| 62 | `artsakhtv_audio` | 8791 | Middle East | Talk | 2010s-2020s | fix-genre, fix-era | Artsakh (Armenian) news and reports. Dates: mostly in titles only. |
| 63 | `sraa-syrian-radio-amp-television-1970s…` | 1 recording | Middle East | Talk | 1970s | fix-era | 1971 Damascus shortwave; currently plays under '20s. Dates: dated 2022 (upload). |
| 64 | `stalking-the-nightmare-radio` | 158 | Australia | Electronic | 1990s-2000s | fix-genre | 2MBS Sydney experimental/noise radio. Dates: partial. |
| 65 | `utmafolkshow` | 89 | Europe | Folk | 2010s | keep | British/Celtic folk show |
| 66 | `outofthewoods` | 625 | N. America | Folk, Country/Blues | 2010s | keep | WSCS-FM folk, bluegrass, Americana |
| 67 | `vanzemlja-sounds` | 75 | Europe | Classical | 2010s | fix-genre, fix-region | Classical works by RTV Slovenia SO. WAS FILED AS ELECTRONIC/WORLD |
| 68 | `radiostationarchives` | 934268 | World | – | all | drop | Archive-wide umbrella; uncurated, swamps the ranking. Dates: mixed. |
| 69 | `radioshowarchive` | 220487 | World | – | all | drop | Umbrella with spam, adverts and CD soundtracks. Dates: mixed. |
| 70 | `radioprograms` | 5153842 | World | – | all | drop | All of archive.org's radio, incl. junk. Main source of random results. Dates: mixed. |
| 71 | `wjms-radio` | 2282 | N. America | Jazz, Country/Blues | 2010s-2020s | fix-genre | Actually WWOZ New Orleans: jazz, blues, R&B, Jazzfest. No genre before - best jazz source we have |
| 72 | `wjzmarchive` | 2174 | N. America | Talk, Rock | 2010s | fix-genre | WJZM Clarksville TN: oldies countdowns + local talk. Dates: mostly good. |
| 73 | `wyceradio` | 2493 | N. America | Talk | 2000s-2010s | decide | Mostly Kent County council meetings, not radio |
| 74 | `radio-eclectica` | 150+ | N. America | Folk, Country/Blues | 2010s-2020s | fix-region, fix-genre | WVKR Poughkeepsie: folk, blues, Americana. Was World |
| 75 | `the-fox-pirates-cove` | 92 | N. America | Talk | 1960s-2020s | fix-region, fix-genre | US pirate-radio parody comedy. Was World. Dates: mostly good. |
| 76 | `quality-radio-productions` | 59 | N. America | Jazz, Classical | 2020s | fix-genre | Upstate NY: jazz, classical, new age, radio theatre. Was World. Dates: inferred 2021. |
| 77 | `SchickeleMix` | 1 item | N. America | Classical | 1990s | fix-region, fix-genre | Peter Schickele's US public-radio show. Was World + JAZZ |
