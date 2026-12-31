/**
 * Pure ES6 physics simulation for Class 12 NCERT Conversion of Galvanometer
 * into Voltmeter & Ammeter (phy-12-galvanometer-conversion).
 * All internal quantities in SI units (Ω, V, A, m). Zero DOM side effects.
 */

export const CONSTANTS = {
  GALV_G_OHM: { value: 100, unit: "Ω", symbol: "G" },
  GALV_IG_A: { value: 0.001, unit: "A", symbol: "I_g" },
  GALV_SCALE_DIV: { value: 30, unit: "div", symbol: "θ_max" },
  WIRE_RHO_OHM_M: { value: 4.9e-7, unit: "Ω·m", symbol: "ρ" },
  WIRE_DIAMETER_M: { value: 0.0004, unit: "m", symbol: "d" }
};

export const WIRE_AREA_M2 = (Math.PI * CONSTANTS.WIRE_DIAMETER_M.value ** 2) / 4;
export const WIRE_OHM_PER_M = CONSTANTS.WIRE_RHO_OHM_M.value / WIRE_AREA_M2;

export const BOUNDS = {
  modeIndex: { min: 0, max: 1, step: 1, def: 0 },
  targetVoltageV: { min: 1.0, max: 10.0, step: 0.5, def: 3.0 },
  seriesBoxOhm: { min: 0, max: 10000, step: 50, def: 2900 },
  targetCurrentA: { min: 0.2, max: 2.0, step: 0.1, def: 0.5 },
  shuntLengthCm: { min: 1.0, max: 20.0, step: 0.1, def: 5.1 },
  appliedV: { min: 0.2, max: 5.0, step: 0.1, def: 1.5 }
};

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function snapToStep(value, step) {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return 0;
  const scaled = value / step;
  const rounded = scaled >= 0 ? Math.floor(scaled + 0.5) : -Math.floor(-scaled + 0.5);
  const precision = Math.max(0, Math.ceil(-Math.log10(step)) + 2);
  return Number((rounded * step).toFixed(precision));
}

function sanitizeNumber(value, spec) {
  const n = Number(value);
  if (!Number.isFinite(n)) return spec.def;
  return clamp(snapToStep(n, spec.step), spec.min, spec.max);
}

function normalizeFlag(val, fallback = 0) {
  if (val === undefined || val === null) return fallback;
  return val === true || val === 1 || val === "1" ? 1 : 0;
}

function normalizeState(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    modeIndex: Math.round(sanitizeNumber(src.modeIndex, BOUNDS.modeIndex)),
    targetVoltageV: sanitizeNumber(src.targetVoltageV, BOUNDS.targetVoltageV),
    seriesBoxOhm: sanitizeNumber(src.seriesBoxOhm, BOUNDS.seriesBoxOhm),
    targetCurrentA: sanitizeNumber(src.targetCurrentA, BOUNDS.targetCurrentA),
    shuntLengthCm: sanitizeNumber(src.shuntLengthCm, BOUNDS.shuntLengthCm),
    appliedV: sanitizeNumber(src.appliedV, BOUNDS.appliedV),
    missingMultiplierFault: normalizeFlag(src.missingMultiplierFault, 0),
    shuntFault: normalizeFlag(src.shuntFault, 0)
  };
}

export function createInitialState(overrides = {}) {
  return normalizeState(overrides);
}

export function computeRequiredRSeries(targetVoltageV) {
  return Math.max(0, targetVoltageV / CONSTANTS.GALV_IG_A.value - CONSTANTS.GALV_G_OHM.value);
}

export function computeRequiredShunt(targetCurrentA) {
  const Ig = CONSTANTS.GALV_IG_A.value;
  const G = CONSTANTS.GALV_G_OHM.value;
  const denom = Math.max(1e-6, targetCurrentA - Ig);
  return (Ig * G) / denom;
}

export function computeRequiredShuntLengthCm(targetCurrentA) {
  const sReq = computeRequiredShunt(targetCurrentA);
  return (sReq / WIRE_OHM_PER_M) * 100;
}

