// Every dial position the radio offers (region × genre × era), as API search parameters, so each can be
// play-tested against a running radio (see docs/handoff.md, "Checking every dial position").
//   node --experimental-strip-types --no-warnings scripts/offered-combos.ts > combos.json
import { DECADES, stationCount, type Genre, type Region } from '../shared/stations.ts';

const regions: (Region | null)[] = [null, 'north-america', 'south-america', 'europe', 'uk', 'asia', 'middle-east', 'africa', 'australia'];
const genres: (Genre | null)[] = [null, 'folk', 'jazz-soul', 'hiphop', 'classical', 'country-blues', 'electronic', 'rock', 'reggae',
  'world', 'drama-comedy', 'news-talk', 'tango', 'folklore', 'samba', 'highlife', 'filmi', 'persian', 'pirate'];
const eras: ([number, number] | null)[] = [null, ...DECADES.map(d => [d, d + 9] as [number, number])];

const combos: { q: string; stations: number }[] = [];
for (const region of regions) for (const genre of genres) for (const era of eras) {
  if (!region && !genre && !era) continue;
  const n = stationCount(region, genre, era);
  if (n < 1) continue;
  const p = new URLSearchParams();
  if (era) p.set('era', `${era[0]}-${era[1]}`);
  if (region) p.set('location', region);
  if (genre) p.set('genre', genre);
  combos.push({ q: p.toString(), stations: n });
}
console.log(JSON.stringify(combos));
