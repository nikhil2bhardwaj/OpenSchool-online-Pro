import test from "node:test";
import assert from "node:assert/strict";
import {
  BURETTE_LC_ML,
  SCREW_GAUGE_CONSTANTS,
  VERNIER_CONSTANTS,
  buretteYForVolume,
  calculateBuretteGeometry,
  calculateLensImageDistance,
  calculateMirrorImageDistance,
  calculateMeterBridge,
  calculateMicroscopeReading,
  calculateOsmometerRise,
  calculateRefraction,
  calculateScrewGaugeReading,
  calculateVernierReading,
  finiteNumber
} from "../instruments/instrument_math.js";

const closeTo = (actual, expected, tolerance = 1e-4) => {
  assert.ok(Number.isFinite(actual), `Expected a finite value, received ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} != ${expected}`);
};

test("convex lens uses the New Cartesian sign convention", () => {
  const result = calculateLensImageDistance(30, 15);
  assert.equal(result.u, -30);
  closeTo(result.v, 30);
  assert.equal(result.atFocus, false);
  assert.equal(result.invalid, false);

  const virtual = calculateLensImageDistance(10, 15);
  assert.equal(virtual.u, -10);
  closeTo(virtual.v, -30);
});

test("concave lens (f < 0) returns virtual erect diminished image", () => {
  const result = calculateLensImageDistance(30, -15);
  assert.equal(result.u, -30);
  closeTo(result.v, -10);
  assert.equal(result.atFocus, false);
  assert.equal(result.invalid, false);
  closeTo(result.v / result.u, 1 / 3);

  // A diverging lens with negative focal length never images a real object at infinity.
  const atFocalLength = calculateLensImageDistance(15, -15);
  assert.equal(atFocalLength.u, -15);
  closeTo(atFocalLength.v, -7.5);
  assert.equal(atFocalLength.atFocus, false);
  assert.equal(atFocalLength.invalid, false);

  const closeObject = calculateLensImageDistance(5, -15);
  assert.equal(closeObject.u, -5);
  closeTo(closeObject.v, -3.75);
  assert.ok(Math.abs(closeObject.v) < Math.abs(closeObject.u), "concave lens must always form a diminished virtual image");

  assert.deepEqual(calculateLensImageDistance(0, -15), { u: 0, v: null, atFocus: false, invalid: true });
  assert.deepEqual(calculateLensImageDistance(30, 0), { u: 0, v: null, atFocus: false, invalid: true });
});

test("mirror equation supports concave (f < 0) and convex (f > 0) mirrors", () => {
  // Concave mirror: 1/v + 1/u = 1/f, m = -v/u.
  const realAtC = calculateMirrorImageDistance(30, -15);
  assert.equal(realAtC.u, -30);
  closeTo(realAtC.v, -30);
  assert.equal(realAtC.atFocus, false);
  assert.equal(realAtC.invalid, false);
  closeTo(-realAtC.v / realAtC.u, -1);

  const magnifiedVirtual = calculateMirrorImageDistance(10, -15);
  assert.equal(magnifiedVirtual.u, -10);
  closeTo(magnifiedVirtual.v, 30);
  assert.equal(magnifiedVirtual.atFocus, false);
  closeTo(-magnifiedVirtual.v / magnifiedVirtual.u, 3);

  const concaveAtFocus = calculateMirrorImageDistance(15, -15);
  assert.equal(concaveAtFocus.u, -15);
  assert.equal(concaveAtFocus.v, null);
  assert.equal(concaveAtFocus.atFocus, true);
  assert.equal(concaveAtFocus.invalid, false);

  // Convex mirror: virtual erect diminished image behind the mirror.
  const convex = calculateMirrorImageDistance(30, 15);
  assert.equal(convex.u, -30);
  closeTo(convex.v, 10);
  closeTo(-convex.v / convex.u, 1 / 3);
  assert.equal(convex.atFocus, false);

  assert.deepEqual(calculateMirrorImageDistance(0, -15), { u: 0, v: null, atFocus: false, invalid: true });
  assert.deepEqual(calculateMirrorImageDistance(30, 0), { u: 0, v: null, atFocus: false, invalid: true });
});

