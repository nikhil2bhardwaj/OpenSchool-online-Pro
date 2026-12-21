// Pure deterministic simulation for the Class 12 KMnO4 redox titration lab.
// Runs natively in Node.js with zero browser globals or DOM access.
import { clampNumber, finiteNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  KMN04_TRUE_MOLARITY_M: Object.freeze({
    value: 0.02, unit: "mol/L", symbol: "M2_true",
    description: "Hidden reference molarity of the prepared KMnO4 solution used only for percentage error."
  }),
  KMN04_MOLAR_MASS_G_MOL: Object.freeze({
    value: 158.034, unit: "g/mol", symbol: "M_KMnO4",
    description: "Molar mass of potassium permanganate used to convert molarity into strength in g/L."
  }),
  STANDARD_OXALIC_MOLARITY_M: Object.freeze({
    value: 0.1, unit: "mol/L", symbol: "M_ox",
    description: "Molarity of the standard oxalic acid solution pipetted into the flask."
  }),
  STANDARD_MOHR_MOLARITY_M: Object.freeze({
    value: 0.05, unit: "mol/L", symbol: "M_mohr",
    description: "Molarity of the standard Mohr's salt solution pipetted into the flask."
  }),
  BURETTE_CAPACITY_ML: Object.freeze({
    value: 50, unit: "mL", symbol: "V_burette",
    description: "Capacity of the graduated burette from the zero mark to the bottom graduation."
  }),
  BURETTE_LEAST_COUNT_ML: Object.freeze({
    value: 0.05, unit: "mL", symbol: "LC",
    description: "Least count of the graduated burette; readings are recorded to two decimal places."
  }),
  OXALIC_WARM_MIN_C: Object.freeze({
    value: 60, unit: "degC", symbol: "T_warm_min",
    description: "Lower end of the 60-70 degC warming range required before titrating oxalic acid."
  }),
  OXALIC_WARM_MAX_C: Object.freeze({
    value: 70, unit: "degC", symbol: "T_warm_max",
    description: "Upper end of the warming range; above 70 degC oxalic acid begins to decompose."
  }),
  ENDPOINT_MAX_EXCESS_ML: Object.freeze({
    value: 0.3, unit: "mL", symbol: "delta_V_max",
    description: "Largest excess of KMnO4 beyond equivalence that still gives a pale persistent pink endpoint."
  }),
  ENDPOINT_TOLERANCE_ML: Object.freeze({
    value: 0.05, unit: "mL", symbol: "delta_V_tol",
    description: "Symmetry tolerance around equivalence treated as the pale-pink endpoint range."
  }),
  MENISCUS_OFFSET_ML: Object.freeze({
    value: 0.3, unit: "mL", symbol: "delta_V_meniscus",
    description: "Systematic difference between the lower-meniscus and upper-meniscus readings of deeply coloured KMnO4."
  })
});

const KMN04_TRUE = CONSTANTS.KMN04_TRUE_MOLARITY_M.value;
const KMN04_MOLAR_MASS = CONSTANTS.KMN04_MOLAR_MASS_G_MOL.value;
const BURETTE_CAPACITY = CONSTANTS.BURETTE_CAPACITY_ML.value;
const MAX_EXCESS = CONSTANTS.ENDPOINT_MAX_EXCESS_ML.value;
const ENDPOINT_TOL = CONSTANTS.ENDPOINT_TOLERANCE_ML.value;
const MENISCUS_OFFSET = CONSTANTS.MENISCUS_OFFSET_ML.value;
const OXALIC_SLOW_BELOW_C = 55;
const KMN04_N_FACTOR = 5;

// The standard is always the pipetted titrand (M1, V1); KMnO4 is the titrant
// in the burette (M2, V2). nStd is the n-factor of the standard (2 for oxalic
// acid, 1 for Mohr's salt), so nStd * M1 * V1 = 5 * M2 * V2.
const STANDARDS = Object.freeze({
  oxalic: Object.freeze({
    key: "oxalic",
    label: "Oxalic acid",
    formula: "H2C2O4",
    molarity: CONSTANTS.STANDARD_OXALIC_MOLARITY_M.value,
    nFactor: 2,
    relation: "2 M1 V1 = 5 M2 V2"
  }),
  mohr: Object.freeze({
    key: "mohr",
    label: "Mohr's salt",
    formula: "FeSO4.(NH4)2SO4.6H2O",
    molarity: CONSTANTS.STANDARD_MOHR_MOLARITY_M.value,
    nFactor: 1,
    relation: "M1 V1 = 5 M2 V2"
  })
});

