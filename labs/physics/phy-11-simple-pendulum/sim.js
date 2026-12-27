// Pure deterministic simulation for the Class 11 simple pendulum lab.
// SI units are used internally (m, s); cm aliases are presentation only.
import { clampNumber, finiteNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  PI: Object.freeze({
    value: Math.PI, unit: "1", symbol: "pi",
    description: "Mathematical constant pi."
  }),
  OSCILLATION_COUNT: Object.freeze({
    value: 20, unit: "osc", symbol: "n",
    description: "Number of oscillations timed for one trial."
  }),
  // SI form of g = 4*pi^2*L/T^2 with L in metres and T in seconds.
  GRAVITY_EQUATION: Object.freeze({
    value: "g = 4 * pi^2 * L_m / T_s^2",
    unit: "m/s^2",
    symbol: "g",
    description: "Acceleration due to gravity from the pendulum period."
  })
});

const NUMBER_BOUNDS = Object.freeze({
  stringLength: Object.freeze({ min: 60, max: 100 }),
  bobRadius: Object.freeze({ min: 1, max: 2 }),
  includeBobRadius: Object.freeze({ min: 0, max: 1, integer: true }),
  amplitudeDeg: Object.freeze({ min: 5, max: 20 }),
  conical: Object.freeze({ min: 0, max: 1, integer: true }),
  measuredTime20: Object.freeze({ min: 20, max: 60 })
});

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function createInitialState(config = {}) {
  const base = {
    stringLength: 80,
    bobRadius: 1.2,
    includeBobRadius: 1,
    amplitudeDeg: 10,
    conical: 0,
    measuredTime20: 36.0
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
    return { ...state, amplitudeDeg: 10, conical: 0, includeBobRadius: 1 };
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
  const stringLength = clampNumber(input.stringLength, 60, 100, 80);
  const bobRadius = clampNumber(input.bobRadius, 1, 2, 1.2);
  const includeBobRadius = Boolean(input.includeBobRadius);
  const effectiveLengthCm = includeBobRadius ? stringLength + bobRadius : stringLength;
  const amplitudeDeg = clampNumber(input.amplitudeDeg, 5, 20, 10);
  const conical = Boolean(input.conical);
  const measuredTime20 = clampNumber(input.measuredTime20, 20, 60, 36);
  const periodS = measuredTime20 / 20;
  const periodSquaredS2 = periodS ** 2;
  // SI intermediates: L in metres, T in seconds, g in m/s^2.
  const effectiveLengthM = effectiveLengthCm / 100;
  const gMPerS2 = periodSquaredS2 > 0
    ? (4 * Math.PI ** 2 * effectiveLengthM) / periodSquaredS2
    : 0;
  const gCmS2 = gMPerS2 * 100;

  const faults = [];
  if (amplitudeDeg > 15) {
    faults.push({
      code: "large_amplitude_non_shm",
      severity: "warning",
      message: "Amplitude exceeds the small-angle SHM limit.",
      hint: "Keep amplitude below about 15 degrees."
    });
  }
  if (conical) {
    faults.push({
      code: "conical_swing_spin",
      severity: "warning",
      message: "The bob swings conically instead of in one plane.",
      hint: "Ensure the pendulum swings in a single vertical plane."
    });
  }
  if (!includeBobRadius && bobRadius > 0) {
    faults.push({
      code: "forgot_bob_radius_in_length",
      severity: "warning",
      message: "Bob radius is not included in the effective length.",
      hint: "Measure L to the centre of the bob."
    });
  }
  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults.map((fault) => fault.message).join("; ");
  return {
    stringLengthCm: roundTo(stringLength, 1),
    bobRadiusCm: roundTo(bobRadius, 1),
    effectiveLengthCm: roundTo(effectiveLengthCm, 1),
    effectiveLengthM: roundTo(effectiveLengthM, 6),
    amplitudeDeg: roundTo(amplitudeDeg, 1),
    conical: conical ? 1 : 0,
    time20S: roundTo(measuredTime20, 1),
    periodS: roundTo(periodS, 3),
    periodSquaredS2: roundTo(periodSquaredS2, 3),
    gCmS2: roundTo(gCmS2, 1),
    gMPerS2: roundTo(gMPerS2, 4),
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
    stringLengthCm: derived.stringLengthCm,
    bobRadiusCm: derived.bobRadiusCm,
    effectiveLengthCm: derived.effectiveLengthCm,
    effectiveLengthM: derived.effectiveLengthM,
    time20S: derived.time20S,
    periodS: derived.periodS,
    periodSquaredS2: derived.periodSquaredS2,
    gCmS2: derived.gCmS2,
    gMPerS2: derived.gMPerS2
  };
}

export function captureReading(state) {
  return computeObservationRow(state);
}

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const finite = (value) => {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

function rowsFrom(input) {
  if (Array.isArray(input)) {
    return input
      .map((trial) => (isObject(trial) && isObject(trial.values) ? trial.values : trial))
      .filter(isObject);
  }
  if (isObject(input)) {
    return [isObject(input.values) ? input.values : evaluate(input)];
  }
  return [];
}

function stats(rows, key) {
  const samples = rows.map((row) => finite(row[key])).filter((value) => value !== null);
  if (!samples.length) return null;
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  return { mean, range: max - min, min, max, count: samples.length };
}

export function summarize(input = []) {
  const rows = rowsFrom(input);
  if (!rows.length) return { items: [], values: {} };
  const length = stats(rows, "effectiveLengthCm");
  const periodSquared = stats(rows, "periodSquaredS2");
  const gSI = stats(rows, "gMPerS2");
  const gCm = stats(rows, "gCmS2");
  if (!length && !periodSquared && !gSI && !gCm) return { items: [], values: {} };

  const values = { trials: rows.length };
  const items = [];
  const primaryG = gSI || gCm;
  if (primaryG) {
    const gValue = gSI ? primaryG.mean : primaryG.mean / 100;
    values.g = gValue;
    values.mean_gMPerS2 = gValue;
    items.push({
      label: "Mean g",
      value: `${gValue.toFixed(3)} m/s^2`,
      detail: `Range ${(primaryG.range / (gSI ? 1 : 100)).toFixed(4)} m/s^2 · ${primaryG.count} value${primaryG.count === 1 ? "" : "s"}`
    });
  }
  if (length) {
    values.effectiveLengthCm = length.mean;
    values.mean_effectiveLengthCm = length.mean;
    values.range_effectiveLengthCm = length.range;
    items.push({
      label: "Mean effective length",
      value: `${length.mean.toFixed(1)} cm`,
      detail: `Range ${length.range.toFixed(1)} cm · ${length.count} value${length.count === 1 ? "" : "s"}`
    });
  }
  if (periodSquared) {
    values.periodSquaredS2 = periodSquared.mean;
    values.mean_periodSquaredS2 = periodSquared.mean;
    values.range_periodSquaredS2 = periodSquared.range;
  }
  if (gCm) {
    values.gCmS2 = gCm.mean;
    values.mean_gCmS2 = gCm.mean;
    values.range_gCmS2 = gCm.range;
  } else if (gSI) {
    values.gCmS2 = gSI.mean * 100;
    values.mean_gCmS2 = gSI.mean * 100;
    values.range_gCmS2 = gSI.range * 100;
  }
  if (gSI) {
    values.gMPerS2 = gSI.mean;
    values.mean_gMPerS2 = gSI.mean;
    values.range_gMPerS2 = gSI.range;
  } else if (gCm) {
    values.gMPerS2 = gCm.mean / 100;
    values.mean_gMPerS2 = gCm.mean / 100;
    values.range_gMPerS2 = gCm.range / 100;
  }
  return { items, values };
}
