export const CONSTANTS = {
  LENS_F_CM: 15.0,
  LENS_F_M: 0.15,
  TRUE_R_CM: 20.0,
  TRUE_F_CM: 10.0
};

export const BOUNDS = {
  objectDistCm: { min: 20, max: 50, step: 1, default: 30 },
  lensMirrorGapCm: { min: 4, max: 40, step: 1, default: 10 }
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
    lensMirrorGapCm: BOUNDS.lensMirrorGapCm.default,
    objectDistM: BOUNDS.objectDistCm.default / 100,
    lensMirrorGapM: BOUNDS.lensMirrorGapCm.default / 100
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
  const lensMirrorGapCm = snapToStep(
    finiteOr(s.lensMirrorGapCm, base.lensMirrorGapCm),
    BOUNDS.lensMirrorGapCm.step,
    BOUNDS.lensMirrorGapCm.min,
    BOUNDS.lensMirrorGapCm.max
  );
  return {
    objectDistCm,
    lensMirrorGapCm,
    objectDistM: Number((objectDistCm / 100).toFixed(4)),
    lensMirrorGapM: Number((lensMirrorGapCm / 100).toFixed(4))
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  // Real image formed by convex lens alone (u = -objectDistM, f_L = +0.15 m)
  const uM = -s.objectDistM;
  const vLensM = 1 / (1 / CONSTANTS.LENS_F_M + 1 / uM);
  const xImageCm = vLensM * 100;
  const xMirrorCm = s.lensMirrorGapCm;
  const radiusCm = xImageCm - xMirrorCm;
  const focalLengthCm = radiusCm / 2;

  const faults = [];
  if (xMirrorCm >= xImageCm) {
    faults.push({
      code: "lens_mirror_gap_exceeds_image_distance",
      severity: "critical",
      message: `Mirror position x_m = ${xMirrorCm.toFixed(1)} cm exceeds the lens-only image distance x_i = ${xImageCm.toFixed(1)} cm.`,
      hint: "Move the convex mirror closer to the lens so x_m < x_i and rays hit the mirror normally."
    });
  }

  const advisories = [];
  if (!faults.length) {
    const diff = Math.abs(radiusCm - CONSTANTS.TRUE_R_CM);
    if (diff <= 0.6) {
      advisories.push(`Exact normal incidence achieved: R = ${radiusCm.toFixed(1)} cm → f = R/2 = +${focalLengthCm.toFixed(1)} cm.`);
    } else if (radiusCm > CONSTANTS.TRUE_R_CM) {
      advisories.push(`Increase mirror gap slightly toward ${(xImageCm - CONSTANTS.TRUE_R_CM).toFixed(1)} cm so reflected rays retrace back onto the object pin.`);
    } else {
      advisories.push(`Decrease mirror gap toward ${(xImageCm - CONSTANTS.TRUE_R_CM).toFixed(1)} cm to match the mirror centre of curvature.`);
    }
  }

  const canLog = faults.length === 0;
  return {
    objectDistCm: s.objectDistCm,
    xMirrorCm: Number(xMirrorCm.toFixed(2)),
    xImageCm: Number(xImageCm.toFixed(2)),
    radiusCm: Number(radiusCm.toFixed(2)),
    focalLengthCm: Number(focalLengthCm.toFixed(2)),
    trueFocalLengthCm: CONSTANTS.TRUE_F_CM,
    trueRadiusCm: CONSTANTS.TRUE_R_CM,
    isRetracing: Math.abs(radiusCm - CONSTANTS.TRUE_R_CM) <= 0.6,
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
    return normalizeState({ ...s, lensMirrorGapCm: Math.min(BOUNDS.lensMirrorGapCm.max, Math.max(BOUNDS.lensMirrorGapCm.min, 10)) });
  }
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "mirror-adjust") {
    const delta = finiteOr(action.delta, 0);
    return normalizeState({ ...s, lensMirrorGapCm: s.lensMirrorGapCm + delta });
  }
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    object_dist_cm: d.objectDistCm,
    x_mirror_cm: d.xMirrorCm,
    x_image_cm: d.xImageCm,
    radius_cm: d.radiusCm,
    focal_length_cm: d.focalLengthCm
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
  const meanF = rows.reduce((a, r) => a + Number(r.focal_length_cm), 0) / rows.length;
  const pctErr = Math.abs((meanF - CONSTANTS.TRUE_F_CM) / CONSTANTS.TRUE_F_CM) * 100;
  let fit = null;
  const pts = rows
    .filter((r) => Number.isFinite(Number(r.x_mirror_cm)) && Number.isFinite(Number(r.x_image_cm)))
    .map((r) => ({ x: Number(r.x_mirror_cm), y: Number(r.x_image_cm) }));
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
