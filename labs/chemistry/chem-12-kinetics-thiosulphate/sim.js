export const CONSTANTS = {
  TOTAL_VOL_ML: 50.0,
  HCL_VOL_ML: 5.0,
  EA_J_MOL: 45000.0,
  R_J_MOL_K: 8.314,
  T_REF_K: 303.15,
  V_REF_ML: 30.0,
  TIME_REF_S: 40.0
};

export const BOUNDS = {
  thiosulphate_vol_ml: { min: 10.0, max: 45.0, step: 5.0, default: 30.0 },
  temp_c: { min: 20.0, max: 50.0, step: 5.0, default: 30.0 },
  cross_opacity_fault: { min: 0, max: 1, step: 1, default: 0 },
  unequal_volume_fault: { min: 0, max: 1, step: 1, default: 0 }
};

export function snapToStep(value, step, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  const c = Number.isFinite(min) && Number.isFinite(max) ? Math.max(min, Math.min(max, n)) : n;
  if (!Number.isFinite(step) || step <= 0) return c;
  const s = c / step;
  const r = s >= 0 ? Math.floor(s + 0.5 + 1e-12) : Math.ceil(s - 0.5 - 1e-12);
  const out = Number((r * step).toFixed(6));
  return Number.isFinite(min) && Number.isFinite(max) ? Math.max(min, Math.min(max, out)) : out;
}

const finiteOr = (v, f) => (Number.isFinite(Number(v)) ? Number(v) : f);
const round = (v, d = 2) => Number(v.toFixed(d));

export function createInitialState() {
  return {
    thiosulphate_vol_ml: 30.0,
    temp_c: 30.0,
    cross_opacity_fault: 0,
    unequal_volume_fault: 0
  };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    thiosulphate_vol_ml: snapToStep(finiteOr(s.thiosulphate_vol_ml, base.thiosulphate_vol_ml), 5.0, 10.0, 45.0),
    temp_c: snapToStep(finiteOr(s.temp_c, base.temp_c), 5.0, 20.0, 50.0),
    cross_opacity_fault: s.cross_opacity_fault ? 1 : 0,
    unequal_volume_fault: s.unequal_volume_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const waterVol = Math.max(0, CONSTANTS.TOTAL_VOL_ML - CONSTANTS.HCL_VOL_ML - s.thiosulphate_vol_ml);
  const tK = s.temp_c + 273.15;
  const arrhenius = Math.exp((-CONSTANTS.EA_J_MOL / CONSTANTS.R_J_MOL_K) * (1 / tK - 1 / CONSTANTS.T_REF_K));
  let timeS = CONSTANTS.TIME_REF_S / ((s.thiosulphate_vol_ml / CONSTANTS.V_REF_ML) * arrhenius);
  if (s.cross_opacity_fault === 1) timeS *= 1.32;
  if (s.unequal_volume_fault === 1) timeS *= 0.74;
  const rateInv = 1 / Math.max(0.5, timeS);
  const turbidity = Math.max(0.15, Math.min(0.95, 1.0 - timeS / 220));

  const faults = [];
  if (s.cross_opacity_fault === 1) {
    faults.push({
      code: "different_cross_mark_opacity",
      severity: "warning",
      message: "Altered cross mark opacity shifts the endpoint sulphur turbidity needed to obscure the X.",
      hint: "Keep the exact same paper tile and black cross mark for every trial."
    });
  }
  if (s.unequal_volume_fault === 1) {
    faults.push({
      code: "unequal_total_volume_dilution",
      severity: "warning",
      message: "Total volume was not topped up to 50.0 mL, invalidating concentration proportionality.",
      hint: "Add distilled water so V(Na₂S₂O₃) + V(H₂O) + 5.0 mL HCl = 50.0 mL."
    });
  }
  const canLog = faults.length === 0;
  return {
    thiosulphate_vol_ml: round(s.thiosulphate_vol_ml, 1),
    water_vol_ml: round(waterVol, 1),
    temp_c: round(s.temp_c, 0),
    time_s: round(timeS, 1),
    rate_inv_s: round(rateInv, 4),
    turbidity: round(turbidity, 2),
    faults,
    advisories: faults.length ? [] : [`Total volume = 50.0 mL (${s.thiosulphate_vol_ml.toFixed(1)} + ${waterVol.toFixed(1)} + 5.0 mL HCl) · Rate = ${rateInv.toFixed(4)} s⁻¹.`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, cross_opacity_fault: 0, unequal_volume_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "cross_opacity_fault" || action.key === "unequal_volume_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "vol-adjust") return normalizeState({ ...s, thiosulphate_vol_ml: s.thiosulphate_vol_ml + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    thiosulphate_vol_ml: d.thiosulphate_vol_ml,
    water_vol_ml: d.water_vol_ml,
    temp_c: d.temp_c,
    time_s: d.time_s,
    rate_inv_s: d.rate_inv_s
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.rate_inv_s)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean time t", value: "—", unit: "s" },
        { label: "Mean rate 1/t", value: "—", unit: "s⁻¹" }
      ],
      values: { time_s: null, rate_inv_s: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanT = rows.reduce((a, r) => a + Number(r.time_s || 0), 0) / n;
  const meanR = rows.reduce((a, r) => a + Number(r.rate_inv_s), 0) / n;
  return {
    items: [
      { label: "Mean time t", value: meanT.toFixed(1), unit: "s" },
      { label: "Mean rate 1/t", value: meanR.toFixed(4), unit: "s⁻¹" }
    ],
    values: { time_s: round(meanT, 1), rate_inv_s: round(meanR, 4) },
    fit: null
  };
}
