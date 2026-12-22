/**
 * Vanta Cruiser geometry, stage 2 (silhouette). Metres, real scale.
 *
 * Bike space: origin on the ground halfway between the axles, +x forward, +y up,
 * +z to the rider's right (the exhaust side). Part modules read their dimensions from
 * here; group positions and explode vectors live in src/bike/assembly.ts.
 *
 * Reference values: big-twin cruiser class with a hidden-shock frame, 240/40 R18 tyres
 * front and rear, 1665 mm wheelbase, 30° rake, 132 mm trail, 660 mm seat height.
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
  /** Superellipse exponent of the top half here; the loft's own (`topExponent`) by default. */
  crown?: number;
  /**
   * Width of the underside as a share of the half width (1, the default, keeps the sides
   * straight down): below the waist the sides step in to a narrower pan.
   */
  pan?: number;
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
  seatHeight: 0.66,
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

/** Tessellation. Budget: up to 700k triangles for the whole bike (BRIEF 7.1; bike.test.ts). */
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

/** Fine pebbled leather grain for the seat: texture size, noise cells per tile, relief. */
export const LEATHER_GRAIN = {
  size: 256,
  cells: 40,
  depth: 0.0005,
  /** World size of one tile on the seat, metres (about 1.5 mm per pebble). */
  tile: 0.06,
  roughness: { surface: 0.58, recess: 0.74 },
} as const;

/**
 * Sand-cast grain on the engine metal (satin): fine relief and a little roughness
 * variation, tileable. `repeat` is tiles per UV unit (metres on extruded cases; lathe and
 * fin UVs run 0..1, where it gives a grain of a few millimetres too).
 */
export const CAST_GRAIN = {
  size: 128,
  cells: 32,
  depth: 0.00025,
  repeat: 40,
  roughness: { surface: 0.14, recess: 0.26 },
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
  /**
   * Rear belt pulley on the left face: tooth count, radii, z span. One turn of the pulley
   * holds one belt tooth per pulley tooth, so the count fits the belt's pitch
   * (ENGINE_DIMENSIONS.belt.teeth; checked in src/bike/bike.test.ts).
   */
  pulley: {
    teeth: 69,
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
    /** Hub bolts on the outer face, between the bore and the windows. */
    bolts: { count: 5, radius: 0.091, size: 0.012 },
  },
} as const;

/**
 * Machined detail of the front wheel (session 30), so that its flat face reads as metal and
 * not as a plain plate: a bright-cut steel lip round the face edge with a groove inside it,
 * the dark machined face (BIKE_MATERIAL_CONFIG.billet) with a V-groove round the hub, a
 * raised hub flange with lightening holes and socket-head bolts, a turned centre boss round
 * the bore, and low cast ribs running out from the hub on the right face. The left face, the
 * brake side, carries no ribs: the caliper's inner half runs 2.7 mm off it
 * (BRAKE_DIMENSIONS.caliper). The rear wheel keeps the plain face of WHEEL_DIMENSIONS. Radii
 * in metres, z from the centre plane (right face; mirrored for the left).
 */
export const WHEEL_FACE_DETAIL = {
  /**
   * The body from the outer rim to the band wall, the first points of
   * WHEEL_DIMENSIONS.bodyProfile; the profiles below take over from its last point.
   */
  rimPoints: 11,
  /**
   * Right face from the band wall to the axis, [radius, z], running inwards in three runs
   * that meet end to end: the lip (bright-cut chamfer, land, groove), the face
   * (flat, then the V-groove round the hub) and the hub (the floor under the flange, the
   * boss, the bore with the hub seal's seat at z 0.1, AXLE_DIMENSIONS.hubSeal).
   */
  lip: [
    [0.1692, 0.095],
    [0.1692, 0.0982],
    [0.1671, 0.1003],
    [0.1586, 0.1003],
    [0.1573, 0.099],
    [0.1546, 0.099],
  ] satisfies readonly Pair[],
  face: [
    [0.1546, 0.099],
    [0.1533, 0.1003],
    [0.0802, 0.1003],
    [0.0788, 0.0989],
    [0.0768, 0.0989],
  ] satisfies readonly Pair[],
  hub: [
    [0.0768, 0.0989],
    [0.0754, 0.1003],
    [0.0372, 0.1003],
    [0.0372, 0.1088],
    [0.0348, 0.1112],
    [0.0234, 0.1112],
    [0.0215, 0.1093],
    [0.0215, 0.1],
    [0, 0.1],
  ] satisfies readonly Pair[],
  /** Corner rounding per interior corner of each run: thin bright lines on every edge. */
  lipFillets: [0.0005, 0.0005, 0.0004, 0.0003],
  faceFillets: [0.0003, 0.0004, 0.0003],
  hubFillets: [0.0003, 0.0004, 0, 0.0005, 0.0004, 0.0004, 0.0003],
  /**
   * Hub flange round the boss: an annulus standing on the hub floor, its top edges chamfered,
   * with lightening holes and socket-head bolts on one circle, alternating.
   */
  flange: {
    inner: 0.0372,
    outer: 0.0722,
    from: 0.1003,
    to: 0.1061,
    bevel: 0.0008,
    /** Count, circle radius and hole radius. */
    holes: { count: 6, radius: 0.0545, size: 0.0055 },
    /** Count, circle radius and the bolt head across. */
    bolts: { count: 6, radius: 0.0545, size: 0.0112 },
    /** Angle of the first hole, degrees; the bolts sit halfway between the holes. */
    phaseDeg: 0,
  },
  /**
   * Low cast ribs from the hub out to the lip groove on the right face (castRib), each in
   * line with every second copper insert of the band.
   */
  ribs: {
    count: 8,
    phaseDeg: 0,
    from: 0.0815,
    to: 0.1505,
    height: 0.0034,
    width: 0.012,
    top: 0.005,
    bevel: 0.0009,
    runout: 0.011,
    tip: 0.55,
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
    /**
     * Lower clamp edges, same outline and thickness: a small round on top and a deep
     * quarter-ellipse round underneath, 50 mm in from the wall and 40 mm up it, so the front
     * and both ends read as one smooth bull nose. From the low hero camera the gloss then
     * runs the studio strips and the fill light along it; a flat underside and front wall
     * mirrored only the even glow of the floor and the dark side of the room.
     */
    lowerRound: { top: 0.01, bottom: { inset: 0.05, rise: 0.04 }, segments: 10 },
  },
  axleRadius: 0.0125,
  /** Axle spacers from the hub cap to each slider, and the axle nut size. */
  spacerRadius: 0.021,
  hubFace: 0.111,
  axleNut: 0.034,
  /** Steering stem nut on top of the upper clamp. */
  stemNut: { radius: 0.018, height: 0.012, chamfer: 0.002 },
} as const;

/** Rear axle and hub details (the front axle sizes are in FORK_DIMENSIONS). */
export const AXLE_DIMENSIONS = {
  rear: { radius: 0.0125, halfLength: 0.205, spacerRadius: 0.021, nut: 0.034 },
  /** Snail-cam axle adjusters on the outer faces of the swingarm ends: [radius, z]. */
  adjuster: {
    thickness: 0.006,
    profile: [
      [0.014, 0],
      [0.03, 0],
      [0.03, 0.0045],
      [0.028, 0.006],
      [0.014, 0.006],
    ] satisfies readonly Pair[],
  },
  /** Sealed hub bearings in the hub recess of each wheel face. */
  hubSeal: { inner: 0.0128, outer: 0.0212, depth: 0.0035, face: 0.1 },
} as const;

/**
 * Pointed ape-hanger from the photo, a fat 2 in tube that tapers to 1 in where something is
 * clamped to it: a straight base section in two riser clamps, uprights bowed back, and the
 * grip sections. The base meets the uprights and the uprights meet the grip sections in sharp
 * welded points (mitres, no arc). The shape was solved from the edges of the bar in the photo
 * (docs/decisions.md, session 31h). Origin: top of the upper fork clamp on the steering axis.
 */
export const HANDLEBAR_DIMENSIONS = {
  /**
   * Two turned risers, square to the raked upper clamp, each with a split round clamp on top
   * that holds the thin middle of the bar. Heights from the clamp plate along the steering
   * axis; the bar's axis is `height` up.
   */
  riser: {
    halfSpacing: 0.055,
    /** Foot of the post ahead of the steering axis. */
    forward: 0.0355,
    height: 0.0615,
    /** Post [radius, height]: a flared foot, a waist and a wider seat for the clamp. */
    post: [
      [0, 0],
      [0.02, 0],
      [0.02, 0.004],
      [0.016, 0.014],
      [0.0155, 0.028],
      [0.0175, 0.042],
      [0.0175, 0.05],
      [0, 0.05],
    ] satisfies readonly Pair[],
    /** Round clamp: outer radius, width along the bar, chamfer and the split between halves. */
    clamp: { radius: 0.0195, width: 0.04, chamfer: 0.002, split: 0.0016 },
    /** Bolt ears fore and aft: reach from the axis, half height, width along the bar. */
    ear: { from: 0.012, to: 0.029, half: 0.0065, width: 0.024, corner: 0.003, bevel: 0.0012 },
    bolt: { at: 0.0243, size: 0.0095 },
  },
  bar: {
    /** Corners of the right half, relative to the bar's middle between the clamps. */
    bottom: [0, 0, 0.195] satisfies Triple,
    top: [-0.061, 0.3, 0.23] satisfies Triple,
    /** Gentle bend outboard of the top corner, where the bar levels out to the grip. */
    knee: [-0.073, 0.274, 0.298] satisfies Triple,
    /** Outer face of the grip. */
    end: [-0.17, 0.204, 0.6] satisfies Triple,
    /** Control point of the bowed upright, off the middle of its chord, and the bow's radius. */
    bow: [-0.024, 0, -0.003] satisfies Triple,
    bowRadius: 0.65,
    kneeRadius: 0.2,
    /** 2 in uprights and corners, 1 in under the clamps and the controls. */
    radius: INCH,
    thinRadius: INCH / 2,
    /** Base section: full size outboard of `from`, `radius` at `to`, then a short shoulder. */
    baseTaper: { from: 0.15, to: 0.079, radius: 0.0185, shoulder: 0.0025 },
    /** Grip section: distances along it from the top corner. */
    gripTaper: { from: 0.072, to: 0.172 },
    radial: 32,
    /** Open tube end inside the grip: short of the grip's face, wall and bore depth. */
    tubeEnd: { inset: 0.006, wall: 0.003, depth: 0.03 },
  },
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
  /** Lever perch clamp just inboard of the switch housing: a band round the 1 in tube. */
  perch: { length: 0.034, radius: 0.023 },
  /** Hole for the 1 in tube through the grips, the switch housings and the perches: radius. */
  controlBore: 0.013,
  /**
   * Front brake master cylinder reservoir on the right perch: size, height of its middle over
   * the bar's axis and offset inboard, clear of the switch housing.
   */
  reservoir: {
    width: 0.068,
    depth: 0.044,
    height: 0.03,
    corner: 0.008,
    lift: 0.035,
    inboard: 0.019,
  },
  /** Master cylinder under the reservoir, ahead of the bar: middle [x, y], reach along it. */
  masterCylinder: { at: [0.031, 0.009] satisfies Pair, radius: 0.013, from: -0.047, to: 0.002 },
  /**
   * Lever blade, from the pivot ahead of the perch out along the grip, in the controls frame
   * (x forward, y up, z outward along the bar) from the perch centre; the pivot turns between
   * the two lugs of a bracket on the perch.
   */
  lever: {
    radius: 0.0055,
    flat: 0.0105,
    path: [
      [0.045, 0, 0.012],
      [0.07, 0, 0.05],
      [0.068, 0.002, 0.12],
      [0.056, 0.004, 0.175],
    ] satisfies readonly Triple[],
    pivotRadius: 0.009,
    bracket: {
      root: 0.024,
      rootRadius: 0.012,
      webRadius: 0.0085,
      lugRadius: 0.0125,
      lug: 0.0055,
      gap: 0.001,
    },
  },
  /**
   * Lines under each grip section, as in the photo: the brake hose or clutch cable from the
   * perch and the switch loom from its housing dip under the bar and enter it through rubber
   * grommets in the taper. Controls frame: `x` across, `path` [y, z], and the
   * distance along the bar where the line enters.
   */
  lines: {
    grommet: { radius: 0.0075, height: 0.003 },
    /** Gap between a line's end and the tube, inside the grommet. */
    gap: 0.0018,
    runs: [
      {
        radius: 0.0042,
        x: 0.006,
        path: [
          [-0.019, -0.008],
          [-0.036, -0.03],
          [-0.036, -0.066],
        ],
        entry: -0.088,
      },
      {
        radius: 0.0034,
        x: -0.007,
        path: [
          [-0.022, 0.03],
          [-0.038, 0.004],
          [-0.041, -0.05],
        ],
        entry: -0.101,
      },
    ] satisfies readonly { radius: number; x: number; path: readonly Pair[]; entry: number }[],
  },
  /**
   * Flat oval mirrors from the photo, hanging below the grips. Head centre for the right
   * side relative to the bar's middle (the left mirrors z), solved from both mirrors in the
   * photo; the stalk foot under the perch in the controls frame (x forward, y up, z out).
   */
  mirror: {
    center: [-0.136, 0.108, 0.53] satisfies Triple,
    mount: [0.014, -0.0295, 0.004] satisfies Triple,
    stalkRadius: 0.006,
    mountRadius: 0.0095,
    mountLength: 0.02,
    ballRadius: 0.0095,
    /** Head: length outwards, height, thickness, edge rounding; narrower at the inner end. */
    length: 0.15,
    height: 0.075,
    thickness: 0.016,
    bevel: 0.005,
    exponent: 2.6,
    innerTaper: 0.85,
    glassScale: 0.9,
    /** Glass faces back to the rider: turned in by yawDeg, tilted up by tiltDeg (10–15°). */
    yawDeg: 20,
    tiltDeg: 13,
  },
} as const;

