// Pure deterministic simulation for the Class 11 friction on inclined plane lab.
import { clampNumber, finiteNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  GRAVITY_M_S2: Object.freeze({
    value: 9.8, unit: "m/s^2", symbol: "g",
    description: "Acceleration due to gravity."
  })
});

const GRAVITY = CONSTANTS.GRAVITY_M_S2.value;

const NUMBER_BOUNDS = Object.freeze({
  massKg: Object.freeze({ min: 0.5, max: 10, step: 0.1 }),
  angleDeg: Object.freeze({ min: 0, max: 60, step: 1 }),
  coefficientStatic: Object.freeze({ min: 0.1, max: 1, step: 0.01 }),
  coefficientKinetic: Object.freeze({ min: 0.05, max: 0.9, step: 0.01 }),
  appliedForceN: Object.freeze({ min: 0, max: 50, step: 0.1 }),
  suddenJerk: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  springParallel: Object.freeze({ min: 0, max: 1, step: 1, integer: true })
});

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function stepDecimals(step) {
  const s = String(step);
  if (s.includes(".")) return s.split(".")[1].length;
  return 0;
}
function snapToStep(value, step) {
  if (!step || step <= 0) return value;
  const decimals = stepDecimals(step);
  const factor = 10 ** decimals;
  return Math.round(value * factor + 1e-9) / factor;
}

function clampAndSnap(key, value, fallback) {
  const bounds = NUMBER_BOUNDS[key];
  if (!bounds) return value;
  let v = clampNumber(value, bounds.min, bounds.max, fallback);
  if (bounds.integer) v = Math.round(v);
  else if (bounds.step) v = snapToStep(v, bounds.step);
  return roundTo(v, 6);
}

const BASE_DEFAULTS = Object.freeze({
  massKg: 2,
  angleDeg: 30,
  coefficientStatic: 0.4,
  coefficientKinetic: 0.3,
  appliedForceN: 5,
  suddenJerk: 0,
  springParallel: 1
});

function normalizeState(raw = {}) {
  const merged = { ...BASE_DEFAULTS, ...(raw || {}) };
  const out = {};
  for (const key of Object.keys(NUMBER_BOUNDS)) {
    out[key] = clampAndSnap(key, merged[key], BASE_DEFAULTS[key]);
  }
  for (const key of Object.keys(merged)) {
    if (!Object.hasOwn(NUMBER_BOUNDS, key)) out[key] = merged[key];
  }
  return out;
}

export function createInitialState(config = {}) {
  return normalizeState(config);
}

export function step(state, action) {
  if (state === null || state === undefined || typeof state !== "object") {
    state = createInitialState();
  }
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return { ...state };
  }
  if (action.type === "reset") {
    return createInitialState(action.config || {});
  }
  if (action.type === "resetFaults") {
    return { ...state, suddenJerk: 0, springParallel: 1 };
  }
  if (action.type === "set") {
    const key = action.key;
    if (Object.hasOwn(NUMBER_BOUNDS, key)) {
      const bounds = NUMBER_BOUNDS[key];
      let nextValue = clampNumber(action.value, bounds.min, bounds.max, state[key]);
      if (bounds.integer) nextValue = Math.round(nextValue);
      else if (bounds.step) nextValue = snapToStep(nextValue, bounds.step);
      nextValue = roundTo(nextValue, 6);
      if (Object.is(nextValue, state[key])) return { ...state };
      return { ...state, [key]: nextValue };
    }
    return { ...state };
  }
  if (action.type === "toggle") {
    const key = action.key;
    if (Object.hasOwn(NUMBER_BOUNDS, key) && NUMBER_BOUNDS[key].integer) {
      return { ...state, [key]: state[key] ? 0 : 1 };
    }
    return { ...state };
  }
  return { ...state };
}

