/**
 * Pure ES6 physics simulation for Class 12 NCERT AC Sonometer
 * (phy-12-ac-sonometer). SI units internally (m, kg, s, N, Hz).
 */

export const CONSTANTS = {
  GRAVITY_M_S2: { value: 9.8, unit: "m/s²", symbol: "g" },
  LINEAR_MASS_KG_M: { value: 0.002, unit: "kg/m", symbol: "m" },
  TRUE_AC_FREQ_HZ: { value: 50.0, unit: "Hz", symbol: "f_AC" },
  RESONANCE_TOL_HZ: { value: 3.5, unit: "Hz", symbol: "Δn" }
};

export const BOUNDS = {
  massKg: { min: 0.5, max: 5.0, step: 0.5, def: 2.0 },
  bridgeDistanceCm: { min: 10.0, max: 90.0, step: 0.5, def: 49.5 }
};

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

function snapToStep(value, step) {
  if (!Number.isFinite(value) || !Number.isFinite(step) || step <= 0) return 0;
  const scaled = value / step;
  const rounded = scaled >= 0 ? Math.floor(scaled + 0.5) : -Math.floor(-scaled + 0.5);
  const precision = Math.max(0, Math.ceil(-Math.log10(step)) + 2);
  return Number((rounded * step).toFixed(precision));
}

function sanitizeNumber(val, spec) {
  const n = Number(val);
  if (!Number.isFinite(n)) return spec.def;
  return clamp(snapToStep(n, spec.step), spec.min, spec.max);
}

function normalizeFlag(val, fb = 0) {
  if (val === undefined || val === null) return fb;
  return val === true || val === 1 || val === "1" ? 1 : 0;
}

function normalizeState(raw = {}) {
  const src = raw && typeof raw === "object" ? raw : {};
  return {
    massKg: sanitizeNumber(src.massKg, BOUNDS.massKg),
    bridgeDistanceCm: sanitizeNumber(src.bridgeDistanceCm, BOUNDS.bridgeDistanceCm),
    forgotFactorTwo: normalizeFlag(src.forgotFactorTwo, 0),
    brassWireFault: normalizeFlag(src.brassWireFault, 0)
  };
}

export function createInitialState(overrides = {}) {
  return normalizeState(overrides);
}

export function resonantLengthForMassCm(massKg) {
  const T = Math.max(0.1, massKg) * CONSTANTS.GRAVITY_M_S2.value;
  const v = Math.sqrt(T / CONSTANTS.LINEAR_MASS_KG_M.value);
  return (v / (4 * CONSTANTS.TRUE_AC_FREQ_HZ.value)) * 100;
}

