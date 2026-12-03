# Station rules

Decided by Jack, 29 November 2026. Every station and recording on anamnesis.fm should follow these.

## What counts as a recording

- **Whole broadcasts only.** A complete episode or show, or a long continuous recording of a station, is in. Clips, excerpts, adverts, station idents and highlights are out.
- **Length:** anything 20 minutes or longer counts. A complete episode that was shorter as broadcast (e.g. a 15-minute Bob & Ray show) also counts. Fragments under 20 minutes don't.
- **DJ mixtapes are welcome** (e.g. the UK rave tapes), even if they never went out on air. Albums and catalogues of individual tracks are not.
- **Any language.** Non-English talk and music are part of the point.
- **Any content.** News, politics, religion, sport, council meetings, conspiracy talk and noisy shortwave captures all count.

## The dials

### Era

- A recording goes under the decade it was **broadcast**, not the era of the music it plays.
- Where the year field is missing or is an upload year, use the broadcast date from the title or the station's history, but only when that's clear and at least 90% certain. Otherwise the recording plays only when the era dial is on ALL.

### Region

- A station goes where it was **broadcast from** (John Sinclair's Radio Free Amsterdam is Europe).
- Mixed archives (e.g. the hip-hop archive) are sorted per recording.
- Places on a border can appear in **both** regions: Egypt in Africa and Middle East, the Caucasus in Middle East and Asia/Europe, Mexico in North America. British stations are in both UK and Europe.
- A station made abroad for listeners in a region counts for that region only when it was broadcast there and is about that region's music: Music Time in Africa (Voice of America) is Africa. Business and general talk made abroad is not.

### Genre

| Position | What goes there |
|---|---|
| ALL | Everything, including experimental and sound art, which has no position of its own |
| FOLK | Folk, Celtic, old-time, regional folk music |
| JAZZ/SOUL | Jazz, soul, funk, R&B |
| HIP-HOP | Hip-hop and rap |
| CLASSICAL | Classical, early music, opera |
| CNTRY/BL | Country, bluegrass, blues |
| ELEC | Electronic, dance, rave, synth |
| ROCK | Rock, punk, hardcore, indie, pop |
| REGGAE | Reggae, dub, dancehall (new) |
| WORLD | Regional music traditions outside the other genres: film songs, tango, highlife, Persian classical, Greek, cumbia (new) |
| DRAMA/COMEDY | Radio plays, serials, comedy (new; split from TALK) |
| NEWS/TALK | News, politics, interviews, lectures, sport, phone-ins (new; split from TALK) |

**Regional genres.** Outside North America and Europe, music is filed under the name it has there, not squeezed into a Western genre. These positions appear on the genre dial only once their region is chosen (turning back to WORLD drops them):

| Position | Region | What goes there |
|---|---|---|
| TANGO | S. America | Tango |
| FOLKLORE | S. America | Argentine and Brazilian regional music: chacarera, zamba, baião |
| SAMBA | S. America | Samba, samba-canção, MPB |
| HIGHLIFE | Africa | Highlife and gospel highlife |
| FILMI | Asia | Indian film songs |
| PERSIAN | Middle East | Persian classical music and poetry (Golha) |
| PIRATE | UK | Not a sound but a kind of station: the offshore ships (Caroline, Big L, 270, 390, Laser 558) and London's land pirates (Kool FM, Weekend Rush, Fantasy FM), from the years they were pirates. They stay in their music genre too. Offered under UK only, not Europe |

WORLD stays for mixed shows (Music Time in Africa, RFI Couleurs tropicales). Add a new regional position when a station needs it (tarab for Umm Kulthum broadcasts, cumbia, Cantopop...).

- Something that's mostly talking goes under DRAMA/COMEDY or NEWS/TALK, even on a music station.
- Mixed freeform stations are tagged **per show or per recording**, using show names and archive subject tags. That show-to-genre list is kept in the repo for review.

## Balance and coverage

- **Each station gets a roughly equal chance** of playing, however big its archive. No one station (e.g. Imus, ~2,000 shows) can take over a dial position.
- **A station means a real radio station**, not an archive.org upload. A station with many shows counts once (East Village Radio is one station). Separate stations count separately, even when one archive holds them all (the Hip Hop Radio Archive holds WPRB, Hot 97, Kiss FM, 2SER and more).
- A station needs **at least 1 full recording** to be on the list (lowered from 5 on 29 November 2026).
- A dial position is shown only when the **combination** of all three dials (region + genre + era) has at least **one station with real recordings** there. Positions with nothing to play grey out and are skipped.
- What each station has per genre and decade is measured on archive.org by `npm run stations:index`, which writes `shared/station-index.json`. Re-run it after adding or changing stations. Stations missing from the index fall back to their known broadcast years.
- Archive.org's giant umbrella collections (`radioprograms`, `radiostationarchives`, `radioshowarchive`) are not stations. They're used as a place to search for real stations to add.
