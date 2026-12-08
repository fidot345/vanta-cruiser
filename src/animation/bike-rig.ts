import { InstancedMesh, Matrix4, Quaternion, Vector3, type Object3D } from 'three';
import type { Bike } from '../bike/bike.ts';
import { LAYOUT } from '../bike/layout.ts';
import { OBJECT_IDS, type ObjectId } from '../bike/object-ids.ts';
import { beltTeeth } from '../bike/parts/belt-drive.ts';
import type { DriveGeometry, DrivePose } from './drive.ts';

/** The bike's side-plane geometry for the drive-in (src/bike/layout.ts). */
export const BIKE_DRIVE_GEOMETRY: DriveGeometry = {
  frontAxle: { x: LAYOUT.frontAxle.x, y: LAYOUT.frontAxle.y },
  rearAxle: { x: LAYOUT.rearAxle.x, y: LAYOUT.rearAxle.y },
  steeringUp: { x: LAYOUT.steeringUp.x, y: LAYOUT.steeringUp.y },
  frontRadius: LAYOUT.frontTyre.outerRadius,
  rearRadius: LAYOUT.rearTyre.outerRadius,
};

/** Objects carried by the front wheel: they follow its shift but do not pitch. */
const FRONT_UNSPRUNG: readonly ObjectId[] = ['wheel-front', 'brake-front', 'fender-front'];
/** Not pitched: the front unsprung parts, the rear wheel and both axles with their hubs. */
const UNSPRUNG: ReadonlySet<ObjectId> = new Set<ObjectId>([
  ...FRONT_UNSPRUNG,
  'wheel-rear',
  'axles-hubs',
]);

/** Named parts inside the object modules (src/bike/parts) that the drive-in moves. */
const PART_NAMES = {
  /** Fork lowers: slide up the stanchions with the front axle. */
  forkLowers: ['fork-slider', 'fork-seal', 'fork-lug', 'fork-bolts'],
  /** Front axle, its spacers and nut (the rear axle in the same module stays). */
  frontAxle: ['axle-front', 'axle-front-spacer', 'axle-front-nut'],
  /** Turn with the wheels: disc rotors, carriers and bobbins; the calipers stay. */
  frontDisc: ['brake-front-rotor', 'brake-front-carrier', 'brake-front-bobbins'],
  rearDisc: ['brake-rear-rotor', 'brake-rear-carrier', 'brake-rear-bobbins'],
  /** Rear belt pulley and its bolts, modelled in bike space round the rear axle. */
  rearPulley: ['wheel-rear-pulley', 'belt-pulley-bolts'],
  /** Hub seals of all four wheel faces, one instanced draw; the front pair shifts. */
  hubSeals: 'hub-seals',
  /** Teeth of the belt, one instanced draw: they run round the loop with the rear pulley. */
  beltTeeth: 'engine-belt-teeth',
} as const;

interface Base {
  object: Object3D;
  position: Vector3;
  quaternion: Quaternion;
}

export interface BikeRig {
  /** Moves the bike to a pose of the drive-in. */
  apply: (pose: DrivePose) => void;
  /** Puts every node the rig moves back to the transform it had when the rig was made. */
  rest: () => void;
}

const capture = (object: Object3D): Base => ({
  object,
  position: object.position.clone(),
  quaternion: object.quaternion.clone(),
});

const Z_AXIS = new Vector3(0, 0, 1);
const turn = new Quaternion();
const offset = new Vector3();

/** Turns a node about the z axis of its parent through `pivot` (parent space). */
function rotateAboutZ(base: Base, pivot: Vector3, angle: number): void {
  turn.setFromAxisAngle(Z_AXIS, angle);
  offset.copy(base.position).sub(pivot).applyQuaternion(turn);
  base.object.position.copy(pivot).add(offset);
  base.object.quaternion.copy(turn).multiply(base.quaternion);
}

function translate(base: Base, x: number, y: number): void {
  base.object.position.set(base.position.x + x, base.position.y + y, base.position.z);
}

function restore(base: Base): void {
  base.object.position.copy(base.position);
  base.object.quaternion.copy(base.quaternion);
}

function named(root: Object3D, names: readonly string[]): Base[] {
  const found = names.flatMap((name) => {
    const objects = root.getObjectsByProperty('name', name);
    if (objects.length === 0) {
      throw new Error(`Drive-in rig: part "${name}" is missing`);
    }
    return objects;
  });
  return found.map(capture);
}

const isInstanced = (object: Object3D | undefined): object is InstancedMesh =>
  object instanceof InstancedMesh;

/** The part module inside an object node (src/bike/assembly.ts placeObject). */
function moduleOf(node: Object3D): Object3D {
  const [module] = node.children;
  if (module === undefined) {
    throw new Error(`Drive-in rig: object "${node.name}" has no part module`);
  }
  return module;
}

