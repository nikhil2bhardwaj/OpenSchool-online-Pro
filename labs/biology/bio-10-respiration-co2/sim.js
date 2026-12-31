export const CONSTANTS = { BASE_RATE_CM_MIN: 0.14, ML_PER_CM: 0.8 };

export const BOUNDS = {
  elapsed_min: { min: 0, max: 60, step: 5, default: 30 },
  seed_mass_g: { min: 10, max: 50, step: 10, default: 20 },
  air_leak_fault: { min: 0, max: 1, step: 1, default: 0 },
  dry_seeds_fault: { min: 0, max: 1, step: 1, default: 0 },
  no_koh_fault: { min: 0, max: 1, step: 1, default: 0 }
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
  return { elapsed_min: 30, seed_mass_g: 20, air_leak_fault: 0, dry_seeds_fault: 0, no_koh_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    elapsed_min: snapToStep(finiteOr(s.elapsed_min, base.elapsed_min), 5, 0, 60),
    seed_mass_g: snapToStep(finiteOr(s.seed_mass_g, base.seed_mass_g), 10, 10, 50),
    air_leak_fault: s.air_leak_fault ? 1 : 0,
    dry_seeds_fault: s.dry_seeds_fault ? 1 : 0,
    no_koh_fault: s.no_koh_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const massFactor = s.seed_mass_g / 20;
  const suppressed = s.air_leak_fault || s.dry_seeds_fault || s.no_koh_fault;
  const riseCm = suppressed ? 0 : CONSTANTS.BASE_RATE_CM_MIN * massFactor * s.elapsed_min;
  const co2Ml = s.dry_seeds_fault || s.no_koh_fault ? 0 : riseCm * CONSTANTS.ML_PER_CM;
  const faults = [];
  if (s.air_leak_fault === 1) {
    faults.push({
      code: "air_leak_cork_no_water_rise",
      severity: "warning",
      message: "Air leaking past the cork equalizes flask pressure so water stays flat.",
      hint: "Seal the cork and delivery-tube joint airtight with petroleum jelly."
    });
  }
  if (s.dry_seeds_fault === 1) {
    faults.push({
      code: "dry_non_germinating_seeds",
      severity: "warning",
      message: "Dry dormant seeds show negligible respiration and release almost no CO₂.",
      hint: "Replace dry seeds with freshly soaked, moist germinating seeds."
    });
  }
  if (s.no_koh_fault === 1) {
    faults.push({
      code: "forgot_koh_absorber",
      severity: "warning",
      message: "Without KOH, evolved CO₂ replaces consumed O₂ leaving net gas volume unchanged.",
      hint: "Hang a small tube of fresh KOH solution inside the conical flask."
    });
  }
  const canLog = faults.length === 0;
  return {
    elapsed_min: s.elapsed_min,
    seed_mass_g: s.seed_mass_g,
    water_rise_cm: round(riseCm, 2),
    co2_absorbed_ml: round(co2Ml, 1),
    faults,
    advisories: faults.length ? [] : [`At ${s.elapsed_min} min (${s.seed_mass_g} g moist seeds), water rises Δh = ${riseCm.toFixed(2)} cm (${co2Ml.toFixed(1)} mL CO₂ absorbed).`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") {
    return normalizeState({ ...s, air_leak_fault: 0, dry_seeds_fault: 0, no_koh_fault: 0 });
  }
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "air_leak_fault" || action.key === "dry_seeds_fault" || action.key === "no_koh_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "time-adjust") return normalizeState({ ...s, elapsed_min: s.elapsed_min + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    elapsed_min: d.elapsed_min,
    seed_mass_g: d.seed_mass_g,
    water_rise_cm: d.water_rise_cm,
    co2_absorbed_ml: d.co2_absorbed_ml
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.water_rise_cm)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean rise", value: "—", unit: "cm" },
        { label: "Mean CO₂", value: "—", unit: "mL" }
      ],
      values: { water_rise_cm: null, co2_absorbed_ml: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanR = rows.reduce((a, r) => a + Number(r.water_rise_cm), 0) / n;
  const meanC = rows.reduce((a, r) => a + Number(r.co2_absorbed_ml || 0), 0) / n;
  return {
    items: [
      { label: "Mean rise", value: meanR.toFixed(2), unit: "cm" },
      { label: "Mean CO₂", value: meanC.toFixed(1), unit: "mL" }
    ],
    values: { water_rise_cm: round(meanR, 2), co2_absorbed_ml: round(meanC, 1) },
    fit: null
  };
}
