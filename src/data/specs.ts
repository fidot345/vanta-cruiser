/**
 * Spec labels for the nine labelled parts (AGENTS.md rule 6).
 * Facts are added in stage 5 and must be real, verified values for the big-twin cruiser class.
 */
export const LABELLED_PARTS = [
  'engine',
  'wheels',
  'fork',
  'tank',
  'exhaust',
  'handlebars',
  'headlight',
  'seat',
  'brakes',
] as const;

export type LabelledPartId = (typeof LABELLED_PARTS)[number];

export interface PartSpec {
  title: string;
  facts: readonly string[];
}

export const PART_SPECS: Readonly<Record<LabelledPartId, PartSpec>> = {
  engine: { title: 'Engine', facts: [] },
  wheels: { title: 'Wheels', facts: [] },
  fork: { title: 'Fork', facts: [] },
  tank: { title: 'Tank', facts: [] },
  exhaust: { title: 'Exhaust', facts: [] },
  handlebars: { title: 'Handlebars', facts: [] },
  headlight: { title: 'Headlight', facts: [] },
  seat: { title: 'Seat', facts: [] },
  brakes: { title: 'Brakes', facts: [] },
};