/**
 * Cables and brake lines (src/bike/parts/cables.ts). Fork-frame points: origin at the upper
 * clamp on the steering axis, +y up the axis, +x forward. The rest in bike space.
 */
export const CABLE_DIMENSIONS = {
  hoseRadius: 0.0042,
  clutchRadius: 0.0038,
  loomRadius: 0.0055,
  ferruleLength: 0.014,
  banjoSize: 0.017,
  /** Banjo fitting this far in from the upper end of the caliper, degrees. */
  banjoInsetDeg: 9,
  /** Front brake hose: under the lower clamp, down the back of the left leg (fork frame). */
  frontBrake: [
    [0.0, -0.29, -0.06],
    [0.004, -0.34, -0.12],
    [-0.007, -0.45, -0.152],
    [-0.007, -0.62, -0.158],
    [-0.04, -0.705, -0.156],
  ] satisfies readonly Triple[],
  /** Clutch cable: under the lower clamp (fork frame), then inside the frame to the gearbox. */
  clutchStart: [0.0, -0.29, 0.05] satisfies Triple,
  clutch: [
    [0.47, 0.7, 0.045],
    [0.425, 0.55, 0.04],
    [0.36, 0.3, 0.04],
    [0.28, 0.15, 0.06],
    [0.12, 0.132, 0.09],
    [-0.1, 0.135, 0.092],
    [-0.16, 0.2, 0.104],
    [-0.18, 0.28, 0.112],
  ] satisfies readonly Triple[],
  /** Switch loom: under the lower clamp, then along the backbone into the seat bridge. */
  loomStart: [-0.02, -0.29, 0.0] satisfies Triple,
  loom: [
    [0.42, 0.7, 0.03],
    [0.25, 0.79, 0.034],
    [0.05, 0.79, 0.034],
    [-0.1, 0.762, 0.034],
    [-0.19, 0.735, 0.03],
  ] satisfies readonly Triple[],
  /** Rear brake hose: master cylinder, frame rail, inside the right swingarm arm. */
  rearBrake: [
    [0.25, 0.19, 0.125],
    [0.15, 0.128, 0.115],
    [-0.1, 0.122, 0.115],
    [-0.3, 0.17, 0.118],
    [-0.42, 0.25, 0.125],
    [-0.6, 0.265, 0.128],
    [-0.69, 0.262, 0.134],
  ] satisfies readonly Triple[],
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
   * Teardrop tank from the photo, 0.63 m long and 0.31 m deep, nose at the origin: tall
   * blunt nose, a full convex crown whose top line falls to the seat, deep flanks that
   * bulge out to a low waist and tuck under to a crisp lower edge sitting on the frame,
   * and a tapered tail.
   */
  stations: [
    { x: 0, halfWidth: 0.072, top: 0.132, waist: 0.076, bottom: 0.02 },
    { x: -0.03, halfWidth: 0.146, top: 0.19, waist: 0.084, bottom: -0.02 },
    { x: -0.085, halfWidth: 0.182, top: 0.247, waist: 0.08, bottom: -0.042 },
    { x: -0.17, halfWidth: 0.198, top: 0.258, waist: 0.074, bottom: -0.052 },
    { x: -0.28, halfWidth: 0.196, top: 0.246, waist: 0.066, bottom: -0.054 },
    { x: -0.39, halfWidth: 0.18, top: 0.218, waist: 0.058, bottom: -0.05 },
    { x: -0.49, halfWidth: 0.148, top: 0.182, waist: 0.05, bottom: -0.038 },
    { x: -0.57, halfWidth: 0.104, top: 0.142, waist: 0.045, bottom: -0.02 },
    { x: -0.625, halfWidth: 0.052, top: 0.102, waist: 0.042, bottom: 0.004 },
  ] satisfies readonly LoftStation[],
  /**
   * Superellipse exponents: higher is boxier. A round, convex crown flowing into the
   * flanks, and a square lower half that gives the crisp lower edge.
   */
  topExponent: 2.25,
  bottomExponent: 6.5,
  /** Shell tessellation: rings along the length, points round each section. */
  rings: 84,
  around: 96,
  /** Frame tunnel raised into the underside at the centre line. */
  tunnelDepth: 0.05,
  /**
   * Thin copper edge inlaid in each flank behind the nose, as in the photo: a crescent
   * through keys [length fraction, section angle in degrees], top end first, with a flat
   * top and crisp sides; it swells a little to the middle and tapers at the tips. A paint
   * pinstripe runs alongside it, `offset` further back along the length.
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
    samples: 96,
    maxHalfWidth: 0.0028,
    endHalfWidth: 0.0004,
    height: 0.0005,
    exponent: 8,
  },
  pinstripe: { offset: 0.016, halfWidth: 0.0008, height: 0.0002, from: 0.06, to: 0.94 },
  /** Weld seam along the spine, nose to console and console to tail: length fractions. */
  spineSeam: {
    runs: [
      [0.015, 0.27],
      [0.93, 0.985],
    ] satisfies readonly Pair[],
    halfWidth: 0.0013,
    height: 0.0007,
    samples: 40,
  },
  /** Seam lip along the crisp lower edge of each flank: section angle and size. */
  lowerSeam: {
    angleDeg: -46,
    from: 0.03,
    to: 0.97,
    halfWidth: 0.0028,
    height: 0.0009,
    samples: 90,
  },
  /**
   * Mounting brackets at the base: a U-bracket under the nose (two tabs either side of the
   * tunnel, a through bolt with nuts and rubber grommets) and a single tab at the tail.
   * Tank frame: x along the tank, the tab hangs below the underside at `z`.
   */
  mounts: {
    front: { x: -0.07, z: 0.034, length: 0.042, drop: 0.032, thickness: 0.0045 },
    rear: { x: -0.585, z: 0, length: 0.036, drop: 0.028, thickness: 0.005 },
    boltRadius: 0.0042,
    grommet: { radius: 0.0105, length: 0.008 },
    nutSize: 0.014,
  },
  /** Welded collar round the filler neck, under the cap: radii, height, sunk into the top. */
  fillerCollar: { inner: 0.0465, outer: 0.057, height: 0.0028, sink: 0.004 },
  /** Cup round the gauge on the console and the console screws (length fractions). */
  gaugeCup: { inner: 0.0472, outer: 0.0545, height: 0.0065 },
  consoleScrews: { at: [0.29, 0.91] satisfies readonly number[], spread: 0.6, size: 0.0085 },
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
    /** Filler-neck flange under the cap and the knurled rim. */
    flange: { inner: 0.0405, outer: 0.0465, from: -0.002, to: 0.0012 },
    knurl: { count: 36, radius: 0.0405, y: 0.004, depth: 0.0016, height: 0.006, width: 0.0022 },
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
    /** Dial: ticks round the sweep (the gap faces the rider), needle at rest, LCD window. */
    ticks: {
      count: 21,
      fromDeg: -140,
      toDeg: 140,
      radius: 0.034,
      length: 0.0035,
      longLength: 0.006,
      width: 0.0011,
      height: 0.0005,
      y: 0.0024,
    },
    needle: {
      length: 0.03,
      width: 0.0016,
      height: 0.0008,
      tail: 0.006,
      y: 0.0045,
      hubRadius: 0.0045,
      restDeg: -140,
    },
    lcd: { length: 0.012, width: 0.024, corner: 0.002, thickness: 0.0006, offset: -0.019 },
    /**
     * Row of indicator lamps on the console behind the gauge (towards the rider): length
     * fraction, spacing across, bezel and lens lathe profiles [radius, height].
     */
    lamps: {
      at: 0.425,
      count: 4,
      spacing: 0.0165,
      bezel: [
        [0.0034, 0],
        [0.0056, 0],
        [0.0056, 0.0022],
        [0.0046, 0.0032],
        [0.0034, 0.0028],
      ] satisfies readonly Pair[],
      lens: [
        [0, 0],
        [0.0036, 0],
        [0.0036, 0.0018],
        [0.0026, 0.003],
        [0, 0.0034],
      ] satisfies readonly Pair[],
    },
  },
} as const;

