// Pure deterministic simulation for the Class 12 Meter Bridge lab.
// Runs natively in Node.js with zero browser globals or DOM access.
import {
  calculateMeterBridge,
  calculateScrewGaugeReading,
  SCREW_GAUGE_CONSTANTS,
  clampNumber,
  finiteNumber
} from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  BRIDGE_WIRE_LENGTH_CM: Object.freeze({
    value: 100, unit: "cm", symbol: "L_wire",
    description: "Length of the uniform metre-bridge resistance wire between the two gaps."
  }),
  GALVANOMETER_RANGE_DIV: Object.freeze({
    value: 30, unit: "div", symbol: "theta_range",
    description: "Full deflection range of the centre-zero galvanometer on either side of zero."
  }),
  SCREW_GAUGE_PITCH_MM: Object.freeze({
    value: SCREW_GAUGE_CONSTANTS.PITCH_MM, unit: "mm", symbol: "p",
    description: "Pitch of the screw gauge: axial advance per full rotation of the circular scale."
  }),
  SCREW_GAUGE_CIRCULAR_DIVISIONS: Object.freeze({
    value: SCREW_GAUGE_CONSTANTS.CIRCULAR_DIVISIONS, unit: "div", symbol: "N",
    description: "Number of equal divisions on the circular scale of the screw gauge."
  }),
  SCREW_GAUGE_LEAST_COUNT_MM: Object.freeze({
    value: SCREW_GAUGE_CONSTANTS.LEAST_COUNT_MM, unit: "mm", symbol: "LC",
    description: "Least count of the screw gauge = pitch / circular divisions = 0.5 mm / 50."
  }),
  TRUE_UNKNOWN_RESISTANCE_OHM: Object.freeze({
    value: 15, unit: "ohm", symbol: "X_true",
    description: "Hidden reference resistance used only to report percentage error."
  }),
  TRUE_RESISTIVITY_OHM_M: Object.freeze({
    value: 4.71238898038469e-7, unit: "ohm m", symbol: "rho_true",
    description: "Hidden reference resistivity of the constantan wire used only for percentage error."
  })
});

const WIRE_LENGTH_CM = CONSTANTS.BRIDGE_WIRE_LENGTH_CM.value;
const GALVANOMETER_RANGE = CONSTANTS.GALVANOMETER_RANGE_DIV.value;
const GAIN_DIV_PER_CM = 1.2;
const NULL_TOLERANCE_CM = 0.15;
const RECOMMENDED_LENGTH_MIN_CM = 30;
const RECOMMENDED_LENGTH_MAX_CM = 70;
const PEG_THRESHOLD_CM = 25;

const NUMBER_BOUNDS = Object.freeze({
  knownResistance: Object.freeze({ min: 2, max: 50 }),
  balanceLength: Object.freeze({ min: 0, max: WIRE_LENGTH_CM }),
  balanceLengthM: Object.freeze({ min: 0, max: 1 }),
  jockeyPosM: Object.freeze({ min: 0, max: 1 }),
  wireLengthCm: Object.freeze({ min: 50, max: 150 }),
  sampleLengthM: Object.freeze({ min: 0.5, max: 1.5 }),
  pitchReading: Object.freeze({ min: 0, max: 20, integer: true }),
  circularDivision: Object.freeze({ min: 0, max: CONSTANTS.SCREW_GAUGE_CIRCULAR_DIVISIONS.value - 1, integer: true }),
  zeroErrorMm: Object.freeze({ min: -0.03, max: 0.03 }),
  zeroErrorM: Object.freeze({ min: -0.00003, max: 0.00003 }),
  tSec: Object.freeze({ min: 0, max: 1e9 }),
  bridgeLengthM: Object.freeze({ min: 0.5, max: 2 }),
  wireDiameterM: Object.freeze({ min: 0, max: 0.01 })
});

