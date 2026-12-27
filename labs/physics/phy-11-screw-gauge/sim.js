// Pure deterministic simulation for the Class 11 Screw Gauge lab.
export const CONSTANTS = Object.freeze({
  SCREW_GAUGE_PITCH_MM: Object.freeze({ value: 0.5, unit: "mm", symbol: "p", description: "Axial advance per full rotation." }),
  SCREW_GAUGE_CIRCULAR_DIVISIONS: Object.freeze({ value: 50, unit: "div", symbol: "N", description: "Circular scale divisions." }),
  SCREW_GAUGE_LEAST_COUNT_MM: Object.freeze({ value: 0.01, unit: "mm", symbol: "LC", description: "Least count = pitch / circular divisions." })
});
const BOUNDS = Object.freeze({
  pitchReading: { min: 0, max: 20, integer: true }, circularDivision: { min: 0, max: 49, integer: true },
  zeroError: { min: -0.01, max: 0.01 }, zeroCorrectionApplied: { min: 0, max: 1, integer: true },
  ratchetUsed: { min: 0, max: 1, integer: true }, overtightened: { min: 0, max: 1, integer: true },
  backlash: { min: 0, max: 1, integer: true }, backlashCompensated: { min: 0, max: 1, integer: true },
  zeroErrorSignFlipped: { min: 0, max: 1, integer: true }
});
const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const roundTo = (value, digits) => { const f = 10 ** digits; return Math.round(value * f) / f; };
const number = (value, min, max, fallback) => { const n = Number(value); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };
const finite = (value) => { if (value === null || value === undefined || value === "" || typeof value === "boolean") return null; const n = Number(value); return Number.isFinite(n) ? n : null; };

export function createInitialState(config = {}) {
  return { pitchReading: 10, circularDivision: 32, zeroError: 0, zeroCorrectionApplied: 1, ratchetUsed: 1,
    overtightened: 0, backlash: 0, backlashCompensated: 1, zeroErrorSignFlipped: 0, ...config };
}
export function step(state, action) {
  const current = isObject(state) ? state : createInitialState();
  if (!isObject(action) || typeof action.type !== "string") return { ...current };
  if (action.type === "reset") return createInitialState(isObject(action.config) ? action.config : {});
  if (action.type === "resetFaults") return { ...current, zeroCorrectionApplied: 1, ratchetUsed: 1, overtightened: 0,
    backlash: 0, backlashCompensated: 1, zeroErrorSignFlipped: 0 };
  if (action.type === "set" || action.type === "toggle") {
    const key = action.key; if (!Object.hasOwn(BOUNDS, key)) return { ...current };
    if (action.type === "toggle") return { ...current, [key]: current[key] ? 0 : 1 };
    const b = BOUNDS[key]; let value = number(action.value, b.min, b.max, 0);
    if (b.integer) value = Math.round(value); value = roundTo(value, 4);
    return Object.is(value, current[key]) ? { ...current } : { ...current, [key]: value };
  }
  return { ...current };
}
export function evaluate(state) {
  const input = isObject(state) ? state : {};
  const pitchReading = Math.round(number(input.pitchReading, 0, 20, 0));
  const circularDivision = Math.round(number(input.circularDivision, 0, 49, 0));
  const zeroErrorMm = number(input.zeroError, -0.01, 0.01, 0);
  const observedReadingMm = pitchReading * CONSTANTS.SCREW_GAUGE_PITCH_MM.value + circularDivision * CONSTANTS.SCREW_GAUGE_LEAST_COUNT_MM.value;
  const correctionApplied = Boolean(input.zeroCorrectionApplied);
  // SI equation: corrected = observed - signed ZE. The fault flag never changes ZE.
  const observedReadingM = observedReadingMm / 1000;
  const zeroErrorM = zeroErrorMm / 1000;
  const correctedReadingM = correctionApplied ? observedReadingM - zeroErrorM : observedReadingM;
  const faults = [];
  if (Math.abs(zeroErrorMm) > 1e-9 && !correctionApplied) faults.push({ code: "uncorrected_zero_error", severity: "warning",
    message: "Nonzero zero error was not corrected.", hint: "Enable zero-error correction and subtract the signed zero error." });
  if (input.backlash && !input.backlashCompensated) faults.push({ code: "backlash_error_reverse_turn", severity: "warning",
    message: "Backlash from reversing the thimble was not compensated.", hint: "Rotate in one direction and compensate backlash before reading." });
  if (input.overtightened && !input.ratchetUsed) faults.push({ code: "overtightened_without_ratchet", severity: "critical",
    message: "The screw was overtightened without using the ratchet.", hint: "Use the ratchet to avoid deforming the sample." });
  if (input.zeroErrorSignFlipped) faults.push({ code: "zero_error_sign_flip", severity: "warning",
    message: "The zero-error sign was flipped during correction.", hint: "Subtract the signed zero error; do not reverse its sign." });
  const canLog = faults.length === 0;
  return { observedReadingMm: roundTo(observedReadingMm, 3), correctedReadingMm: roundTo(correctedReadingM * 1000, 3),
    zeroErrorMm: roundTo(zeroErrorMm, 3), pitchReading, circularDivision, observedReadingM: roundTo(observedReadingM, 9),
    correctedReadingM: roundTo(correctedReadingM, 9), zeroErrorM: roundTo(zeroErrorM, 9), faults, canLog,
    logBlockReason: canLog ? "" : faults.map((f) => f.message).join("; ") };
}
export function evaluateFaults(state) { return evaluate(state).faults; }
function row(d) { return { pitchReading: d.pitchReading, circularDivision: d.circularDivision, observedReadingMm: d.observedReadingMm,
  zeroErrorMm: d.zeroErrorMm, correctedReadingMm: d.correctedReadingMm, observedReadingM: d.observedReadingM,
  zeroErrorM: d.zeroErrorM, correctedReadingM: d.correctedReadingM }; }
export function computeObservationRow(state) { const d = evaluate(state); return d.canLog ? row(d) : null; }
export function captureReading(state) { return computeObservationRow(state); }
function rowsFrom(input) {
  if (Array.isArray(input)) return input.map((t) => isObject(t) && isObject(t.values) ? t.values : t).filter(isObject);
  if (isObject(input)) return [isObject(input.values) ? input.values : evaluate(input)];
  return [];
}
function stats(rows, key) { const samples = rows.map((r) => finite(r[key])).filter((v) => v !== null); if (!samples.length) return null;
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length; const min = Math.min(...samples); const max = Math.max(...samples);
  return { mean, range: max - min, count: samples.length }; }
export function summarize(input = []) {
  const rows = rowsFrom(input); if (!rows.length) return { items: [], values: {} };
  const corrected = stats(rows, "correctedReadingMm"); const observed = stats(rows, "observedReadingMm");
  if (!corrected && !observed) return { items: [], values: {} };
  const values = { trials: rows.length }; const items = [];
  if (corrected) {
    values.correctedReadingMm = corrected.mean; values.mean_correctedReadingMm = corrected.mean; values.range_correctedReadingMm = corrected.range;
    values.mean = corrected.mean; values.range = corrected.range;
    items.push({ label: "Mean corrected reading", value: `${corrected.mean.toFixed(3)} mm`, detail: `Range ${corrected.range.toFixed(3)} mm · ${corrected.count} value${corrected.count === 1 ? "" : "s"}` });
  }
  if (observed) { values.observedReadingMm = observed.mean; values.mean_observedReadingMm = observed.mean; values.range_observedReadingMm = observed.range; }
  return { items, values };
}
