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
  tankNose: { x: 0.36, y: 0.765 },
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

/** Tessellation. Budget: under 250k triangles for the whole bike (bike.test.ts checks it). */
export const BIKE_DETAIL = {
  /** Around the tyre; the body, rings and fenders use their own counts below. */
  wheelSegments: 96,
  wheelBodySegments: 72,
  /** Tyre section samples bead to bead (evenly spaced along the section). */
  tyreSamples: 72,
  profileSamples: 40,
  tubeRadial: 14,
  tubePerMetre: 60,
  latheSegments: 40,
  curveSegments: 8,
  bevelSegments: 2,
  loftLength: 72,
  loftAround: 56,
  circleSamples: 32,
  /** Arc samples per 90° of a fillet. */
  filletSegments: 6,
} as const;

/**
 * Procedural tyre tread (src/bike/textures.ts). Texture: one tread period around × the
 * whole section bead to bead. Groove polylines are in metres inside one period: x along
 * the rolling direction, y across the crown from the centre line (arc length).
 */
export const TREAD = {
  width: 128,
  height: 512,
  periods: 26,
  depth: 0.0035,
  grooves: [
    {
      points: [
        [0.0, 0.018],
        [0.012, 0.04],
        [0.026, 0.066],
        [0.04, 0.09],
        [0.05, 0.108],
      ] satisfies readonly Pair[],
      widths: [0.0012, 0.0032, 0.0042, 0.0034, 0.0014],
    },
    {
      points: [
        [0.034, 0.093],
        [0.041, 0.105],
        [0.046, 0.116],
      ] satisfies readonly Pair[],
      widths: [0.001, 0.0024, 0.0012],
    },
  ],
  /** Raised rim lines on the sidewalls, arc length from the centre line. */
  rimLines: [
    { at: 0.148, width: 0.0018, height: 0.0006 },
    { at: 0.162, width: 0.0012, height: 0.0004 },
  ],
  roughness: { surface: 0.64, recess: 0.92 },
} as const;

/** Pebbled leather grain for the seat: texture size, noise cells per tile, relief. */
export const LEATHER_GRAIN = {
  size: 256,
  cells: 24,
  depth: 0.0012,
  /** World size of one tile on the seat, metres. */
  tile: 0.09,
  roughness: { surface: 0.5, recess: 0.72 },
} as const;

/**
 * Low-profile tyre section (src/bike/tyre.ts), from the photo: short, nearly straight
 * sidewall with a rim protector rib, a tight dense shoulder and a flat crown arc.
 * Heights are above the rim bead seat, widths from the wheel centre plane.
 */
export const TYRE_SECTION = {
  /** Where the tyre leaves the rim flange. */
  bead: { halfWidth: 0.111, height: 0.014 },
  /** Rim protector rib low on the sidewall: outer edge and top. */
  protector: { halfWidth: 0.1185, height: 0.022, topHalfWidth: 0.1165, topHeight: 0.031 },
  /** Height of the widest point of the sidewall (section width from the tyre size). */
  maxWidthHeight: 0.046,
  /** Crown arc radius and the half width where the crown meets the shoulder. */
  crownRadius: 0.2,
  treadHalfWidth: 0.106,
  /** Fillet radii: protector edges, sidewall bulge and the shoulder (small = square). */
  protectorFillet: 0.003,
  sidewallFillet: 0.03,
  shoulderFillet: 0.014,
  crownSamples: 12,
} as const;

/**
 * Cast wheel from the photo: a flat gloss black face; round its edge a recessed slotted
 * band of three concentric gloss rings over copper radial inserts that show through the
 * slots; a thin gloss rim lip. Both faces alike. Radii in metres, z from the centre plane
 * (right face; mirrored for the left).
 */
