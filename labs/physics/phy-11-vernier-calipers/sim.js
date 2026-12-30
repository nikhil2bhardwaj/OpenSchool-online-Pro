// Pure deterministic simulation for the Class 11 Vernier Calipers lab.
// SI units internally (m). Conversions to display units happen at presentation.

export const CONSTANTS = Object.freeze({
  VERNIER_LEAST_COUNT_CM: Object.freeze({ value: 0.002, unit: "cm", symbol: "LC", description: "Least count = 0.1 cm / 50." }),
  VERNIER_MSD_CM: Object.freeze({ value: 0.1, unit: "cm", symbol: "MSD", description: "Main scale division." }),
  VERNIER_VSD_CM: Object.freeze({ value: 0.098, unit: "cm", symbol: "VSD", description: "Vernier scale division = 49 MSD / 50." }),
  VERNIER_DIVISIONS: Object.freeze({ value: 50, unit: "div", symbol: "N", description: "Number of vernier divisions." }),
  PI: Object.freeze({ value: Math.PI, unit: "1", symbol: "pi", description: "Mathematical constant pi." })
});

const LC_CM = CONSTANTS.VERNIER_LEAST_COUNT_CM.value;
const MSD_CM = CONSTANTS.VERNIER_MSD_CM.value;
const VSD_CM = CONSTANTS.VERNIER_VSD_CM.value;
const DIVISIONS = CONSTANTS.VERNIER_DIVISIONS.value;
const PI = CONSTANTS.PI.value;

/**
 * Symmetric snap-to-step with NO negative half-step bias.
 */
function snapToStep(value, step) {
  if (!step || step <= 0) return value;
  const q = value / step;
  const r = q >= 0 ? Math.floor(q + 0.5) : Math.ceil(q - 0.5);
  return r * step;
}

const BASE_DEFAULTS = Object.freeze({
  mainScale: 2.5,
  vernierDivision: 18,
  zeroError: 0,
  beakerHeight: 8.0,
  zeroCorrectionApplied: 1,
  parallaxView: 0,
  eyeAligned: 1
});

export const NUMBER_BOUNDS = Object.freeze({
  mainScale: Object.freeze({ min: 0, max: 10, step: 0.1 }),
  vernierDivision: Object.freeze({ min: 0, max: 49, step: 1, integer: true }),
  zeroError: Object.freeze({ min: -0.1, max: 0.1, step: 0.01 }),
  beakerHeight: Object.freeze({ min: 5, max: 15, step: 0.1 }),
  zeroCorrectionApplied: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  parallaxView: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  eyeAligned: Object.freeze({ min: 0, max: 1, step: 1, integer: true })
});

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function clampAndSnap(key, value, fallback) {
  const bounds = NUMBER_BOUNDS[key];
  if (!bounds) return fallback !== undefined ? fallback : value;
  let v = value;
  if (!Number.isFinite(v)) v = fallback !== undefined ? fallback : bounds.min;
  if (v < bounds.min) v = bounds.min;
  if (v > bounds.max) v = bounds.max;
  if (bounds.integer) v = Math.round(v);
  else if (bounds.step) v = snapToStep(v, bounds.step);
  return v;
}

function normalizeState(raw = {}) {
  const merged = { ...BASE_DEFAULTS, ...(isObject(raw) ? raw : {}) };
  const out = {};
  for (const key of Object.keys(NUMBER_BOUNDS)) {
    out[key] = clampAndSnap(key, merged[key], BASE_DEFAULTS[key]);
  }
  for (const key of Object.keys(merged)) {
    if (!Object.hasOwn(NUMBER_BOUNDS, key)) out[key] = merged[key];
  }
  return out;
}

function number(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

const roundTo = (value, digits) => { const f = 10 ** digits; return Math.round(value * f) / f; };

const finite = (value) => {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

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
    return { ...state, zeroCorrectionApplied: 1, parallaxView: 0, eyeAligned: 1 };
  }
  if (action.type === "set" || action.type === "toggle") {
    const key = action.key;
    if (!Object.hasOwn(NUMBER_BOUNDS, key)) return { ...state };
    if (action.type === "toggle") {
      const b = NUMBER_BOUNDS[key];
      if (!b.integer) return { ...state };
      return { ...state, [key]: state[key] ? 0 : 1 };
    }
    const b = NUMBER_BOUNDS[key];
    let value = action.value;
    if (typeof value !== "number") value = Number(value);
    if (!Number.isFinite(value)) return { ...state };
    if (value < b.min) value = b.min;
    if (value > b.max) value = b.max;
    if (b.integer) value = Math.round(value);
    else if (b.step) value = snapToStep(value, b.step);
    value = roundTo(value, 6);
    if (Object.is(value, state[key])) return { ...state };
    return { ...state, [key]: value };
  }
  return { ...state };
}

