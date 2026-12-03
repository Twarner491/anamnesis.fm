import { expect, it } from 'vitest';
import { inUK, cityBits, REGION_BITS } from '../src/lib/globe-map';

it('lights up Britain and Northern Ireland, not Ireland or France', () => {
  for (const [lon, lat] of [[-0.1, 51.5], [-3.2, 55.9], [-5.9, 54.6], [-7.3, 55.0], [-5.7, 50.1], [-1.1, 60.4]]) expect(inUK(lon, lat)).toBe(true);
  for (const [lon, lat] of [[-6.3, 53.3], [-8.5, 51.9], [-8.1, 54.65], [1.85, 50.95], [-1.6, 49.6], [4.9, 52.4]]) expect(inUK(lon, lat)).toBe(false);
});

it('counts British lights as Europe too', () => {
  expect(cityBits('uk') & REGION_BITS.europe).toBeTruthy();
  expect(cityBits('europe') & REGION_BITS.uk).toBe(0);
});
