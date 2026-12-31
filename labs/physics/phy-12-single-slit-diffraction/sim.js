export const CONSTANTS = {
  SHADOW_THRESHOLD_MM: 1.2,
  FIRST_SECONDARY_RATIO: 0.0472
};

export const BOUNDS = {
  slit_width_mm: { min: 0.05, max: 2.0, step: 0.05, default: 0.2 },
  wavelength_nm: { min: 400, max: 700, step: 1, default: 633 },
  screen_distance_m: { min: 0.5, max: 2.0, step: 0.1, default: 1.0 }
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
    slit_width_mm: BOUNDS.slit_width_mm.default,
    wavelength_nm: BOUNDS.wavelength_nm.default,
    screen_distance_m: BOUNDS.screen_distance_m.default
  };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    slit_width_mm: snapToStep(
      finiteOr(s.slit_width_mm, base.slit_width_mm),
      BOUNDS.slit_width_mm.step,
      BOUNDS.slit_width_mm.min,
      BOUNDS.slit_width_mm.max
    ),
    wavelength_nm: snapToStep(
      finiteOr(s.wavelength_nm, base.wavelength_nm),
      BOUNDS.wavelength_nm.step,
      BOUNDS.wavelength_nm.min,
      BOUNDS.wavelength_nm.max
    ),
    screen_distance_m: snapToStep(
      finiteOr(s.screen_distance_m, base.screen_distance_m),
      BOUNDS.screen_distance_m.step,
      BOUNDS.screen_distance_m.min,
      BOUNDS.screen_distance_m.max
    )
  };
}

export function intensityAtY(yMm, rawState = {}) {
  const s = normalizeState(rawState);
  const aM = s.slit_width_mm * 1e-3;
  const lambdaM = s.wavelength_nm * 1e-9;
  const dM = s.screen_distance_m;
  const sinTheta = (yMm * 1e-3) / Math.hypot(dM, yMm * 1e-3);
  const beta = (Math.PI * aM * sinTheta) / lambdaM;
  if (Math.abs(beta) < 1e-6) return 1;
  const sinc = Math.sin(beta) / beta;
  return sinc * sinc;
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const aM = s.slit_width_mm * 1e-3;
  const lambdaM = s.wavelength_nm * 1e-9;
  const dM = s.screen_distance_m;

  const sinTheta1 = Math.min(1, lambdaM / aM);
  const theta1Rad = Math.asin(sinTheta1);
  const angularWidthDeg = 2 * (theta1Rad * 180) / Math.PI;
  const firstMinYMm = ((lambdaM * dM) / aM) * 1e3;
  const centralMaxWidthMm = 2 * firstMinYMm;
  const invSlitMm = 1 / s.slit_width_mm;

  const isShadowFault = s.slit_width_mm >= CONSTANTS.SHADOW_THRESHOLD_MM;
  const faults = [];
  if (isShadowFault) {
    faults.push({
      code: "slit_too_wide_geometric_shadow",
      severity: "warning",
      message: `Slit width a = ${s.slit_width_mm.toFixed(2)} mm is too wide — diffraction fringes collapse into a geometric shadow (W = ${centralMaxWidthMm.toFixed(2)} mm).`,
      hint: "Narrow slit width a below 0.50 mm to resolve the broad central bright maximum and secondary fringes."
    });
  }

  const advisories = [];
  if (!faults.length) {
    advisories.push(`Central bright band spans W = ${centralMaxWidthMm.toFixed(2)} mm (first dark minima at y₁ = ±${firstMinYMm.toFixed(2)} mm); I₁/I₀ ≈ 4.7%.`);
  }

  const canLog = faults.length === 0;
  return {
    slit_width_mm: round(s.slit_width_mm, 2),
    wavelength_nm: round(s.wavelength_nm, 0),
    screen_distance_m: round(s.screen_distance_m, 2),
    inv_slit_mm: round(invSlitMm, 2),
    first_min_y_mm: round(firstMinYMm, 2),
    central_max_width_mm: round(centralMaxWidthMm, 2),
    angular_width_deg: round(angularWidthDeg, 3),
    secondary_max_ratio: CONSTANTS.FIRST_SECONDARY_RATIO,
    is_shadow_fault: isShadowFault,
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
    return normalizeState({ ...s, slit_width_mm: BOUNDS.slit_width_mm.default });
  }
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "slit-adjust") {
    return normalizeState({ ...s, slit_width_mm: s.slit_width_mm + finiteOr(action.delta, 0) });
  }
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    slit_width_mm: d.slit_width_mm,
    wavelength_nm: d.wavelength_nm,
    screen_distance_m: d.screen_distance_m,
    inv_slit_mm: d.inv_slit_mm,
    first_min_y_mm: d.first_min_y_mm,
    central_max_width_mm: d.central_max_width_mm
  };
}

function unwrapRow(r) {
  if (!r || typeof r !== "object") return null;
  return r.values && typeof r.values === "object" ? r.values : r;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.inv_slit_mm)) && Number.isFinite(Number(r.central_max_width_mm)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean central max width W", value: "—", unit: "mm" },
        { label: "Mean first minimum y₁", value: "—", unit: "mm" },
        { label: "Slope (2λD)", value: "—", unit: "mm²" }
      ],
      values: {
        central_max_width_mm: null,
        first_min_y_mm: null,
        slope_2ld: null
      },
      fit: null
    };
  }

  const n = rows.length;
  const meanX = rows.reduce((acc, r) => acc + Number(r.inv_slit_mm), 0) / n;
  const meanY = rows.reduce((acc, r) => acc + Number(r.central_max_width_mm), 0) / n;
  const meanY1 = rows.reduce((acc, r) => acc + Number(r.first_min_y_mm || Number(r.central_max_width_mm) / 2), 0) / n;

  let sxx = 0; let sxy = 0; let syy = 0;
  for (const r of rows) {
    const dx = Number(r.inv_slit_mm) - meanX;
    const dy = Number(r.central_max_width_mm) - meanY;
    sxx += dx * dx; sxy += dx * dy; syy += dy * dy;
  }
  const slope = sxx > 1e-9 ? sxy / sxx : meanY / Math.max(1e-6, meanX);
  const intercept = meanY - slope * meanX;
  let ssRes = 0;
  for (const r of rows) {
    const pred = slope * Number(r.inv_slit_mm) + intercept;
    ssRes += (Number(r.central_max_width_mm) - pred) ** 2;
  }
  const r2 = syy > 1e-9 ? Math.max(0, 1 - ssRes / syy) : 1;

  return {
    items: [
      { label: "Mean central max width W", value: meanY.toFixed(2), unit: "mm" },
      { label: "Mean first minimum y₁", value: meanY1.toFixed(2), unit: "mm" },
      { label: "Slope (2λD)", value: slope.toFixed(3), unit: "mm²" }
    ],
    values: {
      central_max_width_mm: round(meanY, 2),
      first_min_y_mm: round(meanY1, 2),
      slope_2ld: round(slope, 3)
    },
    fit: {
      slope: round(slope, 3),
      intercept: round(intercept, 3),
      r2: round(r2, 4)
    }
  };
}