test("lens focus and invalid-input boundaries are explicit", () => {
  const atFocus = calculateLensImageDistance(15, 15);
  assert.equal(atFocus.u, -15);
  assert.equal(atFocus.v, null);
  assert.equal(atFocus.atFocus, true);
  assert.deepEqual(calculateLensImageDistance(0, 15), { u: 0, v: null, atFocus: false, invalid: true });
  assert.deepEqual(calculateLensImageDistance(30, 0), { u: 0, v: null, atFocus: false, invalid: true });
  assert.equal(calculateLensImageDistance(Number.NaN, Number.POSITIVE_INFINITY).invalid, true);
});

test("vernier constants and reading use 50 VSD = 49 MSD", () => {
  closeTo(VERNIER_CONSTANTS.VSD_CM, 0.098);
  closeTo(VERNIER_CONSTANTS.LEAST_COUNT_CM, 0.002);
  const result = calculateVernierReading({ mainScale: 4.2, vernierDivision: 18, zeroError: 0.01 });
  closeTo(result.observedReading, 4.236);
  closeTo(result.correctedReading, 4.226);
  closeTo(result.coincidenceMainScaleCm, 6.0);
  assert.equal(result.vernierDivision, 18);
});

test("vernier clamps division bounds and applies signed zero error", () => {
  const low = calculateVernierReading({ mainScale: -5, vernierDivision: -2, zeroError: -0.02 });
  closeTo(low.correctedReading, 0.02);
  const high = calculateVernierReading({ mainScale: 99, vernierDivision: 99, zeroError: 99 });
  closeTo(high.observedReading, 10.098);
  closeTo(high.correctedReading, 9.998);
});

test("screw gauge default reading is 5.32 mm with 0.01 mm LC", () => {
  closeTo(SCREW_GAUGE_CONSTANTS.LEAST_COUNT_MM, 0.01);
  const result = calculateScrewGaugeReading({ pitchReading: 10, circularDivision: 32, zeroError: 0 });
  closeTo(result.pitchScaleMm, 5);
  closeTo(result.circularScaleMm, 0.32);
  closeTo(result.observedReading, 5.32);
  closeTo(result.correctedReading, 5.32);

  const corrected = calculateScrewGaugeReading({ pitchReading: 10, circularDivision: 32, zeroError: 0.01 });
  closeTo(corrected.correctedReading, 5.31);
  const clampedZeroError = calculateScrewGaugeReading({ pitchReading: 10, circularDivision: 32, zeroError: 0.1 });
  closeTo(clampedZeroError.zeroError, 0.05);
  closeTo(clampedZeroError.correctedReading, 5.27);
  const boundaries = calculateScrewGaugeReading({ pitchReading: -1, circularDivision: 100, zeroError: Number.NaN });
  assert.equal(boundaries.pitchReading, 0);
  assert.equal(boundaries.circularDivision, 49);
  closeTo(boundaries.observedReading, 0.49);
});

test("burette volume zero is at the top and capacity at the bottom", () => {
  const full = calculateBuretteGeometry(0, 50, false);
  const empty = calculateBuretteGeometry(50, 50, false);
  closeTo(buretteYForVolume(0, 50), full.scaleTop);
  closeTo(buretteYForVolume(50, 50), full.scaleBottom);
  closeTo(buretteYForVolume(25, 50), (full.scaleTop + full.scaleBottom) / 2);
  closeTo(buretteYForVolume(-10, 50), full.scaleTop);
  closeTo(buretteYForVolume(100, 50), full.scaleBottom);
  assert.ok(full.scaleTop < full.scaleBottom);
  assert.ok(empty.scaleBottom < empty.bottomY);
  assert.equal(BURETTE_LC_ML, 0.05);
});

test("burette reads lower meniscus for colorless and upper for colored liquid", () => {
  const colorless = calculateBuretteGeometry(32.45, 50, false);
  const colored = calculateBuretteGeometry(32.45, 50, true);
  assert.equal(colorless.readingLevel, "lower");
  assert.equal(colored.readingLevel, "upper");
  closeTo(colorless.readY, colorless.lowerMeniscusY);
  closeTo(colored.readY, colored.upperMeniscusY);
  closeTo(colorless.readY, colored.readY);
  assert.ok(colorless.upperMeniscusY < colorless.lowerMeniscusY);
  assert.ok(colored.upperMeniscusY < colored.lowerMeniscusY);
  assert.ok(colorless.hasLiquid);
  assert.ok(colorless.liquidHeight > 0);
  closeTo(colorless.volume, colored.volume);
  const invalid = calculateBuretteGeometry(Number.NaN, Number.POSITIVE_INFINITY, false);
  assert.ok(Number.isFinite(invalid.readY));
  assert.ok(invalid.capacity >= 1 && invalid.capacity <= 100);
});