export const WHEEL_DIMENSIONS = {
  /**
   * Right half of the wheel body from the rim flange (hidden in the tyre) to the axis,
   * [radius, z]. Runs inwards so the faces point out; mirrored for the left half.
   */
  bodyProfile: [
    [0.2286, 0.1],
    [0.239, 0.103],
    [0.2448, 0.108],
    [0.2452, 0.1125],
    [0.2415, 0.1158],
    [0.2345, 0.1162],
    [0.2262, 0.1135],
    [0.2236, 0.108],
    [0.2236, 0.058],
    [0.1692, 0.058],
    [0.1692, 0.095],
    [0.1672, 0.0995],
    [0.163, 0.1003],
    [0.074, 0.1003],
    [0.0712, 0.0985],
    [0.068, 0.0985],
    [0.0655, 0.1015],
    [0.056, 0.1075],
    [0.04, 0.1105],
    [0.026, 0.1112],
    [0.0215, 0.1095],
    [0.0215, 0.1],
    [0, 0.1],
  ] satisfies readonly Pair[],
  /**
   * Corner rounding per body profile corner (rim lip, band edges, the flat face edges, hub
   * cap); 0 for corners hidden inside the tyre or the band. Fillets keep the flat face
   * flat-shaded right up to its edges.
   */
  bodyFillets: [
    0, 0.0014, 0.0014, 0.0014, 0.0014, 0.0014, 0.0014, 0, 0, 0.0012, 0.0012, 0.002, 0.002, 0.0012,
    0.0012, 0.0012, 0, 0, 0, 0, 0,
  ],
  /** Concentric gloss rings of the slotted band: radii and z of the top face. */
  rings: [
    { inner: 0.1762, outer: 0.1822, top: 0.0955 },
    { inner: 0.1932, outer: 0.1992, top: 0.0945 },
    { inner: 0.2102, outer: 0.2162, top: 0.0935 },
  ],
  /** Ring section depth along z and its corner rounding. */
  ringDepth: 0.018,
  ringFillet: 0.0015,
  /** Copper radial inserts under the rings, seen through the slots. */
  inserts: {
    count: 16,
    /** Radial span, tangential width, top z and depth down to the band floor. */
    inner: 0.1692,
    outer: 0.2236,
    width: 0.016,
    top: 0.0918,
    depth: 0.03,
    bevel: 0.0016,
    /** Angular offset of the first insert, degrees. */
    phaseDeg: 0,
  },
  /** Rear belt pulley on the left face: tooth count, radii, z span. */
  pulley: {
    teeth: 66,
    root: 0.142,
    tip: 0.1495,
    inner: 0.084,
    from: -0.132,
    to: -0.104,
    /** Lightening windows between hub and teeth. */
    windows: 6,
    windowInner: 0.098,
    windowOuter: 0.128,
    windowSpanDeg: 38,
  },
} as const;

/**
 * Wide 49 mm fork from the photo: gloss black sliders with an axle lug, a short band of
 * black-chrome stanchion above the dust seals, gloss shrouds up through the clamps, sculpted
 * triple clamps. Leg heights are measured along the leg from the axle.
 */
export const FORK_DIMENSIONS = {
  /** Leg centre distance from the bike centre line. */
  legHalfSpacing: 0.175,
  /** Leg top above the upper clamp. */
  legTopAbove: 0.02,
  /** Slider [radius, height]: rounded bottom, body, chamfer into the dust seal. */
  sliderProfile: [
    [0, -0.052],
    [0.022, -0.05],
    [0.034, -0.038],
    [0.038, -0.018],
    [0.038, 0.322],
    [0.0365, 0.333],
    [0.031, 0.338],
    [0, 0.338],
  ] satisfies readonly Pair[],
  sealProfile: [
    [0, 0.336],
    [0.0315, 0.336],
    [0.0315, 0.35],
    [0.028, 0.354],
    [0, 0.354],
  ] satisfies readonly Pair[],
  stanchion: { radius: 0.0245, from: 0.35, to: 0.43 },
  /** Shroud from its bottom lip up through both clamps; top end is the leg top. */
  shroudProfile: [
    [0, 0.418],
    [0.028, 0.418],
    [0.042, 0.424],
    [0.0445, 0.436],
    [0.0445, 0.5],
  ] satisfies readonly Pair[],
  shroudRadius: 0.0445,
  capRadius: 0.026,
  /** Axle lug at the slider bottom: radius and length along the axle. */
  lug: { radius: 0.031, length: 0.084 },
  clamp: {
    /** Plate end radius around each leg and plate thickness. */
    endRadius: 0.064,
    stemRadius: 0.05,
    upperThickness: 0.035,
    lowerThickness: 0.05,
    bevel: 0.01,
  },
  axleRadius: 0.0125,
  /** Axle spacers from the hub cap to each slider, and the axle nut size. */
  spacerRadius: 0.021,
  hubFace: 0.111,
  axleNut: 0.034,
} as const;

