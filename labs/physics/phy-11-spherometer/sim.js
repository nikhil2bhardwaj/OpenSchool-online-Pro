// Pure deterministic simulation for the Class 11 Spherometer lab.
import { clampNumber, finiteNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  SPHEROMETER_PITCH_MM: Object.freeze({ value: 1.0, unit: "mm", symbol: "p", description: "Axial advance of the central screw per full turn." }),
  SPHEROMETER_CIRCULAR_DIVISIONS: Object.freeze({ value: 100, unit: "div", symbol: "N", description: "Circular scale divisions on the spherometer thimble." }),
  SPHEROMETER_LEAST_COUNT_MM: Object.freeze({ value: 0.01, unit: "mm", symbol: "LC", description: "Least count = pitch / circular divisions = 0.01 mm." }),
  SPHEROMETER_MIN_LEG_SPACING_MM: Object.freeze({ value: 20, unit: "mm", symbol: "l_min", description: "Minimum practical leg spacing." }),
  SPHEROMETER_MAX_LEG_SPACING_MM: Object.freeze({ value: 80, unit: "mm", symbol: "l_max", description: "Maximum practical leg spacing." })
});

const PITCH_MM = CONSTANTS.SPHEROMETER_PITCH_MM.value;
const DIVISIONS = CONSTANTS.SPHEROMETER_CIRCULAR_DIVISIONS.value;
const LEAST_COUNT_MM = CONSTANTS.SPHEROMETER_LEAST_COUNT_MM.value;
const MIN_LEG = CONSTANTS.SPHEROMETER_MIN_LEG_SPACING_MM.value;
const MAX_LEG = CONSTANTS.SPHEROMETER_MAX_LEG_SPACING_MM.value;

export const NUMBER_BOUNDS = Object.freeze({
  legSpacing: Object.freeze({ min: 20, max: 80, step: 1, integer: true }),
  height: Object.freeze({ min: 0.1, max: 10, step: 0.1 }),
  baseLevel: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  backlash: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  backlashCompensated: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  flatGlassZeroMm: Object.freeze({ min: -1, max: 1, step: 0.01 }),
  flatGlassZeroApplied: Object.freeze({ min: 0, max: 1, step: 1, integer: true })
});

