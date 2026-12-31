import {
  svgRoot, rect, circle, line, path, text, group
} from "../../../instruments/instrument_utils.js";
import {
  mountAnalogAmmeter, mountAnalogVoltmeter, mountSlidingRheostat,
  mountBatteryEliminator, mountPlugKey, mountWireRouter
} from "../../../instruments/electrical/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";
import { evaluate, CONSTANTS } from "./sim.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  } catch {
    return fallback;
  }
}

const FAULT_TITLES = {
  ammeter_in_parallel_short_circuit: "AMMETER IN PARALLEL — SHORT CIRCUIT",
  voltmeter_in_series_zero_current: "VOLTMETER IN SERIES — ZERO CURRENT",
  reversed_meter_polarity: "REVERSED METER POLARITY",
  joule_heating_drift: "JOULE HEATING — R DRIFT"
};

const MODE_LABELS = ["SINGLE", "SERIES", "PARALLEL"];
const MODE_FORMULAS = ["R_eq = R₁", "R_eq = R₁ + R₂", "R_eq = R₁·R₂ / (R₁ + R₂)"];

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "checked") node.checked = Boolean(value);
    else if (key === "value") node.value = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function nsEl(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    node.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null) continue;
    node.append(child);
  }
  return node;
}

function nsText(content, attrs) {
  const node = nsEl("text", attrs);
  node.textContent = String(content);
  return node;
}

function clamp01(value) {
  return Math.min(1, Math.max(0, value));
}

function polar(cx, cy, radius, degrees) {
  const radians = (degrees * Math.PI) / 180;
  return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
}

// Needle angle for a 0..1 deflection fraction with slight overtravel both ways.
function meterAngle(frac, startDeg, sweepDeg) {
  let t;
  if (frac <= 0) t = Math.max(frac, -0.12);
  else if (frac >= 1) t = 1 + 0.1 * Math.min(1, frac - 1);
  else t = frac;
  return startDeg + t * sweepDeg;
}

// ---- Geometry (all in the 960 x 560 bench frame) ----
const WIPER_X_MIN = 66;
const WIPER_X_MAX = 296;
const WIPER_Y = 408;
const RH_TUBE_Y = 328;
const SHELF_TOP = 188;
const BASE_TOP = 470;
const A_DIAL = { cx: 296, cy: 128, r: 50 };
const V_DIAL = { cx: 448, cy: 128, r: 50 };
const R1_BOBBIN = { x: 576, y: 330, w: 200, h: 34, cy: 347 };
const R2_BOBBIN = { x: 576, y: 396, w: 200, h: 34, cy: 413 };
const BP = { x: 72.5, y: 49 };
const BN = { x: 157.5, y: 49 };

function wiperXFor(rheostatOhm) {
  const frac = clamp01((Number(rheostatOhm) || 0) / 50);
  return WIPER_X_MIN + frac * (WIPER_X_MAX - WIPER_X_MIN);
}

function sampleCubic(p0, p1, p2, p3, segments = 22) {
  const points = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const mt = 1 - t;
    points.push({
      x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
      y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y
    });
  }
  return points;
}

// Build the current-flow polyline routes (BP -> BN) for the given mode.
// Returns an array of routes; each route is an array of {x, y} points.
// Lead geometry is parsed from the same path 'd' strings used by the SVG,
// so the canvas dots always travel exactly along the drawn wires.
function buildLoopRoutes(state) {
  const modeIdx = Math.round(Math.min(2, Math.max(0, Number(state.circuitModeIndex) || 0)));
  const wx = wiperXFor(state.rheostatOhm);
  const head = []
    .concat(samplePathD(l1PathD()))
    .concat([{ x: 48, y: 349 }, { x: wx, y: 349 }])
    .concat([{ x: wx, y: 356 }, { x: wx, y: 420 }])
    .concat(samplePathD(l2PathD(wx)))
    .concat([{ x: 246, y: 120 }, { x: A_DIAL.cx, y: A_DIAL.cy }, { x: 346, y: 120 }])
    .concat(samplePathD(l3PathD()))
    .concat([{ x: 397, y: 340 }, { x: 489, y: 340 }]);

  const seriesJumper = sampleCubic({ x: 576, y: 347 }, { x: 536, y: 360 }, { x: 536, y: 400 }, { x: 576, y: 413 });

  if (modeIdx === 2) {
    const headFull = head.concat(samplePathD(l4PathD(2)));
    const l5 = samplePathD(l5PathD(2));
    const branchUpper = [{ x: 776, y: 379 }, { x: 776, y: 347 }, { x: 576, y: 347 }, { x: 576, y: 380 }];
    const branchLower = [{ x: 776, y: 380 }, { x: 776, y: 413 }, { x: 576, y: 413 }, { x: 576, y: 380 }];
    return [
      headFull.concat(branchUpper, l5),
      headFull.concat(branchLower, l5)
    ];
  }
  if (modeIdx === 1) {
    return [
      head
        .concat(samplePathD(l4PathD(1)))
        .concat([{ x: 776, y: 347 }, { x: 576, y: 347 }])
        .concat(seriesJumper)
        .concat([{ x: 776, y: 413 }])
        .concat(samplePathD(l5PathD(1)))
    ];
  }
  return [
    head
      .concat(samplePathD(l4PathD(0)))
      .concat([{ x: 776, y: 347 }, { x: 576, y: 347 }])
      .concat(samplePathD(l5PathD(0)))
  ];
}

function routeLength(points) {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return total;
}

function pointAlong(points, distance) {
  let remaining = distance;
  for (let i = 1; i < points.length; i += 1) {
    const seg = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    if (remaining <= seg && seg > 0) {
      const t = remaining / seg;
      return {
        x: points[i - 1].x + (points[i].x - points[i - 1].x) * t,
        y: points[i - 1].y + (points[i].y - points[i - 1].y) * t
      };
    }
    remaining -= seg;
  }
  return points[points.length - 1];
}

const STYLE_TEXT = `
.ohms-lab { display: grid; gap: 14px; min-width: 0; }
.ohms-layout { display: grid; grid-template-columns: minmax(0, 1fr) 356px; gap: 16px; align-items: start; }
.ohms-bench { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); overflow: hidden; min-width: 0; }
.ohms-bench-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--border-subtle); flex-wrap: wrap; }
.ohms-bench-hint { font-size: 11px; color: var(--text-muted); font-family: var(--font-mono); }
.ohms-bench-title { font-size: 13px; font-weight: 600; color: var(--text-primary); letter-spacing: .04em; }
.ohms-stage { padding: 10px 12px 12px; background: radial-gradient(circle at 50% 18%, #1a2532, var(--bg-bench) 80%); display: grid; gap: 10px; min-width: 0; }
.ohms-board { position: relative; width: 100%; max-width: 960px; margin: 0 auto; }
.ohms-board svg { display: block; width: 100%; height: auto; }
.ohms-companions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; min-width: 0; }
.ohms-companion { min-width: 0; display: flex; align-items: center; justify-content: center; }
.ohms-companion > div { width: 100%; min-width: 0; }
.ohms-companion .instrument-svg { width: 100%; height: auto; max-height: 148px; display: block; }
.ohms-drawer { display: grid; gap: 12px; min-width: 0; }
.ohms-section { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); padding: 10px; display: grid; gap: 8px; min-width: 0; }
.ohms-section h3 { margin: 0; font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--text-secondary); }
.ohms-control { display: grid; gap: 4px; min-width: 0; }
.ohms-control-head { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; color: var(--text-secondary); }
.ohms-control-head output { color: var(--accent-primary); font-family: var(--font-mono); white-space: nowrap; }
.ohms-control input[type="range"] { margin: 0; }
.ohms-nudges { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.ohms-nudges button { min-height: 32px; padding: 4px 6px; font: 12px var(--font-mono); }
.ohms-mode-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.ohms-mode-btn { min-height: 40px; padding: 6px 4px; font: 600 11px var(--font-sans); color: var(--text-secondary); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); background: var(--bg-bench); cursor: pointer; display: grid; gap: 2px; justify-items: center; align-content: center; }
.ohms-mode-btn span { font: 10px var(--font-mono); color: var(--text-muted); }
.ohms-mode-btn[aria-pressed="true"] { border-color: var(--accent-primary); color: var(--accent-primary); box-shadow: 0 0 0 1px var(--accent-primary) inset; }
.ohms-mode-btn[aria-pressed="true"] span { color: var(--accent-primary); }
.ohms-status { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 10px 12px; border-radius: var(--radius-md); border: 1px solid var(--border-subtle); font: 12px var(--font-mono); color: var(--text-secondary); background: var(--bg-bench); }
.ohms-status.good { border-color: var(--accent-success); color: var(--accent-success); }
.ohms-status.warn { border-color: var(--accent-amber); color: var(--accent-amber); }
.ohms-status.fault { border-color: var(--accent-fault); color: var(--accent-fault); }
.ohms-telemetry { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.ohms-telemetry div { padding: 8px 10px; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); background: var(--bg-bench); min-width: 0; }
.ohms-telemetry span { display: block; font-size: 10.5px; letter-spacing: .02em; color: var(--text-muted); }
.ohms-telemetry strong { display: block; font: 600 14px var(--font-mono); color: var(--text-primary); overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.ohms-faults { display: grid; gap: 8px; }
.ohms-fault { border: 1px solid var(--accent-fault); border-radius: var(--radius-md); padding: 10px 12px; background: rgba(244, 63, 94, .08); font-size: 12px; color: var(--text-primary); }
.ohms-fault strong { display: block; color: var(--accent-fault); font-size: 11px; letter-spacing: .05em; }
.ohms-fault p { margin: 4px 0 0; color: var(--text-secondary); line-height: 1.45; }
.ohms-toggles { display: grid; gap: 8px; }
.ohms-toggle { display: flex; align-items: center; gap: 9px; font-size: 13px; color: var(--text-secondary); cursor: pointer; }
.ohms-toggle input { width: 17px; height: 17px; accent-color: var(--accent-primary); flex: none; }
.ohms-advisory { margin: 0; font-size: 12px; color: var(--accent-amber); line-height: 1.45; }
.ohms-help { margin: 0; font-size: 11px; color: var(--text-muted); line-height: 1.45; }
@media (max-width: 1000px) {
  .ohms-layout { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 600px) {
  .ohms-companions { grid-template-columns: repeat(1, minmax(0, 1fr)); }
  .ohms-companion .instrument-svg { max-height: 190px; }
  .ohms-telemetry { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`;

