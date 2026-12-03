import { expect, it } from 'vitest';
import { STATIONS, stationQuery, yearFromText, lengthSeconds, matchingStations, stationGenres, stationKey, stationCount, MIN_STATIONS } from '../shared/stations';
import { GENRES, LOCATIONS } from '../src/lib/constants';

it('lists each station once', () => {
  const keys = STATIONS.map(stationKey);
  expect(new Set(keys).size).toBe(keys.length);
});

it('counts real stations, not archive uploads', () => {
  // The hip-hop archive holds shows from many real stations (docs/station-audit.md).
  for (const region of ['north-america', 'europe', 'australia'] as const) {
    expect(stationCount(region, 'hiphop', null)).toBeGreaterThanOrEqual(MIN_STATIONS);
  }
  // A 2MBS show and 2MBS's own uploads are one station.
  const australia = matchingStations('australia', null, null);
  expect(australia.length).toBeGreaterThan(stationCount('australia', null, null));
});

it('keeps the dropped stations out (docs/station-audit.md)', () => {
  const dropped = ['radioprograms', 'radiostationarchives', 'radioshowarchive', 'psicotropicodelia', 'vanzemlja-sounds',
    'radio-pakistan-general-overseas-svc-han', 'OTRR_Certified_Lux_Radio_Theatre', 'sraa-voice-of-kenya-circa-1975',
    'sraa-syrian-radio-amp-television-1970s-recording', 'EdMorenosTributeToTomPepperChairmanRadioInvictaAutum1964',
    'death-is-not-the-end-london-pirate-radio-adverts-1984-1993-vol.-1'];
  for (const id of dropped) expect(STATIONS.map(s => s.id)).not.toContain(id);
});

it('brings back small stations once the minimum is one recording', () => {
  const keys = STATIONS.map(s => s.key ?? s.id);
  for (const key of ['mutante-radio', 'sraa-radio-thailand']) expect(keys).toContain(key);
});

it('uses only genres and regions the dials know about', () => {
  const genreIds = new Set(GENRES.map(g => g.query).filter(Boolean));
  const regionIds = new Set(LOCATIONS.map(l => l.id));
  for (const station of STATIONS) {
    for (const g of stationGenres(station)) expect(genreIds).toContain(g);
    for (const r of [...station.regions, ...Object.keys(station.regionQueries || {})]) expect(regionIds).toContain(r);
    if (station.years) expect(station.years[0]).toBeLessThanOrEqual(station.years[1]);
  }
});

it('fixes the audit mislabels', () => {
  const genresOf = (id: string) => stationGenres(STATIONS.find(s => s.id === id)!);
  expect(genresOf('uprisingradio')).not.toContain('hiphop');
  expect(genresOf('wjms-radio')).toContain('jazz-soul');
  expect(genresOf('crapfromthepast')).toContain('rock');
  expect(STATIONS.find(s => s.id === 'lavoladoraradioarchive')!.regions).toEqual(['north-america']);
  expect(STATIONS.find(s => s.id === 'radioislaminternational')!.regions).toEqual(['africa']);
  const evr = STATIONS.find(s => s.id === 'eastvillageradio')!;
  expect(evr.shows!['eastvillageradio-black-and-blue-take-over']).toEqual(['rock']);
  expect(evr.shows!['eastvillageradio-jamaica-rock']).toEqual(['reggae']);
});

it('reads broadcast years from titles only when they fit the station', () => {
  expect(yearFromText('Fibber Mc Gee And Molly 41 11 11 Ice Skating', [1935, 1959])).toBe(1941);
  expect(yearFromText('01 38-07-11 Dracula.mp3', [1938, 1938])).toBe(1938);
  expect(yearFromText('2014 04 04 Afghanistan', [2013, 2016])).toBe(2014);
  expect(yearFromText('concertzender_20130412_1200', [2000, 2019])).toBe(2013);
  expect(yearFromText('Fibber Mc Gee And Molly', [1935, 1959])).toBeNull();
  expect(yearFromText('Uploaded 2010', [1935, 1959])).toBeNull();
});

it('parses archive lengths', () => {
  expect(lengthSeconds('3548.76')).toBeCloseTo(3548.76);
  expect(lengthSeconds('58:20')).toBe(3500);
  expect(lengthSeconds('1:02:03')).toBe(3723);
  expect(lengthSeconds(undefined)).toBeNull();
});

it('has enough stations for the whole-world, all-genre dial', () => {
  expect(matchingStations(null, null, null).length).toBeGreaterThanOrEqual(MIN_STATIONS);
});

it('files each recording under the genre it actually is', () => {
  const tripleJ = STATIONS.find(s => s.id === 'triple-j')!;
  // Flavor Flav on Triple J is hip-hop, not rock.
  expect(stationQuery(tripleJ, 'australia', 'rock', null)).not.toContain('-title');
  expect(stationQuery(tripleJ, 'australia', 'hiphop', null)).toContain('flavor flav');
  // A rock station's reggae and jazz broadcasts stay out of rock.
  const ksan = STATIONS.find(s => s.key === 'fm-ksan')!;
  const rock = stationQuery(ksan, null, 'rock', null)!;
  expect(rock).toContain('NOT (title:(reggae OR marley');
  expect(rock).toContain('NOT ((title:(jazz OR soul OR funk)');
});

it("keeps each region's own genre in its region", () => {
  const home: Record<string, string> = {tango: 'south-america', folklore: 'south-america', samba: 'south-america', highlife: 'africa', filmi: 'asia', persian: 'middle-east', pirate: 'uk'};
  for (const option of GENRES.filter(g => g.regional)) {
    const stations = STATIONS.filter(s => stationGenres(s).has(option.query as never));
    expect(stations.length).toBeGreaterThan(0);
    for (const s of stations) {
      // Pirate is Britain's, and British stations count as Europe too.
      if (option.home) expect(s.regions).toContain(home[option.query!]);
      else expect(s.regions).toEqual([home[option.query!]]);
    }
  }
});

it('reads a broadcast year as the dial frequency', async () => {
  const {yearFrequency} = await import('../src/lib/constants');
  expect(yearFrequency('1946')).toBe('46');
  expect(yearFrequency('1946-05-22')).toBe('46');
  expect(yearFrequency('2005')).toBe('05');
  expect(yearFrequency(undefined)).toBe(null);
  expect(yearFrequency('undated')).toBe(null);
});

it('puts British stations under both UK and Europe', () => {
  const uk = matchingStations('uk', null, null);
  expect(uk.length).toBeGreaterThan(10);
  for (const station of uk) expect(station.regions).toContain('europe');
  expect(uk.map(s => s.name)).not.toContain('King Shiloh Sound System Radio Show'); // Amsterdam
  expect(LOCATIONS.map(l => l.id)).toContain('uk');
});
