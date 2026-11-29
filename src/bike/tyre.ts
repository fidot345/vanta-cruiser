import { Vector2 } from 'three';
import { TYRE_SECTION, type Pair, type TyreSpec } from '../config/bike.ts';
import { at, filletProfile, lengthFractions } from './geometry.ts';
import { tyreSize } from './layout.ts';

export interface TyreSection {
  /** Section bead to bead as [radius, offset across the wheel], left (-z) to right (+z). */
  points: Vector2[];
  /** Arc length fraction of every point, used as the texture v coordinate. */
  fractions: number[];
  /** Bead-to-bead arc length, metres. */
  length: number;
  /** Outer circumference, metres. */
  circumference: number;
}

/**
 * Builds the low-profile section from TYRE_SECTION: bead, protector rib, near-vertical
 * sidewall, square shoulder fillet, then the flat crown arc to the centre line. The right
 * half is built and mirrored, so the section is symmetric about the wheel centre plane.
 */
export function tyreSection(spec: TyreSpec): TyreSection {
  const s = TYRE_SECTION;
  const { rimRadius, outerRadius, halfWidth } = tyreSize(spec);
  const crownCenter = outerRadius - s.crownRadius;
  const treadHeight = crownCenter + Math.sqrt(s.crownRadius ** 2 - s.treadHalfWidth ** 2);
  const slope = -s.treadHalfWidth / Math.sqrt(s.crownRadius ** 2 - s.treadHalfWidth ** 2);
  const shoulderHeight = treadHeight + slope * (halfWidth - s.treadHalfWidth);

  /* Right half as [offset, radius] from the bead up to the shoulder corner. */
  const flank: Pair[] = [
    [s.bead.halfWidth, rimRadius + s.bead.height],
    [s.protector.halfWidth, rimRadius + s.protector.height],
    [s.protector.topHalfWidth, rimRadius + s.protector.topHeight],
    [halfWidth, rimRadius + s.maxWidthHeight],
    [halfWidth, shoulderHeight],
    [s.treadHalfWidth, treadHeight],
  ];
  const flankRadii = [s.protectorFillet, s.protectorFillet, s.sidewallFillet, s.shoulderFillet];
  const rounded = filletProfile(flank, flankRadii);

  const crown: Vector2[] = [];
  const edgeAngle = Math.asin(s.treadHalfWidth / s.crownRadius);
  for (let k = 1; k <= s.crownSamples; k += 1) {
    const angle = edgeAngle * (1 - k / s.crownSamples);
    crown.push(
      new Vector2(s.crownRadius * Math.sin(angle), crownCenter + s.crownRadius * Math.cos(angle)),
    );
  }
  /* [offset, radius] from the right bead to the centre line. */
  const rightHalf = [...rounded, ...crown];
  const leftToCenter = [...rightHalf].map((p) => new Vector2(p.y, -p.x));
  const centerToRight = [...rightHalf]
    .reverse()
    .slice(1)
    .map((p) => new Vector2(p.y, p.x));
  const points = [...leftToCenter, ...centerToRight];

  let length = 0;
  for (let i = 1; i < points.length; i += 1) {
    length += at(points, i).distanceTo(at(points, i - 1));
  }
  return {
    points,
    fractions: lengthFractions(points),
    length,
    circumference: 2 * Math.PI * outerRadius,
  };
}
