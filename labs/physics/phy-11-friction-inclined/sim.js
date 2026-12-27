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
  massKg: Object.freeze({ min: 0.5, max: 10 }),
  angleDeg: Object.freeze({ min: 0, max: 60 }),
  coefficientStatic: Object.freeze({ min: 0.1, max: 1 }),
  appliedForceN: Object.freeze({ min: 0, max: 50 }),
  suddenJerk: Object.freeze({ min: 0, max: 1, integer: true }),
  springHorizontal: Object.freeze({ min: 0, max: 1, integer: true })
});

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function createInitialState(config = {}) {
  const base = {
    massKg: 2,
    angleDeg: 30,
    coefficientStatic: 0.4,
    appliedForceN: 5,
    suddenJerk: 0,
    springHorizontal: 1
  };
  return { ...base, ...config };
}

export function step(state, action) {
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return { ...state };
  }
  if (action.type === "reset") {
    return createInitialState(action.config || {});
  }
  if (action.type === "resetFaults") {
    return { ...state, suddenJerk: 0, springHorizontal: 1 };
  }
  if (action.type === "set") {
    const key = action.key;
    if (Object.hasOwn(NUMBER_BOUNDS, key)) {
      const bounds = NUMBER_BOUNDS[key];
      let nextValue = clampNumber(action.value, bounds.min, bounds.max, 0);
      if (bounds.integer) nextValue = Math.round(nextValue);
      nextValue = roundTo(nextValue, 4);
      if (Object.is(nextValue, state[key])) return { ...state };
      return { ...state, [key]: nextValue };
    }
    return { ...state };
  }
  if (action.type === "toggle") {
    const key = action.key;
    if (Object.hasOwn(NUMBER_BOUNDS, key)) {
      return { ...state, [key]: state[key] ? 0 : 1 };
    }
    return { ...state };
  }
  return { ...state };
}

export function evaluate(state) {
  const input = state || {};
  const massKg = clampNumber(input.massKg, 0.5, 10, 2);
  const angleDeg = clampNumber(input.angleDeg, 0, 60, 30);
  const coefficientStatic = clampNumber(input.coefficientStatic, 0.1, 1, 0.4);
  const appliedForceN = clampNumber(input.appliedForceN, 0, 50, 5);
  const suddenJerk = Boolean(input.suddenJerk);
  const springHorizontal = Boolean(input.springHorizontal);

  const theta = angleDeg * Math.PI / 180;
  // SI intermediates: all forces in newtons using CONSTANTS.GRAVITY_M_S2.
  const normalForceN = massKg * GRAVITY * Math.cos(theta);
  const limitingFrictionN = coefficientStatic * normalForceN;
  const parallelWeightN = massKg * GRAVITY * Math.sin(theta);

  const faults = [];
  if (suddenJerk) {
    faults.push({
      code: "sudden_jerk_breaks_static_friction",
      severity: "warning",
      message: "A sudden jerk breaks static friction.",
      hint: "Pull slowly and steadily."
    });
  }
  if (!springHorizontal) {
    faults.push({
      code: "non_horizontal_pulley_string",
      severity: "warning",
      message: "The spring balance is not horizontal.",
      hint: "Align the spring balance horizontally."
    });
  }

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults.map((fault) => fault.message).join("; ");
  return {
    massKg: roundTo(massKg, 1),
    angleDeg: roundTo(angleDeg, 1),
    coefficientStatic: roundTo(coefficientStatic, 2),
    appliedForceN: roundTo(appliedForceN, 1),
    normalForceN: roundTo(normalForceN, 2),
    limitingFrictionN: roundTo(limitingFrictionN, 2),
    parallelWeightN: roundTo(parallelWeightN, 2),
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

// Aggregates persisted trials (each { values: row } or a legacy raw row) into
// result cards and placeholder values for dynamic viva questions.
export function summarize(trials = []) {
  const rows = rowsFrom(trials);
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
