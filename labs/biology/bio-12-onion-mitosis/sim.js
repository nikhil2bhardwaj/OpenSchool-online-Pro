// Pure deterministic simulation for the Class 12 onion root tip mitosis lab.
// Runs natively in Node.js with zero browser globals or DOM access.
import { clampNumber, finiteNumber } from "../../../instruments/instrument_math.js";

export const CONSTANTS = Object.freeze({
  STANDARD_EYEPIECE_MAGNIFICATION: Object.freeze({
    value: 10, unit: "x", symbol: "M_eye",
    description: "Standard 10x eyepiece used while counting root tip cells at 400x total magnification."
  }),
  STANDARD_OBJECTIVE_MAGNIFICATION: Object.freeze({
    value: 40, unit: "x", symbol: "M_obj",
    description: "Standard 40x high-dry objective used to resolve mitotic stages."
  }),
  HIGH_EYEPIECE_MAGNIFICATION: Object.freeze({
    value: 15, unit: "x", symbol: "M_eye15",
    description: "15x eyepiece option; with the 40x objective it gives 600x total magnification."
  }),
  OIL_OBJECTIVE_MAGNIFICATION: Object.freeze({
    value: 100, unit: "x", symbol: "M_oil",
    description: "100x oil-immersion objective; gives 1000x-1500x and only a few cells per field."
  }),
  FIELD_RADIUS_AT_400X_UM: Object.freeze({
    value: 45, unit: "µm", symbol: "r_400",
    description: "Effective radius of the representative high-power field at 400x; field radius scales inversely with total magnification."
  }),
  MERISTEM_START_Y_UM: Object.freeze({
    value: 20, unit: "µm", symbol: "y_meristem",
    description: "Specimen Y coordinate above which root tip cells lie in the dividing meristem zone; below it cells are elongating and do not divide."
  }),
  ACETOCARMINE_OPTIMAL_MIN: Object.freeze({
    value: 4, unit: "min", symbol: "t_stain",
    description: "Recommended acetocarmine staining time for crisp chromatin contrast."
  }),
  ACETOCARMINE_OVERSTAIN_MIN: Object.freeze({
    value: 6, unit: "min", symbol: "t_overstain",
    description: "Staining time above which acetocarmine overstains the root tip and collapses nuclear contrast."
  }),
  MIN_CELLS_TO_COUNT: Object.freeze({
    value: 5, unit: "cells", symbol: "N_min",
    description: "Minimum number of cells that must lie in the field for a representative mitotic index."
  }),
  STAGE_PAN_X_UM: Object.freeze({
    value: 16, unit: "µm", symbol: "dx_stage",
    description: "Specimen shift in micrometres per millimetre of stage X translation."
  }),
  STAGE_PAN_Y_UM: Object.freeze({
    value: 12, unit: "µm", symbol: "dy_stage",
    description: "Specimen shift in micrometres per millimetre of stage Y translation."
  }),
  FOCUS_TOLERANCE_400X: Object.freeze({
    value: 0.08, unit: "1", symbol: "delta_f",
    description: "Half-width of the sharp focal plane in normalised fine-focus units at 400x; it tightens as magnification rises."
  })
});

const FIELD_RADIUS_400 = CONSTANTS.FIELD_RADIUS_AT_400X_UM.value;
const MERISTEM_Y = CONSTANTS.MERISTEM_START_Y_UM.value;
const OVERSTAIN_MIN = CONSTANTS.ACETOCARMINE_OVERSTAIN_MIN.value;
const OPTIMAL_STAIN_MIN = CONSTANTS.ACETOCARMINE_OPTIMAL_MIN.value;
const MIN_CELLS = CONSTANTS.MIN_CELLS_TO_COUNT.value;
const PAN_X = CONSTANTS.STAGE_PAN_X_UM.value;
const PAN_Y = CONSTANTS.STAGE_PAN_Y_UM.value;
const FOCUS_TOL_400 = CONSTANTS.FOCUS_TOLERANCE_400X.value;

const EYEPIECES = Object.freeze([10, 15]);
const OBJECTIVES = Object.freeze([40, 100]);
const CELL_DX_UM = 18;
const CELL_DY_UM = 13;
const VISIBLE_FRACTION = 0.82;
const DEFAULT_STAGE_X = 8;
const DEFAULT_STAGE_Y = 6.5;

