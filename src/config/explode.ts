import type { ObjectId } from '../bike/object-ids.ts';

/** [x, y, z] in metres. */
type Triple = readonly [number, number, number];

export interface ExplodeVector {
  /** Direction in bike space (+x forward, +y up, +z right); normalised by the assembly. */
  direction: Triple;
  /** Travel at explode = 1, metres. */
  distance: number;
}

/**
 * Exploded view, first draft for stage 5 (BRIEF section 7). `points` is each object's
 * assembly point in the frame of its part module (src/bike/assembly.ts says which frame);
 * The callouts of the parts in `dotOnPoint` (src/config/disassembly.ts) have their dots there,
 * so those points lie on the part's surface, where the camera of its step sees it.
 * `vectors` moves the object from there at explode = 1. The frame stays put; the rest fan
 * out around it along the way they come off the bike, without crossing their neighbours.
 */
export const EXPLODE_CONFIG = {
  /** Explode amount of the static ?view=exploded preview. */
  previewAmount: 1,
  points: {
    'wheel-front': [0, 0, 0],
    'wheel-rear': [0, 0, 0],
    'axles-hubs': [-0.819, 0.323, 0.111],
    tank: [-0.3, 0.09, 0],
    'tank-gauge': [-0.21, 0.235, 0],
    'tank-cap': [-0.125, 0.23, 0],
    seat: [-0.04, 0.006, -0.038],
    /* Half-way up the right upright; on the right switch housing. */
    handlebar: [-0.047, 0.222, 0.211],
    controls: [-0.118, 0.312, 0.439],
    mirrors: [-0.121, 0.203, 0.481],
    cables: [0.296, 0.769, 0.04],
    headlight: [0, 0, 0],
    'headlight-nacelle': [-0.06, 0, 0],
    'exhaust-headers': [0.222, 0.377, 0.23],
    mufflers: [-0.664, 0.303, 0.183],
    fork: [0.078, -0.329, 0.208],
    'triple-clamps': [0.112, -0.238, 0.162],
    'fender-front': [-0.08, 0.33, 0],
    'brake-front': [0.038, 0.006, -0.122],
    'brake-rear': [-0.035, -0.009, 0.116],
    'engine-block': [-0.08, 0.05, 0],
    'cylinder-heads': [0, 0.37, 0],
    'pushrod-covers': [0.07, 0.15, 0.1],
    'air-cleaner': [0, 0.29, 0.17],
    'primary-drive': [-0.142, 0.022, -0.189],
    'belt-drive': [-0.683, 0.319, -0.124],
    starter: [-0.2, 0.115, 0.12],
    'oil-tank': [-0.34, 0.54, 0],
    frame: [-0.263, 0.631, 0.104],
    swingarm: [-0.544, 0.348, 0.171],
    'rear-shock': [-0.3, 0.49, 0],
    'fender-rear': [-0.941, 0.617, 0.121],
    'lower-fairing': [0.36, 0.36, 0],
    'tail-light': [-1.07, 0.565, 0],
    footpegs: [0.273, 0.231, 0.084],
  } satisfies Readonly<Record<ObjectId, Triple>>,
  vectors: {
    'wheel-front': { direction: [1, 0, 0], distance: 0.95 },
    'wheel-rear': { direction: [-1, 0, 0], distance: 0.85 },
    'axles-hubs': { direction: [0, 0, 1], distance: 0.55 },
    tank: { direction: [0, 1, 0], distance: 0.55 },
    'tank-gauge': { direction: [0, 1, 0], distance: 0.85 },
    'tank-cap': { direction: [-0.4, 1, 0], distance: 1.05 },
    /* Back as well as up: its painted bridge must clear the tail of the lifted tank. */
    seat: { direction: [-0.5, 1, 0], distance: 0.82 },
    /* A little forward: the base of the 2 in bar must clear the nose of the lifted tank. */
    handlebar: { direction: [0.13, 1, 0], distance: 0.8 },
    controls: { direction: [-0.35, 0.94, 0], distance: 0.95 },
    mirrors: { direction: [0.5, 0.86, 0], distance: 0.95 },
    cables: { direction: [-0.1, 0.3, -1], distance: 1 },
    headlight: { direction: [1, 0.45, 0], distance: 1.15 },
    'headlight-nacelle': { direction: [1, 0.5, 0], distance: 0.75 },
    'exhaust-headers': { direction: [0.15, -0.25, 1], distance: 0.48 },
    mufflers: { direction: [-0.25, -0.1, 1], distance: 0.65 },
    fork: { direction: [1, -0.05, 0], distance: 0.42 },
    'triple-clamps': { direction: [0.3, 1, 0], distance: 0.3 },
    'fender-front': { direction: [0.915, 0.404, 0], distance: 1.04 },
    /*
     * Out to the left, steeply enough to clear the left fork leg's slider and lug (the disc
     * sits 5 cm inboard of it), and far enough that the close-up of step 19 sees it beside
     * the turned front wheel rather than behind it (session 30).
     */
    'brake-front': { direction: [0.9, 0, -0.55], distance: 1.06 },
    'brake-rear': { direction: [-0.92, 0, 0.39], distance: 0.92 },
    'engine-block': { direction: [0, 0, 1], distance: 0.12 },
    'cylinder-heads': { direction: [0, 1, 0.2], distance: 0.42 },
    'pushrod-covers': { direction: [0, 0.25, 1], distance: 0.3 },
    'air-cleaner': { direction: [0, 0.15, 1], distance: 0.8 },
    'primary-drive': { direction: [0, 0, -1], distance: 0.42 },
    'belt-drive': { direction: [-0.2, -0.1, -1], distance: 0.62 },
    starter: { direction: [-0.35, 0, 1], distance: 0.5 },
    'oil-tank': { direction: [0, 1, 0], distance: 0.45 },
    frame: { direction: [0, 0, 0], distance: 0 },
    swingarm: { direction: [-1, -0.15, 0], distance: 0.33 },
    'rear-shock': { direction: [-0.1, 0.2, -1], distance: 0.45 },
    'fender-rear': { direction: [-0.6, 1, 0], distance: 0.6 },
    /* Straight ahead: its cut-outs slide off the footpeg arms, which are still on the frame. */
    'lower-fairing': { direction: [1, 0, 0], distance: 0.34 },
    'tail-light': { direction: [-1, 0.35, 0], distance: 0.95 },
    /*
     * Short of the lower fairing, which hangs ahead of them, and level with it: on the way home
     * both glide together, the arms inside its cut-outs.
     */
    footpegs: { direction: [1, 0, 0], distance: 0.16 },
  } satisfies Readonly<Record<ObjectId, ExplodeVector>>,
} as const;
