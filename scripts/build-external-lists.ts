// Builds the recording lists for stations outside archive.org that have no feed,
// and writes them to shared/external/<list>.json. Run by the station index builder
// when a list is empty; run directly with --refresh to fetch again:
//   node --experimental-strip-types --no-warnings scripts/build-external-lists.ts --refresh

import { readFile, writeFile } from 'node:fs/promises';
import type { ExternalRecording } from '../shared/external.ts';

const UA = { 'User-Agent': 'anamnesis.fm station index (https://anamnesis.fm)' };
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

async function text(url: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
      if (response.status === 404) return '';
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.text();
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise(r => setTimeout(r, 1500 * attempt));
    }
  }
}

/** Music Time in Africa: about 800 Voice of America broadcasts, 1966–2004, at the University of Michigan. */
export async function buildMtia(): Promise<ExternalRecording[]> {
  const base = 'https://mtia.labs.si.umich.edu';
  const dates = new Set<string>();
  for (let page = 1; page <= 100; page++) {
    const html = await text(`${base}/?page=${page}`);
    const found = [...html.matchAll(/\/broadcast\/(\d{4}-\d{2}-\d{2})\//g)].map(m => m[1]);
    if (!found.length) break;
    found.forEach(d => dates.add(d));
  }
  const queue = [...dates].sort();
  const recordings: ExternalRecording[] = [];
  let skipped = 0;
  await Promise.all(Array.from({ length: 3 }, async () => {
    while (queue.length) {
      const date = queue.shift()!;
      // One broken page shouldn't stop the list: skip it and carry on.
      const html = await text(`${base}/broadcast/${date}/`).catch(() => { skipped++; return ''; });
      const url = html.match(/https:\/\/[a-z0-9.-]+\.tigris\.dev\/[^"'\s]+\.mp3/i)?.[0];
      if (!url) continue; // no audio digitised for this broadcast
      const [y, m, d] = date.split('-').map(Number);
      recordings.push({ id: date, title: `Music Time in Africa, ${d} ${MONTHS[m - 1]} ${y}`, date, url });
    }
  }));
  if (skipped) console.warn(`Music Time in Africa: ${skipped} broadcast pages failed and were skipped.`);
  return recordings.sort((a, b) => a.id.localeCompare(b.id));
}

const LIST_BUILDERS: Record<string, () => Promise<ExternalRecording[]>> = { mtia: buildMtia };

/** Fill any empty list (or all of them with refresh). */
export async function buildExternalLists(refresh = false) {
  for (const [name, build] of Object.entries(LIST_BUILDERS)) {
    const file = new URL(`../shared/external/${name}.json`, import.meta.url);
    const current = JSON.parse(await readFile(file, 'utf8').catch(() => '[]')) as ExternalRecording[];
    if (current.length && !refresh) continue;
    const list = await build();
    await writeFile(file, JSON.stringify(list, null, 1) + '\n');
    console.log(`Wrote shared/external/${name}.json (${list.length} recordings).`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  await buildExternalLists(process.argv.includes('--refresh'));
}