const BASE_DEFAULTS = Object.freeze({
  legSpacing: 50,
  height: 5,
  baseLevel: 1,
  backlash: 0,
  backlashCompensated: 1,
  flatGlassZeroMm: 0,
  flatGlassZeroApplied: 0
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
    return { ...state, baseLevel: 1, backlash: 0, backlashCompensated: 1 };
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
  const legSpacingMm = clampNumber(input.legSpacing, NUMBER_BOUNDS.legSpacing.min, NUMBER_BOUNDS.legSpacing.max, BASE_DEFAULTS.legSpacing);
  const heightMmRaw = clampNumber(input.height, NUMBER_BOUNDS.height.min, NUMBER_BOUNDS.height.max, BASE_DEFAULTS.height);
  const heightMm = snapToStep(heightMmRaw, NUMBER_BOUNDS.height.step);
  const baseLevel = input.baseLevel === undefined ? true : Boolean(input.baseLevel);
  const backlash = input.backlash === undefined ? false : Boolean(input.backlash);
  const backlashCompensated = input.backlashCompensated === undefined ? true : Boolean(input.backlashCompensated);
  const flatGlassZeroMmRaw = clampNumber(input.flatGlassZeroMm, NUMBER_BOUNDS.flatGlassZeroMm.min, NUMBER_BOUNDS.flatGlassZeroMm.max, BASE_DEFAULTS.flatGlassZeroMm);
  const flatGlassZeroMm = snapToStep(flatGlassZeroMmRaw, NUMBER_BOUNDS.flatGlassZeroMm.step);
  const flatGlassZeroApplied = Boolean(input.flatGlassZeroApplied);

  const effectiveHeightMm = flatGlassZeroApplied ? (heightMm - flatGlassZeroMm) : heightMm;
  const safeH = effectiveHeightMm > 0 ? effectiveHeightMm : NUMBER_BOUNDS.height.min;
  const legSpacingM = legSpacingMm / 1000;
  const heightM = safeH / 1000;
  const radiusM = legSpacingM * legSpacingM / (6 * heightM) + heightM / 2;
  const radiusMm = radiusM * 1000;
  const legTriangleAreaMm2 = (Math.sqrt(3) / 4) * legSpacingMm * legSpacingMm;

  // derive PSR (full turns) and CSR (0..99) from height reading
  const totalDivisions = Math.round(heightMm / LEAST_COUNT_MM);
  const pitchScaleMm = Math.floor(totalDivisions / DIVISIONS) * PITCH_MM;
  const circularDivision = totalDivisions % DIVISIONS;

  const faults = [];
  if (!baseLevel) faults.push({ code: "uneven_leg_base_plane", severity: "warning", message: "The three legs are not level on the spherical surface.", hint: "Level the spherometer base before reading h." });
  if (backlash && !backlashCompensated) faults.push({ code: "backlash_screw_play", severity: "warning", message: "Screw backlash was not compensated.", hint: "Rotate in one direction and compensate backlash before reading." });

  const canLog = faults.length === 0;
  return {
    legSpacing: Math.round(legSpacingMm),
    legSpacingMm: roundTo(legSpacingMm, 2),
    height: roundTo(heightMm, 3),
    heightMm: roundTo(heightMm, 3),
    baseLevel: baseLevel ? 1 : 0,
    backlash: backlash ? 1 : 0,
    backlashCompensated: backlashCompensated ? 1 : 0,
    flatGlassZeroMm: roundTo(flatGlassZeroMm, 2),
    flatGlassZeroApplied: flatGlassZeroApplied ? 1 : 0,
    effectiveHeightMm: roundTo(effectiveHeightMm, 3),
    pitchScaleMm: roundTo(pitchScaleMm, 2),
    circularDivision,
    radiusMm: roundTo(radiusMm, 2),
    legTriangleAreaMm2: roundTo(legTriangleAreaMm2, 2),
    legSpacingM: roundTo(legSpacingM, 9),
    heightM: roundTo(heightM, 9),
    radiusM: roundTo(radiusM, 12),
    sagittaH: roundTo(heightMm, 3),
    faults,
    canLog,
    logBlockReason: canLog ? "" : faults.map((f) => f.message).join("; ")
  };
}

export function evaluateFaults(state) { return evaluate(state).faults; }

function row(d) {
  return {
    legSpacing: d.legSpacing,
    legSpacingMm: d.legSpacingMm,
    height: d.height,
    heightMm: d.heightMm,
    baseLevel: d.baseLevel,
    backlash: d.backlash,
    backlashCompensated: d.backlashCompensated,
    flatGlassZeroMm: d.flatGlassZeroMm,
    flatGlassZeroApplied: d.flatGlassZeroApplied,
    effectiveHeightMm: d.effectiveHeightMm,
    pitchScaleMm: d.pitchScaleMm,
    circularDivision: d.circularDivision,
    radiusMm: d.radiusMm,
    legTriangleAreaMm2: d.legTriangleAreaMm2,
    legSpacingM: d.legSpacingM,
    heightM: d.heightM,
    radiusM: d.radiusM,
    sagittaH: d.sagittaH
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
  const radius = stats(rows, "radiusMm");
  const height = stats(rows, "heightMm");
  if (!radius && !height) return { items: [], values: {} };
  const values = { trials: rows.length };
  const items = [];
  if (radius) {
    values.radiusMm = radius.mean;
    values.mean_radiusMm = radius.mean;
    values.range_radiusMm = radius.range;
    values.mean = radius.mean;
    values.range = radius.range;
    items.push({ label: "Mean radius of curvature", value: `${radius.mean.toFixed(2)} mm`, detail: `Range ${radius.range.toFixed(2)} mm · ${radius.count} value${radius.count === 1 ? "" : "s"}` });
  }
  if (height) {
    values.heightMm = height.mean;
    values.mean_heightMm = height.mean;
    values.range_heightMm = height.range;
  }
  return { items, values };
}