/**
 * Pointed fat ape-hanger from the photo: a straight centre section in the riser clamp, a
 * tight bend up, fat uprights leaning out and back, then a sharp pointed corner into the
 * near-horizontal grip sections. Bends are filleted with small radii so the corners stay
 * sharp. Origin: top of the upper fork clamp on the steering axis; bike axes.
 */
export const HANDLEBAR_DIMENSIONS = {
  /** Risers on the upper clamp and the clamp block on top of them. */
  riser: { halfSpacing: 0.05, height: 0.05, radius: 0.02 },
  clamp: { width: 0.15, depth: 0.05, height: 0.042, corner: 0.012, bevel: 0.006 },
  /** Bar corners for the right half, from the centre, relative to the clamp centre. */
  barCorners: [
    [0, 0, 0],
    [0, 0, 0.19],
    [-0.045, 0.315, 0.232],
    [-0.245, 0.245, 0.492],
  ] satisfies readonly Triple[],
  /** Fillet radius at the bottom bend and at the pointed top corner. */
  bendRadii: [0.032, 0.016],
  /** Bar radius by distance from the centre: centre, bottom bend, below the top, after it. */
  radii: { center: 0.0175, upright: 0.0195, belowTop: 0.0162, grip: 0.0127 },
  /** Grip covers the last part of the bar: ribbed rubber, flange and bar-end cap. */
  grip: {
    length: 0.13,
    radius: 0.0175,
    ribs: 14,
    ribDepth: 0.0012,
    flangeRadius: 0.024,
    endRadius: 0.0195,
  },
  /** Switch housing inboard of the grip: length, radii (oval) and button size. */
  switchHousing: { length: 0.058, radius: 0.029, radiusB: 0.024 },
  /** Lever perch clamp just inboard of the switch housing. */
  perch: { length: 0.03, radius: 0.023 },
  /** Front brake master cylinder reservoir on the right perch: size and lid. */
  reservoir: { width: 0.056, depth: 0.04, height: 0.026, corner: 0.008, lift: 0.024 },
  /**
   * Lever blade, from the pivot ahead of the perch out along the grip, offsets in bike axes
   * (x forward, y up, z outward) from the perch centre.
   */
  lever: {
    radius: 0.0055,
    flat: 0.0105,
    path: [
      [0.045, 0.004, 0.012],
      [0.07, -0.004, 0.05],
      [0.068, -0.008, 0.12],
      [0.056, -0.008, 0.175],
    ] satisfies readonly Triple[],
    pivotRadius: 0.011,
  },
  mirror: {
    stalkRadius: 0.0058,
    /** Stalk from the perch top down and slightly out; the head stays inside the grip end. */
    stalk: [
      [0.012, 0.022, 0.0],
      [0.02, -0.025, 0.02],
      [0.03, -0.1, 0.042],
      [0.035, -0.15, 0.052],
    ] satisfies readonly Triple[],
    /** Teardrop oval head: length outwards, height, thickness; narrower at the inner end. */
    length: 0.135,
    height: 0.068,
    thickness: 0.026,
    innerTaper: 0.55,
    /** Positive drops the outer end. */
    tiltDeg: 4,
  },
  /** Brake line and clutch cable from the perches down to the steering head. */
  cable: { radius: 0.0045 },
} as const;

