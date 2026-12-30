// Pure deterministic simulation for the Class 11 simple pendulum lab.
// SI units are used internally (m, s); cm aliases are presentation-only.
import { clampNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  PI: Object.freeze({
    value: Math.PI,
    unit: "1",
    symbol: "pi",
    description: "Mathematical constant pi."
  }),
  OSCILLATION_COUNT: Object.freeze({
    value: 20,
    unit: "osc",
    symbol: "n",
    description: "Number of oscillations timed for one trial."
  }),
  GRAVITY_M_S2: Object.freeze({
    value: 9.8,
    unit: "m/s^2",
    symbol: "g",
    description: "Standard gravitational acceleration used for the expected period and second's pendulum."
  }),
  // SI form of g = 4*pi^2*L/T^2 with L in metres and T in seconds.
  GRAVITY_EQUATION: Object.freeze({
    value: "g = 4 * pi^2 * L_m / T_s^2",
    unit: "m/s^2",
    symbol: "g",
    description: "Acceleration due to gravity from the pendulum period."
  })
});

const GRAVITY_M_S2 = CONSTANTS.GRAVITY_M_S2.value;
const OSCILLATION_COUNT = CONSTANTS.OSCILLATION_COUNT.value;

const NUMBER_BOUNDS = Object.freeze({
  stringLength: Object.freeze({ min: 60, max: 100, step: 0.1 }),
  bobRadius: Object.freeze({ min: 1, max: 2, step: 0.1 }),
  includeBobRadius: Object.freeze({ min: 0, max: 1, integer: true, step: 1 }),
  amplitudeDeg: Object.freeze({ min: 5, max: 20, step: 1 }),
  conical: Object.freeze({ min: 0, max: 1, integer: true, step: 1 }),
  measuredTime20: Object.freeze({ min: 20, max: 60, step: 0.1 }),
  timingErrorS: Object.freeze({ min: -0.5, max: 0.5, step: 0.1 })
});

// SI field names map to their presentation aliases and bounds.
const SI_FIELDS = Object.freeze({
  stringLengthM: Object.freeze({ cmKey: "stringLength", min: 0.6, max: 1.0, step: 0.001, factor: 100 }),
  bobRadiusM: Object.freeze({ cmKey: "bobRadius", min: 0.01, max: 0.02, step: 0.001, factor: 100 })
});

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function stepDecimals(step) {
  const text = String(step);
  if (!text.includes(".")) return 0;
  return text.split(".")[1].length;
}

// Symmetric half-away-from-zero quantization onto the nearest step multiple.
function snapToStep(value, step) {
  const decimals = stepDecimals(step);
  const factor = 10 ** decimals;
  const stepUnits = Math.round(step * factor);
  const scaled = value * factor;
  const snappedUnits = Math.sign(scaled) * Math.round(Math.abs(scaled) / stepUnits) * stepUnits;
  return roundTo(snappedUnits / factor, decimals + 2);
}

function coerceValue(value, bounds, fallback) {
  const snapped = snapToStep(clampNumber(value, bounds.min, bounds.max, fallback), bounds.step || 1);
  let next = clampNumber(snapped, bounds.min, bounds.max, fallback);
  if (bounds.integer) next = Math.round(next);
  return roundTo(next, 4);
}

