import { defineConfig } from 'vitest/config';
import { resolve } from 'node:path';

/**
 * Vitest, not Jest, and deliberately: every other repo in this family tests
 * with vitest, and the logic worth testing here — the store wiring, the
 * document model, the platform adapters — is plain TypeScript. React Native
 * components stay thin enough to be checked by types and by the app itself.
 */
export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      '@sudobility/music_lib': resolve(__dirname, 'src/app-library.ts'),
      '@sudobility/music_lib-core': resolve(
        __dirname,
        'node_modules/@sudobility/music_lib/dist/index.js',
      ),
    },
  },
  test: {
    // The defaults (5 s a test, 10 s a hook) are too tight when the machine is
    // busy, e.g. while push_projects.sh validates the repos one after another:
    // a test that loads a large module graph then times out without being wrong.
    testTimeout: 30000,
    hookTimeout: 30000,
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
    server: {
      deps: {
        inline: [/@sudobility\/(music_editing|music_player)/],
        external: ['@sudobility/music_types', 'zod'],
      },
    },
  },
});