export const HEADLIGHT_DIMENSIONS = {
  /**
   * Nacelle from the photo: a shield outline (flat wide top, sides closing into a rounded
   * bottom) with a visor (the top of the lip leans forward), widening backwards around the
   * fork legs. Sections front to back: x, half width, top and bottom heights from the lens
   * axis. Origin: lens centre, +x forward.
   */
  nacelle: {
    sections: [
      { x: 0.032, halfWidth: 0.128, top: 0.118, bottom: 0.128 },
      { x: 0.024, halfWidth: 0.136, top: 0.125, bottom: 0.136 },
      { x: -0.03, halfWidth: 0.152, top: 0.131, bottom: 0.146 },
      { x: -0.1, halfWidth: 0.182, top: 0.132, bottom: 0.153 },
      { x: -0.15, halfWidth: 0.205, top: 0.128, bottom: 0.152 },
    ],
    topExponent: 5,
    bottomExponent: 2.3,
    /** Narrows the lower half towards the rounded bottom. */
    bottomTaper: 0.34,
    /** Forward lean of the lip per metre of height (visor). */
    slant: 0.2,
    samples: 72,
    /** Front plate around the lamp opening. */
    plateDepth: 0.014,
    plateBevel: 0.004,
    openingRadius: 0.0985,
  },
  /** 7 in LED lamp, lathe profiles [radius, x] in the lamp frame (axis +x). */
  bezelProfile: [
    [0.0905, -0.008],
    [0.1, -0.008],
    [0.1025, 0.001],
    [0.1, 0.009],
    [0.094, 0.0125],
    [0.0905, 0.009],
    [0.0905, -0.008],
  ] satisfies readonly Pair[],
  lensProfile: [
    [0.0912, 0.006],
    [0.075, 0.0145],
    [0.05, 0.0205],
    [0.025, 0.0232],
    [0, 0.024],
  ] satisfies readonly Pair[],
  reflectorProfile: [
    [0.0905, 0.004],
    [0.084, -0.012],
    [0.068, -0.03],
    [0.04, -0.042],
    [0, -0.046],
  ] satisfies readonly Pair[],
  /** Two stacked projector modules: centre height, ring and lens radius. */
  projectors: [
    { y: 0.037, radius: 0.03 },
    { y: -0.034, radius: 0.034 },
  ],
} as const;

export const TANK_DIMENSIONS = {
  /**
   * Teardrop tank from the photo, 0.63 m long, nose at the origin: tall blunt nose, the top
   * line falling to the seat, a deep rounded underside and a tapered tail.
   */
  stations: [
    { x: 0, halfWidth: 0.07, top: 0.16, waist: 0.085, bottom: 0.025 },
    { x: -0.03, halfWidth: 0.14, top: 0.205, waist: 0.09, bottom: -0.012 },
    { x: -0.085, halfWidth: 0.172, top: 0.222, waist: 0.09, bottom: -0.03 },
    { x: -0.17, halfWidth: 0.187, top: 0.225, waist: 0.085, bottom: -0.038 },
    { x: -0.28, halfWidth: 0.184, top: 0.212, waist: 0.078, bottom: -0.04 },
    { x: -0.39, halfWidth: 0.168, top: 0.188, waist: 0.07, bottom: -0.036 },
    { x: -0.49, halfWidth: 0.138, top: 0.158, waist: 0.06, bottom: -0.026 },
    { x: -0.57, halfWidth: 0.098, top: 0.126, waist: 0.05, bottom: -0.012 },
    { x: -0.625, halfWidth: 0.05, top: 0.095, waist: 0.045, bottom: 0.008 },
  ] satisfies readonly LoftStation[],
  /** Superellipse exponents: higher is boxier. */
  topExponent: 2.6,
  bottomExponent: 3.4,
  /** Frame tunnel raised into the underside at the centre line. */
  tunnelDepth: 0.05,
  /**
   * Copper crescent inlaid in each flank behind the nose, as in the photo: keys are
   * [length fraction, section angle in degrees], top end first. Width swells to the middle.
   */
  stripe: {
    keys: [
      [0.52, 80],
      [0.42, 70],
      [0.33, 48],
      [0.285, 20],
      [0.28, -5],
      [0.3, -26],
      [0.345, -42],
      [0.4, -50],
    ] satisfies readonly Pair[],
    samples: 72,
    maxHalfWidth: 0.0058,
    endHalfWidth: 0.0003,
    height: 0.0011,
  },
  /** Filler cap: lathe profile [radius, height] and its position along the top. */
  cap: {
    at: 0.2,
    profile: [
      [0, -0.004],
      [0.04, -0.004],
      [0.041, 0.003],
      [0.037, 0.009],
      [0.03, 0.012],
      [0.012, 0.0125],
      [0.012, 0.016],
      [0, 0.016],
    ] satisfies readonly Pair[],
  },
  /** Console along the top centre: length fractions, half widths front/rear, height. */
  console: {
    from: 0.27,
    to: 0.93,
    frontHalfWidth: 0.056,
    rearHalfWidth: 0.034,
    height: 0.011,
    samples: 40,
  },
  /** Round gauge on the console: position, bezel and face. */
  gauge: {
    at: 0.34,
    bezelProfile: [
      [0.036, 0],
      [0.046, 0],
      [0.047, 0.008],
      [0.044, 0.013],
      [0.037, 0.011],
      [0.036, 0],
    ] satisfies readonly Pair[],
    faceRadius: 0.037,
    glassHeight: 0.01,
  },
} as const;

