import {
  CONSTANTS,
  BOUNDS,
  evaluate
} from "./sim.js";
import {
  mountCenterZeroGalvanometer,
  mountAnalogVoltmeter,
  mountAnalogAmmeter,
  mountResistanceBox,
  mountSlidingRheostat,
  mountBatteryEliminator,
  mountWireRouter
} from "../../../instruments/electrical/instruments.js";
import {
  prepareCanvasFrame,
  withCanvasLifecycle,
  observeCanvasResize
} from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function getCssVar(name, fallback = "") {
  try {
    const val = getComputedStyle(document.documentElement).getPropertyValue(name);
    const trimmed = val ? val.trim() : "";
    return trimmed || fallback;
  } catch {
    return fallback;
  }
}

const FAULT_TITLES = {
  missing_series_multiplier_burnout: "MISSING SERIES MULTIPLIER — COIL BURNOUT RISK",
  shunt_length_miscalculation: "SHUNT WIRE LENGTH MISCALCULATION (>15% ERROR)"
};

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

const STYLE_TEXT = `
.gcn-lab { display: grid; gap: 16px; }
.gcn-layout { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 16px; align-items: start; }
@media (max-width: 1080px) { .gcn-layout { grid-template-columns: 1fr; } }
.gcn-bench { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 14px; padding: 14px; display: grid; gap: 12px; min-width: 0; }
.gcn-bench-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; }
.gcn-bench-title { font-family: var(--font-mono); font-size: 12px; font-weight: 700; letter-spacing: 0.08em; color: var(--accent-primary); }
.gcn-bench-hint { font-size: 11.5px; color: var(--text-muted); }
.gcn-stage { display: grid; gap: 10px; min-width: 0; }
.gcn-board { position: relative; width: 100%; max-width: 960px; margin: 0 auto; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-subtle); background: var(--bg-app); }
.gcn-companions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
@media (max-width: 720px) { .gcn-companions { grid-template-columns: 1fr; } }
.gcn-companion { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 10px; padding: 4px; min-width: 0; }
.gcn-drawer { display: grid; gap: 12px; min-width: 0; }
.gcn-section { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 12px; padding: 12px; display: grid; gap: 10px; }
.gcn-section h3 { margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.09em; color: var(--text-muted); font-family: var(--font-mono); }
.gcn-mode-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.gcn-mode-btn { padding: 8px 6px; border-radius: 8px; border: 1px solid var(--border-strong); background: var(--bg-app); color: var(--text-secondary); font-family: var(--font-mono); font-size: 11px; font-weight: 700; cursor: pointer; display: grid; gap: 2px; text-align: center; }
.gcn-mode-btn[aria-pressed="true"] { border-color: var(--accent-primary); color: var(--accent-primary); background: color-mix(in srgb, var(--accent-primary) 12%, var(--bg-app)); }
.gcn-control { display: grid; gap: 4px; }
.gcn-control-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text-secondary); }
.gcn-control-head output { font-family: var(--font-mono); color: var(--accent-primary); font-weight: 600; }
.gcn-control input[type="range"] { width: 100%; accent-color: var(--accent-primary); }
.gcn-toggles { display: grid; gap: 7px; }
.gcn-toggle { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-secondary); cursor: pointer; }
.gcn-toggle input { accent-color: var(--accent-primary); }
.gcn-telemetry { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.gcn-telemetry > div { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 8px; padding: 7px 8px; display: grid; gap: 2px; }
.gcn-telemetry span { font-size: 10.5px; color: var(--text-muted); }
.gcn-telemetry strong { font-family: var(--font-mono); font-size: 13px; color: var(--text-primary); }
.gcn-status { font-family: var(--font-mono); font-size: 11.5px; padding: 8px 10px; border-radius: 9px; background: var(--bg-panel); border: 1px solid var(--border-subtle); color: var(--text-secondary); }
.gcn-faults { display: grid; gap: 8px; }
.gcn-fault { background: color-mix(in srgb, var(--accent-fault) 14%, var(--bg-app)); border: 1px solid var(--accent-fault); border-radius: 9px; padding: 9px 10px; display: grid; gap: 4px; }
.gcn-fault[data-fault="shunt_length_miscalculation"] { background: color-mix(in srgb, var(--accent-amber) 14%, var(--bg-app)); border-color: var(--accent-amber); }
.gcn-fault strong { font-family: var(--font-mono); font-size: 10.5px; color: var(--text-primary); }
.gcn-fault p { margin: 0; font-size: 11.5px; color: var(--text-secondary); line-height: 1.4; }
.gcn-advisory { margin: 0; font-size: 11.5px; color: var(--text-secondary); background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 9px; padding: 8px 10px; line-height: 1.4; }
`;

