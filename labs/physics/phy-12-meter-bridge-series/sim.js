// Pure deterministic simulation for the Class 12 Meter Bridge Series Combination lab.
// NCERT Class 12 (Current Electricity): R_s = R1 + R2; X = R * (100 - l) / l.
// Strict SI units internally (m, ohm, div, s); presentation converts lengths to cm.
// Runs natively in Node.js with zero browser globals or DOM access.

export const CONSTANTS = Object.freeze({
  BRIDGE_WIRE_LENGTH_CM: Object.freeze({
    value: 100,
    unit: "cm",
    symbol: "L_wire",
    description: "Length of the uniform constantan metre-bridge resistance wire."
  }),
  GALVANOMETER_RANGE_DIV: Object.freeze({
    value: 30,
    unit: "div",
    symbol: "theta_max",
    description: "Full deflection range of the centre-zero galvanometer on either side of zero."
  }),
  GALVANOMETER_GAIN_DIV_PER_CM: Object.freeze({
    value: 1.2,
    unit: "div/cm",
    symbol: "k_G",
    description: "Deflection sensitivity of the centre-zero galvanometer near balance."
  }),
  NULL_TOLERANCE_CM: Object.freeze({
    value: 0.15,
    unit: "cm",
    symbol: "dl_null",
    description: "Distance tolerance around the exact null length accepted as balanced."
  }),
  EXTREME_MIN_CM: Object.freeze({
    value: 15,
    unit: "cm",
    symbol: "l_min",
    description: "Lower balancing-length limit below which end resistance dominates."
  }),
  EXTREME_MAX_CM: Object.freeze({
    value: 85,
    unit: "cm",
    symbol: "l_max",
    description: "Upper balancing-length limit above which end resistance dominates."
  }),
  RECOMMENDED_MIN_CM: Object.freeze({
    value: 30,
    unit: "cm",
    symbol: "l_rec_min",
    description: "Lower bound of the preferred 30–70 cm balancing region."
  }),
  RECOMMENDED_MAX_CM: Object.freeze({
    value: 70,
    unit: "cm",
    symbol: "l_rec_max",
    description: "Upper bound of the preferred 30–70 cm balancing region."
  }),
  SUPPLY_VOLTAGE_V: Object.freeze({
    value: 2.0,
    unit: "V",
    symbol: "E",
    description: "Nominal DC EMF of the battery eliminator driving the metre bridge."
  })
});

export const MODE_META = Object.freeze([
  Object.freeze({ index: 0, key: "r1", label: "R₁ only" }),
  Object.freeze({ index: 1, key: "r2", label: "R₂ only" }),
  Object.freeze({ index: 2, key: "series", label: "Series (R₁ + R₂)" })
]);

const WIRE_CM = CONSTANTS.BRIDGE_WIRE_LENGTH_CM.value;
const GALV_RANGE = CONSTANTS.GALVANOMETER_RANGE_DIV.value;
const GALV_GAIN = CONSTANTS.GALVANOMETER_GAIN_DIV_PER_CM.value;
const NULL_TOL_CM = CONSTANTS.NULL_TOLERANCE_CM.value;
const EXTREME_MIN = CONSTANTS.EXTREME_MIN_CM.value;
const EXTREME_MAX = CONSTANTS.EXTREME_MAX_CM.value;
const REC_MIN = CONSTANTS.RECOMMENDED_MIN_CM.value;
const REC_MAX = CONSTANTS.RECOMMENDED_MAX_CM.value;

const NUMBER_BOUNDS = Object.freeze({
  knownResistance: Object.freeze({ min: 1, max: 150, step: 0.5 }),
  balanceLength: Object.freeze({ min: 0, max: WIRE_CM, step: 0.1 }),
  r1Ohm: Object.freeze({ min: 2, max: 30, step: 0.5 }),
  r2Ohm: Object.freeze({ min: 2, max: 30, step: 0.5 }),
  modeIndex: Object.freeze({ min: 0, max: 2, step: 1, integer: true }),
  interchangeGaps: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  keyClosed: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  endErrorFault: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  tSec: Object.freeze({ min: 0, max: 1e9, step: 0.01 })
});

