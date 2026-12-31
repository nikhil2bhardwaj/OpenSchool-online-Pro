export const CONSTANTS = { STANDARD_TEMP_K: 298.15 };

export const SALTS = Object.freeze([
  { id: 0, formula: "(NH₄)₂CO₃", cation: "NH₄⁺", anion: "CO₃²⁻", group: 0, logKsp: -5.3, flame: "Colourless", flameNm: 420, ppt: "Effervescence CO₂; Nessler brown", colorToken: "--accent-primary" },
  { id: 1, formula: "PbCl₂", cation: "Pb²⁺", anion: "Cl⁻", group: 1, logKsp: -4.8, flame: "Pale blue", flameNm: 470, ppt: "White PbCl₂ (dil. HCl); KI yellow", colorToken: "--accent-amber" },
  { id: 2, formula: "CuSO₄", cation: "Cu²⁺", anion: "SO₄²⁻", group: 2, logKsp: -35.2, flame: "Bluish-green", flameNm: 515, ppt: "Black CuS (H₂S/HCl); white BaSO₄", colorToken: "--accent-primary" },
  { id: 3, formula: "FeCl₃", cation: "Fe³⁺", anion: "Cl⁻", group: 3, logKsp: -37.4, flame: "Yellow-brown", flameNm: 560, ppt: "Red-brown Fe(OH)₃ (NH₄Cl/NH₄OH)", colorToken: "--accent-fault" },
  { id: 4, formula: "ZnSO₄", cation: "Zn²⁺", anion: "SO₄²⁻", group: 4, logKsp: -23.8, flame: "None", flameNm: 400, ppt: "Dirty-white ZnS (basic H₂S)", colorToken: "--accent-success" },
  { id: 5, formula: "Ca(NO₃)₂", cation: "Ca²⁺", anion: "NO₃⁻", group: 5, logKsp: -8.3, flame: "Brick red", flameNm: 620, ppt: "White CaCO₃; brown-ring NO₃⁻", colorToken: "--accent-amber" }
]);

export const BOUNDS = {
  salt_index: { min: 0, max: 5, step: 1, default: 2 },
  skip_group_fault: { min: 0, max: 1, step: 1, default: 0 },
  excess_nh4oh_fault: { min: 0, max: 1, step: 1, default: 0 },
  dirty_wire_fault: { min: 0, max: 1, step: 1, default: 0 }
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
const round = (v, d = 1) => Number(v.toFixed(d));

export function createInitialState() {
  return { salt_index: 2, skip_group_fault: 0, excess_nh4oh_fault: 0, dirty_wire_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    salt_index: snapToStep(finiteOr(s.salt_index, base.salt_index), 1, 0, 5),
    skip_group_fault: s.skip_group_fault ? 1 : 0,
    excess_nh4oh_fault: s.excess_nh4oh_fault ? 1 : 0,
    dirty_wire_fault: s.dirty_wire_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const salt = SALTS[s.salt_index];
  const faults = [];
  if (s.skip_group_fault === 1) {
    faults.push({
      code: "skipped_group_order_false_precipitate",
      severity: "warning",
      message: "Skipping earlier group precipitation creates interfering false precipitates.",
      hint: "Proceed strictly Group 0 → I → II → III → IV → V."
    });
  }
  if (s.excess_nh4oh_fault === 1) {
    faults.push({
      code: "excess_nh4oh_dissolves_zn_cu",
      severity: "warning",
      message: "Excess NH₄OH redissolves Cu(OH)₂ / Zn(OH)₂ into soluble ammine complexes.",
      hint: "Add NH₄OH dropwise until faint ammonia smell persists."
    });
  }
  if (s.dirty_wire_fault === 1) {
    faults.push({
      code: "dirty_platinum_wire_sodium_masking",
      severity: "warning",
      message: "Trace Na⁺ contamination yields a golden-yellow flame (589 nm) masking the salt colour.",
      hint: "Clean the platinum wire in conc. HCl and burn clear before dipping into salt paste."
    });
  }
  const canLog = faults.length === 0;
  return {
    salt_index: salt.id,
    salt_formula: salt.formula,
    cation: salt.cation,
    anion: salt.anion,
    group_number: salt.group,
    log_ksp: salt.logKsp,
    flame_label: s.dirty_wire_fault ? "Na⁺ Yellow (masked)" : salt.flame,
    flame_nm: s.dirty_wire_fault ? 589 : salt.flameNm,
    precipitate: salt.ppt,
    color_token: salt.colorToken,
    faults,
    advisories: faults.length ? [] : [`${salt.formula}: Group ${salt.group} cation (${salt.cation}), anion ${salt.anion} · ${salt.ppt}.`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, skip_group_fault: 0, excess_nh4oh_fault: 0, dirty_wire_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "skip_group_fault" || action.key === "excess_nh4oh_fault" || action.key === "dirty_wire_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "salt-adjust") return normalizeState({ ...s, salt_index: s.salt_index + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return { salt_index: d.salt_index, group_number: d.group_number, log_ksp: d.log_ksp, flame_nm: d.flame_nm };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.log_ksp)));
  if (!rows.length) {
    return {
      items: [
        { label: "Salts tested", value: "0", unit: "count" },
        { label: "Mean log₁₀(K_sp)", value: "—", unit: "idx" }
      ],
      values: { count: 0, log_ksp: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanK = rows.reduce((a, r) => a + Number(r.log_ksp), 0) / n;
  return {
    items: [
      { label: "Salts tested", value: String(n), unit: "count" },
      { label: "Mean log₁₀(K_sp)", value: meanK.toFixed(1), unit: "idx" }
    ],
    values: { count: n, log_ksp: round(meanK, 1) },
    fit: null
  };
}