export function evaluate(state) {
  const input = isObject(state) ? state : {};
  const mainScale = snapToStep(number(input.mainScale, 0, 10, BASE_DEFAULTS.mainScale), NUMBER_BOUNDS.mainScale.step);
  const vernierDivision = Math.round(number(input.vernierDivision, 0, 49, BASE_DEFAULTS.vernierDivision));
  const zeroErrorCm = snapToStep(number(input.zeroError, -0.1, 0.1, BASE_DEFAULTS.zeroError), NUMBER_BOUNDS.zeroError.step);
  const observedReadingCm = mainScale + vernierDivision * LC_CM;
  const correctionApplied = Boolean(input.zeroCorrectionApplied);
  const correctedDiameterCm = correctionApplied ? observedReadingCm - zeroErrorCm : observedReadingCm;
  const beakerHeightCm = snapToStep(number(input.beakerHeight, 5, 15, BASE_DEFAULTS.beakerHeight), NUMBER_BOUNDS.beakerHeight.step);

  const observedReadingM = observedReadingCm / 100;
  const correctedDiameterM = correctedDiameterCm / 100;
  const beakerHeightM = beakerHeightCm / 100;

  let volumeM3 = 0;
  let volumeCm3 = 0;
  if (correctedDiameterCm > 0) {
    volumeM3 = PI * (correctedDiameterM / 2) ** 2 * beakerHeightM;
    volumeCm3 = volumeM3 * 1e6;
  }

  const faults = [];
  if (Math.abs(zeroErrorCm) > 0.0001 && !correctionApplied) {
    const positive = zeroErrorCm > 0;
    faults.push({ code: positive ? "uncorrected_positive_zero_error" : "uncorrected_negative_zero_error",
      severity: "warning", message: positive ? "Positive zero error was not corrected." : "Negative zero error was not corrected.",
      hint: positive ? "Subtract the positive zero error from the observed reading." : "Add the magnitude of the negative zero error to the observed reading." });
  }
  if (input.parallaxView && !input.eyeAligned) faults.push({ code: "parallax_reading_offset", severity: "warning",
    message: "Parallax error from non-perpendicular viewing.", hint: "Align the eye perpendicular to the scale or compensate the offset." });
  if (correctedDiameterCm <= 0) faults.push({ code: "invalid_corrected_diameter", severity: "critical",
    message: "The corrected diameter must be positive.", hint: "Check the zero error and scale readings." });

  const canLog = faults.length === 0;
  return {
    observedReadingCm: roundTo(observedReadingCm, 3),
    correctedDiameterCm: roundTo(correctedDiameterCm, 3),
    volumeCm3: roundTo(volumeCm3, 2),
    zeroErrorCm: roundTo(zeroErrorCm, 3),
    beakerHeightCm: roundTo(beakerHeightCm, 1),
    msrCm: mainScale,
    vsrDiv: vernierDivision,
    observedReadingM: roundTo(observedReadingM, 9),
    correctedDiameterM: roundTo(correctedDiameterM, 9),
    volumeM3: roundTo(volumeM3, 12),
    zeroCorrectionApplied: correctionApplied ? 1 : 0,
    parallaxView: input.parallaxView ? 1 : 0,
    eyeAligned: input.eyeAligned ? 1 : 0,
    mainScale,
    beakerHeight: beakerHeightCm,
    faults,
    canLog,
    logBlockReason: canLog ? "" : faults.map((f) => f.message).join("; ")
  };
}

export function evaluateFaults(state) { return evaluate(state).faults; }

function row(d) {
  return { msrCm: d.msrCm, vsrDiv: d.vsrDiv, observedReadingCm: d.observedReadingCm, zeroErrorCm: d.zeroErrorCm,
    correctedDiameterCm: d.correctedDiameterCm, beakerHeightCm: d.beakerHeightCm, volumeCm3: d.volumeCm3,
    observedReadingM: d.observedReadingM, correctedDiameterM: d.correctedDiameterM, volumeM3: d.volumeM3 };
}

export function computeObservationRow(state) { const d = evaluate(state); return d.canLog ? row(d) : null; }
export function captureReading(state) { return computeObservationRow(state); }

function rowsFrom(input) {
  if (Array.isArray(input)) return input.map((t) => isObject(t) && isObject(t.values) ? t.values : t).filter(isObject);
  if (isObject(input)) return [isObject(input.values) ? input.values : evaluate(input)];
  return [];
}

function stats(rows, key) {
  const samples = rows.map((r) => finite(r[key])).filter((v) => v !== null);
  if (!samples.length) return null;
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const min = Math.min(...samples); const max = Math.max(...samples);
  return { mean, range: max - min, count: samples.length };
}

export function summarize(input = []) {
  if (input === null || input === undefined) input = [];
  const itemsArr = isObject(input) ? [input] : input;
  const rows = itemsArr
    .map((t) => (isObject(t) && isObject(t.values) ? t.values : t))
    .filter(isObject);
  if (!rows.length) return { items: [], values: {} };
  const diameter = stats(rows, "correctedDiameterCm");
  const volume = stats(rows, "volumeCm3");
  if (!diameter && !volume) return { items: [], values: {} };
  const values = { trials: rows.length };
  const items = [];
  for (const [key, s, label, unit, digits] of [
    ["correctedDiameterCm", diameter, "Mean corrected diameter", "cm", 3],
    ["volumeCm3", volume, "Mean internal volume", "cm^3", 2]
  ]) {
    if (!s) continue;
    values[key] = s.mean; values[`mean_${key}`] = s.mean; values[`range_${key}`] = s.range;
    if (key === "correctedDiameterCm") { values.mean = s.mean; values.range = s.range; }
    items.push({ label, value: `${s.mean.toFixed(digits)} ${unit}`, detail: `Range ${s.range.toFixed(digits)} ${unit} · ${s.count} value${s.count === 1 ? "" : "s"}` });
  }
  return { items, values };
}