const TOGGLE_KEYS = new Set(["interchangeGaps", "keyClosed", "endErrorFault"]);

function finiteNumber(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function clampNumber(value, min, max, fallback) {
  const num = finiteNumber(Number(value), fallback);
  return Math.min(max, Math.max(min, num));
}

// Symmetric half-away-from-zero snap (zero negative half-step bias).
function snapToStep(value, step) {
  if (!Number.isFinite(value)) return 0;
  if (!Number.isFinite(step) || step <= 0) return Math.round(value * 1e9) / 1e9;
  const inv = 1 / step;
  const snapped = (Math.sign(value) * Math.round(Math.abs(value) * inv)) / inv;
  return Object.is(snapped, -0) ? 0 : Math.round(snapped * 1e9) / 1e9;
}

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function syncDerivedSi(target) {
  target.bridgeLengthM = 1.0;
  target.balanceLengthM = roundTo(target.balanceLength / 100, 6);
  target.jockeyPosM = target.balanceLengthM;
}

export function getTargetResistance(state) {
  const r1 = clampNumber(state?.r1Ohm, NUMBER_BOUNDS.r1Ohm.min, NUMBER_BOUNDS.r1Ohm.max, 10);
  const r2 = clampNumber(state?.r2Ohm, NUMBER_BOUNDS.r2Ohm.min, NUMBER_BOUNDS.r2Ohm.max, 15);
  const modeIndex = Math.round(clampNumber(state?.modeIndex, 0, 2, 2));
  if (modeIndex === 0) return r1;
  if (modeIndex === 1) return r2;
  return r1 + r2;
}

export function createInitialState(config = {}) {
  const base = {
    knownResistance: 25.0,
    balanceLength: 50.0,
    r1Ohm: 10.0,
    r2Ohm: 15.0,
    modeIndex: 2,
    interchangeGaps: 0,
    keyClosed: 1,
    endErrorFault: 0,
    tSec: 0
  };
  const src = config && typeof config === "object" ? config : {};
  const merged = { ...base, ...src };
  if (Number.isFinite(Number(src.balanceLengthM)) && src.balanceLength === undefined) {
    merged.balanceLength = Number(src.balanceLengthM) * 100;
  }
  for (const [key, bounds] of Object.entries(NUMBER_BOUNDS)) {
    const raw = clampNumber(merged[key], bounds.min, bounds.max, base[key]);
    merged[key] = bounds.integer ? Math.round(raw) : snapToStep(raw, bounds.step);
  }
  syncDerivedSi(merged);
  return merged;
}

export function step(state, action) {
  if (!state || typeof state !== "object") state = createInitialState();
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return { ...state };
  }
  if (action.type === "reset") {
    return createInitialState(action.config || {});
  }
  if (action.type === "resetFaults") {
    // Clear fault toggles and bring an extreme balance point back into the safe middle region
    // without clobbering the student's chosen R1, R2, mode, or gap orientation.
    const next = { ...state, endErrorFault: 0, keyClosed: 1 };
    if (next.balanceLength < EXTREME_MIN || next.balanceLength > EXTREME_MAX) {
      const targetX = getTargetResistance(next);
      const R = clampNumber(next.knownResistance, NUMBER_BOUNDS.knownResistance.min, NUMBER_BOUNDS.knownResistance.max, 25);
      const naturalNull = next.interchangeGaps
        ? (WIRE_CM * targetX) / (R + targetX)
        : (WIRE_CM * R) / (R + targetX);
      if (naturalNull < EXTREME_MIN || naturalNull > EXTREME_MAX) {
        next.knownResistance = snapToStep(
          clampNumber(targetX, NUMBER_BOUNDS.knownResistance.min, NUMBER_BOUNDS.knownResistance.max, 25),
          NUMBER_BOUNDS.knownResistance.step
        );
        next.balanceLength = 50.0;
      } else {
        next.balanceLength = snapToStep(naturalNull, NUMBER_BOUNDS.balanceLength.step);
      }
    }
    syncDerivedSi(next);
    return next;
  }
  if (action.type === "set") {
    const key = action.key;
    if (key === "balanceLengthM" || key === "jockeyPosM") {
      const cm = clampNumber(Number(action.value) * 100, 0, WIRE_CM, state.balanceLength ?? 50);
      const next = { ...state, balanceLength: snapToStep(cm, NUMBER_BOUNDS.balanceLength.step) };
      syncDerivedSi(next);
      return next;
    }
    const bounds = NUMBER_BOUNDS[key];
    if (bounds) {
      const raw = clampNumber(action.value, bounds.min, bounds.max, state[key] ?? bounds.min);
      const nextVal = bounds.integer ? Math.round(raw) : snapToStep(raw, bounds.step);
      const next = { ...state, [key]: nextVal };
      syncDerivedSi(next);
      return next;
    }
    if (TOGGLE_KEYS.has(key)) {
      const next = { ...state, [key]: action.value ? 1 : 0 };
      syncDerivedSi(next);
      return next;
    }
    return { ...state };
  }
  if (action.type === "toggle") {
    const key = action.key;
    if (TOGGLE_KEYS.has(key)) {
      const next = { ...state, [key]: state[key] ? 0 : 1 };
      syncDerivedSi(next);
      return next;
    }
    return { ...state };
  }
  if (action.type === "jockey-adjust") {
    const delta = finiteNumber(Number(action.delta), 0);
    const cur = clampNumber(state.balanceLength, 0, WIRE_CM, 50);
    const nextLength = snapToStep(clampNumber(cur + delta, 0, WIRE_CM, 50), NUMBER_BOUNDS.balanceLength.step);
    const next = { ...state, balanceLength: nextLength };
    syncDerivedSi(next);
    return next;
  }
  return { ...state };
}

