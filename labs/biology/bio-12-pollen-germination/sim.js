export const CONSTANTS = { OPTIMAL_SUCROSE_PCT: 10 };

export const BOUNDS = {
  sucrose_pct: { min: 2, max: 24, step: 2, default: 10 },
  total_pollen: { min: 10, max: 40, step: 5, default: 20 },
  hypotonic_burst_fault: { min: 0, max: 1, step: 1, default: 0 },
  hypertonic_inhibit_fault: { min: 0, max: 1, step: 1, default: 0 }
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
  return { sucrose_pct: 10, total_pollen: 20, hypotonic_burst_fault: 0, hypertonic_inhibit_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    sucrose_pct: snapToStep(finiteOr(s.sucrose_pct, base.sucrose_pct), 2, 2, 24),
    total_pollen: snapToStep(finiteOr(s.total_pollen, base.total_pollen), 5, 10, 40),
    hypotonic_burst_fault: s.hypotonic_burst_fault ? 1 : 0,
    hypertonic_inhibit_fault: s.hypertonic_inhibit_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const dist = (s.sucrose_pct - 10) / 6;
  const baseFrac = 0.85 * Math.exp(-0.5 * dist * dist);
  const frac = s.hypotonic_burst_fault || s.hypertonic_inhibit_fault ? 0.05 : baseFrac;
  const germ = Math.round(s.total_pollen * frac);
  const pct = s.total_pollen > 0 ? (germ / s.total_pollen) * 100 : 0;
  const faults = [];
  if (s.hypotonic_burst_fault === 1) {
    faults.push({
      code: "pure_water_pollen_burst_hypotonic",
      severity: "warning",
      message: "Pure water (hypotonic) caused rapid endosmosis and burst the pollen grains.",
      hint: "Use 10% sucrose with trace boric acid to balance osmotic pressure."
    });
  }
  if (s.hypertonic_inhibit_fault === 1) {
    faults.push({
      code: "excess_sucrose_hypertonic_inhibition",
      severity: "warning",
      message: "Excessive sucrose created hypertonic stress inhibiting pollen tube growth.",
      hint: "Return sucrose concentration toward 10%."
    });
  }
  const canLog = faults.length === 0;
  return {
    sucrose_pct: s.sucrose_pct,
    total_pollen: s.total_pollen,
    germinated_pollen: germ,
    germination_pct: round(pct, 1),
    faults,
    advisories: faults.length ? [] : [`In ${s.sucrose_pct}% sucrose medium: ${germ} / ${s.total_pollen} grains germinated (${pct.toFixed(1)}%).`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, hypotonic_burst_fault: 0, hypertonic_inhibit_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "hypotonic_burst_fault" || action.key === "hypertonic_inhibit_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "sucrose-adjust") return normalizeState({ ...s, sucrose_pct: s.sucrose_pct + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    sucrose_pct: d.sucrose_pct,
    total_pollen: d.total_pollen,
    germinated_pollen: d.germinated_pollen,
    germination_pct: d.germination_pct
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.germination_pct)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean germ.", value: "—", unit: "%" },
        { label: "Mean count", value: "—", unit: "grains" }
      ],
      values: { germination_pct: null, germinated_pollen: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanPct = rows.reduce((a, r) => a + Number(r.germination_pct), 0) / n;
  const meanG = rows.reduce((a, r) => a + Number(r.germinated_pollen || 0), 0) / n;
  return {
    items: [
      { label: "Mean germ.", value: meanPct.toFixed(1), unit: "%" },
      { label: "Mean count", value: meanG.toFixed(1), unit: "grains" }
    ],
    values: { germination_pct: round(meanPct, 1), germinated_pollen: round(meanG, 1) },
    fit: null
  };
}
