import type { ObjectId } from '../bike/object-ids.ts';

/**
 * Spec labels for the disassembled objects (BRIEF section 7, AGENTS.md rules 5 and 6):
 * a title and 2–3 facts each, in the format of BRIEF section 3. Values are real figures
 * for the big-twin cruiser class (45° V-twin, 1,868 cc), no brand names; sizes that
 * describe this custom build (bar, mirrors, nacelle, fairing) are taken from the model
 * itself. Shown as callouts during the disassembly (src/ui/labels.ts).
 */
export interface ObjectSpec {
  title: string;
  facts: readonly string[];
}

export const OBJECT_SPECS: Readonly<Record<ObjectId, ObjectSpec>> = {
  'wheel-front': {
    title: 'Front wheel',
    facts: ['18 × 8 in cast aluminium', '240/40 R18 79V tyre', 'Copper-lined slotted rim band'],
  },
  'wheel-rear': {
    title: 'Rear wheel',
    facts: ['18 × 8 in cast aluminium', '240/40 R18 79V tyre', 'Copper-lined slotted rim band'],
  },
  'axles-hubs': {
    title: 'Axles & hubs',
    facts: ['25 mm steel axles', 'Sealed ball-bearing hubs', 'Snail-cam rear axle adjusters'],
  },
  tank: {
    title: 'Fuel tank',
    facts: [
      '18.9 L (5 gal) steel tank',
      'Low-fuel light at about 3.8 L',
      'Inlaid copper edge and pinstripe',
    ],
  },
  'tank-gauge': {
    title: 'Tank gauge',
    facts: [
      'Analogue speedometer',
      'Digital gear, odometer, trip and range',
      'Low-fuel and diagnostics indicators',
    ],
  },
  'tank-cap': {
    title: 'Filler cap',
    facts: ['Flush screw-in cap', '82 mm diameter', 'Vented, with a sealing gasket'],
  },
  seat: {
    title: 'Seat',
    facts: [
      'Solo seat, pan moulded to the fender',
      '660 mm seat height',
      'Leather with stitched centre panel',
    ],
  },
  handlebar: {
    title: 'Handlebar',
    facts: [
      '2 in (51 mm) steel ape-hanger',
      'Tapers to 1 in at the grips',
      '300 mm rise, 1,200 mm wide',
    ],
  },
  controls: {
    title: 'Levers & grips',
    facts: [
      'Front brake master cylinder with reservoir',
      'Cable clutch lever with assist',
      'Ribbed rubber grips',
    ],
  },
  mirrors: {
    title: 'Mirrors',
    facts: ['150 × 75 mm oval heads', 'Convex glass', 'Under-mounted on the lever perches'],
  },
  cables: {
    title: 'Cables & brake lines',
    facts: ['Cable-operated clutch', 'Braided brake hoses, DOT 4 fluid', 'Ride-by-wire throttle'],
  },
  headlight: {
    title: 'Headlight',
    facts: ['7 in (178 mm) round LED', 'Low and high beam projectors', 'Domed cover glass'],
  },
  'headlight-nacelle': {
    title: 'Headlight nacelle',
    facts: ['Shield-shaped visor', '410 mm wide', 'Gloss black, clear coat'],
  },
  'exhaust-headers': {
    title: 'Exhaust headers',
    facts: ['2-into-2 staggered', '45 mm header pipes', 'Clamped heat shields'],
  },
  mufflers: {
    title: 'Mufflers',
    facts: ['Twin stacked shotgun mufflers', 'Catalyst in each muffler', 'Gloss black finish'],
  },
  fork: {
    title: 'Fork',
    facts: ['49 mm telescopic', '130 mm travel', 'Dual-rate springs'],
  },
  'triple-clamps': {
    title: 'Triple clamps',
    facts: ['Aluminium upper and lower clamps', '30° rake', '32° fork angle'],
  },
  'fender-front': {
    title: 'Front fender',
    facts: ['Steel, gloss black', 'Hugs the 240 mm tyre', 'Bolted to the fork sliders'],
  },
  'brake-front': {
    title: 'Front brake',
    facts: ['300 mm floating disc', '4-piston fixed caliper', 'ABS'],
  },
  'brake-rear': {
    title: 'Rear brake',
    facts: ['292 mm floating disc', '2-piston floating caliper', 'ABS'],
  },
  'engine-block': {
    title: 'Engine block',
    facts: ['1,868 cc 45° V-twin', '102 × 114 mm bore × stroke', '161 Nm at 3,000 rpm'],
  },
  'cylinder-heads': {
    title: 'Cylinder heads',
    facts: ['Four valves per cylinder', '10.5:1 compression', 'Air/oil cooled'],
  },
  'pushrod-covers': {
    title: 'Pushrod covers',
    facts: [
      'Pushrod-operated overhead valves',
      'Hydraulic self-adjusting lifters',
      'Single camshaft',
    ],
  },
  'air-cleaner': {
    title: 'Air cleaner',
    facts: ['Oval high-flow cover', 'Washable exposed pleated element', 'Fibreglass filter media'],
  },
  'primary-drive': {
    title: 'Primary drive',
    facts: ['Chain primary, 34/46 ratio', '10-plate wet assist clutch', '1.35 L chaincase oil'],
  },
  'belt-drive': {
    title: 'Belt drive',
    facts: ['Carbon-fibre belt final drive', '32/66 ratio', '6-speed gearbox'],
  },
  starter: {
    title: 'Starter',
    facts: ['1.6 kW electric starter', 'Solenoid-shift engagement', '12 V, 17.5 Ah AGM battery'],
  },
  'oil-tank': {
    title: 'Oil tank',
    facts: ['Dry-sump lubrication', '4.7 L oil with filter', 'Oil cooler'],
  },
  frame: {
    title: 'Frame',
    facts: ['Mild steel tubular frame', 'Rectangular-section backbone', '1,665 mm wheelbase'],
  },
  swingarm: {
    title: 'Swingarm',
    facts: ['Mild steel tubular sections', 'Stamped cross-member', 'Forged axle junctions'],
  },
  'rear-shock': {
    title: 'Rear shock',
    facts: ['Hidden coil-over monoshock', '43 mm stroke, 86 mm wheel travel', 'Hydraulic preload'],
  },
  'fender-rear': {
    title: 'Rear fender',
    facts: [
      'Steel, bobbed tail, rolled edges',
      '274 mm wide, 12 mm over the tyre',
      'Forged aluminium fender supports',
    ],
  },
  'lower-fairing': {
    title: 'Lower fairing',
    facts: [
      'Frame-mounted chin fairing',
      'Four openings around a central keel',
      '540 mm tall, 260 mm wide',
    ],
  },
  'tail-light': {
    title: 'Tail light',
    facts: ['LED stop and tail lamp', 'Red lens', 'Fender-mounted bracket'],
  },
  footpegs: {
    title: 'Footpegs & pedals',
    facts: [
      'Forward foot controls',
      '6-speed foot shifter',
      'Rear brake pedal and master cylinder',
    ],
  },
};
