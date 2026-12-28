// Pure deterministic simulation for the Class 11 helical spring lab.
// SI units are canonical internally (N, m); cm aliases are presentation only.
import { clampNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  GRAVITY_M_S2: Object.freeze({
    value: 9.8, unit: "m/s^2", symbol: "g",
    description: "Acceleration due to gravity in SI units."
  }),
  GRAVITY_CM_S2: Object.freeze({
    value: 980, unit: "cm/s^2", symbol: "g",
    description: "Display conversion of gravity (1 m = 100 cm)."
  }),
  CM_PER_M: Object.freeze({
    value: 100, unit: "cm/m", symbol: "k_cm",
    description: "Display conversion: 1 m = 100 cm."
  }),
  NCM_TO_NPM_FACTOR: Object.freeze({
    value: 100, unit: "N/m per N/cm", symbol: "k_Nm/k_Ncm",
    description: "k (N/m) = k (N/cm) x 100."
  }),
  DEFAULT_SPRING_CONSTANT_NM: Object.freeze({
    value: 50, unit: "N/m", symbol: "k",
    description: "Nominal helical spring force constant (0.5 N/cm)."
  }),
  HOOKE_EQUATION: Object.freeze({
    value: "F = k * x",
    unit: "N/m",
    symbol: "k",
    description: "Hooke's law within the elastic limit (F in N, x in m)."
  }),
  SPRING_POTENTIAL_ENERGY: Object.freeze({
    value: "U = 1/2 * k * x^2",
    unit: "J",
    symbol: "U",
    description: "Elastic potential energy stored in the spring."
  })
});

const NUMBER_BOUNDS = Object.freeze({
  loadN: Object.freeze({ min: 0, max: 10, step: 0.1 }),
  extensionCm: Object.freeze({ min: 0, max: 20, step: 0.1 }),
  elasticLimitN: Object.freeze({ min: 5, max: 10, step: 0.1 }),
  springConstantNm: Object.freeze({ min: 1, max: 500, step: 0.1 }),
  permanentSetCm: Object.freeze({ min: 0, max: 20, step: 0.1 }),
  parallax: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  mirrorAligned: Object.freeze({ min: 0, max: 1, step: 1, integer: true })
});

function stepDecimals(step) {
  const text = String(step);
  const dot = text.indexOf(".");
  return dot < 0 ? 0 : text.length - dot - 1;
}

