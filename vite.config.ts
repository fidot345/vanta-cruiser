import { loadEnv, type HtmlTagDescriptor, type Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import vercel from './vercel.json' with { type: 'json' };
import { unfilledAuthorFields } from './src/data/author-check.ts';
import { AUTHOR } from './src/data/copy.ts';
import { socialTags, writePageText } from './src/ui/page-text.ts';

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
 * Tags with absolute URLs, which link previews need: the page's address, also its canonical
 * one, and its still frame with the frame's size and description (src/ui/page-text.ts). The
 * domain is known only on a Vercel build; elsewhere the tags are left out.
 */
function socialImage(mode: string): Plugin {
  const host = loadEnv(mode, '.', PRODUCTION_HOST)[PRODUCTION_HOST];
  return {
    name: 'social-image',
    transformIndexHtml: (): HtmlTagDescriptor[] =>
      host === undefined || host === ''
        ? []
        : socialTags(`https://${host}`).map(({ tag, attrs }) => ({
            tag,
            attrs,
            injectTo: 'head',
          })),
  };
}

/**
 * The scene in words and the notice without JavaScript, written into index.html from the
 * copy (src/ui/page-text.ts): in the markup itself, before any script runs.
 */
function pageText(): Plugin {
  return {
    name: 'page-text',
    transformIndexHtml: (html) => writePageText(html),
  };
}

/** Vercel's system variable, "1" on its builds. */
const ON_VERCEL = 'VERCEL';

/**
 * A build on Vercel stops while the author's details (AUTHOR in src/data/copy.ts) still hold
 * placeholders, now only the Upwork link: its button would lead to a 404. Local builds, the
 * dev server and the tests keep working with the placeholder.
 */
function authorDetails(mode: string): Plugin {
  const onVercel = loadEnv(mode, '.', ON_VERCEL)[ON_VERCEL] === '1';
  return {
    name: 'author-details',
    apply: 'build',
    buildStart() {
      const unfilled = unfilledAuthorFields(AUTHOR);
      if (onVercel && unfilled.length > 0) {
        this.error(
          `Placeholders are left in AUTHOR, src/data/copy.ts: ${unfilled.join(', ')}. ` +
            'Fill them in before deploying (README.md, "Before launch").',
        );
      }
    },
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [authorDetails(mode), socialImage(mode), pageText()],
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
