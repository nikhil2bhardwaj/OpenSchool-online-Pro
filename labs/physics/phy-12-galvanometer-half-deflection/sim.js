/**
 * Pure ES6 physics simulation for Class 12 NCERT Galvanometer Resistance by
 * Half-Deflection Method & Figure of Merit (phy-12-galvanometer-half-deflection).
 * Zero DOM / canvas / global side effects. All internal quantities in SI units.
 */

export const CONSTANTS = {
  GALVANOMETER_RANGE_DIV: { value: 30, unit: "div", symbol: "θ_max" },
  DEFAULT_G_OHM: { value: 100, unit: "Ω", symbol: "G" },
  DEFAULT_K_A_PER_DIV: { value: 2.0e-5, unit: "A/div", symbol: "k" },
  MAX_SAFE_CURRENT_A: { value: 6.0e-4, unit: "A", symbol: "I_max" },
  MIN_SAFE_R_OHM: { value: 2500, unit: "Ω", symbol: "R_min" }
};

export const BOUNDS = {
  emfV: { min: 1.5, max: 4.0, step: 0.5, def: 2.0 },
  highResistanceR: { min: 500, max: 15000, step: 50, def: 4900 },
  shuntResistanceS: { min: 10, max: 500, step: 5, def: 100 }
};

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function snapToStep(value, step) {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return 0;
  const scaled = value / step;
  const rounded = scaled >= 0 ? Math.floor(scaled + 0.5) : -Math.floor(-scaled + 0.5);
  const precision = Math.max(0, Math.ceil(-Math.log10(step)) + 2);
  return Number((rounded * step).toFixed(precision));
}

function normalizeFlag(val, fallback) {
  if (val === undefined || val === null) return fallback;
  return val === true || val === 1 || val === "1" ? 1 : 0;
}

function sanitizeNumber(value, spec) {
  const n = Number(value);
  if (!Number.isFinite(n)) return spec.def;
  return clamp(snapToStep(n, spec.step), spec.min, spec.max);
}

function normalizeState(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    emfV: sanitizeNumber(src.emfV, BOUNDS.emfV),
    highResistanceR: sanitizeNumber(src.highResistanceR, BOUNDS.highResistanceR),
    shuntResistanceS: sanitizeNumber(src.shuntResistanceS, BOUNDS.shuntResistanceS),
    k1Closed: normalizeFlag(src.k1Closed, 1),
    k2Closed: normalizeFlag(src.k2Closed, 0),
    smallRFault: normalizeFlag(src.smallRFault, 0)
  };
}

export function createInitialState(overrides = {}) {
  return normalizeState(overrides);
}

export function step(state, action = {}) {
  const base = state && typeof state === "object" ? normalizeState(state) : createInitialState();
  if (!action || typeof action !== "object") return base;

  switch (action.type) {
    case "reset":
      return createInitialState(action.overrides || {});
    case "set": {
      const { key, value } = action;
      if (key === "emfV" || key === "highResistanceR" || key === "shuntResistanceS") {
        const next = { ...base, [key]: sanitizeNumber(value, BOUNDS[key]) };
        if (key === "highResistanceR" && next.highResistanceR >= CONSTANTS.MIN_SAFE_R_OHM.value) {
          next.smallRFault = 0;
        }
        return normalizeState(next);
      }
      if (key === "k1Closed" || key === "k2Closed" || key === "smallRFault") {
        return normalizeState({ ...base, [key]: normalizeFlag(value, base[key]) });
      }
      return base;
    }
    case "toggle": {
      const { key } = action;
      if (key === "k1Closed" || key === "k2Closed" || key === "smallRFault") {
        return normalizeState({ ...base, [key]: base[key] ? 0 : 1 });
      }
      return base;
    }
    case "shunt-adjust": {
      const delta = Number(action.delta);
      if (!Number.isFinite(delta)) return base;
      return normalizeState({ ...base, shuntResistanceS: base.shuntResistanceS + delta });
    }
    case "resetFaults": {
      const safeG = CONSTANTS.DEFAULT_G_OHM.value;
      const safeK = CONSTANTS.DEFAULT_K_A_PER_DIV.value;
      let nextR = base.highResistanceR;
      if (nextR < CONSTANTS.MIN_SAFE_R_OHM.value || base.smallRFault) {
        nextR = BOUNDS.highResistanceR.def;
      }
      const thetaRaw = base.emfV / ((nextR + safeG) * safeK);
      if (thetaRaw > CONSTANTS.GALVANOMETER_RANGE_DIV.value || Math.round(thetaRaw) % 2 === 1) {
        const targetEven = Math.max(10, Math.min(24, 2 * Math.floor(Math.min(thetaRaw, 22) / 2)));
        const exactR = base.emfV / (targetEven * safeK) - safeG;
        nextR = sanitizeNumber(Math.max(CONSTANTS.MIN_SAFE_R_OHM.value, exactR), BOUNDS.highResistanceR);
      }
      return normalizeState({
        ...base,
        highResistanceR: nextR,
        k1Closed: 1,
        smallRFault: 0
      });
    }
    default:
      return base;
  }
}

