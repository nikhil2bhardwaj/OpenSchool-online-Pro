// Pure deterministic simulation for the Class 10 Ohm's Law lab.
// NCERT Class 10 (Electricity): V = I * R, series/parallel equivalent resistance.
// Runs natively in Node.js with zero browser globals or DOM access.

export const CONSTANTS = Object.freeze({
  AMMETER_RANGE_A: Object.freeze({
    value: 2,
    unit: "A",
    symbol: "I_max",
    description: "Full-scale deflection of the moving-coil DC ammeter used on the bench (0–2 A)."
  }),
  VOLTMETER_RANGE_V: Object.freeze({
    value: 10,
    unit: "V",
    symbol: "V_max",
    description: "Full-scale deflection of the moving-coil DC voltmeter used on the bench (0–10 V)."
  }),
  RHEOSTAT_MAX_OHM: Object.freeze({
    value: 50,
    unit: "ohm",
    symbol: "R_rheo_max",
    description: "Maximum resistance of the sliding rheostat wound on the porcelain tube."
  }),
  R_SOURCE_INTERNAL_OHM: Object.freeze({
    value: 0.5,
    unit: "ohm",
    symbol: "r_source",
    description: "Small internal resistance of the battery eliminator, included only for the short-circuit surge estimate."
  }),
  R_AMMETER_INTERNAL_OHM: Object.freeze({
    value: 0.05,
    unit: "ohm",
    symbol: "r_A",
    description: "Very low internal resistance of the ammeter; wiring it in parallel shorts the source."
  }),
  R_VOLTMETER_INTERNAL_OHM: Object.freeze({
    value: 10000,
    unit: "ohm",
    symbol: "r_V",
    description: "High internal resistance of the voltmeter (≈10 kΩ); wiring it in series chokes the current to ≈0."
  }),
  RESISTOR_TEMP_COEFF_PER_C: Object.freeze({
    value: 0.004,
    unit: "per °C",
    symbol: "α",
    description: "Effective temperature coefficient of resistance of the wire-wound resistor elements (empirical)."
  }),
  THETA_HEAT_C_PER_W: Object.freeze({
    value: 45,
    unit: "°C/W",
    symbol: "θ",
    description: "Steady-state temperature rise per watt dissipated in the load, used for the Joule-heating drift model."
  }),
  AUTO_HEAT_ADVISORY_POWER_W: Object.freeze({
    value: 5,
    unit: "W",
    symbol: "P_hot",
    description: "Load power above which a heating advisory is shown (readings drift); does not by itself block logging."
  })
});

const MODES = Object.freeze(["single", "series", "parallel"]);
const MODE_LABELS = Object.freeze(["Single", "Series", "Parallel"]);
const MODE_FORMULAS = Object.freeze(["Single: R_eq = R₁", "Series: R_eq = R₁ + R₂", "Parallel: R_eq = R₁R₂ / (R₁ + R₂)"]);

const NUMBER_BOUNDS = Object.freeze({
  supplyVoltageV: Object.freeze({ min: 0.5, max: 12, step: 0.5 }),
  rheostatOhm: Object.freeze({ min: 0, max: 50, step: 0.5 }),
  resistor1Ohm: Object.freeze({ min: 2, max: 30, step: 0.5 }),
  resistor2Ohm: Object.freeze({ min: 2, max: 30, step: 0.5 }),
  circuitModeIndex: Object.freeze({ min: 0, max: 2, step: 1, integer: true }),
  keyClosed: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  ammeterInParallel: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  voltmeterInSeries: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  reversedPolarity: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  jouleHeating: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  tSec: Object.freeze({ min: 0, max: 1e9, step: 0.01 })
});

const TOGGLE_KEYS = new Set([
  "keyClosed",
  "ammeterInParallel",
  "voltmeterInSeries",
  "reversedPolarity",
  "jouleHeating"
]);

function finiteNumber(value, fallback) {
  return Number.isFinite(value) ? value : fallback;
}

function clampNumber(value, min, max, fallback) {
  const v = finiteNumber(Number(value), fallback);
  return Math.min(max, Math.max(min, v));
}

// Symmetric half-away-from-zero snap: no +1e-9 bias, so negative half-steps
// snap exactly the way positive ones do.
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