/**
 * Binds drive-in poses to the bike's nodes: travel of the whole bike, pitch of the sprung
 * objects about the rear axle, fork lowers sliding on the stanchions, the front unsprung
 * parts following the front axle, the wheels, disc rotors and rear pulley turning with the
 * road, and the belt's teeth running round its loop with the pulley. It only sets
 * transforms; geometry, materials and the assembly points of src/bike/assembly.ts are
 * untouched, and `rest` restores the transforms exactly.
 */
export function createBikeRig(bike: Bike): BikeRig {
  const { objects } = bike;
  const travel = capture(bike.group);
  const rearAxle = LAYOUT.rearAxle.clone();
  const origin = new Vector3();

  const sprung = OBJECT_IDS.filter((id) => !UNSPRUNG.has(id)).map((id) => capture(objects[id]));
  const frontUnsprung = FRONT_UNSPRUNG.map((id) => capture(objects[id]));
  const forkLowers = named(objects.fork, PART_NAMES.forkLowers);
  const frontAxleParts = named(objects['axles-hubs'], PART_NAMES.frontAxle);
  const frontWheel = capture(moduleOf(objects['wheel-front']));
  const rearWheel = capture(moduleOf(objects['wheel-rear']));
  const frontDisc = named(objects['brake-front'], PART_NAMES.frontDisc);
  const rearDisc = named(objects['brake-rear'], PART_NAMES.rearDisc);
  const rearPulley = named(objects['belt-drive'], PART_NAMES.rearPulley);

  const [sealMesh] = objects['axles-hubs'].getObjectsByProperty('name', PART_NAMES.hubSeals);
  if (!(sealMesh instanceof InstancedMesh)) {
    throw new Error(`Drive-in rig: part "${PART_NAMES.hubSeals}" is missing`);
  }
  const frontSeals: { index: number; matrix: Matrix4 }[] = [];
  const sealPosition = new Vector3();
  for (let index = 0; index < sealMesh.count; index += 1) {
    const matrix = new Matrix4();
    sealMesh.getMatrixAt(index, matrix);
    sealPosition.setFromMatrixPosition(matrix);
    if (Math.abs(sealPosition.x - LAYOUT.frontAxle.x) < Math.abs(sealPosition.x - rearAxle.x)) {
      frontSeals.push({ index, matrix });
    }
  }
  const [teethMesh] = objects['belt-drive'].getObjectsByProperty('name', PART_NAMES.beltTeeth);
  if (!isInstanced(teethMesh)) {
    throw new Error(`Drive-in rig: part "${PART_NAMES.beltTeeth}" is missing`);
  }
  /* The same teeth as the belt mesh's: they are built once, from the config. */
  const teeth = beltTeeth();
  const shifted = new Matrix4();
  const shift = new Matrix4();
  /* Made once: the rig runs every frame of the drive-in and the ride-off. */
  const frontShifted = [...frontUnsprung, ...frontAxleParts];
  const all = [
    travel,
    ...sprung,
    ...frontShifted,
    ...forkLowers,
    frontWheel,
    rearWheel,
    ...frontDisc,
    ...rearDisc,
    ...rearPulley,
  ];
  /* At rest the stored matrices go back as they were, not multiplied by an identity. */
  const placeSeals = (dx: number | null): void => {
    for (const { index, matrix } of frontSeals) {
      if (dx === null) {
        sealMesh.setMatrixAt(index, matrix);
      } else {
        shift.makeTranslation(dx, 0, 0);
        sealMesh.setMatrixAt(index, shifted.multiplyMatrices(shift, matrix));
      }
    }
    sealMesh.instanceMatrix.needsUpdate = true;
  };

  return {
    apply: (pose) => {
      translate(travel, pose.x, 0);
      for (const base of sprung) {
        rotateAboutZ(base, rearAxle, pose.pitch);
      }
      for (const base of frontShifted) {
        translate(base, pose.frontShift, 0);
      }
      for (const base of forkLowers) {
        translate(base, 0, pose.forkCompression);
      }
      placeSeals(pose.frontShift);
      rotateAboutZ(frontWheel, frontWheel.position, pose.frontWheelAngle);
      rotateAboutZ(rearWheel, rearWheel.position, pose.rearWheelAngle);
      for (const base of frontDisc) {
        rotateAboutZ(base, origin, pose.frontWheelAngle);
      }
      for (const base of rearDisc) {
        rotateAboutZ(base, origin, pose.rearWheelAngle);
      }
      for (const base of rearPulley) {
        rotateAboutZ(base, rearAxle, pose.rearWheelAngle);
      }
      /* The wheel turns clockwise seen from the right as the bike rolls forward (angle < 0). */
      teeth.place(teethMesh, -pose.rearWheelAngle * teeth.pitchRadius);
    },
    rest: () => {
      for (const base of all) {
        restore(base);
      }
      placeSeals(null);
      teeth.place(teethMesh, 0);
    },
  };
}
