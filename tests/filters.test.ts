import { beforeEach, expect, it } from 'vitest';
import { $era, $genre, $location, setGenre, setLocation } from '../src/stores/filters';
import { isAvailable } from '../src/lib/availability';

beforeEach(() => {
  $era.set(null);
  $genre.set(null);
  $location.set(null);
});

it('turning the region dial to Africa always plays Africa', () => {
  // Nothing African under these two dials, so before this fix the region dial skipped past Africa.
  $era.set('1950-1959');
  $genre.set('electronic');
  setLocation('Africa');
  expect($location.get()).toBe('Africa');
  expect(isAvailable($era.get(), $location.get(), $genre.get())).toBe(true);
});

it('keeps the genre when the era alone can give way', () => {
  $era.set('1950-1959');
  $genre.set('news-talk');
  setLocation('Africa');
  expect($location.get()).toBe('Africa');
  expect($genre.get()).toBe('news-talk');
});

it('turning the genre dial keeps the region', () => {
  setLocation('Africa');
  $era.set('1970-1979');
  setGenre('world');
  expect($location.get()).toBe('Africa');
  expect(isAvailable($era.get(), $location.get(), $genre.get())).toBe(true);
});

it("offers a region's own genres on that region's dial, and drops them back on WORLD", () => {
  expect(isAvailable(null, 'Africa', 'highlife')).toBe(true);
  expect(isAvailable(null, 'South America', 'tango')).toBe(true);
  expect(isAvailable(null, 'Asia', 'filmi')).toBe(true);
  expect(isAvailable(null, 'Middle East', 'persian')).toBe(true);
  expect(isAvailable(null, 'Europe', 'tango')).toBe(false);
  setLocation('South America');
  setGenre('tango');
  setLocation(null);
  expect($genre.get()).toBe(null);
});

it("offers Pirate on the UK's dial only, though British stations count as Europe too", () => {
  setLocation('UK');
  $genre.set('pirate');
  setLocation('Europe');
  expect($genre.get()).toBe(null);
});

it('finds older broadcasts outside North America and Europe', () => {
  expect(isAvailable('1940-1949', 'South America', null)).toBe(true);
  expect(isAvailable('1950-1959', 'South America', 'samba')).toBe(true);
  expect(isAvailable('1970-1979', 'Asia', 'news-talk')).toBe(true);
});