function modeFromIndex(index) {
  const i = Math.round(clampNumber(index, 0, 2, 0));
  return { index: i, mode: MODES[i], label: MODE_LABELS[i], formula: MODE_FORMULAS[i] };
}

export function createInitialState(config = {}) {
  const base = {
    supplyVoltageV: 6.0,
    rheostatOhm: 10.0,
    resistor1Ohm: 10.0,
    resistor2Ohm: 15.0,
    circuitModeIndex: 0,
    keyClosed: 1,
    ammeterInParallel: 0,
    voltmeterInSeries: 0,
    reversedPolarity: 0,
    jouleHeating: 0,
    tSec: 0
  };
  const merged = { ...base, ...(config && typeof config === "object" ? config : {}) };
  // Snap & clamp every numeric field so a config with stray precision never
  // leaks an off-grid value into the simulation.
  for (const [key, bounds] of Object.entries(NUMBER_BOUNDS)) {
    merged[key] = snapToStep(
      clampNumber(merged[key], bounds.min, bounds.max, base[key]),
      bounds.step
    );
  }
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
    // Clear every fault toggle without touching student settings
    // (resistors, mode, supply, rheostat position stay exactly as-is).
    return { ...state, keyClosed: 1, ammeterInParallel: 0, voltmeterInSeries: 0, reversedPolarity: 0, jouleHeating: 0 };
  }
  if (action.type === "set") {
    const key = action.key;
    const bounds = NUMBER_BOUNDS[key];
    if (bounds) {
      let nextValue = clampNumber(action.value, bounds.min, bounds.max, state[key] ?? bounds.min);
      nextValue = snapToStep(nextValue, bounds.step);
      return { ...state, [key]: nextValue };
    }
    if (TOGGLE_KEYS.has(key)) {
      const nextValue = action.value ? 1 : 0;
      return { ...state, [key]: nextValue };
    }
    return { ...state };
  }
  if (action.type === "toggle") {
    const key = action.key;
    if (TOGGLE_KEYS.has(key)) {
      return { ...state, [key]: state[key] ? 0 : 1 };
    }
    return { ...state };
  }
  return { ...state };
}

function linearFit(points) {
  if (!Array.isArray(points) || points.length < 2) {
    return { slope: null, intercept: null, r2: null };
  }
  const n = points.length;
  const meanX = points.reduce((sum, p) => sum + p.x, 0) / n;
  const meanY = points.reduce((sum, p) => sum + p.y, 0) / n;
  const denominator = points.reduce((sum, p) => sum + (p.x - meanX) ** 2, 0);
  if (denominator === 0) return { slope: null, intercept: meanY, r2: null };
  const slope = points.reduce((sum, p) => sum + (p.x - meanX) * (p.y - meanY), 0) / denominator;
  const intercept = meanY - slope * meanX;
  const total = points.reduce((sum, p) => sum + (p.y - meanY) ** 2, 0);
  const residual = points.reduce((sum, p) => sum + (p.y - (slope * p.x + intercept)) ** 2, 0);
  return { slope, intercept, r2: total === 0 ? 1 : Math.max(0, 1 - residual / total) };
}

export function equivalentResistanceOhm(mode, r1, r2) {
  const R1 = Math.max(0, finiteNumber(r1, 10));
  const R2 = Math.max(0, finiteNumber(r2, 15));
  switch (mode) {
    case "series":
      return R1 + R2;
    case "parallel":
      return R1 + R2 > 0 ? (R1 * R2) / (R1 + R2) : 0;
    case "single":
    default:
      return R1;
  }
}

