export const CONSTANTS = {
  BASE_R1_CM: 2.0,
  TRUE_MU: 1.5,
  BACKLASH_OFFSET_CM: 0.25,
  VERNIER_LC_CM: 0.001
};

export const BOUNDS = {
  slab_thickness_cm: { min: 3.0, max: 9.0, step: 0.5, default: 6.0 },
  microscope_height_cm: { min: 1.0, max: 12.0, step: 0.1, default: 4.0 },
  backlash_error: { min: 0, max: 1, step: 1, default: 0 },
  swap_r2_r3: { min: 0, max: 1, step: 1, default: 0 }
};

export function snapToStep(value, step, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  const clamped = Number.isFinite(min) && Number.isFinite(max)
    ? Math.max(min, Math.min(max, n))
    : n;
  if (!Number.isFinite(step) || step <= 0) return clamped;
  const scaled = clamped / step;
  const rounded = scaled >= 0 ? Math.floor(scaled + 0.5) : Math.ceil(scaled - 0.5);
  const out = Number((rounded * step).toFixed(6));
  return Number.isFinite(min) && Number.isFinite(max)
    ? Math.max(min, Math.min(max, out))
    : out;
}

function finiteOr(v, fallback) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function round(v, d = 3) {
  return Number(v.toFixed(d));
}

export function createInitialState() {
  return {
    slab_thickness_cm: BOUNDS.slab_thickness_cm.default,
    microscope_height_cm: BOUNDS.microscope_height_cm.default,
    backlash_error: 0,
    swap_r2_r3: 0
  };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    slab_thickness_cm: snapToStep(
      finiteOr(s.slab_thickness_cm, base.slab_thickness_cm),
      BOUNDS.slab_thickness_cm.step,
      BOUNDS.slab_thickness_cm.min,
      BOUNDS.slab_thickness_cm.max
    ),
    microscope_height_cm: snapToStep(
      finiteOr(s.microscope_height_cm, base.microscope_height_cm),
      BOUNDS.microscope_height_cm.step,
      BOUNDS.microscope_height_cm.min,
      BOUNDS.microscope_height_cm.max
    ),
    backlash_error: s.backlash_error ? 1 : 0,
    swap_r2_r3: s.swap_r2_r3 ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const t = s.slab_thickness_cm;
  const r1 = CONSTANTS.BASE_R1_CM;
  const r3True = r1 + t;
  const r2True = r1 + t * (1 - 1 / CONSTANTS.TRUE_MU);

  const backlashDelta = s.backlash_error === 1 ? CONSTANTS.BACKLASH_OFFSET_CM : 0;
  const r2Measured = r2True + backlashDelta;

  const r2 = s.swap_r2_r3 === 1 ? r3True : r2Measured;
  const r3 = s.swap_r2_r3 === 1 ? r2Measured : r3True;

  const realDepth = r3 - r1;
  const apparentDepth = r3 - r2;
  const normalShift = r2 - r1;
  const measuredMu = Math.abs(apparentDepth) > 1e-6 ? realDepth / apparentDepth : null;
  const percentError = measuredMu !== null
    ? Math.abs((measuredMu - CONSTANTS.TRUE_MU) / CONSTANTS.TRUE_MU) * 100
    : 100;

  const distR1 = Math.abs(s.microscope_height_cm - r1);
  const distR2 = Math.abs(s.microscope_height_cm - r2True);
  const distR3 = Math.abs(s.microscope_height_cm - r3True);
  const minDist = Math.min(distR1, distR2, distR3);
  const activePlane = minDist === distR1 ? "R1" : (minDist === distR2 ? "R2" : "R3");
  const sharpness = Math.max(0, Math.min(1, 1 - minDist / 1.2));

  const faults = [];
  if (s.backlash_error === 1) {
    faults.push({
      code: "focus_backlash_error",
      severity: "warning",
      message: `Gear backlash shifted R2 upward by +${CONSTANTS.BACKLASH_OFFSET_CM.toFixed(2)} cm (apparent depth biased to ${apparentDepth.toFixed(2)} cm).`,
      hint: "Turn the fine-focus knob consistently upward to clear backlash before logging."
    });
  }
  if (s.swap_r2_r3 === 1) {
    faults.push({
      code: "swapped_R2_and_R3",
      severity: "critical",
      message: `R2 (${r2.toFixed(2)} cm) and R3 (${r3.toFixed(2)} cm) are swapped — apparent depth is negative (${apparentDepth.toFixed(2)} cm).`,
      hint: "Restore order R1 < R2 < R3 so R3 is the top lycopodium powder surface."
    });
  }

  const advisories = [];
  if (!faults.length) {
    if (sharpness >= 0.85) {
      advisories.push(`Sharp focus on ${activePlane}! Real depth ${realDepth.toFixed(2)} cm ÷ apparent depth ${apparentDepth.toFixed(2)} cm → μ = ${(measuredMu ?? 0).toFixed(3)}.`);
    } else {
      advisories.push(`Adjust height toward R1 (${r1.toFixed(2)} cm), R2 (${r2True.toFixed(2)} cm), or R3 (${r3True.toFixed(2)} cm) for crisp eyepiece focus.`);
    }
  }

  const canLog = faults.length === 0;
  return {
    slab_thickness_cm: round(t, 2),
    microscope_height_cm: round(s.microscope_height_cm, 2),
    r1_cm: round(r1, 2),
    r2_cm: round(r2, 2),
    r3_cm: round(r3, 2),
    r2_true_cm: round(r2True, 2),
    r3_true_cm: round(r3True, 2),
    real_depth_cm: round(realDepth, 2),
    apparent_depth_cm: round(apparentDepth, 2),
    normal_shift_cm: round(normalShift, 2),
    measured_mu: measuredMu === null ? null : round(measuredMu, 3),
    percent_error: round(percentError, 2),
    active_plane: activePlane,
    sharpness: round(sharpness, 3),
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
    return normalizeState({ ...s, backlash_error: 0, swap_r2_r3: 0 });
  }
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "backlash_error" || action.key === "swap_r2_r3")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "height-adjust") {
    return normalizeState({ ...s, microscope_height_cm: s.microscope_height_cm + finiteOr(action.delta, 0) });
  }
  if (action.type === "focus-plane") {
    const d = evaluate(s);
    const target = action.plane === "R1" ? d.r1_cm : (action.plane === "R3" ? d.r3_true_cm : d.r2_true_cm);
    return normalizeState({ ...s, microscope_height_cm: target });
  }
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    slab_thickness_cm: d.slab_thickness_cm,
    r1_cm: d.r1_cm,
    r2_cm: d.r2_cm,
    r3_cm: d.r3_cm,
    real_depth_cm: d.real_depth_cm,
    apparent_depth_cm: d.apparent_depth_cm,
    measured_mu: d.measured_mu
  };
}

