export const CONSTANTS = { IDEAL_ETHANOL_TEMP_C: 4 };

export const SAMPLES = Object.freeze([
  { id: 0, name: "Spinach", baseYield: 2.6 },
  { id: 1, name: "Green Pea", baseYield: 3.2 },
  { id: 2, name: "Papaya", baseYield: 2.9 }
]);

export const BOUNDS = {
  ethanol_temp_c: { min: 0, max: 28, step: 2, default: 4 },
  sample_index: { min: 0, max: 2, step: 1, default: 1 },
  warm_ethanol_fault: { min: 0, max: 1, step: 1, default: 0 },
  shear_dna_fault: { min: 0, max: 1, step: 1, default: 0 }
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
  return { ethanol_temp_c: 4, sample_index: 1, warm_ethanol_fault: 0, shear_dna_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    ethanol_temp_c: snapToStep(finiteOr(s.ethanol_temp_c, base.ethanol_temp_c), 2, 0, 28),
    sample_index: snapToStep(finiteOr(s.sample_index, base.sample_index), 1, 0, 2),
    warm_ethanol_fault: s.warm_ethanol_fault ? 1 : 0,
    shear_dna_fault: s.shear_dna_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const smp = SAMPLES[s.sample_index];
  const effTemp = s.warm_ethanol_fault ? 24 : s.ethanol_temp_c;
  const tempFactor = Math.max(0.25, 1 - Math.max(0, effTemp - 4) * 0.0375);
  const yieldMg = smp.baseYield * tempFactor;
  const integrity = s.shear_dna_fault ? 28 : Math.round(96 - Math.max(0, effTemp - 4) * 1.2);
  const faults = [];
  if (s.warm_ethanol_fault === 1) {
    faults.push({
      code: "warm_ethanol_poor_precipitation",
      severity: "warning",
      message: "Warm ethanol leaves DNA partly soluble, sharply lowering precipitated yield.",
      hint: "Chill ethanol to 0–4 °C in an ice bath before gently layering."
    });
  }
  if (s.shear_dna_fault === 1) {
    faults.push({
      code: "vigorous_stirring_shears_dna_strands",
      severity: "warning",
      message: "Vigorous stirring mechanically snaps long fragile genomic DNA strands.",
      hint: "Spool fibres slowly by gently rotating the glass rod at the interface."
    });
  }
  const canLog = faults.length === 0;
  return {
    sample_index: smp.id,
    sample_name: smp.name,
    ethanol_temp_c: effTemp,
    dna_yield_mg: round(yieldMg, 2),
    strand_integrity_pct: Math.max(10, Math.min(100, integrity)),
    faults,
    advisories: faults.length ? [] : [`${smp.name} + chilled ethanol (${effTemp} °C): ${yieldMg.toFixed(2)} mg DNA, ${integrity}% strand integrity.`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, warm_ethanol_fault: 0, shear_dna_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "warm_ethanol_fault" || action.key === "shear_dna_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "temp-adjust") return normalizeState({ ...s, ethanol_temp_c: s.ethanol_temp_c + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    sample_index: d.sample_index,
    ethanol_temp_c: d.ethanol_temp_c,
    dna_yield_mg: d.dna_yield_mg,
    strand_integrity_pct: d.strand_integrity_pct
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.dna_yield_mg)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean yield", value: "—", unit: "mg" },
        { label: "Mean integrity", value: "—", unit: "%" }
      ],
      values: { dna_yield_mg: null, strand_integrity_pct: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanY = rows.reduce((a, r) => a + Number(r.dna_yield_mg), 0) / n;
  const meanI = rows.reduce((a, r) => a + Number(r.strand_integrity_pct || 0), 0) / n;
  return {
    items: [
      { label: "Mean yield", value: meanY.toFixed(2), unit: "mg" },
      { label: "Mean integrity", value: meanI.toFixed(0), unit: "%" }
    ],
    values: { dna_yield_mg: round(meanY, 2), strand_integrity_pct: Math.round(meanI) },
    fit: null
  };
}