const NUMBER_BOUNDS = Object.freeze({
  pipetteVolumeMl: Object.freeze({ min: 10, max: 25, step: 5 }),
  buretteReadingMl: Object.freeze({ min: 0, max: BURETTE_CAPACITY, step: CONSTANTS.BURETTE_LEAST_COUNT_ML.value }),
  temperatureC: Object.freeze({ min: 25, max: 80, step: 1 })
});

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function snapToStep(value, bounds) {
  const clamped = clampNumber(value, bounds.min, bounds.max, bounds.min);
  const steps = Math.round((clamped - bounds.min) / bounds.step);
  return roundTo(clampNumber(bounds.min + steps * bounds.step, bounds.min, bounds.max, bounds.min), 4);
}

export function createInitialState(config = {}) {
  const base = {
    standard: "oxalic",
    pipetteVolumeMl: 20,
    buretteReadingMl: 0,
    temperatureC: 65,
    acidAdded: true,
    readingMode: "upper",
    trueKmno4Molarity: KMN04_TRUE
  };
  return { ...base, ...config };
}

export function step(state, action) {
  // Numeric ticks (dt) and empty actions still return a fresh object so
  // reducers stay strictly immutable.
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return { ...state };
  }
  if (action.type === "reset") {
    return createInitialState(action.config || {});
  }
  if (action.type === "resetFaults") {
    const standard = state.standard === "mohr" ? "mohr" : "oxalic";
    const info = STANDARDS[standard];
    const trueM = finiteNumber(state.trueKmno4Molarity, KMN04_TRUE) > 0 ? finiteNumber(state.trueKmno4Molarity, KMN04_TRUE) : KMN04_TRUE;
    const pipette = clampNumber(finiteNumber(state.pipetteVolumeMl, 20), 10, 25, 20);
    const equivalence = (info.nFactor / KMN04_N_FACTOR) * (info.molarity / trueM) * pipette;
    const reading = clampNumber(finiteNumber(state.buretteReadingMl, 0), 0, BURETTE_CAPACITY, 0);
    const overshot = reading > equivalence + MAX_EXCESS;
    const cold = standard === "oxalic" && finiteNumber(state.temperatureC, 65) < OXALIC_SLOW_BELOW_C;
    return {
      ...state,
      acidAdded: true,
      readingMode: "upper",
      temperatureC: cold ? 65 : state.temperatureC,
      buretteReadingMl: overshot ? 0 : state.buretteReadingMl
    };
  }
  if (action.type === "set") {
    const key = action.key;
    if (Object.hasOwn(NUMBER_BOUNDS, key)) {
      const nextValue = snapToStep(finiteNumber(action.value, NUMBER_BOUNDS[key].min), NUMBER_BOUNDS[key]);
      if (Object.is(nextValue, state[key])) return { ...state };
      return { ...state, [key]: nextValue };
    }
    if (key === "standard") {
      const nextValue = action.value === "mohr" ? "mohr" : "oxalic";
      if (nextValue === state.standard) return { ...state };
      return { ...state, standard: nextValue };
    }
    if (key === "readingMode") {
      const nextValue = action.value === "lower" ? "lower" : "upper";
      if (nextValue === state.readingMode) return { ...state };
      return { ...state, readingMode: nextValue };
    }
    if (key === "acidAdded") {
      const nextValue = Boolean(action.value);
      if (nextValue === Boolean(state.acidAdded)) return { ...state };
      return { ...state, acidAdded: nextValue };
    }
    return { ...state };
  }
  if (action.type === "toggle") {
    if (action.key === "acidAdded") return { ...state, acidAdded: !state.acidAdded };
    if (action.key === "readingMode") return { ...state, readingMode: state.readingMode === "lower" ? "upper" : "lower" };
    if (action.key === "standard") return { ...state, standard: state.standard === "mohr" ? "oxalic" : "mohr" };
    return { ...state };
  }
  if (action.type === "drop") {
    const delta = finiteNumber(action.delta, 0.05);
    const next = snapToStep(finiteNumber(state.buretteReadingMl, 0) + delta, NUMBER_BOUNDS.buretteReadingMl);
    return { ...state, buretteReadingMl: next };
  }
  return { ...state };
}

