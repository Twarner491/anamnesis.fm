# Show-to-genre list for mixed stations

For review. These are the per-show and per-recording genres in `shared/stations.ts`. They come from each show's own archive.org description. A show with no genre still plays when the genre dial is on ALL.

## East Village Radio (New York, 2003–2014)

| Show | Genre | From its description |
|---|---|---|
| Baller's Eve | HIP-HOP, JAZZ/SOUL | Dirty South and red clay funk |
| Beyond Beyond is Beyond | ROCK | Rock and roll |
| Black And Blue Take Over | ROCK | Hardcore |
| Cheap Shots | DRAMA | Comedy and talk |
| Death By Audio | ROCK | Newest underground bands |
| Delancey Music Service | ELEC | 80s pop and electronic-leaning |
| Domino Records | ROCK | Domino label (indie) |
| Fact | ELEC, HIP-HOP | Electronic, hip-hop, from FACT magazine |
| Federation Invasion | REGGAE | Dancehall |
| Forty Deuce | JAZZ/SOUL, HIP-HOP | Funk, soul and hip-hop classics |
| Gay Beach | DRAMA | Comedy and talk |
| Gold River Show | ELEC | Club music |
| Guilty Pleasure | ROCK | Britpop, dance rock, indie |
| Happy Medium | ROCK | Post-punk, new wave, shoegaze |
| Infinite Eargasm | ROCK | Motorik |
| Invisible Oranges | ROCK | Heavy metal |
| Jamaica Rock | REGGAE | Jamaican music, five decades |
| Just Music | ROCK | Psych, prog, punk, metal, noise |
| Minimal Wave | ELEC | Electronic, 1970s to now |
| Mystic Sound | REGGAE | Roots reggae and dub |
| Never Not Working | JAZZ/SOUL | Beat-ballads and boogie |
| Peer Pressure | ROCK | Punk, soul, reggae, garage |
| Pizza Party | ROCK | Jangly pop, college rock |
| Pop Goes the Future | ROCK | New pop and indie rock |
| RADIOINGRID | ROCK | Swedish indie pop |
| The Bobbito Garcia Radio Show | JAZZ/SOUL | Latin, nu-jazz, afrobeat, rare funk, soul |
| The Holy Sh-t Sound System | ROCK, ELEC, REGGAE | Synth minimal, NZ guitar pop, reggae, lo-fi |
| The Main Ingredient | JAZZ/SOUL | Soulful international underground |
| The Ragged Phonograph Program | JAZZ/SOUL, CNTRY/BL | Ragtime, early jazz, blues, vaudeville on 78s |
| Worldwide Smash | ELEC, HIP-HOP | Global bass, instrumental hip-hop, dubstep |

**No genre (ALL only):** Academy Records, AndrewAndrew Sound Sound, Atlantic Tunnel, Bim Bam Boom (global pop), Chances With Wolves, DJ Pledge, EVR at Night, Morricone Youth (film scores), Saturday Night / Saturday / Sunday Morning / Thursday Evening / Morning / Night on EVR, The Get It, The Rest Is Noise, Two for Tennis, Universopolis (Latin, cumbia), We've Only Just Begun.

## Per-recording tags

| Station | Genre | Matched by |
|---|---|---|
| Radio Free Crockett | JAZZ/SOUL | subject: jazz, soul, funk, R&B |
| | CNTRY/BL | subject: blues, country, Americana, bluegrass |
| | ROCK | subject: rock, punk, garage |
| Radio Free Amsterdam | JAZZ/SOUL | title: jazz, soul (Jazz Roots, Soul Kitchen) |
| | CNTRY/BL | title: blues, Highway 61 |
| Concertzender | CLASS | subject: classical, early music, opera, baroque (Dutch and English) |
| | JAZZ/SOUL | subject: jazz |
| Ràdio Trinitat Vella | FOLK | subject or title: sardana |
| Hip Hop Radio Archive | region by city | N. America: New York, Philadelphia, LA, DC…; Europe: London, Amsterdam, Paris, Zagreb…; Australia: Sydney |

