import {
  svgRoot, rect, circle, line, path, text
} from "../../../instruments/instrument_utils.js";
import {
  mountMeterBridge, mountCenterZeroGalvanometer, mountResistanceBox,
  mountBatteryEliminator, mountPlugKey, mountWireRouter
} from "../../../instruments/electrical/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";
import { evaluate, CONSTANTS, MODE_META } from "./sim.js";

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
  end_error_extreme_balance_point: "EXTREME BALANCE POINT — END ERROR RISK",
  galvanometer_pegged_one_side: "GALVANOMETER PEGGED (±30 DIV)"
};

const MODE_BUTTONS = [
  { index: 0, label: "R₁ ONLY", sub: "Coil 1" },
  { index: 1, label: "R₂ ONLY", sub: "Coil 2" },
  { index: 2, label: "SERIES", sub: "R₁ + R₂" }
];

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "checked") node.checked = Boolean(value);
    else if (key === "value") node.value = value;
    else if (key.startsWith("on") && typeof value === "function") {
      const type = key.slice(2).toLowerCase();
      node.addEventListener(type, value);
      if (typeof h._onAdd === "function") h._onAdd(node, type, value);
    } else node.setAttribute(key, value === true ? "" : String(value));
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

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function polar(cx, cy, radius, degrees) {
  const rad = (degrees * Math.PI) / 180;
  return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
}

function needlePoints(cx, cy, length, angleDeg) {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    tip: { x: cx + Math.cos(rad) * length, y: cy + Math.sin(rad) * length },
    tail: { x: cx - Math.cos(rad) * 7, y: cy - Math.sin(rad) * 7 }
  };
}

// ---- Bench geometry (960 x 560) ----
const SHELF_TOP = 188;
const BASE_TOP = 470;
const WIRE_X0 = 110; // 0 cm
const WIRE_X1 = 850; // 100 cm
const WIRE_Y = 398;
const PX_PER_CM = (WIRE_X1 - WIRE_X0) / 100; // 7.4 px/cm
const BP = { x: 70, y: 49 };
const BN = { x: 154, y: 49 };
const KEY_L = { x: 224, y: 128 };
const KEY_R = { x: 304, y: 128 };
const G_DIAL = { cx: 434, cy: 128, r: 52 };
const G_LEFT_PIN = { x: 382, y: 128 };
const G_RIGHT_PIN = { x: 486, y: 128 };
const CENTRAL_POST = { x: 480, y: 302 };
const LEFT_GAP = { x0: 268, x1: 342, cx: 305, y: 302 };
const RIGHT_GAP = { x0: 618, x1: 692, cx: 655, y: 302 };
const LOUPE = { cx: 812, cy: 130, r: 105, inner: 88, clip: 80 };
const LOUPE_PX_PER_CM = 18; // ~2.43x over 7.4 px/cm, crisp mm ticks

function wireXFor(lengthCm) {
  return WIRE_X0 + clamp(Number(lengthCm) || 0, 0, 100) * PX_PER_CM;
}

function l1PathD() {
  return `M ${BP.x} ${BP.y} C 96 18, 198 18, ${KEY_L.x} ${KEY_L.y}`;
}
function l2PathD() {
  return `M ${KEY_R.x} ${KEY_R.y} C 292 222, 62 214, 62 326 C 62 372, 82 398, ${WIRE_X0} ${WIRE_Y}`;
}
function l3PathD() {
  return `M ${WIRE_X1} ${WIRE_Y} C 906 398, 916 458, 860 462 C 620 468, 220 468, 72 462 C 26 458, 20 380, 22 250 C 24 128, 128 16, ${BN.x} ${BN.y}`;
}
function l4GalvToStripD() {
  return `M ${G_LEFT_PIN.x} ${G_LEFT_PIN.y} C 362 192, 412 246, ${CENTRAL_POST.x} ${CENTRAL_POST.y}`;
}
function l5GalvToJockeyD(jockeyX) {
  const cx1 = 500 + (jockeyX - 500) * 0.25;
  const cx2 = jockeyX + (486 - jockeyX) * 0.22;
  return `M ${G_RIGHT_PIN.x} ${G_RIGHT_PIN.y} C ${cx1.toFixed(1)} 214, ${cx2.toFixed(1)} 256, ${jockeyX.toFixed(1)} 350`;
}

function sampleCubic(p0, p1, p2, p3, segments = 20) {
  const pts = [];
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const mt = 1 - t;
    pts.push({
      x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
      y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y
    });
  }
  return pts;
}

function samplePathD(d, segmentsPerCubic = 18) {
  const tokens = String(d).match(/[MCL]|-?\d+(?:\.\d+)?/g) || [];
  const points = [];
  let i = 0;
  let cmd = null;
  let cx = 0;
  let cy = 0;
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
      const pts = sampleCubic({ x: cx, y: cy }, c1, c2, end, segmentsPerCubic);
      for (const p of pts.slice(1)) points.push(p);
      cx = end.x;
      cy = end.y;
      continue;
    }
    i += 1;
  }
  return points;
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

function buildBridgeWireRoute() {
  return []
    .concat(samplePathD(l1PathD()))
    .concat([{ x: KEY_L.x, y: KEY_L.y }, { x: KEY_R.x, y: KEY_R.y }])
    .concat(samplePathD(l2PathD()))
    .concat([{ x: WIRE_X0, y: WIRE_Y }, { x: WIRE_X1, y: WIRE_Y }])
    .concat(samplePathD(l3PathD()));
}

function buildGalvRoute(jockeyX) {
  return []
    .concat(samplePathD(l4GalvToStripD()))
    .reverse()
    .concat(samplePathD(l5GalvToJockeyD(jockeyX)));
}

function coilSvgPath(x0, x1, cy, amp, turns) {
  const len = x1 - x0;
  const step = len / turns;
  let d = `M ${x0.toFixed(1)} ${cy.toFixed(1)}`;
  for (let k = 0; k < turns; k += 1) {
    const xm = x0 + (k + 0.5) * step;
    const xe = x0 + (k + 1) * step;
    const dir = k % 2 === 0 ? -1 : 1;
    d += ` L ${xm.toFixed(1)} ${(cy + dir * amp).toFixed(1)} L ${xe.toFixed(1)} ${cy.toFixed(1)}`;
  }
  return d;
}