function buildFaults({ acidAdded, reading, standard, temperatureC, excessMl, readingMode }) {
  const faults = [];
  if (!acidAdded && reading > 0) {
    faults.push({
      code: "missing_dilute_h2so4_brown_mno2",
      severity: "critical",
      message: "No dilute H2SO4 — KMnO4 forms brown MnO2 instead of a sharp pink endpoint.",
      hint: "Add dilute H2SO4 dropwise from the dropper bottle before running KMnO4 into the flask."
    });
  }
  if (standard === "oxalic" && temperatureC < OXALIC_SLOW_BELOW_C) {
    faults.push({
      code: "temperature_too_low_oxalic_slow",
      severity: "critical",
      message: `Flask at ${temperatureC.toFixed(0)} °C — oxalic acid decolourises far too slowly below 55 °C.`,
      hint: "Warm the flask to 60–70 °C on the Bunsen burner before titrating."
    });
  }
  if (reading > 0 && excessMl > MAX_EXCESS) {
    faults.push({
      code: "endpoint_overshoot_deep_magenta",
      severity: "critical",
      message: "Deep magenta persists — KMnO4 has been added beyond the endpoint.",
      hint: "Discard the flask content and repeat with a fresh aliquot, adding dropwise near the endpoint."
    });
  }
  if (reading > 0 && readingMode === "lower") {
    faults.push({
      code: "wrong_meniscus_read_upper_vs_lower",
      severity: "warning",
      message: "Lower meniscus read for deep purple KMnO4.",
      hint: "Read the upper meniscus of KMnO4; the lower meniscus overstates the reading by about 0.30 mL."
    });
  }
  return faults;
}

