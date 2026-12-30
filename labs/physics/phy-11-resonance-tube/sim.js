// Pure deterministic simulation for the Class 11 resonance tube lab.
import { clampNumber, finiteNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  CM_PER_M: Object.freeze({
    value: 100, unit: "cm/m", symbol: "100",
    description: "Centimetres per metre for SI length conversion."
  })
});

const CM_PER_M = CONSTANTS.CM_PER_M.value;

export const NUMBER_BOUNDS = Object.freeze({
  frequencyHz: Object.freeze({ min: 256, max: 512, step: 1, integer: true }),
  l1Cm: Object.freeze({ min: 1, max: 40, step: 0.1 }),
  l2Cm: Object.freeze({ min: 20, max: 120, step: 0.1 }),
  missedFirstHarmonic: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  tuningForkTouching: Object.freeze({ min: 0, max: 1, step: 1, integer: true })
});

const BASE_DEFAULTS = Object.freeze({
  frequencyHz: 512,
  l1Cm: 16.5,
  l2Cm: 51.0,
  missedFirstHarmonic: 0,
  tuningForkTouching: 0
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
  const stepFactor = Math.round(step * factor);
  const steps = Math.round((value * factor) / stepFactor);
  const r = (steps * stepFactor) / factor;
  return r === 0 ? 0 : r;
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function normalizeState(raw = {}) {
  const merged = { ...BASE_DEFAULTS, ...(isObject(raw) ? raw : {}) };
  const out = {};
  for (const key of Object.keys(NUMBER_BOUNDS)) {
    const bounds = NUMBER_BOUNDS[key];
    let v = merged[key];
    if (v === undefined) v = BASE_DEFAULTS[key];
    v = clampNumber(v, bounds.min, bounds.max, BASE_DEFAULTS[key]);
    if (bounds.integer) v = Math.round(v);
    else if (bounds.step) v = snapToStep(v, bounds.step);
    out[key] = roundTo(v, 6);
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
  if (state === null || state === undefined || typeof state !== "object" || Array.isArray(state)) {
    state = createInitialState();
  }
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return { ...state };
  }
  if (action.type === "reset") {
    return createInitialState(isObject(action.config) ? action.config : {});
  }
  if (action.type === "resetFaults") {
    const next = { ...state, missedFirstHarmonic: 0, tuningForkTouching: 0 };
    if (!(Number(next.l2Cm) > Number(next.l1Cm))) {
      next.l1Cm = 16.5;
      next.l2Cm = 51.0;
    }
    return next;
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
  const input = isObject(state) ? state : {};
  const frequencyHz = clampNumber(input.frequencyHz, NUMBER_BOUNDS.frequencyHz.min, NUMBER_BOUNDS.frequencyHz.max, BASE_DEFAULTS.frequencyHz);
  const l1Cm = snapToStep(clampNumber(input.l1Cm, NUMBER_BOUNDS.l1Cm.min, NUMBER_BOUNDS.l1Cm.max, BASE_DEFAULTS.l1Cm), NUMBER_BOUNDS.l1Cm.step);
  const l2Cm = snapToStep(clampNumber(input.l2Cm, NUMBER_BOUNDS.l2Cm.min, NUMBER_BOUNDS.l2Cm.max, BASE_DEFAULTS.l2Cm), NUMBER_BOUNDS.l2Cm.step);
  const missedFirstHarmonic = Boolean(input.missedFirstHarmonic);
  const tuningForkTouching = Boolean(input.tuningForkTouching);

  const l1M = l1Cm / CM_PER_M;
  const l2M = l2Cm / CM_PER_M;
  const lengthDifferenceM = l2M - l1M;
  const invalidLength = !(lengthDifferenceM > 0);

  const speedMPerS = invalidLength ? 0 : 2 * frequencyHz * lengthDifferenceM;
  const endCorrectionM = (l2M - 3 * l1M) / 2;
  const endCorrectionCm = endCorrectionM * CM_PER_M;
  const negativeEndCorrection = endCorrectionM < 0;

  const faults = [];
  if (missedFirstHarmonic) {
    faults.push({ code: "missed_first_harmonic", severity: "warning", message: "The first resonance position was missed.", hint: "Lower the water level slowly from a high position." });
  }
  if (tuningForkTouching) {
    faults.push({ code: "tuning_fork_touching_tube_rim", severity: "warning", message: "The tuning fork touches the tube rim.", hint: "Hold the fork just above the tube opening." });
  }
  if (invalidLength) {
    faults.push({ code: "invalid_resonance_lengths", severity: "warning", message: "The second resonance length must exceed the first.", hint: "Record l2 greater than l1 for two distinct resonance positions." });
  }

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults.map((f) => f.message).join("; ");
  return {
    frequencyHz: roundTo(frequencyHz, 0),
    l1Cm: roundTo(l1Cm, 1),
    l2Cm: roundTo(l2Cm, 1),
    speedMPerS: roundTo(speedMPerS, 1),
    endCorrectionCm: roundTo(endCorrectionCm, 2),
    lengthDifferenceM: roundTo(lengthDifferenceM, 6),
    endCorrectionM: roundTo(endCorrectionM, 6),
    invalidLength,
    invalid_resonance_lengths: invalidLength,
    negativeEndCorrection,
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
  if (input === null || input === undefined) return [];
  if (typeof input === "string" || typeof input === "number" || typeof input === "boolean") return [];
  const itemsArr = Array.isArray(input) ? input : (isObject(input) ? [input] : []);
  return itemsArr.map((t) => (isObject(t) && isObject(t.values) ? t.values : t)).filter(isObject);
}

function stats(rows, key) {
  const samples = rows
    .map((r) => {
      const v = r[key];
      if (v === null || v === undefined || v === "" || typeof v === "boolean") return null;
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    })
    .filter((v) => v !== null);
  if (!samples.length) return null;
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  return { mean, range: max - min, count: samples.length };
}

export function summarize(input = []) {
  if (input === null || input === undefined) input = [];
  const rows = rowsFrom(input);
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