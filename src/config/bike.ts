/**
 * Vanta Cruiser geometry, stage 2 (silhouette). Metres, real scale.
 *
 * Bike space: origin on the ground halfway between the axles, +x forward, +y up,
 * +z to the rider's right (the exhaust side). Part modules read their dimensions from
 * here; group positions and explode vectors live in src/bike/assembly.ts.
 *
 * Reference values: big-twin softail cruiser class, 240/40 R18 tyres front and rear,
 * 1665 mm wheelbase, 30° rake, 132 mm trail, ~675 mm seat height.
 */

/** [x, y] in a part's side plane or [radius, axial] in a lathe profile. */
export type Pair = readonly [number, number];
/** [x, y, z] point. */
export type Triple = readonly [number, number, number];
/** [x, y, radius] circle used to build convex side profiles. */
export type Circle = readonly [number, number, number];

export interface TyreSpec {
  /** Section width, mm (the "240" in 240/40 R18). */
  widthMm: number;
  /** Sidewall height as % of width (the "40"). */
  aspectPct: number;
  /** Rim diameter, inches (the "R18"). */
  rimIn: number;
}

/** One station of a lofted body (tank, seat). Heights are relative to the part origin. */
export interface LoftStation {
  x: number;
  halfWidth: number;
  top: number;
  /** Height of the widest line of the section. */
  waist: number;
  bottom: number;
}

export const MM = 0.001;
export const INCH = 0.0254;

export const BIKE_LAYOUT = {
  wheelbase: 1.665,
  /** Steering head angle from vertical, degrees. */
  rakeDeg: 30,
  /** Ground distance from the steering axis intercept back to the front contact patch. */
  trail: 0.132,
  /** Lowest point of the seat top. */
  seatHeight: 0.675,
  /** Lower and upper triple clamp heights (top faces), measured on the steering axis. */
  lowerClampHeight: 0.8,
  upperClampHeight: 1.0,
  /** Crankshaft centre. */
  crank: { x: 0.06, y: 0.33 },
  swingarmPivot: { x: -0.4, y: 0.3 },
  /** Front end of the tank (bottom of the nose). */
  tankNose: { x: 0.36, y: 0.79 },
  /** Tank tilt around z, degrees; negative lowers the rear. */
  tankPitchDeg: -3,
  /** x of the lowest point of the seat. */
  seatLowX: -0.42,
  /** Headlight lens centre: height on the steering axis and forward offset from it. */
  headlightHeight: 0.93,
  headlightForward: 0.15,
} as const;

export const TYRES: Readonly<Record<'front' | 'rear', TyreSpec>> = {
  front: { widthMm: 240, aspectPct: 40, rimIn: 18 },
  rear: { widthMm: 240, aspectPct: 40, rimIn: 18 },
};

/** Tessellation. Kept moderate for stage 2; revisited with quality tiers in stage 6. */
export const BIKE_DETAIL = {
  wheelSegments: 96,
  profileSamples: 40,
  tubeRadial: 16,
  tubePerMetre: 60,
  latheSegments: 48,
  curveSegments: 24,
  bevelSegments: 3,
  loftLength: 64,
  loftAround: 48,
  circleSamples: 32,
} as const;

export const WHEEL_DIMENSIONS = {
  /**
   * Tyre cross-section from bead to crown centre, as [width fraction, height fraction]
   * of half the section width and the sidewall height. Mirrored for the other side.
   */
  tyreProfile: [
    [0.8, 0],
    [0.92, 0.1],
    [0.99, 0.28],
    [1, 0.42],
    [0.97, 0.58],
    [0.89, 0.74],
    [0.74, 0.87],
    [0.52, 0.955],
    [0.27, 0.99],
    [0, 1],
  ] satisfies readonly Pair[],
  /** Rim: flange radius over the bead seat, half width of the barrel. */
  rimFlange: 0.01,
  rimHalfWidth: 0.108,
  /**
   * Solid cast wheel face from the outer edge to the axis, [radius, offset from centre].
   * Mirrored for the left face. Outer edge sits on the rim flange.
   */
  faceProfile: [
    [0.2386, 0.108],
    [0.226, 0.108],
    [0.215, 0.095],
    [0.205, 0.075],
    [0.155, 0.075],
    [0.15, 0.085],
    [0.08, 0.095],
    [0.06, 0.11],
    [0.03, 0.115],
    [0, 0.115],
  ] satisfies readonly Pair[],
  /** Copper insert band on both faces: inner and outer radius, face offset, thickness. */
  insertRing: { inner: 0.176, outer: 0.203, offset: 0.074, thickness: 0.006 },
  /** Rear belt pulley on the left face. */
  pulley: { inner: 0.085, outer: 0.145, offset: -0.115, thickness: 0.024 },
} as const;