// Phase thresholds for a meristem cell, read from a deterministic hash in [0, 1).
// About 13.5% of meristem cells are dividing: prophase 4.5%, metaphase 3.5%,
// anaphase 3%, telophase 2.5% — prophase is the largest dividing class.
const PHASE_CUTOFFS = Object.freeze({
  prophase: 0.865,
  metaphase: 0.91,
  anaphase: 0.945,
  telophase: 0.975
});

const PHASE_KEYS = Object.freeze(["prophase", "metaphase", "anaphase", "telophase"]);
const PHASE_LABELS = Object.freeze({
  interphase: "Interphase",
  prophase: "Prophase",
  metaphase: "Metaphase",
  anaphase: "Anaphase",
  telophase: "Telophase"
});

const NUMBER_BOUNDS = Object.freeze({
  fineFocus: Object.freeze({ min: 0, max: 1, step: 0.01 }),
  stageX: Object.freeze({ min: -10, max: 10, step: 0.5 }),
  stageY: Object.freeze({ min: -10, max: 10, step: 0.5 }),
  stainMinutes: Object.freeze({ min: 1, max: 10, step: 0.5 })
});

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function snapToStep(value, bounds) {
  const clamped = clampNumber(value, bounds.min, bounds.max, bounds.min);
  const steps = Math.round((clamped - bounds.min) / bounds.step);
  return roundTo(clampNumber(bounds.min + steps * bounds.step, bounds.min, bounds.max, bounds.min), 4);
}

function snapOption(value, options, fallback) {
  const numeric = finiteNumber(value, fallback);
  let best = options[0];
  let bestDistance = Math.abs(numeric - options[0]);
  for (const option of options) {
    const distance = Math.abs(numeric - option);
    if (distance < bestDistance) {
      best = option;
      bestDistance = distance;
    }
  }
  return best;
}

// Deterministic 32-bit hash mapped to [0, 1). Same (row, col, salt) always
// yields the same value, so every field is reproducible across sessions.
function hashUnit(row, col, salt = 0) {
  const value = Math.sin(row * 127.1 + col * 311.7 + salt * 74.7) * 43758.5453123;
  return value - Math.floor(value);
}

function normalizeEyepiece(value) {
  return snapOption(value, EYEPIECES, 10);
}

function normalizeObjective(value) {
  return snapOption(value, OBJECTIVES, 40);
}

export function fieldRadiusUm(eyepiece = 10, objective = 40) {
  const eye = normalizeEyepiece(eyepiece);
  const obj = normalizeObjective(objective);
  return FIELD_RADIUS_400 * (10 / eye) * (40 / obj);
}

export function createInitialState(config = {}) {
  const base = {
    eyepiece: 10,
    objective: 40,
    fineFocus: 0.5,
    stageX: DEFAULT_STAGE_X,
    stageY: DEFAULT_STAGE_Y,
    stainMinutes: OPTIMAL_STAIN_MIN,
    coverslipMode: "angled",
    slideCracked: false
  };
  const merged = { ...base, ...config };
  merged.eyepiece = normalizeEyepiece(merged.eyepiece);
  merged.objective = normalizeObjective(merged.objective);
  merged.fineFocus = snapToStep(finiteNumber(merged.fineFocus, 0.5), NUMBER_BOUNDS.fineFocus);
  merged.stageX = snapToStep(finiteNumber(merged.stageX, DEFAULT_STAGE_X), NUMBER_BOUNDS.stageX);
  merged.stageY = snapToStep(finiteNumber(merged.stageY, DEFAULT_STAGE_Y), NUMBER_BOUNDS.stageY);
  merged.stainMinutes = snapToStep(finiteNumber(merged.stainMinutes, OPTIMAL_STAIN_MIN), NUMBER_BOUNDS.stainMinutes);
  merged.coverslipMode = merged.coverslipMode === "dropped" ? "dropped" : "angled";
  merged.slideCracked = merged.slideCracked === true;
  return merged;
}

