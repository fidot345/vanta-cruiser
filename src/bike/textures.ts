import {
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RepeatWrapping,
  ClampToEdgeWrapping,
  RGBAFormat,
  UnsignedByteType,
} from 'three';
import { CAST_GRAIN, TREAD, LEATHER_GRAIN, type Pair } from '../config/bike.ts';

/**
 * Procedural surface maps, computed in code (no image files). Each returns a normal map and
 * a packed occlusion/roughness map (R = ambient occlusion, G = roughness), the layout
 * MeshPhysicalMaterial reads for aoMap and roughnessMap.
 */
export interface SurfaceMaps {
  normal: DataTexture;
  occlusionRoughness: DataTexture;
  dispose: () => void;
}

interface HeightField {
  width: number;
  height: number;
  /** Height in metres, row-major, row 0 is v = 0. */
  data: Float32Array;
  /** Groove/recess mask 0..1 used for occlusion and roughness. */
  mask: Float32Array;
  texelX: number;
  texelY: number;
  wrapX: boolean;
  wrapY: boolean;
}

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(Math.max((x - edge0) / (edge1 - edge0), 0), 1);
  return t * t * (3 - 2 * t);
};

function texture(
  data: Uint8Array,
  width: number,
  height: number,
  wrapX: boolean,
  wrapY: boolean,
): DataTexture {
  const result = new DataTexture(data, width, height, RGBAFormat, UnsignedByteType);
  result.wrapS = wrapX ? RepeatWrapping : ClampToEdgeWrapping;
  result.wrapT = wrapY ? RepeatWrapping : ClampToEdgeWrapping;
  result.magFilter = LinearFilter;
  result.minFilter = LinearMipmapLinearFilter;
  result.generateMipmaps = true;
  result.anisotropy = 8;
  result.needsUpdate = true;
  return result;
}

/** Normal map (tangent space, +y along v) and occlusion/roughness from a height field. */
function bake(field: HeightField, roughness: { surface: number; recess: number }): SurfaceMaps {
  const { width, height, data, mask, texelX, texelY, wrapX, wrapY } = field;
  const normal = new Uint8Array(width * height * 4);
  const packed = new Uint8Array(width * height * 4);
  const sample = (x: number, y: number): number => {
    const xx = wrapX ? (x + width) % width : Math.min(Math.max(x, 0), width - 1);
    const yy = wrapY ? (y + height) % height : Math.min(Math.max(y, 0), height - 1);
    return data[yy * width + xx] ?? 0;
  };
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const dx = (sample(x + 1, y) - sample(x - 1, y)) / (2 * texelX);
      const dy = (sample(x, y + 1) - sample(x, y - 1)) / (2 * texelY);
      const length = Math.hypot(dx, dy, 1);
      const index = (y * width + x) * 4;
      normal[index] = Math.round(((-dx / length) * 0.5 + 0.5) * 255);
      normal[index + 1] = Math.round(((-dy / length) * 0.5 + 0.5) * 255);
      normal[index + 2] = Math.round(((1 / length) * 0.5 + 0.5) * 255);
      normal[index + 3] = 255;
      const recess = mask[y * width + x] ?? 0;
      packed[index] = Math.round((1 - recess * 0.65) * 255);
      packed[index + 1] = Math.round(
        (roughness.surface + (roughness.recess - roughness.surface) * recess) * 255,
      );
      packed[index + 2] = 0;
      packed[index + 3] = 255;
    }
  }
  const maps = {
    normal: texture(normal, width, height, wrapX, wrapY),
    occlusionRoughness: texture(packed, width, height, wrapX, wrapY),
  };
  return {
    ...maps,
    dispose: () => {
      maps.normal.dispose();
      maps.occlusionRoughness.dispose();
    },
  };
}

/** Distance from p to segment ab and the position along it (0..1). */
function segmentDistance(px: number, py: number, a: Pair, b: Pair): [number, number] {
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const lengthSq = vx * vx + vy * vy;
  const t =
    lengthSq > 0 ? Math.min(Math.max(((px - a[0]) * vx + (py - a[1]) * vy) / lengthSq, 0), 1) : 0;
  return [Math.hypot(px - (a[0] + vx * t), py - (a[1] + vy * t)), t];
}

/**
 * Sport-cruiser tread: per period, a long swept groove from near the centre line out to the
 * shoulder plus a short shoulder groove, mirrored on the other half and offset by half a
 * period (staggered V). Rim lines on the sidewalls. `profileLength` is the bead-to-bead arc
 * length of the tyre section; `circumference` the tyre's outer circumference.
 */
