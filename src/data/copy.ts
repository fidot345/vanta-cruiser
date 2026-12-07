/**
 * The author's details, the one place to fill them in before the launch: the hero byline
 * and the final screen read them from here. Until then they stay placeholders.
 */
export const AUTHOR = {
  nickname: '{{NICKNAME}}',
  email: '{{EMAIL}}',
  upworkUrl: '{{UPWORK_URL}}',
} as const;

/** All interface text. Site copy is English only (AGENTS.md rule 5). */
export const COPY = {
  siteTitle: 'Vanta Cruiser',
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
    email: AUTHOR.email,
    upwork: {
      label: 'Hire me on Upwork',
      href: AUTHOR.upworkUrl,
    },
  },
  gate: {
    title: 'Vanta Cruiser',
    text: 'This experience is built for desktop. Please open it on a laptop or PC.',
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
