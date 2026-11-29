import { BoxGeometry, CircleGeometry, Group, Vector3, type Matrix4 } from 'three';
import { TANK_DIMENSIONS } from '../../config/bike.ts';
import {
  alignY,
  degToRad,
  instanced,
  mesh,
  placement,
  plate,
  revolve,
  roundedRect,
} from '../geometry.ts';
import type { BikeMaterials } from '../materials.ts';
import { TANK_TOP, tankSurface } from '../shared/tank.ts';

/**
 * Round analogue speedometer on the tank console: black-chrome bezel, dark face with copper
 * scale ticks, a copper needle on a centre hub, a small LCD window towards the rider and the
 * cover glass. Tank frame (see tank.ts); the gauge stands on the console top.
 */
export function createTankGauge(materials: BikeMaterials): Group {
  const group = new Group();
  group.name = 'tank-gauge';
  const dims = TANK_DIMENSIONS.gauge;
  const surface = tankSurface();

  const gauge = new Group();
  gauge.name = 'tank-gauge-body';
  const normal = surface.normalAt(dims.at, TANK_TOP);
  gauge.position
    .copy(surface.pointAt(dims.at, TANK_TOP))
    .addScaledVector(normal, TANK_DIMENSIONS.console.height);
  alignY(gauge, normal);
  group.add(gauge);

  mesh('tank-gauge-bezel', revolve(dims.bezelProfile, 'y'), materials.darkChrome, gauge);
  const face = mesh(
    'tank-gauge-face',
    new CircleGeometry(dims.faceRadius, 40),
    materials.satin,
    gauge,
  );
  face.rotation.x = -Math.PI / 2;
  face.position.y = 0.002;

  /* Scale over the dial sweep, every fourth tick long. */
  const { ticks, needle, lcd } = dims;
  const marks: Matrix4[] = [];
  for (let k = 0; k < ticks.count; k += 1) {
    const angle = degToRad(ticks.fromDeg + ((ticks.toDeg - ticks.fromDeg) * k) / (ticks.count - 1));
    const long = k % 4 === 0;
    const length = long ? ticks.longLength : ticks.length;
    const radial = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    marks.push(
      placement(
        radial.multiplyScalar(ticks.radius - length / 2).setY(ticks.y),
        new Vector3(0, 1, 0),
        new Vector3(length, ticks.height, long ? ticks.width * 1.5 : ticks.width),
        -angle,
      ),
    );
  }
  instanced('tank-gauge-ticks', new BoxGeometry(1, 1, 1), materials.copper, marks, gauge);

  const pointer = mesh(
    'tank-gauge-needle',
    new BoxGeometry(needle.length, needle.height, needle.width).translate(
      needle.length / 2 - needle.tail,
      0,
      0,
    ),
    materials.copper,
    gauge,
  );
  pointer.position.y = needle.y;
  pointer.rotation.y = -degToRad(needle.restDeg);
  mesh(
    'tank-gauge-hub',
    revolve(
      [
        [0, needle.y - 0.0012],
        [needle.hubRadius, needle.y - 0.0012],
        [needle.hubRadius, needle.y + 0.0013],
        [needle.hubRadius * 0.6, needle.y + 0.002],
        [0, needle.y + 0.002],
      ],
      'y',
      { segments: 20 },
    ),
    materials.darkChrome,
    gauge,
  );

  const window = mesh(
    'tank-gauge-lcd',
    plate(roundedRect(lcd.length, lcd.width, lcd.corner), lcd.thickness),
    materials.reflector,
    gauge,
  );
  window.position.set(lcd.offset, 0.002, 0);

  const glass = mesh(
    'tank-gauge-glass',
    new CircleGeometry(dims.faceRadius, 40),
    materials.glass,
    gauge,
  );
  glass.rotation.x = -Math.PI / 2;
  glass.position.y = dims.glassHeight;
  return group;
}