export function evaluate(state, opts = {}) {
  if (!state || typeof state !== "object") state = createInitialState();
  const tSec = (opts && Number.isFinite(opts.tSec)) ? opts.tSec : finiteNumber(state.tSec, 0);

  const supplyVoltageV = clampNumber(state.supplyVoltageV, NUMBER_BOUNDS.supplyVoltageV.min, NUMBER_BOUNDS.supplyVoltageV.max, 6);
  const rheostatOhm = clampNumber(state.rheostatOhm, NUMBER_BOUNDS.rheostatOhm.min, NUMBER_BOUNDS.rheostatOhm.max, 10);
  const resistor1Ohm = clampNumber(state.resistor1Ohm, NUMBER_BOUNDS.resistor1Ohm.min, NUMBER_BOUNDS.resistor1Ohm.max, 10);
  const resistor2Ohm = clampNumber(state.resistor2Ohm, NUMBER_BOUNDS.resistor2Ohm.min, NUMBER_BOUNDS.resistor2Ohm.max, 15);
  const { index: circuitModeIndex, mode, label: modeLabel, formula: modeFormula } = modeFromIndex(state.circuitModeIndex);
  const keyClosed = state.keyClosed === undefined ? 1 : (state.keyClosed ? 1 : 0);
  const ammeterInParallel = state.ammeterInParallel ? 1 : 0;
  const voltmeterInSeries = state.voltmeterInSeries ? 1 : 0;
  const reversedPolarity = state.reversedPolarity ? 1 : 0;
  const jouleHeating = state.jouleHeating ? 1 : 0;

  const R_eq_base_ohm = equivalentResistanceOhm(mode, resistor1Ohm, resistor2Ohm);

  // Pre-solve without Joule drift to estimate the dissipated power in the load.
  const R_total_pre = R_eq_base_ohm + rheostatOhm + (voltmeterInSeries ? CONSTANTS.R_VOLTMETER_INTERNAL_OHM.value : 0);
  const I_pre = (!keyClosed || ammeterInParallel) ? 0 : (R_total_pre > 0 ? supplyVoltageV / R_total_pre : 0);
  const powerPreW = I_pre * I_pre * R_eq_base_ohm;

  const heatActive = jouleHeating === 1 || powerPreW > CONSTANTS.AUTO_HEAT_ADVISORY_POWER_W.value;
  const deltaT_C = heatActive ? powerPreW * CONSTANTS.THETA_HEAT_C_PER_W.value : 0;
  const R_eq_ohm = R_eq_base_ohm * (1 + CONSTANTS.RESISTOR_TEMP_COEFF_PER_C.value * deltaT_C);

  let I_A = 0;
  let V_load_V = 0;
  if (ammeterInParallel) {
    // The ammeter branch (r ≈ 0.05 Ω) shorts the source terminals: the
    // surge current pegs the 2 A meter and the load is bypassed (V_load ≈ 0).
    I_A = supplyVoltageV / (CONSTANTS.R_SOURCE_INTERNAL_OHM.value + CONSTANTS.R_AMMETER_INTERNAL_OHM.value);
    V_load_V = 0;
  } else if (!keyClosed) {
    I_A = 0;
    V_load_V = 0;
  } else {
    const R_total = R_eq_ohm + rheostatOhm + (voltmeterInSeries ? CONSTANTS.R_VOLTMETER_INTERNAL_OHM.value : 0);
    I_A = R_total > 0 ? supplyVoltageV / R_total : 0;
    V_load_V = I_A * R_eq_ohm;
  }

  const powerLoadW = V_load_V * I_A;
  // Voltmeter display: across the load in normal wiring; it drops (almost)
  // the full supply when wired in series, since ≈10 kΩ chokes the current.
  let voltmeterReadingV = voltmeterInSeries ? I_A * CONSTANTS.R_VOLTMETER_INTERNAL_OHM.value : V_load_V;
  let displayCurrentA = I_A;
  if (reversedPolarity) {
    voltmeterReadingV = -voltmeterReadingV;
    displayCurrentA = -I_A;
  }

  const overloadI = Math.abs(displayCurrentA) > CONSTANTS.AMMETER_RANGE_A.value + 1e-9;
  const overloadV = Math.abs(voltmeterReadingV) > CONSTANTS.VOLTMETER_RANGE_V.value + 1e-9;

  const faults = [];
  if (ammeterInParallel) {
    faults.push({
      code: "ammeter_in_parallel_short_circuit",
      severity: "critical",
      message: "Ammeter connected in parallel — it shorts the source and pegs far beyond 2 A.",
      hint: "Always wire the ammeter in series with the load. A parallel ammeter offers near-zero resistance and the surge current can burn out the movement."
    });
  }
  if (voltmeterInSeries) {
    faults.push({
      code: "voltmeter_in_series_zero_current",
      severity: "critical",
      message: "Voltmeter connected in series — its ≈10 kΩ internal resistance chokes the current to ≈0.",
      hint: "The voltmeter must be wired in parallel across the load. In series, almost no voltmeter reading can be trusted and the ammeter reads zero."
    });
  }
  if (reversedPolarity) {
    faults.push({
      code: "reversed_meter_polarity",
      severity: "critical",
      message: "Meter leads reversed — both needles peg backwards past the zero stop.",
      hint: "Swap the red (+) and black (−) leads so conventional current enters the positive terminal of each meter."
    });
  }
  if (jouleHeating) {
    faults.push({
      code: "joule_heating_drift",
      severity: "critical",
      message: "Resistor element overheating — resistance rises with temperature and V / I drifts upward.",
      hint: "Lower the load power (raise the rheostat resistance, lower the supply voltage) and let the element cool before logging."
    });
  }

  const advisories = [];
  if (powerPreW > CONSTANTS.AUTO_HEAT_ADVISORY_POWER_W.value && !jouleHeating) {
    advisories.push("Load power is above 5 W — the resistor element is running hot and readings will drift. Raise the rheostat resistance.");
  }
  if (voltmeterInSeries) {
    advisories.push("A series voltmeter drops nearly the entire supply across itself; the load gets almost nothing.");
  }
  if (!keyClosed) {
    advisories.push("The plug key is open — close it to energise the circuit before logging.");
  }

  const criticalFault = faults.some((fault) => fault.severity === "critical");

  let logBlockReason = "";
  if (ammeterInParallel) logBlockReason = "Rewire the ammeter in series — its parallel short circuit pegs the meter.";
  else if (voltmeterInSeries) logBlockReason = "Move the voltmeter to parallel across the load — in series it chokes the current.";
  else if (reversedPolarity) logBlockReason = "Swap the meter leads back to normal polarity.";
  else if (jouleHeating) logBlockReason = "Let the resistor cool / lower the load power before logging readings.";
  else if (!keyClosed) logBlockReason = "Insert the plug in the key to complete the circuit.";

  const R_measured_ohm = (I_A !== 0 && Number.isFinite(I_A)) ? V_load_V / I_A : null;

  return {
    readings: {
      supplyVoltageV,
      rheostatOhm,
      resistor1Ohm,
      resistor2Ohm,
      circuitModeIndex,
      keyClosed,
      R_eq_base_ohm: roundTo(R_eq_base_ohm, 4),
      R_eq_ohm: roundTo(R_eq_ohm, 4),
      deltaT_C: roundTo(deltaT_C, 2),
      I_A: roundTo(I_A, 6),
      V_load_V: roundTo(V_load_V, 6),
      voltmeterReadingV: roundTo(voltmeterReadingV, 6),
      displayCurrentA: roundTo(displayCurrentA, 6),
      powerLoadW: roundTo(powerLoadW, 4)
    },
    derived: {
      circuitMode: mode,
      mode_label: modeLabel,
      mode_formula: modeFormula,
      R_measured_ohm: R_measured_ohm === null ? null : roundTo(R_measured_ohm, 4),
      R_eq_base_ohm: roundTo(R_eq_base_ohm, 4),
      R_eq_ohm: roundTo(R_eq_ohm, 4),
      deltaT_C: roundTo(deltaT_C, 2)
    },
    circuitMode: mode,
    mode_label: modeLabel,
    R_eq_base_ohm,
    R_eq_ohm,
    deltaT_C,
    I_A,
    V_load_V,
    voltmeterReadingV,
    displayCurrentA,
    powerLoadW,
    powerPreW,
    overloadI,
    overloadV,
    deflectionI: clampNumber(displayCurrentA / CONSTANTS.AMMETER_RANGE_A.value, -1.15, 1.15, 0),
    deflectionV: clampNumber(voltmeterReadingV / CONSTANTS.VOLTMETER_RANGE_V.value, -1.15, 1.15, 0),
    faults,
    advisories,
    canLog: !criticalFault && keyClosed === 1,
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
    V_load_V: roundTo(readings.voltmeterReadingV, 2),
    I_A: roundTo(readings.I_A, 3),
    R_ratio_ohm: derived.R_measured_ohm === null ? null : roundTo(derived.R_measured_ohm, 2),
    rheostat_ohm: roundTo(readings.rheostatOhm, 1),
    mode_label: derived.mode_label,
    R_theo_ohm: roundTo(derived.R_eq_base_ohm, 2)
  };
}

