export const CONSTANTS = {
  OXALIC_MOLARITY_M: 0.05,
  OXALIC_BASICITY: 2,
  NAOH_ACIDITY: 1,
  NAOH_MOLAR_MASS_G_MOL: 40.0,
  EQUIV_NAOH_MOLARITY_M: 0.1
};

export const BOUNDS = {
  titrant_volume_ml: { min: 0.0, max: 40.0, step: 0.1, default: 20.0 },
  pipette_volume_ml: { min: 10.0, max: 25.0, step: 5.0, default: 20.0 },
  wrong_indicator_fault: { min: 0, max: 1, step: 1, default: 0 },
  air_bubble_fault: { min: 0, max: 1, step: 1, default: 0 },
  endpoint_overshoot_fault: { min: 0, max: 1, step: 1, default: 0 }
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
  return {
    titrant_volume_ml: 20.0,
    pipette_volume_ml: 20.0,
    wrong_indicator_fault: 0,
    air_bubble_fault: 0,
    endpoint_overshoot_fault: 0
  };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    titrant_volume_ml: snapToStep(finiteOr(s.titrant_volume_ml, base.titrant_volume_ml), 0.1, 0.0, 40.0),
    pipette_volume_ml: snapToStep(finiteOr(s.pipette_volume_ml, base.pipette_volume_ml), 5.0, 10.0, 25.0),
    wrong_indicator_fault: s.wrong_indicator_fault ? 1 : 0,
    air_bubble_fault: s.air_bubble_fault ? 1 : 0,
    endpoint_overshoot_fault: s.endpoint_overshoot_fault ? 1 : 0
  };
}

function titrationPh(vAdded, vEq) {
  const diff = vAdded - vEq;
  if (Math.abs(diff) < 0.05) return 8.7;
  if (diff < 0) {
    const frac = Math.max(0, vAdded / Math.max(vEq, 0.1));
    return round(1.9 + 4.3 * Math.pow(frac, 1.45), 2);
  }
  const excess = Math.min(diff, 20);
  return round(Math.min(12.6, 8.7 + 3.9 * (1 - Math.exp(-excess / 1.8))), 2);
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const vEq = (CONSTANTS.OXALIC_BASICITY * CONSTANTS.OXALIC_MOLARITY_M * s.pipette_volume_ml)
    / (CONSTANTS.NAOH_ACIDITY * CONSTANTS.EQUIV_NAOH_MOLARITY_M);
  const bubbleExtra = s.air_bubble_fault ? 1.8 : 0;
  const effectiveReadMl = s.titrant_volume_ml + bubbleExtra;
  const vUsed = Math.max(0.5, effectiveReadMl);
  const molarity = (CONSTANTS.OXALIC_BASICITY * CONSTANTS.OXALIC_MOLARITY_M * s.pipette_volume_ml)
    / (CONSTANTS.NAOH_ACIDITY * vUsed);
  const strength = molarity * CONSTANTS.NAOH_MOLAR_MASS_G_MOL;
  const flaskPh = titrationPh(s.titrant_volume_ml, vEq);

  const faults = [];
  if (s.wrong_indicator_fault === 1) {
    faults.push({
      code: "wrong_indicator_methyl_orange_weak_acid",
      severity: "warning",
      message: "Methyl orange changes colour at pH 3.1–4.4, well before the oxalic acid/NaOH equivalence point (pH ≈ 8.7).",
      hint: "Switch to phenolphthalein indicator for weak-acid vs strong-base titrations."
    });
  }
  if (s.air_bubble_fault === 1) {
    faults.push({
      code: "air_bubble_burette_nozzle",
      severity: "warning",
      message: "Trapped air in the burette tip adds +1.8 mL false volume to the apparent reading.",
      hint: "Open the stopcock over a waste beaker to expel the air bubble before starting."
    });
  }
  if (s.endpoint_overshoot_fault === 1 || s.titrant_volume_ml >= vEq + 2.0) {
    faults.push({
      code: "endpoint_overshoot",
      severity: "warning",
      message: "Excess NaOH overshot the faint-pink equivalence point, turning the flask deep magenta.",
      hint: "Add base dropwise near equivalence and stop at the first permanent pale-pink tint."
    });
  }

  let solutionToken = "--inst-glass-fill";
  if (s.wrong_indicator_fault === 1) {
    solutionToken = s.titrant_volume_ml < vEq * 0.45 ? "--accent-fault" : "--accent-amber";
  } else if (flaskPh >= 8.2 && flaskPh < 9.6) {
    solutionToken = "--accent-fault";
  } else if (flaskPh >= 9.6) {
    solutionToken = "--accent-fault";
  }

  const canLog = faults.length === 0;
  return {
    titrant_volume_ml: round(s.titrant_volume_ml, 1),
    pipette_volume_ml: round(s.pipette_volume_ml, 1),
    equivalence_ml: round(vEq, 1),
    apparent_volume_ml: round(effectiveReadMl, 1),
    naoh_molarity_m: round(molarity, 3),
    naoh_strength_gl: round(strength, 2),
    flask_ph: flaskPh,
    solution_token: solutionToken,
    faults,
    advisories: faults.length ? [] : [`Equivalence V_eq = ${vEq.toFixed(1)} mL · M₂ = ${molarity.toFixed(3)} M (${strength.toFixed(2)} g/L).`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") {
    return normalizeState({
      ...s,
      wrong_indicator_fault: 0,
      air_bubble_fault: 0,
      endpoint_overshoot_fault: 0,
      titrant_volume_ml: Math.min(s.titrant_volume_ml, 20.0)
    });
  }
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (
    action.key === "wrong_indicator_fault" ||
    action.key === "air_bubble_fault" ||
    action.key === "endpoint_overshoot_fault"
  )) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "volume-adjust") {
    return normalizeState({ ...s, titrant_volume_ml: s.titrant_volume_ml + finiteOr(action.delta, 0) });
  }
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    pipette_volume_ml: d.pipette_volume_ml,
    titrant_volume_ml: d.titrant_volume_ml,
    naoh_molarity_m: d.naoh_molarity_m,
    naoh_strength_gl: d.naoh_strength_gl,
    flask_ph: d.flask_ph
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.naoh_strength_gl)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean M₂", value: "—", unit: "M" },
        { label: "Mean Strength", value: "—", unit: "g/L" }
      ],
      values: { naoh_molarity_m: null, naoh_strength_gl: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanM = rows.reduce((a, r) => a + Number(r.naoh_molarity_m || 0), 0) / n;
  const meanS = rows.reduce((a, r) => a + Number(r.naoh_strength_gl), 0) / n;
  return {
    items: [
      { label: "Mean M₂", value: meanM.toFixed(3), unit: "M" },
      { label: "Mean Strength", value: meanS.toFixed(2), unit: "g/L" }
    ],
    values: { naoh_molarity_m: round(meanM, 3), naoh_strength_gl: round(meanS, 2) },
    fit: null
  };
}
