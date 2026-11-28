import { Group, Vector2, type BufferGeometry } from 'three';
import {
  BIKE_DETAIL,
  TYRES,
  WHEEL_DIMENSIONS,
  type Pair,
  type TyreSpec,
} from '../../config/bike.ts';
import { mesh, revolve, ringProfile, smoothProfile } from '../geometry.ts';
import { LAYOUT, tyreSize } from '../layout.ts';
import type { BikeMaterials } from '../materials.ts';

interface WheelGeometries {
  tyre: BufferGeometry;
  face: BufferGeometry;
  insertRight: BufferGeometry;
  insertLeft: BufferGeometry;
}

/** Tyre cross-section from bead to bead, smoothed, as [radius, offset across the wheel]. */
function tyreProfile(spec: TyreSpec): Vector2[] {
  const { rimRadius, sidewall, halfWidth } = tyreSize(spec);
  const left = WHEEL_DIMENSIONS.tyreProfile.map(
    ([across, up]) => new Vector2(rimRadius + up * sidewall, -across * halfWidth),
  );
  const right = [...left]
    .reverse()
    .slice(1)
    .map((point) => new Vector2(point.x, -point.y));
  return smoothProfile([...left, ...right], BIKE_DETAIL.profileSamples * 2);
}

/** Cast disc wheel face: left face (mirrored), rim barrel, right face. */
function faceProfile(): Pair[] {
  const right = WHEEL_DIMENSIONS.faceProfile;
  const left = [...right].reverse().map(([r, z]): Pair => [r, -z]);
  return [...left, ...right];
}

function buildGeometries(spec: TyreSpec): WheelGeometries {
  const segments = BIKE_DETAIL.wheelSegments;
  const { inner, outer, offset, thickness } = WHEEL_DIMENSIONS.insertRing;
  return {
    tyre: revolve(tyreProfile(spec), 'z', { segments }),
    face: revolve(faceProfile(), 'z', { segments }),
    insertRight: revolve(ringProfile(inner, outer, offset, offset + thickness), 'z', { segments }),
    insertLeft: revolve(ringProfile(inner, outer, -offset - thickness, -offset), 'z', { segments }),
  };
}

function createWheel(name: string, geometries: WheelGeometries, materials: BikeMaterials): Group {
  const wheel = new Group();
  wheel.name = name;
  mesh(`${name}-tyre`, geometries.tyre, materials.rubber, wheel);
  mesh(`${name}-disc`, geometries.face, materials.matteBlack, wheel);
  mesh(`${name}-insert-right`, geometries.insertRight, materials.copper, wheel);
  mesh(`${name}-insert-left`, geometries.insertLeft, materials.copper, wheel);
  return wheel;
}

/**
 * Both wheels: 18 in solid cast discs with copper insert bands and wide low-profile tyres.
 * Modelled in bike space; each wheel is its own child group centred on its axle so it can
 * spin. Identical sizes share one set of geometry.
 */
export function createWheels(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'wheels';

  const frontGeometries = buildGeometries(TYRES.front);
  const sameSize = JSON.stringify(TYRES.front) === JSON.stringify(TYRES.rear);
  const rearGeometries = sameSize ? frontGeometries : buildGeometries(TYRES.rear);

  const front = createWheel('wheel-front', frontGeometries, materials);
  front.position.copy(LAYOUT.frontAxle);

  const rear = createWheel('wheel-rear', rearGeometries, materials);
  rear.position.copy(LAYOUT.rearAxle);
  const { inner, outer, offset, thickness } = WHEEL_DIMENSIONS.pulley;
  mesh(
    'wheel-rear-pulley',
    revolve(ringProfile(inner, outer, offset - thickness, offset), 'z', {
      segments: BIKE_DETAIL.wheelSegments,
    }),
    materials.matteBlack,
    rear,
  );

  group.add(front, rear);
  return group;
}
