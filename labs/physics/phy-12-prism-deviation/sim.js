export const CONSTANTS = {
  A_DEG: 60.0,
  TRUE_MU: 1.50,
  MIN_DEV_DEG: 37.1808,
  I_MIN_DEV_DEG: 48.5904,
  CRITICAL_DEG: (Math.asin(1 / 1.50) * 180) / Math.PI
};

export const BOUNDS = {
  angleIncidenceDeg: { min: 15, max: 75, step: 1, default: 49 },
  insufficientPointsFault: { min: 0, max: 1, step: 1, default: 0 }
};

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;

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
    angleIncidenceDeg: BOUNDS.angleIncidenceDeg.default,
    insufficientPointsFault: 0
  };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    angleIncidenceDeg: snapToStep(
      finiteOr(s.angleIncidenceDeg, base.angleIncidenceDeg),
      BOUNDS.angleIncidenceDeg.step,
      BOUNDS.angleIncidenceDeg.min,
      BOUNDS.angleIncidenceDeg.max
    ),
    insufficientPointsFault: s.insufficientPointsFault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const A = CONSTANTS.A_DEG;
  const mu = CONSTANTS.TRUE_MU;
  const iDeg = s.angleIncidenceDeg;
  const sinR1 = Math.sin(iDeg * DEG) / mu;
  const r1Deg = Math.asin(Math.max(-1, Math.min(1, sinR1))) * RAD;
  const r2Deg = A - r1Deg;
  const sinE = mu * Math.sin(r2Deg * DEG);
  const isTIR = sinE >= 1;

  let eDeg = 0;
  let deviationDeg = 0;
  let muEst = 0;
  if (!isTIR) {
    eDeg = Math.asin(Math.max(-1, Math.min(1, sinE))) * RAD;
    deviationDeg = iDeg + eDeg - A;
    muEst = Math.sin(((A + deviationDeg) / 2) * DEG) / Math.sin((A / 2) * DEG);
  }

  const faults = [];
  if (isTIR) {
    faults.push({
      code: "total_internal_reflection_small_i",
      severity: "critical",
      message: `At i = ${iDeg.toFixed(0)}°, internal angle r₂ = ${r2Deg.toFixed(1)}° exceeds the critical angle (${CONSTANTS.CRITICAL_DEG.toFixed(1)}°), causing total internal reflection.`,
      hint: "Increase angle of incidence i above 30° (ideally sweeping 35°–65°) to obtain an emergent ray."
    });
  }
  if (s.insufficientPointsFault === 1) {
    faults.push({
      code: "insufficient_points_around_minimum",
      severity: "warning",
      message: "Too few readings bracket the minimum deviation trough (i ≈ 48.6°).",
      hint: "Clear the warning toggle and record readings on both sides of 49° (e.g., 35°, 42°, 49°, 56°, 62°)."
    });
  }

  const advisories = [];
  if (!faults.length) {
    if (Math.abs(iDeg - CONSTANTS.I_MIN_DEV_DEG) <= 1.5) {
      advisories.push(`Right at minimum deviation! i ≈ e (${iDeg.toFixed(0)}° ≈ ${eDeg.toFixed(1)}°), D_m ≈ ${deviationDeg.toFixed(2)}°, μ ≈ ${muEst.toFixed(3)}.`);
    } else if (iDeg < CONSTANTS.I_MIN_DEV_DEG) {
      advisories.push(`Below minimum deviation angle (48.6°): increasing i lowers δ toward D_m = 37.18°.`);
    } else {
      advisories.push(`Above minimum deviation angle (48.6°): decreasing i lowers δ toward D_m = 37.18°.`);
    }
  }

  const canLog = faults.length === 0;
  return {
    prismAngleDeg: A,
    angleIncidenceDeg: Number(iDeg.toFixed(1)),
    angleR1Deg: Number(r1Deg.toFixed(2)),
    angleR2Deg: Number(r2Deg.toFixed(2)),
    angleEDeg: isTIR ? null : Number(eDeg.toFixed(2)),
    deviationDeg: isTIR ? null : Number(deviationDeg.toFixed(2)),
    muEst: isTIR ? null : Number(muEst.toFixed(3)),
    trueMu: mu,
    minDeviationTrueDeg: Number(CONSTANTS.MIN_DEV_DEG.toFixed(2)),
    isTIR,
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
    return normalizeState({ ...s, angleIncidenceDeg: Math.max(35, s.angleIncidenceDeg), insufficientPointsFault: 0 });
  }
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && action.key === "insufficientPointsFault") {
    return normalizeState({ ...s, insufficientPointsFault: s.insufficientPointsFault ? 0 : 1 });
  }
  if (action.type === "angle-adjust") {
    const delta = finiteOr(action.delta, 0);
    return normalizeState({ ...s, angleIncidenceDeg: s.angleIncidenceDeg + delta });
  }
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    angle_i_deg: d.angleIncidenceDeg,
    angle_r1_deg: d.angleR1Deg,
    angle_e_deg: d.angleEDeg,
    deviation_deg: d.deviationDeg,
    mu_est: d.muEst
  };
}

function unwrapRow(r) {
  if (!r || typeof r !== "object") return null;
  return r.values && typeof r.values === "object" ? r.values : r;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.deviation_deg)));
  if (!rows.length) {
    return {
      items: [
        { label: "Minimum deviation D_m", value: "—", unit: "°" },
        { label: "Refractive index μ", value: "—", unit: "" },
        { label: "Percent error in μ", value: "—", unit: "%" }
      ],
      values: { min_deviation_deg: null, measured_mu: null, percent_error: null },
      fit: null
    };
  }
  const dm = Math.min(...rows.map((r) => Number(r.deviation_deg)));
  const mu = Math.sin(((CONSTANTS.A_DEG + dm) / 2) * DEG) / Math.sin((CONSTANTS.A_DEG / 2) * DEG);
  const pctErr = Math.abs((mu - CONSTANTS.TRUE_MU) / CONSTANTS.TRUE_MU) * 100;
  return {
    items: [
      { label: "Minimum deviation D_m", value: dm.toFixed(2), unit: "°" },
      { label: "Refractive index μ", value: mu.toFixed(3), unit: "" },
      { label: "Percent error in μ", value: pctErr.toFixed(2), unit: "%" }
    ],
    values: {
      min_deviation_deg: Number(dm.toFixed(2)),
      measured_mu: Number(mu.toFixed(3)),
      percent_error: Number(pctErr.toFixed(2))
    },
    fit: null
  };
}