function toFinite(value) {
  if (value === null || value === undefined || value === "" || typeof value === "boolean") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function cmInput(input, siKey, cmKey, fallbackCm) {
  const info = SI_FIELDS[siKey];
  const siValue = toFinite(input[siKey]);
  if (siValue !== null) {
    const bounds = Object.freeze({ min: info.min, max: info.max, step: info.step });
    return coerceValue(siValue, bounds, info.min) * info.factor;
  }
  const cmValue = toFinite(input[cmKey]);
  if (cmValue !== null) {
    const bounds = NUMBER_BOUNDS[cmKey];
    return coerceValue(cmValue, bounds, fallbackCm);
  }
  return fallbackCm;
}

export function createInitialState(config = {}) {
  const input = config && typeof config === "object" ? config : {};
  const stringLength = cmInput(input, "stringLengthM", "stringLength", 80);
  const bobRadius = cmInput(input, "bobRadiusM", "bobRadius", 1.2);
  const includeBobRadius = input.includeBobRadius === undefined ? 1 : coerceValue(toFinite(input.includeBobRadius) ?? 1, NUMBER_BOUNDS.includeBobRadius, 1);
  const amplitudeDeg = coerceValue(toFinite(input.amplitudeDeg) ?? 10, NUMBER_BOUNDS.amplitudeDeg, 10);
  const conical = input.conical === undefined ? 0 : coerceValue(toFinite(input.conical) ?? 0, NUMBER_BOUNDS.conical, 0);
  const timingErrorS = coerceValue(toFinite(input.timingErrorS) ?? 0, NUMBER_BOUNDS.timingErrorS, 0);
  const providedTime = toFinite(input.measuredTime20);
  const providedLength = [
    input.stringLength, input.stringLengthM, input.bobRadius, input.bobRadiusM
  ].some((value) => toFinite(value) !== null) || (input.includeBobRadius !== undefined && toFinite(input.includeBobRadius) !== null);
  let measuredTime20;
  if (providedTime !== null) {
    measuredTime20 = coerceValue(providedTime, NUMBER_BOUNDS.measuredTime20, 36.0);
  } else if (providedLength) {
    measuredTime20 = expectedTime20For({
      stringLength,
      bobRadius,
      includeBobRadius,
      timingErrorS
    });
  } else {
    measuredTime20 = 36.0;
  }
  return {
    stringLength,
    stringLengthM: roundTo(stringLength / 100, 4),
    bobRadius,
    bobRadiusM: roundTo(bobRadius / 100, 4),
    includeBobRadius,
    amplitudeDeg,
    conical,
    measuredTime20,
    timingErrorS
  };
}

function expectedTime20For(lengthState) {
  const effectiveM = (
    lengthState.stringLength + (lengthState.includeBobRadius ? lengthState.bobRadius : 0)
  ) / 100;
  if (!(effectiveM > 0)) return 36.0;
  const shmTime20 = 20 * 2 * Math.PI * Math.sqrt(effectiveM / GRAVITY_M_S2);
  return coerceValue(
    shmTime20 + (Number(lengthState.timingErrorS) || 0),
    NUMBER_BOUNDS.measuredTime20,
    36.0
  );
}

function coupleMeasuredTime20(state) {
  return { ...state, measuredTime20: expectedTime20For(state) };
}

function copyState(state) {
  const input = state && typeof state === "object" ? state : {};
  const stringValueM = toFinite(input.stringLengthM);
  const bobValueM = toFinite(input.bobRadiusM);
  const stringValue = toFinite(input.stringLength);
  const bobValue = toFinite(input.bobRadius);
  return {
    stringLength: stringValue !== null ? coerceValue(stringValue, NUMBER_BOUNDS.stringLength, 80)
      : stringValueM !== null ? coerceValue(stringValueM, { min: 0.6, max: 1.0, step: 0.001 }, 0.8) * 100
        : 80,
    bobRadius: bobValue !== null ? coerceValue(bobValue, NUMBER_BOUNDS.bobRadius, 1.2)
      : bobValueM !== null ? coerceValue(bobValueM, { min: 0.01, max: 0.02, step: 0.001 }, 0.012) * 100
        : 1.2,
    includeBobRadius: input.includeBobRadius === undefined ? 1 : (toFinite(input.includeBobRadius) ? 1 : 0),
    amplitudeDeg: coerceValue(toFinite(input.amplitudeDeg) ?? 10, NUMBER_BOUNDS.amplitudeDeg, 10),
    conical: input.conical === undefined ? 0 : (toFinite(input.conical) ? 1 : 0),
    measuredTime20: coerceValue(toFinite(input.measuredTime20) ?? 36, NUMBER_BOUNDS.measuredTime20, 36),
    timingErrorS: coerceValue(toFinite(input.timingErrorS) ?? 0, NUMBER_BOUNDS.timingErrorS, 0)
  };
}

function withSI(state) {
  return {
    ...state,
    stringLengthM: roundTo(state.stringLength / 100, 4),
    bobRadiusM: roundTo(state.bobRadius / 100, 4)
  };
}

export function step(state, action) {
  const base = withSI(copyState(state));
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return { ...base };
  }
  if (action.type === "reset") {
    return createInitialState(action.config || {});
  }
  if (action.type === "resetFaults") {
    return { ...base, amplitudeDeg: 10, conical: 0, includeBobRadius: 1 };
  }
  if (action.type === "set") {
    const key = action.key;
    if (key === "stringLength" || key === "bobRadius") {
      const bounds = NUMBER_BOUNDS[key];
      const current = base[key];
      const nextCm = coerceValue(toFinite(action.value) ?? current, bounds, current);
      if (Object.is(nextCm, current)) return { ...base };
      const out = { ...base, [key]: nextCm };
      return coupleMeasuredTime20(withSI(out));
    }
    if (Object.hasOwn(SI_FIELDS, key)) {
      const info = SI_FIELDS[key];
      const cmKey = info.cmKey;
      const bounds = { min: info.min, max: info.max, step: info.step };
      const currentM = base[`${cmKey === "stringLength" ? "stringLength" : "bobRadius"}M`];
      const nextM = coerceValue(toFinite(action.value) ?? currentM, bounds, currentM);
      if (Object.is(nextM, currentM)) return { ...base };
      const out = { ...base, [key]: nextM, [cmKey]: roundTo(nextM * info.factor, 1) };
      return coupleMeasuredTime20(withSI(out));
    }
    if (key === "includeBobRadius") {
      const bounds = NUMBER_BOUNDS[key];
      const current = base[key];
      const nextValue = coerceValue(toFinite(action.value) ?? current, bounds, current);
      if (Object.is(nextValue, current)) return { ...base };
      return coupleMeasuredTime20({ ...base, [key]: nextValue });
    }
    if (key === "timingErrorS") {
      const bounds = NUMBER_BOUNDS[key];
      const current = base[key];
      const nextValue = coerceValue(toFinite(action.value) ?? current, bounds, current);
      if (Object.is(nextValue, current)) return { ...base };
      return coupleMeasuredTime20({ ...base, [key]: nextValue });
    }
    if (key === "conical" || key === "amplitudeDeg" || key === "measuredTime20") {
      const bounds = NUMBER_BOUNDS[key];
      const current = base[key];
      const nextValue = coerceValue(toFinite(action.value) ?? current, bounds, current);
      if (Object.is(nextValue, current)) return { ...base };
      return { ...base, [key]: nextValue };
    }
    return { ...base };
  }
  if (action.type === "toggle") {
    const key = action.key;
    if (key === "includeBobRadius") {
      return coupleMeasuredTime20({ ...base, [key]: base[key] ? 0 : 1 });
    }
    if (key === "conical") {
      return { ...base, [key]: base[key] ? 0 : 1 };
    }
    return { ...base };
  }
  return { ...base };
}

