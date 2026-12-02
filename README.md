# anamnesis.fm

*A time traveling radio.*

Listen in at [anamnesis.fm](https://anamnesis.fm).

---

Turn the dials (region, genre, and the timeline for the era) and the radio tunes into a real
broadcast from that place and time: old time radio dramas, hip-hop mix shows, shortwave news,
jazz festivals, pirate radio, community stations from around the world.

- **Whole broadcasts only.** Every recording is a full broadcast of 20 minutes or more from a
  real station, never a clip or a single song. Broadcasts stored as numbered parts play back to
  back as one.
- **Honest dials.** A dial position is only offered when something playable is behind it. The
  station index counts every station's playable recordings, by genre and decade.
- **Mostly from the [Internet Archive](https://archive.org/)**, with some stations from other
  archives and broadcasters: Kayes (Mali, UCLA Library), Voice of America, RTVE, Kan and others.
  The About page lists them all.

The full station list, with where each station broadcast from and its years, is in
[`shared/stations.ts`](shared/stations.ts). The rules every station has to meet are in
[`docs/station-rules.md`](docs/station-rules.md).

---

- [Fork this repository](https://github.com/Twarner491/anamnesis.fm/fork)
- [Watch this repo](https://github.com/Twarner491/anamnesis.fm/subscription)
- [Create issue](https://github.com/Twarner491/anamnesis.fm/issues/new)

## Development and verification

Use Node 22.12 or newer. Install with `npm ci` and `npm ci --prefix worker`.
Run `npm run dev --prefix worker` and `npm run dev` in separate terminals;
Astro proxies `/api` to the local worker on port 8787.

On a Mac you can instead double-click `Start anamnesis.fm.command`: it installs what's needed,
counts the stations and starts both. `menubar/` builds an optional menu bar app that keeps the
radio running from login (double-click `menubar/Build menu bar app.command`).

Before deploying, run `npm test`, `npm run check`, and `npm run build`.
The tests cover playback (tuning in and out, retries, broadcasts in parts, skipping),
era filtering, what counts as playable, Archive query limits, stream ranges, and
Penguin Radio's stable playlist ID.

The frontend deploys to GitHub Pages on a push to `main`. Deploy the API
separately with `npm run deploy --prefix worker`. **Do this whenever `worker/` or `shared/`
changes**: the stations, the station index and the playability rules live in the API, and
the site depends on them. Production defaults to
`https://anamnesis-api.teddy-557.workers.dev`; `PUBLIC_API_URL` can override it.

### Stations and the station index

- Stations are listed in `shared/stations.ts`. Stations outside the Internet Archive (ready-made
  lists, podcast feeds, HLS streams) are described in `shared/external.ts`.
- `npm run stations:index` recounts every station's playable recordings per genre and decade
  into `shared/station-index.json`. It checks every recording where a dial position has 50 or
  fewer, and a sample where it has more. Checks are remembered for a month in
  `node_modules/.cache/`, so re-runs are quick. Run it after changing stations, and now and
  then as archives change, then redeploy the API.
- `scripts/offered-combos.ts` lists every dial position the radio offers, for play-testing
  against a running radio. Go gently: the Internet Archive throttles heavy use.

`docs/handoff.md` has notes on how each part works, and `docs/ideas.md` has ideas for later.

### Penguin Radio

Penguin Radio uses SoundCloud playlist **2180699213** (11 recordings), at
[AntarticaFM](https://soundcloud.com/teddywarner/sets/antartica-fm). Using its ID
keeps account renames from breaking playback. It still depends on SoundCloud's
public API client ID and progressive MP3 availability. If playback fails, check
`/api/penguin-radio` and a `Range: bytes=0-1023` request to
`/api/soundcloud-stream/<soundcloudId>`; expect JSON and a 206 audio/mpeg response.
