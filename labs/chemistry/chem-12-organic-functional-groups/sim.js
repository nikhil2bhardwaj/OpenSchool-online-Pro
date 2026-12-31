export const CONSTANTS = { WATER_BATH_TEMP_C: 70.0 };

export const GROUPS = Object.freeze([
  { id: 0, label: "Alkene (C=C)", reagent: "Br₂ / KMnO₄", obs: "Brown/pink colour discharges immediately", tempC: 25, nm: 520, colorToken: "--accent-primary" },
  { id: 1, label: "Alcohol (−OH)", reagent: "CAN Reagent", obs: "Wine-red ceric complex forms", tempC: 25, nm: 610, colorToken: "--accent-fault" },
  { id: 2, label: "Phenol (Ar−OH)", reagent: "Neutral FeCl₃", obs: "Intense violet complex forms", tempC: 25, nm: 410, colorToken: "--accent-negative" },
  { id: 3, label: "Aldehyde (−CHO)", reagent: "Tollens Reagent", obs: "Bright silver mirror coats glass wall", tempC: 70, nm: 480, colorToken: "--accent-success" },
  { id: 4, label: "Carboxylic (−COOH)", reagent: "NaHCO₃ (aq)", obs: "Brisk colourless CO₂ effervescence", tempC: 25, nm: 500, colorToken: "--accent-primary" },
  { id: 5, label: "Amine (−NH₂)", reagent: "Azo Dye Test", obs: "Scarlet-red insoluble azo dye forms", tempC: 5, nm: 635, colorToken: "--accent-amber" }
]);

export const BOUNDS = {
  group_index: { min: 0, max: 5, step: 1, default: 3 },
  direct_heat_tollens_fault: { min: 0, max: 1, step: 1, default: 0 },
  wet_tube_sodium_fault: { min: 0, max: 1, step: 1, default: 0 }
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
const round = (v, d = 0) => Number(v.toFixed(d));

export function createInitialState() {
  return { group_index: 3, direct_heat_tollens_fault: 0, wet_tube_sodium_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    group_index: snapToStep(finiteOr(s.group_index, base.group_index), 1, 0, 5),
    direct_heat_tollens_fault: s.direct_heat_tollens_fault ? 1 : 0,
    wet_tube_sodium_fault: s.wet_tube_sodium_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const grp = GROUPS[s.group_index];
  let tempC = grp.tempC;
  let clarity = 96;
  const faults = [];
  if (s.direct_heat_tollens_fault === 1) {
    tempC = 115;
    clarity = 42;
    faults.push({
      code: "heated_tollens_directly_no_water_bath",
      severity: "warning",
      message: "Direct flame heating of Tollens reagent causes violent bumping and explosion risk.",
      hint: "Use a controlled 70 °C water bath and wash away Tollens residue promptly."
    });
  }
  if (s.wet_tube_sodium_fault === 1) {
    clarity = 28;
    faults.push({
      code: "wet_test_tube_sodium_metal_hazard",
      severity: "warning",
      message: "Moisture in the test tube reacts violently with metallic sodium, generating flammable H₂.",
      hint: "Use a strictly dry test tube or switch to the safer CAN reagent test."
    });
  }
  const canLog = faults.length === 0;
  return {
    group_index: grp.id,
    group_label: grp.label,
    reagent: grp.reagent,
    observation: grp.obs,
    color_token: grp.colorToken,
    bath_temp_c: tempC,
    color_nm: grp.nm,
    confidence_pct: clarity,
    faults,
    advisories: faults.length ? [] : [`${grp.label} (${grp.reagent}): ${grp.obs}.`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, direct_heat_tollens_fault: 0, wet_tube_sodium_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "direct_heat_tollens_fault" || action.key === "wet_tube_sodium_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "group-adjust") return normalizeState({ ...s, group_index: s.group_index + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return { group_index: d.group_index, bath_temp_c: d.bath_temp_c, color_nm: d.color_nm, confidence_pct: d.confidence_pct };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.confidence_pct)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean temp", value: "—", unit: "°C" },
        { label: "Mean clarity", value: "—", unit: "%" }
      ],
      values: { bath_temp_c: null, confidence_pct: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanT = rows.reduce((a, r) => a + Number(r.bath_temp_c || 0), 0) / n;
  const meanC = rows.reduce((a, r) => a + Number(r.confidence_pct), 0) / n;
  return {
    items: [
      { label: "Mean temp", value: meanT.toFixed(0), unit: "°C" },
      { label: "Mean clarity", value: meanC.toFixed(0), unit: "%" }
    ],
    values: { bath_temp_c: round(meanT), confidence_pct: round(meanC) },
    fit: null
  };
}
