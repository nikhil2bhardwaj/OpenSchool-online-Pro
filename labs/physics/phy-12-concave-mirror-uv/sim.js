export const CONSTANTS = {
  TRUE_FOCAL_LENGTH_CM: { value: -15.0, unit: "cm", symbol: "f" },
  RADIUS_OF_CURVATURE_CM: { value: -30.0, unit: "cm", symbol: "R" },
  BENCH_LEAST_COUNT_CM: { value: 0.1, unit: "cm", symbol: "LC" }
};

export const BOUNDS = {
  objectDistCm: { min: 8, max: 60, step: 1 },
  indexErrorCm: { min: -2.0, max: 2.0, step: 0.5 },
  parallaxFault: { min: 0, max: 1, step: 1 },
  indexErrorFault: { min: 0, max: 1, step: 1 }
};

export const DEFAULTS = Object.freeze({
  objectDistCm: 30,
  indexErrorCm: 0.0,
  parallaxFault: 0,
  indexErrorFault: 0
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
    objectDistCm: snapToStep(s.objectDistCm ?? DEFAULTS.objectDistCm, BOUNDS.objectDistCm.min, BOUNDS.objectDistCm.max, BOUNDS.objectDistCm.step),
    indexErrorCm: snapToStep(s.indexErrorCm ?? DEFAULTS.indexErrorCm, BOUNDS.indexErrorCm.min, BOUNDS.indexErrorCm.max, BOUNDS.indexErrorCm.step),
    parallaxFault: s.parallaxFault ? 1 : 0,
    indexErrorFault: s.indexErrorFault ? 1 : 0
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
        parallaxFault: 0,
        indexErrorFault: 0,
        indexErrorCm: 0.0,
        objectDistCm: base.objectDistCm <= Math.abs(CONSTANTS.TRUE_FOCAL_LENGTH_CM.value) ? DEFAULTS.objectDistCm : base.objectDistCm
      };
    case "set": {
      if (typeof action.key !== "string" || !Object.prototype.hasOwnProperty.call(BOUNDS, action.key)) return base;
      const num = Number(action.value);
      if (!Number.isFinite(num)) return base;
      return sanitizeState({ ...base, [action.key]: num });
    }
    case "toggle":
      if (action.key === "parallaxFault") return { ...base, parallaxFault: base.parallaxFault ? 0 : 1 };
      if (action.key === "indexErrorFault") return { ...base, indexErrorFault: base.indexErrorFault ? 0 : 1 };
      return base;
    case "object-adjust": {
      const delta = Number(action.delta);
      if (!Number.isFinite(delta)) return base;
      return sanitizeState({ ...base, objectDistCm: base.objectDistCm + delta });
    }
    default:
      return base;
  }
}

