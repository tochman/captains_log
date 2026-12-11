import { defineConfig } from 'vitest/config';
import { coverageThresholds } from '../vitest.shared';

export default defineConfig({
  test: {
    setupFiles: ['./test/setup/log-leak.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      // main.ts only wires config → adapters → app; exercised by the integration smoke test.
      exclude: ['src/main.ts'],
      thresholds: coverageThresholds,
    },
  },
});
