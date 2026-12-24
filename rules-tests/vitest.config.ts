import { defineConfig } from 'vitest/config'

export default defineConfig({
  // The app's source, when a test imports it, must use the same copy of Firebase as the test tools.
  resolve: { dedupe: ['firebase'] },
  test: { include: ['*.test.ts'], environment: 'node', testTimeout: 20000, reporters: 'verbose' },
})
