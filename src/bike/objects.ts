import type { Group } from 'three';
import { OBJECT_SPECS } from '../data/specs.ts';
import type { BikeMaterials } from './materials.ts';
import { OBJECT_IDS, type GroupId, type ObjectId } from './object-ids.ts';
import { createAirCleaner } from './parts/air-cleaner.ts';
import { createAxlesHubs } from './parts/axles-hubs.ts';
import { createBeltDrive } from './parts/belt-drive.ts';
import { createBrakeFront } from './parts/brake-front.ts';
import { createBrakeRear } from './parts/brake-rear.ts';
import { createCables } from './parts/cables.ts';
import { createControls } from './parts/controls.ts';
import { createCylinderHeads } from './parts/cylinder-heads.ts';
import { createEngineBlock } from './parts/engine-block.ts';
import { createExhaustHeaders } from './parts/exhaust-headers.ts';
import { createFenderFront } from './parts/fender-front.ts';
import { createFenderRear } from './parts/fender-rear.ts';
import { createFootpegs } from './parts/footpegs.ts';
import { createFork } from './parts/fork.ts';
import { createFrame } from './parts/frame.ts';
import { createHandlebar } from './parts/handlebar.ts';
import { createHeadlight } from './parts/headlight.ts';
import { createHeadlightNacelle } from './parts/headlight-nacelle.ts';
import { createLowerFairing } from './parts/lower-fairing.ts';
import { createMirrors } from './parts/mirrors.ts';
import { createMufflers } from './parts/mufflers.ts';
import { createOilTank } from './parts/oil-tank.ts';
import { createPrimaryDrive } from './parts/primary-drive.ts';
import { createPushrodCovers } from './parts/pushrod-covers.ts';
import { createRearShock } from './parts/rear-shock.ts';
import { createSeat } from './parts/seat.ts';
import { createStarter } from './parts/starter.ts';
import { createSwingarm } from './parts/swingarm.ts';
import { createTailLight } from './parts/tail-light.ts';
import { createTank } from './parts/tank.ts';
import { createTankCap } from './parts/tank-cap.ts';
import { createTankGauge } from './parts/tank-gauge.ts';
import { createTripleClamps } from './parts/triple-clamps.ts';
import { createWheelFront } from './parts/wheel-front.ts';
import { createWheelRear } from './parts/wheel-rear.ts';

export type ObjectFactory = (materials: BikeMaterials) => Group;

export interface BikeObjectDefinition {
  id: ObjectId;
  /** Display name, from src/data/specs.ts. */
  name: string;
  /** One of the large nodes of the model (the nine labelled groups or the frame). */
  group: GroupId;
  create: ObjectFactory;
}

const DEFINITIONS: Readonly<Record<ObjectId, { group: GroupId; create: ObjectFactory }>> = {
  'wheel-front': { group: 'wheels', create: createWheelFront },
  'wheel-rear': { group: 'wheels', create: createWheelRear },
  'axles-hubs': { group: 'wheels', create: createAxlesHubs },
  tank: { group: 'tank', create: createTank },
  'tank-gauge': { group: 'tank', create: createTankGauge },
  'tank-cap': { group: 'tank', create: createTankCap },
  seat: { group: 'seat', create: createSeat },
  handlebar: { group: 'handlebars', create: createHandlebar },
  controls: { group: 'handlebars', create: createControls },
  mirrors: { group: 'handlebars', create: createMirrors },
  cables: { group: 'handlebars', create: createCables },
  headlight: { group: 'headlight', create: createHeadlight },
  'headlight-nacelle': { group: 'headlight', create: createHeadlightNacelle },
  'exhaust-headers': { group: 'exhaust', create: createExhaustHeaders },
  mufflers: { group: 'exhaust', create: createMufflers },
  fork: { group: 'fork', create: createFork },
  'triple-clamps': { group: 'fork', create: createTripleClamps },
  'fender-front': { group: 'fork', create: createFenderFront },
  'brake-front': { group: 'brakes', create: createBrakeFront },
  'brake-rear': { group: 'brakes', create: createBrakeRear },
  'engine-block': { group: 'engine', create: createEngineBlock },
  'cylinder-heads': { group: 'engine', create: createCylinderHeads },
  'pushrod-covers': { group: 'engine', create: createPushrodCovers },
  'air-cleaner': { group: 'engine', create: createAirCleaner },
  'primary-drive': { group: 'engine', create: createPrimaryDrive },
  'belt-drive': { group: 'engine', create: createBeltDrive },
  starter: { group: 'engine', create: createStarter },
  'oil-tank': { group: 'engine', create: createOilTank },
  frame: { group: 'frame', create: createFrame },
  swingarm: { group: 'frame', create: createSwingarm },
  'rear-shock': { group: 'frame', create: createRearShock },
  'fender-rear': { group: 'frame', create: createFenderRear },
  'lower-fairing': { group: 'frame', create: createLowerFairing },
  'tail-light': { group: 'frame', create: createTailLight },
  footpegs: { group: 'frame', create: createFootpegs },
};

/**
 * Registry of the disassembled objects (BRIEF section 7): stable id, display name, the
 * group it belongs to and the factory of its part module, in disassembly order.
 */
export const BIKE_OBJECTS: readonly BikeObjectDefinition[] = OBJECT_IDS.map((id) => ({
  id,
  name: OBJECT_SPECS[id].title,
  ...DEFINITIONS[id],
}));
