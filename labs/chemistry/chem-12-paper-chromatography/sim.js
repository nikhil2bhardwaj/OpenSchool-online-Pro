export const CONSTANTS = { BASELINE_HEIGHT_CM: 2.0 };

export const PIGMENTS = Object.freeze([
  { id: 0, name: "Chlorophyll b", rf: 0.42, colorToken: "--accent-success", hue: "Olive green" },
  { id: 1, name: "Chlorophyll a", rf: 0.58, colorToken: "--accent-primary", hue: "Blue-green" },
  { id: 2, name: "Xanthophyll", rf: 0.72, colorToken: "--accent-amber", hue: "Yellow" },
  { id: 3, name: "β-Carotene", rf: 0.92, colorToken: "--accent-fault", hue: "Orange-red" }
]);

export const BOUNDS = {
  solvent_front_cm: { min: 4.0, max: 12.0, step: 0.5, default: 10.0 },
  pigment_index: { min: 0, max: 3, step: 1, default: 1 },
  spot_submerged_fault: { min: 0, max: 1, step: 1, default: 0 },
  ink_bleed_fault: { min: 0, max: 1, step: 1, default: 0 }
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
  return { solvent_front_cm: 10.0, pigment_index: 1, spot_submerged_fault: 0, ink_bleed_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    solvent_front_cm: snapToStep(finiteOr(s.solvent_front_cm, base.solvent_front_cm), 0.5, 4.0, 12.0),
    pigment_index: snapToStep(finiteOr(s.pigment_index, base.pigment_index), 1, 0, 3),
    spot_submerged_fault: s.spot_submerged_fault ? 1 : 0,
    ink_bleed_fault: s.ink_bleed_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const pig = PIGMENTS[s.pigment_index];
  const dSolute = s.spot_submerged_fault ? 0.0 : pig.rf * s.solvent_front_cm;
  const rfVal = s.solvent_front_cm > 0 ? dSolute / s.solvent_front_cm : 0;
  const faults = [];
  if (s.spot_submerged_fault === 1) {
    faults.push({
      code: "spot_submerged_below_solvent_line",
      severity: "warning",
      message: "The pigment origin spot sits below the solvent meniscus and dissolved into the jar pool.",
      hint: "Position the pencil baseline at least 2.0 cm above the solvent surface."
    });
  }
  if (s.ink_bleed_fault === 1) {
    faults.push({
      code: "ink_pen_baseline_bleed",
      severity: "warning",
      message: "Soluble ink from a pen baseline bleeds upward, contaminating pigment separation.",
      hint: "Draw the origin baseline strictly with an insoluble graphite pencil."
    });
  }
  const canLog = faults.length === 0;
  return {
    pigment_index: pig.id,
    pigment_name: pig.name,
    pigment_hue: pig.hue,
    color_token: pig.colorToken,
    solvent_front_cm: round(s.solvent_front_cm, 1),
    solute_distance_cm: round(dSolute, 2),
    rf_value: round(rfVal, 2),
    progress: round(s.solvent_front_cm / 12.0, 2),
    faults,
    advisories: faults.length ? [] : [`${pig.name} (${pig.hue}): Rf = ${dSolute.toFixed(2)} / ${s.solvent_front_cm.toFixed(1)} = ${rfVal.toFixed(2)}.`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, spot_submerged_fault: 0, ink_bleed_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "spot_submerged_fault" || action.key === "ink_bleed_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "front-adjust") return normalizeState({ ...s, solvent_front_cm: s.solvent_front_cm + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    pigment_index: d.pigment_index,
    solvent_front_cm: d.solvent_front_cm,
    solute_distance_cm: d.solute_distance_cm,
    rf_value: d.rf_value
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.rf_value)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean Rf", value: "—", unit: "ratio" },
        { label: "Mean rise", value: "—", unit: "cm" }
      ],
      values: { rf_value: null, solute_distance_cm: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanRf = rows.reduce((a, r) => a + Number(r.rf_value), 0) / n;
  const meanD = rows.reduce((a, r) => a + Number(r.solute_distance_cm || 0), 0) / n;
  return {
    items: [
      { label: "Mean Rf", value: meanRf.toFixed(2), unit: "ratio" },
      { label: "Mean rise", value: meanD.toFixed(2), unit: "cm" }
    ],
    values: { rf_value: round(meanRf, 2), solute_distance_cm: round(meanD, 2) },
    fit: null
  };
}
