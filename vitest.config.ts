import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // experiments/ holds whole copies of the radio for trying things out; they run their own tests.
    exclude: [...configDefaults.exclude, 'experiments/**'],
  },
});
