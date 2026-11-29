import { Vector3 } from 'three';
import {
  BIKE_LAYOUT,
  ENGINE_DIMENSIONS,
  INCH,
  MM,
  TYRES,
  type Triple,
  type TyreSpec,
} from '../config/bike.ts';

/**
 * Reference geometry derived from src/config/bike.ts: axles, steering axis, clamps,
 * cylinder frames. Parts and assembly read these points; nothing here is tuned by hand.
 */

export interface TyreSize {
  rimRadius: number;
  sidewall: number;
  outerRadius: number;
  halfWidth: number;
}

export function tyreSize(spec: TyreSpec): TyreSize {
  const rimRadius = (spec.rimIn * INCH) / 2;
  const sidewall = spec.widthMm * MM * (spec.aspectPct / 100);
  return {
    rimRadius,
    sidewall,
    outerRadius: rimRadius + sidewall,
    halfWidth: (spec.widthMm * MM) / 2,
  };
}

const deg = (value: number): number => (value * Math.PI) / 180;

const frontTyre = tyreSize(TYRES.front);
const rearTyre = tyreSize(TYRES.rear);

const rake = deg(BIKE_LAYOUT.rakeDeg);
const frontAxle = new Vector3(BIKE_LAYOUT.wheelbase / 2, frontTyre.outerRadius, 0);
const rearAxle = new Vector3(-BIKE_LAYOUT.wheelbase / 2, rearTyre.outerRadius, 0);

/** Steering axis: passes the ground `trail` ahead of the front contact patch. */
const steeringGround = new Vector3(frontAxle.x + BIKE_LAYOUT.trail, 0, 0);
/** Unit vector up the steering axis (leans back by the rake). */
const steeringUp = new Vector3(-Math.sin(rake), Math.cos(rake), 0);
/** Unit vector perpendicular to the axis, pointing forward. */
const steeringForward = new Vector3(Math.cos(rake), Math.sin(rake), 0);

/** Point on the steering axis at the given height above the ground. */
export function steeringAxisAt(height: number): Vector3 {
  return steeringGround.clone().addScaledVector(steeringUp, height / Math.cos(rake));
}

const upperClamp = steeringAxisAt(BIKE_LAYOUT.upperClampHeight);
const lowerClamp = steeringAxisAt(BIKE_LAYOUT.lowerClampHeight);
const axleFromUpperClamp = frontAxle.clone().sub(upperClamp);

const crank = new Vector3(BIKE_LAYOUT.crank.x, BIKE_LAYOUT.crank.y, 0);
const halfV = deg(ENGINE_DIMENSIONS.vAngleDeg / 2);

/** Point given in a cylinder frame (x across, y along the bore axis, z) to bike space. */
function cylinderPoint(tilt: number, local: Triple): Vector3 {
  const [x, y, z] = local;
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  return new Vector3(crank.x + x * cos - y * sin, crank.y + x * sin + y * cos, z);
}

/** Direction given in a cylinder frame to a bike-space unit vector. */
function cylinderDirection(tilt: number, local: Triple): Vector3 {
  return cylinderPoint(tilt, local).sub(crank).normalize();
}

export const LAYOUT = {
  frontTyre,
  rearTyre,
  frontAxle,
  rearAxle,
  rake,
  steeringUp,
  steeringForward,
  upperClamp,
  lowerClamp,
  /**
   * Fork frame: origin at the upper clamp on the steering axis, +y up the axis,
   * +x forward perpendicular to it. The axle sits `forkOffset` ahead of the axis.
   */
  forkOffset: axleFromUpperClamp.dot(steeringForward),
  axleBelowUpperClamp: -axleFromUpperClamp.dot(steeringUp),
  lowerClampBelowUpperClamp: upperClamp.clone().sub(lowerClamp).dot(steeringUp),
  crank,
  /** Cylinder tilt around z: front leans forward (negative), rear leans back. */
  frontCylinderTilt: -halfV,
  rearCylinderTilt: halfV,
  frontExhaustPort: cylinderPoint(-halfV, ENGINE_DIMENSIONS.frontPort),
  rearExhaustPort: cylinderPoint(halfV, ENGINE_DIMENSIONS.rearPort),
  /** Unit directions the header pipes leave the ports. */
  frontExhaustDirection: cylinderDirection(-halfV, ENGINE_DIMENSIONS.frontPortDirection),
  rearExhaustDirection: cylinderDirection(halfV, ENGINE_DIMENSIONS.rearPortDirection),
  swingarmPivot: new Vector3(BIKE_LAYOUT.swingarmPivot.x, BIKE_LAYOUT.swingarmPivot.y, 0),
  tankNose: new Vector3(BIKE_LAYOUT.tankNose.x, BIKE_LAYOUT.tankNose.y, 0),
  tankPitch: deg(BIKE_LAYOUT.tankPitchDeg),
  seatLow: new Vector3(BIKE_LAYOUT.seatLowX, BIKE_LAYOUT.seatHeight, 0),
  headlight: steeringAxisAt(BIKE_LAYOUT.headlightHeight).add(
    new Vector3(BIKE_LAYOUT.headlightForward, 0, 0),
  ),
  cylinderPoint,
} as const;