const BOOLEAN_KEYS = new Set(["keyClosed", "looseContact", "jockeyScraped", "polarityReversed"]);
const SI_KEYS = new Set(["bridgeLengthM", "balanceLengthM", "jockeyPosM", "zeroErrorM", "sampleLengthM", "wireDiameterM", "tSec"]);

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function syncSi(state) {
  if (Number.isFinite(state.balanceLength)) {
    state.balanceLengthM = state.balanceLength / 100;
    state.jockeyPosM = state.balanceLength / 100;
  }
  if (Number.isFinite(state.zeroErrorMm)) {
    state.zeroErrorM = state.zeroErrorMm / 1000;
  }
  if (Number.isFinite(state.wireLengthCm)) {
    state.sampleLengthM = state.wireLengthCm / 100;
  }
  if (!Number.isFinite(state.bridgeLengthM)) state.bridgeLengthM = 1.0;
  if (!Number.isFinite(state.wireDiameterM)) state.wireDiameterM = 0.0002;
  if (!Number.isFinite(state.tSec)) state.tSec = 0;
}

export function createInitialState(config = {}) {
  const base = {
    knownResistance: 10,
    balanceLength: 40,
    wireLengthCm: 100,
    pitchReading: 0,
    circularDivision: 20,
    zeroErrorMm: 0,
    keyClosed: true,
    looseContact: false,
    jockeyScraped: false,
    polarityReversed: false,
    tSec: 0,
    trueUnknownResistance: CONSTANTS.TRUE_UNKNOWN_RESISTANCE_OHM.value,
    trueResistivity: CONSTANTS.TRUE_RESISTIVITY_OHM_M.value,
    bridgeLengthM: 1.0,
    balanceLengthM: 0.4,
    jockeyPosM: 0.4,
    zeroErrorM: 0,
    sampleLengthM: 1.0,
    wireDiameterM: 0.0002
  };
  const merged = { ...base, ...config };
  // If SI fields provided directly, convert back to cm/mm primary.
  if (config && Number.isFinite(config.balanceLengthM)) {
    merged.balanceLength = config.balanceLengthM * 100;
  }
  if (config && Number.isFinite(config.jockeyPosM)) {
    merged.balanceLength = config.jockeyPosM * 100;
  }
  if (config && Number.isFinite(config.zeroErrorM)) {
    merged.zeroErrorMm = config.zeroErrorM * 1000;
  }
  if (config && Number.isFinite(config.sampleLengthM)) {
    merged.wireLengthCm = config.sampleLengthM * 100;
  }
  syncSi(merged);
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
    return { ...state, keyClosed: true, looseContact: false, jockeyScraped: false, polarityReversed: false };
  }
  if (action.type === "set") {
    const key = action.key;
    const allBounds = NUMBER_BOUNDS;
    if (Object.hasOwn(allBounds, key)) {
      const bounds = allBounds[key];
      let nextValue = clampNumber(action.value, bounds.min, bounds.max, 0);
      if (bounds.integer) nextValue = Math.round(nextValue);
      nextValue = roundTo(nextValue, 4);
      if (Object.is(nextValue, state[key])) {
        // still sync paired fields
      }
      const next = { ...state, [key]: nextValue };
      // sync paired SI/primary fields
      if (key === "balanceLength" || key === "balanceLengthM" || key === "jockeyPosM") {
        const cm = key === "balanceLength" ? nextValue : nextValue * 100;
        next.balanceLength = roundTo(clampNumber(cm, 0, WIRE_LENGTH_CM, 0), 4);
        next.balanceLengthM = next.balanceLength / 100;
        next.jockeyPosM = next.balanceLength / 100;
      }
      if (key === "zeroErrorMm" || key === "zeroErrorM") {
        const mm = key === "zeroErrorMm" ? nextValue : nextValue * 1000;
        next.zeroErrorMm = roundTo(clampNumber(mm, -0.03, 0.03, 0), 4);
        next.zeroErrorM = next.zeroErrorMm / 1000;
      }
      if (key === "wireLengthCm" || key === "sampleLengthM") {
        const cm = key === "wireLengthCm" ? nextValue : nextValue * 100;
        next.wireLengthCm = roundTo(clampNumber(cm, 50, 150, 100), 4);
        next.sampleLengthM = next.wireLengthCm / 100;
      }
      if (key === "tSec") {
        next.tSec = nextValue;
      }
      if (key === "bridgeLengthM") {
        next.bridgeLengthM = nextValue;
      }
      if (key === "wireDiameterM") {
        next.wireDiameterM = nextValue;
      }
      syncSi(next);
      if (Object.is(next[key], state[key]) && key !== "balanceLength" && key !== "balanceLengthM" && key !== "jockeyPosM") {
        // allow returning same-ish; keep immutable copy
      }
      return next;
    }
    if (BOOLEAN_KEYS.has(key)) {
      const nextValue = Boolean(action.value);
      if (nextValue === Boolean(state[key])) return { ...state };
      return { ...state, [key]: nextValue };
    }
    return { ...state };
  }
  if (action.type === "toggle") {
    const key = action.key;
    if (BOOLEAN_KEYS.has(key)) {
      return { ...state, [key]: !state[key] };
    }
    return { ...state };
  }
  if (action.type === "jockey-adjust") {
    const delta = finiteNumber(action.delta, 0);
    const bounds = NUMBER_BOUNDS.balanceLength;
    const cur = finiteNumber(state.balanceLength, 0);
    const nextLength = roundTo(clampNumber(cur + delta, bounds.min, bounds.max, 0), 4);
    const next = { ...state, balanceLength: nextLength };
    next.balanceLengthM = nextLength / 100;
    next.jockeyPosM = nextLength / 100;
    syncSi(next);
    return next;
  }
  return { ...state };
}