export function step(state, action = {}) {
  const base = state && typeof state === "object" ? normalizeState(state) : createInitialState();
  if (!action || typeof action !== "object") return base;

  switch (action.type) {
    case "reset":
      return createInitialState(action.overrides || {});
    case "set": {
      const { key, value } = action;
      if (Object.prototype.hasOwnProperty.call(BOUNDS, key)) {
        const next = { ...base, [key]: sanitizeNumber(value, BOUNDS[key]) };
        if (key === "targetVoltageV") {
          next.seriesBoxOhm = sanitizeNumber(computeRequiredRSeries(next.targetVoltageV), BOUNDS.seriesBoxOhm);
        } else if (key === "targetCurrentA") {
          next.shuntLengthCm = sanitizeNumber(computeRequiredShuntLengthCm(next.targetCurrentA), BOUNDS.shuntLengthCm);
        } else if (key === "seriesBoxOhm" && next.seriesBoxOhm > 500) {
          next.missingMultiplierFault = 0;
        }
        return normalizeState(next);
      }
      if (key === "missingMultiplierFault" || key === "shuntFault") {
        const flag = normalizeFlag(value, base[key]);
        const next = { ...base, [key]: flag };
        // Switching on the voltmeter series-multiplier fault in ammeter mode activates voltmeter mode
        // so the checkbox can never silently appear enabled as a no-op.
        if (key === "missingMultiplierFault" && flag === 1 && next.modeIndex !== 0) {
          next.modeIndex = 0;
        }
        return normalizeState(next);
      }
      return base;
    }
    case "toggle": {
      const { key } = action;
      if (key === "missingMultiplierFault" || key === "shuntFault") {
        const flag = base[key] ? 0 : 1;
        const next = { ...base, [key]: flag };
        if (key === "missingMultiplierFault" && flag === 1 && next.modeIndex !== 0) {
          next.modeIndex = 0;
        }
        return normalizeState(next);
      }
      return base;
    }
    case "appliedV-adjust": {
      const delta = Number(action.delta);
      if (!Number.isFinite(delta)) return base;
      return normalizeState({ ...base, appliedV: base.appliedV + delta });
    }
    case "resetFaults": {
      const next = {
        ...base,
        missingMultiplierFault: 0,
        shuntFault: 0,
        seriesBoxOhm: sanitizeNumber(computeRequiredRSeries(base.targetVoltageV), BOUNDS.seriesBoxOhm),
        shuntLengthCm: sanitizeNumber(computeRequiredShuntLengthCm(base.targetCurrentA), BOUNDS.shuntLengthCm),
        appliedV: Math.min(base.appliedV, base.modeIndex === 0 ? base.targetVoltageV : 3.0)
      };
      return normalizeState(next);
    }
    default:
      return base;
  }
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const G = CONSTANTS.GALV_G_OHM.value;
  const Ig = CONSTANTS.GALV_IG_A.value;
  const scaleMax = CONSTANTS.GALV_SCALE_DIV.value;

  const R_series_req_ohm = computeRequiredRSeries(s.targetVoltageV);
  const S_shunt_req_ohm = computeRequiredShunt(s.targetCurrentA);
  const L_shunt_req_cm = (S_shunt_req_ohm / WIRE_OHM_PER_M) * 100;

  const effSeriesBox = s.missingMultiplierFault ? 0 : s.seriesBoxOhm;
  const effShuntLenCm = s.shuntFault ? L_shunt_req_cm * 1.45 : s.shuntLengthCm;
  const S_actual_ohm = WIRE_OHM_PER_M * (effShuntLenCm / 100);

  let std_reading = 0;
  let conv_reading = 0;
  let I_galv_A = 0;
  let I_total_A = 0;
  let theta_raw = 0;

  if (s.modeIndex === 0) {
    // Voltmeter conversion mode
    std_reading = s.appliedV;
    I_galv_A = s.appliedV / (effSeriesBox + G);
    I_total_A = I_galv_A;
    theta_raw = (I_galv_A / Ig) * scaleMax;
    conv_reading = (Math.min(theta_raw, scaleMax) / scaleMax) * s.targetVoltageV;
  } else {
    // Ammeter conversion mode: fixed load resistor R_load = 10 Ω
    const R_load = 10;
    const R_ammeter = (G * S_actual_ohm) / (G + S_actual_ohm);
    I_total_A = s.appliedV / (R_load + R_ammeter);
    std_reading = I_total_A;
    I_galv_A = I_total_A * (S_actual_ohm / (G + S_actual_ohm));
    theta_raw = (I_galv_A / Ig) * scaleMax;
    conv_reading = (Math.min(theta_raw, scaleMax) / scaleMax) * s.targetCurrentA;
  }

  const pegged = theta_raw > scaleMax + 0.05;
  const theta_div = Number(clamp(theta_raw, 0, scaleMax).toFixed(2));
  const error_pct = std_reading > 1e-6 ? Math.abs(conv_reading - std_reading) / std_reading * 100 : 0;

  const faults = [];
  const advisories = [];

  const multiplierBurnout = s.modeIndex === 0 && (
    s.missingMultiplierFault === 1 ||
    effSeriesBox < R_series_req_ohm * 0.25 ||
    I_galv_A > Ig * 1.05
  );
  if (multiplierBurnout) {
    faults.push({
      code: "missing_series_multiplier_burnout",
      severity: "critical",
      message: `Series multiplier is too low (${Math.round(effSeriesBox)} Ω vs required ${Math.round(R_series_req_ohm)} Ω) — coil current ${(I_galv_A * 1000).toFixed(2)} mA exceeds 1.00 mA.`,
      hint: "Insert the calculated series resistance R_series = (V / I_g) − G to protect the galvanometer coil."
    });
  }

  const shuntErrFrac = Math.abs(S_actual_ohm - S_shunt_req_ohm) / Math.max(1e-6, S_shunt_req_ohm);
  const shuntMismatch = s.shuntFault === 1 || (s.modeIndex === 1 && shuntErrFrac > 0.15);
  if (shuntMismatch) {
    faults.push({
      code: "shunt_length_miscalculation",
      severity: "warning",
      message: `Shunt wire length ${effShuntLenCm.toFixed(1)} cm yields S = ${S_actual_ohm.toFixed(3)} Ω (required ${S_shunt_req_ohm.toFixed(3)} Ω, ${(shuntErrFrac * 100).toFixed(1)}% error).`,
      hint: `Set constantan wire length to L = ${L_shunt_req_cm.toFixed(2)} cm for accurate 0–${s.targetCurrentA.toFixed(1)} A scaling.`
    });
  }

  if (!faults.length) {
    if (s.modeIndex === 0) {
      advisories.push(`Voltmeter calibrated: R_series = ${Math.round(R_series_req_ohm)} Ω for 0–${s.targetVoltageV.toFixed(1)} V range.`);
    } else {
      advisories.push(`Ammeter calibrated: S = ${S_shunt_req_ohm.toFixed(4)} Ω (${L_shunt_req_cm.toFixed(2)} cm wire) for 0–${s.targetCurrentA.toFixed(1)} A range.`);
    }
  }

  const canLog = !multiplierBurnout;
  const logBlockReason = multiplierBurnout
    ? "Restore the series multiplier resistor R_series before logging a reading."
    : null;

  return {
    mode_index: s.modeIndex,
    mode_label: s.modeIndex === 0 ? "Voltmeter" : "Ammeter",
    R_series_req_ohm: Number(R_series_req_ohm.toFixed(1)),
    S_shunt_req_ohm: Number(S_shunt_req_ohm.toFixed(4)),
    S_actual_ohm: Number(S_actual_ohm.toFixed(4)),
    L_shunt_req_cm: Number(L_shunt_req_cm.toFixed(2)),
    effSeriesBox: Number(effSeriesBox.toFixed(0)),
    effShuntLenCm: Number(effShuntLenCm.toFixed(1)),
    std_reading: Number(std_reading.toFixed(3)),
    conv_reading: Number(conv_reading.toFixed(3)),
    I_galv_A,
    I_total_A,
    theta_div,
    pegged,
    error_pct: Number(error_pct.toFixed(2)),
    multiplierBurnout,
    shuntMismatch,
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
  return {
    mode_label: d.mode_label,
    std_reading: Number(d.std_reading.toFixed(2)),
    theta_div: Number(d.theta_div.toFixed(1)),
    conv_reading: Number(d.conv_reading.toFixed(2)),
    R_or_S_ohm: s.modeIndex === 0 ? Number(d.effSeriesBox.toFixed(1)) : Number(d.S_actual_ohm.toFixed(3)),
    error_pct: d.error_pct
  };
}

export function summarize(readings) {
  const list = Array.isArray(readings) ? readings : (readings && typeof readings === "object" ? [readings] : []);
  const rows = list
    .map((e) => (e && e.values && typeof e.values === "object" ? e.values : e))
    .filter((r) => r && typeof r === "object" && Number.isFinite(Number(r.error_pct)));
  if (!rows.length) {
    return { items: [], values: {}, fit: { slope: null, intercept: null, r2: null } };
  }
  const meanErr = rows.reduce((a, r) => a + Number(r.error_pct), 0) / rows.length;
  const rReq = computeRequiredRSeries(BOUNDS.targetVoltageV.def);
  const sReq = computeRequiredShunt(BOUNDS.targetCurrentA.def);
  const lReq = computeRequiredShuntLengthCm(BOUNDS.targetCurrentA.def);
  const values = {
    trial_count: rows.length,
    R_series_req_ohm: Number(rReq.toFixed(1)),
    S_shunt_req_ohm: Number(sReq.toFixed(4)),
    L_shunt_req_cm: Number(lReq.toFixed(2)),
    mean_abs_error_pct: Number(meanErr.toFixed(2))
  };
  const items = [
    { key: "R_series_req_ohm", label: "Required series R_series", value: values.R_series_req_ohm, unit: "Ω" },
    { key: "S_shunt_req_ohm", label: "Required shunt S_shunt", value: values.S_shunt_req_ohm, unit: "Ω" },
    { key: "L_shunt_req_cm", label: "Required shunt wire length", value: values.L_shunt_req_cm, unit: "cm" },
    { key: "mean_abs_error_pct", label: "Mean verification error", value: values.mean_abs_error_pct, unit: "%" }
  ];
  return { items, values, fit: { slope: null, intercept: null, r2: null } };
}

export const simulationMeta = {
  id: "phy-12-galvanometer-conversion",
  class: 12,
  subject: "physics",
  usesSI: true
};
