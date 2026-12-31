export const CONSTANTS = {
  TRUE_F_CONCAVE_CM: -20.0,
  TRUE_F_CONCAVE_M: -0.2,
  AUX_F_CM: 15.0
};

export const BOUNDS = {
  firstImagePosCm: { min: 22, max: 45, step: 1, default: 30 },
  lensSepCm: { min: 5, max: 28, step: 1, default: 20 }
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
    firstImagePosCm: BOUNDS.firstImagePosCm.default,
    lensSepCm: BOUNDS.lensSepCm.default,
    firstImagePosM: BOUNDS.firstImagePosCm.default / 100,
    lensSepM: BOUNDS.lensSepCm.default / 100
  };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  const firstImagePosCm = snapToStep(
    finiteOr(s.firstImagePosCm, base.firstImagePosCm),
    BOUNDS.firstImagePosCm.step,
    BOUNDS.firstImagePosCm.min,
    BOUNDS.firstImagePosCm.max
  );
  const lensSepCm = snapToStep(
    finiteOr(s.lensSepCm, base.lensSepCm),
    BOUNDS.lensSepCm.step,
    BOUNDS.lensSepCm.min,
    BOUNDS.lensSepCm.max
  );
  return {
    firstImagePosCm,
    lensSepCm,
    firstImagePosM: Number((firstImagePosCm / 100).toFixed(4)),
    lensSepM: Number((lensSepCm / 100).toFixed(4))
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const uVirtualCm = s.firstImagePosCm - s.lensSepCm;
  const fTrueCm = CONSTANTS.TRUE_F_CONCAVE_CM;
  const fTrueM = CONSTANTS.TRUE_F_CONCAVE_M;
  const uM = uVirtualCm / 100;

  const faults = [];
  let vImageCm = 0;
  let invU = 0;
  let invV = 0;
  let fConcaveCm = fTrueCm;
  let isDiverging = false;

  if (uVirtualCm <= 0) {
    isDiverging = true;
    faults.push({
      code: "virtual_object_distance_exceeds_f_concave",
      severity: "critical",
      message: `Concave lens sits past x_i1 (u = ${uVirtualCm.toFixed(1)} cm ≤ 0).`,
      hint: "Keep x_L2 < x_i1 with separation 0 < u < 20 cm to obtain a real final image."
    });
  } else {
    const invVM = 1 / fTrueM + 1 / uM;
    if (invVM <= 1e-6) {
      isDiverging = true;
      invU = 1 / uVirtualCm;
      invV = invVM / 100;
      vImageCm = Math.abs(invVM) > 1e-6 ? (1 / invVM) * 100 : -999;
      faults.push({
        code: "virtual_object_distance_exceeds_f_concave",
        severity: "critical",
        message: `Virtual object distance u = +${uVirtualCm.toFixed(1)} cm ≥ |f_concave| = 20.0 cm — emergent rays diverge.`,
        hint: "Move the concave lens closer to x_i1 so u < 20 cm and the final image is real."
      });
    } else {
      const vM = 1 / invVM;
      vImageCm = vM * 100;
      invU = 1 / uVirtualCm;
      invV = 1 / vImageCm;
      fConcaveCm = (uVirtualCm * vImageCm) / (uVirtualCm - vImageCm);
    }
  }

  const advisories = [];
  if (!faults.length) {
    advisories.push(`Real final image forms at v = +${vImageCm.toFixed(1)} cm behind L₂, confirming f_concave = ${fConcaveCm.toFixed(1)} cm.`);
  }

  const canLog = faults.length === 0;
  return {
    firstImagePosCm: s.firstImagePosCm,
    lensSepCm: s.lensSepCm,
    uVirtualCm: Number(uVirtualCm.toFixed(2)),
    vImageCm: Number(vImageCm.toFixed(2)),
    invU: Number(invU.toFixed(4)),
    invV: Number(invV.toFixed(4)),
    fConcaveCm: Number(fConcaveCm.toFixed(2)),
    trueFConcaveCm: CONSTANTS.TRUE_F_CONCAVE_CM,
    isDiverging,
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
  if (action.type === "resetFaults") {
    return normalizeState({ ...s, lensSepCm: Math.max(BOUNDS.lensSepCm.min, Math.min(BOUNDS.lensSepCm.max, s.firstImagePosCm - 10)) });
  }
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "lens-adjust") {
    const delta = finiteOr(action.delta, 0);
    return normalizeState({ ...s, lensSepCm: s.lensSepCm + delta });
  }
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    u_virtual_cm: d.uVirtualCm,
    v_image_cm: d.vImageCm,
    inv_u: d.invU,
    inv_v: d.invV,
    f_concave_cm: d.fConcaveCm
  };
}

function unwrapRow(r) {
  if (!r || typeof r !== "object") return null;
  return r.values && typeof r.values === "object" ? r.values : r;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.f_concave_cm)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean concave focal length f_c", value: "—", unit: "cm" },
        { label: "True focal length", value: CONSTANTS.TRUE_F_CONCAVE_CM.toFixed(2), unit: "cm" },
        { label: "Percent error", value: "—", unit: "%" }
      ],
      values: { mean_f_concave_cm: null, true_f_concave_cm: CONSTANTS.TRUE_F_CONCAVE_CM, percent_error: null },
      fit: null
    };
  }
  const meanF = rows.reduce((a, r) => a + Number(r.f_concave_cm), 0) / rows.length;
  const pctErr = Math.abs((meanF - CONSTANTS.TRUE_F_CONCAVE_CM) / Math.abs(CONSTANTS.TRUE_F_CONCAVE_CM)) * 100;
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
      fit = { slope: Number(slope.toFixed(4)), intercept: Number((my - slope * mx).toFixed(4)) };
    }
  }
  return {
    items: [
      { label: "Mean concave focal length f_c", value: meanF.toFixed(2), unit: "cm" },
      { label: "True focal length", value: CONSTANTS.TRUE_F_CONCAVE_CM.toFixed(2), unit: "cm" },
      { label: "Percent error", value: pctErr.toFixed(2), unit: "%" }
    ],
    values: {
      mean_f_concave_cm: Number(meanF.toFixed(2)),
      true_f_concave_cm: CONSTANTS.TRUE_F_CONCAVE_CM,
      percent_error: Number(pctErr.toFixed(2))
    },
    fit
  };
}
