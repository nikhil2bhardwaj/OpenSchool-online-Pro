export const CONSTANTS = {
  TRUE_MAX_NM: 1,
  COLLOID_MAX_NM: 1000
};

export const SAMPLES = Object.freeze([
  { id: 0, name: "True Solution (NaCl)", type: "True Solution", sizeNm: 0.4, baseScatter: 0.03, baseTransmit: 0.97, residue: "None", stable: true },
  { id: 1, name: "Colloid (Starch / Milk)", type: "Colloid", sizeNm: 180.0, baseScatter: 0.72, baseTransmit: 0.56, residue: "None (passes filter)", stable: true },
  { id: 2, name: "Suspension (Chalk)", type: "Suspension", sizeNm: 2400.0, baseScatter: 0.88, baseTransmit: 0.14, residue: "Chalk on filter", stable: false }
]);

export const BOUNDS = {
  sample_index: { min: 0, max: 2, step: 1, default: 1 },
  beam_intensity: { min: 20, max: 100, step: 5, default: 90 },
  unstirred_fault: { min: 0, max: 1, step: 1, default: 0 }
};

export function snapToStep(value, step, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  const clamped = Number.isFinite(min) && Number.isFinite(max) ? Math.max(min, Math.min(max, n)) : n;
  if (!Number.isFinite(step) || step <= 0) return clamped;
  const scaled = clamped / step;
  const rounded = scaled >= 0 ? Math.floor(scaled + 0.5) : Math.ceil(scaled - 0.5);
  const out = Number((rounded * step).toFixed(6));
  return Number.isFinite(min) && Number.isFinite(max) ? Math.max(min, Math.min(max, out)) : out;
}

function finiteOr(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function round(v, d = 2) {
  return Number(v.toFixed(d));
}

export function createInitialState() {
  return {
    sample_index: BOUNDS.sample_index.default,
    beam_intensity: BOUNDS.beam_intensity.default,
    unstirred_fault: 0
  };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    sample_index: snapToStep(finiteOr(s.sample_index, base.sample_index), 1, 0, 2),
    beam_intensity: snapToStep(finiteOr(s.beam_intensity, base.beam_intensity), 5, 20, 100),
    unstirred_fault: s.unstirred_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const sample = SAMPLES[s.sample_index];
  const isSettledFault = s.unstirred_fault === 1;

  const effectiveScatter = isSettledFault && s.sample_index === 2
    ? 0.06
    : (isSettledFault ? sample.baseScatter * 0.12 : sample.baseScatter);
  const effectiveTransmit = isSettledFault && s.sample_index === 2
    ? 0.91
    : sample.baseTransmit;

  const scatterPct = effectiveScatter * s.beam_intensity;
  const transmitPct = effectiveTransmit * s.beam_intensity;
  const ratio = transmitPct > 0.1 ? scatterPct / transmitPct : 0;

  const faults = [];
  if (isSettledFault) {
    faults.push({
      code: "unstirred_suspension_settled_false_negative",
      severity: "warning",
      message: "Suspension settled to the bottom — clear upper liquid gives a false-negative Tyndall reading.",
      hint: "Clear the unstirred fault and stir thoroughly right before testing."
    });
  }

  const advisories = [];
  if (!faults.length) {
    if (sample.id === 0) advisories.push("True solution (<1 nm): no visible Tyndall path; beam transmits cleanly.");
    else if (sample.id === 1) advisories.push("Colloid (1–1000 nm): crisp glowing Tyndall cone and passes through filter paper.");
    else advisories.push("Stirred suspension (>1000 nm): intense scattering, opaque look, leaves chalk residue on filter.");
  }

  const canLog = faults.length === 0;
  return {
    sample_index: sample.id,
    sample_name: sample.name,
    sample_type: sample.type,
    particle_size_nm: sample.sizeNm,
    beam_intensity: s.beam_intensity,
    scattering_pct: round(scatterPct, 1),
    transmittance_pct: round(transmitPct, 1),
    tyndall_ratio: round(ratio, 2),
    filter_residue: sample.residue,
    stable: sample.stable,
    tyndall_visible: scatterPct >= 20,
    is_settled_fault: isSettledFault,
    faults,
    advisories,
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, unstirred_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && action.key === "unstirred_fault") {
    return normalizeState({ ...s, unstirred_fault: s.unstirred_fault ? 0 : 1 });
  }
  if (action.type === "sample-adjust") {
    return normalizeState({ ...s, sample_index: s.sample_index + finiteOr(action.delta, 0) });
  }
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    sample_index: d.sample_index,
    particle_size_nm: d.particle_size_nm,
    scattering_pct: d.scattering_pct,
    transmittance_pct: d.transmittance_pct,
    tyndall_ratio: d.tyndall_ratio
  };
}

function unwrapRow(r) {
  if (!r || typeof r !== "object") return null;
  return r.values && typeof r.values === "object" ? r.values : r;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.scattering_pct)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean Tyndall scattering", value: "—", unit: "%" },
        { label: "Mean particle size", value: "—", unit: "nm" },
        { label: "Samples logged", value: "0", unit: "" }
      ],
      values: { scattering_pct: null, particle_size_nm: null, transmittance_pct: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanScat = rows.reduce((a, r) => a + Number(r.scattering_pct), 0) / n;
  const meanSize = rows.reduce((a, r) => a + Number(r.particle_size_nm || 0), 0) / n;
  const meanTr = rows.reduce((a, r) => a + Number(r.transmittance_pct || 0), 0) / n;
  return {
    items: [
      { label: "Mean Tyndall scattering", value: meanScat.toFixed(1), unit: "%" },
      { label: "Mean particle size", value: meanSize.toFixed(1), unit: "nm" },
      { label: "Samples logged", value: String(n), unit: "" }
    ],
    values: {
      scattering_pct: round(meanScat, 1),
      particle_size_nm: round(meanSize, 1),
      transmittance_pct: round(meanTr, 1)
    },
    fit: null
  };
}