export function primerDiagram() {
  const root = svgRoot("0 0 720 250", "Ohm's law circuit schematic: battery eliminator, plug key, ammeter in series with the rheostat and load resistor, voltmeter across the load.", "primer-diagram");
  root.append(
    text("OHM'S LAW — CIRCUIT SCHEMATIC", 24, 28, { fill: "var(--text-primary)", "font-size": 16, "font-weight": 650 }),
    text("V = I · R", 696, 28, { fill: "var(--accent-primary)", "font-size": 17, "font-family": "var(--font-mono)", "font-weight": 700, "text-anchor": "end" }),
    // battery cell (long/short pairs)
    line(52, 118, 52, 138, { stroke: "var(--inst-face)", "stroke-width": 2.4 }),
    line(64, 104, 64, 152, { stroke: "var(--inst-face)", "stroke-width": 4.2 }),
    line(76, 118, 76, 138, { stroke: "var(--inst-face)", "stroke-width": 2.4 }),
    line(88, 104, 88, 152, { stroke: "var(--inst-face)", "stroke-width": 4.2 }),
    text("6.0 V DC", 70, 172, { fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // wires
    line(52, 128, 150, 128, { stroke: "var(--accent-positive)", "stroke-width": 2.2 }),
    line(150, 128, 236, 128, { stroke: "var(--accent-positive)", "stroke-width": 2.2 }),
    // plug key
    line(150, 100, 150, 128, { stroke: "var(--inst-brass)", "stroke-width": 3.4 }),
    line(186, 100, 186, 128, { stroke: "var(--inst-brass)", "stroke-width": 3.4 }),
    line(146, 100, 192, 76, { stroke: "var(--inst-brass)", "stroke-width": 3.4, "stroke-linecap": "round" }),
    text("K", 168, 62, { fill: "var(--text-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // ammeter
    circle(286, 128, 22, { fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
    text("A", 286, 134, { fill: "var(--inst-ink)", "font-size": 15, "font-weight": 700, "text-anchor": "middle" }),
    line(308, 128, 374, 128, { stroke: "var(--accent-positive)", "stroke-width": 2.2 }),
    // rheostat (rectangular element with arrow)
    rect(374, 108, 84, 40, { rx: 6, fill: "none", stroke: "var(--inst-copper)", "stroke-width": 2.6 }),
    line(388, 128, 444, 128, { stroke: "var(--inst-copper)", "stroke-width": 2.4 }),
    path("M 400 100 L 418 96 L 414 112 Z", { fill: "var(--inst-copper)" }),
    text("Rh", 416, 172, { fill: "var(--text-secondary)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    line(458, 128, 522, 128, { stroke: "var(--accent-positive)", "stroke-width": 2.2 }),
    // load resistor zigzag
    path("M 522 128 l 8 -12 l 8 24 l 8 -24 l 8 24 l 8 -24 l 8 24 l 8 -12", { fill: "none", stroke: "var(--inst-copper)", "stroke-width": 2.6, "stroke-linejoin": "round" }),
    text("R (load)", 552, 172, { fill: "var(--text-secondary)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // return wire
    line(578, 128, 636, 128, { stroke: "var(--accent-negative)", "stroke-width": 2.2 }),
    line(636, 128, 636, 210, { stroke: "var(--accent-negative)", "stroke-width": 2.2 }),
    line(636, 210, 70, 210, { stroke: "var(--accent-negative)", "stroke-width": 2.2 }),
    line(70, 210, 70, 154, { stroke: "var(--accent-negative)", "stroke-width": 2.2 }),
    // voltmeter across the load
    line(522, 128, 522, 60, { stroke: "var(--text-secondary)", "stroke-width": 1.6 }),
    line(578, 128, 578, 60, { stroke: "var(--text-secondary)", "stroke-width": 1.6 }),
    line(522, 60, 530, 60, { stroke: "var(--text-secondary)", "stroke-width": 1.6 }),
    line(562, 60, 578, 60, { stroke: "var(--text-secondary)", "stroke-width": 1.6 }),
    circle(546, 60, 17, { fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2.6 }),
    text("V", 546, 66, { fill: "var(--inst-ink)", "font-size": 13, "font-weight": 700, "text-anchor": "middle" }),
    text("A is in series · V is in parallel — never the other way round", 360, 240, { fill: "var(--text-muted)", "font-size": 11, "text-anchor": "middle" })
  );
  return root;
}

const METER_START = 200;
const METER_SWEEP = 140;
const METER_NUMERAL_R = 30;
const METER_TICK_R0 = 44;
const METER_TICK_MINOR = 52;

function meterAngleDeg(frac) {
  const t = frac <= 0 ? Math.max(frac, -0.12) : frac >= 1 ? 1 + 0.1 * Math.min(1, frac - 1) : frac;
  return METER_START + t * METER_SWEEP;
}

function needlePoints(cx, cy, length, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    tip: { x: cx + Math.cos(rad) * length, y: cy + Math.sin(rad) * length },
    tail: { x: cx - Math.cos(rad) * 12, y: cy - Math.sin(rad) * 12 }
  };
}

// Path 'd' helpers (M + C + L only, so the canvas sampler can parse them)
function l1PathD() {
  return "M 72.5 46 C 30 60, 4 160, 8 300 C 9 336, 16 348, 28.5 352";
}
function l2PathD(wx) {
  return `M ${wx} 420 C ${(wx - 40).toFixed(1)} 448, 148 450, 92 380 C 34 298, 60 156, 142 114 C 176 94, 220 98, 244 118`;
}
function l3PathD() {
  return "M 346 120 C 380 118, 386 230, 386 300 C 388 322, 391 332, 396 338.5";
}
function l4PathD(modeIdx) {
  if (modeIdx === 2) return "M 489 340 C 570 336, 665 348, 774.5 379";
  return "M 489 340 C 560 332, 650 330, 720 334 C 748 337, 764 341, 774.5 345";
}
function l5PathD(modeIdx) {
  if (modeIdx === 1) return "M 776 413 C 690 450, 380 458, 160 452 C 40 448, 0 330, 2 185 C 12 110, 55 72, 157 46";
  if (modeIdx === 2) return "M 576 380 C 460 425, 280 452, 110 448 C 25 444, 0 320, 2 182 C 12 110, 55 72, 157 46";
  return "M 576 347 C 470 395, 320 448, 120 446 C 30 442, 2 320, 4 180 C 12 110, 55 72, 157 46";
}
function l6PathD(modeIdx) {
  if (modeIdx === 2) return "M 498 120 C 625 116, 760 225, 775 378";
  return "M 498 120 C 610 112, 750 175, 777 342";
}
function l7PathD(modeIdx) {
  if (modeIdx === 1) return "M 398 120 C 320 260, 480 355, 640 372 C 710 379, 748 392, 772 411";
  if (modeIdx === 2) return "M 398 120 C 478 138, 555 245, 573.5 378";
  return "M 398 120 C 470 132, 545 220, 573.5 344";
}

// Parse an SVG path containing only M / C / L commands into absolute points.
function samplePathD(d, segmentsPerCubic = 20) {
  const tokens = String(d).match(/[MCL]|-?\d+(?:\.\d+)?/g) || [];
  const points = [];
  let i = 0;
  let cmd = null;
  let cx = 0, cy = 0;
  const readNum = () => Number(tokens[i++]);
  while (i < tokens.length) {
    const t = tokens[i];
    if (t === "M" || t === "C" || t === "L") { cmd = t; i += 1; continue; }
    if (cmd === "M") { cx = readNum(); cy = readNum(); points.push({ x: cx, y: cy }); cmd = "L"; continue; }
    if (cmd === "L") { cx = readNum(); cy = readNum(); points.push({ x: cx, y: cy }); continue; }
    if (cmd === "C") {
      const c1 = { x: readNum(), y: readNum() };
      const c2 = { x: readNum(), y: readNum() };
      const end = { x: readNum(), y: readNum() };
      const start = { x: cx, y: cy };
      const pts = sampleCubic(start, c1, c2, end, segmentsPerCubic);
      for (const p of pts.slice(1)) points.push(p);
      cx = end.x; cy = end.y; continue;
    }
    i += 1;
  }
  return points;
}

function windingPath(x0, x1, cy, amp, pitch) {
  const len = Math.max(0, x1 - x0);
  if (len < 4) return "";
  const n = Math.max(1, Math.round(len / pitch));
  const step = len / n;
  let d = `M ${x0.toFixed(1)} ${cy.toFixed(1)}`;
  for (let k = 0; k < n; k += 1) {
    const xm = x0 + (k + 0.5) * step;
    const xe = x0 + (k + 1) * step;
    const dir = k % 2 === 0 ? -1 : 1;
    d += ` L ${xm.toFixed(1)} ${(cy + dir * amp).toFixed(1)} L ${xe.toFixed(1)} ${cy.toFixed(1)}`;
  }
  return d;
}

export function mount(container, api) {
  const root = h("div", { class: "ohms-lab" });
  const style = h("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const boardHost = h("div", { class: "ohms-board", "data-bench-board": "ohms-law" });
  const ammeterHost = h("div", { class: "ohms-companion" });
  const voltmeterHost = h("div", { class: "ohms-companion" });
  const rheostatHost = h("div", { class: "ohms-companion" });
  const batteryHost = h("div", { class: "ohms-companion" });
  const plugKeyHost = h("div", { class: "ohms-companion" });
  const wireHost = h("div", { class: "ohms-companion" });

  const benchHead = h("div", { class: "ohms-bench-head" },
    h("span", { class: "ohms-bench-title", text: "OHM'S LAW BENCH" }),
    h("span", { class: "ohms-bench-hint", text: "Drag the rheostat wiper ◂ ▸ · arrows fine-tune · Home/End" })
  );
  const stage = h("div", { class: "ohms-stage" },
    boardHost,
    h("div", { class: "ohms-companions" }, ammeterHost, voltmeterHost, rheostatHost),
    h("div", { class: "ohms-companions" }, batteryHost, plugKeyHost, wireHost)
  );
  const bench = h("section", { class: "ohms-bench", "aria-label": "Ohm's law apparatus" }, benchHead, stage);

  const statusEl = h("div", { class: "ohms-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "ohms-faults", role: "alert" });
  const advisoryHost = h("div");

  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", {
      type: "range", min, max, step, value: 0,
      "aria-label": label, "data-control": key
    });
    const format = (value) => `${Number(value).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    const control = h("label", { class: "ohms-control" },
      h("span", { class: "ohms-control-head" }, h("span", { text: label }), output),
      input
    );
    input.addEventListener("input", () => {
      output.textContent = format(input.value);
      api.dispatch({ type: "set", key, value: Number(input.value) });
    });
    input.addEventListener("change", () => api.playSound("click"));
    sliders.set(key, { input, output, format });
    return control;
  }

  function makeToggle(key, label, checked) {
    const input = h("input", { type: "checkbox", "data-control": key, checked });
    const wrapper = h("label", { class: "ohms-toggle" }, input, h("span", { text: label }));
    input.addEventListener("change", () => {
      api.dispatch({ type: "toggle", key });
      api.playSound("click");
    });
    return { wrapper, input };
  }

  const toggleRefs = new Map();
  function registerToggle(toggle) {
    toggleRefs.set(toggle.input.getAttribute("data-control"), toggle.input);
    return toggle.wrapper;
  }

  const modeButtons = [];
  function makeModeButton(index, label, formula) {
    const btn = h("button", {
      type: "button", class: "ohms-mode-btn", "data-mode": String(index),
      "aria-pressed": index === 0 ? "true" : "false",
      "aria-label": `Load combination: ${label}`,
      onclick: () => {
        api.dispatch({ type: "set", key: "circuitModeIndex", value: index });
        api.playSound("click");
      }
    }, label, h("span", { text: formula }));
    modeButtons.push(btn);
    return btn;
  }

  const setupSection = h("section", { class: "ohms-section" },
    h("h3", { text: "Apparatus Setup" }),
    makeSlider({ key: "supplyVoltageV", label: "Supply voltage (eliminator)", unit: "V", min: 0.5, max: 12, step: 0.5, digits: 1 }),
    makeSlider({ key: "resistor1Ohm", label: "Resistor R₁", unit: "Ω", min: 2, max: 30, step: 0.5, digits: 1 }),
    makeSlider({ key: "resistor2Ohm", label: "Resistor R₂", unit: "Ω", min: 2, max: 30, step: 0.5, digits: 1 }),
    h("div", { class: "ohms-control-head" }, h("span", { text: "Load combination" })),
    h("div", { class: "ohms-mode-row", role: "group", "aria-label": "Load combination" },
      makeModeButton(0, "Single", "R₁"),
      makeModeButton(1, "Series", "R₁+R₂"),
      makeModeButton(2, "Parallel", "R₁∥R₂")
    )
  );

  const liveSection = h("section", { class: "ohms-section" },
    h("h3", { text: "Live Controls" }),
    makeSlider({ key: "rheostatOhm", label: "Rheostat resistance Rh", unit: "Ω", min: 0, max: 50, step: 0.5, digits: 1 }),
    h("div", { class: "ohms-nudges" },
      ...[["−2.0", -2], ["−0.5", -0.5], ["+0.5", 0.5], ["+2.0", 2]].map(([label, delta]) =>
        h("button", {
          type: "button", "data-nudge": String(delta),
          "aria-label": `Rheostat ${label} ohms`,
          onclick: () => {
            const current = Number(api.getState().rheostatOhm) || 0;
            const next = Math.min(50, Math.max(0, Math.round((current + delta) * 2) / 2));
            api.dispatch({ type: "set", key: "rheostatOhm", value: next });
            api.playSound("click");
          }
        }, `${label} Ω`)
      )
    )
  );

  const telemetryItems = [
    ["current", "Current I"],
    ["voltage", "Load voltage V"],
    ["resistance", "Measured R = V / I"],
    ["req", "Theoretical R_eq"],
    ["power", "Load power P"],
    ["mode", "Combination"]
  ];
  const telemetryRefs = new Map();
  const telemetry = h("div", { class: "ohms-telemetry" },
    telemetryItems.map(([key, label]) => {
      const valueEl = h("strong", { text: "—" });
      telemetryRefs.set(key, valueEl);
      return h("div", {}, h("span", { text: label }), valueEl);
    })
  );

  const faultSection = h("section", { class: "ohms-section" },
    h("h3", { text: "Circuit Checks & Faults" }),
    h("div", { class: "ohms-toggles" },
      registerToggle(makeToggle("keyClosed", "Plug key closed", true)),
      registerToggle(makeToggle("ammeterInParallel", "Ammeter wired in parallel", false)),
      registerToggle(makeToggle("voltmeterInSeries", "Voltmeter wired in series", false)),
      registerToggle(makeToggle("reversedPolarity", "Meter leads reversed", false)),
      registerToggle(makeToggle("jouleHeating", "Resistor element overheating", false))
    ),
    h("p", { class: "ohms-help", text: "Faults block logging until they are cleared — recognise the symptom, fix the wiring, then log." })
  );

  const telemetrySection = h("section", { class: "ohms-section" },
    h("h3", { text: "Telemetry & Actions" }),
    telemetry
  );

  const drawer = h("aside", { class: "ohms-drawer", "aria-label": "Controls and telemetry" },
    statusEl, faultHost, advisoryHost, setupSection, liveSection, telemetrySection, faultSection
  );
  root.append(h("div", { class: "ohms-layout" }, bench, drawer));

  const initial = api.getState();
  const ammeter = mountAnalogAmmeter(ammeterHost, { range: CONSTANTS.AMMETER_RANGE_A.value, value: 0 });
  const voltmeter = mountAnalogVoltmeter(voltmeterHost, { range: CONSTANTS.VOLTMETER_RANGE_V.value, value: 0 });
  const rheostat = mountSlidingRheostat(rheostatHost, { resistance: initial.rheostatOhm ?? 10, maxResistance: 50 });
  const battery = mountBatteryEliminator(batteryHost, { voltage: initial.supplyVoltageV ?? 6, on: true, reversed: false, currentA: 0 });
  const plugKey = mountPlugKey(plugKeyHost, { closed: true });
  const wireRouter = mountWireRouter(wireHost, { sag: 35, polarity: true });
  const instruments = [ammeter, voltmeter, rheostat, battery, plugKey, wireRouter];

  // ---------------- Bench board SVG (960 x 560) ----------------
  const boardSvg = nsEl("svg", {
    viewBox: "0 0 960 560",
    preserveAspectRatio: "xMidYMid meet",
    class: "instrument-svg",
    role: "img",
    "aria-label": "Ohm’s law 960 by 560 bench board"
  });

  // wooden bench base + two-deck shelf (posts + plank)
  boardSvg.append(
    nsEl("rect", { x: 0, y: BASE_TOP, width: 960, height: 90, fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    nsEl("line", { x1: 0, y1: 500, x2: 960, y2: 500, stroke: "#553c2c", "stroke-width": 1.4, opacity: 0.6 }),
    nsEl("line", { x1: 0, y1: 528, x2: 960, y2: 528, stroke: "#553c2c", "stroke-width": 1.2, opacity: 0.45 }),
    nsEl("rect", { x: 18, y: 205, width: 16, height: 265, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }),
    nsEl("rect", { x: 926, y: 205, width: 16, height: 265, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }),
    nsEl("rect", { x: 12, y: SHELF_TOP, width: 936, height: 17, rx: 4, fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 })
  );

  // bench title
  boardSvg.append(
    nsText("OHM'S LAW BENCH", { x: 300, y: 22, fill: "var(--text-primary)", "font-size": "16", "font-weight": "650", "text-anchor": "middle" }),
    nsText("V = I · R   ·   SINGLE / SERIES / PARALLEL", { x: 300, y: 40, fill: "var(--text-muted)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "1.2" })
  );

  // resistor pack support posts (grounded bobbins)
  boardSvg.append(
    nsEl("rect", { x: 604, y: 364, width: 12, height: 106, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
    nsEl("rect", { x: 732, y: 364, width: 12, height: 106, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
    nsEl("rect", { x: 604, y: 430, width: 12, height: 40, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
    nsEl("rect", { x: 732, y: 430, width: 12, height: 40, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 })
  );

  // leads (paths sampled by the canvas current-flow animator)
  const leadVoltColor = "var(--text-secondary)";
  const leadPos = "var(--accent-positive)";
  const leadNeg = "var(--accent-negative)";
  const L1 = nsEl("path", { d: l1PathD(), fill: "none", stroke: leadPos, "stroke-width": 2.6, "stroke-linecap": "round" });
  const L2 = nsEl("path", { d: l2PathD(120), fill: "none", stroke: leadPos, "stroke-width": 2.6, "stroke-linecap": "round" });
  const L3 = nsEl("path", { d: l3PathD(), fill: "none", stroke: leadPos, "stroke-width": 2.6, "stroke-linecap": "round" });
  const L4 = nsEl("path", { d: l4PathD(0), fill: "none", stroke: leadPos, "stroke-width": 2.6, "stroke-linecap": "round" });
  const L5 = nsEl("path", { d: l5PathD(0), fill: "none", stroke: leadNeg, "stroke-width": 2.6, "stroke-linecap": "round" });
  const L6 = nsEl("path", { d: l6PathD(0), fill: "none", stroke: leadVoltColor, "stroke-width": 1.8, "stroke-linecap": "round", opacity: 0.95 });
  const L7 = nsEl("path", { d: l7PathD(0), fill: "none", stroke: leadVoltColor, "stroke-width": 1.8, "stroke-linecap": "round", opacity: 0.95 });
  boardSvg.append(L1, L5, L6, L7, L2, L3, L4);

  // series jumper + parallel joint links (visibility by mode)
  const jumperSeries = nsEl("path", { d: "M 576 347 C 536 360, 536 400, 576 413", fill: "none", stroke: "var(--inst-copper)", "stroke-width": 4, "stroke-linecap": "round", display: "none" });
  const linkParallelLeft = nsEl("path", { d: "M 576 347 L 576 413", fill: "none", stroke: "var(--inst-copper)", "stroke-width": 4.5, "stroke-linecap": "round", display: "none" });
  const linkParallelRight = nsEl("path", { d: "M 776 347 L 776 413", fill: "none", stroke: "var(--inst-copper)", "stroke-width": 4.5, "stroke-linecap": "round", display: "none" });
  boardSvg.append(jumperSeries, linkParallelLeft, linkParallelRight);

  // ---- Battery eliminator (top deck, freestanding on shelf) ----
  const ledEl = nsEl("circle", { cx: 172, cy: 88, r: 5, fill: "var(--accent-success)" });
  const lcdText = nsText("6.0 V DC", { x: 115, y: 118, fill: "var(--accent-primary)", "font-size": "23", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 40, y: 70, width: 150, height: 120, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsEl("rect", { x: 52, y: 84, width: 126, height: 58, rx: 7, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    nsText("OUTPUT", { x: 62, y: 99, fill: "var(--text-muted)", "font-size": "8.5", "font-family": "var(--font-mono)" }),
    ledEl,
    lcdText,
    nsText("BATTERY", { x: 115, y: 158, fill: "var(--text-primary)", "font-size": "11", "font-weight": "600", "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("ELIMINATOR · DC", { x: 115, y: 174, fill: "var(--text-muted)", "font-size": "8", "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // terminals on top edge
    nsEl("rect", { x: 68, y: 52, width: 9, height: 18, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
    nsEl("rect", { x: 153, y: 52, width: 9, height: 18, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
    nsEl("circle", { cx: BP.x, cy: BP.y, r: 8, fill: "var(--inst-bezel)", stroke: "var(--accent-positive)", "stroke-width": 2.4 }),
    nsEl("circle", { cx: BP.x, cy: BP.y, r: 3.6, fill: "var(--inst-brass)" }),
    nsEl("circle", { cx: BN.x, cy: BN.y, r: 8, fill: "var(--inst-bezel)", stroke: "var(--accent-negative)", "stroke-width": 2.4 }),
    nsEl("circle", { cx: BN.x, cy: BN.y, r: 3.6, fill: "var(--inst-brass)" }),
    nsText("+", { x: BP.x, y: 38, fill: "var(--accent-positive)", "font-size": "15", "font-weight": "800", "text-anchor": "middle" }),
    nsText("−", { x: BN.x, y: 38, fill: "var(--accent-negative)", "font-size": "15", "font-weight": "800", "text-anchor": "middle" })
  );

  // ---- Analog dial builder (ammeter / voltmeter) ----
  function buildDial({ cx, cy, r, unit, rangeLabel, numerals, pinLeft, pinRight }) {
    const groupEl = nsEl("g");
    groupEl.append(
      nsEl("rect", { x: cx - 8, y: cy + r - 2, width: 16, height: SHELF_TOP + 8 - (cy + r - 2), fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
      nsEl("circle", { cx, cy, r, fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 4 }),
      nsEl("circle", { cx, cy, r: r - 7, fill: "none", stroke: "#b9b2a5", "stroke-width": 1.2, opacity: 0.8 })
    );
    // scale arc + ticks (205°..335°)
    const arcStart = METER_START;
    const arcEnd = METER_START + METER_SWEEP;
    const a0 = polar(cx, cy, r - 12, arcStart);
    const a1 = polar(cx, cy, r - 12, arcEnd);
    groupEl.append(nsEl("path", {
      d: `M ${a0.x} ${a0.y} A ${r - 12} ${r - 12} 0 0 1 ${a1.x} ${a1.y}`,
      fill: "none", stroke: "var(--inst-ink)", "stroke-width": 1.6
    }));
    for (let i = 0; i <= 20; i += 1) {
      const ang = arcStart + (i / 20) * METER_SWEEP;
      const major = i % 10 === 0;
      const outer = polar(cx, cy, r - 12, ang);
      const inner = polar(cx, cy, major ? r - 22 : r - 17, ang);
      groupEl.append(nsEl("line", {
        x1: outer.x, y1: outer.y, x2: inner.x, y2: inner.y,
        stroke: "var(--inst-ink)", "stroke-width": major ? 1.6 : 0.8
      }));
    }
    numerals.forEach(({ value, angle }) => {
      const p = polar(cx, cy, METER_NUMERAL_R - 4, angle);
      groupEl.append(nsText(value, {
        x: p.x, y: p.y + 3.5, fill: "var(--inst-ink)", "font-size": "10.5",
        "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "middle"
      }));
    });
    // unit letter + range note under the pivot
    groupEl.append(
      nsText(unit, { x: cx, y: cy + 16, fill: "var(--inst-ink)", "font-size": "17", "font-weight": "700", "text-anchor": "middle" }),
      nsText(rangeLabel, { x: cx, y: cy + 29, fill: "var(--inst-ink)", "font-size": "7.5", "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 })
    );
    // pins
    groupEl.append(
      nsEl("circle", { cx: pinLeft, cy, r: 5.5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.2 }),
      nsEl("circle", { cx: pinRight, cy, r: 5.5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.2 })
    );
    // needle (updated in render)
    const pivotY = cy;
    const needle = nsEl("line", { x1: cx, y1: pivotY, x2: cx, y2: cy - (r - 12), stroke: "var(--accent-fault)", "stroke-width": 2.6, "stroke-linecap": "round" });
    const tail = nsEl("line", { x1: cx, y1: pivotY, x2: cx, y2: cy + 12, stroke: "var(--accent-fault)", "stroke-width": 2.2, "stroke-linecap": "round", opacity: 0.8 });
    groupEl.append(needle, tail, nsEl("circle", { cx, cy: pivotY, r: 5.2, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.4 }));
    boardSvg.append(groupEl);
    return { needle, tail, cx, cy };
  }

  const ammeterDial = buildDial({
    cx: A_DIAL.cx, cy: A_DIAL.cy, r: A_DIAL.r, unit: "A", rangeLabel: "0 – 2 A",
    numerals: [
      { value: "0", angle: METER_START },
      { value: "1", angle: METER_START + METER_SWEEP / 2 },
      { value: "2", angle: METER_START + METER_SWEEP }
    ],
    pinLeft: 246, pinRight: 346
  });
  const voltmeterDial = buildDial({
    cx: V_DIAL.cx, cy: V_DIAL.cy, r: V_DIAL.r, unit: "V", rangeLabel: "0 – 10 V",
    numerals: [
      { value: "0", angle: METER_START },
      { value: "5", angle: METER_START + METER_SWEEP / 2 },
      { value: "10", angle: METER_START + METER_SWEEP }
    ],
    pinLeft: 398, pinRight: 498
  });

  // ---- Mode display module (freestanding on shelf) ----
  const modeValueText = nsText("SINGLE", { x: 598, y: 118, fill: "var(--accent-primary)", "font-size": "19", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const modeFormulaText = nsText("R_eq = R₁", { x: 598, y: 143, fill: "var(--text-secondary)", "font-size": "11", "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const reqReadoutText = nsText("R_eq = 10.0 Ω", { x: 598, y: 168, fill: "var(--text-primary)", "font-size": "12.5", "font-weight": "600", "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 498, y: 76, width: 200, height: 112, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsEl("rect", { x: 508, y: 86, width: 180, height: 92, rx: 7, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    nsText("LOAD MODE", { x: 598, y: 103, fill: "var(--text-muted)", "font-size": "8.5", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "1.4" }),
    modeValueText,
    modeFormulaText,
    reqReadoutText
  );

  // ---- Sliding rheostat (bottom deck) ----
  const windingFull = nsEl("path", { d: windingPath(48, 314, 349, 11, 17), fill: "none", stroke: "var(--inst-copper)", "stroke-width": 3.1, opacity: 0.55 });
  const windingHot = nsEl("path", { d: windingPath(48, 120, 349, 11, 17), fill: "none", stroke: "var(--inst-copper)", "stroke-width": 3.4 });
  boardSvg.append(
    nsEl("rect", { x: 20, y: 324, width: 20, height: 50, rx: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }),
    nsEl("rect", { x: 324, y: 324, width: 20, height: 50, rx: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }),
    nsEl("rect", { x: 36, y: RH_TUBE_Y, width: 290, height: 42, rx: 21, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 5 }),
    nsEl("rect", { x: 44, y: RH_TUBE_Y + 6, width: 274, height: 9, rx: 4.5, fill: "#ffffff", opacity: 0.28 }),
    windingFull,
    windingHot,
    nsEl("circle", { cx: 30, cy: 349, r: 6.5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.4 }),
    nsEl("circle", { cx: 334, cy: 349, r: 6.5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.4, opacity: 0.55 }),
    nsText("SLIDING RHEOSTAT · RH", { x: 181, y: 314, fill: "var(--text-secondary)", "font-size": "11", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "1.1" })
  );
  const rheoValueText = nsText("10.0 Ω", { x: 181, y: 442, fill: "var(--accent-primary)", "font-size": "14", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(rheoValueText);

  // wiper handle — the drag/keyboard target ([data-interactive-handle])
  const wiperG = nsEl("g", {
    "data-interactive-handle": "",
    tabindex: "0",
    role: "slider",
    "aria-label": "Rheostat sliding contact (Rh)",
    "aria-valuemin": "0",
    "aria-valuemax": "50",
    "aria-valuenow": "10",
    "aria-orientation": "horizontal",
    style: "cursor: grab;"
  }, [
    nsEl("rect", { x: -4, y: 366, width: 8, height: 26, fill: "var(--inst-bezel-light)" }),
    nsEl("rect", { x: -12, y: 356, width: 24, height: 13, rx: 3.5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.6 }),
    nsEl("circle", { cx: 0, cy: WIPER_Y, r: 14, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2.6 }),
    nsEl("line", { x1: -6, y1: WIPER_Y, x2: 6, y2: WIPER_Y, stroke: "var(--inst-brass)", "stroke-width": 2 }),
    nsEl("line", { x1: -6, y1: WIPER_Y + 5, x2: 6, y2: WIPER_Y + 5, stroke: "var(--inst-brass)", "stroke-width": 1.4, opacity: 0.75 }),
    nsEl("line", { x1: -6, y1: WIPER_Y - 5, x2: 6, y2: WIPER_Y - 5, stroke: "var(--inst-brass)", "stroke-width": 1.4, opacity: 0.75 })
  ]);
  boardSvg.append(wiperG);

  // ---- Plug key K (freestanding on base) ----
  const plugBar = nsEl("g", {}, [
    nsEl("rect", { x: 398, y: 336, width: 108, height: 14, rx: 7, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.8 }),
    nsEl("circle", { cx: 406, cy: 343, r: 8, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 })
  ]);
  boardSvg.append(
    nsEl("rect", { x: 372, y: 392, width: 140, height: 78, rx: 6, fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    nsEl("rect", { x: 384, y: 344, width: 26, height: 48, rx: 3, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.8 }),
    nsEl("rect", { x: 476, y: 344, width: 26, height: 48, rx: 3, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.8 }),
    plugBar,
    nsEl("circle", { cx: 397, cy: 340, r: 5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
    nsEl("circle", { cx: 489, cy: 340, r: 5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
    nsText("K", { x: 442, y: 430, fill: "var(--inst-face)", "font-size": "19", "font-weight": "800", "text-anchor": "middle" }),
    nsText("PLUG KEY", { x: 442, y: 446, fill: "var(--inst-face-dim)", "font-size": "8", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "1.3" })
  );

  // ---- Resistor pack: R1 / R2 bobbins ----
  const r2Group = nsEl("g");
  const r1Zig = nsEl("path", { d: windingPath(R1_BOBBIN.x + 12, R1_BOBBIN.x + R1_BOBBIN.w - 12, R1_BOBBIN.cy, 9, 18), fill: "none", stroke: "var(--inst-copper)", "stroke-width": 3.4 });
  const r2Zig = nsEl("path", { d: windingPath(R2_BOBBIN.x + 12, R2_BOBBIN.x + R2_BOBBIN.w - 12, R2_BOBBIN.cy, 9, 18), fill: "none", stroke: "var(--inst-copper)", "stroke-width": 3.4 });
  boardSvg.append(
    nsEl("rect", { x: R1_BOBBIN.x, y: R1_BOBBIN.y, width: R1_BOBBIN.w, height: R1_BOBBIN.h, rx: 17, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
    r1Zig
  );
  r2Group.append(
    nsEl("rect", { x: R2_BOBBIN.x, y: R2_BOBBIN.y, width: R2_BOBBIN.w, height: R2_BOBBIN.h, rx: 17, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
    r2Zig
  );
  boardSvg.append(r2Group);
  boardSvg.append(
    nsEl("circle", { cx: 576, cy: R1_BOBBIN.cy, r: 6.5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.4 }),
    nsEl("circle", { cx: 776, cy: R1_BOBBIN.cy, r: 6.5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.4 }),
    nsEl("circle", { cx: 576, cy: R2_BOBBIN.cy, r: 6.5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.4 }),
    nsEl("circle", { cx: 776, cy: R2_BOBBIN.cy, r: 6.5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.4 })
  );
  const r1Label = nsText("R₁ = 10.0 Ω", { x: 676, y: 322, fill: "var(--text-secondary)", "font-size": "12.5", "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const r2Label = nsText("R₂ = 15.0 Ω", { x: 676, y: 451, fill: "var(--text-secondary)", "font-size": "12.5", "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(r1Label, r2Label);
  boardSvg.append(
    nsText("+", { x: 792, y: 342, fill: "var(--accent-positive)", "font-size": "15", "font-weight": "800" }),
    nsText("−", { x: 560, y: 342, fill: "var(--accent-negative)", "font-size": "15", "font-weight": "800", "text-anchor": "end" })
  );

  // ---- Precision loupe: magnified ammeter scale (r = 105, cream) ----
  const LOUPE = { cx: 812, cy: 130, r: 105, inner: 88, clip: 80 };
  const loupeClipId = `ohms-loupe-clip-${Math.random().toString(36).slice(2)}`;
  const loupeDefs = nsEl("defs");
  const loupeClip = nsEl("clipPath", { id: loupeClipId });
  loupeClip.append(nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.clip }));
  loupeDefs.append(loupeClip);
  boardSvg.append(loupeDefs);
  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "0.00" });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "#b9b2a5", "stroke-width": 2 })
  );
  const loupeScaleG = nsEl("g", { "clip-path": `url(#${loupeClipId})` });
  // arc centered below the loupe so it bows upward inside the circle
  const arcCx = LOUPE.cx, arcCy = 246, arcR = 128;
  const loupeA0 = polar(arcCx, arcCy, arcR, 232);
  const loupeA1 = polar(arcCx, arcCy, arcR, 308);
  loupeScaleG.append(nsEl("path", {
    d: `M ${loupeA0.x} ${loupeA0.y} A ${arcR} ${arcR} 0 0 1 ${loupeA1.x} ${loupeA1.y}`,
    fill: "none", stroke: "var(--inst-ink)", "stroke-width": 2.4
  }));
  const loupeAngle = (frac) => 232 + Math.min(1, Math.max(0, frac)) * 76;
  for (let i = 0; i <= 40; i += 1) {
    const frac = i / 40;
    const ang = loupeAngle(frac);
    const major = i % 20 === 0;
    const mid = i % 10 === 0;
    const outer = polar(arcCx, arcCy, arcR, ang);
    const inner = polar(arcCx, arcCy, major ? arcR - 17 : (mid ? arcR - 12 : arcR - 7), ang);
    loupeScaleG.append(nsEl("line", {
      x1: outer.x, y1: outer.y, x2: inner.x, y2: inner.y,
      stroke: "var(--inst-ink)", "stroke-width": major ? 1.8 : 0.9
    }));
  }
  [{ v: "0", f: 0 }, { v: "1", f: 0.5 }, { v: "2 A", f: 1 }].forEach(({ v, f }) => {
    const p = polar(arcCx, arcCy, arcR - 30, loupeAngle(f));
    loupeScaleG.append(nsText(v, { x: p.x, y: p.y + 4, fill: "var(--inst-ink)", "font-size": "13", "font-family": "var(--font-mono)", "font-weight": "700", "text-anchor": "middle" }));
  });
  const loupeNeedle = nsEl("line", { x1: arcCx, y1: arcCy, x2: polar(arcCx, arcCy, arcR - 4, loupeAngle(0)).x, y2: polar(arcCx, arcCy, arcR - 4, loupeAngle(0)).y, stroke: "var(--accent-fault)", "stroke-width": 3.6, "stroke-linecap": "round" });
  loupeScaleG.append(loupeNeedle);
  loupeG.append(loupeScaleG);
  // fixed vertical hairline + pivot cap + readouts
  loupeG.append(
    nsEl("circle", { cx: arcCx, cy: arcCy, r: 7.5, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.6 }),
    nsEl("line", { x1: LOUPE.cx, y1: LOUPE.cy - LOUPE.inner + 6, x2: LOUPE.cx, y2: 148, stroke: "var(--accent-fault)", "stroke-width": 1.3 }),
    nsText("×3 AMMETER", { x: LOUPE.cx, y: LOUPE.cy - 30, fill: "var(--inst-ink)", "font-size": "8.5", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "1.3", opacity: 0.8 })
  );
  const loupeReadout = nsText("0.00 A", { x: LOUPE.cx, y: LOUPE.cy + 44, fill: "var(--inst-ink)", "font-size": "17", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle" });
  loupeG.append(loupeReadout);
  boardSvg.append(loupeG);

  // ---- Fault badge below the wood base (y = 542) ----
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-fault)", "font-size": "15.5", "font-weight": "800", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "0.6", display: "none" });
  boardSvg.append(faultBadge);

  // ---- Canvas overlay (current-flow animation + fault FX) ----
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated conventional current flow and fault effects for the Ohm's law circuit");
  const svgHost = document.createElement("div");
  svgHost.style.position = "relative";
  svgHost.style.zIndex = "1";
  svgHost.append(boardSvg);
  boardHost.append(canvas, svgHost);

  const listeners = [];
  const on = (el, type, fn) => { el.addEventListener(type, fn); listeners.push([el, type, fn]); };

  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    const scale = Math.min(width / 960, height / 560);
    const ox = (width - 960 * scale) / 2;
    const oy = (height - 560 * scale) / 2;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, 960, 560);
    ctx.clip();

    const state = api.getState();
    const derived = evaluate(state);
    const modeIdx = derived.circuitMode === "series" ? 1 : derived.circuitMode === "parallel" ? 2 : 0;
    const current = Math.abs(derived.displayCurrentA || 0);
    const noCurrent = !state.keyClosed || state.voltmeterInSeries === 1;
    const shorted = state.ammeterInParallel === 1;
    const reversed = state.reversedPolarity === 1;
    const heatFault = state.jouleHeating === 1 || (derived.deltaT_C || 0) > 0;

    // --- conventional current dots (+ -> -) along the live loop ---
    const routes = buildLoopRoutes(state);
    const speed = shorted ? 1500 : noCurrent ? 0 : 140 + current * 300;
    const spacing = 46;
    const offset = (elapsed * speed) % spacing;
    const dotColor = getCssVar(shorted ? "--accent-fault" : "--accent-primary", "");
    ctx.save();
    for (const route of routes) {
      const total = routeLength(route);
      if (total <= 0) continue;
      for (let d = offset; d < total; d += spacing) {
        const dist = reversed ? Math.max(0, total - d) : d;
        const p = pointAlong(route, dist);
        ctx.globalAlpha = noCurrent ? 0.16 : 0.28;
        ctx.fillStyle = dotColor;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 5.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = noCurrent ? 0.22 : 0.95;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();

    // --- short circuit: jagged arcs + glow ring at the ammeter ---
    if (shorted) {
      const cx = A_DIAL.cx, cy = A_DIAL.cy;
      const pulse = 0.55 + 0.45 * Math.abs(Math.sin(elapsed * 0.012));
      ctx.save();
      ctx.strokeStyle = getCssVar("--accent-fault", "");
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 2.3;
      ctx.lineCap = "round";
      for (let i = 0; i < 7; i += 1) {
        const ang = (i * Math.PI * 2) / 7 + elapsed * 0.004;
        const r0 = A_DIAL.r * 0.68;
        const r1 = A_DIAL.r * (1.02 + 0.16 * Math.sin(elapsed * 0.02 + i * 1.7));
        const mid1 = r0 + (r1 - r0) * 0.38;
        const mid2 = r0 + (r1 - r0) * 0.68;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0);
        ctx.lineTo(cx + Math.cos(ang + 0.22) * mid1, cy + Math.sin(ang + 0.22) * mid1);
        ctx.lineTo(cx + Math.cos(ang - 0.18) * mid2, cy + Math.sin(ang - 0.18) * mid2);
        ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1);
        ctx.stroke();
      }
      ctx.globalAlpha = 0.5 * pulse;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, A_DIAL.r + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // --- joule heating: warm glow + shimmer above in-circuit bobbins ---
    if (heatFault) {
      const hot = modeIdx === 0 ? [R1_BOBBIN] : [R1_BOBBIN, R2_BOBBIN];
      ctx.save();
      ctx.fillStyle = getCssVar("--accent-amber", "");
      ctx.strokeStyle = getCssVar("--accent-amber", "");
      for (const bob of hot) {
        const cx = bob.x + bob.w / 2;
        const alpha = 0.16 + 0.09 * Math.sin(elapsed * 0.006 + bob.cy);
        for (const [radius, weight] of [[46, 1], [68, 0.62], [88, 0.34]]) {
          ctx.globalAlpha = alpha * weight;
          ctx.beginPath();
          ctx.arc(cx, bob.cy, radius, 0, Math.PI * 2);
          ctx.fill();
        }
        // rising heat shimmer (two wavy strokes)
        ctx.lineWidth = 1.6;
        for (const dx of [-34, 30]) {
          const sway = Math.sin(elapsed * 0.008 + dx) * 4;
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.moveTo(cx + dx, bob.y - 2);
          ctx.quadraticCurveTo(cx + dx + sway, bob.y - 14, cx + dx - sway, bob.y - 26);
          ctx.quadraticCurveTo(cx + dx - sway * 1.6, bob.y - 36, cx + dx + sway, bob.y - 46);
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // --- voltmeter in series: pulsing red dashed ring around the V dial ---
    if (state.voltmeterInSeries === 1) {
      const pulse = 0.45 + 0.4 * Math.abs(Math.sin(elapsed * 0.011));
      ctx.save();
      ctx.strokeStyle = getCssVar("--accent-fault", "");
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([7, 6]);
      ctx.beginPath();
      ctx.arc(V_DIAL.cx, V_DIAL.cy, V_DIAL.r + 8, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // --- reversed polarity: pulsing amber rings around both meters ---
    if (reversed) {
      const pulse = 0.45 + 0.4 * Math.abs(Math.sin(elapsed * 0.013));
      ctx.save();
      ctx.strokeStyle = getCssVar("--accent-amber", "");
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 2.2;
      for (const dial of [A_DIAL, V_DIAL]) {
        ctx.beginPath();
        ctx.arc(dial.cx, dial.cy, dial.r + 7, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  };

  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => {
    try { canvasLifecycle.resize(); } catch (_) { /* resize is best-effort */ }
  });
  canvasLifecycle.resize();
  canvasLifecycle.start();

  // ---- Drag + keyboard handling for the rheostat wiper ----
  let dragging = false;
  const setRheostatFromClientX = (clientX) => {
    const bounds = boardSvg.getBoundingClientRect();
    if (!bounds || !bounds.width) return;
    const svgX = (clientX - bounds.left) * (960 / bounds.width);
    const frac = (svgX - WIPER_X_MIN) / (WIPER_X_MAX - WIPER_X_MIN);
    const ohms = Math.round(Math.min(1, Math.max(0, frac)) * 50 * 2) / 2;
    api.dispatch({ type: "set", key: "rheostatOhm", value: ohms });
  };
  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    wiperG.style.cursor = "grabbing";
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* capture is best-effort */ }
    e.preventDefault();
  }
  function onPointerMove(e) {
    if (!dragging) return;
    setRheostatFromClientX(e.clientX);
  }
  function onPointerUp(e) {
    dragging = false;
    wiperG.style.cursor = "grab";
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* capture is best-effort */ }
  }
  on(wiperG, "pointerdown", onPointerDown);
  on(wiperG, "pointermove", onPointerMove);
  on(wiperG, "pointerup", onPointerUp);
  on(wiperG, "pointercancel", onPointerUp);
  const keyHandler = (e) => {
    const current = Number(api.getState().rheostatOhm) || 0;
    let handled = true;
    if (e.key === "Home") api.dispatch({ type: "set", key: "rheostatOhm", value: 0 });
    else if (e.key === "End") api.dispatch({ type: "set", key: "rheostatOhm", value: 50 });
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      api.dispatch({ type: "set", key: "rheostatOhm", value: Math.min(50, current + (e.shiftKey ? 2 : 0.5)) });
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      api.dispatch({ type: "set", key: "rheostatOhm", value: Math.max(0, current - (e.shiftKey ? 2 : 0.5)) });
    } else handled = false;
    if (handled) {
      e.preventDefault();
      api.playSound("click");
    }
  };
  on(wiperG, "keydown", keyHandler);

  // ---- Dynamic board updates ----
  function updateWiper(rheostatOhm) {
    const wx = wiperXFor(rheostatOhm);
    wiperG.setAttribute("transform", `translate(${wx}, 0)`);
    wiperG.setAttribute("aria-valuenow", String(Number(rheostatOhm).toFixed(1)));
    wiperG.setAttribute("aria-valuetext", `${Number(rheostatOhm).toFixed(1)} ohms`);
    windingHot.setAttribute("d", windingPath(48, Math.min(314, Math.max(48, wx)), 349, 11, 17));
    L2.setAttribute("d", l2PathD(wx));
    rheoValueText.textContent = `${Number(rheostatOhm).toFixed(1)} Ω`;
  }

  function updateDial(dial, fraction, overload) {
    const frac = Math.min(1.15, Math.max(-0.12, fraction));
    const angle = meterAngleDeg(frac);
    const len = 38;
    const { tip, tail } = needlePoints(dial.cx, dial.cy, len, angle);
    dial.needle.setAttribute("x2", String(tip.x));
    dial.needle.setAttribute("y2", String(tip.y));
    dial.needle.setAttribute("stroke", overload ? "var(--accent-fault)" : "var(--inst-ink)");
    dial.tail.setAttribute("x1", String(dial.cx));
    dial.tail.setAttribute("y1", String(dial.cy));
    dial.tail.setAttribute("x2", String(tail.x));
    dial.tail.setAttribute("y2", String(tail.y));
    dial.tail.setAttribute("stroke", overload ? "var(--accent-fault)" : "var(--inst-ink)");
  }

  function updateLoupe(derived) {
    const frac = Math.min(1.08, Math.max(-0.08, derived.deflectionI));
    const ang = 232 + frac * 76;
    const tip = polar(812, 246, 124, ang);
    loupeNeedle.setAttribute("x2", String(tip.x));
    loupeNeedle.setAttribute("y2", String(tip.y));
    const label = `${Math.abs(derived.displayCurrentA).toFixed(2)} A`;
    loupeReadout.textContent = label;
    loupeG.setAttribute("data-loupe-value", derived.displayCurrentA.toFixed(3));
  }

  function updateModeVisuals(modeIdx, derived) {
    const label = MODE_LABELS[modeIdx] || "SINGLE";
    modeValueText.textContent = label;
    modeFormulaText.textContent = MODE_FORMULAS[modeIdx] || MODE_FORMULAS[0];
    reqReadoutText.textContent = `R_eq = ${derived.R_eq_base_ohm.toFixed(2)} Ω`;
    jumperSeries.setAttribute("display", modeIdx === 1 ? "inline" : "none");
    linkParallelLeft.setAttribute("display", modeIdx === 2 ? "inline" : "none");
    linkParallelRight.setAttribute("display", modeIdx === 2 ? "inline" : "none");
    r2Group.setAttribute("opacity", modeIdx === 0 ? "0.25" : "1");
    r2Label.setAttribute("opacity", modeIdx === 0 ? "0.4" : "1");
    L4.setAttribute("d", l4PathD(modeIdx));
    L5.setAttribute("d", l5PathD(modeIdx));
    L6.setAttribute("d", l6PathD(modeIdx));
    L7.setAttribute("d", l7PathD(modeIdx));
    for (const btn of modeButtons) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-mode") === String(modeIdx) ? "true" : "false");
    }
  }

  function syncControls(state) {
    for (const [key, control] of sliders) {
      const value = Number(state[key]);
      if (document.activeElement !== control.input || Number(control.input.value) !== value) {
        control.input.value = String(value);
      }
      control.output.textContent = control.format(value);
    }
    for (const [key, input] of toggleRefs) {
      input.checked = Boolean(state[key]);
    }
  }

  function renderFaults(derived) {
    faultHost.replaceChildren();
    if (!derived.faults.length) return;
    for (const fault of derived.faults) {
      faultHost.append(h("div", { class: `ohms-fault${fault.severity === "warning" ? " warning" : ""}`, "data-fault": fault.code },
        h("strong", { text: FAULT_TITLES[fault.code] || fault.code.toUpperCase() }),
        h("p", { text: `${fault.message} ${fault.hint}` })
      ));
    }
    faultHost.append(h("button", {
      type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults",
      onclick: () => {
        api.dispatch({ type: "resetFaults" });
        api.playSound("click");
        api.showToast("Faults cleared — circuit restored");
      }
    }));
  }

  let previousCriticalSignature = "";

  function render(state, providedDerived) {
    const derived = providedDerived || evaluate(state);
    const modeIdx = derived.circuitMode === "series" ? 1 : derived.circuitMode === "parallel" ? 2 : 0;
    syncControls(state);
    updateWiper(state.rheostatOhm);
    updateDial(ammeterDial, derived.deflectionI, derived.overloadI);
    updateDial(voltmeterDial, derived.deflectionV, derived.overloadV);
    updateLoupe(derived);
    updateModeVisuals(modeIdx, derived);

    // companions mirror the sim state
    ammeter.render({ range: CONSTANTS.AMMETER_RANGE_A.value, value: derived.displayCurrentA });
    voltmeter.render({ range: CONSTANTS.VOLTMETER_RANGE_V.value, value: derived.voltmeterReadingV });
    rheostat.render({ resistance: state.rheostatOhm, maxResistance: 50 });
    battery.render({ voltage: state.supplyVoltageV, on: Boolean(state.keyClosed), reversed: state.reversedPolarity === 1, currentA: Math.abs(derived.I_A) });
    plugKey.render({ closed: state.keyClosed === 1 });
    wireRouter.render({ sag: 35, polarity: state.reversedPolarity !== 1 });

    r1Label.textContent = `R₁ = ${Number(state.resistor1Ohm).toFixed(1)} Ω`;
    r2Label.textContent = `R₂ = ${Number(state.resistor2Ohm).toFixed(1)} Ω`;
    lcdText.textContent = `${Number(state.supplyVoltageV).toFixed(1)} V DC`;
    ledEl.setAttribute("fill", state.keyClosed === 1 && state.reversedPolarity !== 1 ? "var(--accent-success)" : (state.keyClosed === 1 ? "var(--accent-amber)" : "var(--border-strong)"));
    plugBar.setAttribute("transform", state.keyClosed === 1 ? "rotate(0 502 344)" : "rotate(-30 502 344)");

    const critical = derived.faults.filter((fault) => fault.severity === "critical");
    const criticalSignature = critical.map((fault) => fault.code).join("|");
    if (criticalSignature && criticalSignature !== previousCriticalSignature) {
      api.playSound("fault");
      if (critical.length) api.showToast(critical[0].message, true);
    }
    previousCriticalSignature = criticalSignature;

    faultBadge.textContent = critical.length ? (FAULT_TITLES[critical[0].code] || "CIRCUIT FAULT") : "";
    faultBadge.setAttribute("display", critical.length ? "inline" : "none");

    if (critical.length) {
      statusEl.className = "ohms-status fault";
      statusEl.textContent = `FAULT • ${critical[0].message}`;
    } else if (!state.keyClosed) {
      statusEl.className = "ohms-status warn";
      statusEl.textContent = "OPEN KEY • Insert the plug key to energise the circuit";
    } else if (derived.canLog) {
      statusEl.className = "ohms-status good";
      statusEl.textContent = "READY TO LOG • Meters steady — read I and V, then Log Reading";
    } else {
      statusEl.className = "ohms-status warn";
      statusEl.textContent = "CHECK CIRCUIT • Meters unsteady — verify the wiring before logging";
    }

    telemetryRefs.get("current").textContent = `${derived.displayCurrentA >= 0 ? "+" : ""}${derived.displayCurrentA.toFixed(3)} A`;
    telemetryRefs.get("voltage").textContent = `${derived.voltmeterReadingV >= 0 ? "+" : ""}${derived.voltmeterReadingV.toFixed(2)} V`;
    telemetryRefs.get("resistance").textContent = derived.derived.R_measured_ohm === null ? "—" : `${derived.derived.R_measured_ohm.toFixed(2)} Ω`;
    telemetryRefs.get("req").textContent = `${derived.R_eq_base_ohm.toFixed(2)} Ω`;
    telemetryRefs.get("power").textContent = `${derived.powerLoadW.toFixed(2)} W`;
    telemetryRefs.get("mode").textContent = derived.mode_label;

    renderFaults(derived);
    advisoryHost.replaceChildren();
    for (const advisory of [...(derived.advisories || []), ...(derived.logBlockReason && !derived.canLog ? [derived.logBlockReason] : [])]) {
      advisoryHost.append(h("p", { class: "ohms-advisory", text: advisory }));
    }
  }

  // Initial paint (the app re-renders on every dispatch afterwards).
  render(initial, evaluate(initial));

  return {
    render,
    resize() {
      for (const instrument of instruments) instrument.resize();
      try { canvasLifecycle.resize(); } catch (_) { /* best-effort */ }
    },
    destroy() {
      for (const [el, type, fn] of listeners.splice(0)) {
        try { el.removeEventListener(type, fn); } catch (_) { /* best-effort */ }
      }
      try { canvasLifecycle.destroy(); } catch (_) { /* best-effort */ }
      try { roDisconnect(); } catch (_) { /* best-effort */ }
      for (const instrument of instruments) instrument.destroy();
      style.remove();
      root.remove();
    }
  };
}
