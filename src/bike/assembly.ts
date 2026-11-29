import { Euler, Vector3, type Object3D } from 'three';
import { EXPLODE_CONFIG } from '../config/explode.ts';
import { LAYOUT } from './layout.ts';
import { OBJECT_IDS, type ObjectId } from './object-ids.ts';

export type Vec3 = readonly [x: number, y: number, z: number];

export interface ObjectPlacement {
  /**
   * Assembly point: the object's own reference point in bike space, metres. The object
   * node sits here when assembled and moves from here along its explode vector.
   */
  point: Vec3;
  /** Origin of the part module's local frame in bike space when assembled. */
  origin: Vec3;
  /** Rotation of the module frame (Euler XYZ), radians. */
  rotation: Vec3;
  /** Offset at explode = 1: unit direction × distance, metres. */
  explode: Vec3;
}

const at = (point: Vector3): Vec3 => [point.x, point.y, point.z];
const ORIGIN: Vec3 = [0, 0, 0];

/**
 * Module frames: where each part module's local origin sits in bike space. Modules that
 * span the bike are modelled directly in bike space; the rest around their own anchor.
 */
const FRAMES = {
  bike: { origin: ORIGIN, rotation: ORIGIN },
  engine: { origin: at(LAYOUT.crank), rotation: ORIGIN },
  /** Fork frame: upper clamp on the steering axis, raked. */
  fork: { origin: at(LAYOUT.upperClamp), rotation: [0, 0, LAYOUT.rake] as Vec3 },
  handlebar: { origin: at(LAYOUT.upperClamp), rotation: ORIGIN },
  headlight: { origin: at(LAYOUT.headlight), rotation: ORIGIN },
  tank: { origin: at(LAYOUT.tankNose), rotation: [0, 0, LAYOUT.tankPitch] as Vec3 },
  seat: { origin: at(LAYOUT.seatLow), rotation: ORIGIN },
  frontAxle: { origin: at(LAYOUT.frontAxle), rotation: ORIGIN },
  rearAxle: { origin: at(LAYOUT.rearAxle), rotation: ORIGIN },
} satisfies Record<string, { origin: Vec3; rotation: Vec3 }>;

type FrameId = keyof typeof FRAMES;

/** The frame each part module is modelled in. */
const OBJECT_FRAMES: Readonly<Record<ObjectId, FrameId>> = {
  'wheel-front': 'frontAxle',
  'wheel-rear': 'rearAxle',
  'axles-hubs': 'bike',
  tank: 'tank',
  'tank-gauge': 'tank',
  'tank-cap': 'tank',
  seat: 'seat',
  handlebar: 'handlebar',
  controls: 'handlebar',
  mirrors: 'handlebar',
  cables: 'bike',
  headlight: 'headlight',
  'headlight-nacelle': 'headlight',
  'exhaust-headers': 'bike',
  mufflers: 'bike',
  fork: 'fork',
  'triple-clamps': 'fork',
  'fender-front': 'frontAxle',
  'brake-front': 'frontAxle',
  'brake-rear': 'rearAxle',
  'engine-block': 'engine',
  'cylinder-heads': 'engine',
  'pushrod-covers': 'engine',
  'air-cleaner': 'engine',
  'primary-drive': 'engine',
  'belt-drive': 'bike',
  starter: 'engine',
  'oil-tank': 'bike',
  frame: 'bike',
  swingarm: 'bike',
  'rear-shock': 'bike',
  'fender-rear': 'bike',
  'lower-fairing': 'bike',
  'tail-light': 'bike',
  footpegs: 'bike',
};

function placement(id: ObjectId): ObjectPlacement {
  const { origin, rotation } = FRAMES[OBJECT_FRAMES[id]];
  const point = new Vector3(...EXPLODE_CONFIG.points[id])
    .applyEuler(new Euler(...rotation))
    .add(new Vector3(...origin));
  const { direction, distance } = EXPLODE_CONFIG.vectors[id];
  const offset = new Vector3(...direction);
  if (offset.lengthSq() > 0) {
    offset.normalize();
  }
  return { point: at(point), origin, rotation, explode: at(offset.multiplyScalar(distance)) };
}

/**
 * Single source of assembly points and explode vectors (AGENTS.md rule 3); the numbers
 * live in src/config/explode.ts. Explode vectors are a first draft, tuned in stage 5.
 */
export const ASSEMBLY: Readonly<Record<ObjectId, ObjectPlacement>> = Object.fromEntries(
  OBJECT_IDS.map((id) => [id, placement(id)]),
) as Record<ObjectId, ObjectPlacement>;

/**
 * Puts an object at its assembled pose: the object node at its assembly point and the
 * part module inside it, so that the module frame lands on its origin.
 */
export function placeObject(node: Object3D, model: Object3D, id: ObjectId): void {
  const { point, origin, rotation } = ASSEMBLY[id];
  node.position.set(...point);
  model.position.set(origin[0] - point[0], origin[1] - point[1], origin[2] - point[2]);
  model.rotation.set(...rotation);
}

/** Moves an object node along its explode vector: 0 assembled, 1 fully exploded. */
export function explodeObject(node: Object3D, id: ObjectId, amount: number): void {
  const { point, explode } = ASSEMBLY[id];
  node.position.set(
    point[0] + explode[0] * amount,
    point[1] + explode[1] * amount,
    point[2] + explode[2] * amount,
  );
}