export function captureReading(state) {
  return computeObservationRow(state);
}

export function summarize(trials = []) {
  const list = Array.isArray(trials) ? trials : (trials && typeof trials === "object" ? [trials] : []);
  const rows = list
    .map((trial) => (trial && trial.values && typeof trial.values === "object" ? trial.values : trial))
    .filter((row) => row && typeof row === "object");

  const valid = rows.filter((row) =>
    Number.isFinite(Number(row.I_A)) &&
    Number.isFinite(Number(row.V_load_V))
  );

  if (!valid.length) {
    return { items: [], values: {}, fit: { slope: null, intercept: null, r2: null } };
  }

  const n = valid.length;
  const ratios = valid
    .map((row) => Number(row.R_ratio_ohm))
    .filter((value) => Number.isFinite(value));
  const meanRatio = ratios.length ? ratios.reduce((sum, value) => sum + value, 0) / ratios.length : null;

  const meanI = valid.reduce((sum, row) => sum + Number(row.I_A), 0) / n;
  const meanV = valid.reduce((sum, row) => sum + Number(row.V_load_V), 0) / n;

  const theoValues = valid
    .map((row) => Number(row.R_theo_ohm))
    .filter((value) => Number.isFinite(value));
  const meanTheo = theoValues.length ? theoValues.reduce((sum, value) => sum + value, 0) / theoValues.length : null;

  const points = valid
    .map((row) => ({ x: Number(row.I_A), y: Number(row.V_load_V) }))
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  const fit = linearFit(points);
  const rFit = fit.slope !== null && Number.isFinite(fit.slope) ? fit.slope : null;

  const last = valid[n - 1];
  const lastTheo = Number.isFinite(Number(last.R_theo_ohm)) ? Number(last.R_theo_ohm) : null;
  const lastMode = typeof last.mode_label === "string" ? last.mode_label : "—";
  const theoDetail = lastMode === "Series"
    ? "Series combination · R_eq = R₁ + R₂"
    : lastMode === "Parallel"
      ? "Parallel combination · R_eq = R₁R₂ / (R₁ + R₂)"
      : "Single resistor · R_eq = R₁";

  const meanAgreement = meanRatio !== null && meanTheo !== null && meanTheo !== 0
    ? Math.abs(meanRatio - meanTheo) / Math.abs(meanTheo) * 100
    : null;

  const items = [
    {
      label: "Mean measured resistance R = V / I",
      value: meanRatio === null ? "—" : `${meanRatio.toFixed(2)} Ω`,
      detail: meanAgreement === null
        ? `Mean of ${n} trial${n === 1 ? "" : "s"}`
        : `Mean of ${n} trial${n === 1 ? "" : "s"} · ${meanAgreement.toFixed(2)}% from the theoretical equivalent resistance`
    },
    {
      label: "Fit slope R = V / I (V vs I)",
      value: rFit === null ? "—" : `${rFit.toFixed(2)} Ω`,
      detail: rFit === null
        ? "Log at least 2 trials with distinct currents to fit the V–I line."
        : `V = I · R least-squares fit · R² = ${fit.r2 === null ? "—" : fit.r2.toFixed(4)}`
    },
    {
      label: "Theoretical equivalent resistance R_eq",
      value: meanTheo === null ? "—" : `${meanTheo.toFixed(2)} Ω`,
      detail: theoDetail
    }
  ];

  return {
    items,
    values: {
      R_mean_ohm: meanRatio === null ? null : roundTo(meanRatio, 4),
      R_fit_ohm: rFit === null ? null : roundTo(rFit, 4),
      R_theo_ohm: meanTheo === null ? null : roundTo(meanTheo, 4),
      R_eq_ohm: lastTheo === null ? (meanTheo === null ? null : roundTo(meanTheo, 4)) : roundTo(lastTheo, 4),
      I_A: roundTo(meanI, 6),
      V_load_V: roundTo(meanV, 6),
      trials: n
    },
    fit
  };
}

export const simulationMeta = Object.freeze({
  id: "phy-10-ohms-law",
  units: Object.freeze({ V: "V", I: "A", R: "ohm" }),
  constants: CONSTANTS
});
