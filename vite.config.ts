import { loadEnv, type HtmlTagDescriptor, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import vercel from './vercel.json' with { type: 'json' };

/**
 * Headers Vercel sends with every page (vercel.json). The preview server sends them too, so
 * the end-to-end tests run the build under the same Content-Security-Policy.
 */
const SITE_HEADERS = Object.fromEntries(
  (vercel.headers.find((rule) => rule.source === '/(.*)')?.headers ?? []).map(({ key, value }) => [
    key,
    value,
  ]),
);

/** Vercel's system variable on its builds: the project's production domain. */
const PRODUCTION_HOST = 'VERCEL_PROJECT_PRODUCTION_URL';

/**
 * Social preview tags with absolute URLs, which link previews need. The domain is known
 * only on a Vercel build; elsewhere the tags are left out.
 */
function socialImage(mode: string): Plugin {
  const host = loadEnv(mode, '.', PRODUCTION_HOST)[PRODUCTION_HOST];
  const tags = (origin: string): HtmlTagDescriptor[] =>
    Object.entries({
      'og:url': `${origin}/`,
      'og:image': `${origin}/og-image.jpg`,
    }).map(([property, content]) => ({
      tag: 'meta',
      attrs: { property, content },
      injectTo: 'head',
    }));
  return {
    name: 'social-image',
    transformIndexHtml: () => (host === undefined || host === '' ? [] : tags(`https://${host}`)),
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [socialImage(mode)],
  server: {
    port: 5173,
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
    headers: SITE_HEADERS,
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
}));
