// Pure deterministic simulation for the Class 11 Stokes viscosity lab.
// No DOM, browser, or Node-specific APIs are used in this module.
import { clampNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  GRAVITY_M_S2: Object.freeze({
    value: 9.8, unit: "m/s^2", symbol: "g",
    description: "Acceleration due to gravity."
  })
});

const NUMBER_BOUNDS = Object.freeze({
  ballRadiusMm: Object.freeze({ min: 1, max: 5, step: 0.1 }),
  ballDensityKgM3: Object.freeze({ min: 2000, max: 8000, step: 100 }),
  fluidDensityKgM3: Object.freeze({ min: 800, max: 1300, step: 10 }),
  terminalVelocityCmS: Object.freeze({ min: 1, max: 20, step: 0.1 }),
  wallEffect: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  measuredTooEarly: Object.freeze({ min: 0, max: 1, step: 1, integer: true })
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
    ballRadiusMm: 2,
    ballDensityKgM3: 7800,
    fluidDensityKgM3: 1000,
    terminalVelocityCmS: 5,
    wallEffect: 0,
    measuredTooEarly: 0
  };
  const merged = { ...base, ...(isObject(config) ? config : {}) };
  // Clamp + quantise any provided values to NUMBER_BOUNDS.
  for (const key of Object.keys(NUMBER_BOUNDS)) {
    if (Object.hasOwn(merged, key)) {
      const bounds = NUMBER_BOUNDS[key];
      let v = clampNumber(merged[key], bounds.min, bounds.max, base[key]);
      if (bounds.integer) v = Math.round(v);
      if (bounds.step) {
        const steps = Math.round((v - bounds.min) / bounds.step);
        v = bounds.min + steps * bounds.step;
        v = clampNumber(v, bounds.min, bounds.max, base[key]);
        if (bounds.integer) v = Math.round(v);
      }
      merged[key] = roundTo(v, 4);
    }
  }
  return merged;
}

export function step(state, action) {
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return { ...state };
  }
  if (action.type === "reset") {
    return createInitialState(action.config || {});
  }
  if (action.type === "resetFaults") {
    return { ...state, wallEffect: 0, measuredTooEarly: 0 };
  }
  if (action.type === "set") {
    const key = action.key;
    if (Object.hasOwn(NUMBER_BOUNDS, key)) {
      const bounds = NUMBER_BOUNDS[key];
      let nextValue = clampNumber(action.value, bounds.min, bounds.max, 0);
      if (bounds.step) {
        const steps = Math.round((nextValue - bounds.min) / bounds.step);
        nextValue = bounds.min + steps * bounds.step;
        nextValue = clampNumber(nextValue, bounds.min, bounds.max, 0);
      }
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
  const radiusMm = clampNumber(input.ballRadiusMm, 1, 5, 2);
  const ballDensity = clampNumber(input.ballDensityKgM3, 2000, 8000, 7800);
  const fluidDensity = clampNumber(input.fluidDensityKgM3, 800, 1300, 1000);
  const velocityCmS = clampNumber(input.terminalVelocityCmS, 1, 20, 5);
  const wallEffect = Boolean(input.wallEffect);
  const measuredTooEarly = Boolean(input.measuredTooEarly);

  // SI intermediates: r in metres, v in m/s, densities in kg/m^3.
  const r = radiusMm / 1000; // m
  const v = velocityCmS / 100; // m/s
  const rhoBall = ballDensity; // kg/m^3
  const rhoFluid = fluidDensity; // kg/m^3
  const g = CONSTANTS.GRAVITY_M_S2.value; // m/s^2
  const densityDifference = rhoBall - rhoFluid; // kg/m^3

  // Stokes' law for the terminal velocity of a falling sphere:
  //   eta = 2 * r^2 * (rho_ball - rho_fluid) * g / (9 * v)
  // with r in metres and v in m/s. Guard the zero-velocity denominator and a
  // non-positive density difference so normal states are never affected.
  const denominator = 9 * v;
  let viscosityPaS = null;
  if (Math.abs(denominator) > 1e-12 && densityDifference > 0) {
    viscosityPaS = (2 * r * r * densityDifference * g) / denominator;
  }

  const faults = [];
  if (wallEffect) {
    faults.push({
      code: "wall_effect_near_jar_edge",
      severity: "warning",
      message: "The sphere falls too close to the jar wall.",
      hint: "Keep the fall path central."
    });
  }
  if (measuredTooEarly) {
    faults.push({
      code: "measured_before_terminal_velocity",
      severity: "warning",
      message: "Velocity is measured before terminal velocity is reached.",
      hint: "Measure over the lower, steady region."
    });
  }
  // Density difference and terminal velocity are clamped to positive ranges, so
  // the above guards are intentionally not separate fault codes (unreachable).

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults.map((fault) => fault.message).join("; ");
  return {
    ballRadiusMm: roundTo(radiusMm, 1),
    ballDensityKgM3: roundTo(ballDensity, 0),
    fluidDensityKgM3: roundTo(fluidDensity, 0),
    terminalVelocityCmS: roundTo(velocityCmS, 1),
    // Display keys retained for the spec observation table and graph axes.
    viscosityPaS: viscosityPaS === null ? null : roundTo(viscosityPaS, 4),
    // SI aliases for cross-lab tooling.
    ballRadiusM: roundTo(r, 9),
    terminalVelocityMPerS: roundTo(v, 9),
    densityDifferenceKgM3: roundTo(densityDifference, 0),
    viscosityPaSExact: viscosityPaS === null ? null : roundTo(viscosityPaS, 9),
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
    ballRadiusMm: d.ballRadiusMm,
    ballDensityKgM3: d.ballDensityKgM3,
    fluidDensityKgM3: d.fluidDensityKgM3,
    terminalVelocityCmS: d.terminalVelocityCmS,
    viscosityPaS: d.viscosityPaS,
    ballRadiusM: d.ballRadiusM,
    terminalVelocityMPerS: d.terminalVelocityMPerS,
    densityDifferenceKgM3: d.densityDifferenceKgM3,
    viscosityPaSExact: d.viscosityPaSExact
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

  const viscosity = stats(rows, "viscosityPaS");
  const velocity = stats(rows, "terminalVelocityCmS");
  const radius = stats(rows, "ballRadiusMm");
  if (!viscosity && !velocity && !radius) return { items: [], values: {} };

  const values = { trials: rows.length };
  const items = [];

  if (viscosity) {
    values.viscosityPaS = viscosity.mean;
    values.mean_viscosityPaS = viscosity.mean;
    values.range_viscosityPaS = viscosity.range;
    values.mean = viscosity.mean;
    values.range = viscosity.range;
    items.push({
      label: "Mean coefficient of viscosity η",
      value: `${viscosity.mean.toFixed(4)} Pa·s`,
      detail: `Range ${viscosity.range.toFixed(4)} Pa·s · ${viscosity.count} value${viscosity.count === 1 ? "" : "s"}`
    });
  }
  if (velocity) {
    values.terminalVelocityCmS = velocity.mean;
    values.mean_terminalVelocityCmS = velocity.mean;
    values.range_terminalVelocityCmS = velocity.range;
  }
  if (radius) {
    values.ballRadiusMm = radius.mean;
    values.mean_ballRadiusMm = radius.mean;
    values.range_ballRadiusMm = radius.range;
  }
  return { items, values };
}
