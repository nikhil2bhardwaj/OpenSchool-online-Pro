export const CONSTANTS = { R_BAR: 0.08314, T_K: 298.15, I_SUCROSE: 1 };

export const BOUNDS = {
  sucrose_molarity_m: { min: 0.1, max: 1.0, step: 0.1, default: 0.5 },
  boiled_potato_fault: { min: 0, max: 1, step: 1, default: 0 },
  isotonic_fault: { min: 0, max: 1, step: 1, default: 0 }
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
  return { sucrose_molarity_m: 0.5, boiled_potato_fault: 0, isotonic_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    sucrose_molarity_m: snapToStep(finiteOr(s.sucrose_molarity_m, base.sucrose_molarity_m), 0.1, 0.1, 1.0),
    boiled_potato_fault: s.boiled_potato_fault ? 1 : 0,
    isotonic_fault: s.isotonic_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const piBar = s.isotonic_fault ? 0 : CONSTANTS.I_SUCROSE * s.sucrose_molarity_m * CONSTANTS.R_BAR * CONSTANTS.T_K;
  const psiS = -piBar;
  const riseMm = s.boiled_potato_fault || s.isotonic_fault ? 0 : piBar * 2.1;
  const faults = [];
  if (s.boiled_potato_fault === 1) {
    faults.push({
      code: "boiled_potato_dead_membrane_no_osmosis",
      severity: "warning",
      message: "Boiling killed the living potato membranes so osmosis cannot proceed.",
      hint: "Use a fresh raw potato osmometer cup."
    });
  }
  if (s.isotonic_fault === 1) {
    faults.push({
      code: "equal_isotonic_concentration",
      severity: "warning",
      message: "Equal internal and external concentrations yield ΔΨ_w = 0 and no net water movement.",
      hint: "Place pure water outside and concentrated sucrose inside the cavity."
    });
  }
  const canLog = faults.length === 0;
  return {
    sucrose_molarity_m: round(s.sucrose_molarity_m, 1),
    osmotic_pressure_bar: round(piBar, 2),
    solute_potential_bar: round(psiS, 2),
    level_rise_mm: round(riseMm, 1),
    faults,
    advisories: faults.length ? [] : [`At M = ${s.sucrose_molarity_m.toFixed(1)} M sucrose (25 °C): Π = ${piBar.toFixed(2)} bar, Ψ_s = ${psiS.toFixed(2)} bar, rise ≈ ${riseMm.toFixed(1)} mm.`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, boiled_potato_fault: 0, isotonic_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "boiled_potato_fault" || action.key === "isotonic_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "molarity-adjust") return normalizeState({ ...s, sucrose_molarity_m: s.sucrose_molarity_m + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    sucrose_molarity_m: d.sucrose_molarity_m,
    osmotic_pressure_bar: d.osmotic_pressure_bar,
    solute_potential_bar: d.solute_potential_bar,
    level_rise_mm: d.level_rise_mm
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.osmotic_pressure_bar)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean Π", value: "—", unit: "bar" },
        { label: "Mean Ψ_s", value: "—", unit: "bar" }
      ],
      values: { osmotic_pressure_bar: null, solute_potential_bar: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanPi = rows.reduce((a, r) => a + Number(r.osmotic_pressure_bar), 0) / n;
  const meanPsi = rows.reduce((a, r) => a + Number(r.solute_potential_bar || 0), 0) / n;
  return {
    items: [
      { label: "Mean Π", value: meanPi.toFixed(2), unit: "bar" },
      { label: "Mean Ψ_s", value: meanPsi.toFixed(2), unit: "bar" }
    ],
    values: { osmotic_pressure_bar: round(meanPi, 2), solute_potential_bar: round(meanPsi, 2) },
    fit: null
  };
}