export const SEAT_DIMENSIONS = {
  /**
   * Low solo seat from the photo. Origin is the lowest point of the seat top. A narrow nose
   * widens to a dished seat whose back rises in a low round hump astride the rear fender and
   * runs out on its crown; the skirts hang either side of the fender. The station bottoms sit
   * below the fender: the pan is moulded to the fender top (src/bike/shared/fender.ts), so
   * the seat lies on it without a gap. Under the nose the pan is narrower than the seat
   * (`pan`, a share of the half width): the seat rails run beneath the overhanging cushion.
   */
  stations: [
    { x: 0.118, halfWidth: 0.014, top: 0.046, waist: 0.042, bottom: 0.034 },
    { x: 0.105, halfWidth: 0.036, top: 0.036, waist: 0.028, bottom: 0.016, crown: 2.6 },
    { x: 0.075, halfWidth: 0.062, top: 0.018, waist: 0.004, bottom: -0.02, pan: 0.8, crown: 2.8 },
    { x: 0.03, halfWidth: 0.088, top: 0.003, waist: -0.012, bottom: -0.06, pan: 0.55, crown: 3 },
    { x: 0, halfWidth: 0.103, top: 0, waist: -0.016, bottom: -0.075, pan: 0.5, crown: 3 },
    { x: -0.08, halfWidth: 0.132, top: 0.004, waist: -0.027, bottom: -0.08, pan: 0.8, crown: 2.8 },
    { x: -0.15, halfWidth: 0.15, top: 0.021, waist: -0.039, bottom: -0.085, crown: 2.5 },
    { x: -0.205, halfWidth: 0.155, top: 0.042, waist: -0.045, bottom: -0.088, crown: 2.3 },
    { x: -0.245, halfWidth: 0.151, top: 0.049, waist: -0.045, bottom: -0.08, crown: 2.2 },
    { x: -0.285, halfWidth: 0.136, top: 0.045, waist: -0.042, bottom: -0.07, crown: 2.2 },
    { x: -0.318, halfWidth: 0.11, top: 0.036, waist: -0.018, bottom: -0.045, crown: 2.2 },
    { x: -0.34, halfWidth: 0.074, top: 0.024, waist: -0.002, bottom: -0.025, crown: 2.2 },
    { x: -0.352, halfWidth: 0.034, top: 0.013, waist: 0.004, bottom: -0.012, crown: 2.2 },
  ] satisfies readonly LoftStation[],
  /** Share of the lower half over which the cushion sides step in to the pan. */
  panTuck: 0.35,
  topExponent: 2.6,
  bottomExponent: 6,
  /** Shell tessellation: rings along the length, points round each section. */
  rings: 72,
  around: 60,
  /** Rounds the crease where the pan leaves the fender (smooth maximum width), metres. */
  restBlend: 0.004,
  /**
   * Raised centre panel, an oval from the dish up to the crest of the hump: its middle and
   * half length as fractions of the seat length, its half angle from the top (degrees) of the
   * section, the exponent of the oval, height and soft edge (share of the oval), and the
   * steps from the middle out and round.
   */
  panel: {
    middle: 0.5,
    halfLength: 0.23,
    halfAngleDeg: 46,
    exponent: 2.3,
    height: 0.005,
    edge: 0.24,
    steps: [10, 56],
  },
  /** Piping along the top edges: section angle from the right waist, size. */
  welt: { angleDeg: 16, from: 0.05, to: 0.96, halfWidth: 0.0032, height: 0.0032, samples: 64 },
  /** Stitches round the panel: spacing, size and offset outside the panel edge (share). */
  stitch: { spacing: 0.0085, length: 0.0055, radius: 0.0011, offset: 0.06, lift: 0.0004 },
  /**
   * Painted bridge from the nose of the seat up under the tail of the tank, as in the photo:
   * a hood over the frame tubes where they meet, open below. `waist` is its lower edge.
   */
  bridge: {
    stations: [
      { x: 0, halfWidth: 0.096, top: -0.022, waist: -0.034, bottom: -0.034 },
      { x: 0.035, halfWidth: 0.103, top: -0.01, waist: -0.046, bottom: -0.046 },
      { x: 0.075, halfWidth: 0.109, top: 0.006, waist: -0.056, bottom: -0.056 },
      { x: 0.105, halfWidth: 0.113, top: 0.029, waist: -0.06, bottom: -0.06 },
      { x: 0.14, halfWidth: 0.115, top: 0.063, waist: -0.054, bottom: -0.054 },
      { x: 0.17, halfWidth: 0.113, top: 0.095, waist: -0.036, bottom: -0.036 },
      { x: 0.2, halfWidth: 0.108, top: 0.121, waist: -0.01, bottom: -0.01 },
      { x: 0.23, halfWidth: 0.101, top: 0.134, waist: 0.018, bottom: 0.018 },
      { x: 0.26, halfWidth: 0.094, top: 0.138, waist: 0.044, bottom: 0.044 },
      { x: 0.29, halfWidth: 0.088, top: 0.141, waist: 0.066, bottom: 0.066 },
      { x: 0.35, halfWidth: 0.08, top: 0.151, waist: 0.087, bottom: 0.087 },
    ] satisfies readonly LoftStation[],
    exponent: 2.3,
    thickness: 0.0035,
    rings: 28,
    around: 32,
  },
} as const;

/**
 * Black 45° V-twin from the photo. Positions are relative to the crankshaft centre; the
 * cylinder frame is x across the bore, y along the bore axis, z across the bike.
 */