## Worth a second look

- **Concertzender's** Dutch subject words are my best guess at its tags and haven't been checked against real items yet.
- **East Village Radio counts as one station**, so its 30 tagged shows add one station to each genre, not thirty. This follows the "equal chance per station" rule, but it's a choice: counting each show separately would light up more of the dial.

## New stations, 29 November 2026

All counts are from archive.org. Genres for the BBC stations come from show names in the title.

| Station | Region | Genres | Source |
|---|---|---|---|
| BBC Radio 3 | Europe | CLASS (Proms, Composer of the Week, concerts…), JAZZ/SOUL (Jazz Now, J to Z…), FOLK (Late Junction), DRAMA (Drama on 3), TALK (The Essay, Free Thinking) | `Radio-BBC-Radio-3`, ~11,000 recordings, 2016 |
| BBC Radio 6 Music | Europe | ROCK (Lamacq, Marc Riley, Gideon Coe…), JAZZ/SOUL (Craig Charles, Gilles Peterson), ELEC (Mary Anne Hobbs), REGGAE (Trojan Records series) | `Radio-BBC-Radio-6-Music`, ~14,000, 2016 |
| BBC Radio 1Xtra | Europe | HIP-HOP (Charlie Sloth, A.Dot, MistaJam…), JAZZ/SOUL (Trevor Nelson), ELEC (Friction, Benji B, Toddla T…), REGGAE (Rodigan, Seani B), TALK (Newsbeat) | `Radio-BBC-Radio-1Xtra`, ~11,000, 2016 |
| BBC Radio 2 | Europe | FOLK (Folk Show), CNTRY/BL (Bob Harris Country, Paul Jones), JAZZ/SOUL (Jamie Cullum, Clare Teal), ROCK (Sounds of the 60s/70s/80s), REGGAE (Rodigan), TALK (Jeremy Vine) | `Radio-BBC-Radio-2`, ~11,000, 2016 |
| David Rodigan on Kiss FM | Europe | REGGAE | title search, 1983–2017 |
| Kiss FM, Kool FM, BBC Radio 1 Essential Mix, hr3 Clubnight, UK club-night tapes | Europe | ELEC | `ravetapes` (724 tapes) |
| Radio Australia | Australia | TALK | Shortwave Radio Audio Archive (29) |
| All India Radio, China Radio International, Voice of Korea | Asia | TALK | Shortwave Radio Audio Archive (30, 16, 42) |
| Radio Moscow | Europe, Asia | TALK | Shortwave Radio Audio Archive (47) |
| Voice of Greece | Europe | ALL only (mostly Greek music) | Shortwave Radio Audio Archive (43) |
| Radio Havana Cuba | N. America | TALK | Shortwave Radio Audio Archive (9) |
| HCJB | S. America | TALK | Shortwave Radio Audio Archive (6) |
| Radio Cairo | Africa, Middle East | TALK | Shortwave Radio Audio Archive (5) |
| Voice of Nigeria | Africa | TALK | Shortwave Radio Audio Archive (7) |
| Kol Israel, IRIB | Middle East | TALK | Shortwave Radio Audio Archive (6, 17) |
| Mr. Ghost Goes to Town (XRAY FM Portland) | N. America | ROCK | `mr-ghost-goes-to-town`, 2014–2024 |
| Old Time Radio (music broadcasts) | N. America | CNTRY/BL (Grand Ole Opry), CLASS (Bell Telephone Hour, Voice of Firestone), JAZZ/SOUL (Jubilee, Spotlight Bands) | inside `oldtimeradio` |

Kiss FM London and BBC Radio 1 each count once as stations, even though they appear in several archives.

**Still to confirm:** the BBC collections are marked "stream only" on archive.org. If they don't play through the app, they'll need a different approach.
