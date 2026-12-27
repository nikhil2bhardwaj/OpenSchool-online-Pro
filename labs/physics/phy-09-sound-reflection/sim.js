// Pure deterministic simulation for the Class 9 sound reflection lab.
// Angles are positive magnitudes in degrees measured from the normal.
import { clampNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  PROTRACTOR_LEAST_COUNT_DEG: Object.freeze({
    value: 1, unit: "deg", symbol: "LC",
    description: "Least count of the protractor used to measure the incidence and reflection angles."
  })
});

const LC_DEG = CONSTANTS.PROTRACTOR_LEAST_COUNT_DEG.value;

const NUMBER_BOUNDS = Object.freeze({
  angleIncidenceDeg: Object.freeze({ min: 0, max: 90 }),
  angleReflectionDeg: Object.freeze({ min: 0, max: 90 }),
  bafflePresent: Object.freeze({ min: 0, max: 1, integer: true }),
  directLeakage: Object.freeze({ min: 0, max: 1, integer: true })
});

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function toFinite(value, fallback) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function createInitialState(config = {}) {
  const base = {
    angleIncidenceDeg: 45,
    angleReflectionDeg: 45,
    bafflePresent: 1,
    directLeakage: 0
  };
  return { ...base, ...(isObject(config) ? config : {}) };
}

export function step(state, action) {
  const current = isObject(state) ? state : createInitialState();
  if (!isObject(action) || typeof action.type !== "string") {
    return { ...current };
  }
  if (action.type === "reset") {
    return createInitialState(isObject(action.config) ? action.config : {});
  }
  if (action.type === "resetFaults") {
    return { ...current, bafflePresent: 1, directLeakage: 0 };
  }
  if (action.type === "set") {
    const key = action.key;
    if (Object.hasOwn(NUMBER_BOUNDS, key)) {
      const bounds = NUMBER_BOUNDS[key];
      let nextValue = clampNumber(action.value, bounds.min, bounds.max, 0);
      if (bounds.integer) nextValue = Math.round(nextValue);
      nextValue = roundTo(nextValue, 4);
      if (Object.is(nextValue, current[key])) return { ...current };
      return { ...current, [key]: nextValue };
    }
    return { ...current };
  }
  if (action.type === "toggle") {
    const key = action.key;
    if (Object.hasOwn(NUMBER_BOUNDS, key)) {
      return { ...current, [key]: current[key] ? 0 : 1 };
    }
    return { ...current };
  }
  return { ...current };
}

export function evaluate(state) {
  const input = isObject(state) ? state : {};
  const angleIncidenceDeg = clampNumber(input.angleIncidenceDeg, 0, 90, 45);
  const angleReflectionDeg = clampNumber(input.angleReflectionDeg, 0, 90, 45);
  const bafflePresent = Boolean(input.bafflePresent);
  const directLeakage = Boolean(input.directLeakage);

  // SI/display intermediates in degrees; difference is a nonnegative magnitude.
  const iDeg = toFinite(angleIncidenceDeg, 45);
  const rDeg = toFinite(angleReflectionDeg, 45);
  const angleDifferenceDeg = Math.abs(iDeg - rDeg);
  // Protractor least-count resolution of the difference (0 or LC step).
  const angleDifferenceResolvedDeg = Math.round(angleDifferenceDeg / LC_DEG) * LC_DEG;

  const faults = [];
  if (!bafflePresent || directLeakage) {
    faults.push({
      code: "direct_sound_leakage_without_baffle",
      severity: "warning",
      message: "Direct sound reaches the detector without the baffle.",
      hint: "Use the baffle to block the direct path."
    });
  }

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults.map((fault) => fault.message).join("; ");
  return {
    angleIncidenceDeg: roundTo(iDeg, 1),
    angleReflectionDeg: roundTo(rDeg, 1),
    angleDifferenceDeg: roundTo(angleDifferenceDeg, 1),
    angleDifferenceResolvedDeg: roundTo(angleDifferenceResolvedDeg, 1),
    protractorLeastCountDeg: LC_DEG,
    bafflePresent,
    directLeakage,
    faults,
    canLog,
    logBlockReason
  };
}

export function evaluateFaults(state) {
  return evaluate(state).faults;
}

function observationRowFromDerived(d) {
  return {
    // every spec observation_table column
    angleIncidenceDeg: d.angleIncidenceDeg,
    angleReflectionDeg: d.angleReflectionDeg,
    angleDifferenceDeg: d.angleDifferenceDeg,
    // graph x_key/y_key are covered above (angleIncidenceDeg, angleReflectionDeg).
    // protractor least-count metadata for downstream consumers.
    angleDifferenceResolvedDeg: d.angleDifferenceResolvedDeg,
    protractorLeastCountDeg: d.protractorLeastCountDeg
  };
}

export function computeObservationRow(state) {
  const derived = evaluate(state);
  if (!derived.canLog) return null;
  return observationRowFromDerived(derived);
}

export function captureReading(state) {
  return computeObservationRow(state);
}

function rowsFrom(input) {
  // Persisted arrays of { values: row } hosts, or legacy raw rows.
  if (Array.isArray(input)) {
    return input
      .map((t) => (isObject(t) && isObject(t.values) ? t.values : t))
      .filter(isObject);
  }
  if (isObject(input)) {
    return [isObject(input.values) ? input.values : evaluate(input)];
  }
  return [];
}

function stats(rows, key) {
  const samples = rows
    .map((r) => (r[key] === null || r[key] === undefined || r[key] === "" || typeof r[key] === "boolean" ? null : Number(r[key])))
    .filter((v) => v !== null && Number.isFinite(v));
  if (!samples.length) return null;
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  return { mean, range: max - min, min, max, count: samples.length };
}

export function summarize(input = []) {
  const rows = rowsFrom(input);
  if (!rows.length) return { items: [], values: {} };

  const incidence = stats(rows, "angleIncidenceDeg");
  const reflection = stats(rows, "angleReflectionDeg");
  const difference = stats(rows, "angleDifferenceDeg");
  if (!incidence && !reflection && !difference) return { items: [], values: {} };

  const values = { trials: rows.length };
  const items = [];

  // Primary result: mean angle difference (law of reflection verified when ~0).
  if (difference) {
    values.angleDifferenceDeg = difference.mean;
    values.mean_angleDifferenceDeg = difference.mean;
    values.range_angleDifferenceDeg = difference.range;
    values.mean = difference.mean;
    values.range = difference.range;
    items.push({
      label: "Mean angle difference Δ",
      value: `${difference.mean.toFixed(1)}°`,
      detail: `Range ${difference.range.toFixed(1)}° · ${difference.count} value${difference.count === 1 ? "" : "s"}`
    });
  }
  if (incidence) {
    values.angleIncidenceDeg = incidence.mean;
    values.mean_angleIncidenceDeg = incidence.mean;
    values.range_angleIncidenceDeg = incidence.range;
    items.push({
      label: "Mean angle of incidence i",
      value: `${incidence.mean.toFixed(1)}°`,
      detail: `Range ${incidence.range.toFixed(1)}° · ${incidence.count} value${incidence.count === 1 ? "" : "s"}`
    });
  }
  if (reflection) {
    values.angleReflectionDeg = reflection.mean;
    values.mean_angleReflectionDeg = reflection.mean;
    values.range_angleReflectionDeg = reflection.range;
    items.push({
      label: "Mean angle of reflection r",
      value: `${reflection.mean.toFixed(1)}°`,
      detail: `Range ${reflection.range.toFixed(1)}° · ${reflection.count} value${reflection.count === 1 ? "" : "s"}`
    });
  }
  return { items, values };
}
