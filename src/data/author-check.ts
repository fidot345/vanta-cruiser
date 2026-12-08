/** A placeholder left for the author's details, such as `{{UPWORK_URL}}`. */
const PLACEHOLDER = /\{\{[^}]*\}\}/;

/**
 * Names of the author's details (AUTHOR in copy.ts) that still hold a placeholder. A build
 * on Vercel stops while any is left (vite.config.ts).
 */
export function unfilledAuthorFields(author: Readonly<Record<string, string>>): string[] {
  return Object.entries(author)
    .filter(([, value]) => PLACEHOLDER.test(value))
    .map(([field]) => field);
}
