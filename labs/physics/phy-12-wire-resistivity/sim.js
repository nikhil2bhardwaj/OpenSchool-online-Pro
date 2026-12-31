// Pure deterministic simulation for the Class 12 wire-resistivity lab.
// NCERT Class 12 (Current Electricity): R = slope(V vs I); rho = R * A / L.
// Strict SI units internally: m, V, A, ohm, ohm*m. Presentation converts.
// Runs natively in Node.js with zero browser globals or DOM access.

export const CONSTANTS = Object.freeze({
  MATERIALS: Object.freeze([
    Object.freeze({
      label: "Nichrome",
      rho0OhmM: 1.10e-6,
      alphaPerC: 1.7e-4,
      description: "Nickel–chromium alloy; standard resistance-wire specimen (high rho, low temperature coefficient)."
    }),
    Object.freeze({
      label: "Constantan",
      rho0OhmM: 4.90e-7,
      alphaPerC: 2.0e-5,
      description: "Copper–nickel alloy (constantan); nearly zero temperature coefficient down to cryogenic ranges."
    }),
    Object.freeze({
      label: "Manganin",
      rho0OhmM: 4.40e-7,
      alphaPerC: 1.0e-5,
      description: "Copper–manganese–nickel alloy (manganin); metrology-grade, extremely stable rho with temperature."
    })
  ]),
  SCREW_GAUGE_PITCH_MM: Object.freeze({
    value: 0.5,
    unit: "mm",
    symbol: "p",
    description: "Screw-gauge pitch: distance moved by the spindle per full rotation of the thimble."
  }),
  SCREW_GAUGE_DIVISIONS: Object.freeze({
    value: 50,
    unit: "1",
    symbol: "N",
    description: "Circular-scale divisions per full thimble rotation."
  }),
  SCREW_GAUGE_LC_MM: Object.freeze({
    value: 0.01,
    unit: "mm",
    symbol: "LC",
    description: "Screw-gauge least count = pitch / circular divisions = 0.5 / 50 = 0.01 mm."
  }),
  AMMETER_RANGE_A: Object.freeze([
    Object.freeze({ value: 0.5, unit: "A", label: "0 – 0.5 A" }),
    Object.freeze({ value: 2.0, unit: "A", label: "0 – 2 A" })
  ]),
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
  THETA_HEAT_C_PER_W: Object.freeze({
    value: 120,
    unit: "°C/W",
    symbol: "θ",
    description: "Steady-state temperature rise per watt dissipated in the specimen wire, used for the Joule-heating drift model."
  }),
  AUTO_HEAT_POWER_W: Object.freeze({
    value: 4,
    unit: "W",
    symbol: "P_hot",
    description: "Load power dissipated in the specimen wire above which it runs hot and readings drift."
  }),
  EXCESS_HEAT_FLOOR_POWER_W: Object.freeze({
    value: 2,
    unit: "W",
    symbol: "P_floor",
    description: "Minimum effective dissipation assumed when the excessive-heating fault toggle is forced on."
  }),
  HEAT_DRIFT_CLAMP_C: Object.freeze({
    value: 800,
    unit: "°C",
    symbol: "ΔT_max",
    description: "Upper clamp on the modelled wire temperature rise."
  })
});

const NUMBER_BOUNDS = Object.freeze({
  supplyVoltageV: Object.freeze({ min: 0.5, max: 12, step: 0.5 }),
  rheostatOhm: Object.freeze({ min: 0, max: 50, step: 0.5 }),
  wireLengthM: Object.freeze({ min: 0.20, max: 1.50, step: 0.05 }),
  pitchReading: Object.freeze({ min: 0, max: 20, step: 1, integer: true }),
  circularDivision: Object.freeze({ min: 0, max: 49, step: 1, integer: true }),
  zeroErrorMm: Object.freeze({ min: -0.03, max: 0.03, step: 0.01 }),
  materialIndex: Object.freeze({ min: 0, max: 2, step: 1, integer: true }),
  ammeterRangeIndex: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  keyClosed: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  excessiveHeating: Object.freeze({ min: 0, max: 1, step: 1, integer: true }),
  tSec: Object.freeze({ min: 0, max: 1e9, step: 0.01 })
});

