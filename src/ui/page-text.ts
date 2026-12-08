import { DEVICE_CONFIG } from '../config/device.ts';
import { DISASSEMBLY_LAYERS } from '../config/disassembly.ts';
import { COPY } from '../data/copy.ts';
import { OBJECT_SPECS } from '../data/specs.ts';

/**
 * Text written into index.html when it is built or served (vite.config.ts), not by the
 * scene's scripts: search engines, screen readers and a browser without JavaScript get it
 * without running the scene. Plain strings, no DOM: the Vite config runs this in Node.
 */

/** Where the page's text goes in index.html: inside <main>, after the interface. */
export const PAGE_TEXT_MARKER = '<!-- page-text -->';

const ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Text for the content of an element or a quoted attribute value. */
export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (character) => ENTITIES[character] ?? character);
}

const attributes = (attrs: Readonly<Record<string, string | number>>): string =>
  Object.entries(attrs)
    .map(([name, value]) => ` ${name}="${escapeHtml(String(value))}"`)
    .join('');

/** The parts in the order they come off, as the parts list of the scroll scene shows them. */
export const SUMMARY_ORDER = DISASSEMBLY_LAYERS.flatMap((layer) => layer.objects);

/**
 * The scene in words, hidden from sight (COPY.summary): a sentence about it, every part with
 * its facts, and the contacts. Its link is kept out of the Tab order, where it would be an
 * invisible stop for a sighted keyboard user; a screen reader still reads and follows it.
 */
export function sceneSummaryHtml(): string {
  const parts = SUMMARY_ORDER.map((id) => {
    const { title, facts } = OBJECT_SPECS[id];
    return `<li>${escapeHtml(`${title}: ${facts.join('; ')}.`)}</li>`;
  }).join('');
  const link = attributes({
    href: COPY.final.upwork.href,
    target: '_blank',
    rel: 'noopener noreferrer',
    tabindex: -1,
  });
  return [
    '<section class="visually-hidden" aria-labelledby="summary-title">',
    `<h2 id="summary-title">${escapeHtml(COPY.summary.title)}</h2>`,
    `<p>${escapeHtml(COPY.summary.text)}</p>`,
    `<h3>${escapeHtml(COPY.summary.partsTitle)}</h3>`,
    `<ol>${parts}</ol>`,
    `<h3>${escapeHtml(COPY.summary.contactsTitle)}</h3>`,
    `<p>${escapeHtml(COPY.final.byline)}</p>`,
    `<p><a${link}>${escapeHtml(COPY.final.upwork.label)}</a></p>`,
    '</section>',
  ].join('');
}

/**
 * The notice of a browser without JavaScript, in the look of the desktop-only notice
 * (src/ui/mobile-gate.ts) with the still frame of the bike. A browser that runs scripts
 * does not fetch what is inside <noscript>.
 */
export function noscriptHtml(): string {
  const { src, width, height } = DEVICE_CONFIG.stillFrame;
  const image = attributes({
    class: 'gate__frame',
    src,
    alt: COPY.noscript.image.alt,
    width,
    height,
  });
  return [
    '<noscript><section class="gate"><div class="gate__inner">',
    `<img${image} />`,
    `<h1 class="gate__title">${escapeHtml(COPY.noscript.title)}</h1>`,
    '<hr class="gate__rule" />',
    `<p class="gate__text">${escapeHtml(COPY.noscript.text)}</p>`,
    '</div></section></noscript>',
  ].join('');
}

/** index.html with the page's text in place of its marker. */
export function writePageText(html: string): string {
  if (!html.includes(PAGE_TEXT_MARKER)) {
    throw new Error(`index.html has no ${PAGE_TEXT_MARKER} marker for the page's text`);
  }
  /* A function, so a "$" in the text is not read as a replacement pattern. */
  return html.replace(PAGE_TEXT_MARKER, () => sceneSummaryHtml() + noscriptHtml());
}

export interface HeadTag {
  tag: 'meta' | 'link';
  attrs: Record<string, string>;
}

/**
 * Tags of a Vercel build, which knows the site's address: link previews need absolute URLs.
 * The address of the page (also its canonical address) and its still frame, with the frame's
 * size and description.
 */
export function socialTags(origin: string): HeadTag[] {
  const { src, width, height } = DEVICE_CONFIG.stillFrame;
  const meta = (key: 'property' | 'name', name: string, content: string | number): HeadTag => ({
    tag: 'meta',
    attrs: { [key]: name, content: String(content) },
  });
  return [
    { tag: 'link', attrs: { rel: 'canonical', href: `${origin}/` } },
    meta('property', 'og:url', `${origin}/`),
    meta('property', 'og:image', `${origin}${src}`),
    meta('property', 'og:image:width', width),
    meta('property', 'og:image:height', height),
    meta('property', 'og:image:alt', COPY.socialImage.alt),
    meta('name', 'twitter:image:alt', COPY.socialImage.alt),
  ];
}
