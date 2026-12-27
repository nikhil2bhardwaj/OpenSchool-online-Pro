// Pure deterministic simulation for the Class 11 Spherometer lab.
export const CONSTANTS = Object.freeze({
  SPHEROMETER_MIN_LEG_SPACING_MM: Object.freeze({ value: 20, unit: "mm", symbol: "l_min", description: "Minimum practical leg spacing." }),
  SPHEROMETER_MAX_LEG_SPACING_MM: Object.freeze({ value: 80, unit: "mm", symbol: "l_max", description: "Maximum practical leg spacing." })
});
const BOUNDS = Object.freeze({ legSpacing: { min: 20, max: 80, integer: true }, height: { min: 0.1, max: 10 },
  baseLevel: { min: 0, max: 1, integer: true }, backlash: { min: 0, max: 1, integer: true }, backlashCompensated: { min: 0, max: 1, integer: true } });
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const roundTo = (v, d) => { const f = 10 ** d; return Math.round(v * f) / f; };
const number = (v, min, max, fallback) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };
const finite = (v) => { if (v === null || v === undefined || v === "" || typeof v === "boolean") return null; const n = Number(v); return Number.isFinite(n) ? n : null; };
export function createInitialState(config = {}) { return { legSpacing: 50, height: 5, baseLevel: 1, backlash: 0, backlashCompensated: 1, ...config }; }
export function step(state, action) {
  const current = isObject(state) ? state : createInitialState();
  if (!isObject(action) || typeof action.type !== "string") return { ...current };
  if (action.type === "reset") return createInitialState(isObject(action.config) ? action.config : {});
  if (action.type === "resetFaults") return { ...current, baseLevel: 1, backlash: 0, backlashCompensated: 1 };
  if (action.type === "set" || action.type === "toggle") {
    const key = action.key; if (!Object.hasOwn(BOUNDS, key)) return { ...current };
    if (action.type === "toggle") return { ...current, [key]: current[key] ? 0 : 1 };
    const b = BOUNDS[key]; let value = number(action.value, b.min, b.max, 0); if (b.integer) value = Math.round(value); value = roundTo(value, 4);
    return Object.is(value, current[key]) ? { ...current } : { ...current, [key]: value };
  }
  return { ...current };
}
export function evaluate(state) {
  const input = isObject(state) ? state : {};
  const legSpacingMm = number(input.legSpacing, 20, 80, 50); const heightMm = number(input.height, 0.1, 10, 5);
  // SI form of R = l^2/(6h) + h/2; h is guarded by the positive minimum.
  const l = legSpacingMm / 1000; const h = heightMm / 1000;
  const radiusM = h > 0 ? l * l / (6 * h) + h / 2 : 0;
  const faults = [];
  if (!input.baseLevel) faults.push({ code: "uneven_leg_base_plane", severity: "warning", message: "The three legs are not level on the spherical surface.", hint: "Level the spherometer base before reading h." });
  if (input.backlash && !input.backlashCompensated) faults.push({ code: "backlash_screw_play", severity: "warning", message: "Screw backlash was not compensated.", hint: "Rotate in one direction and compensate backlash before reading." });
  const canLog = faults.length === 0;
  return { legSpacingMm: roundTo(legSpacingMm, 2), heightMm: roundTo(heightMm, 3), radiusMm: roundTo(radiusM * 1000, 2),
    legSpacingM: roundTo(l, 9), heightM: roundTo(h, 9), radiusM: roundTo(radiusM, 12), faults, canLog,
    logBlockReason: canLog ? "" : faults.map((f) => f.message).join("; ") };
}
export function evaluateFaults(state) { return evaluate(state).faults; }
function row(d) { return { legSpacingMm: d.legSpacingMm, heightMm: d.heightMm, radiusMm: d.radiusMm, legSpacingM: d.legSpacingM, heightM: d.heightM, radiusM: d.radiusM }; }
export function computeObservationRow(state) { const d = evaluate(state); return d.canLog ? row(d) : null; }
export function captureReading(state) { return computeObservationRow(state); }
function rowsFrom(input) { if (Array.isArray(input)) return input.map((t) => isObject(t) && isObject(t.values) ? t.values : t).filter(isObject); if (isObject(input)) return [isObject(input.values) ? input.values : evaluate(input)]; return []; }
function stats(rows, key) { const a = rows.map((r) => finite(r[key])).filter((v) => v !== null); if (!a.length) return null; const mean = a.reduce((x, y) => x + y, 0) / a.length; return { mean, range: Math.max(...a) - Math.min(...a), count: a.length }; }
export function summarize(input = []) {
  const rows = rowsFrom(input); if (!rows.length) return { items: [], values: {} }; const radius = stats(rows, "radiusMm"); const height = stats(rows, "heightMm");
  if (!radius && !height) return { items: [], values: {} }; const values = { trials: rows.length }; const items = [];
  if (radius) { values.radiusMm = radius.mean; values.mean_radiusMm = radius.mean; values.range_radiusMm = radius.range; values.mean = radius.mean; values.range = radius.range;
    items.push({ label: "Mean radius of curvature", value: `${radius.mean.toFixed(2)} mm`, detail: `Range ${radius.range.toFixed(2)} mm · ${radius.count} value${radius.count === 1 ? "" : "s"}` }); }
  if (height) { values.heightMm = height.mean; values.mean_heightMm = height.mean; values.range_heightMm = height.range; }
  return { items, values };
}