export const ENGINE_DIMENSIONS = {
  /** V angle between the cylinders, degrees. */
  vAngleDeg: 45,
  /** Edge rounding of the cast cases (crisp chamfer, two segments). */
  slabBevel: 0.007,
  /**
   * Profile corners of the lower-engine castings (cam, pump and gearbox covers, primary
   * cover, pads and caps) that turn by more than this stay sharp edges, degrees.
   */
  creaseDeg: 28,
  /** Parting seam of the split crankcase on the centre plane: bead size. */
  caseSeam: { radius: 0.0016, out: 0.0011 },
  /** Gaskets: thickness and how far they stand out of the joint. */
  gasket: { thickness: 0.0018, proud: 0.0016 },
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
  /**
   * Gearbox side cover on the right, a cast shell on its gasket: `profile` is [inset from
   * the outline, height out of the gasket], creased at every step — the flange with a
   * chamfered lip, the ledge the screws sit on, the drafted wall, a chamfered shoulder and
   * the crowned face.
   */
  transmissionCover: {
    circles: [
      [-0.25, 0.02, 0.055],
      [-0.33, 0.03, 0.045],
      [-0.27, -0.06, 0.04],
    ] satisfies readonly Circle[],
    profile: [
      [0, 0],
      [0, 0.0034],
      [0.0016, 0.005],
      [0.0128, 0.005],
      [0.014, 0.0072],
      [0.0152, 0.0156],
      [0.0178, 0.0186],
      [0.023, 0.02],
      [0.036, 0.0209],
      [0.07, 0.0213],
    ] satisfies readonly Pair[],
    outlinePoints: 96,
    /** Screws with washers on the ledge, on cast bosses. */
    bolts: { count: 10, inset: 0.0072, size: 0.0105 },
    /**
     * Bearing cap on the face over the main shaft: lathe profile [radius, height out of the
     * cover face], creased, with five screws round it.
     */
    cap: {
      center: [-0.252, 0.022] satisfies Pair,
      profile: [
        [0, 0.0105],
        [0.009, 0.0105],
        [0.0105, 0.009],
        [0.0118, 0.009],
        [0.0125, 0.0098],
        [0.0148, 0.0092],
        [0.016, 0.0078],
        [0.0166, 0.0034],
        [0.0172, 0.0026],
        [0.0238, 0.0026],
        [0.025, 0],
      ] satisfies readonly Pair[],
      screws: { count: 5, radius: 0.0205, size: 0.007, lift: 0.0026 },
      /** Sinks into the crowned cover face. */
      sink: 0.0006,
      segments: 40,
    },
    /**
     * Cast fins across the face: parallel lines at `angleDeg`, `pitch` apart, clipped to the
     * face `margin` in from the cover outline and kept `clear` of the bearing cap.
     */
    fins: {
      angleDeg: -24,
      pitch: 0.0145,
      margin: 0.03,
      clear: 0.029,
      minLength: 0.014,
      rib: { height: 0.0045, width: 0.0078, top: 0.0026, bevel: 0.0008, runout: 0.008 },
    },
  },
  oilPan: {
    circles: [
      [-0.1, -0.15, 0.03],
      [-0.33, -0.15, 0.03],
    ] satisfies readonly Circle[],
    halfDepth: 0.11,
  },
  /**
   * Cast detail on both case faces, so the lower engine reads as in the photo. Each face is
   * a cast shell on the case core (`shell`: [inset from the outline, height out of the core
   * face `sink` in from the case half depth]): a raised rim with chamfers on both edges,
   * then the face itself, crowned so it never mirrors the studio as one flat plane.
   * Stiffening ribs fan from the cam cover pad over the lower lobes on the right and over
   * the front lobe left of the primary cover ([x, y] from → to), each with a flat top that
   * runs out into the face and chamfered edges; case bolts with washers sit round the edge
   * on cast bosses (those under the covers and on the ribs are left out). Parts standing on
   * the crowned face reach down into it by `skirt`.
   */
  caseFace: {
    shell: {
      sink: 0.006,
      profile: [
        [0, 0],
        [0, 0.0035],
        [0.0024, 0.006],
        [0.0076, 0.006],
        [0.0094, 0.0043],
        [0.013, 0.0045],
        [0.025, 0.0072],
        [0.045, 0.0098],
        [0.075, 0.0116],
        [0.11, 0.0124],
        [0.16, 0.0127],
      ] satisfies readonly Pair[],
      outlinePoints: 160,
    },
    skirt: 0.006,
    ribs: [
      { from: [-0.044, 0.004], to: [-0.07, 0.047] },
      { from: [-0.05, -0.038], to: [-0.166, -0.058] },
      { from: [-0.04, -0.075], to: [-0.158, -0.113] },
      { from: [-0.02, -0.1], to: [-0.088, -0.116] },
      { from: [0.012, -0.112], to: [-0.04, -0.157] },
      { from: [0.062, -0.116], to: [0.034, -0.152] },
    ] satisfies readonly { from: Pair; to: Pair }[],
    leftRibs: [
      { from: [0.086, -0.083], to: [0.126, -0.1] },
      { from: [0.07, -0.107], to: [0.108, -0.14] },
      { from: [0.048, -0.127], to: [0.064, -0.154] },
    ] satisfies readonly { from: Pair; to: Pair }[],
    rib: { height: 0.0095, width: 0.016, top: 0.0052, bevel: 0.0014, runout: 0.016, tip: 0.5 },
    bolts: {
      count: 24,
      inset: 0.0165,
      size: 0.0118,
      clearCam: 0.024,
      clearRib: 0.012,
      clearSensor: 0.03,
    },
    /** Boss under each case bolt: diameter and height out of the face. */
    boss: { diameter: 0.0185, height: 0.0042 },
    /** Left face: bolts stay this far outside the primary cover. */
    clearPrimary: 0.012,
  },
  /**
   * Oil pump cover on the right case behind the cam cover: a rounded block (hull of four
   * corner circles) as a creased cast shell [inset, height out of the face], four screws
   * on its top and a hex plug in the middle.
   */
  pumpCover: {
    center: [-0.118, 0.014] satisfies Pair,
    halfSize: [0.032, 0.023] satisfies Pair,
    corner: 0.014,
    profile: [
      [0, 0],
      [0, 0.0036],
      [0.0016, 0.0052],
      [0.0042, 0.0052],
      [0.0054, 0.0108],
      [0.0078, 0.0128],
      [0.04, 0.0134],
    ] satisfies readonly Pair[],
    screws: [
      [-0.021, 0.0115],
      [0.021, 0.0115],
      [-0.021, -0.0115],
      [0.021, -0.0115],
    ] satisfies readonly Pair[],
    /** Screws sit this far in from the outline, on the top face. */
    screwInset: 0.0105,
    screwSize: 0.0092,
    plugSize: 0.0155,
    outlinePoints: 64,
  },
  /**
   * Sump under the gearbox: cooling ribs on both side faces of the oil pan (x positions,
   * size across y and out of the face), pan bolts along its flange and the hex drain plug
   * underneath.
   */
  sump: {
    ribs: { from: -0.125, to: -0.315, count: 9, thickness: 0.0042, height: 0.04, out: 0.0065 },
    flangeBolts: { count: 6, y: -0.127, size: 0.0105 },
    drain: { at: [-0.22, -0.18] satisfies Pair, size: 0.019 },
    /** Cast boss round the drain plug under the pan: diameter, height. */
    drainBoss: { diameter: 0.03, height: 0.0045 },
    /** Gasket line where the pan meets the cases: y, thickness, how far it stands out. */
    gasket: { y: -0.1205, thickness: 0.0018, proud: 0.0014 },
  },
  /**
   * Front engine mount: a cast ear on the front of the crankcase between the down tubes
   * ([x, y] centre, half thickness across the bike, size) with a through-bolt along z; the
   * frame bracket that clamps it lives in FRAME_DIMENSIONS.engineMount.
   */
  mountEar: {
    outline: [
      [0.118, -0.085],
      [0.2, -0.1],
      [0.205, -0.135],
      [0.118, -0.15],
    ] satisfies readonly Pair[],
    corner: 0.012,
    halfDepth: 0.022,
    bevel: 0.0025,
    bolt: { at: [0.184, -0.118] satisfies Pair, radius: 0.0065, halfLength: 0.052 },
  },
  /**
   * Crank position sensor in a boss low on the front of the right case, its connector and
   * the wire running back under the case to the harness by the starter (engine frame).
   */
  crankSensor: {
    at: [0.104, -0.128, 0.1] satisfies Triple,
    boss: [
      [0, 0],
      [0.016, 0],
      [0.016, 0.006],
      [0.013, 0.009],
      [0, 0.009],
    ] satisfies readonly Pair[],
    body: [
      [0, 0.009],
      [0.009, 0.009],
      [0.009, 0.024],
      [0.0065, 0.028],
      [0, 0.028],
    ] satisfies readonly Pair[],
    wireRadius: 0.0026,
    wire: [
      [0.104, -0.128, 0.128],
      [0.09, -0.152, 0.13],
      [0.02, -0.168, 0.122],
      [-0.08, -0.168, 0.118],
      [-0.17, -0.12, 0.118],
      [-0.2, -0.05, 0.12],
    ] satisfies readonly Triple[],
    /** Clips holding the wire to the case: length fractions of the wire. */
    clips: [0.3, 0.55, 0.8] satisfies readonly number[],
  },
  /**
   * Left side: primary drive cover from the engine sprocket to the clutch. A cast shell:
   * `profile` is [inset from the outline, depth out from the case face at `caseZ`],
   * creased at every step (ENGINE_DIMENSIONS.creaseDeg) — a flange standing proud on its
   * gasket, a step in, the drafted wall, a crisp chamfer rolling over into the ledge that
   * carries the ring of screws, then a stepped, chamfered plateau with a low crown.
   */
  primary: {
    circles: [
      [0, -0.01, 0.105],
      [-0.27, 0.04, 0.125],
    ] satisfies readonly Circle[],
    caseZ: -0.105,
    profile: [
      [0.003, 0],
      [-0.0012, 0.0018],
      [-0.0022, 0.004],
      [-0.0022, 0.009],
      [0.001, 0.0115],
      [0.0035, 0.013],
      [0.0048, 0.054],
      [0.0095, 0.0598],
      [0.0145, 0.0628],
      [0.02, 0.0642],
      [0.036, 0.0646],
      [0.0378, 0.0652],
      [0.0388, 0.0688],
      [0.0415, 0.0712],
      [0.06, 0.0722],
      [0.09, 0.0728],
    ] satisfies readonly Pair[],
    outlinePoints: 160,
    /** Cover screws with washers on the ledge, each on a cast boss. */
    bolts: { count: 16, inset: 0.0275, size: 0.0112 },
    boss: { diameter: 0.0165, height: 0.0024, sink: 0.001 },
    /** Hex drain plug on a boss under the cover, pointing down ([x, y] on the wall). */
    drain: {
      at: [-0.135, -0.096] satisfies Pair,
      depth: 0.03,
      size: 0.017,
      boss: 0.024,
      bossHeight: 0.006,
    },
    /** Oval inspection cover on the face over the chain, with four screws. */
    inspection: {
      center: [-0.115, 0.03] satisfies Pair,
      halfWidth: 0.044,
      halfHeight: 0.027,
      exponent: 2.6,
      profile: [
        [0.003, -0.002],
        [0, 0.001],
        [0, 0.0042],
        [0.0022, 0.0062],
        [0.0062, 0.0068],
        [0.0074, 0.0084],
        [0.0098, 0.0094],
        [0.022, 0.0098],
      ] satisfies readonly Pair[],
      screws: [
        [0.03, 0.013],
        [-0.03, 0.013],
        [0.03, -0.013],
        [-0.03, -0.013],
      ] satisfies readonly Pair[],
      screwSize: 0.0085,
    },
  },
  /**
   * Round clutch (derby) cover on the primary cover plateau: [x, y] centre and the lathe
   * profile [radius, height out of the plateau], creased — a centre plate with a chamfer,
   * a groove, a stepped dome, the chamfered ledge with the screws and the flange. It sinks
   * `sink` into the plateau.
   */
  derby: {
    center: [-0.27, 0.04],
    sink: 0.0005,
    profile: [
      [0, 0.0142],
      [0.0245, 0.0142],
      [0.0262, 0.0128],
      [0.0272, 0.0112],
      [0.0302, 0.0112],
      [0.0314, 0.0124],
      [0.0478, 0.0112],
      [0.0512, 0.0094],
      [0.0532, 0.0068],
      [0.0738, 0.006],
      [0.0752, 0.0042],
      [0.0752, 0],
    ] satisfies readonly Pair[],
    segments: 64,
    bolts: { count: 6, radius: 0.0645, size: 0.0105 },
  },
  /**
   * Round cam cover from the photo, creased at every step: from the centre out, a domed
   * boss in a groove, the inner dome, the land of the accent ring, the outer dome, a
   * chamfered shoulder, the wall, the ledge the screws sit on and the chamfered flange
   * ([radius, height out of the case face]). It sits in a raised cast pad on the case.
   */
  camCover: {
    center: [0.045, -0.02],
    z: 0.1,
    profile: [
      [0, 0.0352],
      [0.012, 0.0347],
      [0.0162, 0.0334],
      [0.0175, 0.0312],
      [0.0212, 0.0312],
      [0.0224, 0.0328],
      [0.0298, 0.0318],
      [0.0314, 0.0296],
      [0.0332, 0.0288],
      [0.0388, 0.0288],
      [0.0398, 0.0272],
      [0.05, 0.0246],
      [0.0578, 0.0212],
      [0.0628, 0.0172],
      [0.0648, 0.0126],
      [0.0654, 0.0086],
      [0.0672, 0.0072],
      [0.0772, 0.0072],
      [0.0788, 0.0055],
      [0.0788, 0],
    ] satisfies readonly Pair[],
    /** Copper accent ring on the cover face: radii and height. */
    accent: { inner: 0.0338, outer: 0.0382, z: 0.0302 },
    bolts: { count: 8, radius: 0.0722, size: 0.0112, lift: 0.0072 },
    /** Raised cast pad on the case round the cover: radii, height and edge chamfer. */
    pad: { inner: 0.0792, outer: 0.0875, height: 0.0038, chamfer: 0.0016 },
    segments: 64,
  },
  /** Cylinder barrel core along its axis, [radius, distance from the crank]. */
  barrelProfile: [
    [0.062, 0.1],
    [0.07, 0.11],
    [0.07, 0.27],
    [0.065, 0.275],
  ] satisfies readonly Pair[],
  /**
   * Cooling fins, one instanced draw: thin cast fins at a tight pitch with chamfered edges
   * (the chamfer catches the light, as the machined edges in the photo). Barrel fins from
   * `from` to `to` along the axis, sizes across x and z growing towards the head; then
   * larger head fins. Chamfer as a fraction of the fin thickness and of its size.
   */
  fins: {
    thickness: 0.0026,
    corner: 0.24,
    chamfer: { along: 0.28, across: 0.006 },
    barrel: { from: 0.118, to: 0.264, count: 22, x: [0.146, 0.17], z: [0.148, 0.166] },
    head: { from: 0.279, to: 0.345, count: 9, x: [0.192, 0.182], z: [0.202, 0.19] },
  },
  /** Gasket rings on the barrel axis: base gasket on the case, head gasket. */
  barrelGaskets: [
    { at: 0.1, radius: 0.076 },
    { at: 0.272, radius: 0.074 },
  ],
  /** Cylinder head core: rounded block across the axis. */
  head: { lengthX: 0.16, widthZ: 0.18, corner: 0.045, base: 0.27, height: 0.09, bevel: 0.006 },
  /**
   * Two-piece rocker box from the photo: the satin lower housing on the head, a gasket,
   * then the gloss cover with a softer top edge and a raised rib along its crown. Outline
   * sizes across the cylinder frame (x, z); heights along the axis.
   */
  rocker: {
    lengthX: 0.176,
    widthZ: 0.196,
    corner: 0.05,
    base: 0.355,
    lower: { height: 0.021, bevel: 0.0035 },
    cover: { height: 0.028, bevel: 0.0085, inset: 0.003 },
    rib: { lengthX: 0.118, widthZ: 0.026, corner: 0.011, height: 0.0055, bevel: 0.0022 },
  },
  /** Copper strip round the bottom edge of each rocker box. */
  rockerAccent: { inset: 0.004, width: 0.006, height: 0.007 },
  /** Screws with washers round the top of each rocker cover, [x, z] in the cylinder frame. */
  rockerBolts: {
    positions: [
      [0.06, 0.068],
      [0.0, 0.077],
      [-0.06, 0.068],
      [-0.069, 0.0],
      [-0.06, -0.068],
      [0.0, -0.077],
      [0.06, -0.068],
      [0.069, 0.0],
    ] satisfies readonly Pair[],
    size: 0.0125,
    sink: 0.0025,
  },
  /**
   * Spark plugs on the left side of each head (cylinder frame [x, along, z]), with rubber
   * boots, and the plug wires up into the V to the ignition coil under the tank (engine
   * frame).
   */
  ignition: {
    plugs: [
      [-0.035, 0.322, -0.101],
      [0.035, 0.322, -0.101],
    ] satisfies readonly Triple[],
    plug: [
      [0, 0],
      [0.0105, 0],
      [0.0105, 0.012],
      [0.0062, 0.014],
      [0.0062, 0.03],
      [0.0045, 0.034],
      [0, 0.034],
    ] satisfies readonly Pair[],
    boot: [
      [0, 0.012],
      [0.0098, 0.012],
      [0.0098, 0.03],
      [0.0082, 0.046],
      [0.0065, 0.05],
      [0, 0.05],
    ] satisfies readonly Pair[],
    wireRadius: 0.0042,
    /** Coil block in the V: centre, size; a tower on its left face for each wire. */
    coil: {
      at: [0.0, 0.338, -0.052] satisfies Triple,
      size: [0.068, 0.044, 0.05] satisfies Triple,
      towers: [
        [0.017, 0.338, -0.077],
        [-0.017, 0.338, -0.077],
      ] satisfies readonly Triple[],
      tower: [
        [0, 0],
        [0.0085, 0],
        [0.0085, 0.006],
        [0.0068, 0.016],
        [0, 0.016],
      ] satisfies readonly Pair[],
    },
    /** Wire waypoints between each boot and its coil tower (engine frame). */
    wires: [
      [
        [0.085, 0.362, -0.138],
        [0.045, 0.378, -0.112],
      ],
      [
        [-0.085, 0.362, -0.138],
        [-0.045, 0.378, -0.112],
      ],
    ] satisfies readonly (readonly Triple[])[],
  },
  /**
   * Intake in the V behind the air cleaner: a runner from the inner face of each head to
   * the throttle body, which runs out to the air cleaner backplate (engine frame).
   */
  intake: {
    throttle: { at: [0.0, 0.29] satisfies Pair, from: 0.03, to: 0.116, radius: 0.029 },
    runnerRadius: 0.021,
    /** Port on each head's inner face in the cylinder frame. */
    ports: [
      [-0.078, 0.315, 0.035],
      [0.078, 0.315, 0.035],
    ] satisfies readonly Triple[],
  },
  /**
   * Oval air cleaner on the right side, centred over the V and tucked under the tank as in
   * the photo: superellipse outline of the cover. From the engine out (z): the backplate,
   * the pleated element standing a little proud of the cover with an end band at each
   * side, then the domed cover. Profiles are [inset from the cover outline, z from
   * `backZ`]; a negative inset grows the outline.
   */
  airCleaner: {
    center: [0.0, 0.29],
    halfWidth: 0.112,
    halfHeight: 0.085,
    exponent: 2.45,
    segments: 96,
    backZ: 0.115,
    backplate: [
      [0.006, -0.002],
      [-0.01, -0.002],
      [-0.012, 0.002],
      [-0.012, 0.009],
      [-0.009, 0.012],
      [0.01, 0.012],
    ] satisfies readonly Pair[],
    /** Pleated element: outline grown by `grow`, z range, pleat count and depth. */
    element: { grow: 0.006, from: 0.012, to: 0.074, pleats: 128, depth: 0.0042 },
    /** End bands of the element: width across the pleats and thickness along z. */
    band: { width: 0.007, thickness: 0.0035, lip: 0.0015 },
    /** Cover shell: the chamfered rim (black-chrome trim) up to the dark domed face. */
    trim: [
      [0.006, 0.072],
      [-0.0015, 0.074],
      [-0.0025, 0.077],
      [-0.0025, 0.083],
      [0.002, 0.09],
      [0.008, 0.0945],
      [0.015, 0.0965],
      [0.017, 0.0965],
    ] satisfies readonly Pair[],
    face: [
      [0.0165, 0.096],
      [0.02, 0.0978],
      [0.05, 0.0992],
      [0.09, 0.0998],
    ] satisfies readonly Pair[],
    /** Raised plate in the middle of the face (no lettering): inset, z, chamfer. */
    plate: [
      [0.034, 0.0985],
      [0.036, 0.1012],
      [0.039, 0.1022],
      [0.1, 0.1024],
    ] satisfies readonly Pair[],
    /** Two screws holding the plate, [x, y] from the centre. */
    screws: [
      [-0.06, 0],
      [0.06, 0],
    ] satisfies readonly Pair[],
    screwSize: 0.0075,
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
    /** Lifter cover block the tubes stand on, just above the cam cover. */
    lifterCover: {
      length: 0.07,
      depth: 0.034,
      height: 0.032,
      corner: 0.012,
      bevel: 0.004,
      overlap: 0.02,
      /** Two screws with washers on its top. */
      screws: [-0.022, 0.022] satisfies readonly number[],
      screwSize: 0.0095,
    },
    /** Rubber seals where the tubes telescope and at the collar edges (length fractions). */
    seals: { at: [0.08, 0.5, 0.9] satisfies readonly number[], radius: 0.0124, width: 0.0035 },
  },
  /**
   * Oil filter canister at the front of the crankcase on its cast adapter: crimped seam
   * at the base, wrench flats on the end.
   */
  oilFilter: {
    at: [0.13, -0.075, 0.05],
    axis: [1, -0.35, 0.25],
    radius: 0.037,
    length: 0.085,
    adapter: { radius: 0.042, length: 0.014 },
    seam: { radius: 0.0388, width: 0.006 },
    flats: { radius: 0.014, length: 0.008 },
  },
  /**
   * Crankcase breather: hose from the case top between the cylinders, right side, to the
   * air cleaner backplate, with fittings and clamps (engine frame).
   */
  breather: {
    points: [
      [-0.03, 0.124, 0.09],
      [-0.03, 0.17, 0.1],
      [-0.03, 0.205, 0.108],
      [-0.03, 0.226, 0.113],
    ] satisfies readonly Triple[],
    radius: 0.0065,
    clampAt: 0.016,
    clamp: { width: 0.006, band: 0.0012, housing: [0.006, 0.005, 0.006] satisfies Triple },
  },
  /** Belt final drive on the left: transmission sprocket centre and the belt section. */
  belt: {
    sprocket: [-0.31, -0.02],
    sprocketRadius: 0.044,
    z: -0.118,
    halfWidth: 0.014,
    halfThickness: 0.0035,
    /** Teeth on the inner face of the belt: pitch along the belt, height, length. */
    teeth: { pitch: 0.014, height: 0.0026, length: 0.0055 },
    /** Guard over the upper run: length fractions of the run, stand-off, size, outer lip. */
    guard: {
      from: 0.45,
      to: 0.95,
      gap: 0.022,
      thickness: 0.003,
      halfWidth: 0.022,
      lip: { radius: 0.0032, drop: 0.004 },
    },
  },
  /**
   * Exhaust ports in the cylinder frame: [x across, along the axis, z] on the head face,
   * and the direction the pipe leaves the port (front head: forward and out to the right;
   * rear head: out to the right). A cast boss stands on the head round each port.
   */
  frontPort: [0.08, 0.31, 0.05],
  frontPortDirection: [1, -0.1, 0.65],
  rearPort: [-0.02, 0.3, 0.09],
  rearPortDirection: [0.25, -0.05, 1],
  portBoss: { radius: 0.031, length: 0.022, fillet: 0.004 },
} as const;

