// Pure deterministic simulation for the Class 11 Screw Gauge lab.
import { clampNumber, finiteNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  SCREW_GAUGE_PITCH_MM: Object.freeze({ value: 0.5, unit: "mm", symbol: "p", description: "Axial advance per full rotation." }),
  SCREW_GAUGE_CIRCULAR_DIVISIONS: Object.freeze({ value: 50, unit: "div", symbol: "N", description: "Circular scale divisions." }),
  SCREW_GAUGE_LEAST_COUNT_MM: Object.freeze({ value: 0.01, unit: "mm", symbol: "LC", description: "Least count = pitch / circular divisions." })
});

const PITCH_MM = CONSTANTS.SCREW_GAUGE_PITCH_MM.value;
const DIVISIONS = CONSTANTS.SCREW_GAUGE_CIRCULAR_DIVISIONS.value;
const LEAST_COUNT_MM = CONSTANTS.SCREW_GAUGE_LEAST_COUNT_MM.value;

export const NUMBER_BOUNDS = Object.freeze({
  pitchReading: Object.freeze({ min: 0, max: 20, step: 1, integer: true }),
  circularDivision: Object.freeze({ min: 0, max: 49, step: 1, integer: true }),
  zeroError: Object.freeze({ min: -0.05, max: 0.05, step: 0.01 }),
  zeroCorrectionApplied: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  ratchetUsed: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  overtightened: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  backlash: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  backlashCompensated: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  zeroErrorSignFlipped: Object.freeze({ min: 0, max: 1, step: 1, integer: true })
});

