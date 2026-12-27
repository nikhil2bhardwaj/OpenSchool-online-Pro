// Pure deterministic simulation for the Class 11 resonance tube lab.
import { clampNumber, finiteNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  PI: Object.freeze({
    value: Math.PI, unit: "1", symbol: "pi",
    description: "Mathematical constant pi."
  }),
  CM_PER_M: Object.freeze({
    value: 100, unit: "cm/m", symbol: "100",
    description: "Centimetres per metre for SI length conversion."
  })
});

const CM_PER_M = CONSTANTS.CM_PER_M.value;

const NUMBER_BOUNDS = Object.freeze({
  frequencyHz: Object.freeze({ min: 256, max: 512, integer: true }),
  l1Cm: Object.freeze({ min: 1, max: 40 }),
  l2Cm: Object.freeze({ min: 20, max: 120 }),
  missedFirstHarmonic: Object.freeze({ min: 0, max: 1, integer: true }),
  tuningForkTouching: Object.freeze({ min: 0, max: 1, integer: true })
});

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function createInitialState(config = {}) {
  const base = {
    frequencyHz: 512,
    l1Cm: 16.5,
    l2Cm: 51.0,
    missedFirstHarmonic: 0,
    tuningForkTouching: 0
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
    return { ...state, missedFirstHarmonic: 0, tuningForkTouching: 0 };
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
  const frequencyHz = clampNumber(input.frequencyHz, 256, 512, 512);
  const l1Cm = clampNumber(input.l1Cm, 1, 40, 16.5);
  const l2Cm = clampNumber(input.l2Cm, 20, 120, 51.0);
  const missedFirstHarmonic = Boolean(input.missedFirstHarmonic);
  const tuningForkTouching = Boolean(input.tuningForkTouching);

  // SI intermediates: lengths in metres, speed in m/s.
  const l1M = l1Cm / CM_PER_M;
  const l2M = l2Cm / CM_PER_M;
  const lengthDifferenceM = l2M - l1M;
  const invalidLength = !(lengthDifferenceM > 0);

  // v = 2 * nu * (l2 - l1), with lengths in metres giving v directly in m/s.
  const speedMPerS = invalidLength ? 0 : 2 * frequencyHz * lengthDifferenceM;
  // End correction e = (l2 - 3*l1)/2 computed in SI (metres), then converted to cm.
  const endCorrectionM = (l2M - 3 * l1M) / 2;
  const endCorrectionCm = endCorrectionM * CM_PER_M;

  const faults = [];
  if (missedFirstHarmonic) {
    faults.push({
      code: "missed_first_harmonic",
      severity: "warning",
      message: "The first resonance position was missed.",
      hint: "Lower the water level slowly from a high position."
    });
  }
  if (tuningForkTouching) {
    faults.push({
      code: "tuning_fork_touching_tube_rim",
      severity: "warning",
      message: "The tuning fork touches the tube rim.",
      hint: "Hold the fork just above the tube opening."
    });
  }
  if (invalidLength) {
    faults.push({
      code: "invalid_resonance_lengths",
      severity: "warning",
      message: "The second resonance length must exceed the first.",
      hint: "Record l2 greater than l1 for two distinct resonance positions."
    });
  }

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults.map((fault) => fault.message).join("; ");
  return {
    frequencyHz: roundTo(frequencyHz, 0),
    l1Cm: roundTo(l1Cm, 1),
    l2Cm: roundTo(l2Cm, 1),
    speedMPerS: roundTo(speedMPerS, 1),
    endCorrectionCm: roundTo(endCorrectionCm, 2),
    lengthDifferenceM: roundTo(lengthDifferenceM, 6),
    endCorrectionM: roundTo(endCorrectionM, 6),
    invalidLength,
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
    frequencyHz: derived.frequencyHz,
    l1Cm: derived.l1Cm,
    l2Cm: derived.l2Cm,
    speedMPerS: derived.speedMPerS,
    endCorrectionCm: derived.endCorrectionCm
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

  const speed = stats(rows, "speedMPerS");
  const endCorrection = stats(rows, "endCorrectionCm");
  if (!speed && !endCorrection) return { items: [], values: {} };

  const values = { trials: rows.length };
  const items = [];
  for (const [key, s, label, unit, digits] of [
    ["speedMPerS", speed, "Mean speed of sound v", "m/s", 1],
    ["endCorrectionCm", endCorrection, "Mean end correction e", "cm", 2]
  ]) {
    if (!s) continue;
    values[key] = s.mean;
    values[`mean_${key}`] = s.mean;
    values[`range_${key}`] = s.range;
    if (key === "speedMPerS") {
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
