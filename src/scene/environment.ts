import {
  BackSide,
  BoxGeometry,
  CubeCamera,
  DoubleSide,
  Float32BufferAttribute,
  LinearSRGBColorSpace,
  Mesh,
  MeshBasicMaterial,
  NoBlending,
  PlaneGeometry,
  PMREMGenerator,
  Scene,
  ShaderChunk,
  ShaderMaterial,
  Uniform,
  WebGLCubeRenderTarget,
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
  /**
   * Mixes the room of the light studio into the obsidian one, 0…1, in the same texture. It
   * starts at the look's own room. The obsidian studio has only its own.
   */
  setRoom: (share: number) => void;
  dispose: () => void;
}

/**
 * A studio room with emissive softboxes (HDR radiance), its walls fading from the floor's shade
 * to the ceiling's (near black to dim grey in the obsidian studio), so metals and copper always
 * have something to mirror between the softboxes.
 */
function createRoom(
  colors: SceneColors,
  { floorLevel, ceilingLevel }: Readonly<{ floorLevel: number; ceilingLevel: number }>,
): Scene {
  const { room, softboxes } = LIGHTING_CONFIG.environment;
  const studio = new Scene();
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
  return studio;
}

const mixShader = /* glsl */ `
uniform samplerCube fromRoom;
uniform samplerCube toRoom;
uniform float share;
uniform float level;

varying vec3 vWorldDirection;

void main() {
  gl_FragColor = mix(
    textureLod( fromRoom, vWorldDirection, level ),
    textureLod( toRoom, vWorldDirection, level ),
    share
  );
}
`;

/** Two prefiltered rooms mixed into a third map of the same size and levels. */
interface RoomMix {
  texture: Texture;
  set: (share: number) => void;
  dispose: () => void;
}

/**
 * The rooms are prefiltered light, and light adds up: a mix of the two maps is the map of the
 * mixed room, at the cost of one small draw for each face and level. The surfaces keep the one
 * texture, so no shader changes with the studio.
 */
function createRoomMix(
  renderer: WebGLRenderer,
  from: WebGLCubeRenderTarget,
  to: WebGLCubeRenderTarget,
): RoomMix {
  const levels = to.texture.mipmaps.length;
  const target = new WebGLCubeRenderTarget(to.width, {
    minFilter: to.texture.minFilter,
    generateMipmaps: false,
    type: to.texture.type,
    colorSpace: LinearSRGBColorSpace,
    depthBuffer: false,
  });
  target.texture.name = 'studio-room';
  target.texture.mipmaps = to.texture.mipmaps;
  target.texture.isPMREMTexture = true;

  const uniforms = {
    fromRoom: new Uniform(from.texture),
    toRoom: new Uniform(to.texture),
    share: new Uniform(0),
    level: new Uniform(0),
  };
  const material = new ShaderMaterial({
    name: 'studio-room-mix',
    uniforms,
    vertexShader: ShaderChunk.cube_vert,
    fragmentShader: mixShader,
    side: BackSide,
    blending: NoBlending,
    depthTest: false,
    depthWrite: false,
  });
  /* The box and the camera of PMREMGenerator: its texels and these are the same directions. */
  const box = new Mesh(new BoxGeometry(5, 5, 5), material);
  const camera = new CubeCamera(1, 10, target);
  let shown = -1;
  return {
    texture: target.texture,
    set: (share) => {
      if (share === shown) {
        return;
      }
      shown = share;
      uniforms.share.value = share;
      for (let level = 0; level < levels; level += 1) {
        const size = target.width >> level;
        uniforms.level.value = level;
        camera.activeMipmapLevel = level;
        target.viewport.set(0, 0, size, size);
        camera.update(renderer, box);
      }
      target.viewport.set(0, 0, target.width, target.height);
    },
    dispose: () => {
      target.dispose();
      disposeObject(box);
    },
  };
}

/**
 * Image-based lighting generated in code (no HDRI download): the studio's room, prefiltered
 * through PMREM. Colours from tokens.css. The obsidian studio's room is dark; the light
 * studio's has a light floor and lower walls under a dark ceiling (src/config/studio.ts), and
 * takes in the obsidian one for the drive-in (setRoom).
 */
export function createEnvironment(
  renderer: WebGLRenderer,
  colors: SceneColors,
  look: StudioLook,
): StudioEnvironment {
  const { sigma, intensity } = LIGHTING_CONFIG.environment;
  const pmrem = new PMREMGenerator(renderer);
  const prefilter = (of: StudioLook): WebGLCubeRenderTarget => {
    const studio = createRoom(colors, studioLookValues(of).room);
    const target = pmrem.fromScene(studio, sigma);
    for (const child of [...studio.children]) {
      disposeObject(child);
    }
    return target;
  };
  const own = prefilter(look);
  if (look !== 'light') {
    pmrem.dispose();
    return {
      texture: own.texture,
      intensity,
      setRoom: () => undefined,
      dispose: () => {
        own.dispose();
      },
    };
  }
  const obsidian = prefilter('obsidian');
  pmrem.dispose();
  const mix = createRoomMix(renderer, obsidian, own);
  mix.set(1);
  return {
    texture: mix.texture,
    intensity,
    setRoom: mix.set,
    dispose: () => {
      mix.dispose();
      obsidian.dispose();
      own.dispose();
    },
  };
}