/**
 * 2-into-2 matte black exhaust on the right, from the photo. 45 mm header pipes bent like
 * mandrel tubes: straight runs joined by bends of the given radius. The front header
 * leaves the front head forward, drops in front of the case and runs back low into the
 * lower muffler; the rear header leaves the rear head to the right, drops under the air
 * cleaner in a J and runs back into the upper muffler. Bike space.
 */
export const EXHAUST_DIMENSIONS = {
  headerRadius: 0.0225,
  /** Arc samples per 90° of a bend, and the longest straight step between rings. */
  bendSegments: 10,
  ringStep: 0.03,
  /**
   * Bent header centre lines: the pipe leaves the port boss straight for `stub` metres,
   * then runs through the corners to the muffler inlet; one bend radius per corner (the
   * stub end first).
   */
  frontHeader: {
    stub: 0.06,
    corners: [
      [0.27, 0.47, 0.168],
      [0.212, 0.3, 0.226],
      [0.1, 0.205, 0.236],
      [-0.08, 0.205, 0.236],
    ] satisfies readonly Triple[],
    bends: [0.05, 0.07, 0.11, 0.16, 0.2],
  },
  /**
   * The rear header sweeps back behind the rear cylinder as in the photo (not down across
   * it), so the rear barrel stays in view under the air cleaner.
   */
  rearHeader: {
    stub: 0.045,
    corners: [
      [-0.098, 0.572, 0.21],
      [-0.128, 0.43, 0.236],
      [-0.15, 0.3615, 0.236],
    ] satisfies readonly Triple[],
    bends: [0.035, 0.06, 0.07, 0.1],
  },
  /**
   * Heat shields over the visible runs: distance from the port flange where each starts,
   * distance before the muffler inlet where it ends, radius, rolled lip at both ends; band
   * clamps (length fractions of the shield) with a screw housing facing out.
   */
  shield: {
    radius: 0.0315,
    front: { from: 0.11, before: 0.05, clamps: [0.04, 0.5, 0.96] },
    rear: { from: 0.075, before: 0.045, clamps: [0.06, 0.94] },
    lip: 0.0018,
    lipLength: 0.008,
    clamp: { band: 0.0016, width: 0.012, housing: [0.016, 0.012, 0.014] satisfies Triple },
  },
  /**
   * Port flange: oval plate with two ears held by studs and nuts, then the split retaining
   * ring and two heat rings round the pipe just outside it.
   */
  flange: {
    radius: 0.03,
    earRadius: 0.012,
    earSpan: 0.042,
    thickness: 0.008,
    nutSize: 0.017,
    /** The pipe starts this far inside the port boss. */
    pipeInset: 0.012,
    retainer: { radius: 0.0285, length: 0.012, gap: 0.001 },
    heatRings: { radius: 0.0262, length: 0.004, pitch: 0.009, count: 2, from: 0.02 },
  },
  /** Slip joint at each muffler inlet: band clamp with its bolt lug. */
  joint: {
    radius: 0.0262,
    width: 0.016,
    band: 0.0018,
    lug: [0.012, 0.024, 0.014] satisfies Triple,
    at: 0.012,
    /** The lug faces out and a little down. */
    facing: [0, -0.4, 1] satisfies Triple,
    /** Bolt head and nut across the lug. */
    lugBoltSize: 0.0105,
  },
  /** Mufflers: start (inlet) and end in bike space. */
  lowerMuffler: { from: [-0.19, 0.224, 0.236], to: [-0.87, 0.268, 0.236] },
  upperMuffler: { from: [-0.235, 0.356, 0.236], to: [-0.905, 0.4, 0.236] },
  /**
   * Muffler shell lathe profile [radius, metres from the inlet], filleted at each corner:
   * inlet neck, long cone, body; the outlet end is measured back from the outlet. Rolled
   * seams where the cone meets the body and before the end cap.
   */
  muffler: {
    inlet: [
      [0, 0],
      [0.0236, 0],
      [0.0236, 0.034],
      [0.0465, 0.15],
    ] satisfies readonly Pair[],
    /** Fillet radius at the rim, the neck and the cone end. */
    inletFillets: [0, 0.03, 0.06],
    outlet: [
      [0.0465, -0.028],
      [0, -0.028],
    ] satisfies readonly Pair[],
    seams: { radius: 0.0478, width: 0.005, at: [0.152, -0.036] },
  },
  /**
   * End cap ("tip") on each muffler, lathe profile [radius, metres back from the outlet]
   * from the shell to the face: sleeve over the shell with a rolled front lip, a chamfered
   * rim, the recessed baffle face and the tailpipe that stands proud of it, open inside.
   */
  tip: [
    [0.0465, -0.034],
    [0.0492, -0.03],
    [0.0492, -0.006],
    [0.0476, 0],
    [0.0442, 0],
    [0.0432, -0.006],
    [0.0262, -0.008],
    [0.0262, 0.004],
    [0.0244, 0.004],
    [0.0244, -0.07],
    [0, -0.07],
  ] satisfies readonly Pair[],
  /**
   * Lower header hanger: a band clamp round the bare front header between its shield and
   * the muffler inlet, with a bolt and nut through its lug; a stamped bracket level with the
   * pipe from the clamp lug in to the oil pan — a strap with a lightening slot, then a tab
   * bent down onto the pan ribs on a rubber isolator, bolted through (x along the pipe).
   */
  hanger: {
    x: -0.163,
    clamp: { width: 0.014, band: 0.0018, lug: [0.012, 0.01, 0.014] satisfies Triple },
    strap: {
      width: 0.022,
      thickness: 0.005,
      bevel: 0.0012,
      slot: { width: 0.007, length: 0.03 },
      /** The strap bolt to the clamp lug, this far in from the strap end. */
      lugBolt: 0.008,
    },
    tab: { drop: 0.036, corner: 0.009, boltDrop: 0.022 },
    isolator: { radius: 0.0095, thickness: 0.004 },
    boltSize: 0.015,
    lugBoltSize: 0.0105,
  },
  /** Bracket tying both mufflers to the frame near the rear axle. */
  bracket: { at: -0.66, width: 0.03, thickness: 0.006, boltSize: 0.014 },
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
    [-0.165, 0.762, 0],
  ] satisfies readonly Triple[],
  /**
   * Right-hand paths; mirrored to the left by negating z. The seat rails leave the
   * backbone ahead of the seat nose, dive under it, run beneath the cushion inboard of the
   * oil tank and slope down to the fender struts, where they end, never touching the seat.
   */
  seatRail: [
    [-0.165, 0.758, 0.042],
    [-0.235, 0.652, 0.08],
    [-0.33, 0.605, 0.09],
    [-0.43, 0.587, 0.092],
    [-0.5, 0.558, 0.112],
    [-0.552, 0.536, 0.126],
  ] satisfies readonly Triple[],
  seatPost: [
    [-0.27, 0.636, 0.08],
    [-0.34, 0.5, 0.115],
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
  /**
   * Front engine mount (bike space): a box cross member welded between the down tubes,
   * two plates from it clamping the cast ear on the crankcase front (outline [x, y], z of
   * each plate), and the through-bolt with a hex head and nut outside the plates.
   */
  engineMount: {
    crossMember: { x: 0.297, y: 0.232, length: 0.03, height: 0.048, corner: 0.006, bevel: 0.002 },
    plate: {
      outline: [
        [0.222, 0.192],
        [0.314, 0.204],
        [0.314, 0.258],
        [0.222, 0.236],
      ] satisfies readonly Pair[],
      corner: 0.011,
      z: 0.0255,
      thickness: 0.006,
      bevel: 0.0015,
    },
    bolt: { at: [0.244, 0.212] satisfies Pair, radius: 0.0065, halfLength: 0.038, head: 0.022 },
  },
  /** Cross tube welded between the lower rails under the gearbox: x, radius. */
  lowerCross: { x: -0.22, radius: 0.014 },
  /**
   * Bent skid plate under the front of the engine, bolted to the lower rails: side
   * profile [x, y] of the bend line (front up, flat under the crankcase), half width,
   * thickness, edge chamfer and the bolt stations along it.
   */
  skidPlate: {
    profile: [
      [0.262, 0.172],
      [0.205, 0.106],
      [0.02, 0.094],
    ] satisfies readonly Pair[],
    bend: 0.03,
    halfWidth: 0.072,
    thickness: 0.004,
    bevel: 0.0012,
    bolts: [0.25, 0.8] satisfies readonly number[],
    boltSize: 0.012,
  },
  /**
   * Gussets in the lower front corners of the cradle, where the down tubes bend into the
   * lower rails, on the outer face of each tube ([x, y] outline, z of the plate).
   */
  cradleGusset: {
    outline: [
      [0.198, 0.128],
      [0.285, 0.168],
      [0.312, 0.268],
    ] satisfies readonly Pair[],
    corners: [0.004, 0.012, 0.004],
    z: 0.08,
    thickness: 0.005,
    bevel: 0.0015,
  },
  /**
   * Gusset plates either side of the steering head, tying the head tube to the backbone
   * and the down tubes ([x, y] outline counter-clockwise, z of each plate).
   */
  headGusset: {
    outline: [
      [0.436, 0.69],
      [0.468, 0.775],
      [0.41, 0.905],
      [0.37, 0.888],
      [0.4, 0.76],
    ] satisfies readonly Pair[],
    corners: [0.01, 0.004, 0.006, 0.01, 0.03],
    z: 0.028,
    thickness: 0.005,
    bevel: 0.0015,
  },
  /** Weld bead round a tube where it meets another: height and width of the bead. */
  weld: { height: 0.0028, width: 0.0075 },
  swingarm: {
    halfSpacing: 0.16,
    pivotRadius: 0.045,
    axleRadius: 0.032,
    halfDepth: 0.0175,
    /** Cross brace in front of the tyre: x and radius. */
    braceX: -0.46,
    braceRadius: 0.024,
    /** Hex nut with its washer on each end of the pivot shaft, at the ends of the cross tube. */
    pivotNut: 0.06,
    /**
     * Stop pin on the outer face of each arm end that the snail-cam axle adjuster bears on:
     * offset from the axle centre [x, y], radius and length out of the arm.
     */
    camStop: { at: [-0.012, -0.036] satisfies Pair, radius: 0.0055, length: 0.009 },
  },
  /** Bolts through the front fender mounts into the sliders, heads facing out. */
  frontFenderBolts: { size: 0.014 },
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
  /** Blocks tying the front fender sides to the sliders: distances up the leg, z, size. */
  frontFenderMounts: { along: [0.25, 0.32], z: 0.131, size: [0.03, 0.026, 0.012] },
  /**
   * Rear fender from the photo: a thin round shell close over the tyre. Its section across
   * the wheel is a smooth dome (a superellipse), `crownGap` from the tyre crown to the inner
   * face, `halfWidth` out over the sidewall `depth` below the crown. The sides end
   * `edge.front` below the crown by the struts and `edge.rear` at the tail; over the last
   * `tailRoundDeg` of the arc they sweep in to a round tail, `tailWidth` of the section wide
   * at the tip. Angles around the axle in degrees from +x towards +y. A rolled bead runs
   * round the edge and a copper line `inset` from it.
   */
  rearFender: {
    halfWidth: 0.137,
    crownGap: 0.012,
    thickness: 0.0035,
    depth: 0.078,
    exponent: 2.8,
    edge: { front: 0.068, rear: 0.05 },
    fromDeg: 30,
    toDeg: 130,
    tailRoundDeg: 26,
    tailWidth: 0.3,
    steps: 60,
    across: 32,
    bead: { radius: 0.0034, radial: 8 },
    stripe: { inset: 0.011, halfWidth: 0.0016, height: 0.0004 },
  },
  /**
   * Rear fender struts on both sides, angular plates as in the photo: side outline corners
   * with their radii, z of the plate, thickness and edge chamfer. They tie the ends of the
   * seat rails to the sides of the fender.
   */
  fenderStrut: {
    outline: [
      [-0.514, 0.557],
      [-0.517, 0.532],
      [-0.6, 0.483],
      [-0.638, 0.475],
      [-0.664, 0.486],
      [-0.652, 0.538],
      [-0.623, 0.549],
      [-0.53, 0.563],
    ] satisfies readonly Pair[],
    corners: [0.008, 0.012, 0.02, 0.01, 0.01, 0.01, 0.02, 0.008],
    bevel: 0.0018,
    z: 0.14,
    thickness: 0.009,
    boltSize: 0.019,
    bolts: [
      [-0.537, 0.543],
      [-0.61, 0.505],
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
    /**
     * Forged levers (brake pedal, shifter) and linkage arms: a bar section with chamfered
     * corners — half thickness along the pivot axis, half depth in the lever plane — that
     * tapers to `tip` at the far end.
     */
    lever: { half: 0.0045, halfDepth: 0.0088, chamfer: 0.0019, tip: 0.72 },
    arm: { half: 0.004, halfDepth: 0.0078, chamfer: 0.0016, tip: 0.8 },
    /** Hub of each lever round its pivot (along z): radius, half length, chamfer. */
    hub: { radius: 0.0135, halfLength: 0.0085, chamfer: 0.0018 },
    /**
     * Pivot bracket on each side: a plate round the lever pivot and the peg mount tube
     * (circles [x, y, r] on the right, mirrored on the left), z of its mid plane, thickness
     * and edge chamfer; the pivot pin through it into the hub.
     */
    bracket: {
      circles: [
        [0.34, 0.27, 0.017],
        [0.392, 0.27, 0.0195],
      ] satisfies readonly Circle[],
      z: 0.176,
      thickness: 0.009,
      bevel: 0.0018,
      pinRadius: 0.0068,
    },
    /** Jam nuts on each rod next to its clevises (length fractions) and their size. */
    rodNuts: { at: [0.17, 0.83] satisfies readonly number[], size: 0.0112 },
    /** Return spring on the brake pedal, arm to bracket: ends, coil radius, wire, turns. */
    spring: {
      from: [0.331, 0.236, 0.186] satisfies Triple,
      to: [0.386, 0.252, 0.178] satisfies Triple,
      radius: 0.0042,
      wire: 0.0009,
      turns: 11,
    },
    /**
     * Shift linkage on the left: an arm down from the shifter pivot, the rod with clevises
     * back under the primary cover to the shift lever on the splined shaft out of the case.
     */
    shiftLinkage: {
      arm: [
        [0.34, 0.27, -0.19],
        [0.326, 0.222, -0.184],
      ] satisfies readonly Triple[],
      rod: [
        [0.326, 0.222, -0.178],
        [0.215, 0.196, -0.152],
        [0.112, 0.176, -0.13],
      ] satisfies readonly Triple[],
      lever: [
        [0.112, 0.176, -0.124],
        [0.09, 0.19, -0.122],
      ] satisfies readonly Triple[],
      shaft: { at: [0.09, 0.19, -0.098] satisfies Triple, radius: 0.0085, length: 0.031 },
    },
    /**
     * Mount boss on the down tube where each peg mount and lever pivot is bolted on (the
     * mount point is its centre), and the pivot bolt heads of the pedal and the shifter.
     */
    mountBoss: { radius: 0.021, halfLength: 0.016, boltSize: 0.017 },
    /**
     * Rear brake linkage on the right: a lever arm down from the pedal pivot, then the rod
     * with a clevis at each end into the master cylinder pushrod (bike space).
     */
    linkage: {
      arm: [
        [0.34, 0.27, 0.19],
        [0.326, 0.222, 0.184],
      ] satisfies readonly Triple[],
      rod: [
        [0.326, 0.222, 0.178],
        [0.282, 0.226, 0.15],
        [0.236, 0.236, 0.128],
      ] satisfies readonly Triple[],
      armRadius: 0.0065,
      rodRadius: 0.0042,
      clevis: [
        [0, -0.009],
        [0.0075, -0.009],
        [0.0075, 0.009],
        [0, 0.009],
      ] satisfies readonly Pair[],
    },
    /** Rear brake master cylinder behind the pedal pivot and its reservoir. */
    masterCylinder: {
      at: [0.25, 0.195, 0.125] satisfies Triple,
      axis: [-0.45, 1, 0] satisfies Triple,
      profile: [
        [0, 0],
        [0.012, 0],
        [0.013, 0.006],
        [0.013, 0.05],
        [0.01, 0.058],
        [0, 0.058],
      ] satisfies readonly Pair[],
      /** Ribbed rubber boot where the rod meets the cylinder: lathe [radius, along the rod]. */
      boot: [
        [0.0062, 0],
        [0.0069, 0.0028],
        [0.0054, 0.0048],
        [0.0069, 0.0072],
        [0.0054, 0.0092],
        [0.0066, 0.0118],
        [0.0036, 0.016],
        [0, 0.016],
      ] satisfies readonly Pair[],
      /** Feed hose from the reservoir down to the cylinder: centre line and radius. */
      hose: [
        [0.21, 0.27, 0.118],
        [0.214, 0.259, 0.121],
        [0.222, 0.252, 0.124],
        [0.226, 0.249, 0.125],
      ] satisfies readonly Triple[],
      hoseRadius: 0.0042,
      /**
       * Mount plate from the cylinder to the down tube (outline [x, y], z of its mid plane,
       * thickness, chamfer) and the two spacers from it into the cylinder body.
       */
      mount: {
        outline: [
          [0.234, 0.186],
          [0.302, 0.204],
          [0.298, 0.252],
          [0.222, 0.242],
        ] satisfies readonly Pair[],
        corner: 0.008,
        z: 0.087,
        thickness: 0.006,
        bevel: 0.0015,
        spacers: [
          [0.246, 0.203],
          [0.233, 0.232],
        ] satisfies readonly Pair[],
        spacerRadius: 0.0055,
      },
      reservoir: {
        at: [0.21, 0.27, 0.118] satisfies Triple,
        profile: [
          [0, 0],
          [0.014, 0],
          [0.0145, 0.004],
          [0.0145, 0.03],
          [0.011, 0.036],
          [0.006, 0.037],
          [0.006, 0.042],
          [0, 0.042],
        ] satisfies readonly Pair[],
      },
    },
  },
} as const;

/**
 * Hidden coil-over monoshock under the seat: eye centres, lathe profiles [radius, length
 * fraction] of the damper and the rod, spring seats and coil, hydraulic preload adjuster
 * knob on the left with its hose. Bike space.
 */
export const REAR_SHOCK_DIMENSIONS = {
  from: [-0.44, 0.38, 0] satisfies Triple,
  to: [-0.16, 0.6, 0] satisfies Triple,
  damper: [
    [0, 0.05],
    [0.02, 0.05],
    [0.022, 0.07],
    [0.026, 0.1],
    [0.026, 0.6],
    [0.022, 0.62],
    [0.011, 0.63],
    [0, 0.63],
  ] satisfies readonly Pair[],
  rod: [
    [0, 0.6],
    [0.008, 0.6],
    [0.008, 0.95],
    [0, 0.95],
  ] satisfies readonly Pair[],
  seats: { at: [0.16, 0.88], inner: 0.012, outer: 0.04, thickness: 0.006 },
  spring: { from: 0.18, to: 0.875, turns: 7, radius: 0.033, wire: 0.0045 },
  eye: { radius: 0.017, halfWidth: 0.018 },
  adjuster: {
    at: [-0.27, 0.53, -0.115] satisfies Triple,
    profile: [
      [0, 0],
      [0.019, 0],
      [0.02, 0.004],
      [0.02, 0.024],
      [0.016, 0.03],
      [0, 0.03],
    ] satisfies readonly Pair[],
    hose: [
      [-0.27, 0.53, -0.112],
      [-0.27, 0.53, -0.07],
      [-0.25, 0.54, -0.03],
      [-0.235, 0.545, 0],
    ] satisfies readonly Triple[],
    hoseRadius: 0.004,
  },
} as const;

/**
 * Lower fairing in front of the engine, as in the photo: one glossy hollow body wrapped round
 * the front of the frame, from under the tank down to below the footpegs. Its front is a frame
 * of rounded bars, a keel down the middle and a cross bar, round four large openings with deep
 * dark pockets behind them; its sides are narrow at the top and widen downwards to the down
 * tubes. The points of the photo were lifted into 3D (docs/decisions.md, session 31k).
 *
 * Lists run from `bottom` to `top` in even steps of height, bike space: the keel, the corner
 * between front and side, the rear edge of the side. Openings and cut-outs are [x or distance,
 * height]: see each.
 */
export const LOWER_FAIRING_DIMENSIONS = {
  bottom: 0.08,
  top: 0.62,
  keelX: [0.47, 0.455, 0.454, 0.462, 0.473],
  corner: {
    x: [0.402, 0.419, 0.436, 0.453, 0.471],
    z: [0.1, 0.111, 0.107, 0.095, 0.077],
  },
  rear: {
    x: [0.262, 0.3, 0.342, 0.4, 0.447],
    z: [0.116, 0.134, 0.129, 0.109, 0.082],
  },
  /** Faces bow out of their chords by this share of their length. */
  bow: 0.04,
  /** Reach of the rounds along the section: the keel's ridge, the corner to the side. */
  keelRound: 0.012,
  cornerRound: 0.017,
  /** The bottom edge rises from the keel to the rear of the side by `bottomRise`. */
  bottomRise: 0.03,
  bottomCurve: 1.6,
  /** Radius the top and bottom edges roll inwards on. */
  roll: 0.01,
  /** Shell thickness round the openings, their edges fully rounded, and at the rear edge. */
  thickness: 0.011,
  rearThickness: 0.0055,
  edgeSegments: 4,
  /**
   * Grid of the faces: the longest step along the edges; columns along the keel, round the
   * corner and down each face (counts of steps), rows up the body and round a rolled edge. The
   * columns follow the corner, so its highlight runs as one clean line.
   */
  step: 0.011,
  grid: { front: 5, corner: 8, side: 4, rows: 18, roll: 3 },
  /** Corner radii of the side's rear edge: bottom, top. */
  rearCorners: [0.055, 0.012],
  /**
   * Openings on either side of the keel, the edge by the keel and the edge by the corner:
   * [distance from the keel, or in from the corner; bottom; top], corner radii from the keel's
   * bottom corner round by the outside to its top one.
   */
  openings: {
    upper: {
      keel: [0.0125, 0.289, 0.56],
      corner: [0.0155, 0.328, 0.57],
      radii: [0.012, 0.012, 0.01, 0.01],
    },
    lower: {
      keel: [0.0125, 0.108, 0.25],
      corner: [0.0165, 0.142, 0.298],
      radii: [0.012, 0.014, 0.014, 0.02],
    },
  },
  /**
   * Pockets behind the openings: a closed cup each, its flat back on a line of the side view
   * ([x, y], bottom first), ahead of the clutch cable and the down tubes; the walls close in by
   * `taper` on the way.
   */
  pockets: {
    thickness: 0.002,
    taper: 0.004,
    upper: [
      [0.392, 0.3],
      [0.446, 0.575],
    ] satisfies readonly [Pair, Pair],
    lower: [
      [0.36, 0.1],
      [0.388, 0.305],
    ] satisfies readonly [Pair, Pair],
  },
  /**
   * Cut-out of the side round the footpeg arm, open to the rear: front end x, bottom, top, the
   * radii of its end and of its mouth. The mouth stays rounder than the edge of the shell (half
   * the thickness), or the face would fold over itself there.
   */
  pegCutout: { x: 0.4, bottom: 0.249, top: 0.291, corner: 0.012, mouth: 0.008 },
  /**
   * Mounts on each side: a plate lies against the outside of the down tube, a spacer joins it
   * to the shell and a screw goes through all three. [x, y] of the screw; the plate reaches back
   * from there by `length`.
   */
  mounts: {
    screws: [
      [0.362, 0.338],
      [0.29, 0.164],
    ] satisfies readonly Pair[],
    screwSize: 0.013,
    spacerRadius: 0.0075,
    plate: { length: 0.036, height: 0.022, thickness: 0.0035, z: 0.0868 },
  },
} as const;

/**
 * Horseshoe oil tank under the seat. Its side covers are the gloss panels seen in the photo
 * behind the engine: a domed wedge with a crisp chamfered edge on a gasket, a raised crease
 * along the top, a framed grille window with vertical slats, a tapered copper bar along the
 * bottom and screws with washers. Behind each cover a lobe of the tank; the bridge round
 * the back of the shock, filler neck and the feed and return hoses to the engine.
 */
export const OIL_TANK_DIMENSIONS = {
  panel: {
    /** Cover outline [x, y] in bike space (convex, counter-clockwise) and corner radii. */
    outline: [
      [-0.49, 0.44],
      [-0.2, 0.452],
      [-0.168, 0.522],
      [-0.24, 0.588],
      [-0.42, 0.616],
      [-0.505, 0.562],
    ] satisfies readonly Pair[],
    corners: [0.02, 0.02, 0.03, 0.06, 0.05, 0.04],
    /** z of the cover base (on its gasket), each side. */
    z: 0.142,
    /**
     * Shell section, [inset from the outline, height above the base]: a short upright edge,
     * a crisp chamfer, a tight shoulder and the gently domed face.
     */
    shell: [
      [0, 0],
      [0, 0.0035],
      [0.0019, 0.0068],
      [0.0052, 0.0104],
      [0.012, 0.0138],
      [0.026, 0.0158],
      [0.06, 0.0168],
    ] satisfies readonly Pair[],
    /** Points round each shell ring. */
    ringPoints: 128,
    /** Raised crease parallel to the top edge: inset, length trimmed off each end, size. */
    crease: { inset: 0.022, trim: 0.03, halfWidth: 0.0026, height: 0.0015 },
    /** Copper bar along the bottom edge, tapering to a point at the front. */
    stripe: { from: -0.478, to: -0.205, rise: 0.0145, halfHeight: 0.0058, thickness: 0.0021 },
    /** Screws with washers on the face: [x, y]. */
    bolts: [
      [-0.458, 0.583],
      [-0.472, 0.474],
      [-0.198, 0.484],
    ] satisfies readonly Pair[],
    boltSize: 0.0135,
    /**
     * Grille window in the face, as in the photo: outline [x, y] with corner radii, a dark
     * back plate, vertical slats (pitch, width, height above the plate) and a raised bezel
     * frame round it (width, height, chamfer).
     */
    window: {
      outline: [
        [-0.455, 0.487],
        [-0.285, 0.494],
        [-0.222, 0.515],
        [-0.3, 0.562],
        [-0.43, 0.576],
        [-0.468, 0.538],
      ] satisfies readonly Pair[],
      corners: [0.012, 0.02, 0.008, 0.04, 0.022, 0.02],
      plate: 0.0012,
      slats: { pitch: 0.0058, width: 0.0021, height: 0.0026, margin: 0.0018 },
      bezel: { width: 0.0036, height: 0.0034, bevel: 0.0011 },
    },
  },
  /** Tank lobe behind each cover: the cover outline taken in by `inset`, depth, chamfer. */
  lobe: { inset: 0.006, halfDepth: 0.03, bevel: 0.008 },
  bridge: {
    outline: [
      [-0.475, 0.47],
      [-0.43, 0.465],
      [-0.425, 0.578],
      [-0.47, 0.57],
    ] satisfies readonly Pair[],
    corner: 0.015,
    halfDepth: 0.085,
    bevel: 0.008,
  },
  filler: {
    at: [-0.215, 0.595, -0.11] satisfies Triple,
    axis: [0.3, 1, 0] satisfies Triple,
    profile: [
      [0, 0],
      [0.016, 0],
      [0.016, 0.018],
      [0.022, 0.02],
      [0.022, 0.03],
      [0.018, 0.034],
      [0, 0.034],
    ] satisfies readonly Pair[],
  },
  hoses: {
    radius: 0.0055,
    feed: [
      [-0.23, 0.465, 0.1],
      [-0.21, 0.43, 0.085],
      [-0.18, 0.415, 0.06],
    ] satisfies readonly Triple[],
    return: [
      [-0.26, 0.462, 0.09],
      [-0.235, 0.42, 0.075],
      [-0.2, 0.405, 0.045],
    ] satisfies readonly Triple[],
    /** Clamps this far in from each hose end. */
    clampAt: 0.014,
    clamp: { width: 0.006, band: 0.0012, housing: [0.006, 0.005, 0.006] satisfies Triple },
  },
  /** Gasket between each cover and its lobe: thickness and how far it stands out. */
  gasket: { thickness: 0.0016, proud: 0.0012 },
} as const;

/**
 * Starter on the right side behind the rear cylinder base, on top of the gearbox, behind
 * the rear header (engine frame, relative to the crank). Profiles [radius, z] along the
 * motor axis across the bike.
 */
export const STARTER_DIMENSIONS = {
  center: [-0.2, 0.115] satisfies Pair,
  z: 0.06,
  motorProfile: [
    [0, 0],
    [0.038, 0],
    [0.038, 0.105],
    [0.03, 0.11],
    [0, 0.11],
  ] satisfies readonly Pair[],
  coverProfile: [
    [0, 0.04],
    [0.0445, 0.04],
    [0.0455, 0.046],
    [0.0455, 0.1],
    [0.042, 0.11],
    [0.032, 0.117],
    [0.016, 0.12],
    [0, 0.121],
  ] satisfies readonly Pair[],
  accent: { inner: 0.0452, outer: 0.0472, from: 0.06, to: 0.064 },
  solenoid: {
    offset: [0.0, 0.056] satisfies Pair,
    profile: [
      [0, 0],
      [0.022, 0],
      [0.022, 0.08],
      [0.019, 0.088],
      [0, 0.09],
    ] satisfies readonly Pair[],
    capZ: 0.09,
    posts: [
      [0.008, 0.006],
      [-0.008, 0.006],
    ] satisfies readonly Pair[],
    postSize: 0.009,
  },
  flange: {
    z: 0.04,
    bolts: [
      [0.05, -0.01],
      [-0.05, 0.03],
    ] satisfies readonly Pair[],
    boltSize: 0.013,
  },
  /**
   * Battery cable from the first solenoid post: a rubber terminal boot on the post, then
   * the cable back and inboard behind the starter. Points are offsets from the post.
   */
  cable: {
    radius: 0.0052,
    points: [
      [0, 0, 0.026],
      [-0.01, 0.01, 0.036],
      [-0.03, 0.028, 0.03],
      [-0.042, 0.038, 0.005],
      [-0.04, 0.042, -0.05],
      [-0.038, 0.045, -0.09],
    ] satisfies readonly Triple[],
    boot: [
      [0, -0.004],
      [0.0095, -0.004],
      [0.0095, 0.012],
      [0.0065, 0.022],
      [0, 0.022],
    ] satisfies readonly Pair[],
  },
  /** Grooves round the cover body: z positions and depth. */
  grooves: { at: [0.074, 0.084] satisfies readonly number[], depth: 0.0012, width: 0.0022 },
} as const;

/**
 * LED tail light behind the rear fender tip, over the tyre: bracket strap path (bike space)
 * from under the tail, its two bolts through the shell from above, oval lamp centre and size;
 * the lamp faces back (-x).
 */
export const TAIL_LIGHT_DIMENSIONS = {
  bracket: {
    path: [
      [-1.01, 0.6087, 0],
      [-1.0433, 0.5849, 0],
      [-1.068, 0.572, 0],
      [-1.089, 0.566, 0],
    ] satisfies readonly Triple[],
    thickness: 0.004,
    halfWidth: 0.016,
    bolts: [
      [-1.0303, 0.6019, 0.009],
      [-1.0303, 0.6019, -0.009],
    ] satisfies readonly Triple[],
    boltAxis: [-0.581, 0.814, 0] satisfies Triple,
    boltSize: 0.009,
  },
  center: [-1.088, 0.566, 0] satisfies Triple,
  halfWidth: 0.05,
  halfHeight: 0.017,
  exponent: 3.2,
  depth: 0.026,
  bevel: 0.004,
  trimWidth: 0.004,
  lensDepth: 0.004,
  leds: { count: 8, span: 0.07, size: 0.007 },
} as const;

/**
 * Surface library (MeshPhysicalMaterial), BRIEF section 2. Colours come from tokens.css;
 * src/bike/materials.ts maps each surface to its token.
 *
 * Painted parts are black lacquer under a clear coat, as in the photo: a near-black base
 * with a weak, fairly smooth specular of its own (so it never greys over) under a hard,
 * almost mirror-smooth clear coat that carries the long, crisp reflections of the studio
 * strips.
 */
export const BIKE_MATERIAL_CONFIG = {
  /** Gloss black lacquer: tank, fenders, nacelle, fork sliders, side panels, wheel faces. */
  paint: {
    roughness: 0.16,
    metalness: 0,
    specularIntensity: 0.35,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  },
  /**
   * Gloss black lacquer on long thin parts (the bar, the master cylinder, the belt guard): a thinner, softer coat
   * than the paint. It mirrors the studio more weakly (BIKE_REFLECTIONS), so a tube
   * reads black, not chrome, and a lamp runs along it as one line of light instead of a
   * blown-out spot with a glow.
   */
  lacquer: {
    roughness: 0.18,
    metalness: 0,
    specularIntensity: 0.2,
    clearcoat: 0.4,
    clearcoatRoughness: 0.12,
  },
  /**
   * Deep gloss black, the tank lacquer look, on the parts marked in the hero view: triple
   * clamps, both mufflers, the forward pegs, the crankcase (core, faces, ribs) and the gearbox
   * side cover with its fins and cap. A near-black base with a weak, smooth specular under a
   * hard clear coat, so the faces stay black and the strips draw crisp highlights instead of a grey sheen.
   */
  deepGloss: {
    roughness: 0.18,
    metalness: 0,
    specularIntensity: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
  },
  /**
   * Polished gloss black of the lower fairing's shell: a smoother base and a harder clear coat
   * than the paint, so its rounded edges and bars draw crisp lines of light. It mirrors the
   * studio more weakly (BIKE_REFLECTIONS): the tall sides face the bounce panel in the hero view
   * and read as an even grey plate at full strength.
   */
  fairingShell: {
    roughness: 0.08,
    metalness: 0,
    specularIntensity: 0.35,
    clearcoat: 1,
    clearcoatRoughness: 0.015,
  },
  /** Gloss black powder coat: frame, swingarm, engine covers, controls. */
  gloss: {
    roughness: 0.16,
    metalness: 0.1,
    specularIntensity: 0.35,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
  },
  /**
   * Gloss black coat on the cast cases and covers of the lower engine (gearbox, oil pan,
   * cam pad, pump cover, bosses) and on the smooth face plate of the air cleaner, as in the
   * photo: a near-black base with a smooth specular under a hard clear coat, so the strips
   * draw crisp highlights on every step, rib and chamfer. It mirrors the studio more softly
   * than the paint (BIKE_REFLECTIONS), so the broad flat faces stay black rather than grey.
   */
  cast: {
    roughness: 0.1,
    metalness: 0,
    specularIntensity: 0.25,
    clearcoat: 1,
    clearcoatRoughness: 0.025,
  },
  /**
   * Black powder coat over cast metal: cylinders, fins, heads, the air cleaner element. A
   * dielectric coat (a black metallic would mirror even less), with the sand-cast grain from
   * a procedural map (CAST_GRAIN) under a full gloss top coat: the base specular is kept
   * weak so the grain does not grey the fins over, and the hard top coat keeps the fin
   * edges sharp.
   */
  satin: {
    /** Scales the roughness map of the cast grain (CAST_GRAIN.roughness). */
    roughness: 0.75,
    metalness: 0,
    specularIntensity: 0.4,
    clearcoat: 1,
    clearcoatRoughness: 0.04,
    normalScale: 0.09,
  },
  /** Matte black: gaskets, seams, rubber-coated brackets. */
  matte: { roughness: 0.62, metalness: 0, specularIntensity: 0.6 },
  /** Black chrome: fork tubes, axle nuts, bolts, mirror backs. */
  darkChrome: { roughness: 0.09, metalness: 1 },
  /**
   * Black chrome of the brake and clutch levers, a little softer: on a lever a few pixels
   * thick the mirror-sharp highlight broke up into beads, like a twisted cord.
   */
  leverChrome: { roughness: 0.2, metalness: 1 },
  /** Polished copper: wheel inserts, pin stripes, pushrod tubes, accents. */
  copper: { roughness: 0.26, metalness: 1 },
  /** Brake disc steel, lightly brushed; also the bright-cut lip of the front wheel. */
  steel: { roughness: 0.3, metalness: 1 },
  /**
   * Machined aluminium of the front wheel's face, ribs and hub (WHEEL_FACE_DETAIL), dark
   * anodised under a clear coat: a metal of moderate roughness with a fine finish round the
   * axle (anisotropy along the tangents the wheel gives it, so its highlights sweep round
   * in soft arcs) and a hard clear coat for the crisp reflections. Its studio reflections are
   * weak (BIKE_REFLECTIONS), so the broad face reads dark, as on the photo, instead of the
   * grey plate the bright side of the studio made of it.
   */
  billet: {
    roughness: 0.3,
    metalness: 1,
    anisotropy: 0.7,
    anisotropyRotation: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
  },
  /** Tyre rubber; roughness comes from the tread map (G channel). */
  rubber: {
    roughness: 1,
    metalness: 0,
    specularIntensity: 0.55,
    normalScale: 1,
    aoMapIntensity: 1,
  },
  /** Grips, peg pads, hoses. */
  grip: { roughness: 0.74, metalness: 0 },
  /** Seat leather: fine pebbled grain, a soft sheen and a light semi-gloss finish. */
  leather: {
    roughness: 1,
    metalness: 0,
    sheen: 0.12,
    sheenRoughness: 0.5,
    clearcoat: 0.12,
    clearcoatRoughness: 0.42,
    normalScale: 0.75,
  },
  /** Black seat stitching: matte thread with a soft sheen so the seams still read. */
  thread: { roughness: 0.62, metalness: 0, sheen: 1, sheenRoughness: 0.35 },
  /** Headlight cover glass, drawn additively so only its reflections show. */
  glass: { roughness: 0.02, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.01 },
  /** Polished headlight reflector. */
  reflector: { roughness: 0.12, metalness: 1 },
  /** LED emitters; stage 4 animates the flash from this level. */
  led: { roughness: 0.3, metalness: 0, emissiveIntensity: 2.4 },
  /** Red tail-light lens; a faint glow of the tail lamp. */
  lens: {
    roughness: 0.12,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.05,
    emissiveIntensity: 0.35,
  },
} as const;

/**
 * How strongly each surface mirrors the studio environment. The bike materials get the
 * environment map directly, so these per-surface levels apply (three.js ignores
 * envMapIntensity for materials lit only through scene.environment).
 *
 * The engine bay (cast, satin, gloss covers and frame), the deep gloss parts and the
 * machined front wheel face (billet) mirror it weakly: a broad face then reflects the dim
 * room and the floor glow as black, while the bright strips still draw crisp highlights, so
 * these parts read deep black and glossy rather than grey.
 */
export const BIKE_REFLECTIONS = {
  paint: 1,
  lacquer: 0.5,
  deepGloss: 0.5,
  fairingShell: 0.7,
  gloss: 0.7,
  cast: 0.2,
  satin: 0.3,
  matte: 0.3,
  darkChrome: 1,
  leverChrome: 1,
  copper: 1.1,
  steel: 0.9,
  billet: 0.3,
  rubber: 0.35,
  grip: 0.4,
  leather: 0.25,
  thread: 0.45,
  glass: 1,
  reflector: 1,
  led: 0,
  lens: 1,
} as const;
