import { defineConfig } from 'vitest/config';

// Keep the compiled copies in dist/ out of the run.
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
  },
});