export function evaluate(state) {
  const input = (state && typeof state === "object") ? state : {};
  const massKg = clampNumber(input.massKg, 0.5, 10, 2);
  const angleDeg = clampNumber(input.angleDeg, 0, 60, 30);
  const coefficientStatic = clampNumber(input.coefficientStatic, 0.1, 1, 0.4);
  const coefficientKinetic = clampNumber(input.coefficientKinetic, 0.05, 0.9, 0.3);
  const appliedForceN = clampNumber(input.appliedForceN, 0, 50, 5);
  const suddenJerk = Boolean(input.suddenJerk);
  const springParallel = input.springParallel === undefined ? true : Boolean(input.springParallel);

  const theta = angleDeg * Math.PI / 180;
  const normalForceN = massKg * GRAVITY * Math.cos(theta);
  const limitingFrictionN = coefficientStatic * normalForceN;
  const kineticFrictionN = coefficientKinetic * normalForceN;
  const parallelWeightN = massKg * GRAVITY * Math.sin(theta);

  // Driving tendency along plane: positive = up-plane.
  const driveForceN = appliedForceN - parallelWeightN;

  const faults = [];
  if (suddenJerk) {
    faults.push({
      code: "sudden_jerk_breaks_static_friction",
      severity: "warning",
      message: "A sudden jerk breaks static friction.",
      hint: "Pull slowly and steadily."
    });
  }
  if (!springParallel) {
    faults.push({
      code: "non_parallel_pull",
      severity: "warning",
      message: "The spring balance is not parallel to the inclined plane.",
      hint: "Align the spring balance parallel to the inclined plane."
    });
  }

  let slipping = false;
  let slipDirection = "none";
  let staticFrictionN = 0;
  let netForceN = 0;
  let accelerationMps2 = 0;

  if (Math.abs(driveForceN) <= limitingFrictionN + 1e-9) {
    // Static regime.
    slipping = false;
    slipDirection = "none";
    staticFrictionN = -driveForceN; // = parallelWeightN - appliedForceN
    netForceN = 0;
    accelerationMps2 = 0;
  } else if (driveForceN > limitingFrictionN) {
    // Up-plane slip.
    slipping = true;
    slipDirection = "up";
    staticFrictionN = 0;
    netForceN = appliedForceN - parallelWeightN - kineticFrictionN;
    accelerationMps2 = netForceN / massKg;
  } else {
    // Down-plane slip.
    slipping = true;
    slipDirection = "down";
    staticFrictionN = 0;
    netForceN = appliedForceN - parallelWeightN + kineticFrictionN;
    accelerationMps2 = netForceN / massKg;
  }

  const angleReposeDeg = Math.atan(coefficientStatic) * 180 / Math.PI;
  const limitingUpPlanePullN = parallelWeightN + limitingFrictionN;

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults.map((f) => f.message).join("; ");

  return {
    massKg: roundTo(massKg, 1),
    angleDeg: roundTo(angleDeg, 1),
    coefficientStatic: roundTo(coefficientStatic, 2),
    coefficientKinetic: roundTo(coefficientKinetic, 2),
    appliedForceN: roundTo(appliedForceN, 1),
    normalForceN: roundTo(normalForceN, 2),
    limitingFrictionN: roundTo(limitingFrictionN, 2),
    kineticFrictionN: roundTo(kineticFrictionN, 2),
    parallelWeightN: roundTo(parallelWeightN, 2),
    driveForceN: roundTo(driveForceN, 2),
    staticFrictionN: roundTo(staticFrictionN, 2),
    netForceN: roundTo(netForceN, 2),
    accelerationMps2: roundTo(accelerationMps2, 3),
    slipping,
    slipDirection,
    angleReposeDeg: roundTo(angleReposeDeg, 2),
    limitingUpPlanePullN: roundTo(limitingUpPlanePullN, 2),
    faults,
    canLog,
    logBlockReason
  };
}

export function evaluateFaults(state) {
  return evaluate(state).faults;
}

export function computeObservationRow(state) {
  const derived = evaluate(state);
  if (!derived.canLog) return null;
  return {
    massKg: derived.massKg,
    angleDeg: derived.angleDeg,
    normalForceN: derived.normalForceN,
    limitingFrictionN: derived.limitingFrictionN,
    parallelWeightN: derived.parallelWeightN,
    coefficientStatic: derived.coefficientStatic,
    appliedForceN: derived.appliedForceN
  };
}

export function captureReading(state) {
  return computeObservationRow(state);
}

function rowsFrom(input) {
  if (!Array.isArray(input)) return [];
  return input
    .map((trial) => (trial && typeof trial === "object" && trial.values ? trial.values : trial))
    .filter((row) => row && typeof row === "object");
}

function stats(rows, key) {
  const samples = rows
    .map((row) => finiteNumber(row[key], NaN))
    .filter((value) => Number.isFinite(value));
  if (!samples.length) return null;
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  return { mean, range: max - min, count: samples.length };
}

export function summarize(trials = []) {
  let input = trials;
  if (input === null || input === undefined) input = [];
  if (!Array.isArray(input)) input = [input];
  const rows = rowsFrom(input);
  if (!rows.length) return { items: [], values: {} };

  const normal = stats(rows, "normalForceN");
  const friction = stats(rows, "limitingFrictionN");
  const parallel = stats(rows, "parallelWeightN");
  if (!normal && !friction && !parallel) return { items: [], values: {} };

  const values = { trials: rows.length };
  const items = [];
  for (const [key, s, label, unit, digits] of [
    ["normalForceN", normal, "Mean normal force N", "N", 2],
    ["limitingFrictionN", friction, "Mean limiting friction f_max", "N", 2],
    ["parallelWeightN", parallel, "Mean downhill component mg sin theta", "N", 2]
  ]) {
    if (!s) continue;
    values[key] = s.mean;
    values[`mean_${key}`] = s.mean;
    values[`range_${key}`] = s.range;
    if (key === "parallelWeightN") {
      values.mean = s.mean;
      values.range = s.range;
    }
    items.push({
      label,
      value: `${s.mean.toFixed(digits)} ${unit}`,
      detail: `Range ${s.range.toFixed(digits)} ${unit} · ${s.count} value${s.count === 1 ? "" : "s"}`
    });
  }
  return { items, values };
}