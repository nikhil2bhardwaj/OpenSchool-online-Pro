export const CONSTANTS = {
  KC_298K: 138.0,
  DELTA_H_J_MOL: -28000.0,
  R_J_MOL_K: 8.314,
  T0_K: 298.15,
  EPSILON_L: 400.0
};

export const BOUNDS = {
  fe3_conc_mm: { min: 1.0, max: 10.0, step: 0.5, default: 4.0 },
  scn_conc_mm: { min: 1.0, max: 10.0, step: 0.5, default: 4.0 },
  temp_c: { min: 15.0, max: 45.0, step: 5.0, default: 25.0 },
  control_tube_altered_fault: { min: 0, max: 1, step: 1, default: 0 }
};

export function snapToStep(value, step, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  const c = Number.isFinite(min) && Number.isFinite(max) ? Math.max(min, Math.min(max, n)) : n;
  if (!Number.isFinite(step) || step <= 0) return c;
  const s = c / step;
  const r = s >= 0 ? Math.floor(s + 0.5) : Math.ceil(s - 0.5);
  const out = Number((r * step).toFixed(6));
  return Number.isFinite(min) && Number.isFinite(max) ? Math.max(min, Math.min(max, out)) : out;
}

const finiteOr = (v, f) => (Number.isFinite(Number(v)) ? Number(v) : f);
const round = (v, d = 2) => Number(v.toFixed(d));

export function createInitialState() {
  return {
    fe3_conc_mm: 4.0,
    scn_conc_mm: 4.0,
    temp_c: 25.0,
    control_tube_altered_fault: 0
  };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    fe3_conc_mm: snapToStep(finiteOr(s.fe3_conc_mm, base.fe3_conc_mm), 0.5, 1.0, 10.0),
    scn_conc_mm: snapToStep(finiteOr(s.scn_conc_mm, base.scn_conc_mm), 0.5, 1.0, 10.0),
    temp_c: snapToStep(finiteOr(s.temp_c, base.temp_c), 5.0, 15.0, 45.0),
    control_tube_altered_fault: s.control_tube_altered_fault ? 1 : 0
  };
}

function kcAtTemp(tempC) {
  const tK = tempC + 273.15;
  return CONSTANTS.KC_298K * Math.exp((-CONSTANTS.DELTA_H_J_MOL / CONSTANTS.R_J_MOL_K) * (1 / tK - 1 / CONSTANTS.T0_K));
}

function solveComplexM(aM, bM, kc) {
  const B = kc * (aM + bM) + 1;
  const disc = Math.max(0, B * B - 4 * kc * kc * aM * bM);
  return Math.min(aM, bM, (B - Math.sqrt(disc)) / (2 * kc));
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const kc = kcAtTemp(s.temp_c);
  const aM = s.fe3_conc_mm * 1e-3;
  const bM = s.scn_conc_mm * 1e-3;
  const xM = solveComplexM(aM, bM, kc);
  const refXM = solveComplexM(4.0e-3, 4.0e-3, CONSTANTS.KC_298K);
  const complexMm = xM * 1e3;
  const refMm = refXM * 1e3;
  const absorbance = CONSTANTS.EPSILON_L * xM;
  const shiftDirection = complexMm > refMm + 0.05 ? "Right (deeper red)" : (complexMm < refMm - 0.05 ? "Left (paler)" : "Baseline");

  const faults = [];
  if (s.control_tube_altered_fault === 1) {
    faults.push({
      code: "reference_control_tube_altered",
      severity: "warning",
      message: "The reference control tube was disturbed, invalidating visual comparison of colour intensity.",
      hint: "Restore the control tube to unaltered 4.0 mM Fe³⁺ / 4.0 mM SCN⁻ at 25 °C."
    });
  }

  const canLog = faults.length === 0;
  return {
    fe3_conc_mm: round(s.fe3_conc_mm, 1),
    scn_conc_mm: round(s.scn_conc_mm, 1),
    temp_c: round(s.temp_c, 0),
    kc_m_inv: round(kc, 1),
    complex_conc_mm: round(complexMm, 2),
    ref_complex_mm: round(refMm, 2),
    absorbance: round(absorbance, 3),
    shift_direction: shiftDirection,
    faults,
    advisories: faults.length ? [] : [`Shift: ${shiftDirection} · [Fe(SCN)]²⁺ = ${complexMm.toFixed(2)} mM (Kc = ${kc.toFixed(1)} M⁻¹).`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, control_tube_altered_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && action.key === "control_tube_altered_fault") {
    return normalizeState({ ...s, control_tube_altered_fault: s.control_tube_altered_fault ? 0 : 1 });
  }
  if (action.type === "fe3-adjust") {
    return normalizeState({ ...s, fe3_conc_mm: s.fe3_conc_mm + finiteOr(action.delta, 0) });
  }
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    fe3_conc_mm: d.fe3_conc_mm,
    scn_conc_mm: d.scn_conc_mm,
    temp_c: d.temp_c,
    kc_m_inv: d.kc_m_inv,
    complex_conc_mm: d.complex_conc_mm,
    absorbance: d.absorbance
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.complex_conc_mm)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean [Fe(SCN)]²⁺", value: "—", unit: "mM" },
        { label: "Mean Kc", value: "—", unit: "M⁻¹" }
      ],
      values: { complex_conc_mm: null, kc_m_inv: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanX = rows.reduce((a, r) => a + Number(r.complex_conc_mm), 0) / n;
  const meanK = rows.reduce((a, r) => a + Number(r.kc_m_inv || 0), 0) / n;
  return {
    items: [
      { label: "Mean [Fe(SCN)]²⁺", value: meanX.toFixed(2), unit: "mM" },
      { label: "Mean Kc", value: meanK.toFixed(1), unit: "M⁻¹" }
    ],
    values: { complex_conc_mm: round(meanX, 2), kc_m_inv: round(meanK, 1) },
    fit: null
  };
}