const STYLE_TEXT = `
.mbs-lab { display: grid; gap: 14px; min-width: 0; }
.mbs-layout { display: grid; grid-template-columns: minmax(0, 1fr) 356px; gap: 16px; align-items: start; }
.mbs-bench { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); overflow: hidden; min-width: 0; }
.mbs-bench-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--border-subtle); flex-wrap: wrap; }
.mbs-bench-title { font-size: 13px; font-weight: 600; color: var(--text-primary); letter-spacing: .04em; }
.mbs-bench-hint { font-size: 11px; color: var(--text-muted); font-family: var(--font-mono); }
.mbs-stage { padding: 10px 12px 12px; background-color: var(--bg-bench); background-image: var(--bench-bg-image); background-size: var(--bench-bg-size); display: grid; gap: 10px; min-width: 0; }
.mbs-board { position: relative; width: 100%; max-width: 960px; margin: 0 auto; }
.mbs-board svg { display: block; width: 100%; height: auto; }
.mbs-companions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; min-width: 0; }
.mbs-companion { min-width: 0; display: flex; align-items: center; justify-content: center; }
.mbs-companion > div { width: 100%; min-width: 0; }
.mbs-companion .instrument-svg { width: 100%; height: auto; max-height: 148px; display: block; }
.mbs-drawer { display: grid; gap: 12px; min-width: 0; }
.mbs-section { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); padding: 10px; display: grid; gap: 8px; min-width: 0; }
.mbs-section h3 { margin: 0; font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--text-secondary); }
.mbs-control { display: grid; gap: 4px; min-width: 0; }
.mbs-control-head { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; color: var(--text-secondary); }
.mbs-control-head output { color: var(--accent-primary); font-family: var(--font-mono); white-space: nowrap; }
.mbs-control input[type="range"] { margin: 0; }
.mbs-nudges { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.mbs-nudges button { min-height: 32px; padding: 4px 6px; font: 12px var(--font-mono); }
.mbs-mode-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.mbs-mode-btn { min-height: 40px; padding: 6px 4px; font: 600 11px var(--font-sans); color: var(--text-secondary); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); background: var(--bg-bench); cursor: pointer; display: grid; gap: 2px; justify-items: center; align-content: center; }
.mbs-mode-btn span { font: 10px var(--font-mono); color: var(--text-muted); }
.mbs-mode-btn[aria-pressed="true"] { border-color: var(--accent-primary); color: var(--accent-primary); box-shadow: 0 0 0 1px var(--accent-primary) inset; }
.mbs-mode-btn[aria-pressed="true"] span { color: var(--accent-primary); }
.mbs-status { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 10px 12px; border-radius: var(--radius-md); border: 1px solid var(--border-subtle); font: 12px var(--font-mono); color: var(--text-secondary); background: var(--bg-bench); }
.mbs-status.good { border-color: var(--accent-success); color: var(--accent-success); }
.mbs-status.warn { border-color: var(--accent-amber); color: var(--accent-amber); }
.mbs-telemetry { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.mbs-telemetry div { padding: 8px 10px; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); background: var(--bg-bench); min-width: 0; }
.mbs-telemetry span { display: block; font-size: 10.5px; letter-spacing: .02em; color: var(--text-muted); }
.mbs-telemetry strong { display: block; font: 600 14px var(--font-mono); color: var(--text-primary); overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.mbs-faults { display: grid; gap: 8px; }
.mbs-fault { border: 1px solid var(--accent-amber); border-radius: var(--radius-md); padding: 10px 12px; background: rgba(245, 158, 11, .09); font-size: 12px; color: var(--text-primary); }
.mbs-fault strong { display: block; color: var(--accent-amber); font-size: 11px; letter-spacing: .05em; }
.mbs-fault p { margin: 4px 0 0; color: var(--text-secondary); line-height: 1.45; }
.mbs-toggles { display: grid; gap: 8px; }
.mbs-toggle { display: flex; align-items: center; gap: 9px; font-size: 13px; color: var(--text-secondary); cursor: pointer; }
.mbs-toggle input { width: 17px; height: 17px; accent-color: var(--accent-primary); flex: none; }
.mbs-advisory { margin: 0; font-size: 12px; color: var(--accent-amber); line-height: 1.45; }
.mbs-help { margin: 0; font-size: 11px; color: var(--text-muted); line-height: 1.45; }
@media (max-width: 1000px) {
  .mbs-layout { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 600px) {
  .mbs-companions { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mbs-companion .instrument-svg { max-height: 170px; }
}
`;