function buildFaults({ reversed, keyClosed, loose, scraped, pegged }) {
  const faults = [];
  if (reversed) {
    faults.push({
      code: "reversed_emf_polarity",
      severity: "critical",
      message: "Galvanometer driven hard negative — battery polarity is reversed.",
      hint: "Interchange the battery eliminator terminals so current enters through the plug key on the positive side."
    });
  }
  if (!keyClosed) {
    faults.push({
      code: "key_open_no_current",
      severity: "warning",
      message: "Plug key is open — no current in the bridge wire.",
      hint: "Insert the plug in the plug key to close the circuit. Zero deflection with an open key is a false balance."
    });
  }
  if (loose) {
    faults.push({
      code: "loose_copper_strip_contact",
      severity: "critical",
      message: "Loose copper strip contact — galvanometer jumps erratically.",
      hint: "Tighten the copper strip and all binding posts; an intermittent contact never settles at a stable null."
    });
  }
  if (scraped) {
    faults.push({
      code: "jockey_scraped_wire_heating",
      severity: "critical",
      message: "Jockey scraped the wire — local heating and drift shift the null.",
      hint: "Lift the jockey before sliding it. Scraping changes the wire cross-section and makes the balance drift."
    });
  }
  if (pegged && keyClosed && !reversed) {
    faults.push({
      code: "galvanometer_pegged_one_side",
      severity: "warning",
      message: "Galvanometer pegged beyond ±30 divisions.",
      hint: "Move the jockey toward the null point; the bridge is far from balance."
    });
  }
  return faults;
}

