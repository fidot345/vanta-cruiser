import indexHtml from '../../index.html?raw';
import faviconSvg from '../../public/favicon.svg?raw';
import vercel from '../../vercel.json' with { type: 'json' };
import tokensCss from '../styles/tokens.css?raw';
import { describe, expect, it } from 'vitest';
import { AUTHOR, COPY } from '../data/copy.ts';

const token = (name: string): string =>
  new RegExp(`${name}:\\s*([^;]+);`).exec(tokensCss)?.[1]?.trim() ?? '';

/** Content of a meta tag in index.html; Prettier may put its attributes on lines of their own. */
const meta = (attribute: 'name' | 'property', key: string): string =>
  new RegExp(`<meta\\s+${attribute}="${key}"\\s+content="([^"]*)"`).exec(indexHtml)?.[1] ?? '';

const headersFor = (source: string): Record<string, string> =>
  Object.fromEntries(
    (vercel.headers.find((rule) => rule.source === source)?.headers ?? []).map(({ key, value }) => [
      key,
      value,
    ]),
  );

describe('site files for the deploy', () => {
  it('colour the favicon and the browser bar with the black and copper tokens', () => {
    const colours = new Set(faviconSvg.match(/#[0-9a-f]{3,8}\b/gi));
    expect(colours).toEqual(new Set([token('--color-black'), token('--color-copper')]));
    expect(meta('name', 'theme-color')).toBe(token('--color-black'));
  });

  it('name the page as the copy does and link only its own files', () => {
    const description = meta('name', 'description');
    expect(description.length).toBeGreaterThan(0);
    expect(/<title>([^<]*)<\/title>/.exec(indexHtml)?.[1]).toBe(COPY.pageTitle);
    expect(meta('name', 'author')).toBe(AUTHOR.nickname);
    expect(meta('property', 'og:title')).toBe(COPY.siteTitle);
    expect(meta('property', 'og:site_name')).toBe(COPY.siteTitle);
    expect(meta('property', 'og:description')).toBe(description);
    expect(indexHtml).toMatch(/<link\s+rel="icon"\s+href="\/favicon\.svg"/);
    /* iOS takes no SVG icon: a 180 × 180 PNG of the same (its size: e2e/deploy.spec.ts). */
    expect(indexHtml).toMatch(/<link\s+rel="apple-touch-icon"\s+href="\/apple-touch-icon\.png"/);
    expect(indexHtml).not.toMatch(/https?:\/\//);
  });

  it('let the browser load from the own domain only (AGENTS.md rule 8)', () => {
    const policy = headersFor('/(.*)')['Content-Security-Policy'] ?? '';
    const directives = policy.split(';').map((directive) => directive.trim().split(/\s+/));
    expect(directives).toContainEqual(['default-src', "'self'"]);
    for (const [, ...sources] of directives) {
      expect(sources.length).toBeGreaterThan(0);
      for (const source of sources) {
        expect(["'self'", "'none'"]).toContain(source);
      }
    }
  });

  it('keep the site out of frames on other pages', () => {
    const headers = headersFor('/(.*)');
    const directives = (headers['Content-Security-Policy'] ?? '')
      .split(';')
      .map((directive) => directive.trim().split(/\s+/));
    expect(directives).toContainEqual(['frame-ancestors', "'none'"]);
    expect(headers['X-Frame-Options']).toBe('DENY');
  });

  it('build into dist and keep the hashed assets cached for good', () => {
    expect(vercel.outputDirectory).toBe('dist');
    expect(vercel.buildCommand).toBe('npm run build');
    expect(headersFor('/assets/(.*)')['Cache-Control']).toContain('immutable');
    expect(headersFor('/fonts/(.*)')['Cache-Control']).not.toContain('immutable');
  });
});
