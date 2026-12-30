import { el, line, path, text, clamp } from "../instruments/instrument_utils.js";

const GRAPHER_STYLE_ID = "openschool-grapher-styles";
const VIEW_W = 720;
const VIEW_H = 360;
const ERROR_CAP_HALF = 4;

function ensureGrapherStyles() {
  if (typeof document === "undefined" || !document.head || typeof document.getElementById !== "function") return;
  if (document.getElementById(GRAPHER_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = GRAPHER_STYLE_ID;
  style.textContent = `
    .grapher-svg .graph-point { cursor: pointer; }
    .grapher-svg .graph-point:focus-visible { outline: none; stroke-width: 3.5; }
    .grapher-svg .graph-tooltip { pointer-events: none; }
    .grapher-svg .graph-tooltip-bg { fill: var(--bg-panel-elevated); stroke: var(--accent-primary); stroke-width: 1.2; }
    .grapher-svg .graph-tooltip-text { fill: var(--text-primary); font: 11px var(--font-mono); }
    @media print {
      .grapher-svg .graph-fit-line { stroke: #111 !important; stroke-width: 2.2 !important; }
      .grapher-svg .graph-outlier-ring, .grapher-svg .graph-point-outlier { stroke: #991b1b !important; }
      .grapher-svg .x-error-bar, .grapher-svg .y-error-bar, .grapher-svg .error-bar-cap { stroke: #444 !important; }
      .grapher-svg .graph-tooltip { display: none !important; }
    }
  `;
  document.head.append(style);
}

export function linearRegression(points) {
  const valid = points.filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
  if (valid.length < 2) return { slope: null, intercept: null, r2: null };
  const meanX = valid.reduce((sum, point) => sum + point.x, 0) / valid.length;
  const meanY = valid.reduce((sum, point) => sum + point.y, 0) / valid.length;
  const denominator = valid.reduce((sum, point) => sum + (point.x - meanX) ** 2, 0);
  if (denominator === 0) return { slope: null, intercept: meanY, r2: null };
  const slope = valid.reduce((sum, point) => sum + (point.x - meanX) * (point.y - meanY), 0) / denominator;
  const intercept = meanY - slope * meanX;
  const total = valid.reduce((sum, point) => sum + (point.y - meanY) ** 2, 0);
  const residual = valid.reduce((sum, point) => sum + (point.y - (slope * point.x + intercept)) ** 2, 0);
  return { slope, intercept, r2: total === 0 ? 1 : clamp(1 - residual / total, 0, 1) };
}

function median(sorted) {
  if (!sorted.length) return 0;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function robustLinearFit(points, fallbackFit) {
  if (points.length < 4 || points.length > 60) return fallbackFit;
  const slopes = [];
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const dx = points[j].x - points[i].x;
      if (Math.abs(dx) > 1e-12) slopes.push((points[j].y - points[i].y) / dx);
    }
  }
  if (!slopes.length) return fallbackFit;
  slopes.sort((a, b) => a - b);
  const slope = median(slopes);
  const intercepts = points.map((p) => p.y - slope * p.x).sort((a, b) => a - b);
  const intercept = median(intercepts);
  return { slope, intercept };
}

export function detectOutliers(points, regression = null) {
  const outlierIndices = new Set();
  if (!Array.isArray(points) || !points.length) return outlierIndices;

  points.forEach((p, idx) => {
    if (p && p.outlier === true) outlierIndices.add(idx);
  });

  if (points.length < 3) return outlierIndices;
  const olsFit = regression && regression.slope !== undefined ? regression : linearRegression(points);
  if (!olsFit || olsFit.slope === null || !Number.isFinite(olsFit.intercept)) return outlierIndices;

  // Theil-Sen median-slope fit resists high-leverage endpoint outliers (e.g. a bad last trial).
  const fit = robustLinearFit(points, olsFit);
  const yVals = points.map((p) => p.y).filter(Number.isFinite);
  const ySpan = Math.max(Math.max(...yVals) - Math.min(...yVals), 1e-9);
  const absRes = points.map((p) => Math.abs(p.y - (fit.slope * p.x + fit.intercept)));
  const medAbsRes = median([...absRes].sort((a, b) => a - b));
  const robustSigma = medAbsRes * 1.4826;
  const minAbsolute = ySpan * 0.08;

  for (let i = 0; i < points.length; i += 1) {
    const absR = absRes[i];
    if (robustSigma > 1e-9) {
      if (absR > minAbsolute && absR > 3.5 * robustSigma) outlierIndices.add(i);
    } else if (absR > minAbsolute) {
      outlierIndices.add(i);
    }
  }
  return outlierIndices;
}

function boxesOverlap(a, b) {
  return a.x1 < b.x2 && a.x2 > b.x1 && a.y1 < b.y2 && a.y2 > b.y1;
}

function overlapArea(a, b) {
  const ox = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
  const oy = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  return ox * oy;
}

function placePointLabel(px, py, labelText, plot, occupied) {
  const str = String(labelText);
  const width = Math.max(16, str.length * 6.5 + 4);
  const height = 13;
  const minX = plot.left + 2;
  const maxX = plot.right - 2 - width;
  const minY = plot.top + height + 1;
  const maxY = plot.bottom - 3;

  const candidates = [
    { x: px + 10, y: py - 10 },
    { x: px - 10 - width, y: py - 10 },
    { x: px + 10, y: py + 17 },
    { x: px - 10 - width, y: py + 17 },
    { x: px - width / 2, y: py - 14 },
    { x: px - width / 2, y: py + 21 },
    { x: px + 13, y: py + 4 },
    { x: px - 13 - width, y: py + 4 }
  ].map((c) => {
    const x = clamp(c.x, minX, Math.max(minX, maxX));
    const y = clamp(c.y, minY, Math.max(minY, maxY));
    return { x, y, box: { x1: x - 2, y1: y - height + 1, x2: x + width + 2, y2: y + 2 } };
  });

  let best = candidates[0];
  let bestScore = Infinity;
  for (const cand of candidates) {
    let score = 0;
    for (const occ of occupied) {
      if (boxesOverlap(cand.box, occ)) score += overlapArea(cand.box, occ) + 100;
    }
    if (score === 0) {
      best = cand;
      break;
    }
    if (score < bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  occupied.push(best.box);
  return { x: best.x, y: best.y };
}

function clampTooltipBox(px, py, tipW, tipH, viewW = VIEW_W, viewH = VIEW_H) {
  const pad = 8;
  let x = px + 12;
  let y = py - tipH - 12;
  if (x + tipW > viewW - pad) x = px - tipW - 12;
  if (y < pad) y = py + 14;
  x = clamp(x, pad, Math.max(pad, viewW - pad - tipW));
  y = clamp(y, pad, Math.max(pad, viewH - pad - tipH));
  return { x, y };
}

function niceStep(span, targetTicks = 5) {
  const raw = span / targetTicks;
  const exponent = Math.floor(Math.log10(raw));
  const fraction = raw / (10 ** exponent);
  const niceFraction = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 2.5 ? 2.5 : fraction <= 5 ? 5 : 10;
  return niceFraction * (10 ** exponent);
}

function stepDecimals(step) {
  let decimals = 0;
  let scaled = step;
  while (decimals < 6 && Math.abs(Math.round(scaled) - scaled) > 1e-9) {
    scaled *= 10;
    decimals += 1;
  }
  return decimals;
}

export function niceDomain(values, { integer = false, minZero = false, targetTicks = 5 } = {}) {
  const valid = values.map(Number).filter(Number.isFinite);
  if (!valid.length) {
    return integer
      ? { min: 0, max: 2, step: 1, decimals: 0, intervals: 2 }
      : { min: 0, max: 1, step: 0.2, decimals: 1, intervals: 5 };
  }
  if (integer) {
    // Trial indices are whole numbers anchored at zero, never fractional ticks.
    const paddedMax = Math.max(2, Math.ceil(Math.max(...valid) + Math.max(1, Math.max(...valid) * 0.08)));
    const candidates = [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2000, 2500, 5000];
    const step = candidates.find((candidate) => Math.ceil(paddedMax / candidate) <= 6) || paddedMax;
    const max = Math.ceil(paddedMax / step) * step;
    return { min: 0, max, step, decimals: 0, intervals: Math.round(max / step) };
  }
  let min = Math.min(...valid);
  let max = Math.max(...valid);
  if (min === max) {
    const padding = Math.abs(min || 1) * 0.1 || 1;
    min -= padding;
    max += padding;
  } else {
    const padding = (max - min) * 0.12;
    min -= padding;
    max += padding;
  }
  if (minZero) min = Math.min(0, min);
  const step = niceStep(max - min, targetTicks);
  const decimals = stepDecimals(step);
  const snappedMin = Math.floor((min + step * 1e-9) / step) * step;
  const snappedMax = Math.ceil((max - step * 1e-9) / step) * step;
  const lower = minZero ? Math.max(0, snappedMin) : snappedMin;
  const upper = snappedMax > lower ? snappedMax : lower + step;
  return { min: lower, max: upper, step, decimals, intervals: Math.max(1, Math.round((upper - lower) / step)) };
}

export function mountGrapher(container, options = {}) {
  ensureGrapherStyles();
  const {
    title = "Observation graph",
    xLabel = "Independent variable",
    yLabel = "Dependent variable",
    xUnit = "",
    yUnit = "",
    xInteger = false
  } = options;
  const root = el("section", { class: "grapher", "aria-label": title });
  const svg = el("svg", {
    viewBox: `0 0 ${VIEW_W} ${VIEW_H}`,
    class: "grapher-svg",
    role: "img",
    "aria-label": `${title}. ${xLabel} versus ${yLabel}`
  });
  const summary = el("div", { class: "grapher-summary", "aria-live": "polite" });
  root.append(svg, summary);
  container.append(root);

  let activeHideTooltip = () => {};
  const onSvgPointerLeave = () => activeHideTooltip();
  svg.addEventListener("pointerleave", onSvgPointerLeave);

  function render(rawPoints = []) {
    svg.replaceChildren();
    const points = rawPoints
      .filter((point) => point && Number.isFinite(Number(point.x)) && Number.isFinite(Number(point.y)))
      .map((point) => {
        const xError = Number(point.xError);
        const yError = Number(point.yError);
        return {
          ...point,
          x: Number(point.x),
          y: Number(point.y),
          xError: Number.isFinite(xError) ? Math.abs(xError) : 0,
          yError: Number.isFinite(yError) ? Math.abs(yError) : 0
        };
      });
    const plot = { left: 76, right: 680, top: 34, bottom: 282 };
    const xValues = points.length ? points.flatMap((p) => [p.x - (p.xError || 0), p.x + (p.xError || 0)]) : [];
    const yValues = points.length ? points.flatMap((p) => [p.y - (p.yError || 0), p.y + (p.yError || 0)]) : [];
    const xScale = niceDomain(xValues, { integer: xInteger, minZero: xInteger });
    const yScale = niceDomain(yValues);
    const sx = (x) => plot.left + ((x - xScale.min) / (xScale.max - xScale.min)) * (plot.right - plot.left);
    const sy = (y) => plot.bottom - ((y - yScale.min) / (yScale.max - yScale.min)) * (plot.bottom - plot.top);

    const regression = linearRegression(points);
    const outliers = detectOutliers(points, regression);

    svg.append(
      el("rect", { class: "graph-bg", x: 0, y: 0, width: VIEW_W, height: VIEW_H, rx: 12, fill: "var(--bg-panel)" }),
      text(title, 28, 25, { class: "graph-title", fill: "var(--text-primary)" }),
      el("rect", { class: "graph-plot-bg", x: plot.left, y: plot.top, width: plot.right - plot.left, height: plot.bottom - plot.top, fill: "var(--bg-bench)", stroke: "var(--border-subtle)" })
    );
    for (let index = 0; index <= xScale.intervals; index += 1) {
      const xValue = xScale.min + index * xScale.step;
      const x = sx(xValue);
      svg.append(
        line(x, plot.top, x, plot.bottom, { class: "graph-grid-line", stroke: "var(--border-subtle)", "stroke-width": 1 }),
        text(xValue.toFixed(xScale.decimals), x, plot.bottom + 23, { class: "graph-tick", "text-anchor": "middle" })
      );
    }
    for (let index = 0; index <= yScale.intervals; index += 1) {
      const yValue = yScale.min + index * yScale.step;
      const y = sy(yValue);
      svg.append(
        line(plot.left, y, plot.right, y, { class: "graph-grid-line", stroke: "var(--border-subtle)", "stroke-width": 1 }),
        text(yValue.toFixed(yScale.decimals), plot.left - 12, y + 4, { class: "graph-tick", "text-anchor": "end" })
      );
    }
    svg.append(
      line(plot.left, plot.bottom, plot.right, plot.bottom, { class: "graph-axis-line", stroke: "var(--text-secondary)", "stroke-width": 1.5 }),
      line(plot.left, plot.top, plot.left, plot.bottom, { class: "graph-axis-line", stroke: "var(--text-secondary)", "stroke-width": 1.5 }),
      text(`${xLabel}${xUnit ? ` (${xUnit})` : ""}`, (plot.left + plot.right) / 2, 330, { class: "graph-axis-label", "text-anchor": "middle" }),
      text(`${yLabel}${yUnit ? ` (${yUnit})` : ""}`, 20, (plot.top + plot.bottom) / 2, { class: "graph-axis-label", "text-anchor": "middle", transform: `rotate(-90 20 ${(plot.top + plot.bottom) / 2})` })
    );

    // Draw regression fit path beneath plotted points for legibility
    if (regression.slope !== null && points.length >= 2) {
      const x1 = Math.min(...points.map((point) => point.x));
      const x2 = Math.max(...points.map((point) => point.x));
      svg.append(path(`M ${sx(x1)} ${sy(regression.slope * x1 + regression.intercept)} L ${sx(x2)} ${sy(regression.slope * x2 + regression.intercept)}`, {
        class: "graph-fit-line",
        "data-fit-line": "true",
        fill: "none",
        stroke: "var(--accent-amber)",
        "stroke-width": 2,
        "stroke-dasharray": "7 5"
      }));
    }

    // Reserve circular keep-out zones around every plotted dot for collision-free labels
    const occupiedBoxes = points.map((p) => {
      const px = sx(p.x);
      const py = sy(p.y);
      return { x1: px - 9, y1: py - 9, x2: px + 9, y2: py + 9 };
    });

    // Build shared edge-clamped hover tooltip overlay (appended last so it sits on top)
    const tipGroup = el("g", { class: "graph-tooltip", "data-graph-tooltip": "true", visibility: "hidden" });
    const tipBg = el("rect", { class: "graph-tooltip-bg", x: 0, y: 0, width: 120, height: 34, rx: 6 });
    const tipText = el("text", { class: "graph-tooltip-text", x: 10, y: 15 });
    const tipLine1 = el("tspan", { x: 10, dy: 0 });
    const tipLine2 = el("tspan", { x: 10, dy: 14 });
    tipText.append(tipLine1, tipLine2);
    tipGroup.append(tipBg, tipText);

    const hideTooltip = () => tipGroup.setAttribute("visibility", "hidden");
    activeHideTooltip = hideTooltip;
    const showTooltip = (point, px, py, isOutlier) => {
      const titlePart = point.label !== undefined && point.label !== null ? `${point.label}` : "Point";
      const header = isOutlier ? `${titlePart} (Outlier)` : titlePart;
      const xErrStr = point.xError ? ` ±${point.xError}` : "";
      const yErrStr = point.yError ? ` ±${point.yError}` : "";
      const body = `(${point.x}${xErrStr}${xUnit ? ` ${xUnit}` : ""}, ${point.y}${yErrStr}${yUnit ? ` ${yUnit}` : ""})`;
      tipLine1.textContent = header;
      tipLine2.textContent = body;
      const maxLen = Math.max(header.length, body.length);
      const tipW = clamp(maxLen * 6.8 + 20, 110, VIEW_W - 16);
      const tipH = 38;
      const pos = clampTooltipBox(px, py, tipW, tipH, VIEW_W, VIEW_H);
      tipBg.setAttribute("x", pos.x);
      tipBg.setAttribute("y", pos.y);
      tipBg.setAttribute("width", tipW);
      tipBg.setAttribute("height", tipH);
      tipText.setAttribute("x", pos.x + 10);
      tipText.setAttribute("y", pos.y + 15);
      tipLine1.setAttribute("x", pos.x + 10);
      tipLine2.setAttribute("x", pos.x + 10);
      tipGroup.setAttribute("visibility", "visible");
    };

    points.forEach((point, idx) => {
      const x = sx(point.x);
      const y = sy(point.y);
      const isOutlier = outliers.has(idx);

      if (point.xError) {
        const xLeft = sx(point.x - point.xError);
        const xRight = sx(point.x + point.xError);
        const capTop = clamp(y - ERROR_CAP_HALF, plot.top, plot.bottom);
        const capBot = clamp(y + ERROR_CAP_HALF, plot.top, plot.bottom);
        svg.append(
          line(xLeft, y, xRight, y, { stroke: "var(--accent-amber)", "stroke-width": 1.5, class: "x-error-bar" }),
          line(xLeft, capTop, xLeft, capBot, { stroke: "var(--accent-amber)", "stroke-width": 1.5, class: "x-error-bar-cap error-bar-cap" }),
          line(xRight, capTop, xRight, capBot, { stroke: "var(--accent-amber)", "stroke-width": 1.5, class: "x-error-bar-cap error-bar-cap" })
        );
      }
      if (point.yError) {
        const yTop = sy(point.y + point.yError);
        const yBot = sy(point.y - point.yError);
        const capLeft = clamp(x - ERROR_CAP_HALF, plot.left, plot.right);
        const capRight = clamp(x + ERROR_CAP_HALF, plot.left, plot.right);
        svg.append(
          line(x, yTop, x, yBot, { stroke: "var(--accent-amber)", "stroke-width": 1.5, class: "y-error-bar" }),
          line(capLeft, yTop, capRight, yTop, { stroke: "var(--accent-amber)", "stroke-width": 1.5, class: "y-error-bar-cap error-bar-cap" }),
          line(capLeft, yBot, capRight, yBot, { stroke: "var(--accent-amber)", "stroke-width": 1.5, class: "y-error-bar-cap error-bar-cap" })
        );
      }
      if (isOutlier) {
        svg.append(el("circle", {
          cx: x,
          cy: y,
          r: 10,
          fill: "none",
          stroke: "var(--accent-fault)",
          "stroke-width": 1.6,
          "stroke-dasharray": "3 2",
          class: "graph-outlier-ring"
        }));
      }
      const dotAria = `${point.label ?? `Point ${idx + 1}`}: x=${point.x}${xUnit ? ` ${xUnit}` : ""}, y=${point.y}${yUnit ? ` ${yUnit}` : ""}${isOutlier ? ", outlier" : ""}`;
      const dot = el("circle", {
        cx: x,
        cy: y,
        r: 6,
        fill: "var(--bg-bench)",
        stroke: isOutlier ? "var(--accent-fault)" : "var(--accent-primary)",
        "stroke-width": 2.5,
        class: isOutlier ? "graph-point graph-point-outlier" : "graph-point",
        "data-outlier": isOutlier ? "true" : "false",
        tabindex: "0",
        role: "img",
        "aria-label": dotAria
      });
      dot.addEventListener("pointerenter", () => showTooltip(point, x, y, isOutlier));
      dot.addEventListener("pointerleave", hideTooltip);
      dot.addEventListener("focus", () => showTooltip(point, x, y, isOutlier));
      dot.addEventListener("blur", hideTooltip);
      svg.append(dot);

      if (point.label !== undefined && point.label !== null) {
        const pos = placePointLabel(x, y, point.label, plot, occupiedBoxes);
        svg.append(text(point.label, pos.x, pos.y, {
          class: isOutlier ? "graph-point-label graph-point-label-outlier" : "graph-point-label",
          fill: isOutlier ? "var(--accent-fault)" : "var(--text-secondary)"
        }));
      }
    });

    svg.append(tipGroup);

    summary.replaceChildren();
    const values = regression.slope === null
      ? ["Log at least two distinct x values to fit a line."]
      : [
          `Slope = ${regression.slope.toPrecision(5)}${yUnit && xUnit ? ` ${yUnit}/${xUnit}` : ""}`,
          `Intercept = ${regression.intercept.toPrecision(5)}`,
          `R² = ${regression.r2 === null ? "—" : regression.r2.toFixed(4)}`,
          `${points.length} plotted trial${points.length === 1 ? "" : "s"}`
        ];
    if (outliers.size > 0) {
      values.push(`${outliers.size} outlier${outliers.size === 1 ? "" : "s"} flagged`);
    }
    for (const value of values) summary.append(el("span", { text: value }));
    return { ...regression, outliers: [...outliers] };
  }

  render([]);
  return {
    element: root,
    render,
    destroy() {
      svg.removeEventListener("pointerleave", onSvgPointerLeave);
      root.remove();
    }
  };
}
