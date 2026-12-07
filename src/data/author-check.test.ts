import { describe, expect, it } from 'vitest';
import { unfilledAuthorFields } from './author-check.ts';
import { AUTHOR } from './copy.ts';

describe("the author's details", () => {
  it('name the fields that still hold a placeholder', () => {
    expect(
      unfilledAuthorFields({ nickname: '{{NICKNAME}}', email: 'a@b.co', upworkUrl: '{{URL}}' }),
    ).toEqual(['nickname', 'upworkUrl']);
    expect(unfilledAuthorFields({ nickname: 'Rider', email: 'rider@example.com' })).toEqual([]);
  });

  /* Checked as soon as a field is filled in; the placeholders themselves stop only a Vercel build. */
  it('are well formed once filled in', () => {
    const unfilled = new Set(unfilledAuthorFields(AUTHOR));
    if (!unfilled.has('nickname')) {
      expect(AUTHOR.nickname.trim()).not.toBe('');
    }
    if (!unfilled.has('email')) {
      expect(AUTHOR.email).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
    }
    if (!unfilled.has('upworkUrl')) {
      expect(AUTHOR.upworkUrl).toMatch(/^https:\/\/www\.upwork\.com\/\S+$/);
    }
  });
});
