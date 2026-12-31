export const CONSTANTS = {
  ELEMENTARY_CHARGE_C: { value: 1.602176634e-19, unit: "C", symbol: "q" },
  BOLTZMANN_J_K: { value: 1.380649e-23, unit: "J/K", symbol: "k_B" },
  TEMP_K: { value: 300.0, unit: "K", symbol: "T" },
  IDEALITY_FACTOR: { value: 2.0, unit: "1", symbol: "n" },
  SATURATION_CURRENT_A: { value: 1.0e-8, unit: "A", symbol: "I_s" },
  MAX_SAFE_CURRENT_MA: { value: 50.0, unit: "mA", symbol: "I_max" },
  KNEE_VOLTAGE_V: { value: 0.7, unit: "V", symbol: "V_k" }
};

export const BOUNDS = {
  biasMode: { min: 0, max: 1, step: 1 },
  forwardVoltageV: { min: 0.0, max: 0.9, step: 0.05 },
  reverseVoltageV: { min: 0, max: 50, step: 5 },
  wrongScaleFault: { min: 0, max: 1, step: 1 },
  overcurrentFault: { min: 0, max: 1, step: 1 }
};

export const DEFAULTS = Object.freeze({
  biasMode: 0,
  forwardVoltageV: 0.7,
  reverseVoltageV: 10,
  wrongScaleFault: 0,
  overcurrentFault: 0
});

const THERMAL_VOLTAGE_V =
  (CONSTANTS.BOLTZMANN_J_K.value * CONSTANTS.TEMP_K.value) / CONSTANTS.ELEMENTARY_CHARGE_C.value;
const N_VT = CONSTANTS.IDEALITY_FACTOR.value * THERMAL_VOLTAGE_V;

function snapToStep(value, min, max, step) {
  const num = Number(value);
  if (!Number.isFinite(num)) return min;
  const clamped = Math.max(min, Math.min(max, num));
  if (!Number.isFinite(step) || step <= 0) return clamped;
  const ratio = (clamped - min) / step;
  const snapped = Math.sign(ratio) * Math.round(Math.abs(ratio));
  return Number((min + snapped * step).toFixed(6));
}

function sanitizeState(raw) {
  const s = raw && typeof raw === "object" ? raw : {};
  return {
    biasMode: Math.round(snapToStep(s.biasMode ?? DEFAULTS.biasMode, BOUNDS.biasMode.min, BOUNDS.biasMode.max, BOUNDS.biasMode.step)),
    forwardVoltageV: snapToStep(s.forwardVoltageV ?? DEFAULTS.forwardVoltageV, BOUNDS.forwardVoltageV.min, BOUNDS.forwardVoltageV.max, BOUNDS.forwardVoltageV.step),
    reverseVoltageV: snapToStep(s.reverseVoltageV ?? DEFAULTS.reverseVoltageV, BOUNDS.reverseVoltageV.min, BOUNDS.reverseVoltageV.max, BOUNDS.reverseVoltageV.step),
    wrongScaleFault: s.wrongScaleFault ? 1 : 0,
    overcurrentFault: s.overcurrentFault ? 1 : 0
  };
}

export function createInitialState(overrides = {}) {
  return sanitizeState({ ...DEFAULTS, ...(overrides && typeof overrides === "object" ? overrides : {}) });
}

