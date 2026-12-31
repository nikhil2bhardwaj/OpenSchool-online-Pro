export const CONSTANTS = {
  TRUE_F_CM: 15.0,
  TRUE_F_M: 0.15,
  PIN_HEIGHT_CM: 6.0
};

export const BOUNDS = {
  objectDistCm: { min: 18, max: 60, step: 1, default: 30 },
  pinOffsetCm: { min: -4, max: 4, step: 0.5, default: 0 },
  signConventionFault: { min: 0, max: 1, step: 1, default: 0 },
  pinOffAxisFault: { min: 0, max: 1, step: 1, default: 0 }
};

export function snapToStep(value, step, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  const clamped = Math.max(min, Math.min(max, n));
  if (!Number.isFinite(step) || step <= 0) return clamped;
  const scaled = clamped / step;
  const rounded = scaled >= 0 ? Math.floor(scaled + 0.5) : Math.ceil(scaled - 0.5);
  return Math.max(min, Math.min(max, Number((rounded * step).toFixed(6))));
}

function finiteOr(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

export function createInitialState() {
  return {
    objectDistCm: BOUNDS.objectDistCm.default,
    objectDistM: BOUNDS.objectDistCm.default / 100,
    pinOffsetCm: BOUNDS.pinOffsetCm.default,
    signConventionFault: 0,
    pinOffAxisFault: 0
  };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  const objectDistCm = snapToStep(
    finiteOr(s.objectDistCm, base.objectDistCm),
    BOUNDS.objectDistCm.step,
    BOUNDS.objectDistCm.min,
    BOUNDS.objectDistCm.max
  );
  const pinOffsetCm = snapToStep(
    finiteOr(s.pinOffsetCm, base.pinOffsetCm),
    BOUNDS.pinOffsetCm.step,
    BOUNDS.pinOffsetCm.min,
    BOUNDS.pinOffsetCm.max
  );
  const signConventionFault = s.signConventionFault ? 1 : 0;
  const pinOffAxisFault = s.pinOffAxisFault ? 1 : 0;
  return {
    objectDistCm,
    objectDistM: Number((objectDistCm / 100).toFixed(4)),
    pinOffsetCm,
    signConventionFault,
    pinOffAxisFault
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const fTrueM = CONSTANTS.TRUE_F_M;
  const uTrueM = -s.objectDistM;
  // Thin lens formula: 1/v = 1/f + 1/u
  const invVM = (1 / fTrueM) + (1 / uTrueM);
  const vTrueM = 1 / invVM;
  const vTrueCm = vTrueM * 100;
  const uTrueCm = uTrueM * 100;

  const signError = s.signConventionFault === 1;
  const offAxis = s.pinOffAxisFault === 1 || Math.abs(s.pinOffsetCm) >= 1.5;

  // Reported quantities reflect student fault errors if active
  const uReportedCm = signError ? Math.abs(uTrueCm) : uTrueCm;
  const vReportedCm = Number(vTrueCm.toFixed(2));
  const fDenom = uReportedCm - vReportedCm;
  const fCalcCm = Math.abs(fDenom) > 1e-6 ? (uReportedCm * vReportedCm) / fDenom : null;
  const magnification = vTrueCm / uTrueCm;
  const invU = 1 / uReportedCm;
  const invV = 1 / vReportedCm;
  const effectiveOffsetCm = s.pinOffAxisFault === 1 && Math.abs(s.pinOffsetCm) < 1.5 ? 2.5 : s.pinOffsetCm;

  const faults = [];
  if (signError) {
    faults.push({
      code: "sign_convention_error_positive_u",
      severity: "critical",
      message: `Object distance entered as +${uReportedCm.toFixed(1)} cm instead of −${Math.abs(uTrueCm).toFixed(1)} cm.`,
      hint: "By the New Cartesian convention, real objects in front of the lens have negative u, yielding f = +15.0 cm."
    });
  }
  if (offAxis) {
    faults.push({
      code: "pin_height_off_principal_axis",
      severity: "warning",
      message: `Pin tip is offset by ${effectiveOffsetCm >= 0 ? "+" : ""}${effectiveOffsetCm.toFixed(1)} cm from the principal axis.`,
      hint: "Set pin offset Δy to 0.0 cm so the object and image tips lie symmetrically along the optical axis."
    });
  }

  const advisories = [];
  if (!faults.length) {
    if (Math.abs(s.objectDistCm - 30) <= 0.5) {
      advisories.push("At 2f (u = −30 cm): sharp real inverted image forms symmetrically at v = +30.0 cm (m = −1.00).");
    } else if (s.objectDistCm > 30) {
      advisories.push(`Object beyond 2f: diminished real inverted image forms between F′ and 2F′ at v = +${vTrueCm.toFixed(1)} cm.`);
    } else {
      advisories.push(`Object between F and 2F: magnified real inverted image forms beyond 2F′ at v = +${vTrueCm.toFixed(1)} cm.`);
    }
  }

  const canLog = faults.length === 0;
  const logBlockReason = canLog ? "" : faults[0].hint;

  return {
    uCm: Number(uReportedCm.toFixed(2)),
    vCm: vReportedCm,
    uTrueCm: Number(uTrueCm.toFixed(2)),
    vTrueCm: vReportedCm,
    invU: Number(invU.toFixed(4)),
    invV: Number(invV.toFixed(4)),
    focalLengthCm: fCalcCm === null || !Number.isFinite(fCalcCm) ? null : Number(fCalcCm.toFixed(2)),
    trueFocalLengthCm: CONSTANTS.TRUE_F_CM,
    magnification: Number(magnification.toFixed(2)),
    effectiveOffsetCm: Number(effectiveOffsetCm.toFixed(1)),
    faults,
    advisories,
    canLog,
    logBlockReason
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") {
    return normalizeState({ ...s, signConventionFault: 0, pinOffAxisFault: 0, pinOffsetCm: 0 });
  }
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "signConventionFault" || action.key === "pinOffAxisFault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "object-adjust") {
    const delta = finiteOr(action.delta, 0);
    return normalizeState({ ...s, objectDistCm: s.objectDistCm + delta });
  }
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    u_cm: d.uCm,
    v_cm: d.vCm,
    inv_u: d.invU,
    inv_v: d.invV,
    focal_length_cm: d.focalLengthCm,
    magnification: d.magnification
  };
}