function unwrapRow(r) {
  if (!r || typeof r !== "object") return null;
  return r.values && typeof r.values === "object" ? r.values : r;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.real_depth_cm)) && Number.isFinite(Number(r.apparent_depth_cm)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean real depth", value: "—", unit: "cm" },
        { label: "Mean apparent depth", value: "—", unit: "cm" },
        { label: "Refractive index μ", value: "—", unit: "" },
        { label: "Percent error in μ", value: "—", unit: "%" }
      ],
      values: {
        real_depth_cm: null,
        apparent_depth_cm: null,
        measured_mu: null,
        percent_error: null
      },
      fit: null
    };
  }

  const n = rows.length;
  const meanReal = rows.reduce((acc, r) => acc + Number(r.real_depth_cm), 0) / n;
  const meanApp = rows.reduce((acc, r) => acc + Number(r.apparent_depth_cm), 0) / n;
  const muVals = rows.map((r) => (Number.isFinite(Number(r.measured_mu)) ? Number(r.measured_mu) : Number(r.real_depth_cm) / Number(r.apparent_depth_cm)));
  const meanMu = muVals.reduce((acc, v) => acc + v, 0) / n;
  const pctErr = Math.abs((meanMu - CONSTANTS.TRUE_MU) / CONSTANTS.TRUE_MU) * 100;

  let sxx = 0; let sxy = 0; let syy = 0;
  for (const r of rows) {
    const dx = Number(r.apparent_depth_cm) - meanApp;
    const dy = Number(r.real_depth_cm) - meanReal;
    sxx += dx * dx; sxy += dx * dy; syy += dy * dy;
  }
  const slope = sxx > 1e-9 ? sxy / sxx : meanMu;
  const intercept = meanReal - slope * meanApp;
  let ssRes = 0;
  for (const r of rows) {
    const pred = slope * Number(r.apparent_depth_cm) + intercept;
    ssRes += (Number(r.real_depth_cm) - pred) ** 2;
  }
  const r2 = syy > 1e-9 ? Math.max(0, 1 - ssRes / syy) : 1;

  return {
    items: [
      { label: "Mean real depth", value: meanReal.toFixed(2), unit: "cm" },
      { label: "Mean apparent depth", value: meanApp.toFixed(2), unit: "cm" },
      { label: "Refractive index μ", value: meanMu.toFixed(3), unit: "" },
      { label: "Percent error in μ", value: pctErr.toFixed(2), unit: "%" }
    ],
    values: {
      real_depth_cm: round(meanReal, 2),
      apparent_depth_cm: round(meanApp, 2),
      measured_mu: round(meanMu, 3),
      percent_error: round(pctErr, 2)
    },
    fit: {
      slope: round(slope, 3),
      intercept: round(intercept, 3),
      r2: round(r2, 4)
    }
  };
}
