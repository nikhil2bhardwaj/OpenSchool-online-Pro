// Pure deterministic simulation for the Class 9 Archimedes buoyancy lab.
// SI intermediates internally; display keys/aliases retained for spec/view compatibility.
import { clampNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  WATER_DENSITY_KG_M3: Object.freeze({
    value: 1000, unit: "kg/m^3", symbol: "rho_w",
    description: "Density of water."
  }),
  GRAVITY_M_S2: Object.freeze({
    value: 9.8, unit: "m/s^2", symbol: "g",
    description: "Acceleration due to gravity."
  })
});

const G = CONSTANTS.GRAVITY_M_S2.value;
const RHO_W = CONSTANTS.WATER_DENSITY_KG_M3.value;

const NUMBER_BOUNDS = Object.freeze({
  weightAirN: Object.freeze({ min: 0, max: 20 }),
  weightWaterN: Object.freeze({ min: 0, max: 20 }),
  liquidDensityKgM3: Object.freeze({ min: 800, max: 1300, step: 10 }),
  touchingBottom: Object.freeze({ min: 0, max: 1, integer: true }),
  spoutNotPrimed: Object.freeze({ min: 0, max: 1, integer: true })
});

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

// Accepts null/undefined/""/boolean/non-numeric -> fallback (never throws).
function toFinite(value, fallback) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