export const SEAT_DIMENSIONS = {
  /** Solo seat from the photo. Origin is the lowest point of the seat top. */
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
  /**
   * Raised centre panel: length fractions and half-angle from the top (degrees) of the
   * section it covers, its height and the soft edge (fraction of the panel).
   */
  panel: { from: 0.16, to: 0.84, halfAngleDeg: 42, height: 0.006, edge: 0.18, steps: [40, 18] },
  /** Piping along the top edges: section angle from the right waist, size. */
  welt: { angleDeg: 22, from: 0.06, to: 0.94, halfWidth: 0.0034, height: 0.0036, samples: 64 },
  /** Stitches round the panel: spacing, size and offset outside the panel edge. */
  stitch: { spacing: 0.0085, length: 0.0055, radius: 0.0011, offsetDeg: 4, lift: 0.0004 },
} as const;

/**
 * Black 45° V-twin from the photo. Positions are relative to the crankshaft centre; the
 * cylinder frame is x across the bore, y along the bore axis, z across the bike.
 */
export const ENGINE_DIMENSIONS = {
  /** V angle between the cylinders, degrees. */
  vAngleDeg: 45,
  /** Edge rounding of the cast cases. */
  slabBevel: 0.014,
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
  /** Transmission side cover on the right. */
  transmissionCover: {
    circles: [
      [-0.25, 0.02, 0.055],
      [-0.33, 0.03, 0.045],
      [-0.27, -0.06, 0.04],
    ] satisfies readonly Circle[],
    centerZ: 0.1,
    halfDepth: 0.012,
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
  /** Round covers: [x, y] centre, lathe profile [radius, z outwards from the case]. */
  derby: {
    center: [-0.27, 0.04],
    z: -0.175,
    profile: [
      [0, 0.012],
      [0.03, 0.012],
      [0.036, 0.01],
      [0.04, 0.007],
      [0.058, 0.007],
      [0.06, 0.004],
      [0.072, 0.004],
      [0.075, 0],
    ] satisfies readonly Pair[],
  },
  camCover: {
    center: [0.045, -0.02],
    z: 0.1,
    profile: [
      [0, 0.03],
      [0.02, 0.03],
      [0.024, 0.027],
      [0.032, 0.027],
      [0.034, 0.024],
      [0.05, 0.022],
      [0.052, 0.019],
      [0.066, 0.016],
      [0.075, 0.008],
      [0.078, 0],
    ] satisfies readonly Pair[],
    /** Copper accent ring on the cover face: radii and height. */
    accent: { inner: 0.034, outer: 0.0375, z: 0.026 },
    bolts: { count: 6, radius: 0.064, size: 0.012 },
  },
  /** Cylinder barrel core along its axis, [radius, distance from the crank]. */
  barrelProfile: [
    [0.062, 0.1],
    [0.07, 0.11],
    [0.07, 0.27],
    [0.065, 0.275],
  ] satisfies readonly Pair[],
  /**
   * Cooling fins, one instanced draw: barrel fins from `from` to `to` along the axis,
   * sizes across x and z growing towards the head; then larger head fins.
   */
  fins: {
    thickness: 0.0034,
    corner: 0.24,
    barrel: { from: 0.122, to: 0.262, count: 14, x: [0.148, 0.168], z: [0.15, 0.164] },
    head: { from: 0.28, to: 0.34, count: 6, x: [0.19, 0.18], z: [0.2, 0.19] },
  },
  /** Cylinder head core and rocker box: rounded blocks across the axis. */
  head: { lengthX: 0.16, widthZ: 0.18, corner: 0.045, base: 0.27, height: 0.09, bevel: 0.012 },
  rocker: { lengthX: 0.176, widthZ: 0.196, corner: 0.05, base: 0.355, height: 0.05, bevel: 0.016 },
  /** Copper strip round the bottom edge of each rocker box. */
  rockerAccent: { inset: 0.004, width: 0.006, height: 0.007 },
  /** Round air cleaner on the right side, centred over the V: stadium outline. */
  airCleaner: {
    center: [0.0, 0.29],
    halfWidth: 0.112,
    halfHeight: 0.085,
    exponent: 3.2,
    /** z of the backplate, element and cover. */
    backZ: 0.115,
    backDepth: 0.012,
    elementDepth: 0.06,
    pleats: 84,
    pleatDepth: 0.008,
    coverDepth: 0.022,
    coverBevel: 0.01,
    trimWidth: 0.006,
  },
  /** Pushrod tubes on the right side: from the cam cover to each head base. */
  pushrods: {
    radius: 0.0105,
    collarRadius: 0.0135,
    camEnd: [0.06, 0.05, 0.098],
    /** Points in the cylinder frame: x across, distance along the axis, z. */
    headEnds: [
      [0.028, 0.27, 0.098],
      [-0.012, 0.27, 0.098],
    ] satisfies readonly Triple[],
    camSpread: 0.02,
  },
  /** Oil filter canister at the front of the crankcase. */
  oilFilter: { at: [0.13, -0.075, 0.05], axis: [1, -0.35, 0.25], radius: 0.037, length: 0.085 },
  /** Belt final drive on the left: transmission sprocket centre and the belt section. */
  belt: {
    sprocket: [-0.31, -0.02],
    sprocketRadius: 0.044,
    z: -0.118,
    halfWidth: 0.014,
    halfThickness: 0.0035,
  },
  /** Exhaust ports in the cylinder frame: [x across, along the axis, z]. */
  frontPort: [0.08, 0.31, 0.05],
  rearPort: [-0.02, 0.3, 0.1],
} as const;

/**
 * 2-into-2 matte black exhaust on the right, from the photo: both headers sweep down and
 * back under heat shields into two stacked shotgun mufflers that end at the rear axle.
 * Bike space.
 */
export const EXHAUST_DIMENSIONS = {
  headerRadius: 0.0225,
  /** Header waypoints between the port and the muffler inlet. */
  frontHeader: [
    [0.3, 0.56, 0.1],
    [0.328, 0.44, 0.165],
    [0.292, 0.285, 0.205],
    [0.17, 0.2, 0.226],
    [0.0, 0.192, 0.234],
    [-0.13, 0.212, 0.236],
  ] satisfies readonly Triple[],
  rearHeader: [
    [-0.1, 0.56, 0.16],
    [-0.13, 0.452, 0.216],
    [-0.172, 0.38, 0.235],
  ] satisfies readonly Triple[],
  /** Heat shields over the visible runs: length fractions of each header and radius. */
  shield: {
    radius: 0.0315,
    front: [0.2, 0.93],
    rear: [0.3, 0.9],
    clampRadius: 0.0338,
    clampLength: 0.014,
  },
  /** Port flanges: radius and thickness. */
  flange: { radius: 0.034, thickness: 0.012 },
  /** Mufflers: start (inlet) and end in bike space. */
  lowerMuffler: { from: [-0.19, 0.224, 0.236], to: [-0.87, 0.268, 0.236] },
  upperMuffler: { from: [-0.235, 0.356, 0.236], to: [-0.905, 0.4, 0.236] },
  /**
   * Muffler lathe profile [radius, metres from the inlet]; the end is measured back from
   * the outlet: inlet cone, body, chamfered lip, recessed end cap, tailpipe.
   */
  muffler: {
    inlet: [
      [0, 0],
      [0.0235, 0],
      [0.026, 0.02],
      [0.043, 0.105],
      [0.0465, 0.13],
    ] satisfies readonly Pair[],
    outlet: [
      [0.0465, -0.018],
      [0.0442, -0.006],
      [0.0405, 0],
      [0.0375, -0.004],
      [0.0375, -0.011],
      [0.0235, -0.011],
      [0.0225, -0.04],
      [0, -0.04],
    ] satisfies readonly Pair[],
  },
  /** Bracket tying both mufflers to the frame near the rear axle. */
  bracket: { at: -0.66, width: 0.03, thickness: 0.006 },
} as const;

/**
 * Floating perforated discs with 4-piston calipers. The front disc is on the left, as the
 * photo shows a clean right face; the rear disc is on the right. `offset` is the z of the
 * disc centre plane from the wheel centre.
 */
export const BRAKE_DIMENSIONS = {
  front: { outer: 0.15, inner: 0.104, offset: -0.1225, caliperAngleDeg: 200 },
  rear: { outer: 0.146, inner: 0.102, offset: 0.1225, caliperAngleDeg: -58 },
  discThickness: 0.005,
  /** Perforation rows: radius, hole count, hole radius, angular phase (fraction of pitch). */
  holes: [
    { radius: 0.116, count: 24, size: 0.0034, phase: 0 },
    { radius: 0.126, count: 24, size: 0.0034, phase: 0.5 },
    { radius: 0.136, count: 24, size: 0.0034, phase: 0 },
  ],
  /** Carrier (spider) between hub and rotor: spokes, windows, hub bore, thickness. */
  carrier: {
    spokes: 5,
    hubRadius: 0.06,
    windowInner: 0.066,
    windowOuter: 0.096,
    spokeDeg: 20,
    bore: 0.024,
    thickness: 0.006,
  },
  /** Floating bobbins joining rotor and carrier. */
  bobbins: { count: 10, radius: 0.105, size: 0.0115 },
  /** Caliper halves either side of the disc and the bridge over its edge. */
  caliper: {
    inner: 0.098,
    outer: 0.162,
    spanDeg: 46,
    outerDepth: 0.022,
    innerDepth: 0.0135,
    gap: 0.0035,
    bevel: 0.006,
    bridge: 0.012,
  },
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
  /**
   * Fenders from the photo. The section is the tyre section offset outwards by `gap`, cut
   * `drop` below the crown, so the fender hugs the tyre. Angles around the axle in degrees
   * from +x towards +y. The rear tail kicks up: the radius grows by `kick` over the last
   * `kickDeg` of the arc.
   */
  frontFender: {
    gap: 0.013,
    thickness: 0.004,
    drop: 0.052,
    fromDeg: 70,
    toDeg: 138,
    steps: 40,
    kick: 0,
    kickDeg: 1,
  },
  rearFender: {
    gap: 0.016,
    thickness: 0.0045,
    drop: 0.08,
    fromDeg: 34,
    toDeg: 148,
    steps: 64,
    kick: 0.034,
    kickDeg: 30,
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
    /**
     * Vent slots on each flank, parallel to the leaning front edge as in the photo:
     * slot centres [x, y], length, width, lean (degrees from horizontal), slats per slot.
     */
    vents: {
      centers: [
        [0.312, 0.31],
        [0.272, 0.3],
        [0.232, 0.29],
      ] satisfies readonly Pair[],
      length: 0.2,
      width: 0.018,
      leanDeg: 81,
      frame: 0.0045,
      slats: 7,
    },
  },
  /** Gloss side covers under the seat with a copper stripe along the lower edge. */
  sideCover: {
    outline: [
      [-0.48, 0.44],
      [-0.2, 0.455],
      [-0.175, 0.6],
      [-0.4, 0.635],
      [-0.5, 0.56],
    ] satisfies readonly Pair[],
    corner: 0.035,
    z: 0.142,
    thickness: 0.016,
    bevel: 0.006,
    stripe: { from: [-0.46, 0.462], to: [-0.205, 0.474], radius: 0.0032 },
    bolts: [
      [-0.45, 0.6],
      [-0.215, 0.585],
    ] satisfies readonly Pair[],
  },
  /** Rear fender struts on both sides: side outline circles, z of the plate, thickness. */
  fenderStrut: {
    circles: [
      [-0.585, 0.615, 0.028],
      [-0.665, 0.545, 0.024],
      [-0.75, 0.6, 0.02],
    ] satisfies readonly Circle[],
    z: 0.15,
    thickness: 0.009,
    bolts: [
      [-0.585, 0.615],
      [-0.665, 0.545],
      [-0.75, 0.6],
    ] satisfies readonly Pair[],
  },
  /** Forward controls: peg centre, mount on the frame, peg lathe profile, rubber pads. */
  footpeg: {
    center: [0.42, 0.27, 0.3],
    mount: [0.34, 0.27, 0.075],
    mountRadius: 0.014,
    profile: [
      [0, -0.07],
      [0.014, -0.07],
      [0.019, -0.062],
      [0.019, 0.062],
      [0.015, 0.07],
      [0, 0.07],
    ] satisfies readonly Pair[],
    /** Rubber rings along the peg: count, radius, width. */
    pads: { count: 5, radius: 0.0215, width: 0.012, span: 0.1 },
    /** Brake pedal (right) and shifter (left): lever from the mount pivot to the pad. */
    pedal: [
      [0.34, 0.27, 0.2],
      [0.39, 0.31, 0.215],
      [0.45, 0.35, 0.225],
    ] satisfies readonly Triple[],
    shifter: [
      [0.34, 0.27, -0.2],
      [0.38, 0.33, -0.215],
      [0.43, 0.37, -0.225],
    ] satisfies readonly Triple[],
    leverRadius: 0.008,
    padRadius: 0.018,
    padLength: 0.06,
  },
} as const;

/**
 * Surface library (MeshPhysicalMaterial), BRIEF section 2. Colours come from tokens.css;
 * src/bike/materials.ts maps each surface to its token.
 */
export const BIKE_MATERIAL_CONFIG = {
  /** Gloss black lacquer under a clear coat: tank, fenders, nacelle, covers, wheel faces. */
  paint: { roughness: 0.34, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 },
  /** Gloss black powder coat: frame, swingarm, clamps, engine covers. */
  gloss: { roughness: 0.2, metalness: 0.35, clearcoat: 0.6, clearcoatRoughness: 0.1 },
  /** Satin black cast metal: cylinders, fins, crankcase. */
  satin: { roughness: 0.4, metalness: 0.6 },
  /** Matte black ceramic coat: exhaust, heat shields, brackets. */
  matte: { roughness: 0.62, metalness: 0, specularIntensity: 0.6 },
  /** Black chrome: fork tubes, axle nuts, bolts, levers, mirror backs. */
  darkChrome: { roughness: 0.09, metalness: 1 },
  /** Polished copper: wheel inserts, pin stripes, pushrod tubes, accents. */
  copper: { roughness: 0.3, metalness: 1 },
  /** Brake disc steel, lightly brushed. */
  steel: { roughness: 0.3, metalness: 1 },
  /** Tyre rubber; roughness comes from the tread map (G channel). */
  rubber: { roughness: 1, metalness: 0, normalScale: 1, aoMapIntensity: 1 },
  /** Grips, peg pads, hoses. */
  grip: { roughness: 0.78, metalness: 0 },
  /** Seat leather with a soft sheen and grain. */
  leather: {
    roughness: 1,
    metalness: 0,
    sheen: 0.7,
    sheenRoughness: 0.5,
    clearcoat: 0.15,
    clearcoatRoughness: 0.45,
    normalScale: 0.6,
  },
  /** Headlight cover glass, drawn additively so only its reflections show. */
  glass: { roughness: 0.02, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.01 },
  /** Polished headlight reflector. */
  reflector: { roughness: 0.12, metalness: 1 },
  /** LED emitters; stage 4 animates the flash from this level. */
  led: { roughness: 0.3, metalness: 0, emissiveIntensity: 2.4 },
} as const;

/**
 * How strongly each surface mirrors the studio environment. The bike materials get the
 * environment map directly, so these per-surface levels apply (three.js ignores
 * envMapIntensity for materials lit only through scene.environment).
 */
export const BIKE_REFLECTIONS = {
  paint: 1,
  gloss: 1,
  satin: 0.75,
  matte: 0.3,
  darkChrome: 1,
  copper: 1.1,
  steel: 0.9,
  rubber: 0.55,
  grip: 0.4,
  leather: 0.55,
  glass: 1,
  reflector: 1,
  led: 0,
} as const;