const TOGGLE_KEYS = new Set([
  "keyClosed",
  "excessiveHeating",
  "ammeterRangeIndex"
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

function materialFromIndex(index) {
  const i = Math.round(clampNumber(index, 0, 2, 0));
  return { index: i, ...CONSTANTS.MATERIALS[i] };
}

// Corrected screw-gauge diameter in mm: main scale (0.5 mm pitch divisions)
// plus circular scale (0.01 mm LC), minus the signed zero error.
export function correctedDiameterMm(pitchReading, circularDivision, zeroErrorMm) {
  const pitch = clampNumber(pitchReading, NUMBER_BOUNDS.pitchReading.min, NUMBER_BOUNDS.pitchReading.max, 1);
  const circular = clampNumber(circularDivision, NUMBER_BOUNDS.circularDivision.min, NUMBER_BOUNDS.circularDivision.max, 0);
  const ze = snapToStep(clampNumber(zeroErrorMm, NUMBER_BOUNDS.zeroErrorMm.min, NUMBER_BOUNDS.zeroErrorMm.max, 0), NUMBER_BOUNDS.zeroErrorMm.step);
  const d = pitch * CONSTANTS.SCREW_GAUGE_PITCH_MM.value + circular * CONSTANTS.SCREW_GAUGE_LC_MM.value - ze;
  return Math.max(d, 1e-4); // diameter can never be <= 0 physically
}

// Cross-sectional area in m^2 from a diameter in mm.
export function crossSectionAreaM2(diameterMm) {
  const dM = Math.max(finiteNumber(diameterMm, 0.5), 1e-6) * 1e-3;
  return Math.PI * (dM / 2) ** 2;
}

export function createInitialState(config = {}) {
  const base = {
    supplyVoltageV: 6.0,
    rheostatOhm: 10.0,
    wireLengthM: 1.00,
    pitchReading: 1,
    circularDivision: 0,
    zeroErrorMm: 0,
    materialIndex: 0,
    ammeterRangeIndex: 1,
    keyClosed: 1,
    excessiveHeating: 0,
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
    // Clear every fault toggle without touching student settings (wire length,
    // material, screw-gauge readings and rheostat position stay exactly as-is).
    // If the selected ammeter range would peg on the fault-free circuit,
    // restore the safe 2 A range.
    const cleared = { ...state, excessiveHeating: 0 };
    const derived = evaluate(cleared);
    if (derived.I_A > CONSTANTS.AMMETER_RANGE_A[cleared.ammeterRangeIndex].value + 1e-9) {
      cleared.ammeterRangeIndex = 1;
    }
    return cleared;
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

export function evaluate(state, opts = {}) {
  if (!state || typeof state !== "object") state = createInitialState();
  const tSec = (opts && Number.isFinite(opts.tSec)) ? opts.tSec : finiteNumber(state.tSec, 0);

  const supplyVoltageV = clampNumber(state.supplyVoltageV, NUMBER_BOUNDS.supplyVoltageV.min, NUMBER_BOUNDS.supplyVoltageV.max, 6);
  const rheostatOhm = clampNumber(state.rheostatOhm, NUMBER_BOUNDS.rheostatOhm.min, NUMBER_BOUNDS.rheostatOhm.max, 10);
  const wireLengthM = clampNumber(state.wireLengthM, NUMBER_BOUNDS.wireLengthM.min, NUMBER_BOUNDS.wireLengthM.max, 1);
  const pitchReading = clampNumber(state.pitchReading, NUMBER_BOUNDS.pitchReading.min, NUMBER_BOUNDS.pitchReading.max, 1);
  const circularDivision = clampNumber(state.circularDivision, NUMBER_BOUNDS.circularDivision.min, NUMBER_BOUNDS.circularDivision.max, 0);
  const zeroErrorMm = snapToStep(clampNumber(state.zeroErrorMm, NUMBER_BOUNDS.zeroErrorMm.min, NUMBER_BOUNDS.zeroErrorMm.max, 0), NUMBER_BOUNDS.zeroErrorMm.step);
  const { index: materialIndex, label: materialLabel, rho0OhmM, alphaPerC } = materialFromIndex(state.materialIndex);
  const ammeterRangeIndex = Math.round(clampNumber(state.ammeterRangeIndex, NUMBER_BOUNDS.ammeterRangeIndex.min, NUMBER_BOUNDS.ammeterRangeIndex.max, 1));
  const activeRangeA = CONSTANTS.AMMETER_RANGE_A[ammeterRangeIndex].value;
  const keyClosed = state.keyClosed === undefined ? 1 : (state.keyClosed ? 1 : 0);
  const excessiveHeating = state.excessiveHeating ? 1 : 0;

  const diameterMm = correctedDiameterMm(pitchReading, circularDivision, zeroErrorMm);
  const areaM2 = crossSectionAreaM2(diameterMm);

  // Cold resistance of the specimen wire.
  const R0_ohm = rho0OhmM * wireLengthM / areaM2;

  // Pre-solve without Joule drift to estimate the dissipated power in the wire.
  const R_total_pre = R0_ohm + rheostatOhm;
  const I_pre = (!keyClosed || R_total_pre <= 0) ? 0 : supplyVoltageV / R_total_pre;
  const powerPreW = I_pre * I_pre * R0_ohm;

  const autoHot = powerPreW > CONSTANTS.AUTO_HEAT_POWER_W.value;
  const heatActive = excessiveHeating === 1 || autoHot;
  const effectivePowerW = heatActive
    ? Math.max(powerPreW, excessiveHeating === 1 ? CONSTANTS.EXCESS_HEAT_FLOOR_POWER_W.value : 0)
    : 0;
  const deltaT_C = heatActive
    ? Math.min(CONSTANTS.HEAT_DRIFT_CLAMP_C.value, effectivePowerW * CONSTANTS.THETA_HEAT_C_PER_W.value)
    : 0;
  const R_eff_ohm = R0_ohm * (1 + alphaPerC * deltaT_C);

  let I_A = 0;
  let V_wire_V = 0;
  if (!keyClosed) {
    I_A = 0;
    V_wire_V = 0;
  } else {
    const R_total = R_eff_ohm + rheostatOhm;
    I_A = R_total > 0 ? supplyVoltageV / R_total : 0;
    V_wire_V = I_A * R_eff_ohm;
  }

  const powerWireW = V_wire_V * I_A;
  const overloadI = I_A > activeRangeA + 1e-9;

  const faults = [];
  if (excessiveHeating === 1 || autoHot) {
    faults.push({
      code: "excessive_current_wire_heating",
      severity: "critical",
      message: "Specimen wire overheating — R = rho*L/A rises as rho grows with temperature, so V / I drifts upward and consecutive readings stop being reproducible.",
      hint: "Reduce the dissipation (raise the rheostat resistance or lower the eliminator voltage) and let the wire cool before logging. A wire carrying heavy current can glow and its resistivity is no longer constant."
    });
  }
  if (overloadI) {
    faults.push({
      code: "wrong_ammeter_range_pegged",
      severity: "critical",
      message: `Ammeter on the ${activeRangeA} A tap but the loop current is ${roundTo(I_A, 3)} A — the needle is pegged beyond full scale.`,
      hint: "Switch the ammeter to the 0 – 2 A range (or raise the rheostat resistance / lower the supply voltage) before trusting any reading. A pegged meter can burn out the movement."
    });
  }

  const advisories = [];
  if (autoHot && excessiveHeating !== 1) {
    advisories.push("Wire dissipation is above 4 W — the specimen is running hot and V / I will drift. Raise the rheostat resistance.");
  }
  if (!keyClosed) {
    advisories.push("The plug key is open — close it to energise the circuit before logging.");
  }

  const criticalFault = faults.some((fault) => fault.severity === "critical");

  let logBlockReason = "";
  if (excessiveHeating === 1 || autoHot) {
    logBlockReason = "Let the specimen wire cool / lower the dissipated power before logging readings.";
  } else if (overloadI) {
    logBlockReason = `Switch the ammeter to a range above ${roundTo(I_A, 2)} A before logging.`;
  } else if (!keyClosed) {
    logBlockReason = "Insert the plug in the key to complete the circuit.";
  }

  const R_measured_ohm = (I_A !== 0 && Number.isFinite(I_A)) ? V_wire_V / I_A : null;
  const rhoMeasuredOhmM = (R_measured_ohm === null) ? null : R_measured_ohm * areaM2 / wireLengthM;

  return {
    readings: {
      supplyVoltageV,
      rheostatOhm,
      wireLengthM,
      L_cm: roundTo(wireLengthM * 100, 1),
      pitchReading,
      circularDivision,
      zeroErrorMm,
      diameterMm: roundTo(diameterMm, 4),
      areaM2,
      materialIndex,
      material_label: materialLabel,
      ammeterRangeIndex,
      activeRangeA,
      keyClosed,
      R0_ohm: roundTo(R0_ohm, 4),
      R_eff_ohm: roundTo(R_eff_ohm, 4),
      deltaT_C: roundTo(deltaT_C, 2),
      I_A: roundTo(I_A, 6),
      V_wire_V: roundTo(V_wire_V, 6)
    },
    derived: {
      material_label: materialLabel,
      materialIndex,
      rho0OhmM,
      alphaPerC,
      R_measured_ohm: R_measured_ohm === null ? null : roundTo(R_measured_ohm, 4),
      rhoMeasuredOhmM: rhoMeasuredOhmM === null ? null : roundTo(rhoMeasuredOhmM, 10),
      R0_ohm: roundTo(R0_ohm, 4),
      R_eff_ohm: roundTo(R_eff_ohm, 4),
      deltaT_C: roundTo(deltaT_C, 2),
      activeRangeA,
      areaM2
    },
    materialIndex,
    material_label: materialLabel,
    rho0OhmM,
    alphaPerC,
    R0_ohm,
    R_eff_ohm,
    deltaT_C,
    I_A,
    V_wire_V,
    powerWireW,
    powerPreW,
    overloadI,
    deflectionI: clampNumber(I_A / activeRangeA, 0, 1.15, 0),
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
    V_wire_V: roundTo(readings.V_wire_V, 2),
    I_A: roundTo(readings.I_A, 3),
    R_ratio_ohm: derived.R_measured_ohm === null ? null : roundTo(derived.R_measured_ohm, 2),
    L_cm: roundTo(readings.wireLengthM * 100, 1),
    diameter_mm: roundTo(readings.diameterMm, 3),
    rho_ohm_m: derived.rhoMeasuredOhmM === null ? null : Number(derived.rhoMeasuredOhmM.toPrecision(4)),
    material_label: derived.material_label,
    material_index: derived.materialIndex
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
    Number.isFinite(Number(row.V_wire_V))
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
  const meanV = valid.reduce((sum, row) => sum + Number(row.V_wire_V), 0) / n;

  // Per-trial area and length from the logged screw-gauge/length readings.
  const areas = valid
    .map((row) => Number(row.diameter_mm))
    .filter((d) => Number.isFinite(d) && d > 0)
    .map((dMm) => crossSectionAreaM2(dMm));
  const meanAreaM2 = areas.length ? areas.reduce((sum, a) => sum + a, 0) / areas.length : null;

  const lengths = valid
    .map((row) => Number(row.L_cm))
    .filter((l) => Number.isFinite(l) && l > 0)
    .map((lCm) => lCm / 100);
  const meanLengthM = lengths.length ? lengths.reduce((sum, l) => sum + l, 0) / lengths.length : null;

  const points = valid
    .map((row) => ({ x: Number(row.I_A), y: Number(row.V_wire_V) }))
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  const fit = linearFit(points);
  const rFit = fit.slope !== null && Number.isFinite(fit.slope) ? fit.slope : null;

  // Experimental resistivity from the fitted slope: rho = R_fit * A / L.
  const rhoFit = (rFit !== null && meanAreaM2 !== null && meanLengthM !== null && meanLengthM > 0)
    ? (rFit * meanAreaM2) / meanLengthM
    : null;

  // Compare against the tabulated rho0 of the most common logged material.
  const labelCounts = new Map();
  for (const row of valid) {
    const label = typeof row.material_label === "string" ? row.material_label : null;
    if (label) labelCounts.set(label, (labelCounts.get(label) || 0) + 1);
  }
  let dominantLabel = null;
  let dominantCount = 0;
  for (const [label, count] of labelCounts) {
    if (count > dominantCount) { dominantLabel = label; dominantCount = count; }
  }
  const dominant = CONSTANTS.MATERIALS.find((m) => m.label === dominantLabel) || null;
  const rhoTrue = dominant ? dominant.rho0OhmM : null;
  const percentError = (rhoFit !== null && rhoTrue !== null && rhoTrue !== 0)
    ? Math.abs(rhoFit - rhoTrue) / rhoTrue * 100
    : null;

  const items = [
    {
      label: "Mean measured resistance R = V / I",
      value: meanRatio === null ? "—" : `${meanRatio.toFixed(2)} Ω`,
      detail: `Mean of ${n} trial${n === 1 ? "" : "s"}`
    },
    {
      label: "Fit slope R = V / I (V vs I)",
      value: rFit === null ? "—" : `${rFit.toFixed(2)} Ω`,
      detail: rFit === null
        ? "Log at least 2 trials with distinct currents to fit the V–I line."
        : `V = I · R least-squares fit · R² = ${fit.r2 === null ? "—" : fit.r2.toFixed(4)}`
    },
    {
      label: "Experimental resistivity ρ = R·A / L",
      value: rhoFit === null ? "—" : `${(rhoFit * 1e6).toFixed(3)} µΩ·m`,
      detail: percentError === null
        ? "Attach a diameter and length log to quote rho."
        : `${percentError.toFixed(2)}% from tabulated ρ₀ for ${dominantLabel} (${(rhoTrue * 1e6).toFixed(3)} µΩ·m)`
    }
  ];

  return {
    items,
    values: {
      R_mean_ohm: meanRatio === null ? null : roundTo(meanRatio, 4),
      R_fit_ohm: rFit === null ? null : roundTo(rFit, 4),
      rho_fit_ohm_m: rhoFit === null ? null : roundTo(rhoFit, 10),
      rho_true_ohm_m: rhoTrue,
      percent_error: percentError === null ? null : roundTo(percentError, 2),
      area_m2: meanAreaM2 === null ? null : roundTo(meanAreaM2, 12),
      length_m: meanLengthM === null ? null : roundTo(meanLengthM, 4),
      I_A: roundTo(meanI, 6),
      V_wire_V: roundTo(meanV, 6),
      trials: n
    },
    fit
  };
}

export const simulationMeta = Object.freeze({
  id: "phy-12-wire-resistivity",
  units: Object.freeze({ V: "V", I: "A", R: "ohm", rho: "ohm*m" }),
  constants: CONSTANTS
});
