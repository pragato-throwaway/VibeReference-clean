import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.spec.ts'],
    environment: 'node',
    // The local-mode build (next build, ~500 static pages) runs in globalSetup,
    // but keep generous timeouts for slow CI machines and remote targets.
    testTimeout: 120_000,
    hookTimeout: 600_000,
    globalSetup: ['tests/utils/global-setup.ts'],
    // Each spec starts its own server; run them serially to keep output readable
    // and avoid rebuilding/racing on the shared ./out directory.
    fileParallelism: false,
    reporters: ['default'],
  },
});
