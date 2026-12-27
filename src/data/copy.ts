/**
 * The author's details, in one place: the hero byline, the final screen and the page title
 * read them from here. For now the link is the author's GitHub profile; it goes back to the
 * Upwork profile, with its label, once that profile exists (docs/decisions.md, session 27).
 */
export const AUTHOR = {
  nickname: 'DevByMaxon',
  upworkUrl: 'https://github.com/fidot345',
} as const;

/** The still frame of the bike (public/og-image.jpg): the notices and the link previews. */
const STILL_FRAME_ALT =
  'Vanta Cruiser, a black custom cruiser with copper accents, in a light studio';

/** All interface text. Site copy is English only (AGENTS.md rule 5). */
export const COPY = {
  siteTitle: 'Vanta Cruiser',
  /** The browser tab: the site and its author (index.html, checked by site.test.ts). */
  pageTitle: `Vanta Cruiser — ${AUTHOR.nickname}`,
  /** The social preview image of a Vercel build: og:image:alt and twitter:image:alt. */
  socialImage: { alt: STILL_FRAME_ALT },
  /**
   * The scene in words, hidden from sight, for screen readers and search engines: what it
   * shows, every part with its facts in the order they come off, and the contacts. Written
   * into the page at build time (src/ui/page-text.ts).
   */
  summary: {
    title: 'About the scene',
    text: 'Vanta Cruiser is a custom cruiser modelled procedurally in WebGL. It drives into a dark studio; scrolling takes it apart, part by part, each with its specifications, and puts it back together.',
    partsTitle: 'Parts and specifications',
    contactsTitle: 'Contacts',
  },
  /** A browser without JavaScript: the notice with the still frame, in the page's markup. */
  noscript: {
    title: 'Vanta Cruiser',
    text: 'This page draws a 3D scene and needs JavaScript. Please turn it on or try another browser.',
    image: { alt: STILL_FRAME_ALT },
  },
  loader: {
    label: 'Ignition',
    /** Under the label: the browser keeps the compiled shaders, so later visits start sooner. */
    note: 'The first launch takes a little longer',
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
      label: 'See my work on GitHub',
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
  /** No WebGL 2, or one drawn without a graphics card. */
  webglUnavailable: {
    title: 'Vanta Cruiser',
    text: 'WebGL is unavailable in this browser. Please enable hardware acceleration or try another browser.',
  },
  /** In place of the loader when the scene fails to load or to start. */
  loadError: {
    title: 'Vanta Cruiser',
    text: 'The scene could not be loaded. Please reload the page or try another browser.',
  },
  /** Over the scene once a lost WebGL context has failed to come back. */
  sceneStopped: {
    title: 'Vanta Cruiser',
    text: 'The 3D scene has stopped. Please reload the page.',
  },
} as const;