export function evaluate(rawState) {
  const state = sanitizeState(rawState);
  const fTrueCm = CONSTANTS.TRUE_FOCAL_LENGTH_CM.value; // -15 cm
  const uCm = -state.objectDistCm;
  const fM = fTrueCm / 100;
  const uM = uCm / 100;
  const invVM = 1 / fM - 1 / uM;
  const isVirtual = Math.abs(uCm) <= Math.abs(fTrueCm);
  const vTrueCm = Math.abs(invVM) > 1e-6 ? (1 / invVM) * 100 : 1e4;

  // Bias observed u, v when uncorrected index error fault is toggled
  const errOffset = state.indexErrorFault ? (state.indexErrorCm || 1.5) : state.indexErrorCm;
  const uObsCm = uCm - errOffset;
  const vObsCm = isVirtual ? vTrueCm : vTrueCm - errOffset;
  const fCalcCm = !isVirtual && Math.abs(uObsCm + vObsCm) > 1e-6 ? (uObsCm * vObsCm) / (uObsCm + vObsCm) : fTrueCm;
  const magnification = Math.abs(uCm) > 1e-6 ? -vTrueCm / uCm : -1;

  const hasVirtual = isVirtual;
  const hasParallax = Boolean(state.parallaxFault);
  const hasIndexErr = Boolean(state.indexErrorFault) || Math.abs(state.indexErrorCm) > 0;

  const faults = [];
  if (hasVirtual) {
    faults.push({
      code: "object_inside_focus_virtual_image",
      severity: "critical",
      message: `Object |u| = ${state.objectDistCm.toFixed(0)} cm is inside focus |f| = 15 cm — image is virtual and behind the mirror.`,
      hint: "Move the object needle beyond 15 cm (ideally 22–50 cm) to get a real inverted image."
    });
  }
  if (hasParallax) {
    faults.push({
      code: "parallax_between_pin_and_image",
      severity: "warning",
      message: "Lateral parallax remains between the inverted image and the image needle tip.",
      hint: "Remove parallax so both tips move together before logging."
    });
  }
  if (hasIndexErr) {
    faults.push({
      code: "index_error_uncorrected",
      severity: "warning",
      message: `Uncorrected optical bench index error (${errOffset >= 0 ? "+" : ""}${errOffset.toFixed(1)} cm) shifts u, v, and calculated f.`,
      hint: "Correct bench index error to 0.0 cm before recording."
    });
  }

  const advisories = [];
  if (!faults.length) {
    if (state.objectDistCm === 30) advisories.push("At centre of curvature (u = −2f = −30 cm): real inverted image forms right at v = −30 cm (m = −1.00).");
    else advisories.push(`Real inverted image formed at v = ${vTrueCm.toFixed(2)} cm (m = ${magnification.toFixed(2)}).`);
  }

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults[0].hint;

  return {
    uCm: uObsCm,
    vCm: vObsCm,
    uTrueCm: uCm,
    vTrueCm,
    invU: uObsCm !== 0 ? 1 / uObsCm : 0,
    invV: vObsCm !== 0 && Number.isFinite(vObsCm) ? 1 / vObsCm : 0,
    focalLengthCm: fCalcCm,
    magnification,
    isVirtual,
    errOffset,
    faults,
    advisories,
    canLog,
    logBlockReason
  };
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    u_cm: Number(d.uCm.toFixed(1)),
    v_cm: Number(d.vCm.toFixed(2)),
    inv_u_cm: Number(d.invU.toFixed(4)),
    inv_v_cm: Number(d.invV.toFixed(4)),
    focal_length_cm: Number(d.focalLengthCm.toFixed(2)),
    magnification: Number(d.magnification.toFixed(2))
  };
}

function unwrapRow(item) {
  if (!item || typeof item !== "object") return null;
  if (item.values && typeof item.values === "object") return item.values;
  return item;
}

export function summarize(readings) {
  const list = Array.isArray(readings) ? readings : (readings ? [readings] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.focal_length_cm)));
  if (!rows.length) {
    return {
      items: [],
      values: { mean_focal_length_cm: null, true_focal_length_cm: CONSTANTS.TRUE_FOCAL_LENGTH_CM.value, percent_error: null },
      fit: { slope: null, intercept: null, r2: null }
    };
  }
  const meanF = rows.reduce((a, r) => a + Number(r.focal_length_cm), 0) / rows.length;
  const trueF = CONSTANTS.TRUE_FOCAL_LENGTH_CM.value;
  const pctErr = (Math.abs(meanF - trueF) / Math.abs(trueF)) * 100;
  let fit = { slope: null, intercept: null, r2: null };
  if (rows.length >= 2) {
    const pts = rows.map((r) => ({ x: Number(r.inv_u_cm), y: Number(r.inv_v_cm) }));
    const mx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
    const my = pts.reduce((s, p) => s + p.y, 0) / pts.length;
    let num = 0; let den = 0;
    for (const p of pts) { num += (p.x - mx) * (p.y - my); den += (p.x - mx) ** 2; }
    if (den > 1e-12) {
      const slope = num / den;
      const intercept = my - slope * mx;
      fit = { slope: Number(slope.toFixed(4)), intercept: Number(intercept.toFixed(4)), r2: 1 };
    }
  }
  const values = {
    mean_focal_length_cm: Number(meanF.toFixed(2)),
    true_focal_length_cm: trueF,
    percent_error: Number(pctErr.toFixed(2))
  };
  return {
    items: [
      { key: "mean_focal_length_cm", label: "Mean measured focal length f", value: values.mean_focal_length_cm, unit: "cm" },
      { key: "true_focal_length_cm", label: "True focal length f", value: values.true_focal_length_cm, unit: "cm" },
      { key: "percent_error", label: "Percentage error in f", value: values.percent_error, unit: "%" }
    ],
    values,
    fit
  };
}