function buildFaults({ extremeBalance, endErrorFault, pegged, keyClosed }) {
  const faults = [];
  if (extremeBalance || endErrorFault) {
    faults.push({
      code: "end_error_extreme_balance_point",
      severity: "warning",
      message: endErrorFault
        ? "Extreme end-error condition active — copper-strip resistance biases the balance ratio."
        : "Balance point is outside 15–85 cm — end resistance and reading error dominate near the bridge ends.",
      hint: "Adjust R in the resistance box so the null lies inside 30–70 cm, then repeat with the gaps interchanged to cancel end error."
    });
  }
  if (pegged && keyClosed) {
    faults.push({
      code: "galvanometer_pegged_one_side",
      severity: "warning",
      message: "Galvanometer pegged at ±30 divisions — bridge is far from balance.",
      hint: "Slide the jockey toward the null point until the centre-zero deflection drops to zero."
    });
  }
  return faults;
}

export function evaluate(state, opts = {}) {
  if (!state || typeof state !== "object") state = createInitialState();
  const tSec = opts && Number.isFinite(opts.tSec) ? opts.tSec : finiteNumber(state.tSec, 0);

  const R = clampNumber(state.knownResistance, NUMBER_BOUNDS.knownResistance.min, NUMBER_BOUNDS.knownResistance.max, 25);
  const l = clampNumber(state.balanceLength, NUMBER_BOUNDS.balanceLength.min, NUMBER_BOUNDS.balanceLength.max, 50);
  const r1Ohm = clampNumber(state.r1Ohm, NUMBER_BOUNDS.r1Ohm.min, NUMBER_BOUNDS.r1Ohm.max, 10);
  const r2Ohm = clampNumber(state.r2Ohm, NUMBER_BOUNDS.r2Ohm.min, NUMBER_BOUNDS.r2Ohm.max, 15);
  const modeIndex = Math.round(clampNumber(state.modeIndex, 0, 2, 2));
  const modeMeta = MODE_META[modeIndex];
  const interchanged = Boolean(state.interchangeGaps);
  const keyClosed = state.keyClosed === undefined ? true : Boolean(state.keyClosed);
  const endErrorFault = Boolean(state.endErrorFault);

  const X_theo_ohm = modeIndex === 0 ? r1Ohm : modeIndex === 1 ? r2Ohm : r1Ohm + r2Ohm;
  const R_s_theo_ohm = r1Ohm + r2Ohm;

  // Null point (in cm from the left zero end).
  const nullLengthCm = interchanged
    ? (WIRE_CM * X_theo_ohm) / (R + X_theo_ohm)
    : (WIRE_CM * R) / (R + X_theo_ohm);

  const offsetCm = l - nullLengthCm;
  // When end-error fault toggle is forced on, model a realistic ±0.8 cm drift offset for teaching.
  const effectiveOffsetCm = endErrorFault ? offsetCm + (l < 50 ? 0.8 : -0.8) : offsetCm;
  const rawDeflection = clampNumber(effectiveOffsetCm * GALV_GAIN, -GALV_RANGE, GALV_RANGE, 0);
  const deflectionDiv = keyClosed ? rawDeflection : 0;

  const pegged = Math.abs(deflectionDiv) >= GALV_RANGE - 1e-9;
  const extremeBalance = l < EXTREME_MIN || l > EXTREME_MAX;
  const inRecommendedWindow = l >= REC_MIN && l <= REC_MAX;
  const atBalance = keyClosed && !endErrorFault && Math.abs(offsetCm) <= NULL_TOL_CM;

  const faults = buildFaults({ extremeBalance, endErrorFault, pegged, keyClosed });

  const validLength = l > 0 && l < WIRE_CM;
  const lCompCm = WIRE_CM - l;
  // Ratio aligned with the linear graph specification: l / (100 - l) = R / X (normal).
  const ratio = validLength ? (interchanged ? lCompCm / l : l / lCompCm) : null;
  const X_exp_ohm = validLength ? (interchanged ? (R * l) / lCompCm : (R * lCompCm) / l) : null;
  const percentError = X_exp_ohm !== null && X_theo_ohm > 0
    ? (Math.abs(X_exp_ohm - X_theo_ohm) / X_theo_ohm) * 100
    : null;

  // Bridge loop current (approximate, assuming uniform 5 ohm bridge wire across 2 V supply).
  const R_wire = 5.0;
  const R_upper = R + X_theo_ohm;
  const R_eq_loop = keyClosed ? (R_wire * R_upper) / (R_wire + R_upper) : Infinity;
  const I_source_A = keyClosed && Number.isFinite(R_eq_loop) && R_eq_loop > 0
    ? CONSTANTS.SUPPLY_VOLTAGE_V.value / R_eq_loop
    : 0;

  const advisories = [];
  if (!keyClosed) {
    advisories.push("Plug key is open — zero galvanometer deflection is a false balance. Insert the plug key first.");
  } else if (atBalance && !inRecommendedWindow && !extremeBalance) {
    advisories.push("Balance point lies outside the ideal 30–70 cm middle region; tune R closer to X for lower end error.");
  }
  if (interchanged) {
    advisories.push("Gaps interchanged (X on left, R on right): using X = R · l / (100 − l).");
  }

  let logBlockReason = "";
  if (!keyClosed) {
    logBlockReason = "Insert the plug in the key to energise the bridge before logging.";
  } else if (endErrorFault) {
    logBlockReason = "Clear the extreme end-error fault and re-balance in the 30–70 cm region before logging.";
  } else if (extremeBalance) {
    logBlockReason = "Adjust R so the balancing length lies between 15 cm and 85 cm before logging.";
  } else if (!atBalance) {
    logBlockReason = "Move the jockey until the galvanometer reads zero at the null point.";
  }

  const canLog = keyClosed && !endErrorFault && !extremeBalance && atBalance;

  return {
    readings: {
      R_ohm: R,
      l_cm: l,
      l_comp_cm: roundTo(lCompCm, 1),
      r1Ohm,
      r2Ohm,
      modeIndex,
      mode_label: modeMeta.label,
      interchangeGaps: interchanged ? 1 : 0,
      keyClosed: keyClosed ? 1 : 0,
      endErrorFault: endErrorFault ? 1 : 0,
      nullLengthCm,
      offsetCm,
      deflectionDiv
    },
    derived: {
      ratio,
      X_exp_ohm,
      X_theo_ohm,
      R_s_theo_ohm,
      percent_error: percentError,
      I_source_A
    },
    nullLengthCm,
    offsetCm,
    deflectionDiv,
    pegged,
    extremeBalance,
    inRecommendedWindow,
    atBalance,
    I_source_A,
    X_exp_ohm,
    X_theo_ohm,
    R_s_theo_ohm,
    faults,
    advisories,
    canLog,
    logBlockReason,
    tSec
  };
}