export function evaluate(state, opts = {}) {
  if (!state || typeof state !== "object") state = createInitialState();
  const tSec = (opts && Number.isFinite(opts.tSec)) ? opts.tSec : (Number.isFinite(state.tSec) ? state.tSec : 0);
  const R = clampNumber(state.knownResistance, NUMBER_BOUNDS.knownResistance.min, NUMBER_BOUNDS.knownResistance.max, 10);
  const l = clampNumber(state.balanceLength, NUMBER_BOUNDS.balanceLength.min, NUMBER_BOUNDS.balanceLength.max, 40);
  const wireLengthCm = clampNumber(state.wireLengthCm, NUMBER_BOUNDS.wireLengthCm.min, NUMBER_BOUNDS.wireLengthCm.max, 100);
  const keyClosed = state.keyClosed !== false;
  const reversed = state.polarityReversed === true;
  const loose = state.looseContact === true;
  const scraped = state.jockeyScraped === true;
  const hiddenX = clampNumber(finiteNumber(state.trueUnknownResistance, CONSTANTS.TRUE_UNKNOWN_RESISTANCE_OHM.value), 0.1, 1000, 15);
  const trueRho = clampNumber(finiteNumber(state.trueResistivity, CONSTANTS.TRUE_RESISTIVITY_OHM_M.value), 1e-12, 1, CONSTANTS.TRUE_RESISTIVITY_OHM_M.value);

  const bridge = calculateMeterBridge({ knownResistance: R, unknownResistance: hiddenX, balanceLength: l });
  const trueNullLength = bridge.nullLength;
  const offsetCm = l - trueNullLength;
  const rawDeflection = clampNumber(offsetCm * GAIN_DIV_PER_CM, -GALVANOMETER_RANGE, GALVANOMETER_RANGE, 0);

  let deflectionDiv = rawDeflection;
  if (!keyClosed) {
    deflectionDiv = 0;
  } else if (reversed) {
    deflectionDiv = -GALVANOMETER_RANGE;
  } else if (loose) {
    // Time-varying intermittent contact-resistance fluctuation driven by tSec.
    const chatter = Math.sin(tSec * 2.7 + l * 0.13) * 8
      + Math.cos(tSec * 1.9 - R * 0.07) * 5
      + Math.sin(tSec * 4.1 + l * 0.31) * 3;
    deflectionDiv = clampNumber(rawDeflection * 0.35 + chatter, -GALVANOMETER_RANGE, GALVANOMETER_RANGE, 0);
  } else if (scraped) {
    deflectionDiv = clampNumber(rawDeflection * 1.35 + 5, -GALVANOMETER_RANGE, GALVANOMETER_RANGE, 0);
  }

  const pegged = Math.abs(deflectionDiv) >= GALVANOMETER_RANGE - 1e-9;
  const atBalance = keyClosed && !reversed && !loose && !scraped && Math.abs(offsetCm) <= NULL_TOLERANCE_CM;
  const faults = buildFaults({ reversed, keyClosed, loose, scraped, pegged });
  const criticalFault = faults.some((fault) => fault.severity === "critical");

  const gauge = calculateScrewGaugeReading({
    pitchReading: state.pitchReading,
    circularDivision: state.circularDivision,
    zeroError: state.zeroErrorMm
  });
  const diameterMm = gauge.correctedReading;
  const diameterM = diameterMm * 1e-3;
  const radiusM = diameterM / 2;
  const areaM2 = Math.PI * radiusM * radiusM;
  const wireLengthM = wireLengthCm / 100;

  const validLength = l > 0 && l < WIRE_LENGTH_CM;
  const ratio = validLength ? l / (WIRE_LENGTH_CM - l) : null;
  const X = validLength ? R * (WIRE_LENGTH_CM - l) / l : null;
  const resistivity = X !== null && diameterM > 0 && wireLengthM > 0 ? X * areaM2 / wireLengthM : null;
  const xErrorPercent = X !== null ? Math.abs(X - hiddenX) / hiddenX * 100 : null;
  const rhoErrorPercent = resistivity !== null ? Math.abs(resistivity - trueRho) / trueRho * 100 : null;

  const advisories = [];
  if (atBalance && (l < RECOMMENDED_LENGTH_MIN_CM || l > RECOMMENDED_LENGTH_MAX_CM)) {
    advisories.push("Keep the balancing length between 30 cm and 70 cm to minimise end-resistance and percentage error.");
  }
  if (diameterMm <= 0) {
    advisories.push("Measured wire diameter is zero — set the screw gauge pitch and circular scales.");
  }

  let logBlockReason = "";
  if (!keyClosed) logBlockReason = "Insert the plug in the key to complete the circuit.";
  else if (reversed) logBlockReason = "Reverse the battery leads to restore normal deflection.";
  else if (loose) logBlockReason = "Tighten the loose copper strip contact.";
  else if (scraped) logBlockReason = "Reset the scraped wire/jockey before taking a reading.";
  else if (!atBalance) logBlockReason = "Move the jockey until the galvanometer reads zero at the null point (balanced bridge).";

  return {
    readings: {
      R_ohm: R,
      l_cm: l,
      nullLengthCm: trueNullLength,
      offsetCm,
      deflectionDiv,
      wireLengthCm,
      diameterMm,
      pitchReading: gauge.pitchReading,
      circularDivision: gauge.circularDivision,
      zeroErrorMm: gauge.zeroError
    },
    derived: {
      ratio,
      X_ohm: X,
      areaM2,
      resistivity_ohm_m: resistivity,
      xErrorPercent,
      rhoErrorPercent
    },
    trueNullLength,
    deflectionDiv,
    pegged,
    atBalance,
    inRecommendedWindow: l >= RECOMMENDED_LENGTH_MIN_CM && l <= RECOMMENDED_LENGTH_MAX_CM,
    diameterMm,
    diameterM,
    gauge,
    faults,
    advisories,
    canLog: atBalance && !criticalFault,
    logBlockReason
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
    R_ohm: roundTo(readings.R_ohm, 1),
    l_cm: roundTo(readings.l_cm, 1),
    ratio: roundTo(derived.ratio, 4),
    X_ohm: roundTo(derived.X_ohm, 2),
    diameter_mm: roundTo(result.diameterMm, 2),
    L_cm: roundTo(readings.wireLengthCm, 1),
    rho_ohm_m: derived.resistivity_ohm_m === null ? null : Number(derived.resistivity_ohm_m.toPrecision(5))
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
    row.X_ohm !== null && row.X_ohm !== undefined && Number.isFinite(Number(row.X_ohm))
    && row.rho_ohm_m !== null && row.rho_ohm_m !== undefined && Number.isFinite(Number(row.rho_ohm_m))
  );
  if (!valid.length) return { items: [], values: {}, fit: { slope: null, intercept: null, r2: null } };
  const meanX = valid.reduce((sum, row) => sum + Number(row.X_ohm), 0) / valid.length;
  const meanRho = valid.reduce((sum, row) => sum + Number(row.rho_ohm_m), 0) / valid.length;
  const last = valid[valid.length - 1];
  const trueX = CONSTANTS.TRUE_UNKNOWN_RESISTANCE_OHM.value;
  const trueRho = CONSTANTS.TRUE_RESISTIVITY_OHM_M.value;
  const xErrorPercent = Math.abs(meanX - trueX) / trueX * 100;
  const rhoErrorPercent = Math.abs(meanRho - trueRho) / trueRho * 100;
  const points = valid
    .filter((row) => Number(row.R_ohm) > 0 && Number(row.ratio) > 0)
    .map((row) => ({ x: Number(row.R_ohm), y: Number(row.ratio) }));
  const fit = linearFit(points);
  const xFromSlope = fit.slope !== null && fit.slope > 0 ? 1 / fit.slope : null;
  const items = [
    {
      label: "Unknown resistance X",
      value: `${meanX.toFixed(2)} Ω`,
      detail: `Mean of ${valid.length} trial${valid.length === 1 ? "" : "s"} · ${xErrorPercent.toFixed(2)}% from the reference resistance value`
    },
    {
      label: "Specific resistance ρ",
      value: `${(meanRho * 1e7).toFixed(3)} × 10⁻⁷ Ω·m`,
      detail: `${rhoErrorPercent.toFixed(2)}% from the reference constantan resistivity`
    },
    {
      label: "Graph slope check",
      value: xFromSlope === null ? "—" : `${xFromSlope.toFixed(2)} Ω`,
      detail: xFromSlope === null
        ? "Log at least 2 trials with distinct R to fit l/(100 − l) vs R."
        : `X = 1/slope from l/(100 − l) vs R · R² = ${fit.r2 === null ? "—" : fit.r2.toFixed(4)}`
    }
  ];
  return {
    items,
    values: {
      X_ohm: meanX,
      rho_ohm_m: meanRho,
      diameter_mm: Number(last.diameter_mm),
      L_cm: Number(last.L_cm),
      R_ohm: Number(last.R_ohm),
      l_cm: Number(last.l_cm),
      trials: valid.length
    },
    fit
  };
}

export const simulationMeta = Object.freeze({
  id: "phy-12-meter-bridge",
  units: Object.freeze({ R: "ohm", l: "cm", L: "cm", d: "mm", rho: "ohm m" }),
  constants: CONSTANTS
});