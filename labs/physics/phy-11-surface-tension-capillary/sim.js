// Pure deterministic simulation for the Class 11 surface tension capillary lab.
// No DOM, browser, or Node-specific APIs are used in this module.
import { clampNumber, finiteNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  WATER_DENSITY_KG_M3: Object.freeze({
    value: 1000, unit: "kg/m^3", symbol: "rho",
    description: "Density of water at room temperature."
  }),
  GRAVITY_M_S2: Object.freeze({
    value: 9.8, unit: "m/s^2", symbol: "g",
    description: "Acceleration due to gravity."
  })
});

const NUMBER_BOUNDS = Object.freeze({
  capillaryRadiusMm: Object.freeze({ min: 0.5, max: 2 }),
  capillaryRiseCm: Object.freeze({ min: 1, max: 10 }),
  contactAngleDeg: Object.freeze({ min: 0, max: 30 }),
  greasy: Object.freeze({ min: 0, max: 1, integer: true }),
  airBubble: Object.freeze({ min: 0, max: 1, integer: true })
});

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

// Strict finite-number parser for persisted observation rows: null/undefined/""/boolean -> null.
function finiteOrNull(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function createInitialState(config = {}) {
  const base = {
    capillaryRadiusMm: 1,
    capillaryRiseCm: 5,
    contactAngleDeg: 0,
    greasy: 0,
    airBubble: 0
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
    return { ...state, greasy: 0, airBubble: 0 };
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
  const input = isObject(state) ? state : {};
  const radiusMm = clampNumber(input.capillaryRadiusMm, 0.5, 2, 1);
  const riseCm = clampNumber(input.capillaryRiseCm, 1, 10, 5);
  const contactAngleDeg = clampNumber(input.contactAngleDeg, 0, 30, 0);
  const greasy = Boolean(input.greasy);
  const airBubble = Boolean(input.airBubble);

  // SI intermediates: r and h in metres, theta in radians.
  const r = radiusMm / 1000; // m
  const h = riseCm / 100; // m
  const theta = contactAngleDeg * Math.PI / 180;
  const rho = CONSTANTS.WATER_DENSITY_KG_M3.value; // kg/m^3
  const g = CONSTANTS.GRAVITY_M_S2.value; // m/s^2
  const cosTheta = Math.cos(theta);

  // Capillary-rise approximation (meniscus correction included):
  //   T = r * (h + r/3) * rho * g / (2 * cos(theta))
  // with r and h in metres. The r/3 term corrects for the meniscus shape and
  // the factor 2* cos(theta) comes from the vertical force balance 2*pi*r*T*cos(theta)
  // = weight of the raised column. Do NOT introduce an extra factor of two.
  const denominator = 2 * cosTheta;
  const surfaceTensionNm = Math.abs(denominator) > 1e-12
    ? (r * (h + r / 3) * rho * g) / denominator
    : null;

  const faults = [];
  if (greasy) {
    faults.push({
      code: "greasy_capillary_high_contact_angle",
      severity: "warning",
      message: "The tube is greasy, giving a high contact angle.",
      hint: "Clean the tube so water wets the glass."
    });
  }
  if (airBubble) {
    faults.push({
      code: "air_bubble_trapped_column",
      severity: "warning",
      message: "An air bubble is trapped in the capillary column.",
      hint: "Remove bubbles before reading h."
    });
  }
  if (surfaceTensionNm === null || !Number.isFinite(surfaceTensionNm)) {
    faults.push({
      code: "invalid_surface_tension_denominator",
      severity: "critical",
      message: "Surface tension is undefined because cos(theta) is zero.",
      hint: "Use a contact angle below 90 degrees for water in glass."
    });
  }

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults.map((fault) => fault.message).join("; ");
  return {
    capillaryRadiusMm: roundTo(radiusMm, 1),
    capillaryRiseCm: roundTo(riseCm, 1),
    contactAngleDeg: roundTo(contactAngleDeg, 1),
    // Display keys retained for the spec observation table and graph axes.
    surfaceTensionNm: surfaceTensionNm === null ? null : roundTo(surfaceTensionNm, 4),
    // SI aliases for cross-lab tooling.
    capillaryRadiusM: roundTo(r, 9),
    capillaryRiseM: roundTo(h, 9),
    surfaceTensionNPerM: surfaceTensionNm === null ? null : roundTo(surfaceTensionNm, 6),
    faults,
    canLog,
    logBlockReason
  };
}

export function evaluateFaults(state) {
  return evaluate(state).faults;
}

function row(d) {
  return {
    capillaryRadiusMm: d.capillaryRadiusMm,
    capillaryRiseCm: d.capillaryRiseCm,
    contactAngleDeg: d.contactAngleDeg,
    surfaceTensionNm: d.surfaceTensionNm,
    capillaryRadiusM: d.capillaryRadiusM,
    capillaryRiseM: d.capillaryRiseM,
    surfaceTensionNPerM: d.surfaceTensionNPerM
  };
}

export function computeObservationRow(state) {
  const derived = evaluate(state);
  if (!derived.canLog) return null;
  return row(derived);
}

export function captureReading(state) {
  return computeObservationRow(state);
}

function rowsFrom(input) {
  if (Array.isArray(input)) {
    return input
      .map((trial) => (isObject(trial) && isObject(trial.values) ? trial.values : trial))
      .filter(isObject);
  }
  if (isObject(input)) {
    return [isObject(input.values) ? input.values : evaluate(input)];
  }
  return [];
}

function stats(rows, key) {
  const samples = rows.map((r) => finiteOrNull(r[key])).filter((v) => v !== null);
  if (!samples.length) return null;
  const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  return { mean, range: max - min, count: samples.length, min, max };
}

// Aggregate persisted trials (each { values: row } or a legacy raw row) into
// result cards and placeholder values for dynamic viva questions.
export function summarize(trials = []) {
  const rows = rowsFrom(trials);
  if (!rows.length) return { items: [], values: {} };

  const tension = stats(rows, "surfaceTensionNm");
  const rise = stats(rows, "capillaryRiseCm");
  const radius = stats(rows, "capillaryRadiusMm");
  if (!tension && !rise && !radius) return { items: [], values: {} };

  const values = { trials: rows.length };
  const items = [];

  if (tension) {
    values.surfaceTensionNm = tension.mean;
    values.mean_surfaceTensionNm = tension.mean;
    values.range_surfaceTensionNm = tension.range;
    values.mean = tension.mean;
    values.range = tension.range;
    items.push({
      label: "Mean surface tension T",
      value: `${tension.mean.toFixed(4)} N/m`,
      detail: `Range ${tension.range.toFixed(4)} N/m · ${tension.count} value${tension.count === 1 ? "" : "s"}`
    });
  }
  if (rise) {
    values.capillaryRiseCm = rise.mean;
    values.mean_capillaryRiseCm = rise.mean;
    values.range_capillaryRiseCm = rise.range;
  }
  if (radius) {
    values.capillaryRadiusMm = radius.mean;
    values.mean_capillaryRadiusMm = radius.mean;
    values.range_capillaryRadiusMm = radius.range;
  }
  return { items, values };
}