const BASE_DEFAULTS = Object.freeze({
  pitchReading: 10,
  circularDivision: 32,
  zeroError: 0,
  zeroCorrectionApplied: 1,
  ratchetUsed: 1,
  overtightened: 0,
  backlash: 0,
  backlashCompensated: 1,
  zeroErrorSignFlipped: 0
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
  const r = Math.round(value * factor + (value >= 0 ? 1e-9 : -1e-9)) / factor;
  return r === 0 ? 0 : r;
}

function clampAndSnap(key, value, fallback) {
  const bounds = NUMBER_BOUNDS[key];
  if (!bounds) return value;
  let v = clampNumber(value, bounds.min, bounds.max, fallback);
  if (bounds.integer) v = Math.round(v);
  else if (bounds.step) v = snapToStep(v, bounds.step);
  return roundTo(v, 6);
}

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

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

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
    return { ...state, zeroCorrectionApplied: 1, ratchetUsed: 1, overtightened: 0, backlash: 0, backlashCompensated: 1, zeroErrorSignFlipped: 0 };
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

export function computeScrewGaugeReading(observedMm, pitchMm, divisions) {
  const pitch = Number.isFinite(pitchMm) && pitchMm > 0 ? pitchMm : PITCH_MM;
  const divs = Number.isFinite(divisions) && divisions > 0 ? Math.round(divisions) : DIVISIONS;
  const lc = pitch / divs;
  const totalDivs = Math.round(Math.max(0, Number(observedMm) || 0) / lc);
  const pitchCount = Math.floor(totalDivs / divs);
  const psr = pitchCount * pitch;
  const csr = totalDivs % divs;
  return { totalDivs, pitchCount, psr, csr, observedMm: roundTo(totalDivs * lc, 6), leastCountMm: lc };
}

export function evaluate(state) {
  const input = isObject(state) ? state : {};
  const pitchReading = Math.round(clampNumber(input.pitchReading, NUMBER_BOUNDS.pitchReading.min, NUMBER_BOUNDS.pitchReading.max, BASE_DEFAULTS.pitchReading));
  const circularDivision = Math.round(clampNumber(input.circularDivision, NUMBER_BOUNDS.circularDivision.min, NUMBER_BOUNDS.circularDivision.max, BASE_DEFAULTS.circularDivision));
  const zeroErrorMm = snapToStep(clampNumber(input.zeroError, NUMBER_BOUNDS.zeroError.min, NUMBER_BOUNDS.zeroError.max, BASE_DEFAULTS.zeroError), NUMBER_BOUNDS.zeroError.step);
  const zeroCorrectionApplied = Boolean(input.zeroCorrectionApplied);
  const ratchetUsed = Boolean(input.ratchetUsed);
  const overtightened = Boolean(input.overtightened);
  const backlash = Boolean(input.backlash);
  const backlashCompensated = Boolean(input.backlashCompensated);
  const zeroErrorSignFlipped = Boolean(input.zeroErrorSignFlipped);

  const observedReadingMm = pitchReading * PITCH_MM + circularDivision * LEAST_COUNT_MM;
  const observedReadingM = observedReadingMm / 1000;
  const zeroErrorM = zeroErrorMm / 1000;

  let correctedReadingMm = observedReadingMm;
  if (zeroCorrectionApplied) {
    if (zeroErrorSignFlipped) {
      correctedReadingMm = observedReadingMm + zeroErrorMm;
    } else {
      correctedReadingMm = observedReadingMm - zeroErrorMm;
    }
  }
  const correctedReadingM = correctedReadingMm / 1000;

  const faults = [];
  if (Math.abs(zeroErrorMm) > 1e-9 && !zeroCorrectionApplied) {
    faults.push({ code: "uncorrected_zero_error", severity: "warning", message: "Nonzero zero error was not corrected.", hint: "Enable zero-error correction and subtract the signed zero error." });
  }
  if (backlash && !backlashCompensated) {
    faults.push({ code: "backlash_error_reverse_turn", severity: "warning", message: "Backlash from reversing the thimble was not compensated.", hint: "Rotate in one direction and compensate backlash before reading." });
  }
  if (overtightened && !ratchetUsed) {
    faults.push({ code: "overtightened_without_ratchet", severity: "critical", message: "The screw was overtightened without using the ratchet.", hint: "Use the ratchet to avoid deforming the sample." });
  }
  if (zeroErrorSignFlipped) {
    faults.push({ code: "zero_error_sign_flip", severity: "warning", message: "The zero-error sign was flipped during correction.", hint: "Subtract the signed zero error; do not reverse its sign." });
  }

  const canLog = faults.length === 0;
  return {
    pitchReading,
    circularDivision,
    zeroError: zeroErrorMm,
    zeroErrorMm: roundTo(zeroErrorMm, 6),
    observedReadingMm: roundTo(observedReadingMm, 6),
    correctedReadingMm: roundTo(correctedReadingMm, 6),
    observedReadingM: roundTo(observedReadingM, 9),
    correctedReadingM: roundTo(correctedReadingM, 9),
    zeroErrorM: roundTo(zeroErrorM, 9),
    zeroCorrectionApplied: zeroCorrectionApplied ? 1 : 0,
    ratchetUsed: ratchetUsed ? 1 : 0,
    overtightened: overtightened ? 1 : 0,
    backlash: backlash ? 1 : 0,
    backlashCompensated: backlashCompensated ? 1 : 0,
    zeroErrorSignFlipped: zeroErrorSignFlipped ? 1 : 0,
    faults,
    canLog,
    logBlockReason: canLog ? "" : faults.map((f) => f.message).join("; ")
  };
}

export function evaluateFaults(state) { return evaluate(state).faults; }

function row(d) {
  return {
    pitchReading: d.pitchReading,
    circularDivision: d.circularDivision,
    observedReadingMm: d.observedReadingMm,
    zeroErrorMm: d.zeroErrorMm,
    correctedReadingMm: d.correctedReadingMm,
    observedReadingM: d.observedReadingM,
    zeroErrorM: d.zeroErrorM,
    correctedReadingM: d.correctedReadingM
  };
}

export function computeObservationRow(state) { const d = evaluate(state); return d.canLog ? row(d) : null; }
export function captureReading(state) { return computeObservationRow(state); }

function rowsFrom(input) {
  if (Array.isArray(input)) return input.map((t) => isObject(t) && isObject(t.values) ? t.values : t).filter(isObject);
  if (isObject(input)) return [isObject(input.values) ? input.values : evaluate(input)];
  return [];
}

function stats(rows, key) {
  const samples = rows.map((r) => finiteNumber(r[key], null)).filter((v) => v !== null);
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
  const corrected = stats(rows, "correctedReadingMm");
  const observed = stats(rows, "observedReadingMm");
  if (!corrected && !observed) return { items: [], values: {} };
  const values = { trials: rows.length };
  const items = [];
  if (corrected) {
    values.correctedReadingMm = corrected.mean;
    values.mean_correctedReadingMm = corrected.mean;
    values.range_correctedReadingMm = corrected.range;
    values.mean = corrected.mean;
    values.range = corrected.range;
    items.push({ label: "Mean corrected reading", value: `${corrected.mean.toFixed(3)} mm`, detail: `Range ${corrected.range.toFixed(3)} mm · ${corrected.count} value${corrected.count === 1 ? "" : "s"}` });
  }
  if (observed) {
    values.observedReadingMm = observed.mean;
    values.mean_observedReadingMm = observed.mean;
    values.range_observedReadingMm = observed.range;
  }
  return { items, values };
}