export function step(state, action) {
  if (!action || typeof action !== "object" || typeof action.type !== "string") {
    return { ...state };
  }
  if (action.type === "reset") {
    return createInitialState(action.config || {});
  }
  if (action.type === "coarseKnob") {
    // The coarse knob racks the stage too far at high power and cracks the slide.
    return { ...state, slideCracked: true };
  }
  if (action.type === "resetFaults") {
    const stainMinutes = snapToStep(finiteNumber(state.stainMinutes, OPTIMAL_STAIN_MIN), NUMBER_BOUNDS.stainMinutes);
    const overstained = stainMinutes > OVERSTAIN_MIN + 1e-9;
    const understained = stainMinutes < 2.5 - 1e-9;
    const stageY = snapToStep(finiteNumber(state.stageY, DEFAULT_STAGE_Y), NUMBER_BOUNDS.stageY);
    const radius = fieldRadiusUm(normalizeEyepiece(state.eyepiece), normalizeObjective(state.objective));
    const panY = stageY * PAN_Y;
    const elongation = panY + radius <= MERISTEM_Y + 1e-9;
    return {
      ...state,
      slideCracked: false,
      coverslipMode: "angled",
      stainMinutes: overstained || understained ? OPTIMAL_STAIN_MIN : stainMinutes,
      stageY: elongation ? DEFAULT_STAGE_Y : stageY
    };
  }
  if (action.type === "set") {
    const key = action.key;
    if (key === "eyepiece") return { ...state, eyepiece: normalizeEyepiece(action.value) };
    if (key === "objective") return { ...state, objective: normalizeObjective(action.value) };
    if (key === "coverslipMode") {
      return { ...state, coverslipMode: action.value === "dropped" ? "dropped" : "angled" };
    }
    if (key === "slideCracked") return { ...state, slideCracked: action.value === true };
    if (Object.hasOwn(NUMBER_BOUNDS, key)) {
      return { ...state, [key]: snapToStep(finiteNumber(action.value, state[key]), NUMBER_BOUNDS[key]) };
    }
    return { ...state };
  }
  return { ...state };
}

// Builds the visible cells of the field of view for the current optics and
// stage position. Each cell carries normalised field coordinates so the
// microscope instrument can draw exactly the cells that were counted.
export function computeFieldCells(state) {
  const eyepiece = normalizeEyepiece(state.eyepiece);
  const objective = normalizeObjective(state.objective);
  const radius = fieldRadiusUm(eyepiece, objective);
  const panX = finiteNumber(state.stageX, DEFAULT_STAGE_X) * PAN_X;
  const panY = finiteNumber(state.stageY, DEFAULT_STAGE_Y) * PAN_Y;
  const visibleRadius = radius * VISIBLE_FRACTION;
  const cells = [];

  const rowStart = Math.floor((panY - visibleRadius - CELL_DY_UM) / CELL_DY_UM) - 1;
  const rowEnd = Math.ceil((panY + visibleRadius + CELL_DY_UM) / CELL_DY_UM) + 1;
  const colStart = Math.floor((panX - visibleRadius - CELL_DX_UM * 2) / CELL_DX_UM) - 1;
  const colEnd = Math.ceil((panX + visibleRadius + CELL_DX_UM * 2) / CELL_DX_UM) + 1;

  for (let row = rowStart; row <= rowEnd; row += 1) {
    const rowParity = ((row % 2) + 2) % 2;
    const cellY = row * CELL_DY_UM;
    const offsetX = rowParity ? CELL_DX_UM / 2 : 0;
    for (let col = colStart; col <= colEnd; col += 1) {
      const cellX = col * CELL_DX_UM + offsetX;
      const dx = cellX - panX;
      const dy = cellY - panY;
      if (Math.hypot(dx, dy) > visibleRadius) continue;

      const meristem = cellY >= MERISTEM_Y;
      let phase = "interphase";
      if (meristem) {
        const u = hashUnit(row, col, 101);
        if (u >= PHASE_CUTOFFS.prophase && u < PHASE_CUTOFFS.metaphase) phase = "prophase";
        else if (u >= PHASE_CUTOFFS.metaphase && u < PHASE_CUTOFFS.anaphase) phase = "metaphase";
        else if (u >= PHASE_CUTOFFS.anaphase && u < PHASE_CUTOFFS.telophase) phase = "anaphase";
        else if (u >= PHASE_CUTOFFS.telophase) phase = "telophase";
      } else {
        phase = "interphase";
      }

      const angle = (hashUnit(row, col, 7) - 0.5) * 0.22;
      const variant = hashUnit(row, col, 23);
      cells.push({
        key: `${row}:${col}`,
        phase,
        meristem,
        x: dx / radius,
        y: dy / radius,
        w: (meristem ? 17.4 : 12.6) / radius,
        h: (meristem ? 12.3 : 15.4) / radius,
        angle: meristem ? angle : 0,
        variant
      });
    }
  }
  cells.sort((a, b) => a.y - b.y || a.x - b.x);
  return cells;
}

