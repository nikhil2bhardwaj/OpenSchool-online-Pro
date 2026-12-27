// Pure deterministic simulation for the Class 11 helical spring lab.
// SI units are used internally (N, m); cm aliases are presentation only.
import { clampNumber, finiteNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  GRAVITY_CM_S2: Object.freeze({
    value: 980, unit: "cm/s^2", symbol: "g",
    description: "Acceleration due to gravity used for load conversions."
  }),
  GRAVITY_M_S2: Object.freeze({
    value: 9.8, unit: "m/s^2", symbol: "g",
    description: "Acceleration due to gravity in SI units."
  }),
  // SI form of Hooke's law: F = k*x with F in N and x in m, so k is in N/m.
  HOOKE_EQUATION: Object.freeze({
    value: "k = F_N / x_m",
    unit: "N/m",
    symbol: "k",
    description: "Force constant from load and extension in SI units."
  })
});

const NUMBER_BOUNDS = Object.freeze({
  loadN: Object.freeze({ min: 0, max: 10 }),
  extensionCm: Object.freeze({ min: 0, max: 20 }),
  elasticLimitN: Object.freeze({ min: 5, max: 10 }),
  parallax: Object.freeze({ min: 0, max: 1, integer: true }),
  mirrorAligned: Object.freeze({ min: 0, max: 1, integer: true })
});

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function createInitialState(config = {}) {
  const base = {
    loadN: 2,
    extensionCm: 4,
    elasticLimitN: 8,
    parallax: 0,
    mirrorAligned: 1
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
    return { ...state, loadN: 2, parallax: 0, mirrorAligned: 1 };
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
  const input = state || {};
  const loadN = clampNumber(input.loadN, 0, 10, 0);
  const extensionCm = clampNumber(input.extensionCm, 0, 20, 0);
  const elasticLimitN = clampNumber(input.elasticLimitN, 5, 10, 8);
  const parallax = Boolean(input.parallax);
  const mirrorAligned = Boolean(input.mirrorAligned);
  const forceN = roundTo(loadN, 1);
  // SI intermediates: force in N, extension in metres, k in N/m.
  const extensionM = extensionCm / 100;
  const springConstantNPerM = extensionM > 0 ? loadN / extensionM : 0;
  const springConstantNPerCm = extensionCm > 0 ? loadN / extensionCm : 0;

  const faults = [];
  if (loadN > elasticLimitN) {
    faults.push({
      code: "exceeded_elastic_limit_permanent_set",
      severity: "critical",
      message: "Load exceeds the elastic limit of the spring.",
      hint: "Reduce the load to the elastic region."
    });
  }
  if (parallax && !mirrorAligned) {
    faults.push({
      code: "parallax_mirror_scale_error",
      severity: "warning",
      message: "The scale is viewed with parallax while the mirror is not aligned.",
      hint: "Align the eye with the mirror reflection."
    });
  }
  if (!(extensionCm > 0)) {
    faults.push({
      code: "invalid_zero_extension",
      severity: "critical",
      message: "Extension must be positive to determine the spring constant.",
      hint: "Apply a load and wait for the spring to extend."
    });
  }

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults.map((fault) => fault.message).join("; ");
  return {
    forceN,
    extensionCm: roundTo(extensionCm, 1),
    extensionM: roundTo(extensionM, 6),
    springConstantNPerCm: roundTo(springConstantNPerCm, 3),
    springConstantNPerM: roundTo(springConstantNPerM, 3),
    loadN: roundTo(loadN, 1),
    elasticLimitN: roundTo(elasticLimitN, 1),
    faults,
    canLog,
    logBlockReason
  };
}

export function evaluateFaults(state) {
  return evaluate(state).faults;
}

export function computeObservationRow(state) {
  const derived = evaluate(state);
  if (!derived.canLog) return null;
  return {
    loadN: derived.loadN,
    forceN: derived.forceN,
    extensionCm: derived.extensionCm,
    extensionM: derived.extensionM,
    springConstantNPerCm: derived.springConstantNPerCm,
    springConstantNPerM: derived.springConstantNPerM
  };
}

export function captureReading(state) {
  return computeObservationRow(state);
}

const isObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const finite = (value) => {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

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
  const samples = rows.map((row) => finite(row[key])).filter((value) => value !== null);
  if (!samples.length) return null;
  const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
  const min = Math.min(...samples);
  const max = Math.max(...samples);
  return { mean, range: max - min, min, max, count: samples.length };
}

export function summarize(input = []) {
  const rows = rowsFrom(input);
  if (!rows.length) return { items: [], values: {} };
  const extension = stats(rows, "extensionCm");
  const force = stats(rows, "loadN") || stats(rows, "forceN");
  const kSI = stats(rows, "springConstantNPerM");
  const kCm = stats(rows, "springConstantNPerCm");
  if (!extension && !force && !kSI && !kCm) return { items: [], values: {} };

  const values = { trials: rows.length };
  const items = [];
  const primaryK = kSI || kCm;
  if (primaryK) {
    const kValue = kSI ? primaryK.mean : primaryK.mean * 100;
    values.k = kValue;
    values.mean_springConstantNPerM = kValue;
    items.push({
      label: "Mean spring constant k",
      value: `${kValue.toFixed(1)} N/m`,
      detail: `Range ${(primaryK.range / (kSI ? 1 : 100)).toFixed(2)} N/m · ${primaryK.count} value${primaryK.count === 1 ? "" : "s"}`
    });
  }
  if (extension) {
    values.extensionCm = extension.mean;
    values.mean_extensionCm = extension.mean;
    values.range_extensionCm = extension.range;
    items.push({
      label: "Mean extension",
      value: `${extension.mean.toFixed(1)} cm`,
      detail: `Range ${extension.range.toFixed(1)} cm · ${extension.count} value${extension.count === 1 ? "" : "s"}`
    });
  }
  if (force) {
    values.loadN = force.mean;
    values.mean_loadN = force.mean;
    values.range_loadN = force.range;
  }
  if (kCm) {
    values.springConstantNPerCm = kCm.mean;
    values.mean_springConstantNPerCm = kCm.mean;
    values.range_springConstantNPerCm = kCm.range;
  } else if (kSI) {
    values.springConstantNPerCm = kSI.mean / 100;
    values.mean_springConstantNPerCm = kSI.mean / 100;
    values.range_springConstantNPerCm = kSI.range / 100;
  }
  if (kSI) {
    values.springConstantNPerM = kSI.mean;
    values.mean_springConstantNPerM = kSI.mean;
    values.range_springConstantNPerM = kSI.range;
  } else if (kCm) {
    values.springConstantNPerM = kCm.mean * 100;
    values.mean_springConstantNPerM = kCm.mean * 100;
    values.range_springConstantNPerM = kCm.range * 100;
  }
  return { items, values };
}
