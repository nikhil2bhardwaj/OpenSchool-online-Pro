import { el, line, path, text, group, clamp } from "../instruments/instrument_utils.js";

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
    viewBox: "0 0 720 360",
    class: "grapher-svg",
    role: "img",
    "aria-label": `${title}. ${xLabel} versus ${yLabel}`
  });
  const summary = el("div", { class: "grapher-summary", "aria-live": "polite" });
  root.append(svg, summary);
  container.append(root);

  function render(rawPoints = []) {
    svg.replaceChildren();
    const points = rawPoints.filter((point) => Number.isFinite(Number(point.x)) && Number.isFinite(Number(point.y)))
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
    svg.append(
      el("rect", { x: 0, y: 0, width: 720, height: 360, rx: 12, fill: "var(--bg-panel)" }),
      text(title, 28, 25, { class: "graph-title", fill: "var(--text-primary)" }),
      el("rect", { x: plot.left, y: plot.top, width: plot.right - plot.left, height: plot.bottom - plot.top, fill: "var(--bg-bench)", stroke: "var(--border-subtle)" })
    );
    for (let index = 0; index <= xScale.intervals; index += 1) {
      const xValue = xScale.min + index * xScale.step;
      const x = sx(xValue);
      svg.append(
        line(x, plot.top, x, plot.bottom, { stroke: "var(--border-subtle)", "stroke-width": 1 }),
        text(xValue.toFixed(xScale.decimals), x, plot.bottom + 23, { class: "graph-tick", "text-anchor": "middle" })
      );
    }
    for (let index = 0; index <= yScale.intervals; index += 1) {
      const yValue = yScale.min + index * yScale.step;
      const y = sy(yValue);
      svg.append(
        line(plot.left, y, plot.right, y, { stroke: "var(--border-subtle)", "stroke-width": 1 }),
        text(yValue.toFixed(yScale.decimals), plot.left - 12, y + 4, { class: "graph-tick", "text-anchor": "end" })
      );
    }
    svg.append(
      line(plot.left, plot.bottom, plot.right, plot.bottom, { stroke: "var(--text-secondary)", "stroke-width": 1.5 }),
      line(plot.left, plot.top, plot.left, plot.bottom, { stroke: "var(--text-secondary)", "stroke-width": 1.5 }),
      text(`${xLabel}${xUnit ? ` (${xUnit})` : ""}`, (plot.left + plot.right) / 2, 330, { class: "graph-axis-label", "text-anchor": "middle" }),
      text(`${yLabel}${yUnit ? ` (${yUnit})` : ""}`, 20, (plot.top + plot.bottom) / 2, { class: "graph-axis-label", "text-anchor": "middle", transform: `rotate(-90 20 ${(plot.top + plot.bottom) / 2})` })
    );
    for (const point of points) {
      const x = sx(point.x);
      const y = sy(point.y);
      if (point.xError) svg.append(line(sx(point.x - point.xError), y, sx(point.x + point.xError), y, { stroke: "var(--accent-amber)", "stroke-width": 1.5, class: "x-error-bar" }));
      if (point.yError) svg.append(line(x, sy(point.y - point.yError), x, sy(point.y + point.yError), { stroke: "var(--accent-amber)", "stroke-width": 1.5, class: "y-error-bar" }));
      svg.append(el("circle", { cx: x, cy: y, r: 6, fill: "var(--bg-bench)", stroke: "var(--accent-primary)", "stroke-width": 2.5 }));
      if (point.label !== undefined && point.label !== null) {
        svg.append(text(point.label, x + 10, y - 10, { class: "graph-point-label" }));
      }
    }
    const regression = linearRegression(points);
    if (regression.slope !== null && points.length >= 2) {
      const x1 = Math.min(...points.map((point) => point.x));
      const x2 = Math.max(...points.map((point) => point.x));
      svg.append(path(`M ${sx(x1)} ${sy(regression.slope * x1 + regression.intercept)} L ${sx(x2)} ${sy(regression.slope * x2 + regression.intercept)}`, {
        fill: "none",
        stroke: "var(--accent-amber)",
        "stroke-width": 2,
        "stroke-dasharray": "7 5"
      }));
    }
    summary.replaceChildren();
    const values = regression.slope === null
      ? ["Log at least two distinct x values to fit a line."]
      : [
          `Slope = ${regression.slope.toPrecision(5)}${yUnit && xUnit ? ` ${yUnit}/${xUnit}` : ""}`,
          `Intercept = ${regression.intercept.toPrecision(5)}`,
          `R² = ${regression.r2 === null ? "—" : regression.r2.toFixed(4)}`,
          `${points.length} plotted trial${points.length === 1 ? "" : "s"}`
        ];
    for (const value of values) summary.append(el("span", { text: value }));
    return regression;
  }

  render([]);
  return { element: root, render, destroy() { root.remove(); } };
}