export function step(state, action = {}) {
  const base = state && typeof state === "object" ? normalizeState(state) : createInitialState();
  if (!action || typeof action !== "object") return base;

  switch (action.type) {
    case "reset":
      return createInitialState(action.overrides || {});
    case "set": {
      const { key, value } = action;
      if (key === "massKg" || key === "bridgeDistanceCm") {
        return normalizeState({ ...base, [key]: sanitizeNumber(value, BOUNDS[key]) });
      }
      if (key === "forgotFactorTwo" || key === "brassWireFault") {
        return normalizeState({ ...base, [key]: normalizeFlag(value, base[key]) });
      }
      return base;
    }
    case "toggle": {
      const { key } = action;
      if (key === "forgotFactorTwo" || key === "brassWireFault") {
        return normalizeState({ ...base, [key]: base[key] ? 0 : 1 });
      }
      return base;
    }
    case "bridge-adjust": {
      const delta = Number(action.delta);
      if (!Number.isFinite(delta)) return base;
      return normalizeState({ ...base, bridgeDistanceCm: base.bridgeDistanceCm + delta });
    }
    case "resetFaults":
      return normalizeState({ ...base, forgotFactorTwo: 0, brassWireFault: 0 });
    default:
      return base;
  }
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const tensionN = s.massKg * CONSTANTS.GRAVITY_M_S2.value;
  const m = CONSTANTS.LINEAR_MASS_KG_M.value;
  const lengthM = s.bridgeDistanceCm / 100;
  const waveSpeedMs = Math.sqrt(tensionN / m);
  const n_wire_hz = waveSpeedMs / (2 * lengthM);
  const targetExcitationHz = 2 * CONSTANTS.TRUE_AC_FREQ_HZ.value;
  const resonantLengthCm = resonantLengthForMassCm(s.massKg);
  const detuningHz = Math.abs(n_wire_hz - targetExcitationHz);
  const atResonance = s.brassWireFault === 0 && detuningHz <= CONSTANTS.RESONANCE_TOL_HZ.value;
  const reported_f_ac_hz = s.forgotFactorTwo ? n_wire_hz : n_wire_hz / 2;
  const errorPct = Math.abs(reported_f_ac_hz - CONSTANTS.TRUE_AC_FREQ_HZ.value) / CONSTANTS.TRUE_AC_FREQ_HZ.value * 100;

  const faults = [];
  const advisories = [];

  if (s.brassWireFault === 1) {
    faults.push({
      code: "non_magnetic_brass_wire_no_resonance",
      severity: "critical",
      message: "Non-magnetic brass wire is mounted — the AC electromagnet exerts zero periodic force, so resonance cannot occur.",
      hint: "Switch back to the ferromagnetic steel wire to excite standing waves at 2f_AC = 100 Hz."
    });
  }
  if (s.forgotFactorTwo === 1) {
    faults.push({
      code: "forgot_factor_of_two_ac_cycles",
      severity: "warning",
      message: `Reporting f_AC = n = ${reported_f_ac_hz.toFixed(1)} Hz omits the factor of 2 (wire is pulled twice per AC cycle).`,
      hint: "Divide the wire frequency n by 2 to obtain the true mains frequency f_AC = n / 2 ≈ 50 Hz."
    });
  }

  if (!faults.length) {
    if (atResonance) {
      advisories.push(`Resonance locked at l = ${s.bridgeDistanceCm.toFixed(1)} cm — paper rider thrown! f_AC = ${reported_f_ac_hz.toFixed(2)} Hz.`);
    } else {
      advisories.push(`Slide bridge B toward ${resonantLengthCm.toFixed(1)} cm to hit resonance (2f_AC = 100 Hz).`);
    }
  }

  const canLog = s.brassWireFault === 0;
  const logBlockReason = s.brassWireFault === 1
    ? "Replace the non-magnetic brass wire with steel wire before logging a resonance reading."
    : null;

  return {
    massKg: s.massKg,
    tensionN: Number(tensionN.toFixed(2)),
    sqrt_T: Number(Math.sqrt(tensionN).toFixed(2)),
    waveSpeedMs: Number(waveSpeedMs.toFixed(2)),
    bridgeDistanceCm: s.bridgeDistanceCm,
    resonantLengthCm: Number(resonantLengthCm.toFixed(2)),
    n_wire_hz: Number(n_wire_hz.toFixed(2)),
    targetExcitationHz,
    detuningHz: Number(detuningHz.toFixed(2)),
    f_ac_hz: Number(reported_f_ac_hz.toFixed(2)),
    percent_error: Number(errorPct.toFixed(2)),
    magnetPresent: s.brassWireFault === 0,
    atResonance,
    paperRiderThrown: atResonance,
    faults,
    advisories,
    canLog,
    logBlockReason
  };
}

export function captureReading(state) {
  const s = normalizeState(state);
  const d = evaluate(s);
  if (!d.canLog) return null;
  return {
    mass_kg: s.massKg,
    tension_N: d.tensionN,
    length_cm: s.bridgeDistanceCm,
    sqrt_T: d.sqrt_T,
    n_wire_hz: d.n_wire_hz,
    f_ac_hz: d.f_ac_hz
  };
}

export function summarize(readings) {
  const list = Array.isArray(readings) ? readings : (readings && typeof readings === "object" ? [readings] : []);
  const rows = list
    .map((e) => (e && e.values && typeof e.values === "object" ? e.values : e))
    .filter((r) => r && typeof r === "object" && Number.isFinite(Number(r.f_ac_hz)));
  if (!rows.length) {
    return { items: [], values: {}, fit: { slope: null, intercept: null, r2: null } };
  }
  const meanF = rows.reduce((a, r) => a + Number(r.f_ac_hz), 0) / rows.length;
  const meanN = rows.reduce((a, r) => a + Number(r.n_wire_hz || 0), 0) / rows.length;
  const trueF = CONSTANTS.TRUE_AC_FREQ_HZ.value;
  const pctErr = Math.abs(meanF - trueF) / trueF * 100;
  const values = {
    trial_count: rows.length,
    mean_f_ac_hz: Number(meanF.toFixed(2)),
    true_f_ac_hz: trueF,
    mean_n_wire_hz: Number(meanN.toFixed(2)),
    percent_error: Number(pctErr.toFixed(2))
  };
  const items = [
    { key: "mean_f_ac_hz", label: "Mean measured AC frequency f_AC", value: values.mean_f_ac_hz, unit: "Hz" },
    { key: "true_f_ac_hz", label: "Standard AC mains frequency", value: values.true_f_ac_hz, unit: "Hz" },
    { key: "mean_n_wire_hz", label: "Mean wire frequency n", value: values.mean_n_wire_hz, unit: "Hz" },
    { key: "percent_error", label: "Percentage error in f_AC", value: values.percent_error, unit: "%" }
  ];
  return { items, values, fit: { slope: null, intercept: null, r2: null } };
}

export const simulationMeta = {
  id: "phy-12-ac-sonometer",
  class: 12,
  subject: "physics",
  usesSI: true
};