export function evaluate(state) {
  const eyepiece = normalizeEyepiece(state.eyepiece);
  const objective = normalizeObjective(state.objective);
  const totalMagnification = eyepiece * objective;
  const radius = fieldRadiusUm(eyepiece, objective);
  const fineFocus = snapToStep(finiteNumber(state.fineFocus, 0.5), NUMBER_BOUNDS.fineFocus);
  const stageX = snapToStep(finiteNumber(state.stageX, DEFAULT_STAGE_X), NUMBER_BOUNDS.stageX);
  const stageY = snapToStep(finiteNumber(state.stageY, DEFAULT_STAGE_Y), NUMBER_BOUNDS.stageY);
  const stainMinutes = snapToStep(finiteNumber(state.stainMinutes, OPTIMAL_STAIN_MIN), NUMBER_BOUNDS.stainMinutes);
  const coverslipMode = state.coverslipMode === "dropped" ? "dropped" : "angled";
  const slideCracked = state.slideCracked === true;

  const fieldCells = computeFieldCells({ ...state, eyepiece, objective, stageX, stageY });
  const counts = { interphase: 0, prophase: 0, metaphase: 0, anaphase: 0, telophase: 0 };
  for (const cell of fieldCells) counts[cell.phase] += 1;
  const dividingCells = PHASE_KEYS.reduce((sum, key) => sum + counts[key], 0);
  const totalCells = fieldCells.length;
  const mitoticIndexPct = totalCells > 0 ? (dividingCells / totalCells) * 100 : 0;
  const phaseShares = {};
  for (const key of PHASE_KEYS) {
    phaseShares[key] = dividingCells > 0 ? (counts[key] / dividingCells) * 100 : 0;
  }

  const focusTolerance = clampNumber(FOCUS_TOL_400 * (400 / totalMagnification), 0.02, 0.1, FOCUS_TOL_400);
  const focusError = Math.abs(fineFocus - 0.5);
  const inFocus = focusError <= focusTolerance + 1e-9;
  const focusPercent = Math.round(clampNumber(1 - focusError / focusTolerance, 0, 1, 1) * 100);

  const overstained = stainMinutes > OVERSTAIN_MIN + 1e-9;
  const understained = stainMinutes < 2.5 - 1e-9;
  const bubble = coverslipMode === "dropped";
  const cracked = slideCracked;

  const panY = stageY * PAN_Y;
  let zone = "boundary";
  if (panY - radius >= MERISTEM_Y - 1e-9) zone = "meristem";
  else if (panY + radius <= MERISTEM_Y + 1e-9) zone = "elongation";
  const zoneLabel = zone === "meristem" ? "Meristem" : zone === "elongation" ? "Elongation zone" : "Meristem boundary";

  const faults = [];
  if (cracked) {
    faults.push({
      code: "coarse_knob_crash_40x_slide_crack",
      severity: "critical",
      message: "Coarse focus cracked the slide at high power.",
      hint: "Never use the coarse knob at 40x or 100x: the working distance is under a millimetre. Use fine focus only, then replace the slide."
    });
  }
  if (bubble) {
    faults.push({
      code: "air_bubble_artifact_coverslip",
      severity: "critical",
      message: "Trapped air bubble artefact covers the field.",
      hint: "Lower the coverslip at 45 degrees with a needle and let it settle gently so air escapes sideways. Remount the root tip to remove the bubble."
    });
  }
  if (overstained) {
    faults.push({
      code: "overstained_acetocarmine_low_contrast",
      severity: "critical",
      message: "Root tip is overstained — chromatin contrast too low.",
      hint: `Stain for ${CONSTANTS.ACETOCARMINE_OPTIMAL_MIN.value} minutes (never above ${OVERSTAIN_MIN} minutes). Overstained cytoplasm and chromosomes merge into one deep crimson mass, so stages cannot be scored.`
    });
  }
  if (understained) {
    faults.push({
      code: "understained_acetocarmine_pale_contrast",
      severity: "warning",
      message: "Root tip is understained — chromatin is too pale to score.",
      hint: `Stain for at least 2.5 minutes (optimum ${CONSTANTS.ACETOCARMINE_OPTIMAL_MIN.value} minutes). Pale nuclei and faint chromosomes cannot be assigned to a mitotic stage.`
    });
  }
  if (zone === "elongation") {
    faults.push({
      code: "elongation_zone_non_dividing",
      severity: "warning",
      message: "Field lies in the elongation zone — cells are elongated, vacuolated and rarely divide.",
      hint: "Move the stage upward (positive Y) into the meristem just behind the root cap; elongation-zone cells remain in interphase and give a zero mitotic index."
    });
  }

  let logBlockReason = null;
  const critical = faults.find((fault) => fault.severity === "critical");
  if (critical) {
    logBlockReason = critical.message;
  } else if (!inFocus) {
    logBlockReason = "Image is out of focus — centre the fine focus near 0.50.";
  } else if (totalCells < MIN_CELLS) {
    logBlockReason = `Only ${totalCells} cell${totalCells === 1 ? "" : "s"} in this field — use 10× eyepiece × 40× objective for a representative field.`;
  }

  return {
    eyepiece,
    objective,
    totalMagnification,
    fineFocus,
    focusTolerance,
    focusError,
    focusPercent,
    inFocus,
    stageX,
    stageY,
    stainMinutes,
    stainOptimal: !overstained && stainMinutes >= 2.5 && stainMinutes <= OVERSTAIN_MIN + 1e-9,
    overstained,
    understained,
    coverslipMode,
    bubble,
    cracked,
    zone,
    zoneLabel,
    fieldRadiusUm: radius,
    fieldCells,
    counts,
    totalCells,
    interphaseCells: counts.interphase,
    prophaseCells: counts.prophase,
    metaphaseCells: counts.metaphase,
    anaphaseCells: counts.anaphase,
    telophaseCells: counts.telophase,
    dividingCells,
    mitoticIndexPct,
    phaseShares,
    faults,
    canLog: logBlockReason === null,
    logBlockReason,
    atBalance: logBlockReason === null
  };
}

