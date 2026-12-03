/** All interface text. Site copy is English only (AGENTS.md rule 5). */
export const COPY = {
  siteTitle: 'Vanta Cruiser',
  loader: {
    label: 'Ignition',
    progressLabel: 'Loading the scene',
  },
  /** Hero text after the drive-in; the author's name is filled in by the customer later. */
  hero: {
    /** Set one word per line. */
    title: 'Vanta Cruiser',
    byline: '{{NICKNAME}}',
    hint: 'Scroll to disassemble',
  },
  gate: {
    title: 'Vanta Cruiser',
    text: 'This experience is built for desktop. Please open it on a laptop or PC.',
  },
  webglUnavailable: {
    title: 'Vanta Cruiser',
    text: 'WebGL is unavailable in this browser. Please enable hardware acceleration or try another browser.',
  },
} as const;