export function createInitialState(config = {}) {
  const base = {
    weightAirN: 10,
    weightWaterN: 6,
    liquidDensityKgM3: 1000,
    touchingBottom: 0,
    spoutNotPrimed: 0
  };
  const merged = { ...base, ...(isObject(config) ? config : {}) };
  // clamp & quantize
  const clamp = (key, val) => {
    const b = NUMBER_BOUNDS[key];
    if (!b) return val;
    let v = clampNumber(val, b.min, b.max, base[key]);
    if (b.integer) v = Math.round(v);
    if (b.step) {
      const decimals = (String(b.step).split(".")[1] || "").length;
      v = b.min + Math.round((v - b.min) / b.step) * b.step;
      v = roundTo(v, decimals);
    }
    return roundTo(v, 4);
  };
  for (const key of Object.keys(NUMBER_BOUNDS)) {
    merged[key] = clamp(key, merged[key]);
  }
  return merged;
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
    return { ...current, touchingBottom: 0, spoutNotPrimed: 0 };
  }
  if (action.type === "set") {
    const key = action.key;
    if (Object.hasOwn(NUMBER_BOUNDS, key)) {
      const bounds = NUMBER_BOUNDS[key];
      let nextValue = clampNumber(action.value, bounds.min, bounds.max, bounds.min);
      if (bounds.integer) nextValue = Math.round(nextValue);
      if (bounds.step) {
        const decimals = (String(bounds.step).split(".")[1] || "").length;
        nextValue = bounds.min + Math.round((nextValue - bounds.min) / bounds.step) * bounds.step;
        nextValue = roundTo(nextValue, decimals);
      }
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
  const weightAirN = clampNumber(input.weightAirN, 0, 20, 10);
  const weightWaterN = clampNumber(input.weightWaterN, 0, 20, 6);
  const liquidDensityKgM3 = clampNumber(input.liquidDensityKgM3, 800, 1300, 1000);
  const touchingBottom = Boolean(input.touchingBottom);
  const spoutNotPrimed = Boolean(input.spoutNotPrimed);

  // SI intermediates (all in N, kg/m^3, m/s^2, m^3).
  const weightAirSI = toFinite(weightAirN, 10);
  const weightWaterSI = toFinite(weightWaterN, 6);
  const rhoLiquidSI = toFinite(liquidDensityKgM3, 1000);
  const weightDifferenceN = weightAirSI - weightWaterSI;
  // Guard invalid weight differences: buoyant force is a nonnegative magnitude.
  const buoyantForceN = Math.max(0, weightDifferenceN);
  const displacedVolumeM3 = buoyantForceN > 0 && rhoLiquidSI > 0
    ? buoyantForceN / (rhoLiquidSI * G)
    : 0;
  const displacedVolumeCm3 = displacedVolumeM3 * 1e6;
  // Physical relative density: rho_solid/rho_liquid = W_air/(rho_liquid * V * g) = W_air/F_b.
  // This is the relative-to-liquid density; it equals W_air/F_b only when rho_liquid is reference water.
  const relativeDensityToLiquid = buoyantForceN > 0
    ? weightAirSI / buoyantForceN
    : 0;
  // Relative density with respect to pure water (rho_w = 1000 kg/m^3): independent of immersion liquid.
  const relativeDensityWater = buoyantForceN > 0
    ? (weightAirSI * rhoLiquidSI) / (buoyantForceN * RHO_W)
    : 0;
  // Display compatibility alias: historically RD = W_air/F_b (relative-to-liquid form).
  const relativeDensity = relativeDensityToLiquid;

  const faults = [];
  if (touchingBottom) {
    faults.push({
      code: "solid_touching_beaker_bottom",
      severity: "warning",
      message: "The solid is touching the beaker bottom.",
      hint: "Suspend the solid freely in the liquid."
    });
  }
  if (spoutNotPrimed) {
    faults.push({
      code: "overflow_spout_not_primed",
      severity: "warning",
      message: "The overflow spout is not primed.",
      hint: "Fill the spout before collecting displaced water."
    });
  }

  const canLog = weightDifferenceN > 0 && faults.length === 0;
  const logBlockReason = canLog ? "" : (faults.length ? faults.map((fault) => fault.message).join("; ") : "Weight in water must be less than weight in air.");
  return {
    // spec display keys (rounded for presentation)
    weightAirN: roundTo(weightAirSI, 1),
    weightWaterN: roundTo(weightWaterSI, 1),
    liquidDensityKgM3: roundTo(rhoLiquidSI, 0),
    buoyantForceN: roundTo(buoyantForceN, 2),
    displacedVolumeCm3: roundTo(displacedVolumeCm3, 1),
    relativeDensity: roundTo(relativeDensity, 3),
    // clearly named SI / relative-to-liquid fields
    weightDifferenceN: roundTo(weightDifferenceN, 4),
    displacedVolumeM3: roundTo(displacedVolumeM3, 12),
    relativeDensityToLiquid: roundTo(relativeDensityToLiquid, 6),
    relativeDensityWater: roundTo(relativeDensityWater, 6),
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
    weightAirN: d.weightAirN,
    weightWaterN: d.weightWaterN,
    liquidDensityKgM3: d.liquidDensityKgM3,
    buoyantForceN: d.buoyantForceN,
    displacedVolumeCm3: d.displacedVolumeCm3,
    relativeDensity: d.relativeDensity,
    relativeDensityWater: d.relativeDensityWater,
    relativeDensityToLiquid: d.relativeDensityToLiquid,
    // graph x_key/y_key are covered above (weightWaterN, buoyantForceN).
    // SI / relative-to-liquid additions for downstream consumers.
    weightDifferenceN: d.weightDifferenceN,
    displacedVolumeM3: d.displacedVolumeM3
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

  const buoyant = stats(rows, "buoyantForceN");
  const volumeCm3 = stats(rows, "displacedVolumeCm3");
  const rd = stats(rows, "relativeDensity");
  const rdLiquid = stats(rows, "relativeDensityToLiquid");
  if (!buoyant && !volumeCm3 && !rd && !rdLiquid) return { items: [], values: {} };

  const values = { trials: rows.length };
  const items = [];

  // Primary result: mean relative density (reference-water display alias).
  if (rd) {
    values.relativeDensity = rd.mean;
    values.mean_relativeDensity = rd.mean;
    values.range_relativeDensity = rd.range;
    values.mean = rd.mean;
    values.range = rd.range;
    items.push({
      label: "Mean relative density (RD)",
      value: rd.mean.toFixed(3),
      detail: `Range ${rd.range.toFixed(3)} · ${rd.count} value${rd.count === 1 ? "" : "s"}`
    });
  }
  // Relative-to-liquid density (physically correct for the selected liquid).
  if (rdLiquid) {
    values.relativeDensityToLiquid = rdLiquid.mean;
    values.mean_relativeDensityToLiquid = rdLiquid.mean;
    values.range_relativeDensityToLiquid = rdLiquid.range;
    items.push({
      label: "Mean relative density to liquid",
      value: rdLiquid.mean.toFixed(3),
      detail: `Range ${rdLiquid.range.toFixed(3)} · ${rdLiquid.count} value${rdLiquid.count === 1 ? "" : "s"}`
    });
  }
  if (buoyant) {
    values.buoyantForceN = buoyant.mean;
    values.mean_buoyantForceN = buoyant.mean;
    values.range_buoyantForceN = buoyant.range;
    items.push({
      label: "Mean buoyant force F_b",
      value: `${buoyant.mean.toFixed(2)} N`,
      detail: `Range ${buoyant.range.toFixed(2)} N · ${buoyant.count} value${buoyant.count === 1 ? "" : "s"}`
    });
  }
  if (volumeCm3) {
    values.displacedVolumeCm3 = volumeCm3.mean;
    values.mean_displacedVolumeCm3 = volumeCm3.mean;
    values.range_displacedVolumeCm3 = volumeCm3.range;
    items.push({
      label: "Mean displaced volume",
      value: `${volumeCm3.mean.toFixed(1)} cm^3`,
      detail: `Range ${volumeCm3.range.toFixed(1)} cm^3 · ${volumeCm3.count} value${volumeCm3.count === 1 ? "" : "s"}`
    });
  }
  return { items, values };
}