test("colored meniscus depth >= 5 pixels for clear curvature", () => {
  const colored = calculateBuretteGeometry(32.45, 50, true);
  assert.ok(colored.lowerMeniscusY - colored.upperMeniscusY >= 5, `Colored meniscus depth is ${colored.lowerMeniscusY - colored.upperMeniscusY}, expected >= 5`);
  assert.ok(colored.upperMeniscusY < colored.lowerMeniscusY);
});

test("empty burette has no residual liquid and full burette has a column", () => {
  const full = calculateBuretteGeometry(0, 50, false);
  const empty = calculateBuretteGeometry(50, 50, false);
  assert.ok(full.hasLiquid);
  assert.ok(full.liquidHeight > 0);
  assert.equal(full.readY, full.scaleTop);
  assert.equal(empty.empty, true);
  assert.equal(empty.hasLiquid, false);
  assert.equal(empty.liquidHeight, 0);
  assert.equal(empty.readY, empty.scaleBottom);
  // Keep the full-scale graduation label inside the glass tube, above the stopcock.
  assert.ok(empty.scaleBottom + 8 <= empty.bottomY);
  assert.ok(empty.bottomY > empty.scaleBottom);
});

test("Snell's law helper keeps refraction inside the supported optical field", () => {
  const result = calculateRefraction(35, 1.5);
  closeTo(result.refractedAngle, 22.4815, 1e-3);
  closeTo(calculateRefraction(0, 1).refractedAngle, 0);
  const clamped = calculateRefraction(120, 0.5);
  assert.equal(clamped.incidence, 89);
  assert.equal(clamped.refractiveIndex, 1);
  assert.ok(Number.isFinite(clamped.refractedAngle));
});

test("meter bridge recovers a known resistance and handles zero length", () => {
  const result = calculateMeterBridge({ knownResistance: 10, unknownResistance: 15, balanceLength: 40 });
  closeTo(result.nullLength, 40);
  closeTo(result.calculatedUnknown, 15);
  assert.equal(calculateMeterBridge({ balanceLength: 0 }).calculatedUnknown, null);
  assert.ok(Number.isFinite(calculateMeterBridge({ knownResistance: Number.NaN }).nullLength));
});

test("microscope magnification and continuous focus values are bounded", () => {
  const focused = calculateMicroscopeReading({ eyepiece: 10, objective: 40, focus: 0.5 });
  assert.equal(focused.totalMagnification, 400);
  assert.equal(focused.focusPercent, 100);
  assert.equal(focused.blur, 0);
  const defocused = calculateMicroscopeReading({ eyepiece: 10, objective: 40, focus: 0 });
  assert.equal(defocused.focusPercent, 0);
  assert.equal(defocused.blur, 1);
  const invalid = calculateMicroscopeReading({ eyepiece: Number.NaN, objective: Number.POSITIVE_INFINITY, focus: Number.NaN });
  assert.equal(invalid.totalMagnification, 400);
  assert.equal(invalid.focus, 0.5);
});

test("osmometer rise is deterministic and clamped", () => {
  closeTo(calculateOsmometerRise(0.4, 30), 0.96);
  assert.equal(calculateOsmometerRise(0, 30), 0);
  assert.equal(calculateOsmometerRise(2, 100000), 100);
  assert.equal(calculateOsmometerRise(Number.NaN, Number.NaN), 0);
});

test("finiteNumber normalizes non-numeric input without throwing", () => {
  assert.equal(finiteNumber("2.5", 0), 2.5);
  assert.equal(finiteNumber(Number.NaN, 7), 7);
  assert.equal(finiteNumber(Number.POSITIVE_INFINITY, 7), 7);
  assert.equal(finiteNumber(undefined, 7), 7);
});