export function evaluateFaults(state) {
  return evaluate(state).faults;
}

export function computeObservationRow(state) {
  const result = evaluate(state);
  if (!result.canLog) return null;
  const { readings, derived } = result;
  return {
    mode_index: readings.modeIndex,
    mode_label: readings.mode_label,
    R_ohm: roundTo(readings.R_ohm, 1),
    l_cm: roundTo(readings.l_cm, 1),
    l_comp_cm: roundTo(readings.l_comp_cm, 1),
    ratio: derived.ratio === null ? null : roundTo(derived.ratio, 3),
    X_exp_ohm: derived.X_exp_ohm === null ? null : roundTo(derived.X_exp_ohm, 2),
    X_theo_ohm: roundTo(derived.X_theo_ohm, 2),
    percent_error: derived.percent_error === null ? null : roundTo(derived.percent_error, 2),
    interchanged: readings.interchangeGaps
  };
}

export function captureReading(state) {
  return computeObservationRow(state);
}

function linearFit(points) {
  if (!Array.isArray(points) || points.length < 2) {
    return { slope: null, intercept: null, r2: null };
  }
  const n = points.length;
  const meanX = points.reduce((s, p) => s + p.x, 0) / n;
  const meanY = points.reduce((s, p) => s + p.y, 0) / n;
  const denom = points.reduce((s, p) => s + (p.x - meanX) ** 2, 0);
  if (denom === 0) return { slope: null, intercept: meanY, r2: null };
  const slope = points.reduce((s, p) => s + (p.x - meanX) * (p.y - meanY), 0) / denom;
  const intercept = meanY - slope * meanX;
  const total = points.reduce((s, p) => s + (p.y - meanY) ** 2, 0);
  const residual = points.reduce((s, p) => s + (p.y - (slope * p.x + intercept)) ** 2, 0);
  return { slope, intercept, r2: total === 0 ? 1 : Math.max(0, 1 - residual / total) };
}

