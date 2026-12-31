export const CONSTANTS = {
  AIR_REFRACTIVE_INDEX: { value: 1.0, unit: "1", symbol: "n_air" },
  GLASS_REFRACTIVE_INDEX: { value: 1.5, unit: "1", symbol: "n_glass" },
  MIN_PIN_SPACING_CM: { value: 5.0, unit: "cm", symbol: "s_min" },
  MIN_ANGLE_DEG: { value: 30, unit: "°", symbol: "i_min" },
  MAX_ANGLE_DEG: { value: 60, unit: "°", symbol: "i_max" }
};

export const BOUNDS = {
  angleIncidenceDeg: { min: 15, max: 75, step: 1 },
  thicknessCm: { min: 3.0, max: 10.0, step: 0.5 },
  refractiveIndex: { min: 1.3, max: 1.8, step: 0.05 },
  pinSpacingCm: { min: 2.0, max: 12.0, step: 0.5 },
  pinsTooCloseFault: { min: 0, max: 1, step: 1 }
};

export const DEFAULTS = Object.freeze({
  angleIncidenceDeg: 45,
  thicknessCm: 6.0,
  refractiveIndex: 1.5,
  pinSpacingCm: 6.0,
  pinsTooCloseFault: 0
});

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
    angleIncidenceDeg: snapToStep(s.angleIncidenceDeg ?? DEFAULTS.angleIncidenceDeg, BOUNDS.angleIncidenceDeg.min, BOUNDS.angleIncidenceDeg.max, BOUNDS.angleIncidenceDeg.step),
    thicknessCm: snapToStep(s.thicknessCm ?? DEFAULTS.thicknessCm, BOUNDS.thicknessCm.min, BOUNDS.thicknessCm.max, BOUNDS.thicknessCm.step),
    refractiveIndex: snapToStep(s.refractiveIndex ?? DEFAULTS.refractiveIndex, BOUNDS.refractiveIndex.min, BOUNDS.refractiveIndex.max, BOUNDS.refractiveIndex.step),
    pinSpacingCm: snapToStep(s.pinSpacingCm ?? DEFAULTS.pinSpacingCm, BOUNDS.pinSpacingCm.min, BOUNDS.pinSpacingCm.max, BOUNDS.pinSpacingCm.step),
    pinsTooCloseFault: s.pinsTooCloseFault ? 1 : 0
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
        pinsTooCloseFault: 0,
        pinSpacingCm: Math.max(CONSTANTS.MIN_PIN_SPACING_CM.value, base.pinSpacingCm),
        angleIncidenceDeg: Math.max(CONSTANTS.MIN_ANGLE_DEG.value, Math.min(CONSTANTS.MAX_ANGLE_DEG.value, base.angleIncidenceDeg))
      };
    case "set": {
      if (typeof action.key !== "string" || !Object.prototype.hasOwnProperty.call(BOUNDS, action.key)) return base;
      const num = Number(action.value);
      if (!Number.isFinite(num)) return base;
      return sanitizeState({ ...base, [action.key]: num });
    }
    case "toggle":
      if (action.key === "pinsTooCloseFault") return { ...base, pinsTooCloseFault: base.pinsTooCloseFault ? 0 : 1 };
      return base;
    case "angle-adjust": {
      const delta = Number(action.delta);
      if (!Number.isFinite(delta)) return base;
      return sanitizeState({ ...base, angleIncidenceDeg: base.angleIncidenceDeg + delta });
    }
    default:
      return base;
  }
}