export const FORK_DIMENSIONS = {
  /** Leg centre distance from the bike centre line. */
  legHalfSpacing: 0.175,
  /** Leg top above the upper clamp. */
  legTopAbove: 0.035,
  /** Leg lathe profile, [radius, distance above the axle]. Top end is legTop. */
  legProfile: [
    [0, -0.045],
    [0.03, -0.04],
    [0.042, -0.015],
    [0.042, 0.02],
    [0.04, 0.05],
    [0.04, 0.43],
    [0.05, 0.46],
    [0.05, 0.72],
  ] satisfies readonly Pair[],
  legTopRadius: 0.03,
  clamp: {
    /** Plate end radius around each leg and plate thickness. */
    endRadius: 0.062,
    upperThickness: 0.035,
    lowerThickness: 0.05,
  },
  axleRadius: 0.0125,
  axleOverhang: 0.05,
} as const;

export const HANDLEBAR_DIMENSIONS = {
  barRadius: 0.0159,
  /** Riser posts on the upper clamp: half spacing, height, radius. */
  riser: { halfSpacing: 0.05, height: 0.09, radius: 0.019 },
  /**
   * Bar centre line for the right half, from the middle outwards, relative to the riser
   * tops. Mirrored for the left half. Ape-hanger rise ~16 in.
   */
  barPath: [
    [0, 0, 0],
    [0, 0, 0.07],
    [-0.005, 0.02, 0.125],
    [-0.02, 0.12, 0.145],
    [-0.04, 0.3, 0.15],
    [-0.06, 0.39, 0.16],
    [-0.085, 0.42, 0.2],
    [-0.11, 0.425, 0.26],
    [-0.13, 0.425, 0.31],
    [-0.15, 0.425, 0.41],
  ] satisfies readonly Triple[],
  /** Grip covers the last part of the bar. */
  grip: { length: 0.13, radius: 0.0185, endRadius: 0.021, flange: 0.011 },
  switchHousing: { length: 0.05, radius: 0.026 },
  /** Lever: pivot offset from the grip start and tip offset, in bike axes. */
  lever: {
    radius: 0.006,
    pivot: [0.045, -0.005, 0.0],
    mid: [0.075, -0.01, 0.06],
    tip: [0.06, -0.012, 0.135],
  },
  mirror: {
    stalkRadius: 0.006,
    /** Stalk from the switch housing to the mirror head, offsets in bike axes. */
    stalk: [
      [0, 0, 0],
      [0.03, -0.04, 0.05],
      [0.05, -0.11, 0.1],
    ] satisfies readonly Triple[],
    headRadius: 0.048,
    headDepth: 0.022,
    /** Flat face radius as a fraction of the head radius. */
    faceFraction: 0.9,
    /** Horizontal stretch of the round head into a teardrop-like oval. */
    headStretch: 1.35,
  },
} as const;

export const HEADLIGHT_DIMENSIONS = {
  /** Nacelle front outline (z width, y height), corner radius, depth along x. */
  nacelle: { width: 0.27, height: 0.25, corner: 0.075, depth: 0.15, bevel: 0.012 },
  /** Lens opening radius and its vertical offset in the nacelle face. */
  openingRadius: 0.093,
  openingOffsetY: -0.005,
  /** Lamp bucket and bezel, [radius, x] from the back to the front rim. */
  bucketProfile: [
    [0, -0.11],
    [0.05, -0.105],
    [0.08, -0.08],
    [0.09, -0.04],
    [0.096, -0.005],
    [0.098, 0.004],
    [0.09, 0.012],
  ] satisfies readonly Pair[],
  /** 7 in round lens, slightly domed. [radius, x]. */
  lensProfile: [
    [0.09, 0.006],
    [0.07, 0.016],
    [0.04, 0.022],
    [0, 0.024],
  ] satisfies readonly Pair[],
} as const;

