export const CONSTANTS = { EYEPIECE_X: 10, BASE_FIELD_AT_10X_UM: 1800 };

export const SPECIMENS = Object.freeze([
  { id: 0, name: "Onion Peel (Plant)", stain: "Safranin", shape: "Rectangular + rigid cell wall", colorToken: "--accent-fault" },
  { id: 1, name: "Cheek Cells (Animal)", stain: "Methylene blue", shape: "Irregular polygonal, no wall", colorToken: "--accent-primary" }
]);

export const BOUNDS = {
  objective_x: { min: 4, max: 40, step: 1, default: 10 },
  specimen_index: { min: 0, max: 1, step: 1, default: 0 },
  folded_peel_fault: { min: 0, max: 1, step: 1, default: 0 },
  wrong_stain_fault: { min: 0, max: 1, step: 1, default: 0 },
  air_bubble_fault: { min: 0, max: 1, step: 1, default: 0 }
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

export function createInitialState() {
  return { objective_x: 10, specimen_index: 0, folded_peel_fault: 0, wrong_stain_fault: 0, air_bubble_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    objective_x: snapToStep(finiteOr(s.objective_x, base.objective_x), 1, 4, 40),
    specimen_index: snapToStep(finiteOr(s.specimen_index, base.specimen_index), 1, 0, 1),
    folded_peel_fault: s.folded_peel_fault ? 1 : 0,
    wrong_stain_fault: s.wrong_stain_fault ? 1 : 0,
    air_bubble_fault: s.air_bubble_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const sp = SPECIMENS[s.specimen_index];
  const totalMag = CONSTANTS.EYEPIECE_X * s.objective_x;
  const fieldUm = Math.round((CONSTANTS.BASE_FIELD_AT_10X_UM * 10) / s.objective_x);
  const faults = [];
  if (s.folded_peel_fault === 1) {
    faults.push({
      code: "folded_epidermal_peel",
      severity: "warning",
      message: "Overlapping cell layers from a folded peel blur cell walls and nuclei.",
      hint: "Spread the peel completely flat with a brush before mounting."
    });
  }
  if (s.wrong_stain_fault === 1) {
    faults.push({
      code: "wrong_stain_safranin_vs_methylene_blue",
      severity: "warning",
      message: `Incorrect stain applied to ${sp.name}.`,
      hint: `Use ${sp.stain} for crisp contrast on ${sp.name}.`
    });
  }
  if (s.air_bubble_fault === 1) {
    faults.push({
      code: "air_bubble_artifact_coverslip",
      severity: "warning",
      message: "Dark-rimmed air bubbles trapped under the coverslip obscure the specimen.",
      hint: "Lower the coverslip slowly at a 45° angle with a mounting needle."
    });
  }
  const canLog = faults.length === 0;
  return {
    specimen_index: sp.id,
    specimen_name: sp.name,
    stain_name: sp.stain,
    shape_note: sp.shape,
    color_token: sp.colorToken,
    eyepiece_x: CONSTANTS.EYEPIECE_X,
    objective_x: s.objective_x,
    total_magnification_x: totalMag,
    field_diameter_um: fieldUm,
    faults,
    advisories: faults.length ? [] : [`${sp.name} stained with ${sp.stain}: ${totalMag}× total (${CONSTANTS.EYEPIECE_X}× × ${s.objective_x}×), field Ø ≈ ${fieldUm} µm.`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") {
    return normalizeState({ ...s, folded_peel_fault: 0, wrong_stain_fault: 0, air_bubble_fault: 0 });
  }
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "folded_peel_fault" || action.key === "wrong_stain_fault" || action.key === "air_bubble_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "objective-adjust") return normalizeState({ ...s, objective_x: s.objective_x + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    specimen_index: d.specimen_index,
    objective_x: d.objective_x,
    total_magnification_x: d.total_magnification_x,
    field_diameter_um: d.field_diameter_um
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.total_magnification_x)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean mag", value: "—", unit: "×" },
        { label: "Mean field Ø", value: "—", unit: "µm" }
      ],
      values: { total_magnification_x: null, field_diameter_um: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanMag = rows.reduce((a, r) => a + Number(r.total_magnification_x), 0) / n;
  const meanField = rows.reduce((a, r) => a + Number(r.field_diameter_um || 0), 0) / n;
  return {
    items: [
      { label: "Mean mag", value: meanMag.toFixed(0), unit: "×" },
      { label: "Mean field Ø", value: meanField.toFixed(0), unit: "µm" }
    ],
    values: { total_magnification_x: Math.round(meanMag), field_diameter_um: Math.round(meanField) },
    fit: null
  };
}