function quantize(value, step) {
  if (!Number.isFinite(step) || step <= 0) return value;
  const decimals = stepDecimals(step);
  return Math.round((value / step) + 1e-9) * step;
}

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function clampBound(key, value, fallback) {
  const bounds = NUMBER_BOUNDS[key];
  if (!bounds) return clampNumber(value, 0, 1e9, fallback);
  let next = clampNumber(value, bounds.min, bounds.max, fallback ?? bounds.min);
  if (bounds.integer) next = Math.round(next);
  next = quantize(next, bounds.step);
  next = roundTo(next, stepDecimals(bounds.step));
  if (!Number.isFinite(next)) next = fallback ?? bounds.min;
  return next;
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

export function createInitialState(config = {}) {
  const cfg = isObject(config) ? config : {};
  const loadN = clampBound("loadN", cfg.loadN ?? 2, 2);
  const elasticLimitN = clampBound("elasticLimitN", cfg.elasticLimitN ?? 8, 8);
  const springConstantNm = clampBound("springConstantNm", cfg.springConstantNm ?? 50, 50);
  const permanentSetCm = clampBound("permanentSetCm", cfg.permanentSetCm ?? 0, 0);
  const parallax = clampBound("parallax", cfg.parallax ?? 0, 0);
  const mirrorAligned = clampBound("mirrorAligned", cfg.mirrorAligned ?? 1, 1);
  // extension derived from load + permanent set
  const extensionCm = roundTo(permanentSetCm + (loadN / springConstantNm) * 100, 1);
  return {
    loadN,
    elasticLimitN,
    springConstantNm,
    permanentSetCm,
    parallax,
    mirrorAligned,
    extensionCm
  };
}

export function step(state, action) {
  if (state === null || state === undefined) state = createInitialState();
  if (!isObject(state)) state = createInitialState();
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return { ...state };
  }
  if (action.type === "reset") {
    return createInitialState(action.config || {});
  }
  if (action.type === "resetFaults") {
    const preservedLoad = clampBound("loadN", state.loadN, 2);
    const preservedK = clampBound("springConstantNm", state.springConstantNm, 50);
    const preservedLimit = clampBound("elasticLimitN", state.elasticLimitN, 8);
    const extensionCm = roundTo(0 + (preservedLoad / preservedK) * 100, 1);
    return {
      ...state,
      loadN: preservedLoad,
      elasticLimitN: preservedLimit,
      springConstantNm: preservedK,
      permanentSetCm: 0,
      parallax: 0,
      mirrorAligned: 1,
      extensionCm
    };
  }
  if (action.type === "set") {
    const key = action.key;
    if (Object.hasOwn(NUMBER_BOUNDS, key)) {
      const bounds = NUMBER_BOUNDS[key];
      let nextValue = clampBound(key, action.value, state[key]);
      if (Object.is(nextValue, state[key])) {
        // still recompute extension for load changes handled below
      }
      let nextState = { ...state, [key]: nextValue };
      // accumulate permanent set if load exceeds elastic limit
      if (key === "loadN") {
        const limit = clampBound("elasticLimitN", state.elasticLimitN, 8);
        if (nextValue > limit) {
          const prevLoad = clampBound("loadN", state.loadN, 0);
          const incremental = nextValue - Math.max(prevLoad, limit);
          if (incremental > 0) {
            const k = clampBound("springConstantNm", state.springConstantNm, 50);
            const plastic = (incremental / k) * 100 * 0.35;
            const newSet = clampBound("permanentSetCm", (state.permanentSetCm || 0) + plastic, 0);
            nextState.permanentSetCm = newSet;
          }
        }
      }
      // recompute extension
      const k = clampBound("springConstantNm", nextState.springConstantNm, 50);
      const ps = clampBound("permanentSetCm", nextState.permanentSetCm, 0);
      nextState.extensionCm = roundTo(ps + (nextState.loadN / k) * 100, 1);
      if (nextState.extensionCm > 20) nextState.extensionCm = 20;
      if (nextState.extensionCm < 0) nextState.extensionCm = 0;
      return nextState;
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
  const loadN = clampBound("loadN", input.loadN, 2);
  const elasticLimitN = clampBound("elasticLimitN", input.elasticLimitN, 8);
  const springConstantNm = clampBound("springConstantNm", input.springConstantNm, 50);
  const permanentSetCm = clampBound("permanentSetCm", input.permanentSetCm, 0);
  const parallax = Boolean(input.parallax);
  const mirrorAligned = Boolean(input.mirrorAligned ?? true);

  const elasticExtensionCm = (loadN / springConstantNm) * 100;
  let extensionCm = permanentSetCm + elasticExtensionCm;
  extensionCm = clampBound("extensionCm", extensionCm, 0);

  const extensionM = extensionCm / 100;
  const permanentSetM = permanentSetCm / 100;
  const springConstantNPerM = extensionM > 0 ? loadN / extensionM : 0;
  const springConstantNPerCm = extensionCm > 0 ? loadN / extensionCm : 0;

  // potential energy using elastic extension only
  const elasticExtensionM = elasticExtensionCm / 100;
  const potentialEnergyJ = 0.5 * springConstantNm * elasticExtensionM * elasticExtensionM;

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
  if (permanentSetCm > 0 && loadN === 0) {
    faults.push({
      code: "permanent_set_residual",
      severity: "warning",
      message: "Residual permanent set remains after unloading; reset faults before logging.",
      hint: "Use Reset Faults to clear the permanent set."
    });
  }

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults.map((f) => f.message).join("; ");
  return {
    loadN: roundTo(loadN, 1),
    forceN: roundTo(loadN, 1),
    extensionCm: roundTo(extensionCm, 1),
    extensionM: roundTo(extensionM, 6),
    permanentSetCm: roundTo(permanentSetCm, 1),
    permanentSetM: roundTo(permanentSetM, 6),
    springConstantNm: roundTo(springConstantNm, 1),
    springConstantNPerCm: roundTo(springConstantNPerCm, 3),
    springConstantNPerM: roundTo(springConstantNPerM, 3),
    potentialEnergyJ: roundTo(potentialEnergyJ, 4),
    elasticLimitN: roundTo(elasticLimitN, 1),
    parallax,
    mirrorAligned,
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
    springConstantNPerM: derived.springConstantNPerM,
    permanentSetCm: derived.permanentSetCm,
    potentialEnergyJ: derived.potentialEnergyJ
  };
}

export function captureReading(state) {
  return computeObservationRow(state);
}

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
    if (isObject(input.values)) return [input.values];
    if (input.springConstantNPerCm !== undefined || input.extensionCm !== undefined || input.loadN !== undefined) {
      return [input];
    }
    return [evaluate(input)];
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
  const pe = stats(rows, "potentialEnergyJ");
  if (pe) {
    values.potentialEnergyJ = pe.mean;
    values.mean_potentialEnergyJ = pe.mean;
  }
  return { items, values };
}