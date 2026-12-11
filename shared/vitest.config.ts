import { defineConfig } from 'vitest/config';
import { coverageThresholds } from '../vitest.shared';

export default defineConfig({
  test: {
    coverage: { provider: 'v8', include: ['src/**'], thresholds: coverageThresholds },
  },
});