function unwrapRow(r) {
  if (!r || typeof r !== "object") return null;
  return r.values && typeof r.values === "object" ? r.values : r;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.focal_length_cm)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean focal length f", value: "—", unit: "cm" },
        { label: "True focal length", value: CONSTANTS.TRUE_F_CM.toFixed(2), unit: "cm" },
        { label: "Percent error", value: "—", unit: "%" }
      ],
      values: { mean_focal_length_cm: null, true_focal_length_cm: CONSTANTS.TRUE_F_CM, percent_error: null },
      fit: null
    };
  }
  const fVals = rows.map((r) => Number(r.focal_length_cm));
  const meanF = fVals.reduce((a, b) => a + b, 0) / fVals.length;
  const pctErr = Math.abs((meanF - CONSTANTS.TRUE_F_CM) / CONSTANTS.TRUE_F_CM) * 100;

  let fit = null;
  const pts = rows
    .filter((r) => Number.isFinite(Number(r.inv_u)) && Number.isFinite(Number(r.inv_v)))
    .map((r) => ({ x: Number(r.inv_u), y: Number(r.inv_v) }));
  if (pts.length >= 2) {
    const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length;
    const my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    const num = pts.reduce((a, p) => a + (p.x - mx) * (p.y - my), 0);
    const den = pts.reduce((a, p) => a + (p.x - mx) ** 2, 0);
    if (den > 1e-12) {
      const slope = num / den;
      const intercept = my - slope * mx;
      fit = { slope: Number(slope.toFixed(4)), intercept: Number(intercept.toFixed(4)) };
    }
  }

  return {
    items: [
      { label: "Mean focal length f", value: meanF.toFixed(2), unit: "cm" },
      { label: "True focal length", value: CONSTANTS.TRUE_F_CM.toFixed(2), unit: "cm" },
      { label: "Percent error", value: pctErr.toFixed(2), unit: "%" }
    ],
    values: {
      mean_focal_length_cm: Number(meanF.toFixed(2)),
      true_focal_length_cm: CONSTANTS.TRUE_F_CM,
      percent_error: Number(pctErr.toFixed(2))
    },
    fit
  };
}
