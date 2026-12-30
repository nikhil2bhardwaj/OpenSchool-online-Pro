// Pure deterministic simulation for the Class 11 Spherometer lab.
// SI units internally (m, mm). Conversions to display units happen at presentation.

export const CONSTANTS = Object.freeze({
  SPHEROMETER_PITCH_MM: Object.freeze({ value: 1.0, unit: "mm", symbol: "p", description: "Axial advance of the central screw per full turn." }),
  SPHEROMETER_CIRCULAR_DIVISIONS: Object.freeze({ value: 100, unit: "div", symbol: "N", description: "Circular scale divisions on the spherometer thimble." }),
  SPHEROMETER_LEAST_COUNT_MM: Object.freeze({ value: 0.01, unit: "mm", symbol: "LC", description: "Least count = pitch / circular divisions = 0.01 mm." }),
  SPHEROMETER_MIN_LEG_SPACING_MM: Object.freeze({ value: 20, unit: "mm", symbol: "l_min", description: "Minimum practical leg spacing." }),
  SPHEROMETER_MAX_LEG_SPACING_MM: Object.freeze({ value: 80, unit: "mm", symbol: "l_max", description: "Maximum practical leg spacing." })
});

const PITCH_MM = CONSTANTS.SPHEROMETER_PITCH_MM.value;
const DIVISIONS = CONSTANTS.SPHEROMETER_CIRCULAR_DIVISIONS.value;
const LC_MM = CONSTANTS.SPHEROMETER_LEAST_COUNT_MM.value;
const MIN_LEG_MM = CONSTANTS.SPHEROMETER_MIN_LEG_SPACING_MM.value;
const MAX_LEG_MM = CONSTANTS.SPHEROMETER_MAX_LEG_SPACING_MM.value;

/**
 * Symmetric snap-to-step with NO negative half-step bias.
 * Uses Math.round without any ±1e-9 offset so that +0.05 snaps to 0.1 and -0.05 snaps to -0.1
 * consistently across positive and negative domains.
 */
function snapToStep(value, step) {
  if (!step || step <= 0) return value;
  if (!Number.isFinite(value)) return value;
  const q = value / step;
  const r = q >= 0 ? Math.floor(q + 0.5) : Math.ceil(q - 0.5);
  let out = r * step;
  // normalize -0 to 0
  if (out === 0) out = 0;
  return out;
}

/**
 * Clamp a value to [min, max] then snap to step.
 * No hidden `finiteNumber` dependency; uses plain JS.
 */
function clampAndSnap(key, value, fallback) {
  const bounds = NUMBER_BOUNDS[key];
  if (!bounds) return fallback !== undefined ? fallback : value;
  let v = value;
  if (v < bounds.min) v = bounds.min;
  if (v > bounds.max) v = bounds.max;
  if (bounds.integer) v = Math.round(v);
  else if (bounds.step) v = snapToStep(v, bounds.step);
  return v;
}

const BASE_DEFAULTS = Object.freeze({
  legSpacing: 50,     // mm
  height: 5,          // mm (sagitta h)
  baseLevel: 1,       // 1 = level, 0 = uneven
  backlash: 0,        // 1 = present, 0 = absent
  backlashCompensated: 1, // 1 = compensated, 0 = not
  flatGlassZeroMm: 0, // flat-glass zero offset mm
  flatGlassZeroApplied: 0 // 1 = apply zero correction
});

/**
 * Normalize raw config into a full state object clamped to NUMBER_BOUNDS.
 */
function normalizeState(raw = {}) {
  const merged = { ...BASE_DEFAULTS, ...raw };
  const out = {};
  for (const key of Object.keys(NUMBER_BOUNDS)) {
    out[key] = clampAndSnap(key, merged[key], BASE_DEFAULTS[key]);
  }
  for (const key of Object.keys(merged)) {
    if (!Object.hasOwn(NUMBER_BOUNDS, key)) out[key] = merged[key];
  }
  return out;
}

/** ------------------------------------------------------------------
 *  createInitialState – pure immutable reducer
 * ------------------------------------------------------------------ */
export function createInitialState(config = {}) {
  return normalizeState(config);
}

