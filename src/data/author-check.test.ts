import { describe, expect, it } from 'vitest';
import { unfilledAuthorFields } from './author-check.ts';
import { AUTHOR } from './copy.ts';

describe("the author's details", () => {
  it('name the fields that still hold a placeholder', () => {
    expect(unfilledAuthorFields({ nickname: 'Rider', upworkUrl: '{{UPWORK_URL}}' })).toEqual([
      'upworkUrl',
    ]);
    expect(
      unfilledAuthorFields({
        nickname: 'Rider',
        upworkUrl: 'https://www.upwork.com/freelancers/x',
      }),
    ).toEqual([]);
  });

  it('hold the nickname, and only the Upwork link is left to fill in', () => {
    expect(AUTHOR.nickname).toBe('DevByMaxon');
    expect(Object.keys(AUTHOR).sort()).toEqual(['nickname', 'upworkUrl']);
    expect(unfilledAuthorFields(AUTHOR).filter((field) => field !== 'upworkUrl')).toEqual([]);
  });

  /*
   * Checked as soon as it is filled in; the placeholder itself stops only a Vercel build.
   * Until the Upwork profile exists the link is, for now, the author's GitHub profile.
   */
  it('link the Upwork profile, or for now the GitHub profile, over https once filled in', () => {
    if (!unfilledAuthorFields(AUTHOR).includes('upworkUrl')) {
      expect(AUTHOR.upworkUrl).toMatch(/^https:\/\/(www\.upwork\.com|github\.com)\/\S+$/);
    }
  });
});