export function evaluateFaults(state) {
  return evaluate(state).faults;
}

export function computeObservationRow(state) {
  const d = evaluate(state);
  if (!d.canLog) return null;
  return {
    magnification: d.totalMagnification,
    eyepiece: d.eyepiece,
    objective: d.objective,
    zone: d.zoneLabel,
    totalCells: d.totalCells,
    interphaseCells: d.interphaseCells,
    prophaseCells: d.prophaseCells,
    metaphaseCells: d.metaphaseCells,
    anaphaseCells: d.anaphaseCells,
    telophaseCells: d.telophaseCells,
    dividingCells: d.dividingCells,
    mitoticIndexPct: roundTo(d.mitoticIndexPct, 2),
    stageX: d.stageX,
    stageY: d.stageY
  };
}

export function captureReading(state) {
  return computeObservationRow(state);
}

function linearFit(points) {
  if (points.length < 2) return { slope: null, intercept: null, r2: null };
  const n = points.length;
  const meanX = points.reduce((sum, point) => sum + point.x, 0) / n;
  const meanY = points.reduce((sum, point) => sum + point.y, 0) / n;
  const denominator = points.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
  if (denominator === 0) return { slope: null, intercept: meanY, r2: null };
  const slope = points.reduce((sum, point) => sum + (point.x - meanX) * (point.y - meanY), 0) / denominator;
  const intercept = meanY - slope * meanX;
  const total = points.reduce((sum, point) => sum + (point.y - meanY) ** 2, 0);
  const residual = points.reduce((sum, point) => sum + (point.y - (slope * point.x + intercept)) ** 2, 0);
  return { slope, intercept, r2: total === 0 ? 1 : Math.max(0, 1 - residual / total) };
}