export function evaluate(state) {
  const standard = state.standard === "mohr" ? "mohr" : "oxalic";
  const info = STANDARDS[standard];
  const pipette = snapToStep(finiteNumber(state.pipetteVolumeMl, 20), NUMBER_BOUNDS.pipetteVolumeMl);
  const reading = snapToStep(finiteNumber(state.buretteReadingMl, 0), NUMBER_BOUNDS.buretteReadingMl);
  const temperatureC = clampNumber(finiteNumber(state.temperatureC, 65), 25, 80, 65);
  const acidAdded = state.acidAdded !== false;
  const readingMode = state.readingMode === "lower" ? "lower" : "upper";
  const trueM = finiteNumber(state.trueKmno4Molarity, KMN04_TRUE) > 0 ? finiteNumber(state.trueKmno4Molarity, KMN04_TRUE) : KMN04_TRUE;

  const coefficient = info.nFactor / KMN04_N_FACTOR;
  const equivalenceVolumeMl = coefficient * (info.molarity / trueM) * pipette;
  const excessMl = reading - equivalenceVolumeMl;
  const coldOxalic = standard === "oxalic" && temperatureC < OXALIC_SLOW_BELOW_C;

  let endpointState;
  if (!acidAdded && reading > 0) endpointState = "brown_mno2";
  else if (reading <= 0) endpointState = "colourless";
  else if (excessMl < -ENDPOINT_TOL) endpointState = "colourless";
  else if (excessMl <= MAX_EXCESS) endpointState = "pale_pink";
  else endpointState = "deep_magenta";

  const atEndpoint = endpointState === "pale_pink";
  const meniscusOffsetMl = reading > 0 && readingMode === "lower" ? MENISCUS_OFFSET : 0;
  const reportedReadingMl = roundTo(reading + meniscusOffsetMl, 2);
  const titreVolumeMl = reportedReadingMl;
  const kmno4MolarityM = titreVolumeMl > 0
    ? coefficient * info.molarity * pipette / titreVolumeMl
    : null;
  const kmno4StrengthGL = kmno4MolarityM === null ? null : kmno4MolarityM * KMN04_MOLAR_MASS;

  const faults = buildFaults({ acidAdded, reading, standard, temperatureC, excessMl, readingMode });
  const criticalFault = faults.find((fault) => fault.severity === "critical");

  let logBlockReason = null;
  if (!atEndpoint) {
    if (endpointState === "brown_mno2") {
      logBlockReason = "Add dilute H2SO4 and repeat with a fresh aliquot — brown MnO2 gives no endpoint.";
    } else if (endpointState === "deep_magenta") {
      logBlockReason = "Overshot: deep magenta solution cannot be used as a reading.";
    } else if (reading <= 0) {
      logBlockReason = "Flask is colourless — run KMnO4 from the burette dropwise until a pale pink persists.";
    } else {
      logBlockReason = "Flask is still colourless — continue adding KMnO4 dropwise toward the endpoint.";
    }
  } else if (criticalFault) {
    logBlockReason = criticalFault.message;
  }
  const canLog = atEndpoint && !criticalFault;
  if (canLog && !logBlockReason && coldOxalic) {
    logBlockReason = "Warm the oxalic acid solution before logging.";
  }

  let flaskColor = "#dbeafe";
  let flaskTint = 0.28;
  let flaskLabel = "Colourless solution";
  if (endpointState === "brown_mno2") {
    flaskColor = "#8a5426"; flaskTint = 0.78;
    flaskLabel = "Brown MnO2 — acid missing";
  } else if (endpointState === "deep_magenta") {
    flaskColor = "#a40f5c"; flaskTint = 0.88;
    flaskLabel = "Deep magenta — overshot";
  } else if (endpointState === "pale_pink") {
    flaskColor = "#f08fb8"; flaskTint = 0.46;
    flaskLabel = "Pale persistent pink — endpoint";
  } else if (standard === "oxalic") {
    flaskColor = "#dbeafe"; flaskTint = 0.3;
    flaskLabel = reading > 0 ? "Colourless — Mn2+ formed, continue dropwise" : "Colourless oxalic acid + dilute H2SO4";
  } else {
    flaskColor = reading > 0 ? "#e6e3b8" : "#cfe8c8"; flaskTint = 0.42;
    flaskLabel = reading > 0 ? "Pale yellow — Fe2+ oxidised, continue dropwise" : "Mohr's salt solution (pale green)";
  }

  return {
    standard,
    standardLabel: info.label,
    standardFormula: info.formula,
    standardMolarityM: info.molarity,
    standardRelation: info.relation,
    pipetteVolumeMl: pipette,
    readingMl: reading,
    temperatureC,
    acidAdded,
    readingMode,
    equivalenceVolumeMl: roundTo(equivalenceVolumeMl, 4),
    excessMl: roundTo(excessMl, 4),
    meniscusOffsetMl,
    reportedReadingMl,
    titreVolumeMl,
    endpointState,
    atEndpoint,
    coldOxalic,
    kmno4MolarityM,
    kmno4StrengthGL,
    flaskColor,
    flaskTint,
    flaskLabel,
    faults,
    canLog,
    logBlockReason
  };
}

export function evaluateFaults(state) {
  return evaluate(state).faults;
}

export function computeObservationRow(state) {
  const d = evaluate(state);
  if (!d.canLog) return null;
  return {
    standard: d.standardLabel,
    standardMode: d.standard,
    pipetteVolumeMl: roundTo(d.pipetteVolumeMl, 2),
    initialReadingMl: 0,
    finalReadingMl: roundTo(d.reportedReadingMl, 2),
    titreVolumeMl: roundTo(d.titreVolumeMl, 2),
    kmno4MolarityM: roundTo(d.kmno4MolarityM, 4),
    kmno4StrengthGL: roundTo(d.kmno4StrengthGL, 3),
    temperatureC: d.temperatureC,
    excessMl: roundTo(d.excessMl, 2),
    readingMode: d.readingMode
  };
}

export function captureReading(state) {
  return computeObservationRow(state);
}

function linearFit(points) {
  if (points.length < 2) return { slope: null, intercept: null, r2: null };
  const n = points.length;
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / n;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / n;
  const denominator = points.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
  if (denominator === 0) return { slope: null, intercept: meanY, r2: null };
  const slope = points.reduce((sum, point) => sum + (point.x - meanX) * (point.y - meanY), 0) / denominator;
  const intercept = meanY - slope * meanX;
  const total = points.reduce((sum, point) => sum + (point.y - meanY) ** 2, 0);
  const residual = points.reduce((sum, point) => sum + (point.y - (slope * point.x + intercept)) ** 2, 0);
  return { slope, intercept, r2: total === 0 ? 1 : Math.max(0, 1 - residual / total) };
}

