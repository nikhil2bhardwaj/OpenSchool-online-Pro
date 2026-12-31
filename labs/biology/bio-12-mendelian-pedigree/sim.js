export const CONSTANTS = { CRIT_MONO: 3.841, CRIT_DI: 7.815 };

export const CROSSES = Object.freeze([
  { id: 0, name: "Monohybrid (3:1)", df: 1, crit: 3.841 },
  { id: 1, name: "Dihybrid (9:3:3:1)", df: 3, crit: 7.815 }
]);

export const BOUNDS = {
  sample_size: { min: 16, max: 400, step: 16, default: 160 },
  cross_index: { min: 0, max: 1, step: 1, default: 0 },
  small_sample_fault: { min: 0, max: 1, step: 1, default: 0 }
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
  return { sample_size: 160, cross_index: 0, small_sample_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    sample_size: snapToStep(finiteOr(s.sample_size, base.sample_size), 16, 16, 400),
    cross_index: snapToStep(finiteOr(s.cross_index, base.cross_index), 1, 0, 1),
    small_sample_fault: s.small_sample_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const cr = CROSSES[s.cross_index];
  const n = s.small_sample_fault ? 16 : s.sample_size;
  let observed; let expected; let chi2;
  if (cr.id === 0) {
    expected = [(n * 3) / 4, n / 4];
    const delta = s.small_sample_fault ? 5 : 4;
    observed = [expected[0] + delta, expected[1] - delta];
  } else {
    expected = [(n * 9) / 16, (n * 3) / 16, (n * 3) / 16, n / 16];
    observed = s.small_sample_fault
      ? [expected[0] + 4, expected[1] - 2, expected[2] - 2, expected[3]]
      : [expected[0] + 4, expected[1] - 2, expected[2] - 1, expected[3] - 1];
  }
  chi2 = observed.reduce((acc, o, i) => acc + ((o - expected[i]) ** 2) / Math.max(1e-9, expected[i]), 0);
  const faults = [];
  if (s.small_sample_fault === 1) {
    faults.push({
      code: "small_sample_size_chi_square_drift",
      severity: "warning",
      message: "Very small sample size (N = 16) inflated χ² past the critical Mendelian threshold.",
      hint: "Increase sample size N (≥ 160) to stabilize sampling ratios."
    });
  }
  const canLog = faults.length === 0;
  return {
    cross_index: cr.id,
    cross_name: cr.name,
    sample_size: n,
    dominant_obs: observed[0],
    recessive_obs: observed[observed.length - 1],
    observed,
    expected,
    df: cr.df,
    critical_chi2: cr.crit,
    chi_square: round(chi2, 2),
    fit_accepted: chi2 < cr.crit,
    faults,
    advisories: faults.length ? [] : [`${cr.name}, N = ${n}: χ² = ${chi2.toFixed(2)} (df = ${cr.df}, crit = ${cr.crit}) → ${chi2 < cr.crit ? "Fit accepted" : "Rejected"}.`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, small_sample_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && action.key === "small_sample_fault") {
    return normalizeState({ ...s, small_sample_fault: s.small_sample_fault ? 0 : 1 });
  }
  if (action.type === "sample-adjust") return normalizeState({ ...s, sample_size: s.sample_size + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    cross_index: d.cross_index,
    sample_size: d.sample_size,
    dominant_obs: d.dominant_obs,
    chi_square: d.chi_square
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.chi_square)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean χ²", value: "—", unit: "χ²" },
        { label: "Mean N", value: "—", unit: "count" }
      ],
      values: { chi_square: null, sample_size: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanC = rows.reduce((a, r) => a + Number(r.chi_square), 0) / n;
  const meanN = rows.reduce((a, r) => a + Number(r.sample_size || 0), 0) / n;
  return {
    items: [
      { label: "Mean χ²", value: meanC.toFixed(2), unit: "χ²" },
      { label: "Mean N", value: meanN.toFixed(0), unit: "count" }
    ],
    values: { chi_square: round(meanC, 2), sample_size: Math.round(meanN) },
    fit: null
  };
}