export function step(state, action) {
  const base = state && typeof state === "object" ? sanitizeState(state) : createInitialState();
  if (!action || typeof action !== "object") return base;

  switch (action.type) {
    case "reset":
      return createInitialState(action.overrides || {});
    case "resetFaults":
      return {
        ...base,
        wrongScaleFault: 0,
        overcurrentFault: 0,
        forwardVoltageV: base.forwardVoltageV >= 0.8 ? DEFAULTS.forwardVoltageV : base.forwardVoltageV
      };
    case "set": {
      if (typeof action.key !== "string" || !Object.prototype.hasOwnProperty.call(BOUNDS, action.key)) return base;
      const num = Number(action.value);
      if (!Number.isFinite(num)) return base;
      return sanitizeState({ ...base, [action.key]: num });
    }
    case "toggle": {
      if (action.key === "biasMode") return { ...base, biasMode: base.biasMode ? 0 : 1 };
      if (action.key === "wrongScaleFault") return { ...base, wrongScaleFault: base.wrongScaleFault ? 0 : 1 };
      if (action.key === "overcurrentFault") return { ...base, overcurrentFault: base.overcurrentFault ? 0 : 1 };
      return base;
    }
    case "voltage-adjust": {
      const delta = Number(action.delta);
      if (!Number.isFinite(delta)) return base;
      if (base.biasMode === 0) {
        return sanitizeState({ ...base, forwardVoltageV: base.forwardVoltageV + delta });
      }
      return sanitizeState({ ...base, reverseVoltageV: base.reverseVoltageV + delta });
    }
    default:
      return base;
  }
}

export function evaluate(rawState) {
  const state = sanitizeState(rawState);
  const isReverse = state.biasMode === 1;
  const voltageV = isReverse ? -state.reverseVoltageV : state.forwardVoltageV;
  const Is = CONSTANTS.SATURATION_CURRENT_A.value;

  const exponent = Math.max(-250, Math.min(20, voltageV / N_VT));
  const rawCurrentA = Is * (Math.exp(exponent) - 1);
  const currentA = isReverse ? rawCurrentA : Math.min(0.45, rawCurrentA);
  const currentMa = currentA * 1000;
  const currentUa = currentA * 1e6;

  // Dynamic resistance r_d = dV / dI = n V_T / (|I| + I_s)
  const dynamicResistanceOhm = N_VT / (Math.abs(currentA) + Is);
  const powerMw = Math.abs(voltageV * currentA) * 1000;

  const overcurrentActive = Boolean(state.overcurrentFault) || (!isReverse && currentMa > CONSTANTS.MAX_SAFE_CURRENT_MA.value);
  const wrongScaleActive = Boolean(state.wrongScaleFault);

  const faults = [];
  if (wrongScaleActive) {
    faults.push({
      code: "wrong_meter_scale_mA_vs_uA",
      severity: "warning",
      message: isReverse
        ? "Reverse bias leakage is on the µA scale, but the milliammeter (mA) range is still selected."
        : "Forward current is on the mA scale, but the microammeter (µA) range is mis-selected.",
      hint: "Switch to mA in forward bias and µA in reverse bias before recording."
    });
  }
  if (overcurrentActive) {
    faults.push({
      code: "forward_overcurrent_thermal_runaway",
      severity: "critical",
      message: `Forward current ${currentMa.toFixed(1)} mA exceeds the safe ${CONSTANTS.MAX_SAFE_CURRENT_MA.value.toFixed(0)} mA limit — thermal runaway risk.`,
      hint: "Lower V_F below 0.80 V and press Reset Faults."
    });
  }

  const advisories = [];
  if (!faults.length) {
    if (!isReverse && state.forwardVoltageV >= 0.65 && state.forwardVoltageV <= 0.75) {
      advisories.push(`Near silicon knee voltage (~0.70 V): current rises sharply with r_d = ${dynamicResistanceOhm.toFixed(2)} Ω.`);
    } else if (isReverse) {
      advisories.push(`Reverse bias: depletion layer widens and saturation current holds at ${currentUa.toFixed(3)} µA.`);
    } else if (state.forwardVoltageV < 0.5) {
      advisories.push("Below cut-in knee: junction barrier prevents significant forward current.");
    }
  }

  // Depletion width visual cue (arbitrary scaled µm for UI readout: narrower in forward, wider in reverse)
  const depletionUm = isReverse
    ? Number((1.2 + 0.045 * state.reverseVoltageV).toFixed(2))
    : Number(Math.max(0.18, 1.2 - 1.15 * (state.forwardVoltageV / 0.9)).toFixed(2));

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults[0].hint;

  return {
    biasMode: isReverse ? "reverse" : "forward",
    isReverse,
    voltageV,
    currentA,
    currentMa,
    currentUa,
    displayedCurrentLabel: wrongScaleActive
      ? (isReverse ? `${currentMa.toFixed(2)} mA` : `${currentUa.toFixed(0)} µA`)
      : (isReverse ? `${currentUa.toFixed(3)} µA` : `${currentMa.toFixed(2)} mA`),
    thermalVoltageV: THERMAL_VOLTAGE_V,
    dynamicResistanceOhm,
    powerMw,
    depletionUm,
    kneeVoltageV: CONSTANTS.KNEE_VOLTAGE_V.value,
    overcurrentActive,
    wrongScaleActive,
    faults,
    advisories,
    canLog,
    logBlockReason
  };
}

