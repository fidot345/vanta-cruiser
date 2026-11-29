import {
  ExtrudeGeometry,
  Group,
  Matrix4,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { BIKE_DETAIL, HANDLEBAR_DIMENSIONS } from '../../config/bike.ts';
import { alignY, degToRad, densify, mesh, revolve, sweep, vec } from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';
import { BAR_CLAMP_CENTER, handlebarSide } from '../shared/handlebar.ts';

const m = HANDLEBAR_DIMENSIONS.mirror;

/**
 * Flat oval mirror head centred on the origin: long axis along x (outwards), a little
 * narrower at the inner end (-x), as in the photo.
 */
function ovalShape(scale = 1): Shape {
  const points: Vector2[] = [];
  const samples = BIKE_DETAIL.circleSamples * 2;
  const e = 2 / m.exponent;
  for (let i = 0; i < samples; i += 1) {
    const angle = (i / samples) * Math.PI * 2;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const taper = cos < 0 ? 1 - (1 - m.innerTaper) * Math.abs(cos) : 1;
    points.push(
      new Vector2(
        (m.length / 2) * Math.sign(cos) * Math.abs(cos) ** e * scale,
        (m.height / 2) * Math.sign(sin) * Math.abs(sin) ** e * taper * scale,
      ),
    );
  }
  return new Shape(points);
}

/**
 * Black flat oval mirrors on short stalks, as in the photo: each stalk leaves a mount boss
 * under the lever perch and runs down and out to a ball joint on the back of the head; the
 * head hangs below the grip with its glass facing back to the rider, turned in and tilted
 * up. Handlebar frame (see handlebar.ts).
 */
export function createMirrors(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'mirrors';
  const core = m.thickness - m.bevel * 2;
  const shell = new ExtrudeGeometry(ovalShape(), {
    depth: core,
    bevelEnabled: true,
    bevelThickness: m.bevel,
    bevelSize: m.bevel,
    bevelOffset: -m.bevel,
    bevelSegments: 4,
    curveSegments: 8,
  }).translate(0, 0, -core / 2);
  const glass = new ShapeGeometry(ovalShape(m.glassScale)).translate(
    0,
    0,
    m.thickness / 2 + 0.0004,
  );
  const ball = new SphereGeometry(m.ballRadius, 16, 12);
  const boss = revolve(
    [
      [0, 0],
      [m.mountRadius, 0],
      [m.mountRadius, m.mountLength - 0.002],
      [m.mountRadius - 0.002, m.mountLength],
      [0, m.mountLength],
    ],
    'y',
    { segments: 16 },
  );
  const tilt = degToRad(m.tiltDeg);
  const yaw = degToRad(m.yawDeg);

  for (const side of [1, -1] as const) {
    const s = handlebarSide(side);
    const center = vec(m.center).add(BAR_CLAMP_CENTER);
    center.z *= side;
    /* Glass faces back, turned in towards the rider and tilted up. */
    const facing = new Vector3(
      -Math.cos(tilt) * Math.cos(yaw),
      Math.sin(tilt),
      -side * Math.cos(tilt) * Math.sin(yaw),
    );
    const long = new Vector3(0, 1, 0).cross(facing).normalize().multiplyScalar(side);
    const across = facing.clone().cross(long).normalize();

    const head = new Group();
    head.name = side > 0 ? 'mirror-right' : 'mirror-left';
    head.matrix.makeBasis(long, across, facing).setPosition(center);
    head.matrixAutoUpdate = false;
    group.add(head);
    mesh('mirror-shell', shell, materials.gloss, head);
    mesh('mirror-glass', glass, materials.reflector, head);
    const joint = mesh('mirror-ball', ball, materials.gloss, head);
    joint.position.set(0, 0, -(m.thickness / 2 + m.ballRadius * 0.5));

    const foot = s.toFrame(m.mount);
    const socket = new Vector3(0, 0, -(m.thickness / 2 + m.ballRadius * 0.5)).applyMatrix4(
      new Matrix4().copy(head.matrix),
    );
    const stalk = socket.clone().sub(foot);
    mesh(
      'mirror-stalk',
      sweep(densify([foot, socket], 0.02), { radius: m.stalkRadius, radial: 12, caps: true }),
      materials.gloss,
      group,
    );
    const mount = mesh('mirror-mount', boss, materials.gloss, group);
    mount.position.copy(foot).addScaledVector(stalk.normalize(), -m.mountLength * 0.4);
    alignY(mount, stalk);
  }
  return group;
}
