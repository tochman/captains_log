import { defineConfig } from 'vitest/config';
import { coverageThresholds } from '../vitest.shared';

export default defineConfig({
  test: {
    coverage: {
      provider: 'v8',
      include: ['sbom/**'],
      // main.ts only builds the real file, git and clock ports and calls run(); run() is what the tests cover.
      exclude: ['sbom/main.ts'],
      thresholds: coverageThresholds,
    },
  },
});
