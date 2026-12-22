import {
  BackSide,
  BoxGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import { LIGHTING_CONFIG } from '../config/lighting.ts';
import { disposeObject } from '../core/dispose.ts';
import type { SceneColors } from '../core/tokens.ts';
import { studioLookValues, type StudioLook } from './studio-look.ts';

export interface StudioEnvironment {
  texture: Texture;
  intensity: number;
  dispose: () => void;
}

/**
 * Image-based lighting generated in code (no HDRI download): a studio room with emissive
 * softboxes (HDR radiance), prefiltered through PMREM. Colours from tokens.css. The obsidian
 * studio's room is dark; the light studio's has a light floor and lower walls under a dark
 * ceiling (src/config/studio.ts).
 */
export function createEnvironment(
  renderer: WebGLRenderer,
  colors: SceneColors,
  look: StudioLook,
): StudioEnvironment {
  const { room, softboxes, sigma, intensity } = LIGHTING_CONFIG.environment;
  const { floorLevel, ceilingLevel } = studioLookValues(look).room;
  const studio = new Scene();

  /* Walls fade from the floor's shade to the ceiling's (near black to dim grey in the obsidian
     studio), so metals and copper always have something to mirror between the softboxes. */
  const wallGeometry = new BoxGeometry(room.width, room.height, room.depth, 1, 12, 1);
  const position = wallGeometry.getAttribute('position');
  const shades: number[] = [];
  for (let i = 0; i < position.count; i += 1) {
    const t = position.getY(i) / room.height + 0.5;
    const level = floorLevel + (ceilingLevel - floorLevel) * t ** 1.5;
    const shade = colors.text.clone().multiplyScalar(level);
    shades.push(shade.r, shade.g, shade.b);
  }
  wallGeometry.setAttribute('color', new Float32BufferAttribute(shades, 3));
  const walls = new Mesh(
    wallGeometry,
    new MeshBasicMaterial({ vertexColors: true, side: BackSide }),
  );
  walls.position.y = room.floor + room.height / 2;
  studio.add(walls);

  for (const box of softboxes) {
    const panel = new Mesh(
      new PlaneGeometry(box.size[0], box.size[1]),
      new MeshBasicMaterial({
        color: colors[box.color].clone().multiplyScalar(box.intensity),
        side: DoubleSide,
      }),
    );
    panel.position.set(...box.position);
    panel.lookAt(...box.aim);
    studio.add(panel);
  }

  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromScene(studio, sigma);
  pmrem.dispose();
  for (const child of [...studio.children]) {
    disposeObject(child);
  }
  return {
    texture: target.texture,
    intensity,
    dispose: () => {
      target.dispose();
    },
  };
}
