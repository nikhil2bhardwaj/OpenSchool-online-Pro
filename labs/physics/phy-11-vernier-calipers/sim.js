// Pure deterministic simulation for the Class 11 Vernier Calipers lab.
export const CONSTANTS = Object.freeze({
  VERNIER_LEAST_COUNT_CM: Object.freeze({ value: 0.002, unit: "cm", symbol: "LC", description: "Least count = 0.1 cm / 50." }),
  VERNIER_MSD_CM: Object.freeze({ value: 0.1, unit: "cm", symbol: "MSD", description: "Main scale division." }),
  VERNIER_VSD_CM: Object.freeze({ value: 0.098, unit: "cm", symbol: "VSD", description: "Vernier scale division = 49 MSD / 50." }),
  VERNIER_DIVISIONS: Object.freeze({ value: 50, unit: "div", symbol: "N", description: "Number of vernier divisions." }),
  PI: Object.freeze({ value: Math.PI, unit: "1", symbol: "pi", description: "Mathematical constant pi." })
});

const BOUNDS = Object.freeze({
  mainScale: { min: 0, max: 10 }, vernierDivision: { min: 0, max: 49, integer: true },
  zeroError: { min: -0.1, max: 0.1 }, beakerHeight: { min: 5, max: 15 },
  zeroCorrectionApplied: { min: 0, max: 1, integer: true }, parallaxView: { min: 0, max: 1, integer: true },
  eyeAligned: { min: 0, max: 1, integer: true }
});
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const roundTo = (value, digits) => { const f = 10 ** digits; return Math.round(value * f) / f; };
const number = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const finite = (value) => {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

export function createInitialState(config = {}) {
  return { mainScale: 2.5, vernierDivision: 18, zeroError: 0, beakerHeight: 8,
    zeroCorrectionApplied: 1, parallaxView: 0, eyeAligned: 1, ...config };
}

export function step(state, action) {
  const current = isObject(state) ? state : createInitialState();
  if (!isObject(action) || typeof action.type !== "string") return { ...current };
  if (action.type === "reset") return createInitialState(isObject(action.config) ? action.config : {});
  if (action.type === "resetFaults") return { ...current, zeroCorrectionApplied: 1, parallaxView: 0, eyeAligned: 1 };
  if (action.type === "set" || action.type === "toggle") {
    const key = action.key;
    if (!Object.hasOwn(BOUNDS, key)) return { ...current };
    if (action.type === "toggle") return { ...current, [key]: current[key] ? 0 : 1 };
    const b = BOUNDS[key];
    let value = number(action.value, b.min, b.max, 0);
    if (b.integer) value = Math.round(value);
    value = roundTo(value, 4);
    return Object.is(value, current[key]) ? { ...current } : { ...current, [key]: value };
  }
  return { ...current };
}

export function evaluate(state) {
  const input = isObject(state) ? state : {};
  const mainScale = Math.round(number(input.mainScale, 0, 10, 0) * 10) / 10;
  const vernierDivision = Math.round(number(input.vernierDivision, 0, 49, 0));
  const zeroErrorCm = number(input.zeroError, -0.1, 0.1, 0);
  const observedReadingCm = mainScale + vernierDivision * CONSTANTS.VERNIER_LEAST_COUNT_CM.value;
  const correctionApplied = Boolean(input.zeroCorrectionApplied);
  const correctedDiameterCm = correctionApplied ? observedReadingCm - zeroErrorCm : observedReadingCm;
  const beakerHeightCm = number(input.beakerHeight, 5, 15, 8);

  // SI calculation: d and h in metres, V in m^3; cm aliases are presentation only.
  const observedReadingM = observedReadingCm / 100;
  const correctedDiameterM = correctedDiameterCm / 100;
  const beakerHeightM = beakerHeightCm / 100;
  const volumeM3 = CONSTANTS.PI.value * (correctedDiameterM / 2) ** 2 * beakerHeightM;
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
  return { observedReadingCm: roundTo(observedReadingCm, 3), correctedDiameterCm: roundTo(correctedDiameterCm, 3),
    volumeCm3: roundTo(volumeM3 * 1e6, 2), zeroErrorCm: roundTo(zeroErrorCm, 3), beakerHeightCm: roundTo(beakerHeightCm, 1),
    msrCm: mainScale, vsrDiv: vernierDivision, observedReadingM: roundTo(observedReadingM, 9),
    correctedDiameterM: roundTo(correctedDiameterM, 9), volumeM3: roundTo(volumeM3, 12), faults, canLog,
    logBlockReason: canLog ? "" : faults.map((f) => f.message).join("; ") };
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
  const rows = rowsFrom(input);
  if (!rows.length) return { items: [], values: {} };
  const diameter = stats(rows, "correctedDiameterCm"); const volume = stats(rows, "volumeCm3");
  if (!diameter && !volume) return { items: [], values: {} };
  const values = { trials: rows.length }; const items = [];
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
export const CONSTANTS_LEAST_COUNT = CONSTANTS.VERNIER_LEAST_COUNT_CM.value;