/** ------------------------------------------------------------------
 *  step – pure immutable reducer: (state, action) → new state
 * ------------------------------------------------------------------ */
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
    const next = { ...state, baseLevel: 1, backlash: 0, backlashCompensated: 1 };
    // clear invalid effective height fault without clobbering unrelated params
    const h = Number.isFinite(state.height) ? state.height : BASE_DEFAULTS.height;
    const z = Number.isFinite(state.flatGlassZeroMm) ? state.flatGlassZeroMm : BASE_DEFAULTS.flatGlassZeroMm;
    const applied = Boolean(state.flatGlassZeroApplied);
    if (applied && (h - z) <= 0) {
      next.flatGlassZeroApplied = 0;
    }
    return next;
  }

  if (action.type === "set") {
    const key = action.key;
    if (Object.hasOwn(NUMBER_BOUNDS, key)) {
      const bounds = NUMBER_BOUNDS[key];
      let nextValue = action.value;
      if (typeof nextValue !== "number" || !Number.isFinite(nextValue) || typeof nextValue === "boolean") {
        // reject non-finite / non-numeric inputs; keep current state
        return { ...state };
      }
      if (nextValue < bounds.min) nextValue = bounds.min;
      if (nextValue > bounds.max) nextValue = bounds.max;
      if (bounds.integer) nextValue = Math.round(nextValue);
      else if (bounds.step) nextValue = snapToStep(nextValue, bounds.step);
      nextValue = Math.round(nextValue * 1e6) / 1e6; // roundTo(6)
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

/** ------------------------------------------------------------------
 *  evaluate – pure derived values, SI intermediates, faults & canLog
 * ------------------------------------------------------------------ */
export function evaluate(state) {
  const input = state !== null && typeof state === "object" && !Array.isArray(state) ? state : {};
  // clamp to NUMBER_BOUNDS with Number.isFinite fallback to defaults BEFORE computing
  const rawLeg = input.legSpacing !== undefined ? input.legSpacing : BASE_DEFAULTS.legSpacing;
  const legSpacingMm = Number.isFinite(rawLeg)
    ? Math.min(NUMBER_BOUNDS.legSpacing.max, Math.max(NUMBER_BOUNDS.legSpacing.min, rawLeg))
    : BASE_DEFAULTS.legSpacing;
  // snap integer step
  const legSpacingSnapped = NUMBER_BOUNDS.legSpacing.step ? snapToStep(legSpacingMm, NUMBER_BOUNDS.legSpacing.step) : legSpacingMm;

  const rawHeight = input.height !== undefined ? input.height : BASE_DEFAULTS.height;
  const heightClamped = Number.isFinite(rawHeight)
    ? Math.min(NUMBER_BOUNDS.height.max, Math.max(NUMBER_BOUNDS.height.min, rawHeight))
    : BASE_DEFAULTS.height;
  const heightMm = snapToStep(heightClamped, NUMBER_BOUNDS.height.step);

  const baseLevel = input.baseLevel !== undefined ? Boolean(input.baseLevel) : true;
  const backlash = input.backlash !== undefined ? Boolean(input.backlash) : false;
  const backlashCompensated = input.backlashCompensated !== undefined ? Boolean(input.backlashCompensated) : true;

  const rawZero = input.flatGlassZeroMm !== undefined ? input.flatGlassZeroMm : BASE_DEFAULTS.flatGlassZeroMm;
  const zeroClamped = Number.isFinite(rawZero)
    ? Math.min(NUMBER_BOUNDS.flatGlassZeroMm.max, Math.max(NUMBER_BOUNDS.flatGlassZeroMm.min, rawZero))
    : BASE_DEFAULTS.flatGlassZeroMm;
  const flatGlassZeroMm = snapToStep(zeroClamped, NUMBER_BOUNDS.flatGlassZeroMm.step);

  const flatGlassZeroApplied = input.flatGlassZeroApplied !== undefined ? Boolean(input.flatGlassZeroApplied) : false;

  const effectiveHeightMm = flatGlassZeroApplied ? (heightMm - flatGlassZeroMm) : heightMm;

  const invalidEffective = flatGlassZeroApplied && effectiveHeightMm <= 0;
  const safeEffective = invalidEffective ? NUMBER_BOUNDS.height.min : (effectiveHeightMm > 0 ? effectiveHeightMm : NUMBER_BOUNDS.height.min);
  const safeH = safeEffective;

  const legSpacingM = legSpacingSnapped / 1000;          // m
  const heightM = safeH / 1000;                      // m
  const radiusMmVal = safeH > 0 ? (legSpacingSnapped * legSpacingSnapped) / (6 * safeH) + safeH / 2 : 0;
  const radiusMm = radiusMmVal;
  const radiusM = radiusMm / 1000;
  const legTriangleAreaMm2 = (Math.sqrt(3) / 4) * legSpacingSnapped * legSpacingSnapped; // mm²

  // derive PSR (full turns) and CSR (0..99) from height reading
  const totalDivisions = Math.round(heightMm / LC_MM);       // total thimble divisions
  const pitchScaleMm = Math.floor(totalDivisions / DIVISIONS) * PITCH_MM; // full-turn advance mm
  const circularDivision = (totalDivisions % DIVISIONS + DIVISIONS) % DIVISIONS; // 0..99

  const faults = [];
  if (!baseLevel) faults.push({ code: "uneven_leg_base_plane", severity: "warning", message: "The three legs are not level on the spherical surface.", hint: "Level the spherometer base before reading h." });
  if (backlash && !backlashCompensated) faults.push({ code: "backlash_screw_play", severity: "warning", message: "Screw backlash was not compensated.", hint: "Rotate in one direction and compensate backlash before reading." });
  if (invalidEffective) faults.push({ code: "invalid_effective_height", severity: "critical", message: "Effective sagitta height (h - zero) must be positive.", hint: "Adjust h or flat-glass zero so h - zero > 0." });

  const canLog = faults.length === 0;
  return Object.freeze({
    legSpacing: Math.round(legSpacingSnapped),
    legSpacingMm: Math.round(legSpacingSnapped * 100) / 100,
    height: Math.round(heightMm * 1000) / 1000,
    heightMm: Math.round(heightMm * 100) / 100,
    baseLevel: baseLevel ? 1 : 0,
    backlash: backlash ? 1 : 0,
    backlashCompensated: backlashCompensated ? 1 : 0,
    flatGlassZeroMm: Math.round(flatGlassZeroMm * 100) / 100,
    flatGlassZeroApplied: flatGlassZeroApplied ? 1 : 0,
    effectiveHeightMm: Math.round(effectiveHeightMm * 1000) / 1000,
    pitchScaleMm: Math.round(pitchScaleMm * 100) / 100,
    circularDivision,
    radiusMm: Math.round(radiusMm * 100) / 100,
    legTriangleAreaMm2: Math.round(legTriangleAreaMm2 * 100) / 100,
    legSpacingM: Math.round(legSpacingM * 1e9) / 1e9,
    heightM: Math.round(heightM * 1e9) / 1e9,
    radiusM: Math.round(radiusM * 1e9) / 1e9,
    sagittaH: Math.round(heightMm * 1000) / 1000,
    faults,
    canLog,
    logBlockReason: canLog ? "" : faults.map((f) => f.message).join("; ")
  });
}

/** ------------------------------------------------------------------
 *  evaluateFaults – helper, returns just the faults array
 * ------------------------------------------------------------------ */
export function evaluateFaults(state) { return evaluate(state).faults; }

/** ------------------------------------------------------------------
 *  row – normalize a derived object for observation-table output
 * ------------------------------------------------------------------ */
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

/** ------------------------------------------------------------------
 *  computeObservationRow – returns formatted row or null if blocked
 * ------------------------------------------------------------------ */
export function computeObservationRow(state) { const d = evaluate(state); return d.canLog ? row(d) : null; }
export function captureReading(state) { return computeObservationRow(state); }

/** ------------------------------------------------------------------
 *  summarize – returns { items, values } for Stage 4/5
 * ------------------------------------------------------------------ */
export function summarize(input = []) {
  if (input === null || input === undefined) input = [];
  // Normalize single object (not wrapped in array) to array
  const itemsArr = isObject(input) ? [input] : input;
  const rows = itemsArr
    .map((t) => (isObject(t) && isObject(t.values) ? t.values : t))
    .filter(isObject);
  if (!rows.length) return { items: [], values: {} };

  const radius = stats(rows, "radiusMm");
  const height = stats(rows, "heightMm");
  if (!radius && !height) return { items: [], values: {} };

  const values = { trials: rows.length };
  const resultItems = [];

  if (radius) {
    values.radiusMm = radius.mean;
    values.mean_radiusMm = radius.mean;
    values.range_radiusMm = radius.range;
    values.mean = radius.mean;
    values.range = radius.range;
    resultItems.push({ label: "Mean radius of curvature", value: `${radius.mean.toFixed(2)} mm`, detail: `Range ${radius.range.toFixed(2)} mm · ${radius.count} value${radius.count === 1 ? "" : "s"}` });
  }
  if (height) {
    values.heightMm = height.mean;
    values.mean_heightMm = height.mean;
    values.range_heightMm = height.range;
  }
  return { items: resultItems, values };
}

/** ------------------------------------------------------------------
 *  internal helpers
 * ------------------------------------------------------------------ */
function isObject(value) { return value !== null && typeof value === "object" && !Array.isArray(value); }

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
  const sum = samples.reduce((a, b) => a + b, 0);
  const mean = sum / samples.length;
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  return { mean, range: max - min, count: samples.length };
}

// NUMBER_BOUNDS must be defined after all helper functions but before createInitialState/step/evaluate use it.
// We'll define it as a frozen const after the helper definitions below.

/** ------------------------------------------------------------------
 *  NUMBER_BOUNDS – exact step snapping, symmetric, no negative half-step bias
 * ------------------------------------------------------------------ */
export const NUMBER_BOUNDS = Object.freeze({
  legSpacing: Object.freeze({ min: MIN_LEG_MM, max: MAX_LEG_MM, step: 1, integer: true }),
  height: Object.freeze({ min: 0.1, max: 10, step: 0.1 }),
  baseLevel: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  backlash: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  backlashCompensated: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  flatGlassZeroMm: Object.freeze({ min: -1, max: 1, step: 0.01 }),
  flatGlassZeroApplied: Object.freeze({ min: 0, max: 1, step: 1, integer: true })
});
