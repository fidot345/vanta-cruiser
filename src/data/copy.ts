/**
 * The author's details, in one place: the hero byline, the final screen and the page title
 * read them from here. The Upwork link stays a placeholder until the launch.
 */
export const AUTHOR = {
  nickname: 'DevByMaxon',
  upworkUrl: '{{UPWORK_URL}}',
} as const;

/** The still frame of the bike in the notices (public/og-image.jpg). */
const STILL_FRAME_ALT =
  'Vanta Cruiser, a black custom cruiser with copper accents, in a dark studio';

/** All interface text. Site copy is English only (AGENTS.md rule 5). */
export const COPY = {
  siteTitle: 'Vanta Cruiser',
  /** The browser tab: the site and its author (index.html, checked by site.test.ts). */
  pageTitle: `Vanta Cruiser — ${AUTHOR.nickname}`,
  loader: {
    label: 'Ignition',
    progressLabel: 'Loading the scene',
  },
  /** Hero text after the drive-in. */
  hero: {
    /** Set one word per line. */
    title: 'Vanta Cruiser',
    byline: AUTHOR.nickname,
    hint: 'Scroll to disassemble',
  },
  /** Parts list on the right during the scroll scene; the layer names head its callouts. */
  parts: {
    label: 'Parts of the bike',
    heading: 'Disassembly',
  },
  layers: {
    wheels: 'Wheels',
    tankSeat: 'Tank & seat',
    handlebarsHeadlight: 'Handlebars & headlight',
    exhaust: 'Exhaust',
    forkBrakes: 'Fork & brakes',
    chassis: 'Chassis',
    engine: 'Engine',
  },
  /** Under the exploded view, while the mouse can turn it. */
  exploded: {
    hint: 'Drag to orbit',
  },
  /** Final screen after the reassembly: the call to action and the contacts. */
  final: {
    title: "Let's build something",
    byline: AUTHOR.nickname,
    contactsLabel: 'Contacts',
    upwork: {
      label: 'Hire me on Upwork',
      href: AUTHOR.upworkUrl,
    },
  },
  /** Phones and touch-only screens: the bike as a still frame, the scene stays unloaded. */
  gate: {
    title: 'Vanta Cruiser',
    text: 'This experience is built for desktop. Please open it on a laptop or PC.',
    image: { alt: STILL_FRAME_ALT },
  },
  /** A desktop window below the breakpoint: the scene starts once it is made wider. */
  narrowWindow: {
    title: 'Vanta Cruiser',
    text: 'Make the window wider.',
    image: { alt: STILL_FRAME_ALT },
  },
  webglUnavailable: {
    title: 'Vanta Cruiser',
    text: 'WebGL is unavailable in this browser. Please enable hardware acceleration or try another browser.',
  },
  /** In place of the loader when the scene fails to load or to start. */
  loadError: {
    title: 'Vanta Cruiser',
    text: 'The scene could not be loaded. Please reload the page or try another browser.',
  },
} as const;