export function primerDiagram() {
  const root = svgRoot("0 0 720 250", "Metre bridge series combination schematic: known resistance R in the left gap, R1 and R2 in series in the right gap, centre-zero galvanometer to the jockey on the 100 cm wire.", "primer-diagram");
  root.append(
    text("METRE BRIDGE — SERIES COMBINATION", 24, 28, { fill: "var(--text-primary)", "font-size": 16, "font-weight": 650 }),
    text("Rₛ = R₁ + R₂", 696, 28, { fill: "var(--accent-primary)", "font-size": 17, "font-family": "var(--font-mono)", "font-weight": 700, "text-anchor": "end" }),
    // Left copper strip + right strip + central strip
    rect(82, 74, 120, 14, { rx: 2, fill: "var(--inst-brass)" }),
    rect(82, 74, 14, 118, { rx: 2, fill: "var(--inst-brass)" }),
    rect(280, 74, 160, 14, { rx: 2, fill: "var(--inst-brass)" }),
    rect(518, 74, 120, 14, { rx: 2, fill: "var(--inst-brass)" }),
    rect(624, 74, 14, 118, { rx: 2, fill: "var(--inst-brass)" }),
    // Known resistance R box in left gap
    rect(208, 63, 66, 36, { rx: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    text("R", 241, 86, { fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "text-anchor": "middle" }),
    // Series R1 + R2 coils in right gap
    path("M 440 81 L 448 73 L 456 89 L 464 73 L 472 89 L 480 81 L 488 73 L 496 89 L 504 73 L 512 89 L 518 81", { fill: "none", stroke: "var(--inst-copper)", "stroke-width": 2.4 }),
    text("R₁ + R₂", 479, 54, { fill: "var(--accent-primary)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Galvanometer + jockey
    line(360, 88, 360, 122, { stroke: "var(--accent-amber)", "stroke-width": 2.2 }),
    circle(360, 140, 18, { fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2.6 }),
    text("G", 360, 145, { fill: "var(--inst-ink)", "font-size": 13, "font-weight": 700, "text-anchor": "middle" }),
    line(360, 158, 360, 184, { stroke: "var(--accent-amber)", "stroke-width": 2.2 }),
    path("M 353 176 L 367 176 L 360 190 Z", { fill: "var(--accent-amber)" }),
    // Constantan wire 0-100 cm
    line(96, 192, 624, 192, { stroke: "var(--inst-copper)", "stroke-width": 4.2 }),
    circle(96, 192, 5, { fill: "var(--inst-brass)" }),
    circle(624, 192, 5, { fill: "var(--inst-brass)" }),
    text("0 cm", 96, 214, { fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    text("100 cm", 624, 214, { fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    text("ℓ", 228, 212, { fill: "var(--accent-primary)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    text("100 − ℓ", 492, 212, { fill: "var(--accent-primary)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    text("At null deflection (I_G = 0): R / Rₛ = ℓ / (100 − ℓ)   ·   Rₛ = R₁ + R₂", 360, 238, { fill: "var(--text-muted)", "font-size": 11, "text-anchor": "middle" })
  );
  return root;
}

export function mount(container, api) {
  const listeners = [];
  const on = (el, type, fn) => { el.addEventListener(type, fn); listeners.push([el, type, fn]); };
  const el = (tag, attrs, ...children) => {
    const prev = h._onAdd;
    h._onAdd = (node, type, fn) => listeners.push([node, type, fn]);
    try {
      return h(tag, attrs, ...children);
    } finally {
      h._onAdd = prev;
    }
  };
  const root = el("div", { class: "mbs-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const boardHost = h("div", { class: "mbs-board", "data-bench-board": "meter-bridge-series" });
  const bridgeHost = h("div", { class: "mbs-companion" });
  const galvHost = h("div", { class: "mbs-companion" });
  const rboxHost = h("div", { class: "mbs-companion" });
  const batteryHost = h("div", { class: "mbs-companion" });
  const keyHost = h("div", { class: "mbs-companion" });
  const wireHost = h("div", { class: "mbs-companion" });

  const benchHead = h("div", { class: "mbs-bench-head" },
    h("span", { class: "mbs-bench-title", text: "METER BRIDGE — SERIES COMBINATION BENCH" }),
    h("span", { class: "mbs-bench-hint", text: "Drag the jockey ◂ ▸ · arrows fine-tune · Shift = 1 cm · Home/End" })
  );
  const stage = h("div", { class: "mbs-stage" },
    boardHost,
    h("div", { class: "mbs-companions" }, bridgeHost, galvHost, rboxHost),
    h("div", { class: "mbs-companions" }, batteryHost, keyHost, wireHost)
  );
  const bench = h("section", { class: "mbs-bench", "aria-label": "Meter bridge series apparatus" }, benchHead, stage);

  const statusEl = h("div", { class: "mbs-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "mbs-faults", role: "alert" });
  const advisoryHost = h("div");

  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", {
      type: "range", min, max, step, value: 0,
      "aria-label": label, "data-control": key
    });
    const format = (val) => `${Number(val).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    const control = h("label", { class: "mbs-control" },
      h("span", { class: "mbs-control-head" }, h("span", { text: label }), output),
      input
    );
    on(input, "input", () => {
      output.textContent = format(input.value);
      api.dispatch({ type: "set", key, value: Number(input.value) });
    });
    on(input, "change", () => api.playSound("click"));
    sliders.set(key, { input, output, format });
    return control;
  }

  const toggleRefs = new Map();
  function makeToggle(key, label, checked) {
    const input = h("input", { type: "checkbox", "data-control": key, checked });
    const wrapper = h("label", { class: "mbs-toggle" }, input, h("span", { text: label }));
    on(input, "change", () => {
      api.dispatch({ type: "toggle", key });
      api.playSound("click");
    });
    toggleRefs.set(key, input);
    return wrapper;
  }

  const modeButtons = [];
  function makeModeButton({ index, label, sub }) {
    const btn = el("button", {
      type: "button", class: "mbs-mode-btn", "data-mode": String(index),
      "aria-pressed": index === 2 ? "true" : "false",
      "aria-label": `Unknown gap configuration: ${label}`,
      onclick: () => {
        api.dispatch({ type: "set", key: "modeIndex", value: index });
        api.playSound("click");
      }
    }, label, h("span", { text: sub }));
    modeButtons.push(btn);
    return btn;
  }

  const setupSection = h("section", { class: "mbs-section" },
    h("h3", { text: "Apparatus Setup" }),
    h("div", { class: "mbs-control-head" }, h("span", { text: "Unknown gap connection" })),
    h("div", { class: "mbs-mode-row", role: "group", "aria-label": "Resistance configuration" },
      ...MODE_BUTTONS.map(makeModeButton)
    ),
    makeSlider({ key: "r1Ohm", label: "Coil R₁", unit: "Ω", min: 2, max: 30, step: 0.5, digits: 1 }),
    makeSlider({ key: "r2Ohm", label: "Coil R₂", unit: "Ω", min: 2, max: 30, step: 0.5, digits: 1 }),
    h("div", { class: "mbs-toggles" },
      makeToggle("interchangeGaps", "Interchange R and X gaps", false)
    )
  );

  const liveSection = h("section", { class: "mbs-section" },
    h("h3", { text: "Live Controls" }),
    makeSlider({ key: "knownResistance", label: "Known resistance box R", unit: "Ω", min: 1, max: 150, step: 0.5, digits: 1 }),
    makeSlider({ key: "balanceLength", label: "Jockey length ℓ", unit: "cm", min: 0, max: 100, step: 0.1, digits: 1 }),
    h("div", { class: "mbs-nudges" },
      ...[["−1.0", -1], ["−0.1", -0.1], ["+0.1", 0.1], ["+1.0", 1]].map(([label, delta]) =>
        el("button", {
          type: "button", "data-nudge": String(delta),
          "aria-label": `Jockey ${label} centimetres`,
          onclick: () => {
            api.dispatch({ type: "jockey-adjust", delta });
            api.playSound("click");
          }
        }, `${label} cm`)
      )
    ),
    h("div", { class: "mbs-toggles" },
      makeToggle("keyClosed", "Plug key K closed", true),
      makeToggle("endErrorFault", "Extreme end-error fault", false)
    ),
    h("p", { class: "mbs-help", text: "Keep ℓ inside 30–70 cm to minimize copper-strip end error. Tap the jockey gently to find zero deflection." })
  );

  const telemetryRefs = new Map();
  const telemetryItems = [
    ["deflection", "Galvanometer θ"],
    ["length", "Length ℓ / (100−ℓ)"],
    ["xExp", "Measured X"],
    ["xTheo", "Target X (theo)"],
    ["ratio", "Ratio ℓ / (100−ℓ)"],
    ["error", "Deviation"]
  ];
  const telemetryGrid = h("div", { class: "mbs-telemetry" },
    telemetryItems.map(([key, label]) => {
      const strong = h("strong", { text: "—" });
      telemetryRefs.set(key, strong);
      return h("div", {}, h("span", { text: label }), strong);
    })
  );

  const telemetrySection = h("section", { class: "mbs-section" },
    h("h3", { text: "Telemetry & Actions" }),
    telemetryGrid
  );

  const drawer = h("aside", { class: "mbs-drawer", "aria-label": "Controls and telemetry" },
    statusEl, faultHost, advisoryHost, setupSection, liveSection, telemetrySection
  );
  root.append(h("div", { class: "mbs-layout" }, bench, drawer));

  // Mount all 6 shared Sprint 3 electrical companion instruments
  const initial = api.getState();
  const bridgeComp = mountMeterBridge(bridgeHost, {
    knownResistance: initial.knownResistance ?? 25,
    unknownResistance: (initial.r1Ohm ?? 10) + (initial.r2Ohm ?? 15),
    balanceLength: initial.balanceLength ?? 50,
    showSolution: false
  });
  const galvComp = mountCenterZeroGalvanometer(galvHost, { range: 30, value: 0 });
  const rboxVal = Number(initial.knownResistance ?? 25);
  const rboxComp = mountResistanceBox(rboxHost, {
    hundreds: Math.floor(rboxVal / 100) % 10,
    tens: Math.floor(rboxVal / 10) % 10,
    units: Math.floor(rboxVal) % 10,
    tenths: Math.round((rboxVal - Math.floor(rboxVal)) * 10) % 10
  });
  const batteryComp = mountBatteryEliminator(batteryHost, {
    voltage: CONSTANTS.SUPPLY_VOLTAGE_V.value,
    on: Boolean(initial.keyClosed ?? 1),
    reversed: false
  });
  const keyComp = mountPlugKey(keyHost, { closed: Boolean(initial.keyClosed ?? 1) });
  const wireComp = mountWireRouter(wireHost, { sag: 34, polarity: true });
  const instruments = [bridgeComp, galvComp, rboxComp, batteryComp, keyComp, wireComp];

  // ---- Primary 960 x 560 SVG Bench ----
  const boardSvg = nsEl("svg", {
    viewBox: "0 0 960 560",
    preserveAspectRatio: "xMidYMid meet",
    class: "instrument-svg",
    role: "img",
    "aria-label": "Meter bridge series combination 960 by 560 bench board"
  });

  // Grounded wooden bench base + two-deck shelf
  boardSvg.append(
    nsEl("rect", { x: 0, y: BASE_TOP, width: 960, height: 90, fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    nsEl("line", { x1: 0, y1: 500, x2: 960, y2: 500, stroke: "#553c2c", "stroke-width": 1.4, opacity: 0.6 }),
    nsEl("line", { x1: 0, y1: 528, x2: 960, y2: 528, stroke: "#553c2c", "stroke-width": 1.2, opacity: 0.45 }),
    nsEl("rect", { x: 18, y: 205, width: 14, height: 265, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.4 }),
    nsEl("rect", { x: 928, y: 205, width: 14, height: 265, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.4 }),
    nsEl("rect", { x: 12, y: SHELF_TOP, width: 936, height: 17, rx: 4, fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 })
  );

  // Bench heading (top-left/mid area clear of terminals and loupe)
  boardSvg.append(
    nsText("METRE BRIDGE · SERIES LAW", { x: 430, y: 24, fill: "var(--text-primary)", "font-size": "15", "font-weight": "650", "text-anchor": "middle" }),
    nsText("R / X = ℓ / (100 − ℓ)   ·   Rₛ = R₁ + R₂", { x: 430, y: 42, fill: "var(--text-muted)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "0.8" })
  );

  // Connecting leads (same path 'd' strings sampled by Canvas animator)
  const leadL1 = nsEl("path", { d: l1PathD(), fill: "none", stroke: "var(--accent-positive)", "stroke-width": 2.6, "stroke-linecap": "round" });
  const leadL2 = nsEl("path", { d: l2PathD(), fill: "none", stroke: "var(--accent-positive)", "stroke-width": 2.6, "stroke-linecap": "round" });
  const leadL3 = nsEl("path", { d: l3PathD(), fill: "none", stroke: "var(--accent-negative)", "stroke-width": 2.6, "stroke-linecap": "round" });
  const leadL4 = nsEl("path", { d: l4GalvToStripD(), fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2.4, "stroke-linecap": "round" });
  const leadL5 = nsEl("path", { d: l5GalvToJockeyD(wireXFor(50)), fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2.4, "stroke-linecap": "round" });
  boardSvg.append(leadL3, leadL1, leadL2, leadL4);

  // ---- Battery Eliminator (top shelf left) ----
  const batteryLed = nsEl("circle", { cx: 168, cy: 88, r: 5, fill: "var(--accent-success)" });
  const batteryLcd = nsText("2.0 V DC", { x: 112, y: 119, fill: "var(--accent-primary)", "font-size": "22", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 38, y: 70, width: 148, height: 118, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.4 }),
    nsEl("rect", { x: 50, y: 84, width: 124, height: 56, rx: 7, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    nsText("OUTPUT", { x: 60, y: 98, fill: "var(--text-muted)", "font-size": "8.5", "font-family": "var(--font-mono)" }),
    batteryLed,
    batteryLcd,
    nsText("BATTERY", { x: 112, y: 158, fill: "var(--text-primary)", "font-size": "10.5", "font-weight": "600", "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("ELIMINATOR · DC", { x: 112, y: 174, fill: "var(--text-muted)", "font-size": "8", "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsEl("rect", { x: 65, y: 52, width: 10, height: 18, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
    nsEl("rect", { x: 149, y: 52, width: 10, height: 18, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
    nsEl("circle", { cx: BP.x, cy: BP.y, r: 8, fill: "var(--inst-bezel)", stroke: "var(--accent-positive)", "stroke-width": 2.3 }),
    nsEl("circle", { cx: BP.x, cy: BP.y, r: 3.4, fill: "var(--inst-brass)" }),
    nsEl("circle", { cx: BN.x, cy: BN.y, r: 8, fill: "var(--inst-bezel)", stroke: "var(--accent-negative)", "stroke-width": 2.3 }),
    nsEl("circle", { cx: BN.x, cy: BN.y, r: 3.4, fill: "var(--inst-brass)" }),
    nsText("+", { x: BP.x, y: 37, fill: "var(--accent-positive)", "font-size": "14", "font-weight": "800", "text-anchor": "middle" }),
    nsText("−", { x: BN.x, y: 37, fill: "var(--accent-negative)", "font-size": "14", "font-weight": "800", "text-anchor": "middle" })
  );

  // ---- Plug Key K (top shelf next to battery) ----
  const plugBar = nsEl("g", {}, [
    nsEl("rect", { x: 222, y: 121, width: 88, height: 12, rx: 6, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.6 }),
    nsEl("circle", { cx: 230, cy: 127, r: 7, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 })
  ]);
  boardSvg.append(
    nsEl("rect", { x: 204, y: 152, width: 120, height: 36, rx: 6, fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    nsEl("rect", { x: 214, y: 128, width: 20, height: 24, rx: 3, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.5 }),
    nsEl("rect", { x: 294, y: 128, width: 20, height: 24, rx: 3, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.5 }),
    plugBar,
    nsEl("circle", { cx: KEY_L.x, cy: KEY_L.y, r: 4.8, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
    nsEl("circle", { cx: KEY_R.x, cy: KEY_R.y, r: 4.8, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
    nsText("PLUG KEY · K", { x: 264, y: 175, fill: "var(--inst-face)", "font-size": "9.5", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "0.8" })
  );

  // ---- Centre-Zero Galvanometer Dial (top shelf centre) ----
  const galvG = nsEl("g");
  const G_START = 200;
  const G_SWEEP = 140;
  const gA0 = polar(G_DIAL.cx, G_DIAL.cy, G_DIAL.r - 12, G_START);
  const gA1 = polar(G_DIAL.cx, G_DIAL.cy, G_DIAL.r - 12, G_START + G_SWEEP);
  galvG.append(
    nsEl("rect", { x: G_DIAL.cx - 8, y: G_DIAL.cy + G_DIAL.r - 2, width: 16, height: SHELF_TOP + 8 - (G_DIAL.cy + G_DIAL.r - 2), fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
    nsEl("circle", { cx: G_DIAL.cx, cy: G_DIAL.cy, r: G_DIAL.r, fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 4 }),
    nsEl("circle", { cx: G_DIAL.cx, cy: G_DIAL.cy, r: G_DIAL.r - 7, fill: "none", stroke: "#b9b2a5", "stroke-width": 1.2, opacity: 0.8 }),
    nsEl("path", { d: `M ${gA0.x} ${gA0.y} A ${G_DIAL.r - 12} ${G_DIAL.r - 12} 0 0 1 ${gA1.x} ${gA1.y}`, fill: "none", stroke: "var(--inst-ink)", "stroke-width": 1.6 })
  );
  for (let i = 0; i <= 20; i += 1) {
    const ang = G_START + (i / 20) * G_SWEEP;
    const major = i % 10 === 0;
    const outer = polar(G_DIAL.cx, G_DIAL.cy, G_DIAL.r - 12, ang);
    const inner = polar(G_DIAL.cx, G_DIAL.cy, major ? G_DIAL.r - 22 : G_DIAL.r - 17, ang);
    galvG.append(nsEl("line", { x1: outer.x, y1: outer.y, x2: inner.x, y2: inner.y, stroke: "var(--inst-ink)", "stroke-width": major ? 1.6 : 0.8 }));
  }
  for (const [val, frac] of [["−30", 0], ["0", 0.5], ["+30", 1]]) {
    const p = polar(G_DIAL.cx, G_DIAL.cy, G_DIAL.r - 28, G_START + frac * G_SWEEP);
    galvG.append(nsText(val, { x: p.x, y: p.y + 3.5, fill: "var(--inst-ink)", "font-size": "9.5", "font-family": "var(--font-mono)", "font-weight": "700", "text-anchor": "middle" }));
  }
  // Unit & range cleanly below pivot and 7 px needle tail
  galvG.append(
    nsText("G · div", { x: G_DIAL.cx, y: G_DIAL.cy + 25, fill: "var(--inst-ink)", "font-size": "11.5", "font-weight": "700", "text-anchor": "middle" }),
    nsText("±30 div", { x: G_DIAL.cx, y: G_DIAL.cy + 37, fill: "var(--inst-ink)", "font-size": "8", "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    nsEl("circle", { cx: G_LEFT_PIN.x, cy: G_LEFT_PIN.y, r: 5.5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.2 }),
    nsEl("circle", { cx: G_RIGHT_PIN.x, cy: G_RIGHT_PIN.y, r: 5.5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.2 })
  );
  const gNeedle = nsEl("line", { x1: G_DIAL.cx, y1: G_DIAL.cy, x2: G_DIAL.cx, y2: G_DIAL.cy - (G_DIAL.r - 12), stroke: "var(--inst-ink)", "stroke-width": 2.6, "stroke-linecap": "round" });
  const gTail = nsEl("line", { x1: G_DIAL.cx, y1: G_DIAL.cy, x2: G_DIAL.cx, y2: G_DIAL.cy + 7, stroke: "var(--inst-ink)", "stroke-width": 2.1, "stroke-linecap": "round", opacity: 0.8 });
  galvG.append(gNeedle, gTail, nsEl("circle", { cx: G_DIAL.cx, cy: G_DIAL.cy, r: 5.2, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.4 }));
  boardSvg.append(galvG);

  // ---- Decade Resistance Box Readout Card (top shelf right-of-centre) ----
  const rCardVal = nsText("25.0 Ω", { x: 602, y: 122, fill: "var(--accent-primary)", "font-size": "24", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const rCardGap = nsText("LEFT GAP", { x: 602, y: 145, fill: "var(--text-secondary)", "font-size": "9.5", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "1" });
  const rCardMode = nsText("MODE: SERIES", { x: 602, y: 168, fill: "var(--text-primary)", "font-size": "10", "font-weight": "600", "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 518, y: 76, width: 168, height: 112, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.4 }),
    nsEl("rect", { x: 528, y: 86, width: 148, height: 92, rx: 7, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    nsText("KNOWN BOX · R", { x: 602, y: 102, fill: "var(--text-muted)", "font-size": "8.5", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "1.1" }),
    rCardVal,
    rCardGap,
    rCardMode
  );

  // ---- Precision Optical Loupe (magnified jockey over 0–100 cm wire scale) ----
  const loupeClipId = `mbs-loupe-clip-${Math.random().toString(36).slice(2)}`;
  const loupeDefs = nsEl("defs");
  const loupeClip = nsEl("clipPath", { id: loupeClipId });
  loupeClip.append(nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.clip }));
  loupeDefs.append(loupeClip);
  boardSvg.append(loupeDefs);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "50.0" });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "#b9b2a5", "stroke-width": 2 })
  );
  const loupeViewportG = nsEl("g", { "clip-path": `url(#${loupeClipId})` });
  // Constantan wire horizontal stripe inside loupe
  loupeViewportG.append(
    nsEl("rect", { x: LOUPE.cx - 90, y: 121, width: 180, height: 5, fill: "var(--inst-copper)" }),
    nsEl("line", { x1: LOUPE.cx - 90, y1: 128, x2: LOUPE.cx + 90, y2: 128, stroke: "var(--inst-ink)", "stroke-width": 1.6 })
  );
  const loupeScaleTrack = nsEl("g");
  loupeViewportG.append(loupeScaleTrack);
  loupeG.append(loupeViewportG);
  // Fixed red hairline strictly inside tick band (y = 114..150) — clear of title (84), numerals (164), readout (190)
  const loupeReadout = nsText("50.0 cm", { x: LOUPE.cx, y: 191, fill: "var(--inst-ink)", "font-size": "16", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle" });
  loupeG.append(
    nsEl("line", { x1: LOUPE.cx, y1: 112, x2: LOUPE.cx, y2: 150, stroke: "var(--accent-fault)", "stroke-width": 1.5 }),
    nsText("JOCKEY SCALE", { x: LOUPE.cx, y: 84, fill: "var(--inst-ink)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "1.2", opacity: 0.85 }),
    nsText("×2.4 LOUPE", { x: LOUPE.cx, y: 98, fill: "var(--inst-ink)", "font-size": "8.5", "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.75 }),
    loupeReadout
  );
  boardSvg.append(loupeG);

  // ---- Grounded Metre Bridge Wooden Board (lower bench) ----
  boardSvg.append(
    // dark steel feet resting directly on BASE_TOP (470)
    nsEl("rect", { x: 82, y: 448, width: 16, height: 22, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
    nsEl("rect", { x: 862, y: 448, width: 16, height: 22, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
    // wooden board body
    nsEl("rect", { x: 46, y: 268, width: 868, height: 184, rx: 10, fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": 2.2 }),
    nsEl("rect", { x: 56, y: 278, width: 848, height: 164, rx: 6, fill: "#503829", stroke: "#342319", "stroke-width": 1.6 }),
    // L-shaped left brass/copper strip
    nsEl("path", { d: "M 98 290 H 268 V 314 H 122 V 408 H 98 Z", fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.6 }),
    // Central copper strip
    nsEl("rect", { x: 342, y: 290, width: 276, height: 24, rx: 3, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.6 }),
    // L-shaped right copper strip
    nsEl("path", { d: "M 692 290 H 862 V 408 H 838 V 314 H 692 Z", fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.6 }),
    // binding posts on strips
    nsEl("circle", { cx: WIRE_X0, cy: WIRE_Y, r: 7.5, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    nsEl("circle", { cx: WIRE_X0, cy: WIRE_Y, r: 3, fill: "var(--accent-positive)" }),
    nsEl("circle", { cx: WIRE_X1, cy: WIRE_Y, r: 7.5, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    nsEl("circle", { cx: WIRE_X1, cy: WIRE_Y, r: 3, fill: "var(--accent-negative)" }),
    nsEl("circle", { cx: CENTRAL_POST.x, cy: CENTRAL_POST.y, r: 7, fill: "var(--inst-bezel)", stroke: "var(--accent-amber)", "stroke-width": 2 }),
    nsEl("circle", { cx: CENTRAL_POST.x, cy: CENTRAL_POST.y, r: 2.8, fill: "var(--inst-brass)" }),
    nsText("G", { x: CENTRAL_POST.x, y: 332, fill: "var(--inst-face)", "font-size": "11", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("A", { x: 86, y: 403, fill: "var(--inst-face)", "font-size": "11", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("C", { x: 874, y: 403, fill: "var(--inst-face)", "font-size": "11", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  // Gap headers (above wooden board, clear of leads)
  const leftGapTitle = nsText("LEFT GAP · R BOX", { x: LEFT_GAP.cx, y: 258, fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "0.8" });
  const rightGapTitle = nsText("RIGHT GAP · UNKNOWN X", { x: RIGHT_GAP.cx, y: 258, fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "0.8" });
  boardSvg.append(leftGapTitle, rightGapTitle);

  // Dynamic gap artwork groups (swapped visually when interchangeGaps = 1)
  const leftGapMount = nsEl("g");
  const rightGapMount = nsEl("g");
  boardSvg.append(leftGapMount, rightGapMount);

  function buildRBoxGlyph(cx) {
    const g = nsEl("g");
    g.append(
      nsEl("rect", { x: cx - 36, y: 282, width: 72, height: 42, rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
      nsText("R", { x: cx, y: 300, fill: "var(--text-primary)", "font-size": "12", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle" }),
      nsText("", { x: cx, y: 317, fill: "var(--accent-primary)", "font-size": "10.5", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle", "data-r-text": "1" })
    );
    return g;
  }

  function buildCoilGlyph(cx, modeIdx, r1, r2) {
    const g = nsEl("g");
    if (modeIdx === 2) {
      // Series R1 + R2 two distinct coils connected in series inside the gap
      g.append(
        nsEl("path", { d: coilSvgPath(cx - 38, cx - 2, 302, 10, 6), fill: "none", stroke: "var(--inst-copper)", "stroke-width": 2.8 }),
        nsEl("circle", { cx, cy: 302, r: 3.2, fill: "var(--inst-brass)" }),
        nsEl("path", { d: coilSvgPath(cx + 2, cx + 38, 302, 10, 6), fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2.8 }),
        nsText(`R₁=${r1.toFixed(1)} + R₂=${r2.toFixed(1)} Ω`, { x: cx, y: 335, fill: "var(--inst-face)", "font-size": "9.5", "font-family": "var(--font-mono)", "text-anchor": "middle" })
      );
    } else {
      const label = modeIdx === 0 ? `R₁ = ${r1.toFixed(1)} Ω` : `R₂ = ${r2.toFixed(1)} Ω`;
      const stroke = modeIdx === 0 ? "var(--inst-copper)" : "var(--accent-primary)";
      g.append(
        nsEl("path", { d: coilSvgPath(cx - 36, cx + 36, 302, 11, 8), fill: "none", stroke, "stroke-width": 3.0 }),
        nsText(label, { x: cx, y: 335, fill: "var(--inst-face)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle" })
      );
    }
    return g;
  }

  // Constantan wire & 0–100 cm enamel ruler
  boardSvg.append(
    nsEl("rect", { x: 102, y: 412, width: 756, height: 26, rx: 3, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 1.3 }),
    // subtle safe 30–70 cm reference bar
    nsEl("line", { x1: wireXFor(30), y1: 407, x2: wireXFor(70), y2: 407, stroke: "var(--accent-success)", "stroke-width": 2, opacity: 0.65 }),
    nsEl("line", { x1: WIRE_X0, y1: WIRE_Y, x2: WIRE_X1, y2: WIRE_Y, stroke: "var(--inst-copper)", "stroke-width": 4.4, "stroke-linecap": "round" })
  );
  for (let cm = 0; cm <= 100; cm += 1) {
    const tx = wireXFor(cm);
    const major = cm % 10 === 0;
    const mid = cm % 5 === 0;
    boardSvg.append(nsEl("line", {
      x1: tx, y1: 412, x2: tx, y2: major ? 423 : (mid ? 420 : 417),
      stroke: "var(--inst-ink)", "stroke-width": major ? 1.4 : 0.7
    }));
    if (major) {
      boardSvg.append(nsText(String(cm), {
        x: tx, y: 434, fill: "var(--inst-ink)", "font-size": "9.5",
        "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "middle"
      }));
    }
  }
  boardSvg.append(nsText("cm", { x: 878, y: 434, fill: "var(--inst-face-dim)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "middle" }));

  // Append flexible jockey lead BEFORE jockey handle so the handle sits crisply on top
  boardSvg.append(leadL5);

  // Interactive jockey handle ([data-interactive-handle])
  const jockeyLed = nsEl("circle", { cx: 0, cy: 368, r: 4.5, fill: "var(--accent-success)" });
  const jockeyTip = nsEl("path", { d: "M -5 388 L 5 388 L 0 398 Z", fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 });
  const jockeyLabel = nsText("JOCKEY", { x: 0, y: 344, fill: "var(--inst-face)", "font-size": "9", "font-weight": "700", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "0.8" });
  const jockeyG = nsEl("g", {
    "data-interactive-handle": "meter-bridge-jockey",
    tabindex: "0",
    role: "slider",
    "aria-label": "Meter bridge jockey position",
    "aria-valuemin": "0",
    "aria-valuemax": "100",
    "aria-valuenow": "50.0",
    "aria-orientation": "horizontal",
    style: "cursor: grab;"
  }, [
    nsEl("rect", { x: -12, y: 350, width: 24, height: 39, rx: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    nsEl("line", { x1: -7, y1: 358, x2: 7, y2: 358, stroke: "var(--inst-bezel-light)", "stroke-width": 1.3 }),
    nsEl("line", { x1: -7, y1: 378, x2: 7, y2: 378, stroke: "var(--inst-bezel-light)", "stroke-width": 1.3 }),
    jockeyLed,
    jockeyTip,
    jockeyLabel
  ]);
  boardSvg.append(jockeyG);

  // Fault badge inside wood base below y = 470
  const faultBadgeBg = nsEl("rect", { x: 250, y: 522, width: 460, height: 28, rx: 5, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 541, fill: "var(--accent-amber)", "font-size": "13.5", "font-weight": "800", "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": "0.6", display: "none" });
  boardSvg.append(faultBadgeBg, faultBadge);

  // ---- HiDPI Canvas overlay (exact 1:1 SVG alignment) ----
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated conventional current flow and bridge fault indicators");
  const svgHost = document.createElement("div");
  svgHost.style.position = "relative";
  svgHost.style.zIndex = "1";
  svgHost.append(boardSvg);
  boardHost.append(canvas, svgHost);

  const bridgeRoute = buildBridgeWireRoute();
  const bridgeRouteLen = routeLength(bridgeRoute);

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
    const keyClosed = Boolean(state.keyClosed);
    const hasEndFault = derived.faults.some((f) => f.code === "end_error_extreme_balance_point");
    const hasPeggedFault = derived.faults.some((f) => f.code === "galvanometer_pegged_one_side");
    const jockeyX = wireXFor(state.balanceLength);

    // Conventional current dots along main Wheatstone bridge loop
    const dotColor = getCssVar(hasPeggedFault ? "--accent-amber" : "--accent-primary", "");
    const speed = keyClosed ? 150 + Math.abs(derived.I_source_A || 0) * 180 : 0;
    const spacing = 48;
    const offset = (elapsed * speed) % spacing;
    if (bridgeRouteLen > 0) {
      ctx.save();
      for (let d = offset; d < bridgeRouteLen; d += spacing) {
        const pt = pointAlong(bridgeRoute, d);
        ctx.fillStyle = dotColor;
        ctx.globalAlpha = keyClosed ? 0.25 : 0.14;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 5.0, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = keyClosed ? 0.92 : 0.18;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Subtle galvanometer branch current pulses when off-balance
    if (keyClosed && Math.abs(derived.deflectionDiv) > 0.2) {
      const galvRoute = buildGalvRoute(jockeyX);
      const galvLen = routeLength(galvRoute);
      const gSpeed = 95 + Math.abs(derived.deflectionDiv) * 5;
      const gSpacing = 44;
      const gOffset = (elapsed * gSpeed) % gSpacing;
      const gColor = getCssVar(hasPeggedFault ? "--accent-fault" : "--accent-amber", "");
      ctx.save();
      for (let d = gOffset; d < galvLen; d += gSpacing) {
        const idxDist = derived.deflectionDiv > 0 ? d : galvLen - d;
        const pt = pointAlong(galvRoute, Math.max(0, Math.min(galvLen, idxDist)));
        ctx.fillStyle = gColor;
        ctx.globalAlpha = 0.85;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // End-error fault: pulsing amber danger bands over 0–15 cm & 85–100 cm wire zones
    if (hasEndFault) {
      const pulse = 0.22 + 0.16 * Math.abs(Math.sin(elapsed * 0.008));
      ctx.save();
      ctx.fillStyle = getCssVar("--accent-amber", "");
      ctx.strokeStyle = getCssVar("--accent-amber", "");
      ctx.globalAlpha = pulse;
      ctx.fillRect(WIRE_X0, 386, 15 * PX_PER_CM, 24);
      ctx.fillRect(wireXFor(85), 386, 15 * PX_PER_CM, 24);
      ctx.globalAlpha = 0.72;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(WIRE_X0, 386, 15 * PX_PER_CM, 24);
      ctx.strokeRect(wireXFor(85), 386, 15 * PX_PER_CM, 24);
      ctx.restore();
    }

    // Galvanometer pegged fault: pulsing warning ring around centre-zero dial
    if (hasPeggedFault) {
      const pulse = 0.45 + 0.45 * Math.abs(Math.sin(elapsed * 0.011));
      ctx.save();
      ctx.strokeStyle = getCssVar("--accent-fault", "");
      ctx.lineWidth = 2.6;
      ctx.globalAlpha = pulse;
      ctx.beginPath();
      ctx.arc(G_DIAL.cx, G_DIAL.cy, G_DIAL.r + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();
  };

  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => {
    try { canvasLifecycle.resize(); } catch (_) { /* best-effort */ }
  });
  canvasLifecycle.resize();
  canvasLifecycle.start();

  // ---- Direct pointer drag + keyboard control on jockey ----
  let dragging = false;
  const setJockeyFromClientX = (clientX) => {
    const bounds = boardSvg.getBoundingClientRect();
    if (!bounds || !bounds.width) return;
    const svgX = (clientX - bounds.left) * (960 / bounds.width);
    const cm = clamp((svgX - WIRE_X0) / PX_PER_CM, 0, 100);
    const snapped = Math.round(cm * 10) / 10;
    api.dispatch({ type: "set", key: "balanceLength", value: snapped });
  };
  function onPointerDown(e) {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    jockeyG.style.cursor = "grabbing";
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* best-effort */ }
    setJockeyFromClientX(e.clientX);
    e.preventDefault();
  }
  function onPointerMove(e) {
    if (!dragging) return;
    setJockeyFromClientX(e.clientX);
  }
  function onPointerUp(e) {
    dragging = false;
    jockeyG.style.cursor = "grab";
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* best-effort */ }
  }
  on(jockeyG, "pointerdown", onPointerDown);
  on(jockeyG, "pointermove", onPointerMove);
  on(jockeyG, "pointerup", onPointerUp);
  on(jockeyG, "pointercancel", onPointerUp);
  on(jockeyG, "keydown", (e) => {
    const step = e.shiftKey ? 1 : 0.1;
    let handled = true;
    if (e.key === "Home") api.dispatch({ type: "set", key: "balanceLength", value: 0 });
    else if (e.key === "End") api.dispatch({ type: "set", key: "balanceLength", value: 100 });
    else if (e.key === "ArrowRight" || e.key === "ArrowUp") api.dispatch({ type: "jockey-adjust", delta: step });
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") api.dispatch({ type: "jockey-adjust", delta: -step });
    else handled = false;
    if (handled) {
      e.preventDefault();
      api.playSound("click");
    }
  });

  function updateGapGraphics(state) {
    const interchanged = Boolean(state.interchangeGaps);
    const modeIdx = Math.round(clamp(Number(state.modeIndex) || 0, 0, 2));
    const r = Number(state.knownResistance) || 25;
    const r1 = Number(state.r1Ohm) || 10;
    const r2 = Number(state.r2Ohm) || 15;

    leftGapTitle.textContent = interchanged ? "LEFT GAP · UNKNOWN X" : "LEFT GAP · R BOX";
    rightGapTitle.textContent = interchanged ? "RIGHT GAP · R BOX" : "RIGHT GAP · UNKNOWN X";
    rCardVal.textContent = `${r.toFixed(1)} Ω`;
    rCardGap.textContent = interchanged ? "RIGHT GAP" : "LEFT GAP";
    rCardMode.textContent = `MODE: ${MODE_META[modeIdx].label.toUpperCase()}`;

    const rBoxLeft = buildRBoxGlyph(LEFT_GAP.cx);
    const rBoxRight = buildRBoxGlyph(RIGHT_GAP.cx);
    const rTextLeft = rBoxLeft.querySelector("[data-r-text]");
    const rTextRight = rBoxRight.querySelector("[data-r-text]");
    if (rTextLeft) rTextLeft.textContent = `${r.toFixed(1)} Ω`;
    if (rTextRight) rTextRight.textContent = `${r.toFixed(1)} Ω`;

    if (interchanged) {
      leftGapMount.replaceChildren(buildCoilGlyph(LEFT_GAP.cx, modeIdx, r1, r2));
      rightGapMount.replaceChildren(rBoxRight);
    } else {
      leftGapMount.replaceChildren(rBoxLeft);
      rightGapMount.replaceChildren(buildCoilGlyph(RIGHT_GAP.cx, modeIdx, r1, r2));
    }
  }

  function updateGalvanometer(deflectionDiv, pegged) {
    const frac = clamp((Number(deflectionDiv) + 30) / 60, 0, 1);
    const ang = G_START + frac * G_SWEEP;
    const { tip, tail } = needlePoints(G_DIAL.cx, G_DIAL.cy, G_DIAL.r - 13, ang);
    const stroke = pegged ? "var(--accent-fault)" : "var(--inst-ink)";
    gNeedle.setAttribute("x2", String(tip.x));
    gNeedle.setAttribute("y2", String(tip.y));
    gNeedle.setAttribute("stroke", stroke);
    gTail.setAttribute("x2", String(tail.x));
    gTail.setAttribute("y2", String(tail.y));
    gTail.setAttribute("stroke", stroke);
  }

  function updateLoupe(lengthCm) {
    const l = clamp(Number(lengthCm) || 0, 0, 100);
    const halfSpan = LOUPE.clip - 6;
    const lo = Math.max(0, Math.floor(l - halfSpan / LOUPE_PX_PER_CM));
    const hi = Math.min(100, Math.ceil(l + halfSpan / LOUPE_PX_PER_CM));
    const nodes = [];
    for (let cm = lo; cm <= hi; cm += 1) {
      const tx = LOUPE.cx + (cm - l) * LOUPE_PX_PER_CM;
      if (Math.abs(tx - LOUPE.cx) > halfSpan) continue;
      const major = cm % 5 === 0;
      nodes.push(nsEl("line", {
        x1: tx.toFixed(2), y1: 128, x2: tx.toFixed(2), y2: major ? 148 : 139,
        stroke: "var(--inst-ink)", "stroke-width": major ? 1.8 : 1.0
      }));
      if (major && Math.abs(tx - LOUPE.cx) <= halfSpan - 10) {
        nodes.push(nsText(String(cm), {
          x: tx.toFixed(2), y: 164, fill: "var(--inst-ink)", "font-size": "12",
          "font-family": "var(--font-mono)", "font-weight": "700", "text-anchor": "middle"
        }));
      }
    }
    loupeScaleTrack.replaceChildren(...nodes);
    loupeReadout.textContent = `${l.toFixed(1)} cm`;
    loupeG.setAttribute("data-loupe-value", l.toFixed(1));
  }

  function syncControls(state) {
    for (const [key, control] of sliders) {
      const val = Number(state[key]);
      if (document.activeElement !== control.input || Number(control.input.value) !== val) {
        control.input.value = String(val);
      }
      control.output.textContent = control.format(val);
    }
    for (const [key, input] of toggleRefs) {
      input.checked = Boolean(state[key]);
    }
    for (const btn of modeButtons) {
      btn.setAttribute("aria-pressed", btn.getAttribute("data-mode") === String(Math.round(state.modeIndex ?? 2)) ? "true" : "false");
    }
  }

  let faultResetCleanup = null;
  function renderFaults(derived) {
    if (faultResetCleanup) {
      faultResetCleanup();
      faultResetCleanup = null;
    }
    faultHost.replaceChildren();
    if (!derived.faults.length) return;
    for (const fault of derived.faults) {
      faultHost.append(h("div", { class: "mbs-fault", "data-fault": fault.code },
        h("strong", { text: FAULT_TITLES[fault.code] || fault.code.toUpperCase() }),
        h("p", { text: `${fault.message} ${fault.hint}` })
      ));
    }
    const resetBtn = h("button", {
      type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults"
    });
    const onReset = () => {
      api.dispatch({ type: "resetFaults" });
      api.playSound("click");
      api.showToast("Faults cleared — bridge restored to safe region");
    };
    resetBtn.addEventListener("click", onReset);
    faultResetCleanup = () => resetBtn.removeEventListener("click", onReset);
    faultHost.append(resetBtn);
  }

  let prevFaultSig = "";
  function render(state, providedDerived) {
    const derived = providedDerived || evaluate(state);
    syncControls(state);
    updateGapGraphics(state);

    const jockeyX = wireXFor(state.balanceLength);
    jockeyG.setAttribute("transform", `translate(${jockeyX.toFixed(2)}, 0)`);
    jockeyG.setAttribute("aria-valuenow", Number(state.balanceLength).toFixed(1));
    jockeyG.setAttribute("aria-valuetext", `${Number(state.balanceLength).toFixed(1)} centimetres`);
    jockeyLed.setAttribute("fill", derived.atBalance ? "var(--accent-success)" : "var(--accent-amber)");
    leadL5.setAttribute("d", l5GalvToJockeyD(jockeyX));

    plugBar.setAttribute("transform", state.keyClosed ? "rotate(0 304 128)" : "rotate(-30 304 128)");
    batteryLed.setAttribute("fill", state.keyClosed ? "var(--accent-success)" : "var(--border-strong)");

    updateGalvanometer(derived.deflectionDiv, derived.pegged);
    updateLoupe(state.balanceLength);

    // Mirror all 6 shared Sprint 3 electrical companions 1:1
    const rVal = Number(state.knownResistance) || 25;
    bridgeComp.render({
      knownResistance: rVal,
      unknownResistance: derived.X_theo_ohm,
      balanceLength: Number(state.balanceLength) || 50,
      showSolution: false
    });
    galvComp.render({ range: 30, value: derived.deflectionDiv });
    rboxComp.render({
      hundreds: Math.floor(rVal / 100) % 10,
      tens: Math.floor(rVal / 10) % 10,
      units: Math.floor(rVal) % 10,
      tenths: Math.round((rVal - Math.floor(rVal)) * 10) % 10
    });
    batteryComp.render({ voltage: CONSTANTS.SUPPLY_VOLTAGE_V.value, on: Boolean(state.keyClosed), reversed: false, currentA: derived.I_source_A });
    keyComp.render({ closed: Boolean(state.keyClosed) });
    wireComp.render({ sag: 34, polarity: true });

    const faultSig = derived.faults.map((f) => f.code).join("|");
    if (faultSig && faultSig !== prevFaultSig) {
      api.playSound("fault");
      api.showToast(derived.faults[0].message, true);
    }
    prevFaultSig = faultSig;

    const showBadge = derived.faults.length > 0;
    faultBadge.textContent = showBadge ? (FAULT_TITLES[derived.faults[0].code] || "BRIDGE WARNING") : "";
    faultBadge.setAttribute("display", showBadge ? "inline" : "none");
    faultBadgeBg.setAttribute("display", showBadge ? "inline" : "none");

    if (derived.canLog) {
      statusEl.className = "mbs-status good";
      statusEl.textContent = "NULL POINT • Galvanometer zero — ready to Log Reading";
    } else if (!state.keyClosed) {
      statusEl.className = "mbs-status warn";
      statusEl.textContent = "OPEN KEY • Close plug key K to energise the bridge";
    } else if (derived.faults.length) {
      statusEl.className = "mbs-status warn";
      statusEl.textContent = `CHECK BRIDGE • ${derived.faults[0].message}`;
    } else {
      statusEl.className = "mbs-status";
      statusEl.textContent = `OFF BALANCE • θ = ${derived.deflectionDiv >= 0 ? "+" : ""}${derived.deflectionDiv.toFixed(1)} div — slide jockey toward null`;
    }

    const lComp = 100 - Number(state.balanceLength);
    telemetryRefs.get("deflection").textContent = `${derived.deflectionDiv >= 0 ? "+" : ""}${derived.deflectionDiv.toFixed(1)} div`;
    telemetryRefs.get("length").textContent = `${Number(state.balanceLength).toFixed(1)} / ${lComp.toFixed(1)} cm`;
    telemetryRefs.get("xExp").textContent = derived.derived.X_exp_ohm === null ? "—" : `${derived.derived.X_exp_ohm.toFixed(2)} Ω`;
    telemetryRefs.get("xTheo").textContent = `${derived.X_theo_ohm.toFixed(2)} Ω`;
    telemetryRefs.get("ratio").textContent = derived.derived.ratio === null ? "—" : derived.derived.ratio.toFixed(3);
    telemetryRefs.get("error").textContent = derived.derived.percent_error === null ? "—" : `${derived.derived.percent_error.toFixed(2)}%`;

    renderFaults(derived);
    advisoryHost.replaceChildren();
    for (const msg of [...(derived.advisories || []), ...(derived.logBlockReason && !derived.canLog ? [derived.logBlockReason] : [])]) {
      advisoryHost.append(h("p", { class: "mbs-advisory", text: msg }));
    }
  }

  render(initial, evaluate(initial));

  return {
    render,
    resize() {
      for (const inst of instruments) inst.resize();
      try { canvasLifecycle.resize(); } catch (_) { /* best-effort */ }
    },
    destroy() {
      if (faultResetCleanup) {
        faultResetCleanup();
        faultResetCleanup = null;
      }
      for (const [node, type, fn] of listeners.splice(0)) {
        try { node.removeEventListener(type, fn); } catch (_) { /* best-effort */ }
      }
      try { canvasLifecycle.destroy(); } catch (_) { /* best-effort */ }
      try { roDisconnect(); } catch (_) { /* best-effort */ }
      for (const inst of instruments) inst.destroy();
      style.remove();
      root.remove();
    }
  };
}