export function createTreadMaps(profileLength: number, circumference: number): SurfaceMaps {
  const { width, height, periods, depth, grooves, rimLines, roughness } = TREAD;
  const period = circumference / periods;
  const data = new Float32Array(width * height);
  const mask = new Float32Array(width * height);
  const shapes = grooves.flatMap((groove) =>
    [1, -1].map((side) => ({
      points: groove.points.map(
        ([x, y]): Pair => [side > 0 ? x : x + period / 2, side * y] as const,
      ),
      widths: groove.widths,
    })),
  );

  for (let j = 0; j < height; j += 1) {
    const y = ((j + 0.5) / height - 0.5) * profileLength;
    for (let i = 0; i < width; i += 1) {
      const x = ((i + 0.5) / width) * period;
      let recess = 0;
      for (const shape of shapes) {
        for (const shift of [-period, 0, period]) {
          for (let k = 1; k < shape.points.length; k += 1) {
            const a = shape.points[k - 1];
            const b = shape.points[k];
            const w0 = shape.widths[k - 1];
            const w1 = shape.widths[k];
            if (a === undefined || b === undefined || w0 === undefined || w1 === undefined) {
              continue;
            }
            const [distance, t] = segmentDistance(x - shift, y, a, b);
            const halfWidth = (w0 + (w1 - w0) * t) / 2;
            recess = Math.max(recess, smoothstep(halfWidth, halfWidth * 0.45, distance));
          }
        }
      }
      let ridge = 0;
      for (const line of rimLines) {
        for (const side of [1, -1]) {
          const distance = Math.abs(y - side * line.at);
          ridge = Math.max(ridge, smoothstep(line.width, 0, distance) * line.height);
        }
      }
      const index = j * width + i;
      data[index] = -recess * depth + ridge;
      mask[index] = recess;
    }
  }
  return bake(
    {
      width,
      height,
      data,
      mask,
      texelX: period / width,
      texelY: profileLength / height,
      wrapX: true,
      wrapY: false,
    },
    roughness,
  );
}

/** Hash-based value noise in [0, 1], tileable with the given period. */
function valueNoise(x: number, y: number, period: number, seed: number): number {
  const hash = (ix: number, iy: number): number => {
    const wx = ((ix % period) + period) % period;
    const wy = ((iy % period) + period) % period;
    const h = Math.sin(wx * 127.1 + wy * 311.7 + seed * 74.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const top = hash(x0, y0) + (hash(x0 + 1, y0) - hash(x0, y0)) * sx;
  const bottom = hash(x0, y0 + 1) + (hash(x0 + 1, y0 + 1) - hash(x0, y0 + 1)) * sx;
  return top + (bottom - top) * sy;
}

/** Tileable multi-octave value noise field in [0, 1] (cells per tile at the base octave). */
function noiseField(size: number, cells: number, weights: readonly number[]): Float32Array {
  const field = new Float32Array(size * size);
  for (let j = 0; j < size; j += 1) {
    for (let i = 0; i < size; i += 1) {
      let n = 0;
      weights.forEach((weight, octave) => {
        const f = 2 ** octave;
        n +=
          valueNoise((i / size) * cells * f, (j / size) * cells * f, cells * f, octave + 1) *
          weight;
      });
      field[j * size + i] = n;
    }
  }
  return field;
}

/** Fine pebbled leather grain, tileable; mapped by the seat's planar UVs. */
export function createLeatherMaps(): SurfaceMaps {
  const { size, cells, depth, roughness } = LEATHER_GRAIN;
  const noise = noiseField(size, cells, [0.6, 0.3, 0.1]);
  const data = new Float32Array(size * size);
  const mask = new Float32Array(size * size);
  noise.forEach((n, index) => {
    const pebble = smoothstep(0.35, 0.65, n);
    data[index] = pebble * depth;
    mask[index] = 1 - pebble;
  });
  return bake(
    {
      width: size,
      height: size,
      data,
      mask,
      texelX: 1 / size,
      texelY: 1 / size,
      wrapX: true,
      wrapY: true,
    },
    roughness,
  );
}

/**
 * Sand-cast grain for the engine metal: a fine, even pitting with a little roughness in the
 * pits, tileable. UVs of the engine parts set the scale (CAST_GRAIN.repeat).
 */
export function createCastMaps(): SurfaceMaps {
  const { size, cells, depth, roughness } = CAST_GRAIN;
  const noise = noiseField(size, cells, [0.45, 0.35, 0.2]);
  const data = new Float32Array(size * size);
  const mask = new Float32Array(size * size);
  noise.forEach((n, index) => {
    data[index] = n * depth;
    mask[index] = smoothstep(0.55, 0.3, n);
  });
  return bake(
    {
      width: size,
      height: size,
      data,
      mask,
      texelX: 1 / (size * CAST_GRAIN.repeat),
      texelY: 1 / (size * CAST_GRAIN.repeat),
      wrapX: true,
      wrapY: true,
    },
    roughness,
  );
}