export const TANK_DIMENSIONS = {
  /** Fat-bob tank, 0.62 m long, nose at the origin. */
  stations: [
    { x: 0, halfWidth: 0.035, top: 0.13, waist: 0.075, bottom: 0.03 },
    { x: -0.035, halfWidth: 0.115, top: 0.19, waist: 0.085, bottom: -0.01 },
    { x: -0.11, halfWidth: 0.16, top: 0.225, waist: 0.09, bottom: -0.03 },
    { x: -0.23, halfWidth: 0.18, top: 0.235, waist: 0.09, bottom: -0.035 },
    { x: -0.35, halfWidth: 0.175, top: 0.22, waist: 0.085, bottom: -0.035 },
    { x: -0.46, halfWidth: 0.158, top: 0.195, waist: 0.08, bottom: -0.03 },
    { x: -0.55, halfWidth: 0.128, top: 0.165, waist: 0.075, bottom: -0.015 },
    { x: -0.61, halfWidth: 0.085, top: 0.135, waist: 0.07, bottom: 0.005 },
    { x: -0.635, halfWidth: 0.03, top: 0.105, waist: 0.065, bottom: 0.025 },
  ] satisfies readonly LoftStation[],
  /** Superellipse exponents: higher is boxier. */
  topExponent: 2.4,
  bottomExponent: 3.2,
  /** Frame tunnel raised into the underside at the centre line. */
  tunnelDepth: 0.045,
  /** Copper pin stripe: [length fraction, section angle in degrees] keys, both sides. */
  stripe: {
    radius: 0.0028,
    lift: 0.0025,
    keys: [
      [0.1, 10],
      [0.2, 32],
      [0.5, 36],
      [0.78, 30],
      [0.88, 8],
      [0.86, -14],
      [0.7, -22],
    ] satisfies readonly Pair[],
  },
  /** Filler cap: lathe profile [radius, height] and its position along the tank. */
  cap: {
    at: 0.22,
    profile: [
      [0.038, -0.01],
      [0.036, 0.006],
      [0.03, 0.012],
      [0, 0.012],
    ] satisfies readonly Pair[],
  },
} as const;

export const SEAT_DIMENSIONS = {
  /** Solo seat. Origin is the lowest point of the seat top. */
  stations: [
    { x: 0.23, halfWidth: 0.025, top: 0.07, waist: 0.04, bottom: 0.03 },
    { x: 0.19, halfWidth: 0.065, top: 0.068, waist: 0.035, bottom: 0.0 },
    { x: 0.1, halfWidth: 0.105, top: 0.03, waist: -0.01, bottom: -0.06 },
    { x: 0.0, halfWidth: 0.15, top: 0.0, waist: -0.04, bottom: -0.09 },
    { x: -0.08, halfWidth: 0.17, top: 0.006, waist: -0.04, bottom: -0.09 },
    { x: -0.15, halfWidth: 0.172, top: 0.03, waist: -0.02, bottom: -0.075 },
    { x: -0.2, halfWidth: 0.16, top: 0.06, waist: 0.01, bottom: -0.05 },
    { x: -0.235, halfWidth: 0.12, top: 0.072, waist: 0.03, bottom: -0.025 },
    { x: -0.25, halfWidth: 0.04, top: 0.06, waist: 0.035, bottom: 0.02 },
  ] satisfies readonly LoftStation[],
  topExponent: 4,
  bottomExponent: 6,
} as const;