export function summarize(trials = []) {
  const rows = (Array.isArray(trials) ? trials : [])
    .map((trial) => (trial && trial.values ? trial.values : trial))
    .filter(Boolean);
  const valid = rows.filter((row) =>
    Number.isFinite(Number(row.kmno4MolarityM))
    && Number.isFinite(Number(row.titreVolumeMl))
    && Number(row.titreVolumeMl) > 0
    && Number.isFinite(Number(row.pipetteVolumeMl))
    && Number(row.pipetteVolumeMl) > 0
  );
  if (!valid.length) return { items: [], values: {}, fit: { slope: null, intercept: null, r2: null } };
  const meanMolarity = valid.reduce((sum, row) => sum + Number(row.kmno4MolarityM), 0) / valid.length;
  const meanStrength = meanMolarity * KMN04_MOLAR_MASS;
  const last = valid[valid.length - 1];
  const lastMode = last.standardMode === "mohr" ? "mohr" : "oxalic";
  const modeInfo = STANDARDS[lastMode];
  const errorPercent = Math.abs(meanMolarity - KMN04_TRUE) / KMN04_TRUE * 100;
  const sameMode = valid.filter((row) => {
    const mode = row.standardMode || (String(row.standard || "").toLowerCase().includes("mohr") ? "mohr" : "oxalic");
    return mode === lastMode;
  });
  const points = sameMode
    .map((row) => ({ x: Number(row.pipetteVolumeMl), y: Number(row.titreVolumeMl) }))
    .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y) && point.x > 0 && point.y > 0);
  const fit = linearFit(points);
  const coefficient = modeInfo.nFactor / KMN04_N_FACTOR;
  const mFromSlope = fit.slope !== null && fit.slope > 0 ? coefficient * modeInfo.molarity / fit.slope : null;
  const items = [
    {
      label: "Molarity of KMnO₄",
      value: `${meanMolarity.toFixed(4)} mol/L`,
      detail: `Mean of ${valid.length} trial${valid.length === 1 ? "" : "s"} · ${errorPercent.toFixed(2)}% from the reference molarity ${KMN04_TRUE.toFixed(4)} M`
    },
    {
      label: "Strength of KMnO₄",
      value: `${meanStrength.toFixed(3)} g/L`,
      detail: `M2 x ${KMN04_MOLAR_MASS} g/mol molar mass of KMnO4`
    },
    {
      label: "Graph slope check",
      value: fit.slope === null ? "—" : `${fit.slope.toFixed(3)} mL/mL`,
      detail: fit.slope === null
        ? `Log at least 2 concordant ${modeInfo.label} trials with different V1.`
        : `M2 = ${modeInfo.nFactor === 2 ? "2 M1 / (5 x slope)" : "M1 / (5 x slope)"} → ${mFromSlope.toFixed(4)} mol/L · R² = ${fit.r2 === null ? "—" : fit.r2.toFixed(4)}`
    }
  ];
  return {
    items,
    values: {
      kmno4MolarityM: meanMolarity,
      kmno4StrengthGL: meanStrength,
      titreVolumeMl: Number(last.titreVolumeMl),
      pipetteVolumeMl: Number(last.pipetteVolumeMl),
      finalReadingMl: Number(last.finalReadingMl),
      temperatureC: Number(last.temperatureC),
      standard: last.standard || modeInfo.label,
      standardMode: lastMode,
      molarityFromSlope: mFromSlope,
      slope: fit.slope,
      trials: valid.length
    },
    fit
  };
}

export const simulationMeta = Object.freeze({
  id: "chem-12-kmno4-titration",
  title: "KMnO4 Titration: Oxalic Acid & Mohr's Salt",
  subject: "chemistry",
  class: 12,
  hiddenTruth: Object.freeze({ kmno4MolarityM: KMN04_TRUE, molarMassGmol: KMN04_MOLAR_MASS })
});
