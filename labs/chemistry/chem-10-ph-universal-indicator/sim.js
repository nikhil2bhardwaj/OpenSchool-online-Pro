export const CONSTANTS = { KW_298K: 1e-14, NEUTRAL_PH: 7.0 };

export const PH_SAMPLES = Object.freeze([
  { id: 0, name: "Dilute HCl", truePh: 1.0, nature: "Strong Acid", colorToken: "--accent-fault" },
  { id: 1, name: "Lemon Juice", truePh: 2.3, nature: "Weak Acid", colorToken: "--accent-amber" },
  { id: 2, name: "Ethanoic Acid", truePh: 3.0, nature: "Weak Acid", colorToken: "--accent-amber" },
  { id: 3, name: "Distilled Water", truePh: 7.0, nature: "Neutral", colorToken: "--accent-success" },
  { id: 4, name: "NaHCO₃ Soln", truePh: 8.5, nature: "Weak Base", colorToken: "--accent-primary" },
  { id: 5, name: "Dilute NaOH", truePh: 13.0, nature: "Strong Base", colorToken: "--accent-primary" }
]);

export const BOUNDS = {
  sample_index: { min: 0, max: 5, step: 1, default: 1 },
  contaminated_dropper: { min: 0, max: 1, step: 1, default: 0 },
  dry_hcl_fault: { min: 0, max: 1, step: 1, default: 0 }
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
  return { sample_index: 1, contaminated_dropper: 0, dry_hcl_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    sample_index: snapToStep(finiteOr(s.sample_index, base.sample_index), 1, 0, 5),
    contaminated_dropper: s.contaminated_dropper ? 1 : 0,
    dry_hcl_fault: s.dry_hcl_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const sample = PH_SAMPLES[s.sample_index];
  let ph = sample.truePh;
  const faults = [];
  if (s.contaminated_dropper === 1) {
    ph = sample.truePh + (7.0 - sample.truePh) * 0.45;
    faults.push({
      code: "contaminated_dropper_cross_neutralization",
      severity: "warning",
      message: `Unwashed dropper shifted ${sample.name} pH from ${sample.truePh.toFixed(1)} toward neutral (${round(ph, 1).toFixed(1)}).`,
      hint: "Rinse the dropper with distilled water before testing each sample."
    });
  }
  if (s.dry_hcl_fault === 1) {
    ph = 7.0;
    faults.push({
      code: "dry_solid_hcl_no_ionization",
      severity: "warning",
      message: "Dry HCl does not ionize without water — pH strip stays unchanged near 7.0.",
      hint: "Use moist pH paper or aqueous solution so H₃O⁺ ions form."
    });
  }
  const rPh = round(ph, 1);
  const poh = round(14.0 - rPh, 1);
  const canLog = faults.length === 0;
  return {
    sample_index: sample.id,
    sample_name: sample.name,
    sample_nature: sample.nature,
    true_ph: sample.truePh,
    ph: rPh,
    poh,
    h_conc_log: round(-rPh, 1),
    ph_sum: round(rPh + poh, 1),
    color_token: sample.colorToken,
    faults,
    advisories: faults.length ? [] : [`${sample.name}: ${sample.nature} (pH = ${rPh.toFixed(1)}, pOH = ${poh.toFixed(1)}).`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, contaminated_dropper: 0, dry_hcl_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "contaminated_dropper" || action.key === "dry_hcl_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "sample-adjust") {
    return normalizeState({ ...s, sample_index: s.sample_index + finiteOr(action.delta, 0) });
  }
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return { sample_index: d.sample_index, ph: d.ph, poh: d.poh, h_conc_log: d.h_conc_log, ph_sum: d.ph_sum };
}

function unwrapRow(r) {
  if (!r || typeof r !== "object") return null;
  return r.values && typeof r.values === "object" ? r.values : r;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.ph)));
  if (!rows.length) {
    return {
      items: [{ label: "Mean pH", value: "—", unit: "pH" }, { label: "Mean pOH", value: "—", unit: "pOH" }],
      values: { ph: null, poh: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanPh = rows.reduce((a, r) => a + Number(r.ph), 0) / n;
  const meanPoh = rows.reduce((a, r) => a + Number(r.poh ?? (14 - Number(r.ph))), 0) / n;
  return {
    items: [{ label: "Mean pH", value: meanPh.toFixed(1), unit: "pH" }, { label: "Mean pOH", value: meanPoh.toFixed(1), unit: "pOH" }],
    values: { ph: round(meanPh, 1), poh: round(meanPoh, 1) },
    fit: null
  };
}