export function summarize(trials = []) {
  const rows = (Array.isArray(trials) ? trials : [])
    .map((trial) => (trial && trial.values ? trial.values : trial))
    .filter(Boolean);
  const valid = rows.filter((row) =>
    Number.isFinite(Number(row.mitoticIndexPct))
    && Number.isFinite(Number(row.totalCells))
    && Number(row.totalCells) > 0
  );
  if (!valid.length) return { items: [], values: {}, fit: { slope: null, intercept: null, r2: null } };

  let totalCells = 0;
  let dividingCells = 0;
  const phaseTotals = { prophase: 0, metaphase: 0, anaphase: 0, telophase: 0 };
  let magnificationSum = 0;
  let fieldMiSum = 0;
  for (const row of valid) {
    const total = Number(row.totalCells);
    totalCells += total;
    dividingCells += Number(row.dividingCells) || 0;
    for (const key of PHASE_KEYS) phaseTotals[key] += Number(row[`${key}Cells`]) || 0;
    magnificationSum += Number(row.magnification) || 0;
    fieldMiSum += Number(row.mitoticIndexPct) || 0;
  }
  const meanMagnification = magnificationSum / valid.length;
  const meanFieldMi = fieldMiSum / valid.length;
  const pooledMi = totalCells > 0 ? (dividingCells / totalCells) * 100 : 0;
  const phaseShares = {};
  for (const key of PHASE_KEYS) {
    phaseShares[key] = dividingCells > 0 ? (phaseTotals[key] / dividingCells) * 100 : 0;
  }

  let dominantKey = null;
  let dominantCount = 0;
  for (const key of PHASE_KEYS) {
    if (phaseTotals[key] > dominantCount) {
      dominantCount = phaseTotals[key];
      dominantKey = key;
    }
  }
  const dominantPhase = dominantKey && dividingCells > 0 ? PHASE_LABELS[dominantKey] : "None";
  const dominantShare = dominantKey && dividingCells > 0 ? phaseShares[dominantKey] : 0;

  const points = valid.map((row) => ({ x: Number(row.totalCells), y: Number(row.dividingCells) }));
  const fit = linearFit(points);

  const items = [
    {
      label: "Mean mitotic index",
      value: `${pooledMi.toFixed(1)} %`,
      detail: `${dividingCells} dividing / ${totalCells} cells pooled over ${valid.length} field${valid.length === 1 ? "" : "s"}`
    },
    {
      label: "Dominant mitotic phase",
      value: dividingCells > 0 ? dominantPhase : "No divisions",
      detail: dividingCells > 0
        ? `${dominantShare.toFixed(1)}% of dividing cells • mean magnification ${meanMagnification.toFixed(0)}×`
        : "Logged fields contain only interphase cells — scan the meristem zone"
    },
    {
      label: "Graph slope check",
      value: fit.slope === null ? "—" : `${(fit.slope * 100).toFixed(1)} %`,
      detail: fit.slope === null
        ? "Log at least 2 fields with different total cell counts to fit dividing vs total cells."
        : `Slope of dividing cells vs total cells = ${fit.slope.toFixed(4)} = MI/100 • R² = ${fit.r2 === null ? "—" : fit.r2.toFixed(4)}`
    }
  ];

  return {
    items,
    values: {
      mitoticIndexPct: roundTo(pooledMi, 2),
      meanFieldMitoticIndexPct: roundTo(meanFieldMi, 2),
      totalCells,
      dividingCells,
      magnification: roundTo(meanMagnification, 0),
      slope: fit.slope === null ? null : roundTo(fit.slope, 5),
      r2: fit.r2 === null ? null : roundTo(fit.r2, 4),
      prophaseSharePct: roundTo(phaseShares.prophase, 1),
      metaphaseSharePct: roundTo(phaseShares.metaphase, 1),
      anaphaseSharePct: roundTo(phaseShares.anaphase, 1),
      telophaseSharePct: roundTo(phaseShares.telophase, 1),
      dominantPhase
    },
    fit
  };
}

export const simulationMeta = Object.freeze({
  phaseKeys: PHASE_KEYS,
  phaseLabels: PHASE_LABELS,
  eyepieces: EYEPIECES,
  objectives: OBJECTIVES
});