export function captureReading(rawState) {
  const s = sanitizeState(rawState);
  const d = evaluate(s);
  if (!d.canLog) return null;
  return {
    bias_flag: s.biasMode,
    voltage_v: Number(d.voltageV.toFixed(2)),
    current_mA: Number(d.currentMa.toFixed(3)),
    current_uA: Number(d.currentUa.toFixed(2)),
    dynamic_resistance_ohm: Number(d.dynamicResistanceOhm.toFixed(2)),
    power_mW: Number(d.powerMw.toFixed(2))
  };
}

function unwrapRow(item) {
  if (!item || typeof item !== "object") return null;
  if (item.values && typeof item.values === "object") return item.values;
  return item;
}

export function summarize(readings) {
  const list = Array.isArray(readings) ? readings : (readings ? [readings] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.voltage_v)) && Number.isFinite(Number(r.current_mA)));
  if (!rows.length) {
    return {
      items: [],
      values: {
        knee_voltage_v: null,
        mean_forward_rd_ohm: null,
        max_forward_current_mA: null,
        reverse_saturation_uA: null
      },
      fit: { slope: null, intercept: null, r2: null }
    };
  }

  const fwd = rows.filter((r) => Number(r.voltage_v) > 0 && Number(r.dynamic_resistance_ohm) > 0);
  const rev = rows.filter((r) => Number(r.voltage_v) < 0);
  const meanRd = fwd.length
    ? fwd.reduce((sum, r) => sum + Number(r.dynamic_resistance_ohm), 0) / fwd.length
    : null;
  const maxFwdI = fwd.length
    ? Math.max(...fwd.map((r) => Number(r.current_mA)))
    : null;
  const revSat = rev.length
    ? rev.reduce((sum, r) => sum + Math.abs(Number(r.current_uA)), 0) / rev.length
    : Math.abs(CONSTANTS.SATURATION_CURRENT_A.value * 1e6);

  const values = {
    knee_voltage_v: CONSTANTS.KNEE_VOLTAGE_V.value,
    mean_forward_rd_ohm: meanRd !== null ? Number(meanRd.toFixed(2)) : null,
    max_forward_current_mA: maxFwdI !== null ? Number(maxFwdI.toFixed(2)) : null,
    reverse_saturation_uA: Number(revSat.toFixed(3))
  };

  return {
    items: [
      { key: "knee_voltage_v", label: "Silicon knee (cut-in) voltage", value: values.knee_voltage_v, unit: "V" },
      { key: "mean_forward_rd_ohm", label: "Mean forward dynamic resistance r_d", value: values.mean_forward_rd_ohm, unit: "Ω" },
      { key: "max_forward_current_mA", label: "Peak logged forward current", value: values.max_forward_current_mA, unit: "mA" },
      { key: "reverse_saturation_uA", label: "Reverse saturation current magnitude", value: values.reverse_saturation_uA, unit: "µA" }
    ],
    values,
    fit: { slope: null, intercept: null, r2: null }
  };
}
