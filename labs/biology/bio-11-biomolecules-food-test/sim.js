export const CONSTANTS = { BENEDICTS_MIN_TEMP_C: 80 };

export const ASSAYS = Object.freeze([
  { id: 0, biomolecule: "Starch", reagent: "Iodine (KI/I₂)", color: "Blue-black", nm: 460, token: "--accent-primary" },
  { id: 1, biomolecule: "Reducing Sugar", reagent: "Benedict's", color: "Brick red", nm: 640, token: "--accent-fault" },
  { id: 2, biomolecule: "Protein", reagent: "Biuret", color: "Violet", nm: 415, token: "--accent-amber" },
  { id: 3, biomolecule: "Lipid / Fat", reagent: "Sudan III", color: "Crimson red", nm: 620, token: "--accent-success" }
]);

export const BOUNDS = {
  assay_index: { min: 0, max: 3, step: 1, default: 1 },
  bath_temp_c: { min: 25, max: 100, step: 5, default: 90 },
  unheated_benedicts_fault: { min: 0, max: 1, step: 1, default: 0 },
  sucrose_confusion_fault: { min: 0, max: 1, step: 1, default: 0 }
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
  return { assay_index: 1, bath_temp_c: 90, unheated_benedicts_fault: 0, sucrose_confusion_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    assay_index: snapToStep(finiteOr(s.assay_index, base.assay_index), 1, 0, 3),
    bath_temp_c: snapToStep(finiteOr(s.bath_temp_c, base.bath_temp_c), 5, 25, 100),
    unheated_benedicts_fault: s.unheated_benedicts_fault ? 1 : 0,
    sucrose_confusion_fault: s.sucrose_confusion_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const a = ASSAYS[s.assay_index];
  const faults = [];
  if (s.unheated_benedicts_fault === 1) {
    faults.push({
      code: "unheated_benedicts_false_negative",
      severity: "warning",
      message: "Benedict's reagent remained unheated so Cu²⁺ did not reduce to brick-red Cu₂O.",
      hint: "Heat the tube in a boiling water bath (≥ 80 °C)."
    });
  }
  if (s.sucrose_confusion_fault === 1) {
    faults.push({
      code: "sucrose_non_reducing_confusion",
      severity: "warning",
      message: "Sucrose is a non-reducing disaccharide and stays blue with Benedict's unless hydrolysed.",
      hint: "Hydrolyse sucrose with dilute HCl and neutralise before testing."
    });
  }
  const clarity = faults.length ? 15 : 100;
  const effTemp = s.unheated_benedicts_fault ? 25 : s.bath_temp_c;
  const canLog = faults.length === 0;
  return {
    assay_index: a.id,
    biomolecule: a.biomolecule,
    reagent: a.reagent,
    color_label: faults.length ? "Blue (false negative)" : a.color,
    color_token: a.token,
    bath_temp_c: effTemp,
    indicator_nm: a.nm,
    confidence_pct: clarity,
    faults,
    advisories: faults.length ? [] : [`${a.biomolecule} + ${a.reagent} → ${a.color} (${a.nm} nm) at ${effTemp} °C.`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, unheated_benedicts_fault: 0, sucrose_confusion_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "unheated_benedicts_fault" || action.key === "sucrose_confusion_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "assay-adjust") return normalizeState({ ...s, assay_index: s.assay_index + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    assay_index: d.assay_index,
    bath_temp_c: d.bath_temp_c,
    indicator_nm: d.indicator_nm,
    confidence_pct: d.confidence_pct
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.indicator_nm)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean λ", value: "—", unit: "nm" },
        { label: "Mean clarity", value: "—", unit: "%" }
      ],
      values: { indicator_nm: null, confidence_pct: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanNm = rows.reduce((a, r) => a + Number(r.indicator_nm), 0) / n;
  const meanCl = rows.reduce((a, r) => a + Number(r.confidence_pct || 0), 0) / n;
  return {
    items: [
      { label: "Mean λ", value: meanNm.toFixed(0), unit: "nm" },
      { label: "Mean clarity", value: meanCl.toFixed(0), unit: "%" }
    ],
    values: { indicator_nm: Math.round(meanNm), confidence_pct: Math.round(meanCl) },
    fit: null
  };
}
