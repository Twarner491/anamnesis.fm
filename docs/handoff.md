# Where we left off (30 Nov 2026)

## Running
- Main radio: localhost:4321 (API 8787). Test copy with the new sources: `experiments/new-sources`, localhost:4322 (API 8788), started with "Start new sources test.command".
- Nothing is committed or pushed: all of this session's work is uncommitted in the working tree (main) and in `experiments/new-sources`.

## Done tonight
- Region dial always lands where you turn it; genre/era give way instead (`src/stores/filters.ts`, `FilterDial.tsx`, `tests/filters.test.ts`).
- Player refuses to queue a recording whose regions don't include the region on the dial (`audio-manager.ts`).
- Africa cleaned: dropped Modern Ghana Radio Center (diaspora online station), Radio Kudirat, ICACA diaspora uploads, the Israel Radio item in Radio Cairo. Test copy: removed 702 The Money Show (sounded like generic business radio); RFI Couleurs tropicales is Europe only; Music Time in Africa stays Africa (rule added to docs/station-rules.md).
- Second source sweep written up in "Music radio archives beyond archive.org" (https://claude.ai/artifact/FrqdEDgYDHpxcWzKS85knV).

## Done 30 Nov (test copy)
- Regional genres: TANGO, FOLKLORE, SAMBA, HIGHLIFE, FILMI, PERSIAN, shown only on their region's dial (docs/station-rules.md).
- Added: Rádio Tupi RJ 1947-51, Rádio Nacional RJ 1951 (No Mundo do Baião), Rádio Record SP 1948, Springbok Radio dramas, Radio Peking 1970/76/85, Irresistible Tango (Radio Nacional AM 870), Musincronía (UNI Radio Uruguay). Index entries for these were measured from the browser (the launcher's --only-missing run will redo them).
- Skipped Candombe de Vuelta: three different stations, one online-only, mostly talk.
- Outside sites count too (any streamable feed): `anchor.fm` added to the external hosts.

## Tuning in (30 Nov, main and test copy)
- Every broadcast starts at a random point in its first 10 minutes (first 40% for short ones): `startOffset` in `src/lib/audio-manager.ts`.
- Tuning in, over 1 to 2.2 seconds and different each time: the recording comes up from muffled and fluttering (sometimes overshooting and coming back), the static swells then falls away, and about half the time there's a falling whistle (`tuneIn` in audio-manager.ts and tuning-sound.ts). On iPhone and iPad only the static fade happens: the recording has to stay outside Web Audio so it keeps playing with the screen locked.

- Fading out: skipping, or reaching the end, fades the broadcast back into static (tune-in in reverse, sometimes with a rising whistle). Turning a dial still cuts straight to static.

## Fewer repeats (30 Nov, main and test copy)
- The player remembers the last 300 broadcasts between visits (`$recentPlays`, localStorage `radio:recent`). Broadcasts heard lately aren't offered again while a station has anything else.
- Stations heard lately go to the back of the line (`stationOrder` in the worker: the most recent half, least recent first), and each search gives one recording per station.
- Search results keep the stations' random order instead of whichever answered first. Ready-made lists like Music Time in Africa always answered first and filled the queue, so they came up far too often.

## Check-through (30 Nov evening, main and test copy)
Fixed:
- Searches could hang for good: the worker shared archive.org requests still in flight between visitors, which Cloudflare Workers can't do. Now only finished answers are shared, and every search answers within 7 seconds (`HARD_DEADLINE_MS`).
- When searches failed, the player could say "No recordings match" instead of retrying. Now a failed search is reported as a failure, and the player keeps tuning.
- If archive.org stops answering, the second try goes to stations outside it first (test copy).
- RFI Couleurs tropicales never played: its audio host (audiomeans.fr) wasn't allowed. Added.
- Skipping in the first 2 seconds of a tune-in could make the fade throw an error and cut off. Fades now take over from each other cleanly.
- Fade-out is a real crossfade: the static rises from the first moment, louder at first then settling, and the fade starts 3 s early, using the file's own length rather than the browser's estimate. It then moves straight on.
- No station plays twice in a row when there's a choice (`queueApart`). A station that's played everything it has steps aside while others have something new.
- Flaky tests fixed (random station picks, timing).
Checked fine: pause/resume mid-fade, double skip, dial turned mid-fade, hearting, the regional genre dials, 100-play repeat simulations (WORLD: 87 stations, no broadcast twice, no station twice within 20 plays).
Not finished: the full dial sweep. My sweep got this connection rate-limited by archive.org (fine from elsewhere). While that lasts, only the outside stations play (why Music Time in Africa kept coming up in Africa). Re-check the archive.org dials once it lifts, gently (a few at a time).

## No more "Could not reach the archive" (30 Nov)
- The player never gives up on a slow archive.org: it keeps the static going and asks again (1.5 s, 4 s, 8 s, 15 s, then every 20 s) until something plays. Penguin Radio still says when it's down.
- Several broadcasts failing in a row no longer stops the radio with "recordings are unavailable": it pauses briefly and tries again. Recordings that wouldn't load aren't offered again that session.
- If recordings were offered but none would load, it keeps tuning instead of saying "No recordings match". That message is only for dials with genuinely nothing.
- The server falls back to an earlier archive.org answer (that search, or any page from the same station) when archive.org fails.
- A station that's the only one to answer in time gives one broadcast, not a run of four (that was KBS Kyoto x4 on Asia).

## Next up
1. Add ABC The Music Show (feed URL to find again).
2. Read broadcast dates from titles (Media Network Vintage Vault).
3. Measure episode lengths at index time (Radio UNAM, KBS World, RTI).
4. Decide on Afropop Worldwide, AMAR, La Noche Finde (station rules).
5. Decide what goes from the test copy into main, then commit.
6. Later ideas: random station per dial return, start partway into an episode, NOW button (docs/ideas.md).

## Always-on radio (menu bar app)

- The menu bar app (menubar/AnamnesisBar.swift) now keeps the chosen radio running itself: it registers to open at login, runs that folder's `Start ….command` with `RADIO_BACKGROUND=1` (no Terminal window; output in `.logs/background.log`) and restarts it 5 seconds after it stops.
- In background mode the launcher frees its ports first, never waits for Return, and exits (so the app restarts it) if the radio doesn't come up within 90 seconds or stops answering for a minute.
- Double-clicking a launcher while the app is keeping the radio running just switches the app to that radio (`defaults … url`) and opens it.
- The page retries every 3 seconds until the radio answers, so it's never left blank after logging in.
- Right-click the icon → "Keep the radio running" turns all of this off (setting `keepRunning`). The build script stores the project folder (`project`) and Node's PATH (`path`).

## Only offering what will play (2 Dec 2026)

- `shared/playable.ts` is the one test of "is this a whole, playable broadcast": a file of 20+ minutes, or a broadcast stored in numbered parts that add up to 20+ minutes (played back to back as one), not taken down. "Access-restricted" items still stream in full, so that flag is ignored.
- The station index (`npm run stations:index`) now counts only playable recordings: every one where a dial position has 20 or fewer, otherwise a random sample of 8 (up to 32 when the first 8 find nothing, since some stations are mostly short clips). Checks are kept a month in `node_modules/.cache/anamnesis-playable.json`, so re-runs are quick. Stations that came out empty: The Joy Boys (now video only), KBS Kyoto and Mutante Radio (no audio files).
- Stations whose recordings each carry their own genre (Radio Rurale de Kayes) are counted per genre, so a talk programme never lights up the folk dial.
- The player never plays a broadcast that doesn't fit the dials as they are now, looks a few more times when a search turns up only clips, and only then says there's nothing here.
- When archive.org is slow, a search that misses the 7-second answer keeps going in the background (`ctx.waitUntil`) and is saved; the player's next try asks for the same page and gets it at once.
- Checking every dial position: `scripts/offered-combos.ts` lists all the positions the dials offer; each was searched on the running radio and its first playable broadcast stream-tested. Do this gently (one or two at a time): archive.org throttles heavy use.

## Favourites kept safe, sharing, fades (3 Dec 2026)
- Favourites back themselves up with nothing on screen: to the API under a private code (`shared/favourites-backup.ts`, routes `/api/favourites/<code>` in the worker, kept in the `LISTENERS` KV under `favourites_<code>`), and to IndexedDB in the browser. On opening, the radio merges this browser, the IndexedDB copy and the server copy. Removals are remembered with their time, so nothing comes back that was removed, and nothing is lost by syncing an empty copy. `?favourites=<code>` adopts that backup on another device.
- On Jack's Mac the API is the local one, so backups live in `worker/.wrangler/state`, and the launcher also copies them every 5 minutes into `Favourites backup/` (one dated copy a day, 30 days kept; gitignored).
- Share links: `https://anamnesis.fm/?listen=<base64url JSON of the favourite>`. The radio shows SHARED WITH YOU · PRESS PLAY, turns the dials to it, and plays it on play or power.
- Playing a favourite turns the dials to its region, genre and decade without retuning (`showDialsFor`), then the radio carries on from there.
- Dial turns fade the broadcast into static first (`filtersChanged` waits for `tuneOut`); only the last of a quick run of turns retunes.
- Titles too long for the display scroll (`ScrollingText`, which measures itself whenever it appears or resizes).

