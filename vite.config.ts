import { defineConfig } from 'vitest/config';

export default defineConfig({
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
  build: {
    target: 'es2023',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rolldownOptions: {
      output: {
        /*
         * Libraries in their own chunks: none of them crosses the warning limit, they load in
         * parallel with the app, and a new build of the app leaves them cached.
         */
        codeSplitting: {
          groups: [
            { name: 'three', test: /node_modules[\\/]three[\\/]/, priority: 3 },
            { name: 'postfx', test: /node_modules[\\/](postprocessing|n8ao)[\\/]/, priority: 2 },
            { name: 'motion', test: /node_modules[\\/](gsap|lenis)[\\/]/, priority: 1 },
          ],
        },
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    /* config.test.ts reads tokens.css as raw text; other CSS stays stubbed. */
    css: { include: [/tokens\.css/] },
  },
});
