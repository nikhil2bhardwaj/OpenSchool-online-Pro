export const CONSTANTS = {
  WATER_MASS_G: 100.0,
  SPECIFIC_HEAT_J_G_C: 4.184,
  CALORIMETER_W_J_C: 20.0,
  INITIAL_TEMP_C: 25.0
};

export const SYSTEMS = Object.freeze([
  { id: 0, name: "CuSO₄ (anhyd.)", molarMass: 159.61, dhKjMol: -66.5, type: "Exothermic", colorToken: "--accent-primary" },
  { id: 1, name: "KNO₃ (dissol.)", molarMass: 101.1, dhKjMol: 34.9, type: "Endothermic", colorToken: "--accent-negative" },
  { id: 2, name: "HCl + NaOH", molarMass: 0, dhKjMol: -57.3, type: "Neutralization", colorToken: "--accent-amber" }
]);

export const BOUNDS = {
  sample_index: { min: 0, max: 2, step: 1, default: 0 },
  mass_solute_g: { min: 2.0, max: 8.0, step: 0.5, default: 4.0 },
  open_lid_fault: { min: 0, max: 1, step: 1, default: 0 },
  forgot_w_fault: { min: 0, max: 1, step: 1, default: 0 }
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
  return { sample_index: 0, mass_solute_g: 4.0, open_lid_fault: 0, forgot_w_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    sample_index: snapToStep(finiteOr(s.sample_index, base.sample_index), 1, 0, 2),
    mass_solute_g: snapToStep(finiteOr(s.mass_solute_g, base.mass_solute_g), 0.5, 2.0, 8.0),
    open_lid_fault: s.open_lid_fault ? 1 : 0,
    forgot_w_fault: s.forgot_w_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const sys = SYSTEMS[s.sample_index];
  const moles = sys.id === 2 ? 0.05 : s.mass_solute_g / sys.molarMass;
  const trueQ = -sys.dhKjMol * 1000 * moles;
  const cTrue = CONSTANTS.WATER_MASS_G * CONSTANTS.SPECIFIC_HEAT_J_G_C + CONSTANTS.CALORIMETER_W_J_C;
  let dT = trueQ / cTrue;
  if (s.open_lid_fault === 1) dT *= 0.72;
  const cUsed = s.forgot_w_fault === 1 ? CONSTANTS.WATER_MASS_G * CONSTANTS.SPECIFIC_HEAT_J_G_C : cTrue;
  const qMeasured = cUsed * dT;
  const dhMeasured = -(qMeasured / 1000) / Math.max(moles, 1e-6);

  const faults = [];
  if (s.open_lid_fault === 1) {
    faults.push({
      code: "heat_loss_open_lid",
      severity: "warning",
      message: "Open calorimeter lid loses ~28% heat to surroundings, reducing measured |ΔT|.",
      hint: "Seal the insulated lid immediately after adding solute and read peak temperature."
    });
  }
  if (s.forgot_w_fault === 1) {
    faults.push({
      code: "forgot_calorimeter_water_equivalent",
      severity: "warning",
      message: "Omitting calorimeter water equivalent W (20.0 J/°C) underestimates |q| and |ΔH|.",
      hint: "Use q = (m·c + W)·ΔT with W included."
    });
  }

  const canLog = faults.length === 0;
  return {
    sample_index: sys.id,
    sample_name: sys.name,
    system_type: sys.type,
    color_token: sys.colorToken,
    mass_solute_g: round(s.mass_solute_g, 1),
    delta_t_c: round(dT, 2),
    final_temp_c: round(CONSTANTS.INITIAL_TEMP_C + dT, 2),
    heat_q_j: round(qMeasured, 0),
    enthalpy_kj_mol: round(dhMeasured, 1),
    faults,
    advisories: faults.length ? [] : [`${sys.name}: ΔT = ${dT >= 0 ? "+" : ""}${dT.toFixed(2)} °C · ΔH = ${dhMeasured.toFixed(1)} kJ/mol.`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, open_lid_fault: 0, forgot_w_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "open_lid_fault" || action.key === "forgot_w_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "mass-adjust") return normalizeState({ ...s, mass_solute_g: s.mass_solute_g + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    sample_index: d.sample_index,
    mass_solute_g: d.mass_solute_g,
    delta_t_c: d.delta_t_c,
    heat_q_j: d.heat_q_j,
    enthalpy_kj_mol: d.enthalpy_kj_mol
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.enthalpy_kj_mol)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean ΔT", value: "—", unit: "°C" },
        { label: "Mean ΔH", value: "—", unit: "kJ/mol" }
      ],
      values: { delta_t_c: null, enthalpy_kj_mol: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanDt = rows.reduce((a, r) => a + Number(r.delta_t_c || 0), 0) / n;
  const meanDh = rows.reduce((a, r) => a + Number(r.enthalpy_kj_mol), 0) / n;
  return {
    items: [
      { label: "Mean ΔT", value: meanDt.toFixed(2), unit: "°C" },
      { label: "Mean ΔH", value: meanDh.toFixed(1), unit: "kJ/mol" }
    ],
    values: { delta_t_c: round(meanDt, 2), enthalpy_kj_mol: round(meanDh, 1) },
    fit: null
  };
}
