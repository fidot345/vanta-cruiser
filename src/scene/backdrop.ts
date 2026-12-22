import {
  BufferAttribute,
  BufferGeometry,
  type Color,
  Mesh,
  type PerspectiveCamera,
  ShaderMaterial,
  type Vector2,
  Vector3,
} from 'three';
import { BACKDROP_CONFIG } from '../config/backdrop.ts';
import type { SceneColors } from '../core/tokens.ts';
import {
  edgeWeightGlsl,
  edgeWeightParsGlsl,
  edgeWeightScaleFor,
  type EdgeWeightScale,
} from './edge-resolve.ts';
import { glowGlsl, type GlowUniforms } from './glow.ts';
import type { Studio } from './stage.ts';
import { studioLookValues, type StudioLook } from './studio-look.ts';
import { sceneColorForDisplay } from './tone-mapping.ts';

/* One triangle over the whole frame, at the far end of the depth range. */
const vertexShader = /* glsl */ `
varying vec2 vUv;

void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4( position.xy, 1.0, 1.0 );
}
`;

const fragmentShader = /* glsl */ `
uniform vec3 studioBase;
uniform vec2 glowFrame;
${glowGlsl}
${edgeWeightParsGlsl}
varying vec2 vUv;

void main() {
  gl_FragColor = vec4( studioBase + backdropGlow( vUv, glowFrame.x / glowFrame.y ), 1.0 );
  ${edgeWeightGlsl}
}
`;

/** Where the glow centre goes while its anchor is behind the camera: far off the frame. */
const OFF_FRAME = 1e3;

/** Soft glow behind a world point, over the empty studio and the far floor. */
export class BackdropGlow {
  /** World point the glow sits behind. */
  readonly anchor: Vector3;
  /** Glow colour minus the main tone, linear scene light. */
  readonly lift: Color;
  /** Half-width and half-height on screen, in frame heights. */
  readonly radius: Vector2;
  /** Where the anchor falls on screen, uv; far off the frame while it is behind the camera. */
  readonly centre: Vector2;
  private readonly camera: PerspectiveCamera;
  private readonly point = new Vector3();

  constructor(camera: PerspectiveCamera, glow: GlowUniforms) {
    const { anchor } = BACKDROP_CONFIG.glow;
    this.anchor = new Vector3(anchor.x, anchor.y, anchor.z);
    this.lift = glow.lift.value;
    this.radius = glow.radius.value;
    this.centre = glow.centre.value;
    this.camera = camera;
  }

  /** Projects the anchor with the camera of the frame. */
  update(): void {
    const point = this.point.copy(this.anchor).applyMatrix4(this.camera.matrixWorldInverse);
    if (point.z >= -this.camera.near) {
      this.centre.set(OFF_FRAME, OFF_FRAME);
      return;
    }
    point.applyMatrix4(this.camera.projectionMatrix);
    this.centre.set(point.x * 0.5 + 0.5, point.y * 0.5 + 0.5);
  }
}

/** The studio backdrop: its tones in the scene and the glow behind the bike. */
export interface Backdrop {
  glow: BackdropGlow;
  /**
   * Sets the main tone and the glow as they show on screen at an exposure, the studio's rest
   * exposure by default.
   */
  setTones: (base: Color, glow: Color, exposure?: number) => void;
  /** Sets the half-width and half-height of the glow on screen, in frame heights. */
  setGlowRadius: (x: number, y: number) => void;
  dispose: () => void;
}

/**
 * Sets the studio to its tones of tokens.css (BACKDROP_CONFIG, or LIGHT_STUDIO_CONFIG for the
 * light studio): their pre-images through AgX at the studio's rest exposure go to the
 * background, the fog and the floor, the glow to its uniforms. The empty studio with its glow
 * is a mesh of the scene, drawn after the bike and the floor, only where they leave it free.
 */
export function createBackdrop(
  studio: Studio,
  camera: PerspectiveCamera,
  colors: SceneColors,
  look: StudioLook,
  uniforms: GlowUniforms,
  edgeScale: EdgeWeightScale,
): Backdrop {
  const glow = new BackdropGlow(camera, uniforms);
  const { tones, exposure: rest } = studioLookValues(look);
  const setTones = (base: Color, glowTone: Color, exposure = rest): void => {
    const baseScene = sceneColorForDisplay(base, exposure);
    const glowScene = sceneColorForDisplay(glowTone, exposure);
    studio.setTone(baseScene);
    edgeScale.value = edgeWeightScaleFor(baseScene);
    glow.lift.copy(glowScene).sub(baseScene);
  };
  setTones(colors[tones.base], colors[tones.glow]);

  const geometry = new BufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
  );
  const material = new ShaderMaterial({
    name: 'studio-backdrop',
    uniforms: {
      studioBase: { value: studio.background },
      glowLift: uniforms.lift,
      glowCentre: uniforms.centre,
      glowRadius: uniforms.radius,
      glowFrame: uniforms.frame,
      edgeWeightScale: edgeScale,
    },
    vertexShader,
    fragmentShader,
    depthWrite: false,
  });
  const mesh = new Mesh(geometry, material);
  mesh.name = 'backdrop';
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  studio.scene.add(mesh);

  /* Before anything of the frame is drawn: the floor takes the same glow. */
  studio.scene.onBeforeRender = (renderer) => {
    glow.update();
    const target = renderer.getRenderTarget();
    if (target === null) {
      renderer.getDrawingBufferSize(uniforms.frame.value);
    } else {
      uniforms.frame.value.set(target.width, target.height);
    }
  };

  return {
    glow,
    setTones,
    setGlowRadius: (x, y) => {
      glow.radius.set(x, y);
    },
    dispose: () => {
      studio.scene.remove(mesh);
      geometry.dispose();
      material.dispose();
    },
  };
}
