// Pure scientific calculations shared by instrument renderers and QA tests.
// No DOM, browser, or Node-specific APIs are used in this module.

export const VERNIER_CONSTANTS = Object.freeze({
  MSD_CM: 0.1,
  DIVISIONS: 50,
  MAIN_SCALE_DIVISIONS_SPANNED_BY_VERNIER: 49,
  VSD_CM: 0.1 * 49 / 50,
  LEAST_COUNT_CM: 0.1 / 50
});

export const SCREW_GAUGE_CONSTANTS = Object.freeze({
  PITCH_MM: 0.5,
  CIRCULAR_DIVISIONS: 50,
  LEAST_COUNT_MM: 0.5 / 50
});

export function finiteNumber(value, fallback = 0) {
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

export function clampNumber(value, min, max, fallback = min) {
  return Math.min(max, Math.max(min, finiteNumber(value, fallback)));
}

export function calculateLensImageDistance(objectDistance, focalLength) {
  const rawFocal = finiteNumber(focalLength, 0);
  const distance = Math.abs(finiteNumber(objectDistance, 0));
  if (distance <= 0 || rawFocal === 0) return { u: 0, v: null, atFocus: false, invalid: true };
  const u = -distance;
  const f = rawFocal;
  // NCERT New Cartesian lens equation: 1/v - 1/u = 1/f.
  // Signed f supports convex (f > 0) and concave (f < 0) lenses.
  const denominator = 1 / f + 1 / u;
  if (Math.abs(denominator) < 1e-12) return { u, v: null, atFocus: true, invalid: false };
  const v = 1 / denominator;
  return { u, v: Number.isFinite(v) ? v : null, atFocus: false, invalid: false };
}

export function calculateMirrorImageDistance(objectDistance, focalLength) {
  const rawFocal = finiteNumber(focalLength, 0);
  const distance = Math.abs(finiteNumber(objectDistance, 0));
  if (distance <= 0 || rawFocal === 0) return { u: 0, v: null, atFocus: false, invalid: true };
  const u = -distance;
  const f = rawFocal;
  // NCERT New Cartesian mirror convention: 1/v + 1/u = 1/f, so 1/v = 1/f - 1/u.
  // Concave mirror has f < 0; convex mirror has f > 0.
  const denominator = 1 / f - 1 / u;
  if (Math.abs(denominator) < 1e-12) return { u, v: null, atFocus: true, invalid: false };
  const v = 1 / denominator;
  return { u, v: Number.isFinite(v) ? v : null, atFocus: false, invalid: false };
}

export function calculateVernierReading({ mainScale = 0, vernierDivision = 0, zeroError = 0 } = {}) {
  const constants = VERNIER_CONSTANTS;
  // The main-scale control denotes the last whole millimetre tick exposed by
  // the caliper, not an arbitrary real number to round a second time.
  const lastMainScaleTick = Math.round(clampNumber(mainScale, 0, 10, 0) * 10) / 10;
  const division = Math.round(clampNumber(vernierDivision, 0, constants.DIVISIONS - 1, 0));
  const signedZeroError = clampNumber(zeroError, -0.1, 0.1, 0);
  const observedReading = lastMainScaleTick + division * constants.LEAST_COUNT_CM;
  return {
    mainScale: lastMainScaleTick,
    vernierDivision: division,
    zeroError: signedZeroError,
    observedReading,
    correctedReading: observedReading - signedZeroError,
    leastCountCm: constants.LEAST_COUNT_CM,
    msdCm: constants.MSD_CM,
    vsdCm: constants.VSD_CM,
    vernierZeroCm: observedReading,
    // Vernier zero is at mainScale + n*LC. Its nth division then coincides
    // with the main-scale tick at mainScale + n*MSD.
    coincidenceMainScaleCm: lastMainScaleTick + division * constants.MSD_CM
  };
}

export function calculateScrewGaugeReading({ pitchReading = 0, circularDivision = 0, zeroError = 0 } = {}) {
  const constants = SCREW_GAUGE_CONSTANTS;
  const pitchDivisions = Math.round(clampNumber(pitchReading, 0, 20, 0));
  const circular = Math.round(clampNumber(circularDivision, 0, constants.CIRCULAR_DIVISIONS - 1, 0));
  const signedZeroError = clampNumber(zeroError, -0.05, 0.05, 0);
  const pitchScaleMm = pitchDivisions * constants.PITCH_MM;
  const circularScaleMm = circular * constants.LEAST_COUNT_MM;
  const observedReading = pitchScaleMm + circularScaleMm;
  return {
    pitchReading: pitchDivisions,
    circularDivision: circular,
    zeroError: signedZeroError,
    pitchScaleMm,
    circularScaleMm,
    observedReading,
    correctedReading: observedReading - signedZeroError,
    leastCountMm: constants.LEAST_COUNT_MM
  };
}

const BURETTE_SCALE_TOP = 104;
const BURETTE_SCALE_BOTTOM = 382;
const BURETTE_TUBE_BOTTOM = 394;
const BURETTE_MENISCUS_DEPTH = 10;
const COLORED_MENISCUS_DEPTH = 6;
export const BURETTE_LC_ML = 0.05;

// A burette reading is the delivered volume: zero is at the top and the
// capacity graduation is at the bottom. The same mapping drives ticks and liquid.
export function buretteYForVolume(volume, capacity) {
  const safeCapacity = clampNumber(capacity, 1, 100, 50);
  const safeVolume = clampNumber(volume, 0, safeCapacity, 0);
  return BURETTE_SCALE_TOP + (safeVolume / safeCapacity) * (BURETTE_SCALE_BOTTOM - BURETTE_SCALE_TOP);
}

export function calculateBuretteGeometry(volume, capacity, colored = false) {
  const safeCapacity = clampNumber(capacity, 1, 100, 50);
  const safeVolume = clampNumber(volume, 0, safeCapacity, 0);
  const isColored = colored === true;
  const readY = buretteYForVolume(safeVolume, safeCapacity);
  const meniscusDepth = isColored ? COLORED_MENISCUS_DEPTH : BURETTE_MENISCUS_DEPTH;
  // A concave meniscus has high walls and a low centre. For a colorless
  // solution the lower central point is read; for a deeply colored solution
  // the upper wall edge is read. Both modes use one continuous curve.
  const wallY = isColored ? readY : readY - meniscusDepth;
  const centerY = isColored ? readY + meniscusDepth : readY;
  // A quadratic Bézier reaches its midpoint at (start + 2*control + end) / 4.
  const controlY = 2 * centerY - wallY;
  const empty = safeVolume >= safeCapacity - 1e-9;
  const liquidTopY = wallY;
  const liquidHeight = empty ? 0 : Math.max(0, BURETTE_TUBE_BOTTOM - liquidTopY);
  return {
    volume: safeVolume,
    capacity: safeCapacity,
    colored: isColored,
    scaleTop: BURETTE_SCALE_TOP,
    scaleBottom: BURETTE_SCALE_BOTTOM,
    bottomY: BURETTE_TUBE_BOTTOM,
    meniscusDepth,
    meniscusEdgeY: wallY,
    wallY,
    centerY,
    controlY,
    upperMeniscusY: Math.min(wallY, centerY),
    lowerMeniscusY: Math.max(wallY, centerY),
    readY,
    readingLevel: isColored ? "upper" : "lower",
    liquidTopY,
    liquidHeight,
    empty,
    hasLiquid: !empty && liquidHeight > 0
  };
}

export function calculateRefraction(angleDegrees, refractiveIndex) {
  const incidence = clampNumber(angleDegrees, 0, 89, 0);
  const index = clampNumber(refractiveIndex, 1, 3, 1.5);
  const incidentRadians = incidence * Math.PI / 180;
  const refractedRadians = Math.asin(Math.sin(incidentRadians) / index);
  return {
    incidence,
    refractiveIndex: index,
    incidentRadians,
    refractedRadians,
    refractedAngle: refractedRadians * 180 / Math.PI
  };
}

export function calculateMeterBridge({ knownResistance = 10, unknownResistance = 15, balanceLength = 40 } = {}) {
  const known = clampNumber(knownResistance, 0.1, 1000, 10);
  const unknown = clampNumber(unknownResistance, 0.1, 1000, 15);
  const length = clampNumber(balanceLength, 0, 100, 0);
  return {
    knownResistance: known,
    unknownResistance: unknown,
    balanceLength: length,
    nullLength: 100 * known / (known + unknown),
    calculatedUnknown: length <= 0 ? null : known * (100 - length) / length
  };
}

export function calculateOsmometerRise(solutionConcentration, time) {
  const concentration = clampNumber(solutionConcentration, 0, 2, 0);
  const elapsed = clampNumber(time, 0, 100000, 0);
  return clampNumber(elapsed * 0.08 * concentration, 0, 100, 0);
}

export function calculateMicroscopeReading({ eyepiece = 10, objective = 40, focus = 0.5, stageX = 0, stageY = 0 } = {}) {
  const eyepieceMagnification = Math.round(clampNumber(eyepiece, 1, 20, 10));
  const objectiveMagnification = Math.round(clampNumber(objective, 1, 100, 40));
  const focalPlane = clampNumber(focus, 0, 1, 0.5);
  return {
    eyepiece: eyepieceMagnification,
    objective: objectiveMagnification,
    focus: focalPlane,
    stageX: clampNumber(stageX, -10, 10, 0),
    stageY: clampNumber(stageY, -10, 10, 0),
    totalMagnification: eyepieceMagnification * objectiveMagnification,
    focusPercent: Math.round((1 - Math.abs(focalPlane - 0.5) * 2) * 100),
    blur: clampNumber(Math.abs(focalPlane - 0.5) * 2, 0, 1, 0)
  };
}

export function calculateSpherometerRadius({ legSpacing = 50, height = 5 } = {}) {
  const l = clampNumber(legSpacing, 1, 200, 50);
  const h = clampNumber(height, 0.1, 100, 5);
  const radius = (l * l) / (6 * h) + h / 2;
  return { legSpacing: l, height: h, radius: Number.isFinite(radius) ? radius : null };
}
