import indexHtml from '../../index.html?raw';
import { describe, expect, it } from 'vitest';
import { buildScrollPlan, orbitOfView } from '../animation/timeline.ts';
import { OBJECT_IDS } from '../bike/object-ids.ts';
import { DEVICE_CONFIG } from '../config/device.ts';
import { DISASSEMBLY_CONFIG } from '../config/disassembly.ts';
import { POSTFX_CONFIG } from '../config/postfx.ts';
import { AUTHOR, COPY } from '../data/copy.ts';
import { OBJECT_SPECS } from '../data/specs.ts';
import {
  escapeHtml,
  noscriptHtml,
  PAGE_TEXT_MARKER,
  sceneSummaryHtml,
  socialTags,
  SUMMARY_ORDER,
  writePageText,
} from './page-text.ts';

const count = (text: string, part: string): number => text.split(part).length - 1;

describe('page text written into index.html', () => {
  it('escapes text for elements and attributes', () => {
    expect(escapeHtml(`Let's <b> & "c"`)).toBe('Let&#39;s &lt;b&gt; &amp; &quot;c&quot;');
  });

  it('lists every part once, in the order of the parts list of the scroll scene', () => {
    expect([...SUMMARY_ORDER].sort()).toEqual([...OBJECT_IDS].sort());
    for (const plan of [DISASSEMBLY_CONFIG.full, DISASSEMBLY_CONFIG.reduced]) {
      const timeline = buildScrollPlan({
        plan,
        hero: orbitOfView(DISASSEMBLY_CONFIG.heroView),
        restFocus: POSTFX_CONFIG.dof,
        overview: DISASSEMBLY_CONFIG.reducedOverview,
      });
      expect(timeline.steps.map((step) => step.id)).toEqual(SUMMARY_ORDER);
    }
  });

  it('puts the scene in words: every part with its facts, then the contacts', () => {
    const summary = sceneSummaryHtml();
    expect(summary).toMatch(/^<section class="visually-hidden" aria-labelledby="summary-title">/);
    expect(summary).toContain(`<h2 id="summary-title">${COPY.summary.title}</h2>`);
    expect(summary).toContain(escapeHtml(COPY.summary.text));
    const items = [...summary.matchAll(/<li>([^<]*)<\/li>/g)].map((match) => match[1]);
    expect(items).toEqual(
      SUMMARY_ORDER.map((id) =>
        escapeHtml(`${OBJECT_SPECS[id].title}: ${OBJECT_SPECS[id].facts.join('; ')}.`),
      ),
    );
    expect(summary).toContain(`<p>${AUTHOR.nickname}</p>`);
    const link = /<a ([^>]*)>([^<]*)<\/a>/.exec(summary);
    expect(link?.[2]).toBe(COPY.final.upwork.label);
    expect(link?.[1]).toContain(`href="${escapeHtml(AUTHOR.upworkUrl)}"`);
    expect(link?.[1]).toContain('rel="noopener noreferrer"');
    expect(link?.[1]).toContain('tabindex="-1"');
    expect(summary.indexOf(COPY.summary.contactsTitle)).toBeGreaterThan(summary.indexOf('</ol>'));
  });

  it('shows a notice with the still frame without JavaScript', () => {
    const notice = noscriptHtml();
    expect(notice).toMatch(/^<noscript><section class="gate">.*<\/section><\/noscript>$/);
    const { src, width, height } = DEVICE_CONFIG.stillFrame;
    expect(notice).toContain(
      `<img class="gate__frame" src="${src}" alt="${escapeHtml(COPY.noscript.image.alt)}" ` +
        `width="${String(width)}" height="${String(height)}" />`,
    );
    expect(notice).toContain(`<h1 class="gate__title">${COPY.noscript.title}</h1>`);
    expect(notice).toContain(`<p class="gate__text">${escapeHtml(COPY.noscript.text)}</p>`);
  });

  it('goes into <main> after the scene and the interface', () => {
    expect(count(indexHtml, PAGE_TEXT_MARKER)).toBe(1);
    const page = writePageText(indexHtml);
    expect(page).not.toContain(PAGE_TEXT_MARKER);
    const main = /<main\b[^>]*>([\s\S]*)<\/main>/.exec(page)?.[1] ?? '';
    expect(main).toMatch(
      /^\s*<div id="stage"><\/div>\s*<div id="ui"><\/div>\s*<section class="visually-hidden"/,
    );
    expect(main).toContain(sceneSummaryHtml() + noscriptHtml());
    expect(() => writePageText('<main></main>')).toThrow(PAGE_TEXT_MARKER);
  });

  it('gives link previews the address, the canonical address and the described still frame', () => {
    const origin = 'https://vanta.example';
    const tags = socialTags(origin);
    const meta = (key: string, name: string): string | undefined =>
      tags.find((each) => each.tag === 'meta' && each.attrs[key] === name)?.attrs.content;
    expect(tags.find((each) => each.tag === 'link')?.attrs).toEqual({
      rel: 'canonical',
      href: `${origin}/`,
    });
    expect(meta('property', 'og:url')).toBe(`${origin}/`);
    expect(meta('property', 'og:image')).toBe(`${origin}${DEVICE_CONFIG.stillFrame.src}`);
    expect(meta('property', 'og:image:width')).toBe(String(DEVICE_CONFIG.stillFrame.width));
    expect(meta('property', 'og:image:height')).toBe(String(DEVICE_CONFIG.stillFrame.height));
    expect(meta('property', 'og:image:alt')).toBe(COPY.socialImage.alt);
    expect(meta('name', 'twitter:image:alt')).toBe(COPY.socialImage.alt);
  });
});
