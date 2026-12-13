import { defineConfig } from 'vitest/config';
import { coverageThresholds } from '../vitest.shared';

export default defineConfig({
  test: {
    setupFiles: ['./test/setup/log-leak.ts'],
    coverage: {
      provider: 'v8',
      // scripts/ (the command's wiring to the real Google) is outside src/, so it is not counted; what it calls is in src/archive and is.
      include: ['src/**'],
      // main.ts only loads the config, starts the scheduler and listens. The wiring is in compose.ts, which is covered (composition-root.test.ts).
      // The landing page is a static document (data), checked by landing.test.ts; it is not TypeScript.
      exclude: ['src/main.ts', 'src/**/*.html'],
      thresholds: coverageThresholds,
    },
  },
});