const GALV = { cx: 560, cy: 138, r: 78 };
const LOUPE = { cx: 812, cy: 128, r: 115, inner: 103, clip: 101 };
const RHEO = { x0: 148, x1: 500, y: 394 };
const LOUPE_PX_PER_DIV = 13;

function rheoXFor(v) {
  const frac = (Number(v) - BOUNDS.appliedV.min) / (BOUNDS.appliedV.max - BOUNDS.appliedV.min);
  return RHEO.x0 + Math.min(1, Math.max(0, Number.isFinite(frac) ? frac : 0)) * (RHEO.x1 - RHEO.x0);
}

function voltForRheoX(x) {
  const frac = Math.min(1, Math.max(0, (x - RHEO.x0) / (RHEO.x1 - RHEO.x0)));
  const raw = BOUNDS.appliedV.min + frac * (BOUNDS.appliedV.max - BOUNDS.appliedV.min);
  return Math.round(raw / BOUNDS.appliedV.step) * BOUNDS.appliedV.step;
}

function angleForDiv(div) {
  const clamped = Math.max(0, Math.min(30, Number(div) || 0));
  return -150 + (clamped / 30) * 120;
}

function routeLength(pts) {
  let t = 0;
  for (let i = 1; i < pts.length; i += 1) t += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return t;
}

function pointAlong(pts, dist) {
  let rem = dist;
  for (let i = 1; i < pts.length; i += 1) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dy = pts[i][1] - pts[i - 1][1];
    const seg = Math.hypot(dx, dy);
    if (rem <= seg && seg > 0) return [pts[i - 1][0] + (dx * rem) / seg, pts[i - 1][1] + (dy * rem) / seg];
    rem -= seg;
  }
  return pts[pts.length - 1];
}

