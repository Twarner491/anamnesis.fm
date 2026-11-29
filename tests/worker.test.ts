import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import worker from '../worker/src/index';
const env = {CORS_ORIGIN:'https://anamnesis.fm'};
const request = (path: string, init?: RequestInit) => worker.fetch(new Request(`https://api.example${path}`,init),env);
beforeEach(() => vi.stubGlobal('fetch', vi.fn()));
afterEach(() => vi.unstubAllGlobals());

const archive = (docs: Record<string, unknown>[]) => async () => Response.json({response: {docs, numFound: docs.length}});
const queries = () => vi.mocked(fetch).mock.calls.map(([url]) => new URL(String(url)).searchParams.get('q')!);

it('draws from a bounded number of stations, one query each', async () => {
  vi.mocked(fetch).mockImplementation(archive([{identifier: 'one', creator: ['A', 'B']}]));
  const result = await request('/api/search');
  expect(result.status).toBe(200);
  const data = await result.json();
  expect(data.items[0].creator).toBe('A, B');
  const stations = new Set(queries().map(q => q.match(/collection:"([^"]+)"/)![1]));
  expect(stations.size).toBeLessThanOrEqual(8);
  for (const q of queries()) expect(q.length).toBeLessThan(3500);
});

it('never searches the giant umbrella collections', async () => {
  vi.mocked(fetch).mockImplementation(archive([]));
  for (let i = 0; i < 10; i++) await request('/api/search');
  for (const q of queries()) expect(q).not.toMatch(/radioprograms|radiostationarchives|radioshowarchive/);
});

it('finds Australian hip-hop by real station inside the mixed hip-hop archive', async () => {
  vi.mocked(fetch).mockImplementation(archive([{identifier: 'sydney-show', year: 1994}]));
  const data = await (await request('/api/search?location=Australia&genre=hiphop')).json();
  expect(data.items[0]).toMatchObject({identifier: 'sydney-show'});
  expect(data.items[0].station).toMatch(/Sydney/);
  for (const q of queries()) expect(q).toMatch(/subject:2(ser|mbs|nsb|rdj|rsr)/);
});

it('reads the broadcast year from old-time radio titles instead of the upload year', async () => {
  vi.mocked(fetch).mockImplementation(archive([
    {identifier: 'fmm-411111', title: 'Fibber Mc Gee And Molly 41 11 11 Ice Skating', year: 2010},
    {identifier: 'fmm-undated', title: 'Fibber Mc Gee And Molly', year: 2016},
  ]));
  const data = await (await request('/api/search?location=North%20America&genre=drama-comedy&era=1940-1949')).json();
  const fibber = data.items.filter((i: {station: string}) => i.station === 'Fibber McGee and Molly');
  if (fibber.length) expect(fibber).toEqual([expect.objectContaining({identifier: 'fmm-411111', date: '1941'})]);
  // Stations whose year field is unreliable are never searched by year.
  for (const q of queries().filter(q => q.includes('"fibbermcgee"'))) expect(q).not.toContain('year:[');
});

it('limits each station to a few recordings per search so none can dominate', async () => {
  vi.mocked(fetch).mockImplementation(archive(Array.from({length: 50}, (_, i) => ({identifier: `imus-${i}`, year: 2010}))));
  const data = await (await request('/api/search?location=North%20America&genre=news-talk&era=2010-2019')).json();
  const counts = new Map<string, number>();
  for (const item of data.items) counts.set(item.station, (counts.get(item.station) || 0) + 1);
  for (const count of counts.values()) expect(count).toBeLessThanOrEqual(4);
});

it('accepts the new genre ids and ignores old ones', async () => {
  vi.mocked(fetch).mockImplementation(archive([]));
  expect((await (await request('/api/search?genre=talk')).json()).items).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
  await request('/api/search?genre=reggae');
  expect(queries().some(q => q.includes('federation-invasion') || q.includes('mystic-sound'))).toBe(true);
});

it('drops files too short to be whole broadcasts', async () => {
  vi.mocked(fetch).mockImplementation(async () => Response.json({metadata: {title: 'Tape'}, files: [
    {name: 'jingle.mp3', length: '00:09'}, {name: 'clip.mp3', length: '600'}, {name: 'show.mp3', length: '58:20'}, {name: 'unknown.mp3'},
  ]}));
  const data = await (await request('/api/metadata/tape')).json();
  expect(data.audioFiles.map((f: {name: string}) => f.name)).toEqual(['show.mp3', 'unknown.mp3']);
  const short = await (await request('/api/metadata/tape?short=1')).json();
  expect(short.audioFiles.map((f: {name: string}) => f.name)).toEqual(['clip.mp3', 'show.mp3', 'unknown.mp3']);
});

it('never widens an empty region/genre intersection to worldwide results', async () => {
  const result = await request('/api/search?location=Asia&genre=hiphop');
  expect((await result.json()).items).toEqual([]);
  expect(fetch).not.toHaveBeenCalled();
});

it('returns an error with CORS when an awaited upstream request rejects', async () => {
  vi.mocked(fetch).mockRejectedValue(new Error('upstream unavailable'));
  const result = await request('/api/search');
  expect(result.status).toBe(500);
  expect(result.headers.get('Access-Control-Allow-Origin')).toBe(env.CORS_ORIGIN);
});

it('normalizes array metadata and prefers the recording year', async () => {
  vi.mocked(fetch).mockResolvedValue(Response.json({metadata:{title:['Show'],creator:['A','B'],year:'1942',date:'2026-01-01'},files:[{name:'a.mp3'},{name:'video.mp4'}]}));
  const data = await (await request('/api/metadata/one')).json();
  expect(data).toMatchObject({title:'Show',creator:'A, B',date:'1942',audioFiles:[{name:'a.mp3'}]});
});

it('preserves byte-range status and headers for seeking', async () => {
  vi.mocked(fetch).mockResolvedValue(new Response(new Uint8Array(16), {status:206,headers:{'Content-Type':'audio/mpeg','Content-Range':'bytes 0-15/100','Content-Length':'16'}}));
  const result = await request('/api/stream/item/audio.mp3',{headers:{Range:'bytes=0-15'}});
  expect(result.status).toBe(206);
  expect(result.headers.get('Content-Range')).toBe('bytes 0-15/100');
  expect(vi.mocked(fetch).mock.calls[0][1]?.headers).toMatchObject({Range:'bytes=0-15'});
});

it('preserves unsatisfiable range responses', async () => {
  vi.mocked(fetch).mockResolvedValue(new Response(null,{status:416,headers:{'Content-Range':'bytes */100'}}));
  const result = await request('/api/stream/item/audio.mp3',{headers:{Range:'bytes=200-300'}});
  expect(result.status).toBe(416);
  expect(result.headers.get('Content-Range')).toBe('bytes */100');
});

it('supports www origin without reflecting arbitrary sites', async () => {
  const www = await request('/missing',{headers:{Origin:'https://www.anamnesis.fm'}});
  const other = await request('/missing',{headers:{Origin:'https://unrelated.example'}});
  expect(www.headers.get('Access-Control-Allow-Origin')).toBe('https://www.anamnesis.fm');
  expect(www.headers.get('Vary')).toBe('Origin');
  expect(other.headers.get('Access-Control-Allow-Origin')).toBe(env.CORS_ORIGIN);
});

it('uses the stable Penguin Radio playlist ID rather than a renamed profile', async () => {
  vi.mocked(fetch).mockResolvedValue(Response.json({tracks:[{id:123,title:'Penguin',duration:2000}]}));
  const result = await request('/api/penguin-radio');
  expect(String(vi.mocked(fetch).mock.calls[0][0])).toContain('/playlists/2180699213?');
  expect((await result.json()).items[0]).toMatchObject({soundcloudId:123,title:'Penguin',duration:2});
});

it('does not pretend an HLS playlist is a progressive audio file', async () => {
  vi.mocked(fetch).mockResolvedValue(Response.json({media:{transcodings:[{url:'https://stream.example/hls',format:{protocol:'hls',mime_type:'audio/mpegurl'}}]}}));
  const result = await request('/api/soundcloud-stream/123');
  expect(result.status).toBe(500);
  expect(fetch).toHaveBeenCalledTimes(1);
});

it('rejects malformed track identifiers before any upstream call', async () => {
  const result = await request('/api/soundcloud-stream/123%3Fx=1');
  expect(result.status).toBe(400);
  expect(fetch).not.toHaveBeenCalled();
});

it('lets a small station repeat after every item has been played', async () => {
  vi.mocked(fetch).mockImplementation(archive([{identifier: 'only', title: 'Only show', year: 1995}]));
  const data = await (await request('/api/search?location=Australia&exclude=only')).json();
  expect(data.items.some((i: {identifier: string}) => i.identifier === 'only')).toBe(true);
});


it('answers once a few stations reply instead of waiting for the slowest', async () => {
  vi.useFakeTimers();
  let call = 0;
  vi.mocked(fetch).mockImplementation(async () => {
    const n = call++;
    // Three stations answer at once; the rest take 10 seconds.
    if (n >= 3) await new Promise(r => setTimeout(r, 10000));
    return Response.json({response: {docs: [{identifier: `item-${n}`, year: 2012}], numFound: 1}});
  });
  const pending = request('/api/search?genre=news-talk&era=2010-2019');
  await vi.advanceTimersByTimeAsync(100);
  const data = await (await pending).json();
  expect(data.items.length).toBeGreaterThan(0);
  vi.useRealTimers();
});

it('reports no recordings, rather than an outage, when stations answer empty', async () => {
  vi.mocked(fetch).mockImplementation(async () => Response.json({response: {docs: [], numFound: 0}}));
  const result = await request('/api/search?genre=news-talk');
  expect(result.status).toBe(200);
  expect((await result.json()).items).toEqual([]);
});