export function summarize(trials = []) {
  const list = Array.isArray(trials) ? trials : (trials && typeof trials === "object" ? [trials] : []);
  const rows = list
    .map((trial) => (trial && trial.values && typeof trial.values === "object" ? trial.values : trial))
    .filter((row) => row && typeof row === "object");

  const valid = rows.filter((row) =>
    row.X_exp_ohm !== null && row.X_exp_ohm !== undefined && Number.isFinite(Number(row.X_exp_ohm))
  );

  if (!valid.length) {
    return { items: [], values: {}, fit: { slope: null, intercept: null, r2: null } };
  }

  const mean = (arr) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : null);

  const seriesRows = valid.filter((r) => r.mode_index === 2 || String(r.mode_label || "").includes("Series") || r.mode_index === undefined);
  const r1Rows = valid.filter((r) => r.mode_index === 0 || r.mode_label === "R₁ only");
  const r2Rows = valid.filter((r) => r.mode_index === 1 || r.mode_label === "R₂ only");

  const xMeanAll = mean(valid.map((r) => Number(r.X_exp_ohm)));
  const r1Mean = mean(r1Rows.map((r) => Number(r.X_exp_ohm)));
  const r2Mean = mean(r2Rows.map((r) => Number(r.X_exp_ohm)));
  const rsExpMean = mean(seriesRows.map((r) => Number(r.X_exp_ohm)));

  const theoCandidates = seriesRows
    .map((r) => Number(r.X_theo_ohm))
    .filter((v) => Number.isFinite(v) && v > 0);
  const rsTheoMean = theoCandidates.length
    ? mean(theoCandidates)
    : (r1Mean !== null && r2Mean !== null ? r1Mean + r2Mean : null);

  const percentError = rsExpMean !== null && rsTheoMean !== null && rsTheoMean > 0
    ? (Math.abs(rsExpMean - rsTheoMean) / rsTheoMean) * 100
    : null;

  const fitSource = seriesRows.length ? seriesRows : valid;
  const points = fitSource
    .filter((r) => Number(r.R_ohm) > 0 && Number(r.ratio) > 0)
    .map((r) => ({ x: Number(r.R_ohm), y: Number(r.ratio) }));
  const fit = linearFit(points);
  const xFit = fit.slope !== null && fit.slope > 0 ? 1 / fit.slope : null;

  const last = valid[valid.length - 1];
  const items = [
    {
      label: "Experimental series resistance R_s(exp)",
      value: rsExpMean === null ? "—" : `${rsExpMean.toFixed(2)} Ω`,
      detail: seriesRows.length
        ? `Mean of ${seriesRows.length} series trial${seriesRows.length === 1 ? "" : "s"}`
        : "Log a Series (R₁ + R₂) trial to verify the series law."
    },
    {
      label: "Theoretical sum R₁ + R₂",
      value: rsTheoMean === null ? "—" : `${rsTheoMean.toFixed(2)} Ω`,
      detail: percentError === null
        ? "Compare against individual R₁ and R₂ trials."
        : `${percentError.toFixed(2)}% deviation from R_s(theo)`
    },
    {
      label: "Graph slope check (l/(100 − l) vs R)",
      value: xFit === null ? "—" : `${xFit.toFixed(2)} Ω`,
      detail: xFit === null
        ? "Log at least 2 trials with distinct R values to fit the line."
        : `R_s = 1 / slope · R² = ${fit.r2 === null ? "—" : fit.r2.toFixed(4)}`
    }
  ];

  return {
    items,
    values: {
      R_s_exp_ohm: rsExpMean === null ? null : roundTo(rsExpMean, 4),
      R_s_theo_ohm: rsTheoMean === null ? null : roundTo(rsTheoMean, 4),
      R1_mean_ohm: r1Mean === null ? null : roundTo(r1Mean, 4),
      R2_mean_ohm: r2Mean === null ? null : roundTo(r2Mean, 4),
      X_mean_ohm: xMeanAll === null ? null : roundTo(xMeanAll, 4),
      X_fit_ohm: xFit === null ? null : roundTo(xFit, 4),
      percent_error: percentError === null ? null : roundTo(percentError, 2),
      R_ohm: Number.isFinite(Number(last.R_ohm)) ? Number(last.R_ohm) : null,
      l_cm: Number.isFinite(Number(last.l_cm)) ? Number(last.l_cm) : null,
      trials: valid.length
    },
    fit
  };
}

export const simulationMeta = Object.freeze({
  id: "phy-12-meter-bridge-series",
  units: Object.freeze({ R: "ohm", l: "cm", L: "m", V: "V", I: "A" }),
  constants: CONSTANTS
});