export const ENGINE_DIMENSIONS = {
  /** V angle between the cylinders, degrees. */
  vAngleDeg: 45,
  /** Edge rounding of the cast cases. */
  slabBevel: 0.012,
  /** Side profiles relative to the crank, [x, y, r] circles, and their z extent. */
  crankcase: {
    circles: [
      [0, 0, 0.13],
      [0.07, -0.09, 0.07],
      [-0.1, -0.1, 0.08],
      [-0.12, 0.06, 0.06],
    ] satisfies readonly Circle[],
    halfDepth: 0.1,
  },
  transmission: {
    circles: [
      [-0.2, 0.02, 0.07],
      [-0.34, 0.04, 0.06],
      [-0.22, -0.09, 0.05],
      [-0.34, -0.08, 0.05],
    ] satisfies readonly Circle[],
    halfDepth: 0.09,
  },
  oilPan: {
    circles: [
      [-0.1, -0.15, 0.03],
      [-0.33, -0.15, 0.03],
    ] satisfies readonly Circle[],
    halfDepth: 0.11,
  },
  /** Left side: primary drive cover from the engine sprocket to the clutch. */
  primary: {
    circles: [
      [0, -0.01, 0.105],
      [-0.27, 0.04, 0.125],
    ] satisfies readonly Circle[],
    centerZ: -0.14,
    halfDepth: 0.035,
  },
  /** Right side: cam cover. */
  camCover: {
    circles: [
      [0.04, -0.02, 0.07],
      [0.1, 0.08, 0.03],
    ] satisfies readonly Circle[],
    centerZ: 0.115,
    halfDepth: 0.015,
  },
  /** Cylinder barrel along its own axis, [radius, distance from the crank]. */
  barrelProfile: [
    [0.062, 0.1],
    [0.088, 0.115],
    [0.088, 0.25],
    [0.075, 0.265],
  ] satisfies readonly Pair[],
  /** Head and rocker cover: rounded squares across the cylinder axis. */
  head: { lengthX: 0.19, widthZ: 0.2, corner: 0.05, base: 0.265, height: 0.1, bevel: 0.015 },
  rocker: { lengthX: 0.15, widthZ: 0.17, corner: 0.045, height: 0.04, bevel: 0.01 },
  /** Round air cleaner on the right side, centred over the V. */
  airCleaner: {
    center: [0, 0.28],
    profile: [
      [0, 0.02],
      [0.05, 0.02],
      [0.05, 0.13],
      [0.1, 0.135],
      [0.116, 0.145],
      [0.116, 0.19],
      [0.108, 0.205],
      [0.08, 0.214],
      [0, 0.215],
    ] satisfies readonly Pair[],
  },
  /** Pushrod tubes on the right side: from the cam cover to each head base. */
  pushrods: {
    radius: 0.011,
    camEnd: [0.06, 0.05, 0.1],
    /** Points in the cylinder frame: x across, distance along the axis, z. */
    headEnds: [
      [0.025, 0.262, 0.09],
      [-0.025, 0.262, 0.09],
    ] satisfies readonly Triple[],
    camSpread: 0.018,
  },
  /** Exhaust ports in the cylinder frame: [x across, along the axis, z]. */
  frontPort: [0.08, 0.31, 0.05],
  rearPort: [-0.02, 0.3, 0.1],
} as const;

export const EXHAUST_DIMENSIONS = {
  headerRadius: 0.022,
  /**
   * Header waypoints in bike space between the port and the muffler inlet.
   * Both run down the right side into stacked shotgun mufflers.
   */
  frontHeader: [
    [0.33, 0.56, 0.1],
    [0.335, 0.42, 0.16],
    [0.28, 0.26, 0.2],
    [0.12, 0.2, 0.225],
    [-0.08, 0.205, 0.235],
  ] satisfies readonly Triple[],
  rearHeader: [
    [-0.1, 0.55, 0.16],
    [-0.12, 0.44, 0.22],
    [-0.15, 0.345, 0.235],
  ] satisfies readonly Triple[],
  /** Mufflers: start, end (bike space) and lathe profile [radius, fraction of length]. */
  lowerMuffler: { from: [-0.16, 0.21, 0.235], to: [-0.8, 0.255, 0.235] },
  upperMuffler: { from: [-0.2, 0.35, 0.235], to: [-0.84, 0.395, 0.235] },
  mufflerProfile: [
    [0.0, 0.0],
    [0.024, 0.0],
    [0.04, 0.05],
    [0.046, 0.1],
    [0.046, 0.95],
    [0.042, 0.99],
    [0.03, 1.0],
    [0.0, 0.985],
  ] satisfies readonly Pair[],
} as const;

export const BRAKE_DIMENSIONS = {
  front: {
    outer: 0.15,
    inner: 0.065,
    offset: 0.113,
    caliperAngleDeg: 200,
  },
  rear: {
    outer: 0.146,
    inner: 0.07,
    offset: 0.13,
    caliperAngleDeg: -60,
  },
  discThickness: 0.005,
  caliper: { inner: 0.105, outer: 0.172, spanDeg: 44, depth: 0.05, bevel: 0.01 },
} as const;