export function primerDiagram() {
  const root = nsEl("svg", {
    viewBox: "0 0 720 250",
    role: "img",
    "aria-label": "Galvanometer conversion into voltmeter (series R) and ammeter (parallel S)"
  });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 250, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("GALVANOMETER CONVERSION SCHEMATICS", 24, 28, { fill: "var(--text-primary)", "font-size": 15, "font-weight": 700, "font-family": "var(--font-mono)" }),
    // Voltmeter panel
    nsEl("rect", { x: 24, y: 48, width: 320, height: 180, rx: 10, fill: "var(--bg-app)", stroke: "var(--accent-primary)", "stroke-width": 1.4 }),
    nsText("VOLTMETER (SERIES R)", 184, 72, { fill: "var(--accent-primary)", "font-size": 12, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsEl("line", { x1: 52, y1: 132, x2: 316, y2: 132, stroke: "var(--accent-positive)", "stroke-width": 2.6 }),
    nsEl("circle", { cx: 128, cy: 132, r: 24, fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2.2 }),
    nsText("G", 128, 138, { fill: "var(--inst-ink)", "font-size": 16, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsEl("rect", { x: 196, y: 114, width: 88, height: 36, rx: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.8 }),
    nsText("R_series", 240, 137, { fill: "var(--inst-face)", "font-size": 12, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("R_series = (V / I_g) − G", 184, 198, { fill: "var(--text-secondary)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Ammeter panel
    nsEl("rect", { x: 376, y: 48, width: 320, height: 180, rx: 10, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.4 }),
    nsText("AMMETER (PARALLEL SHUNT S)", 536, 72, { fill: "var(--accent-amber)", "font-size": 12, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsEl("line", { x1: 404, y1: 118, x2: 668, y2: 118, stroke: "var(--accent-positive)", "stroke-width": 2.6 }),
    nsEl("path", { d: "M 456 118 V 164 H 616 V 118", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2.4 }),
    nsEl("circle", { cx: 536, cy: 118, r: 22, fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2.2 }),
    nsText("G", 536, 124, { fill: "var(--inst-ink)", "font-size": 15, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsEl("rect", { x: 492, y: 150, width: 88, height: 28, rx: 5, fill: "var(--inst-bezel)", stroke: "var(--accent-amber)", "stroke-width": 1.8 }),
    nsText("S_shunt", 536, 169, { fill: "var(--inst-face)", "font-size": 12, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("S_shunt = (I_g · G) / (I − I_g)", 536, 206, { fill: "var(--text-secondary)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  return root;
}

export function mount(container, api) {
  const listeners = [];
  const on = (t, type, fn) => { t.addEventListener(type, fn); listeners.push([t, type, fn]); };
  const el = (tag, attrs, ...children) => {
    const prev = h._onAdd;
    h._onAdd = (node, type, fn) => listeners.push([node, type, fn]);
    try { return h(tag, attrs, ...children); } finally { h._onAdd = prev; }
  };

  const root = el("div", { class: "gcn-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const boardHost = h("div", { class: "gcn-board", "data-bench-board": "galvanometer-conversion" });
  const galvHost = h("div", { class: "gcn-companion" });
  const voltHost = h("div", { class: "gcn-companion" });
  const ammHost = h("div", { class: "gcn-companion" });
  const rboxHost = h("div", { class: "gcn-companion" });
  const rheoHost = h("div", { class: "gcn-companion" });
  const battHost = h("div", { class: "gcn-companion" });
  const wireHost = h("div", { class: "gcn-companion" });

  const benchHead = h("div", { class: "gcn-bench-head" },
    h("span", { class: "gcn-bench-title", text: "GALVANOMETER CONVERSION BENCH" }),
    h("span", { class: "gcn-bench-hint", text: "Drag rheostat wiper ◂ ▸ · arrows ±0.1 V · Shift ±0.5 V · Home/End" })
  );
  const stage = h("div", { class: "gcn-stage" },
    boardHost,
    h("div", { class: "gcn-companions" }, galvHost, voltHost, ammHost),
    h("div", { class: "gcn-companions" }, rboxHost, rheoHost, battHost),
    h("div", { class: "gcn-companions" }, wireHost)
  );
  const bench = h("section", { class: "gcn-bench", "aria-label": "Galvanometer conversion apparatus" }, benchHead, stage);

  const statusEl = h("div", { class: "gcn-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "gcn-faults", role: "alert" });
  const advisoryHost = h("div");

  const modeBtns = [
    { index: 0, label: "VOLTMETER", sub: "Series R" },
    { index: 1, label: "AMMETER", sub: "Parallel S" }
  ].map((m) =>
    el("button", {
      type: "button", class: "gcn-mode-btn", "data-mode": String(m.index),
      "aria-pressed": m.index === 0 ? "true" : "false",
      onclick: () => { api.dispatch({ type: "set", key: "modeIndex", value: m.index }); api.playSound("click"); }
    }, m.label, h("span", { text: m.sub }))
  );

  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const format = (v) => `${Number(v).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    on(input, "input", () => {
      output.textContent = format(input.value);
      api.dispatch({ type: "set", key, value: Number(input.value) });
    });
    on(input, "change", () => api.playSound("click"));
    sliders.set(key, { input, output, format });
    return h("label", { class: "gcn-control" }, h("span", { class: "gcn-control-head" }, h("span", { text: label }), output), input);
  }

  const toggleRefs = new Map();
  function makeToggle(key, label, checked) {
    const input = h("input", { type: "checkbox", "data-control": key, checked });
    on(input, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound("click"); });
    toggleRefs.set(key, input);
    return h("label", { class: "gcn-toggle" }, input, h("span", { text: label }));
  }

  const controlsSection = h("section", { class: "gcn-section" },
    h("h3", { text: "Conversion Mode & Controls" }),
    h("div", { class: "gcn-mode-row" }, ...modeBtns),
    makeSlider({ key: "appliedV", label: "Rheostat test voltage", unit: "V", min: 0.2, max: 5.0, step: 0.1, digits: 1 }),
    makeSlider({ key: "targetVoltageV", label: "Target voltmeter range", unit: "V", min: 1.0, max: 10.0, step: 0.5, digits: 1 }),
    makeSlider({ key: "seriesBoxOhm", label: "Series multiplier box R", unit: "Ω", min: 0, max: 10000, step: 50, digits: 0 }),
    makeSlider({ key: "targetCurrentA", label: "Target ammeter range", unit: "A", min: 0.2, max: 2.0, step: 0.1, digits: 1 }),
    makeSlider({ key: "shuntLengthCm", label: "Shunt wire length L", unit: "cm", min: 1.0, max: 20.0, step: 0.1, digits: 1 }),
    h("div", { class: "gcn-toggles" },
      makeToggle("missingMultiplierFault", "Bypass series multiplier (burnout)", false),
      makeToggle("shuntFault", "Miscalculated shunt length (fault)", false)
    )
  );

  const tel = new Map();
  const telemetrySection = h("section", { class: "gcn-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "gcn-telemetry" },
      [["std", "Standard Meter"], ["conv", "Converted Galvo"], ["theta", "Deflection θ"], ["ig", "Coil Current"], ["elem", "R_series / S_shunt"], ["err", "Error"]].map(([k, lbl]) => {
        const strong = h("strong", { text: "—" });
        tel.set(k, strong);
        return h("div", {}, h("span", { text: lbl }), strong);
      })
    )
  );

  root.append(h("div", { class: "gcn-layout" }, bench, h("aside", { class: "gcn-drawer", "aria-label": "Controls and telemetry" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  // Mount all 7 canonical Sprint 3 electrical companions
  const initial = api.getState();
  const galvComp = mountCenterZeroGalvanometer(galvHost, { range: 30, value: 0 });
  const voltComp = mountAnalogVoltmeter(voltHost, { range: 10, value: 1.5 });
  const ammComp = mountAnalogAmmeter(ammHost, { range: 2, value: 0 });
  const rboxComp = mountResistanceBox(rboxHost, { hundreds: 9, tens: 0, units: 0, tenths: 0 });
  const rheoComp = mountSlidingRheostat(rheoHost, { position: 0.3, maxResistance: 50 });
  const battComp = mountBatteryEliminator(battHost, { voltage: 1.5, on: true });
  const wireComp = mountWireRouter(wireHost, { label: "VOLTMETER SERIES LOOP" });
  const companions = [galvComp, voltComp, ammComp, rboxComp, rheoComp, battComp, wireComp];

  // ---- Build 960×560 SVG Bench ----
  const boardSvg = nsEl("svg", {
    viewBox: "0 0 960 560",
    preserveAspectRatio: "xMidYMid meet",
    role: "img",
    "aria-label": "Galvanometer conversion 960 by 560 bench board"
  });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    nsEl("line", { x1: 32, y1: 236, x2: 678, y2: 236, stroke: "var(--border-subtle)", "stroke-width": 1.5 })
  );

  // External visible wire segments (never cross meter faces!)
  const shuntWireVisual = nsEl("path", { d: "M 498 206 V 262 H 622 V 206", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2.8, "stroke-dasharray": "6 4", opacity: 0.25 });
  boardSvg.append(
    nsEl("path", { d: "M 184 138 H 262", fill: "none", stroke: "var(--accent-positive)", "stroke-width": 3 }),
    nsEl("path", { d: "M 432 138 H 482", fill: "none", stroke: "var(--accent-positive)", "stroke-width": 3 }),
    nsEl("path", { d: "M 560 216 V 262 H 114 V 208", fill: "none", stroke: "var(--accent-negative)", "stroke-width": 2.8 }),
    shuntWireVisual
  );

  // Standard Meter / Source Card (left)
  const stdValText = nsText("1.50 V", { x: 114, y: 136, fill: "var(--accent-primary)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const stdTitle = nsText("STD VOLTMETER", { x: 114, y: 102, fill: "var(--text-muted)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 0.9 });
  boardSvg.append(
    nsEl("rect", { x: 44, y: 74, width: 140, height: 134, rx: 12, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.4 }),
    nsEl("rect", { x: 56, y: 86, width: 116, height: 82, rx: 7, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    stdTitle,
    stdValText,
    nsText("REFERENCE METER", { x: 114, y: 156, fill: "var(--text-secondary)", "font-size": 8, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("DC VERIFICATION", { x: 114, y: 192, fill: "var(--inst-face-dim)", "font-size": 8, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsEl("circle", { cx: 184, cy: 138, r: 6, fill: "var(--accent-positive)", stroke: "var(--inst-brass)", "stroke-width": 1.5 }),
    nsEl("circle", { cx: 114, cy: 208, r: 6, fill: "var(--accent-negative)", stroke: "var(--inst-brass)", "stroke-width": 1.5 })
  );

  // Series R / Shunt S Box Card (mid-left)
  const elemTitle = nsText("SERIES MULTIPLIER · R", { x: 347, y: 102, fill: "var(--text-muted)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 0.8 });
  const elemVal = nsText("2900 Ω", { x: 347, y: 136, fill: "var(--accent-primary)", "font-size": 24, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const elemSub = nsText("REQUIRED: 2900 Ω", { x: 347, y: 160, fill: "var(--accent-success)", "font-size": 9.2, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 262, y: 74, width: 170, height: 134, rx: 12, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.4 }),
    nsEl("rect", { x: 274, y: 86, width: 146, height: 86, rx: 7, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    elemTitle,
    elemVal,
    elemSub,
    nsText("CONVERSION ELEMENT", { x: 347, y: 192, fill: "var(--inst-face-dim)", "font-size": 8.2, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  // Converted Galvanometer Dial
  const galvG = nsEl("g");
  galvG.append(
    nsEl("circle", { cx: GALV.cx, cy: GALV.cy, r: GALV.r, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    nsEl("circle", { cx: GALV.cx, cy: GALV.cy, r: GALV.r - 9, fill: "var(--inst-face)", stroke: "#b9b2a5", "stroke-width": 1.5 })
  );
  for (let d = 0; d <= 30; d += 2) {
    const rad = (angleForDiv(d) * Math.PI) / 180;
    const major = d % 5 === 0;
    galvG.append(nsEl("line", {
      x1: (GALV.cx + (major ? 48 : 54) * Math.cos(rad)).toFixed(2),
      y1: (GALV.cy + (major ? 48 : 54) * Math.sin(rad)).toFixed(2),
      x2: (GALV.cx + 61 * Math.cos(rad)).toFixed(2),
      y2: (GALV.cy + 61 * Math.sin(rad)).toFixed(2),
      stroke: "var(--inst-ink)", "stroke-width": major ? 1.8 : 0.9
    }));
    if (d % 10 === 0) {
      galvG.append(nsText(String(d), {
        x: (GALV.cx + 38 * Math.cos(rad)).toFixed(2),
        y: (GALV.cy + 38 * Math.sin(rad) + 3).toFixed(2),
        fill: "var(--inst-ink)", "font-size": 8.5, "font-family": "var(--font-mono)", "font-weight": 700, "text-anchor": "middle"
      }));
    }
  }
  const galvNeedle = nsEl("line", { x1: GALV.cx, y1: GALV.cy + 7, x2: GALV.cx, y2: GALV.cy - 54, stroke: "var(--accent-fault)", "stroke-width": 2.3, "stroke-linecap": "round" });
  const galvReadout = nsText("1.50 V", { x: GALV.cx, y: GALV.cy + 40, fill: "var(--inst-ink)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  galvG.append(
    galvNeedle,
    nsEl("circle", { cx: GALV.cx, cy: GALV.cy, r: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.4 }),
    nsText("CONV · G", { x: GALV.cx, y: GALV.cy + 24, fill: "var(--inst-ink)", "font-size": 10.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    galvReadout,
    nsText("0–30 DIV", { x: GALV.cx, y: GALV.cy + 52, fill: "var(--inst-ink)", "font-size": 7.8, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.72 })
  );
  boardSvg.append(galvG);

  // Cream Optical Loupe (r = 115)
  const loupeClipId = `gcn-loupe-clip-${Math.random().toString(36).slice(2)}`;
  const defs = nsEl("defs");
  const clip = nsEl("clipPath", { id: loupeClipId });
  clip.append(nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.clip }));
  defs.append(clip);
  boardSvg.append(defs);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "15.0" });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "#b9b2a5", "stroke-width": 2 })
  );
  const loupeViewport = nsEl("g", { "clip-path": `url(#${loupeClipId})` });
  const loupeTrack = nsEl("g");
  for (let div = 0; div <= 30; div += 1) {
    const tx = div * LOUPE_PX_PER_DIV;
    const major = div % 5 === 0;
    loupeTrack.append(nsEl("line", {
      x1: tx, y1: 118, x2: tx, y2: major ? 142 : 132,
      stroke: "var(--inst-ink)", "stroke-width": major ? 2 : 1
    }));
    if (major) {
      loupeTrack.append(nsText(String(div), {
        x: tx, y: 162, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "font-weight": 700, "text-anchor": "middle"
      }));
    }
  }
  loupeViewport.append(loupeTrack);
  const loupeReadout = nsText("θ = 15.0 div", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 16, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  loupeG.append(
    loupeViewport,
    nsEl("line", { x1: LOUPE.cx, y1: 110, x2: LOUPE.cx, y2: 146, stroke: "var(--accent-fault)", "stroke-width": 1.6 }),
    nsText("GALVO SCALE", { x: LOUPE.cx, y: 74, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 1.2, opacity: 0.85 }),
    nsText("×3.0 LOUPE", { x: LOUPE.cx, y: 90, fill: "var(--inst-ink)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.72 }),
    loupeReadout
  );
  boardSvg.append(loupeG);

  // Grounded Wooden Bench Board: Sliding Rheostat + Calibration Summary
  boardSvg.append(
    nsEl("rect", { x: 84, y: 448, width: 18, height: 22, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
    nsEl("rect", { x: 858, y: 448, width: 18, height: 22, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
    nsEl("rect", { x: 46, y: 282, width: 868, height: 168, rx: 10, fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": 2.2 }),
    nsEl("rect", { x: 56, y: 292, width: 848, height: 148, rx: 6, fill: "#503829", stroke: "#342319", "stroke-width": 1.6 })
  );

  // Sliding Rheostat Card with draggable wiper
  const rheoLabel = nsText("V_test = 1.5 V", { x: 324, y: 350, fill: "var(--accent-primary)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const rheoFill = nsEl("line", { x1: RHEO.x0, y1: RHEO.y, x2: rheoXFor(1.5), y2: RHEO.y, stroke: "var(--accent-primary)", "stroke-width": 6, "stroke-linecap": "round" });
  boardSvg.append(
    nsEl("rect", { x: 82, y: 314, width: 484, height: 106, rx: 8, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.6 }),
    nsText("SLIDING RHEOSTAT · TEST VOLTAGE (DRAG OR ARROWS)", { x: 324, y: 332, fill: "var(--text-muted)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 0.9 }),
    rheoLabel,
    nsEl("line", { x1: RHEO.x0, y1: RHEO.y, x2: RHEO.x1, y2: RHEO.y, stroke: "var(--border-strong)", "stroke-width": 6, "stroke-linecap": "round" }),
    nsText("0.2 V", { x: 116, y: 398, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("5.0 V", { x: 532, y: 398, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    rheoFill
  );
  const rheoWiper = nsEl("g", {
    "data-interactive-handle": "rheostat-wiper",
    tabindex: "0",
    role: "slider",
    "aria-label": "Rheostat test voltage",
    "aria-valuemin": String(BOUNDS.appliedV.min),
    "aria-valuemax": String(BOUNDS.appliedV.max),
    "aria-valuenow": "1.5",
    "aria-orientation": "horizontal",
    style: "cursor: grab;"
  }, [
    nsEl("rect", { x: -16, y: RHEO.y - 18, width: 32, height: 36, rx: 16, fill: "transparent" }),
    nsEl("rect", { x: -10, y: RHEO.y - 13, width: 20, height: 26, rx: 5, fill: "var(--inst-bezel)", stroke: "var(--accent-primary)", "stroke-width": 2.2 }),
    nsEl("line", { x1: 0, y1: RHEO.y - 8, x2: 0, y2: RHEO.y + 8, stroke: "var(--accent-primary)", "stroke-width": 2 })
  ]);
  boardSvg.append(rheoWiper);

  // Calibration Summary Card (right side of wood board)
  const calModeText = nsText("MODE: VOLTMETER", { x: 734, y: 336, fill: "var(--accent-primary)", "font-size": 10.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const calLine1 = nsText("R_series = 2900 Ω", { x: 734, y: 362, fill: "var(--text-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const calLine2 = nsText("Error: 0.00%", { x: 734, y: 386, fill: "var(--accent-success)", "font-size": 11.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const calLine3 = nsText("I_G = 0.50 mA / 1.00 mA", { x: 734, y: 407, fill: "var(--text-secondary)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 590, y: 314, width: 288, height: 106, rx: 8, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.6 }),
    calModeText,
    calLine1,
    calLine2,
    calLine3
  );

  // Fault badge cleanly below wood base (y = 542)
  const faultBadgeBg = nsEl("rect", { x: 196, y: 523, width: 568, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-fault)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  // HiDPI Canvas 2D Overlay
  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated current dots and conversion fault indicators");
  const svgHost = document.createElement("div");
  svgHost.style.cssText = "position:relative;z-index:1;";
  svgHost.append(boardSvg);
  boardHost.append(canvas, svgHost);

  const wireSegments = [
    [[184, 138], [262, 138]],
    [[432, 138], [482, 138]],
    [[560, 216], [560, 262], [114, 262], [114, 208]]
  ].map((pts) => ({ pts, len: routeLength(pts) }));
  const shuntSegments = [
    [[498, 206], [498, 262], [622, 262], [622, 206]]
  ].map((pts) => ({ pts, len: routeLength(pts) }));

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
    const hasBurnout = derived.faults.some((f) => f.code === "missing_series_multiplier_burnout");
    const hasShunt = derived.faults.some((f) => f.code === "shunt_length_miscalculation");
    const primary = getCssVar("--accent-primary", "");
    const amber = getCssVar("--accent-amber", "");
    const faultCol = getCssVar("--accent-fault", "");

    const speed = hasBurnout ? 0.28 : 0.13;
    const spacing = 42;
    const offset = ((elapsed || 0) * speed) % spacing;
    ctx.fillStyle = hasBurnout ? faultCol : primary;
    ctx.globalAlpha = 0.9;
    for (const seg of wireSegments) {
      for (let d = offset % seg.len; d < seg.len; d += spacing) {
        const [px, py] = pointAlong(seg.pts, d);
        ctx.beginPath();
        ctx.arc(px, py, hasBurnout ? 4.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (state.modeIndex === 1) {
      const sOff = ((elapsed || 0) * 0.16) % 36;
      ctx.fillStyle = hasShunt ? amber : primary;
      ctx.globalAlpha = 0.88;
      for (const seg of shuntSegments) {
        for (let d = sOff % seg.len; d < seg.len; d += 36) {
          const [px, py] = pointAlong(seg.pts, d);
          ctx.beginPath();
          ctx.arc(px, py, 3.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    if (hasBurnout) {
      ctx.strokeStyle = faultCol;
      ctx.globalAlpha = 0.45 + 0.45 * Math.sin((elapsed || 0) * 0.008);
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(GALV.cx, GALV.cy, GALV.r + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeRect(258, 70, 178, 142);
    }

    if (hasShunt) {
      ctx.strokeStyle = amber;
      ctx.globalAlpha = 0.45 + 0.4 * Math.sin((elapsed || 0) * 0.007);
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(LOUPE.cx, LOUPE.cy, LOUPE.r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  };

  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize();
  canvasLifecycle.start();

  // Direct manipulation on rheostat wiper
  let dragging = false;
  function clientXToSvgX(clientX) {
    const r = boardSvg.getBoundingClientRect();
    if (!r || r.width <= 0) return RHEO.x0;
    return ((clientX - r.left) / r.width) * 960;
  }
  on(rheoWiper, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    rheoWiper.style.cursor = "grabbing";
    e.preventDefault?.();
    api.dispatch({ type: "set", key: "appliedV", value: voltForRheoX(clientXToSvgX(e.clientX)) });
  });
  on(rheoWiper, "pointermove", (e) => {
    if (!dragging) return;
    api.dispatch({ type: "set", key: "appliedV", value: voltForRheoX(clientXToSvgX(e.clientX)) });
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    rheoWiper.style.cursor = "grab";
    api.playSound("click");
  };
  on(rheoWiper, "pointerup", endDrag);
  on(rheoWiper, "pointercancel", endDrag);
  on(rheoWiper, "keydown", (e) => {
    const step = e.shiftKey ? 0.5 : 0.1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault?.();
      api.dispatch({ type: "appliedV-adjust", delta: step });
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault?.();
      api.dispatch({ type: "appliedV-adjust", delta: -step });
    } else if (e.key === "Home") {
      e.preventDefault?.();
      api.dispatch({ type: "set", key: "appliedV", value: BOUNDS.appliedV.min });
    } else if (e.key === "End") {
      e.preventDefault?.();
      api.dispatch({ type: "set", key: "appliedV", value: BOUNDS.appliedV.max });
    }
  });

  let faultResetCleanup = null;
  function renderFaults(derived) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!derived.faults.length) return;
    for (const fault of derived.faults) {
      faultHost.append(h("div", { class: "gcn-fault", "data-fault": fault.code },
        h("strong", { text: FAULT_TITLES[fault.code] || fault.code.toUpperCase() }),
        h("p", { text: `${fault.message} ${fault.hint}` })
      ));
    }
    const resetBtn = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const onReset = () => { api.dispatch({ type: "resetFaults" }); api.playSound("click"); api.showToast("Faults cleared — conversion restored"); };
    resetBtn.addEventListener("click", onReset);
    faultResetCleanup = () => resetBtn.removeEventListener("click", onReset);
    faultHost.append(resetBtn);
  }

  let prevSig = "";
  function render(state, providedDerived) {
    const derived = providedDerived || evaluate(state);
    const isVolt = state.modeIndex === 0;
    const unit = isVolt ? "V" : "A";
    for (const btn of modeBtns) btn.setAttribute("aria-pressed", btn.getAttribute("data-mode") === String(state.modeIndex) ? "true" : "false");
    for (const [k, ref] of sliders.entries()) {
      const val = Number(state[k]);
      if (Number.isFinite(val)) { ref.input.value = String(val); ref.output.textContent = ref.format(val); }
    }
    for (const [k, input] of toggleRefs.entries()) input.checked = Boolean(state[k]);

    stdTitle.textContent = isVolt ? "STD VOLTMETER" : "STD AMMETER";
    stdValText.textContent = `${derived.std_reading.toFixed(2)} ${unit}`;
    elemTitle.textContent = isVolt ? "SERIES MULTIPLIER · R" : "SHUNT WIRE · S";
    elemVal.textContent = isVolt ? `${derived.effSeriesBox} Ω` : `${derived.S_actual_ohm.toFixed(3)} Ω`;
    elemSub.textContent = isVolt ? `REQ: ${Math.round(derived.R_series_req_ohm)} Ω` : `L=${derived.effShuntLenCm.toFixed(1)} cm (req ${derived.L_shunt_req_cm.toFixed(1)})`;
    elemSub.setAttribute("fill", derived.faults.length ? "var(--accent-fault)" : "var(--accent-success)");
    shuntWireVisual.setAttribute("opacity", isVolt ? "0.2" : "1");

    const deg = angleForDiv(derived.theta_div) + 90;
    galvNeedle.setAttribute("transform", `rotate(${deg.toFixed(2)} ${GALV.cx} ${GALV.cy})`);
    galvReadout.textContent = derived.pegged ? "PEGGED" : `${derived.conv_reading.toFixed(2)} ${unit}`;

    loupeG.setAttribute("data-loupe-value", derived.theta_div.toFixed(1));
    loupeTrack.setAttribute("transform", `translate(${(LOUPE.cx - derived.theta_div * LOUPE_PX_PER_DIV).toFixed(2)}, 0)`);
    loupeReadout.textContent = `θ = ${derived.theta_div.toFixed(1)} div`;

    const wx = rheoXFor(state.appliedV);
    rheoFill.setAttribute("x2", wx.toFixed(2));
    rheoWiper.setAttribute("transform", `translate(${wx.toFixed(2)}, 0)`);
    rheoWiper.setAttribute("aria-valuenow", Number(state.appliedV).toFixed(1));
    rheoLabel.textContent = `V_test = ${Number(state.appliedV).toFixed(1)} V`;

    calModeText.textContent = `MODE: ${isVolt ? "VOLTMETER" : "AMMETER"}`;
    calLine1.textContent = isVolt ? `R_series = ${Math.round(derived.R_series_req_ohm)} Ω` : `S_shunt = ${derived.S_shunt_req_ohm.toFixed(4)} Ω`;
    calLine2.textContent = `Error: ${derived.error_pct.toFixed(2)}%`;
    calLine2.setAttribute("fill", derived.error_pct > 15 ? "var(--accent-amber)" : "var(--accent-success)");
    calLine3.textContent = `I_G = ${(derived.I_galv_A * 1000).toFixed(2)} mA / ${(CONSTANTS.GALV_IG_A.value * 1000).toFixed(2)} mA`;

    if (derived.faults.length) {
      const f = derived.faults[0];
      const stroke = f.code === "missing_series_multiplier_burnout" ? "var(--accent-fault)" : "var(--accent-amber)";
      faultBadgeBg.setAttribute("display", "block");
      faultBadgeBg.setAttribute("stroke", stroke);
      faultBadge.setAttribute("fill", stroke);
      faultBadge.textContent = FAULT_TITLES[f.code] || f.code;
    } else {
      faultBadgeBg.setAttribute("display", "none");
      faultBadge.textContent = "";
    }

    const sig = derived.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound("fault");
    prevSig = sig;

    // Mirror all 7 canonical Sprint 3 companions
    galvComp.render({ range: 30, value: derived.theta_div });
    voltComp.render({ range: 10, value: isVolt ? derived.std_reading : Number(state.appliedV) });
    ammComp.render({ range: 2, value: isVolt ? derived.I_galv_A : derived.std_reading });
    const rv = Math.round(derived.effSeriesBox);
    rboxComp.render({ hundreds: Math.floor(rv / 100) % 10, tens: Math.floor(rv / 10) % 10, units: rv % 10, tenths: 0 });
    rheoComp.render({ position: (state.appliedV - 0.2) / 4.8, maxResistance: 50 });
    battComp.render({ voltage: Number(state.appliedV), on: true });
    wireComp.render({ label: isVolt ? "VOLTMETER SERIES LOOP" : "AMMETER SHUNT LOOP" });

    tel.get("std").textContent = `${derived.std_reading.toFixed(2)} ${unit}`;
    tel.get("conv").textContent = `${derived.conv_reading.toFixed(2)} ${unit}`;
    tel.get("theta").textContent = `${derived.theta_div.toFixed(1)} div`;
    tel.get("ig").textContent = `${(derived.I_galv_A * 1000).toFixed(2)} mA`;
    tel.get("elem").textContent = isVolt ? `${derived.effSeriesBox} Ω` : `${derived.S_actual_ohm.toFixed(3)} Ω`;
    tel.get("err").textContent = `${derived.error_pct.toFixed(2)}%`;
    statusEl.textContent = `${derived.mode_label.toUpperCase()} · ${derived.conv_reading.toFixed(2)} ${unit} vs ${derived.std_reading.toFixed(2)} ${unit}`;

    renderFaults(derived);
    advisoryHost.replaceChildren();
    for (const msg of [...(derived.advisories || []), ...(derived.logBlockReason && !derived.canLog ? [derived.logBlockReason] : [])]) {
      advisoryHost.append(h("p", { class: "gcn-advisory", text: msg }));
    }
  }

  render(initial, evaluate(initial));

  return {
    render,
    resize() {
      for (const inst of companions) inst.resize();
      try { canvasLifecycle.resize(); } catch (_) { /* ignore */ }
    },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [node, type, fn] of listeners.splice(0)) {
        try { node.removeEventListener(type, fn); } catch (_) { /* ignore */ }
      }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      for (const inst of companions) inst.destroy();
      style.remove();
      root.remove();
    }
  };
}