export function evaluate(rawState) {
  const state = sanitizeState(rawState);
  const iRad = (state.angleIncidenceDeg * Math.PI) / 180;
  const sinI = Math.sin(iRad);
  const sinR = Math.max(0, Math.min(1, sinI / state.refractiveIndex));
  const rRad = Math.asin(sinR);
  const rDeg = (rRad * 180) / Math.PI;
  const thicknessM = state.thicknessCm / 100;
  const displacementM = (thicknessM * Math.sin(iRad - rRad)) / Math.max(1e-6, Math.cos(rRad));
  const displacementCm = displacementM * 100;
  const measuredN = sinR > 1e-6 ? sinI / sinR : state.refractiveIndex;

  const pinsTooClose = Boolean(state.pinsTooCloseFault) || state.pinSpacingCm < CONSTANTS.MIN_PIN_SPACING_CM.value;
  const angleOutside = state.angleIncidenceDeg < CONSTANTS.MIN_ANGLE_DEG.value || state.angleIncidenceDeg > CONSTANTS.MAX_ANGLE_DEG.value;

  const faults = [];
  if (pinsTooClose) {
    faults.push({
      code: "pins_too_close_angular_error",
      severity: "warning",
      message: `Optical pins are spaced only ${state.pinSpacingCm.toFixed(1)} cm apart (or fault forced) — angular sighting error is amplified.`,
      hint: "Separate pins to at least 5.0 cm and clear the pin-spacing fault."
    });
  }
  if (angleOutside) {
    faults.push({
      code: "angle_i_outside_30_60_deg",
      severity: "warning",
      message: `Angle of incidence ${state.angleIncidenceDeg}° is outside the recommended 30°–60° band.`,
      hint: "Set angle of incidence i between 30° and 60° for reliable lateral displacement readings."
    });
  }

  const advisories = [];
  if (!faults.length) {
    advisories.push(`Snell's law verified: sin i / sin r = ${measuredN.toFixed(3)}, emergent angle e = ${state.angleIncidenceDeg}° (parallel to incident ray).`);
  }

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults[0].hint;

  return {
    angleIncidenceDeg: state.angleIncidenceDeg,
    angleRefractionDeg: rDeg,
    angleEmergenceDeg: state.angleIncidenceDeg,
    sinI,
    sinR,
    measuredN,
    thicknessM,
    displacementM,
    displacementCm,
    pinsTooClose,
    angleOutside,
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
    angle_i_deg: s.angleIncidenceDeg,
    angle_r_deg: Number(d.angleRefractionDeg.toFixed(2)),
    angle_e_deg: d.angleEmergenceDeg,
    sin_i: Number(d.sinI.toFixed(4)),
    sin_r: Number(d.sinR.toFixed(4)),
    displacement_cm: Number(d.displacementCm.toFixed(3))
  };
}

function unwrapRow(item) {
  if (!item || typeof item !== "object") return null;
  if (item.values && typeof item.values === "object") return item.values;
  return item;
}

function linearFit(points) {
  if (points.length < 2) return { slope: null, intercept: null, r2: null };
  const n = points.length;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  const my = points.reduce((s, p) => s + p.y, 0) / n;
  let num = 0; let den = 0;
  for (const p of points) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; }
  if (den <= 1e-12) return { slope: null, intercept: null, r2: null };
  const slope = num / den;
  const intercept = my - slope * mx;
  const ssTot = points.reduce((s, p) => s + (p.y - my) ** 2, 0);
  const ssRes = points.reduce((s, p) => s + (p.y - (slope * p.x + intercept)) ** 2, 0);
  const r2 = ssTot > 1e-12 ? Math.max(0, 1 - ssRes / ssTot) : 1;
  return { slope: Number(slope.toFixed(4)), intercept: Number(intercept.toFixed(4)), r2: Number(r2.toFixed(5)) };
}

export function summarize(readings) {
  const list = Array.isArray(readings) ? readings : (readings ? [readings] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.sin_i)) && Number.isFinite(Number(r.sin_r)) && Number(r.sin_r) > 0);
  if (!rows.length) {
    return {
      items: [],
      values: { mean_n: null, true_n: CONSTANTS.GLASS_REFRACTIVE_INDEX.value, mean_displacement_cm: null, percent_error: null },
      fit: { slope: null, intercept: null, r2: null }
    };
  }
  const nVals = rows.map((r) => Number(r.sin_i) / Number(r.sin_r));
  const meanN = nVals.reduce((a, b) => a + b, 0) / nVals.length;
  const meanD = rows.reduce((a, r) => a + Number(r.displacement_cm || 0), 0) / rows.length;
  const trueN = CONSTANTS.GLASS_REFRACTIVE_INDEX.value;
  const pctErr = (Math.abs(meanN - trueN) / trueN) * 100;
  const fit = linearFit(rows.map((r) => ({ x: Number(r.sin_r), y: Number(r.sin_i) })));
  const values = {
    mean_n: Number(meanN.toFixed(3)),
    true_n: trueN,
    mean_displacement_cm: Number(meanD.toFixed(3)),
    percent_error: Number(pctErr.toFixed(2))
  };
  return {
    items: [
      { key: "mean_n", label: "Mean measured refractive index n", value: values.mean_n, unit: "1" },
      { key: "true_n", label: "Reference refractive index n", value: values.true_n, unit: "1" },
      { key: "mean_displacement_cm", label: "Mean lateral displacement d", value: values.mean_displacement_cm, unit: "cm" },
      { key: "percent_error", label: "Percentage error in n", value: values.percent_error, unit: "%" }
    ],
    values,
    fit
  };
}