export const FRAME_DIMENSIONS = {
  tubeRadius: 0.019,
  /** Steering head tube radius and inset from the clamps. */
  headTube: { radius: 0.032, inset: 0.02 },
  /** Single backbone under the tank, bike space. */
  backbone: [
    [0.41, 0.95, 0],
    [0.22, 0.87, 0],
    [-0.02, 0.8, 0],
    [-0.2, 0.755, 0],
  ] satisfies readonly Triple[],
  /** Right-hand paths; mirrored to the left by negating z. */
  seatRail: [
    [-0.2, 0.755, 0.03],
    [-0.3, 0.71, 0.1],
    [-0.45, 0.655, 0.14],
    [-0.65, 0.625, 0.172],
    [-0.86, 0.6, 0.172],
  ] satisfies readonly Triple[],
  seatPost: [
    [-0.26, 0.73, 0.11],
    [-0.34, 0.56, 0.13],
    [-0.39, 0.36, 0.14],
    [-0.4, 0.3, 0.14],
  ] satisfies readonly Triple[],
  downTube: [
    [0.49, 0.8, 0.03],
    [0.41, 0.62, 0.065],
    [0.34, 0.36, 0.065],
    [0.28, 0.17, 0.065],
    [0.16, 0.12, 0.065],
    [-0.16, 0.12, 0.065],
    [-0.34, 0.19, 0.075],
    [-0.4, 0.3, 0.1],
  ] satisfies readonly Triple[],
  /** Cross tube through the swingarm pivot. */
  pivotHalfLength: 0.2,
  pivotRadius: 0.026,
  swingarm: {
    halfSpacing: 0.16,
    pivotRadius: 0.045,
    axleRadius: 0.032,
    halfDepth: 0.0175,
    /** Cross brace in front of the tyre: x and radius. */
    braceX: -0.46,
    braceRadius: 0.024,
  },
  /** Mono shock under the seat: ends and lathe profile [radius, fraction]. */
  shock: {
    from: [-0.44, 0.38, 0],
    to: [-0.16, 0.6, 0],
    profile: [
      [0, 0],
      [0.022, 0],
      [0.022, 0.08],
      [0.034, 0.1],
      [0.034, 0.62],
      [0.024, 0.66],
      [0.024, 1],
      [0, 1],
    ] satisfies readonly Pair[],
  },
  /** Fender shells: angle range around the axle (degrees from +x towards +y). */
  rearFender: {
    gap: 0.025,
    fromDeg: 42,
    toDeg: 168,
    profile: [
      [0, -0.145],
      [0.018, -0.15],
      [0.042, -0.135],
      [0.056, -0.09],
      [0.062, 0],
      [0.056, 0.09],
      [0.042, 0.135],
      [0.018, 0.15],
      [0, 0.145],
    ] satisfies readonly Pair[],
    thickness: 0.005,
  },
  frontFender: {
    gap: 0.02,
    fromDeg: 48,
    toDeg: 122,
    profile: [
      [0, -0.125],
      [0.015, -0.13],
      [0.035, -0.118],
      [0.048, -0.075],
      [0.053, 0],
      [0.048, 0.075],
      [0.035, 0.118],
      [0.015, 0.13],
      [0, 0.125],
    ] satisfies readonly Pair[],
    thickness: 0.005,
  },
  /** Chin fairing in front of the crankcase: side profile and half width. */
  chinSpoiler: {
    circles: [
      [0.385, 0.5, 0.02],
      [0.33, 0.15, 0.035],
      [0.15, 0.125, 0.03],
      [0.2, 0.32, 0.02],
    ] satisfies readonly Circle[],
    halfDepth: 0.1,
    bevel: 0.025,
  },
  /** Forward-control foot pegs: peg centre, mount on the frame, peg lathe profile. */
  footpeg: {
    center: [0.42, 0.27, 0.3],
    mount: [0.34, 0.27, 0.075],
    mountRadius: 0.014,
    profile: [
      [0, -0.06],
      [0.016, -0.06],
      [0.021, -0.05],
      [0.021, 0.05],
      [0.016, 0.06],
      [0, 0.06],
    ] satisfies readonly Pair[],
  },
} as const;

/** Temporary stage-2 surfaces. Final materials land in stage 3. */
export const BIKE_MATERIAL_CONFIG = {
  matteBlack: { roughness: 0.62, metalness: 0.35 },
  glossBlack: { roughness: 0.18, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 },
  copper: { roughness: 0.3, metalness: 1 },
  rubber: { roughness: 0.88, metalness: 0 },
  lens: { roughness: 0.12, metalness: 0, emissiveIntensity: 0.12 },
} as const;
