export const CONSTANTS = { AMBIENT_TEMP_C: 25.0 };

export const REACTIONS = Object.freeze([
  { id: 0, type: "Combination", eq: "CaO + H₂O → Ca(OH)₂", deltaT: 12.5, obs: "Vigorous hissing, milky slaked lime, strongly exothermic", colorToken: "--accent-amber" },
  { id: 1, type: "Decomposition", eq: "2FeSO₄ → Fe₂O₃ + SO₂ + SO₃", deltaT: -4.0, obs: "Green crystals → reddish-brown Fe₂O₃ + pungent gas", colorToken: "--accent-fault" },
  { id: 2, type: "Displacement", eq: "Fe + CuSO₄ → FeSO₄ + Cu", deltaT: 5.2, obs: "Blue fades to pale green; brown Cu deposits on nail", colorToken: "--accent-success" },
  { id: 3, type: "Double Displacement", eq: "Na₂SO₄ + BaCl₂ → BaSO₄↓ + 2NaCl", deltaT: 1.8, obs: "Instant insoluble white BaSO₄ precipitate forms", colorToken: "--accent-primary" }
]);

export const BOUNDS = {
  reaction_index: { min: 0, max: 3, step: 1, default: 2 },
  oxidized_nail_fault: { min: 0, max: 1, step: 1, default: 0 },
  overheat_so2_fault: { min: 0, max: 1, step: 1, default: 0 }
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
const round = (v, d = 1) => Number(v.toFixed(d));

export function createInitialState() {
  return { reaction_index: 2, oxidized_nail_fault: 0, overheat_so2_fault: 0 };
}
function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    reaction_index: snapToStep(finiteOr(s.reaction_index, base.reaction_index), 1, 0, 3),
    oxidized_nail_fault: s.oxidized_nail_fault ? 1 : 0,
    overheat_so2_fault: s.overheat_so2_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const rxn = REACTIONS[s.reaction_index];
  const faults = [];
  let conv = 94;
  let dT = rxn.deltaT;
  if (s.oxidized_nail_fault === 1) {
    conv = 22;
    dT = rxn.deltaT * 0.25;
    faults.push({
      code: "oxidized_iron_nail_slow_displacement",
      severity: "warning",
      message: "Rusted oxide layer slows Fe contact with CuSO₄ — conversion drops to 22%.",
      hint: "Polish the iron nail cleanly with sandpaper before immersing."
    });
  }
  if (s.overheat_so2_fault === 1) {
    dT = Math.abs(rxn.deltaT) + 18.0;
    faults.push({
      code: "overheating_feso4_so2_warning",
      severity: "warning",
      message: "Overheating FeSO₄ emits choking SO₂/SO₃ fumes — point tube away from students.",
      hint: "Lower burner flame and perform thermal decomposition under ventilation."
    });
  }
  const finalT = CONSTANTS.AMBIENT_TEMP_C + dT;
  const canLog = faults.length === 0;
  return {
    reaction_index: rxn.id,
    reaction_type: rxn.type,
    equation: rxn.eq,
    observation: rxn.obs,
    color_token: rxn.colorToken,
    delta_t_c: round(dT, 1),
    final_temp_c: round(finalT, 1),
    progress_pct: conv,
    faults,
    advisories: faults.length ? [] : [`${rxn.type}: ${rxn.eq} (ΔT = ${dT >= 0 ? "+" : ""}${round(dT, 1).toFixed(1)} °C).`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, oxidized_nail_fault: 0, overheat_so2_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "oxidized_nail_fault" || action.key === "overheat_so2_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "rxn-adjust") return normalizeState({ ...s, reaction_index: s.reaction_index + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return { reaction_index: d.reaction_index, delta_t_c: d.delta_t_c, final_temp_c: d.final_temp_c, progress_pct: d.progress_pct };
}

function unwrapRow(r) { return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null; }
export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.delta_t_c)));
  if (!rows.length) return { items: [{ label: "Mean ΔT", value: "—", unit: "°C" }, { label: "Mean conversion", value: "—", unit: "%" }], values: { delta_t_c: null, progress_pct: null }, fit: null };
  const n = rows.length;
  const meanDt = rows.reduce((a, r) => a + Number(r.delta_t_c), 0) / n;
  const meanP = rows.reduce((a, r) => a + Number(r.progress_pct || 0), 0) / n;
  return {
    items: [{ label: "Mean ΔT", value: meanDt.toFixed(1), unit: "°C" }, { label: "Mean conversion", value: meanP.toFixed(0), unit: "%" }],
    values: { delta_t_c: round(meanDt, 1), progress_pct: round(meanP, 0) },
    fit: null
  };
}
