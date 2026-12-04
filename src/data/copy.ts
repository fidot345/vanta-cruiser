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
  gate: {
    title: 'Vanta Cruiser',
    text: 'This experience is built for desktop. Please open it on a laptop or PC.',
  },
  webglUnavailable: {
    title: 'Vanta Cruiser',
    text: 'WebGL is unavailable in this browser. Please enable hardware acceleration or try another browser.',
  },
} as const;