export function computeRow(state) {
  const s = normalizeState(state);
  const G_true = CONSTANTS.DEFAULT_G_OHM.value;
  const k_true = CONSTANTS.DEFAULT_K_A_PER_DIV.value;
  const effectiveR = s.smallRFault ? Math.min(s.highResistanceR, 1000) : s.highResistanceR;

  const I_initial_A = s.k1Closed ? s.emfV / (effectiveR + G_true) : 0;
  const theta_initial_div = I_initial_A / k_true;

  const parallelGS = (G_true * s.shuntResistanceS) / (G_true + s.shuntResistanceS);
  const I_total_shunt_A = s.k1Closed ? s.emfV / (effectiveR + parallelGS) : 0;
  const I_galv_shunt_A = I_total_shunt_A * (s.shuntResistanceS / (G_true + s.shuntResistanceS));
  const theta_shunt_div = I_galv_shunt_A / k_true;

  const G_exp_ohm = effectiveR > s.shuntResistanceS
    ? (effectiveR * s.shuntResistanceS) / (effectiveR - s.shuntResistanceS)
    : Number.NaN;
  const denomK = (effectiveR + (Number.isFinite(G_exp_ohm) ? G_exp_ohm : G_true)) * theta_initial_div;
  const k_A_per_div = denomK > 0 ? s.emfV / denomK : Number.NaN;
  const k_uA_per_div = Number.isFinite(k_A_per_div) ? k_A_per_div * 1e6 : Number.NaN;
  const theta_half_div = theta_initial_div / 2;
  const inv_R_plus_G = 1e4 / (effectiveR + G_true);

  return {
    E_V: Number(s.emfV.toFixed(1)),
    R_ohm: Number(effectiveR.toFixed(0)),
    theta_div: Number(theta_initial_div.toFixed(2)),
    S_ohm: Number(s.shuntResistanceS.toFixed(0)),
    theta_shunt_div: Number(theta_shunt_div.toFixed(2)),
    theta_half_div: Number(theta_half_div.toFixed(2)),
    G_exp_ohm: Number.isFinite(G_exp_ohm) ? Number(G_exp_ohm.toFixed(2)) : null,
    k_uA_per_div: Number.isFinite(k_uA_per_div) ? Number(k_uA_per_div.toFixed(2)) : null,
    inv_R_plus_G: Number(inv_R_plus_G.toFixed(4)),
    I_initial_A,
    I_galv_shunt_A,
    I_active_A: s.k2Closed ? I_galv_shunt_A : I_initial_A
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const row = computeRow(s);
  const effectiveR = row.R_ohm;
  const G_true = CONSTANTS.DEFAULT_G_OHM.value;
  const rangeDiv = CONSTANTS.GALVANOMETER_RANGE_DIV.value;

  const activeTheta = s.k2Closed ? row.theta_shunt_div : row.theta_div;
  const pegged = activeTheta > rangeDiv;
  const deflectionDiv = clamp(activeTheta, -rangeDiv, rangeDiv);

  const faults = [];
  const advisories = [];

  const burnoutActive = s.k1Closed === 1 && (
    s.smallRFault === 1 ||
    effectiveR < CONSTANTS.MIN_SAFE_R_OHM.value ||
    row.I_initial_A > CONSTANTS.MAX_SAFE_CURRENT_A.value + 1e-9
  );
  if (burnoutActive) {
    faults.push({
      code: "high_resistance_R_too_small_burnout",
      severity: "critical",
      message: `High resistance R (${effectiveR} Ω) is too low — coil current ${(row.I_initial_A * 1e6).toFixed(0)} µA exceeds the 600 µA full-scale safe limit.`,
      hint: "Raise R above 4500 Ω before closing K₁ to protect the moving coil from burnout and needle pegging."
    });
  }

  const roundedTheta = Math.round(row.theta_div);
  const oddDeflection = s.k1Closed === 1 && !burnoutActive && row.theta_div >= 2 && (roundedTheta % 2 === 1);
  if (oddDeflection) {
    faults.push({
      code: "odd_initial_deflection_theta",
      severity: "warning",
      message: `Initial deflection θ = ${row.theta_div.toFixed(1)} div rounds to an odd mark (${roundedTheta} div), so θ/2 falls between ticks.`,
      hint: "Fine-tune R so θ lands cleanly on an even division (e.g. 20, 16, or 10 div) before closing shunt key K₂."
    });
  }

  if (s.k1Closed === 0) {
    advisories.push("Main plug key K₁ is open — no current passes through the galvanometer (close K₁ to take readings).");
  } else if (s.k2Closed === 1 && Math.abs(row.theta_shunt_div - row.theta_half_div) <= 0.4) {
    advisories.push(`Half-deflection achieved: θ/2 = ${row.theta_half_div.toFixed(1)} div (S = ${s.shuntResistanceS} Ω gives G ≈ ${row.G_exp_ohm?.toFixed(2)} Ω).`);
  } else if (s.k2Closed === 0 && !oddDeflection && !burnoutActive) {
    advisories.push(`Even initial deflection θ = ${row.theta_div.toFixed(1)} div ready. Close K₂ and tune S for ${row.theta_half_div.toFixed(1)} div.`);
  }

  const canLog = s.k1Closed === 1 && !burnoutActive && row.G_exp_ohm !== null;
  let logBlockReason = null;
  if (s.k1Closed === 0) {
    logBlockReason = "Close main plug key K₁ before logging a reading.";
  } else if (burnoutActive) {
    logBlockReason = "Raise high resistance R above 2500 Ω (clear burnout fault) before logging.";
  } else if (row.G_exp_ohm === null) {
    logBlockReason = "Ensure R > S so G = RS/(R − S) is well defined.";
  }

  const percentErrorG = row.G_exp_ohm !== null
    ? Math.abs(row.G_exp_ohm - G_true) / G_true * 100
    : null;

  return {
    effectiveR,
    I_initial_A: row.I_initial_A,
    I_active_A: row.I_active_A,
    theta_initial_div: row.theta_div,
    theta_shunt_div: row.theta_shunt_div,
    theta_half_div: row.theta_half_div,
    deflectionDiv: Number(deflectionDiv.toFixed(2)),
    pegged,
    burnoutActive,
    oddDeflection,
    G_exp_ohm: row.G_exp_ohm,
    G_true_ohm: G_true,
    k_uA_per_div: row.k_uA_per_div,
    percent_error_G: percentErrorG !== null ? Number(percentErrorG.toFixed(2)) : null,
    halfDeflectionLocked: s.k2Closed === 1 && Math.abs(row.theta_shunt_div - row.theta_half_div) <= 0.4,
    faults,
    advisories,
    canLog,
    logBlockReason
  };
}

export function captureReading(state) {
  const s = normalizeState(state);
  const d = evaluate(s);
  if (!d.canLog) return null;
  const row = computeRow(s);
  return {
    E_V: row.E_V,
    R_ohm: row.R_ohm,
    theta_div: row.theta_div,
    S_ohm: row.S_ohm,
    theta_half_div: row.theta_half_div,
    G_exp_ohm: row.G_exp_ohm,
    k_uA_per_div: row.k_uA_per_div,
    inv_R_plus_G: row.inv_R_plus_G
  };
}

function unwrapRow(entry) {
  if (!entry || typeof entry !== "object") return null;
  const candidate = entry.values && typeof entry.values === "object" ? entry.values : entry;
  const gVal = Number(candidate.G_exp_ohm);
  const kVal = Number(candidate.k_uA_per_div);
  if (!Number.isFinite(gVal) && !Number.isFinite(kVal)) return null;
  return {
    G_exp_ohm: Number.isFinite(gVal) ? gVal : null,
    k_uA_per_div: Number.isFinite(kVal) ? kVal : null
  };
}

export function summarize(readings) {
  const list = Array.isArray(readings) ? readings : (readings && typeof readings === "object" ? [readings] : []);
  const gValues = [];
  const kValues = [];
  for (const entry of list) {
    const row = unwrapRow(entry);
    if (!row) continue;
    if (row.G_exp_ohm !== null) gValues.push(row.G_exp_ohm);
    if (row.k_uA_per_div !== null) kValues.push(row.k_uA_per_div);
  }
  const G_true = CONSTANTS.DEFAULT_G_OHM.value;
  if (!gValues.length && !kValues.length) {
    return { items: [], values: {}, fit: { slope: null, intercept: null, r2: null } };
  }
  const meanG = gValues.length ? gValues.reduce((a, b) => a + b, 0) / gValues.length : null;
  const meanK = kValues.length ? kValues.reduce((a, b) => a + b, 0) / kValues.length : null;
  const pctErr = meanG !== null ? Math.abs(meanG - G_true) / G_true * 100 : null;
  const values = {
    trial_count: Math.max(gValues.length, kValues.length),
    G_exp_ohm: meanG !== null ? Number(meanG.toFixed(2)) : null,
    G_true_ohm: G_true,
    k_uA_per_div: meanK !== null ? Number(meanK.toFixed(2)) : null,
    percent_error_G: pctErr !== null ? Number(pctErr.toFixed(2)) : null
  };
  const items = [
    { key: "G_exp_ohm", label: "Mean galvanometer resistance G", value: values.G_exp_ohm, unit: "Ω" },
    { key: "G_true_ohm", label: "True coil resistance G_true", value: values.G_true_ohm, unit: "Ω" },
    { key: "k_uA_per_div", label: "Mean figure of merit k", value: values.k_uA_per_div, unit: "µA/div" },
    { key: "percent_error_G", label: "Error in G", value: values.percent_error_G, unit: "%" }
  ];
  return { items, values, fit: { slope: null, intercept: null, r2: null } };
}

export const simulationMeta = {
  id: "phy-12-galvanometer-half-deflection",
  class: 12,
  subject: "physics",
  usesSI: true
};