export function evaluate(state) {
  const norm = createInitialState(state || {});
  const stringLengthCm = roundTo(norm.stringLength, 1);
  const bRadiusCm = roundTo(norm.bobRadius, 1);
  const includeBobRadius = Boolean(norm.includeBobRadius);
  const effectiveLengthM = roundTo(
    includeBobRadius ? norm.stringLengthM + norm.bobRadiusM : norm.stringLengthM,
    6
  );
  const effectiveLengthCm = roundTo(effectiveLengthM * 100, 1);
  const amplitudeDeg = norm.amplitudeDeg;
  const conical = Boolean(norm.conical);
  const measuredTime20 = norm.measuredTime20;
  const periodS = measuredTime20 / OSCILLATION_COUNT;
  const periodSquaredS2 = periodS ** 2;
  // SI intermediates: L in metres, T in seconds, g in m/s^2.
  const gMPerS2 = periodSquaredS2 > 0
    ? (4 * Math.PI ** 2 * effectiveLengthM) / periodSquaredS2
    : 0;
  const gCmS2 = gMPerS2 * 100;

  // Expected SHM period from T = 2*pi*sqrt(L/g) using standard gravity.
  const expectedPeriodS = effectiveLengthM > 0
    ? 2 * Math.PI * Math.sqrt(effectiveLengthM / GRAVITY_M_S2)
    : 0;
  const expectedTime20S = expectedPeriodS * OSCILLATION_COUNT;

  // Finite-amplitude correction T = T0 * (1 + theta0^2 / 16) applies beyond the
  // small-angle SHM limit (amplitude > 15 deg).
  const largeAmplitude = amplitudeDeg > 15;
  const thetaRad = amplitudeDeg * Math.PI / 180;
  const finiteAmpDeltaFactor = largeAmplitude ? (thetaRad ** 2) / 16 : 0;
  const finiteAmpCorrectionPct = finiteAmpDeltaFactor * 100;
  const correctedPeriodS = expectedPeriodS * (1 + finiteAmpDeltaFactor);
  const correctedTime20S = correctedPeriodS * OSCILLATION_COUNT;

  // Length of a second's pendulum (T = 2 s): L = g * T^2 / (4*pi^2) = g / pi^2.
  const secondsPendulumLengthM = GRAVITY_M_S2 / (Math.PI ** 2);
  const secondsPendulumLengthCm = secondsPendulumLengthM * 100;

  const faults = [];
  if (largeAmplitude) {
    faults.push({
      code: "large_amplitude_non_shm",
      severity: "warning",
      message: "Amplitude exceeds the small-angle SHM limit.",
      hint: "Keep amplitude below about 15 degrees."
    });
  }
  if (conical) {
    faults.push({
      code: "conical_swing_spin",
      severity: "warning",
      message: "The bob swings conically instead of in one plane.",
      hint: "Ensure the pendulum swings in a single vertical plane."
    });
  }
  if (!includeBobRadius && bRadiusCm > 0) {
    faults.push({
      code: "forgot_bob_radius_in_length",
      severity: "warning",
      message: "Bob radius is not included in the effective length.",
      hint: "Measure L to the centre of the bob."
    });
  }
  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults.map((fault) => fault.message).join("; ");
  return {
    stringLengthCm,
    stringLengthM: roundTo(norm.stringLengthM, 4),
    bobRadiusCm: bRadiusCm,
    bobRadiusM: roundTo(norm.bobRadiusM, 4),
    effectiveLengthCm,
    effectiveLengthM: roundTo(effectiveLengthM, 6),
    amplitudeDeg: roundTo(amplitudeDeg, 1),
    conical: conical ? 1 : 0,
    timingErrorS: roundTo(norm.timingErrorS, 1),
    time20S: roundTo(measuredTime20, 1),
    periodS: roundTo(periodS, 3),
    periodSquaredS2: roundTo(periodSquaredS2, 3),
    expectedPeriodS: roundTo(expectedPeriodS, 4),
    expectedTime20S: roundTo(expectedTime20S, 3),
    finiteAmpDeltaFactor: roundTo(finiteAmpDeltaFactor, 5),
    finiteAmpCorrectionPct: roundTo(finiteAmpCorrectionPct, 3),
    correctedPeriodS: roundTo(correctedPeriodS, 4),
    correctedTime20S: roundTo(correctedTime20S, 3),
    secondsPendulumLengthM: roundTo(secondsPendulumLengthM, 4),
    secondsPendulumLengthCm: roundTo(secondsPendulumLengthCm, 1),
    gCmS2: roundTo(gCmS2, 1),
    gMPerS2: roundTo(gMPerS2, 4),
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
    stringLengthCm: derived.stringLengthCm,
    bobRadiusCm: derived.bobRadiusCm,
    effectiveLengthCm: derived.effectiveLengthCm,
    effectiveLengthM: derived.effectiveLengthM,
    time20S: derived.time20S,
    periodS: derived.periodS,
    periodSquaredS2: derived.periodSquaredS2,
    gCmS2: derived.gCmS2,
    gMPerS2: derived.gMPerS2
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
    if (isObject(input.values)) return [input.values];
    if (["effectiveLengthCm", "periodSquaredS2", "gMPerS2", "gCmS2"].some((key) => Object.hasOwn(input, key))) {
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

function linearFit(rows) {
  const points = [];
  for (const row of rows) {
    const y = finite(row.periodSquaredS2);
    let x = finite(row.effectiveLengthM);
    if (x === null) {
      const cm = finite(row.effectiveLengthCm);
      if (cm !== null) x = cm / 100;
    }
    if (x === null || y === null) continue;
    points.push({ x, y });
  }
  if (points.length < 2) return null;
  const distinctX = new Set(points.map((point) => roundTo(point.x, 6)));
  if (distinctX.size < 2) return null;
  const n = points.length;
  const sumX = points.reduce((sum, point) => sum + point.x, 0);
  const sumY = points.reduce((sum, point) => sum + point.y, 0);
  const meanX = sumX / n;
  const meanY = sumY / n;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const point of points) {
    const dx = point.x - meanX;
    const dy = point.y - meanY;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  if (sxx <= 1e-12) return null;
  const slope = sxy / sxx; // T^2 per metre (s^2/m) = 4*pi^2/g for a simple pendulum
  const intercept = meanY - slope * meanX;
  const ssRes = points.reduce((sum, point) => {
    const predicted = slope * point.x + intercept;
    return sum + (point.y - predicted) ** 2;
  }, 0);
  const r2 = syy > 1e-12 ? Math.max(0, Math.min(1, 1 - ssRes / syy)) : 1;
  const gFromSlopeMPerS2 = slope > 0 ? (4 * Math.PI ** 2) / slope : 0;
  // Second's pendulum: T = 2 s -> T^2 = 4 s^2 -> L = (4 - intercept) / slope.
  const secondsPendulumLengthM = slope > 0 ? (4 - intercept) / slope : 0;
  return {
    slope: roundTo(slope, 4),
    intercept: roundTo(intercept, 4),
    r2: roundTo(r2, 4),
    gFromSlopeMPerS2: roundTo(gFromSlopeMPerS2, 4),
    secondsPendulumLengthCm: roundTo(secondsPendulumLengthM * 100, 2),
    pointsUsed: n
  };
}

export function summarize(input = []) {
  const rows = rowsFrom(input);
  if (!rows.length) return { items: [], values: {} };
  const length = stats(rows, "effectiveLengthCm");
  const periodSquared = stats(rows, "periodSquaredS2");
  const gSI = stats(rows, "gMPerS2");
  const gCm = stats(rows, "gCmS2");
  const fit = linearFit(rows);
  if (!length && !periodSquared && !gSI && !gCm && !fit) return { items: [], values: {} };

  const values = { trials: rows.length };
  const items = [];
  const primaryG = gSI || gCm;
  if (primaryG) {
    const gValue = gSI ? primaryG.mean : primaryG.mean / 100;
    values.g = gValue;
    values.mean_gMPerS2 = gValue;
    items.push({
      label: "Mean g",
      value: `${gValue.toFixed(3)} m/s^2`,
      detail: `Range ${(primaryG.range / (gSI ? 1 : 100)).toFixed(4)} m/s^2 · ${primaryG.count} value${primaryG.count === 1 ? "" : "s"}`
    });
  }
  if (length) {
    values.effectiveLengthCm = length.mean;
    values.mean_effectiveLengthCm = length.mean;
    values.range_effectiveLengthCm = length.range;
    items.push({
      label: "Mean effective length",
      value: `${length.mean.toFixed(1)} cm`,
      detail: `Range ${length.range.toFixed(1)} cm · ${length.count} value${length.count === 1 ? "" : "s"}`
    });
  }
  if (periodSquared) {
    values.periodSquaredS2 = periodSquared.mean;
    values.mean_periodSquaredS2 = periodSquared.mean;
    values.range_periodSquaredS2 = periodSquared.range;
  }
  if (gCm) {
    values.gCmS2 = gCm.mean;
    values.mean_gCmS2 = gCm.mean;
    values.range_gCmS2 = gCm.range;
  } else if (gSI) {
    values.gCmS2 = gSI.mean * 100;
    values.mean_gCmS2 = gSI.mean * 100;
    values.range_gCmS2 = gSI.range * 100;
  }
  if (gSI) {
    values.gMPerS2 = gSI.mean;
    values.mean_gMPerS2 = gSI.mean;
    values.range_gMPerS2 = gSI.range;
  } else if (gCm) {
    values.gMPerS2 = gCm.mean / 100;
    values.mean_gMPerS2 = gCm.mean / 100;
    values.range_gMPerS2 = gCm.range / 100;
  }
  if (fit) {
    values.fit = fit;
    values.gFromSlopeMPerS2 = fit.gFromSlopeMPerS2;
    values.secondsPendulumLengthCm = fit.secondsPendulumLengthCm;
    items.push({
      label: "g from T^2 versus L slope",
      value: `${fit.gFromSlopeMPerS2.toFixed(3)} m/s^2`,
      detail: `OLS slope = ${fit.slope.toFixed(4)} s^2/m · intercept = ${fit.intercept.toFixed(4)} s^2 · R^2 = ${fit.r2.toFixed(4)}`
    });
    items.push({
      label: "Second's pendulum length",
      value: `${fit.secondsPendulumLengthCm.toFixed(1)} cm`,
      detail: "Fit length at T = 2.00 s (T^2 = 4 s^2)"
    });
  }
  return { items, values };
}
