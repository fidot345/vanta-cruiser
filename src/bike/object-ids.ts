/**
 * Ids of the bike's part groups and disassembled objects (BRIEF section 7).
 *
 * The nine labelled groups of the original brief stay as the large nodes of the model;
 * `frame` is the tenth group of section 2 (chassis parts, unlabelled until section 7).
 * Every object belongs to exactly one group (src/bike/objects.ts).
 */
export const GROUP_IDS = [
  'engine',
  'wheels',
  'fork',
  'tank',
  'exhaust',
  'handlebars',
  'headlight',
  'seat',
  'brakes',
  'frame',
] as const;

export type GroupId = (typeof GROUP_IDS)[number];

/** Up to 35 disassembled objects, in the order of the brief's disassembly layers. */
export const OBJECT_IDS = [
  'wheel-front',
  'wheel-rear',
  'axles-hubs',
  'tank',
  'tank-gauge',
  'tank-cap',
  'seat',
  'handlebar',
  'controls',
  'mirrors',
  'cables',
  'headlight',
  'headlight-nacelle',
  'exhaust-headers',
  'mufflers',
  'fork',
  'triple-clamps',
  'fender-front',
  'brake-front',
  'brake-rear',
  'engine-block',
  'cylinder-heads',
  'pushrod-covers',
  'air-cleaner',
  'primary-drive',
  'belt-drive',
  'starter',
  'oil-tank',
  'frame',
  'swingarm',
  'rear-shock',
  'fender-rear',
  'lower-fairing',
  'tail-light',
  'footpegs',
] as const;

export type ObjectId = (typeof OBJECT_IDS)[number];

/** Upper bound agreed with the customer (BRIEF section 7). */
export const MAX_OBJECTS = 35;
