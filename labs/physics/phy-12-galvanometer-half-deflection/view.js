import {
  CONSTANTS,
  BOUNDS,
  evaluate
} from "./sim.js";
import {
  mountCenterZeroGalvanometer,
  mountResistanceBox,
  mountBatteryEliminator,
  mountPlugKey,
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
  high_resistance_R_too_small_burnout: "HIGH RESISTANCE R TOO LOW — BURNOUT RISK",
  odd_initial_deflection_theta: "ODD INITIAL DEFLECTION (θ/2 OFF MARK)"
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
.ghd-lab { display: grid; gap: 16px; }
.ghd-layout { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 16px; align-items: start; }
@media (max-width: 1080px) { .ghd-layout { grid-template-columns: 1fr; } }
.ghd-bench { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 14px; padding: 14px; display: grid; gap: 12px; min-width: 0; }
.ghd-bench-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; }
.ghd-bench-title { font-family: var(--font-mono); font-size: 12px; font-weight: 700; letter-spacing: 0.08em; color: var(--accent-primary); }
.ghd-bench-hint { font-size: 11.5px; color: var(--text-muted); }
.ghd-stage { display: grid; gap: 10px; min-width: 0; }
.ghd-board { position: relative; width: 100%; max-width: 960px; margin: 0 auto; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-subtle); background: var(--bg-app); }
.ghd-companions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
@media (max-width: 720px) { .ghd-companions { grid-template-columns: 1fr; } }
.ghd-companion { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 10px; padding: 4px; min-width: 0; }
.ghd-drawer { display: grid; gap: 12px; min-width: 0; }
.ghd-section { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 12px; padding: 12px; display: grid; gap: 10px; }
.ghd-section h3 { margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.09em; color: var(--text-muted); font-family: var(--font-mono); }
.ghd-control { display: grid; gap: 4px; }
.ghd-control-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text-secondary); }
.ghd-control-head output { font-family: var(--font-mono); color: var(--accent-primary); font-weight: 600; }
.ghd-control input[type="range"] { width: 100%; accent-color: var(--accent-primary); }
.ghd-toggles { display: grid; gap: 7px; }
.ghd-toggle { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-secondary); cursor: pointer; }
.ghd-toggle input { accent-color: var(--accent-primary); }
.ghd-nudges { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.ghd-nudges button { padding: 6px 4px; font-size: 11px; font-family: var(--font-mono); border-radius: 7px; border: 1px solid var(--border-strong); background: var(--bg-app); color: var(--text-primary); cursor: pointer; }
.ghd-telemetry { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.ghd-telemetry > div { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 8px; padding: 7px 8px; display: grid; gap: 2px; }
.ghd-telemetry span { font-size: 10.5px; color: var(--text-muted); }
.ghd-telemetry strong { font-family: var(--font-mono); font-size: 13px; color: var(--text-primary); }
.ghd-status { font-family: var(--font-mono); font-size: 11.5px; padding: 8px 10px; border-radius: 9px; background: var(--bg-panel); border: 1px solid var(--border-subtle); color: var(--text-secondary); }
.ghd-faults { display: grid; gap: 8px; }
.ghd-fault { background: color-mix(in srgb, var(--accent-fault) 14%, var(--bg-app)); border: 1px solid var(--accent-fault); border-radius: 9px; padding: 9px 10px; display: grid; gap: 4px; }
.ghd-fault[data-fault="odd_initial_deflection_theta"] { background: color-mix(in srgb, var(--accent-amber) 14%, var(--bg-app)); border-color: var(--accent-amber); }
.ghd-fault strong { font-family: var(--font-mono); font-size: 10.5px; color: var(--text-primary); }
.ghd-fault p { margin: 0; font-size: 11.5px; color: var(--text-secondary); line-height: 1.4; }
.ghd-advisory { margin: 0; font-size: 11.5px; color: var(--text-secondary); background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 9px; padding: 8px 10px; line-height: 1.4; }
`;

// Bench geometry constants (viewBox 0 0 960 560)
const GALV = { cx: 556, cy: 138, r: 78 };
const LOUPE = { cx: 812, cy: 128, r: 115, inner: 103, clip: 101 };
const SHUNT_TRACK = { x0: 472, x1: 792, y: 400 };
const LOUPE_PX_PER_DIV = 14;

function shuntXFor(value) {
  const frac = (Number(value) - BOUNDS.shuntResistanceS.min) / (BOUNDS.shuntResistanceS.max - BOUNDS.shuntResistanceS.min);
  const clamped = Math.min(1, Math.max(0, Number.isFinite(frac) ? frac : 0));
  return SHUNT_TRACK.x0 + clamped * (SHUNT_TRACK.x1 - SHUNT_TRACK.x0);
}

function shuntForX(x) {
  const frac = (x - SHUNT_TRACK.x0) / (SHUNT_TRACK.x1 - SHUNT_TRACK.x0);
  const clamped = Math.min(1, Math.max(0, Number.isFinite(frac) ? frac : 0));
  const raw = BOUNDS.shuntResistanceS.min + clamped * (BOUNDS.shuntResistanceS.max - BOUNDS.shuntResistanceS.min);
  return Math.round(raw / BOUNDS.shuntResistanceS.step) * BOUNDS.shuntResistanceS.step;
}

function angleForDiv(div) {
  const clamped = Math.max(-30, Math.min(30, Number(div) || 0));
  return -90 + (clamped / 30) * 62;
}

function routeLength(pts) {
  let total = 0;
  for (let i = 1; i < pts.length; i += 1) {
    total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  }
  return total;
}

function pointAlong(pts, dist) {
  let rem = dist;
  for (let i = 1; i < pts.length; i += 1) {
    const dx = pts[i][0] - pts[i - 1][0];
    const dy = pts[i][1] - pts[i - 1][1];
    const seg = Math.hypot(dx, dy);
    if (rem <= seg && seg > 0) {
      const t = rem / seg;
      return [pts[i - 1][0] + dx * t, pts[i - 1][1] + dy * t];
    }
    rem -= seg;
  }
  return pts[pts.length - 1];
}

export function primerDiagram() {
  const root = nsEl("svg", {
    viewBox: "0 0 720 250",
    role: "img",
    "aria-label": "Half-deflection method circuit schematic with high resistance R, galvanometer G, shunt S, and keys K1 and K2"
  });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 250, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("HALF-DEFLECTION METHOD CIRCUIT", 24, 28, { fill: "var(--text-primary)", "font-size": 15, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsText("G = RS / (R − S)", 696, 28, { fill: "var(--accent-primary)", "font-size": 16, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "end" }),
    // Main loop
    nsEl("path", { d: "M 92 175 V 78 H 628 V 175 H 92", fill: "none", stroke: "var(--accent-positive)", "stroke-width": 2.4 }),
    // Battery E
    nsEl("rect", { x: 76, y: 112, width: 32, height: 34, rx: 4, fill: "var(--bg-panel)" }),
    nsEl("line", { x1: 72, y1: 122, x2: 112, y2: 122, stroke: "var(--accent-positive)", "stroke-width": 3.2 }),
    nsEl("line", { x1: 82, y1: 136, x2: 102, y2: 136, stroke: "var(--accent-negative)", "stroke-width": 2.6 }),
    nsText("E", 58, 134, { fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Key K1
    nsEl("rect", { x: 185, y: 162, width: 68, height: 26, rx: 4, fill: "var(--bg-panel)" }),
    nsEl("circle", { cx: 196, cy: 175, r: 4, fill: "var(--inst-brass)" }),
    nsEl("circle", { cx: 242, cy: 175, r: 4, fill: "var(--inst-brass)" }),
    nsEl("line", { x1: 196, y1: 175, x2: 242, y2: 175, stroke: "var(--inst-face)", "stroke-width": 2.6 }),
    nsText("K₁", 219, 202, { fill: "var(--text-secondary)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // High resistance box R
    nsEl("rect", { x: 220, y: 60, width: 106, height: 36, rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    nsText("R (high)", 273, 83, { fill: "var(--inst-face)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Galvanometer G
    nsEl("circle", { cx: 472, cy: 78, r: 24, fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2.5 }),
    nsText("G", 472, 84, { fill: "var(--inst-ink)", "font-size": 16, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Shunt branch across G
    nsEl("path", { d: "M 392 78 V 136 H 552 V 78", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2.2 }),
    nsEl("rect", { x: 432, y: 120, width: 52, height: 30, rx: 5, fill: "var(--inst-bezel)", stroke: "var(--accent-amber)", "stroke-width": 1.8 }),
    nsText("S", 458, 140, { fill: "var(--inst-face)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsEl("circle", { cx: 504, cy: 136, r: 4, fill: "var(--inst-brass)" }),
    nsEl("circle", { cx: 534, cy: 136, r: 4, fill: "var(--inst-brass)" }),
    nsEl("line", { x1: 504, y1: 136, x2: 532, y2: 124, stroke: "var(--inst-face)", "stroke-width": 2.4 }),
    nsText("K₂", 520, 158, { fill: "var(--accent-amber)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("1) Close K₁, K₂ open → even θ    2) Close K₂, tune S → θ/2    3) k = E / [(R + G)·θ]", 360, 232, { fill: "var(--text-muted)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  return root;
}

export function mount(container, api) {
  const listeners = [];
  const on = (target, type, fn) => { target.addEventListener(type, fn); listeners.push([target, type, fn]); };
  const el = (tag, attrs, ...children) => {
    const prev = h._onAdd;
    h._onAdd = (node, type, fn) => listeners.push([node, type, fn]);
    try {
      return h(tag, attrs, ...children);
    } finally {
      h._onAdd = prev;
    }
  };

  const root = el("div", { class: "ghd-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const boardHost = h("div", { class: "ghd-board", "data-bench-board": "galvanometer-half-deflection" });
  const galvHost = h("div", { class: "ghd-companion" });
  const rboxHost = h("div", { class: "ghd-companion" });
  const batteryHost = h("div", { class: "ghd-companion" });
  const keyHost = h("div", { class: "ghd-companion" });
  const wireHost = h("div", { class: "ghd-companion" });

  const benchHead = h("div", { class: "ghd-bench-head" },
    h("span", { class: "ghd-bench-title", text: "GALVANOMETER HALF-DEFLECTION BENCH" }),
    h("span", { class: "ghd-bench-hint", text: "Drag shunt S slider ◂ ▸ · arrows ±5 Ω · Shift ±25 Ω · Home/End" })
  );
  const stage = h("div", { class: "ghd-stage" },
    boardHost,
    h("div", { class: "ghd-companions" }, galvHost, rboxHost, batteryHost),
    h("div", { class: "ghd-companions" }, keyHost, wireHost)
  );
  const bench = h("section", { class: "ghd-bench", "aria-label": "Galvanometer half-deflection apparatus" }, benchHead, stage);

  const statusEl = h("div", { class: "ghd-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "ghd-faults", role: "alert" });
  const advisoryHost = h("div");

  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const format = (val) => `${Number(val).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    on(input, "input", () => {
      output.textContent = format(input.value);
      api.dispatch({ type: "set", key, value: Number(input.value) });
    });
    on(input, "change", () => api.playSound("click"));
    sliders.set(key, { input, output, format });
    return h("label", { class: "ghd-control" }, h("span", { class: "ghd-control-head" }, h("span", { text: label }), output), input);
  }

  const toggleRefs = new Map();
  function makeToggle(key, label, checked) {
    const input = h("input", { type: "checkbox", "data-control": key, checked });
    on(input, "change", () => {
      api.dispatch({ type: "toggle", key });
      api.playSound("click");
    });
    toggleRefs.set(key, input);
    return h("label", { class: "ghd-toggle" }, input, h("span", { text: label }));
  }

  const controlsSection = h("section", { class: "ghd-section" },
    h("h3", { text: "Live Controls" }),
    makeSlider({ key: "emfV", label: "Battery EMF E", unit: "V", min: 1.5, max: 4.0, step: 0.5, digits: 1 }),
    makeSlider({ key: "highResistanceR", label: "High resistance box R", unit: "Ω", min: 500, max: 15000, step: 50, digits: 0 }),
    makeSlider({ key: "shuntResistanceS", label: "Shunt box S", unit: "Ω", min: 10, max: 500, step: 5, digits: 0 }),
    h("div", { class: "ghd-nudges" },
      ...[["−25", -25], ["−5", -5], ["+5", 5], ["+25", 25]].map(([lbl, delta]) =>
        el("button", {
          type: "button", "data-nudge": String(delta),
          "aria-label": `Shunt ${lbl} ohms`,
          onclick: () => {
            api.dispatch({ type: "shunt-adjust", delta });
            api.playSound("click");
          }
        }, `${lbl} Ω`)
      )
    ),
    h("div", { class: "ghd-toggles" },
      makeToggle("k1Closed", "Main plug key K₁ closed", true),
      makeToggle("k2Closed", "Shunt plug key K₂ closed", false),
      makeToggle("smallRFault", "Drop R too low (burnout check)", false)
    )
  );

  const telemetryRefs = new Map();
  const telemetryGrid = h("div", { class: "ghd-telemetry" },
    [
      ["theta", "Active θ"],
      ["thetaHalf", "Target θ/2"],
      ["gExp", "G = RS/(R−S)"],
      ["kVal", "Figure of merit k"],
      ["iGalv", "Coil current I_G"],
      ["errG", "Error vs 100 Ω"]
    ].map(([k, lbl]) => {
      const strong = h("strong", { text: "—" });
      telemetryRefs.set(k, strong);
      return h("div", {}, h("span", { text: lbl }), strong);
    })
  );
  const telemetrySection = h("section", { class: "ghd-section" }, h("h3", { text: "Telemetry" }), telemetryGrid);

  const drawer = h("aside", { class: "ghd-drawer", "aria-label": "Controls and telemetry" },
    statusEl, faultHost, advisoryHost, controlsSection, telemetrySection
  );
  root.append(h("div", { class: "ghd-layout" }, bench, drawer));

  // Mount all 5 shared Sprint 3 electrical companions
  const initial = api.getState();
  const galvComp = mountCenterZeroGalvanometer(galvHost, { range: 30, value: 0 });
  const rValInit = Math.round(initial.highResistanceR ?? 4900);
  const rboxComp = mountResistanceBox(rboxHost, {
    hundreds: Math.floor(rValInit / 100) % 10,
    tens: Math.floor(rValInit / 10) % 10,
    units: rValInit % 10,
    tenths: 0
  });
  const batteryComp = mountBatteryEliminator(batteryHost, { voltage: initial.emfV ?? 2.0, on: Boolean(initial.k1Closed) });
  const keyComp = mountPlugKey(keyHost, { closed: Boolean(initial.k1Closed) });
  const wireComp = mountWireRouter(wireHost, { label: "G + SHUNT LOOP" });
  const companions = [galvComp, rboxComp, batteryComp, keyComp, wireComp];

  // ---- Build 960×560 SVG Bench ----
  const boardSvg = nsEl("svg", {
    viewBox: "0 0 960 560",
    preserveAspectRatio: "xMidYMid meet",
    role: "img",
    "aria-label": "Galvanometer half-deflection 960 by 560 bench board"
  });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";

  // Background + wooden bench base (y = 470..560)
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 })
  );
  // Subtle shelf divider strictly left of loupe rim (x = 697)
  boardSvg.append(
    nsEl("line", { x1: 32, y1: 236, x2: 678, y2: 236, stroke: "var(--border-subtle)", "stroke-width": 1.5 })
  );

  // ---- Connecting leads (cleanly routed beneath components, labels left of loupe) ----
  boardSvg.append(
    // Red main loop: E(+) -> K1 -> R -> G
    nsEl("path", { d: "M 178 134 H 256", fill: "none", stroke: "var(--accent-positive)", "stroke-width": 3, "stroke-linecap": "round" }),
    nsEl("path", { d: "M 426 134 H 478", fill: "none", stroke: "var(--accent-positive)", "stroke-width": 3, "stroke-linecap": "round" }),
    // Return blue loop: G -> K1 -> E(-)
    nsEl("path", { d: "M 556 216 V 262 H 112 V 206", fill: "none", stroke: "var(--accent-negative)", "stroke-width": 2.8, "stroke-linejoin": "round" }),
    // Shunt amber branch across G with clean binding posts
    nsEl("path", { d: "M 498 202 V 282", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2.6, "stroke-dasharray": "6 4" }),
    nsEl("path", { d: "M 614 202 V 282", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2.6, "stroke-dasharray": "6 4" }),
    nsEl("circle", { cx: 498, cy: 282, r: 4.5, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.2 }),
    nsEl("circle", { cx: 614, cy: 282, r: 4.5, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.2 })
  );

  // ---- Battery Eliminator (top left) ----
  const emfText = nsText("2.0 V", { x: 112, y: 128, fill: "var(--accent-primary)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const battLed = nsEl("circle", { cx: 158, cy: 96, r: 5, fill: "var(--accent-success)" });
  boardSvg.append(
    nsEl("rect", { x: 44, y: 74, width: 136, height: 132, rx: 12, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.4 }),
    nsEl("rect", { x: 56, y: 86, width: 112, height: 64, rx: 7, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    nsText("BATTERY E", { x: 112, y: 102, fill: "var(--text-muted)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 1 }),
    emfText,
    nsText("DC ELIMINATOR", { x: 112, y: 142, fill: "var(--text-secondary)", "font-size": 8, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    battLed,
    nsEl("circle", { cx: 178, cy: 134, r: 6.5, fill: "var(--accent-positive)", stroke: "var(--inst-brass)", "stroke-width": 1.6 }),
    nsEl("circle", { cx: 112, cy: 206, r: 6.5, fill: "var(--accent-negative)", stroke: "var(--inst-brass)", "stroke-width": 1.6 }),
    nsText("+", { x: 161, y: 152, fill: "var(--accent-positive)", "font-size": 12, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("−", { x: 96, y: 194, fill: "var(--accent-negative)", "font-size": 12, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  // ---- High Resistance Box R (top mid-left) ----
  const rBoxText = nsText("4900 Ω", { x: 341, y: 132, fill: "var(--accent-primary)", "font-size": 24, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const rBoxStateText = nsText("SAFE (R ≫ G)", { x: 341, y: 158, fill: "var(--accent-success)", "font-size": 9.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 256, y: 74, width: 170, height: 132, rx: 12, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.4 }),
    nsEl("rect", { x: 268, y: 86, width: 146, height: 86, rx: 7, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    nsText("HIGH RESISTANCE · R", { x: 341, y: 103, fill: "var(--text-muted)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 0.9 }),
    rBoxText,
    rBoxStateText,
    nsText("DECADE PLUG BOX", { x: 341, y: 191, fill: "var(--inst-face-dim)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 0.8 })
  );

  // ---- Centre-Zero Galvanometer Dial (x = 556, strictly left of loupe rim x = 697) ----
  const galvG = nsEl("g");
  galvG.append(
    nsEl("circle", { cx: GALV.cx, cy: GALV.cy, r: GALV.r, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    nsEl("circle", { cx: GALV.cx, cy: GALV.cy, r: GALV.r - 9, fill: "var(--inst-face)", stroke: "#b9b2a5", "stroke-width": 1.5 })
  );
  for (let d = -30; d <= 30; d += 2) {
    const rad = (angleForDiv(d) * Math.PI) / 180;
    const major = d % 10 === 0;
    const rOuter = 61;
    const rInner = major ? 49 : 55;
    galvG.append(nsEl("line", {
      x1: (GALV.cx + rInner * Math.cos(rad)).toFixed(2),
      y1: (GALV.cy + rInner * Math.sin(rad)).toFixed(2),
      x2: (GALV.cx + rOuter * Math.cos(rad)).toFixed(2),
      y2: (GALV.cy + rOuter * Math.sin(rad)).toFixed(2),
      stroke: d === 0 ? "var(--accent-fault)" : "var(--inst-ink)",
      "stroke-width": major ? 1.8 : 0.9
    }));
    if (major) {
      galvG.append(nsText(String(Math.abs(d)), {
        x: (GALV.cx + 39 * Math.cos(rad)).toFixed(2),
        y: (GALV.cy + 39 * Math.sin(rad) + 3.5).toFixed(2),
        fill: "var(--inst-ink)", "font-size": 8.5, "font-family": "var(--font-mono)",
        "font-weight": 700, "text-anchor": "middle"
      }));
    }
  }
  const galvNeedle = nsEl("line", { x1: GALV.cx, y1: GALV.cy + 7, x2: GALV.cx, y2: GALV.cy - 54, stroke: "var(--accent-fault)", "stroke-width": 2.3, "stroke-linecap": "round" });
  const galvReadout = nsText("20.0 div", { x: GALV.cx, y: GALV.cy + 40, fill: "var(--inst-ink)", "font-size": 10.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  galvG.append(
    galvNeedle,
    nsEl("circle", { cx: GALV.cx, cy: GALV.cy, r: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.4 }),
    nsText("G · div", { x: GALV.cx, y: GALV.cy + 24, fill: "var(--inst-ink)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    galvReadout,
    nsText("±30 DIV", { x: GALV.cx, y: GALV.cy + 52, fill: "var(--inst-ink)", "font-size": 7.8, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.72 })
  );
  boardSvg.append(galvG);

  // ---- Cream Precision Optical Loupe (r = 115, magnified galvanometer scale) ----
  const loupeClipId = `ghd-loupe-clip-${Math.random().toString(36).slice(2)}`;
  const loupeDefs = nsEl("defs");
  const loupeClip = nsEl("clipPath", { id: loupeClipId });
  loupeClip.append(nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.clip }));
  loupeDefs.append(loupeClip);
  boardSvg.append(loupeDefs);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "20.0" });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "#b9b2a5", "stroke-width": 2 })
  );
  const loupeViewport = nsEl("g", { "clip-path": `url(#${loupeClipId})` });
  const loupeTrack = nsEl("g");
  for (let div = -30; div <= 30; div += 1) {
    const tx = div * LOUPE_PX_PER_DIV;
    const major = div % 5 === 0;
    const isEven = Math.abs(div) % 2 === 0;
    loupeTrack.append(nsEl("line", {
      x1: tx, y1: 118, x2: tx, y2: major ? 142 : (isEven ? 136 : 131),
      stroke: div === 0 ? "var(--accent-fault)" : "var(--inst-ink)",
      "stroke-width": major ? 2 : 1.1
    }));
    if (major) {
      loupeTrack.append(nsText(String(Math.abs(div)), {
        x: tx, y: 162, fill: "var(--inst-ink)", "font-size": 12,
        "font-family": "var(--font-mono)", "font-weight": 700, "text-anchor": "middle"
      }));
    }
  }
  loupeViewport.append(loupeTrack);
  loupeG.append(loupeViewport);
  const loupeReadout = nsText("θ = 20.0 div", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 16, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  loupeG.append(
    nsEl("line", { x1: LOUPE.cx, y1: 110, x2: LOUPE.cx, y2: 146, stroke: "var(--accent-fault)", "stroke-width": 1.6 }),
    nsText("GALVO SCALE", { x: LOUPE.cx, y: 74, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 1.2, opacity: 0.85 }),
    nsText("×3.0 LOUPE", { x: LOUPE.cx, y: 90, fill: "var(--inst-ink)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.72 }),
    loupeReadout
  );
  boardSvg.append(loupeG);

  // ---- Grounded Wooden Bench Board (lower deck: Plug Keys K1, K2 + Shunt Box S Slider) ----
  boardSvg.append(
    nsEl("rect", { x: 84, y: 448, width: 18, height: 22, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
    nsEl("rect", { x: 858, y: 448, width: 18, height: 22, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
    nsEl("rect", { x: 46, y: 282, width: 868, height: 168, rx: 10, fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": 2.2 }),
    nsEl("rect", { x: 56, y: 292, width: 848, height: 148, rx: 6, fill: "#503829", stroke: "#342319", "stroke-width": 1.6 })
  );

  // Plug key K1 card
  const k1Bar = nsEl("line", { x1: 112, y1: 374, x2: 184, y2: 374, stroke: "var(--inst-face)", "stroke-width": 4, "stroke-linecap": "round" });
  const k1Status = nsText("CLOSED", { x: 148, y: 404, fill: "var(--accent-success)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 82, y: 314, width: 132, height: 106, rx: 8, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.6 }),
    nsText("MAIN KEY · K₁", { x: 148, y: 336, fill: "var(--text-secondary)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 0.9 }),
    nsEl("circle", { cx: 112, cy: 374, r: 6, fill: "var(--inst-brass)" }),
    nsEl("circle", { cx: 184, cy: 374, r: 6, fill: "var(--inst-brass)" }),
    k1Bar,
    k1Status
  );

  // Plug key K2 card
  const k2Bar = nsEl("line", { x1: 274, y1: 374, x2: 346, y2: 374, stroke: "var(--inst-face)", "stroke-width": 4, "stroke-linecap": "round" });
  const k2Status = nsText("OPEN", { x: 310, y: 404, fill: "var(--accent-amber)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 244, y: 314, width: 132, height: 106, rx: 8, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6 }),
    nsText("SHUNT KEY · K₂", { x: 310, y: 336, fill: "var(--accent-amber)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 0.9 }),
    nsEl("circle", { cx: 274, cy: 374, r: 6, fill: "var(--inst-brass)" }),
    nsEl("circle", { cx: 346, cy: 374, r: 6, fill: "var(--inst-brass)" }),
    k2Bar,
    k2Status
  );

  // Shunt Resistance Box S Slider Deck
  const shuntReadout = nsText("S = 100 Ω", { x: 632, y: 348, fill: "var(--accent-primary)", "font-size": 20, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const halfBadge = nsText("G_exp = 102.08 Ω  ·  k = 19.99 µA/div", { x: 632, y: 372, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 408, y: 314, width: 448, height: 106, rx: 8, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.6 }),
    nsText("SHUNT RESISTANCE BOX · S (DRAG OR USE ARROWS)", { x: 632, y: 330, fill: "var(--text-muted)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 0.9 }),
    shuntReadout,
    halfBadge,
    nsEl("line", { x1: SHUNT_TRACK.x0, y1: SHUNT_TRACK.y, x2: SHUNT_TRACK.x1, y2: SHUNT_TRACK.y, stroke: "var(--border-strong)", "stroke-width": 6, "stroke-linecap": "round" }),
    nsText("10 Ω", { x: 442, y: 404, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("500 Ω", { x: 822, y: 404, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const shuntFill = nsEl("line", { x1: SHUNT_TRACK.x0, y1: SHUNT_TRACK.y, x2: shuntXFor(100), y2: SHUNT_TRACK.y, stroke: "var(--accent-primary)", "stroke-width": 6, "stroke-linecap": "round" });
  boardSvg.append(shuntFill);

  const shuntKnob = nsEl("g", {
    "data-interactive-handle": "shunt-resistance-slider",
    tabindex: "0",
    role: "slider",
    "aria-label": "Shunt resistance S",
    "aria-valuemin": String(BOUNDS.shuntResistanceS.min),
    "aria-valuemax": String(BOUNDS.shuntResistanceS.max),
    "aria-valuenow": "100",
    "aria-orientation": "horizontal",
    style: "cursor: grab;"
  }, [
    nsEl("rect", { x: -16, y: SHUNT_TRACK.y - 16, width: 32, height: 32, rx: 16, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SHUNT_TRACK.y, r: 10, fill: "var(--inst-bezel)", stroke: "var(--accent-primary)", "stroke-width": 2.4 }),
    nsEl("circle", { cx: 0, cy: SHUNT_TRACK.y, r: 3.5, fill: "var(--accent-primary)" })
  ]);
  boardSvg.append(shuntKnob);

  // Fault badge cleanly below wood base (y = 542)
  const faultBadgeBg = nsEl("rect", { x: 220, y: 523, width: 520, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-fault)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  // ---- HiDPI Canvas 2D Overlay (z-index: 2, pointer-events: none) ----
  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated conventional current flow and fault indicators");
  const svgHost = document.createElement("div");
  svgHost.style.cssText = "position:relative;z-index:1;";
  svgHost.append(boardSvg);
  boardHost.append(canvas, svgHost);

  const wireSegments = [
    [[178, 134], [256, 134]],
    [[426, 134], [478, 134]],
    [[556, 216], [556, 262], [112, 262], [112, 206]]
  ].map((pts) => ({ pts, len: routeLength(pts) }));
  const shuntSegments = [
    [[498, 202], [498, 282]],
    [[614, 282], [614, 202]]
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
    const hasBurnout = derived.faults.some((f) => f.code === "high_resistance_R_too_small_burnout");
    const hasOdd = derived.faults.some((f) => f.code === "odd_initial_deflection_theta");
    const primary = getCssVar("--accent-primary", "");
    const amber = getCssVar("--accent-amber", "");
    const faultCol = getCssVar("--accent-fault", "");

    // Animated current dots strictly along visible external wire segments
    const speed = state.k1Closed ? (hasBurnout ? 0.28 : 0.12) : 0;
    const spacing = 42;
    const offset = ((elapsed || 0) * speed) % spacing;
    ctx.fillStyle = hasBurnout ? faultCol : primary;
    ctx.globalAlpha = state.k1Closed ? 0.92 : 0.25;
    for (const seg of wireSegments) {
      for (let d = offset % seg.len; d < seg.len; d += spacing) {
        const [px, py] = pointAlong(seg.pts, d);
        ctx.beginPath();
        ctx.arc(px, py, hasBurnout ? 4.2 : 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Animated shunt dots when K2 is closed
    if (state.k1Closed && state.k2Closed) {
      const sOff = ((elapsed || 0) * speed * 0.85) % 28;
      ctx.fillStyle = amber;
      ctx.globalAlpha = 0.9;
      for (const seg of shuntSegments) {
        for (let d = sOff % seg.len; d < seg.len; d += 28) {
          const [px, py] = pointAlong(seg.pts, d);
          ctx.beginPath();
          ctx.arc(px, py, 3.0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Per-fault visual rings (strictly gated per fault code)
    if (hasBurnout) {
      const pulse = 0.45 + 0.45 * Math.sin((elapsed || 0) * 0.008);
      ctx.strokeStyle = faultCol;
      ctx.globalAlpha = pulse;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(GALV.cx, GALV.cy, GALV.r + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeRect(252, 70, 178, 140);
    }

    if (hasOdd) {
      const pulse = 0.4 + 0.4 * Math.sin((elapsed || 0) * 0.006);
      ctx.strokeStyle = amber;
      ctx.globalAlpha = pulse;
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

  // ---- Direct manipulation: shunt S slider ----
  let dragging = false;
  function clientXToSvgX(clientX) {
    const rect = boardSvg.getBoundingClientRect();
    if (!rect || rect.width <= 0) return SHUNT_TRACK.x0;
    return ((clientX - rect.left) / rect.width) * 960;
  }

  on(shuntKnob, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    shuntKnob.style.cursor = "grabbing";
    e.preventDefault?.();
    const nextS = shuntForX(clientXToSvgX(e.clientX));
    api.dispatch({ type: "set", key: "shuntResistanceS", value: nextS });
  });
  on(shuntKnob, "pointermove", (e) => {
    if (!dragging) return;
    const nextS = shuntForX(clientXToSvgX(e.clientX));
    api.dispatch({ type: "set", key: "shuntResistanceS", value: nextS });
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    shuntKnob.style.cursor = "grab";
    api.playSound("click");
  };
  on(shuntKnob, "pointerup", endDrag);
  on(shuntKnob, "pointercancel", endDrag);
  on(shuntKnob, "keydown", (e) => {
    const step = e.shiftKey ? 25 : 5;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault?.();
      api.dispatch({ type: "shunt-adjust", delta: step });
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault?.();
      api.dispatch({ type: "shunt-adjust", delta: -step });
    } else if (e.key === "Home") {
      e.preventDefault?.();
      api.dispatch({ type: "set", key: "shuntResistanceS", value: BOUNDS.shuntResistanceS.min });
    } else if (e.key === "End") {
      e.preventDefault?.();
      api.dispatch({ type: "set", key: "shuntResistanceS", value: BOUNDS.shuntResistanceS.max });
    }
  });

  let faultResetCleanup = null;
  function renderFaults(derived) {
    if (faultResetCleanup) {
      faultResetCleanup();
      faultResetCleanup = null;
    }
    faultHost.replaceChildren();
    if (!derived.faults.length) return;
    for (const fault of derived.faults) {
      faultHost.append(h("div", { class: "ghd-fault", "data-fault": fault.code },
        h("strong", { text: FAULT_TITLES[fault.code] || fault.code.toUpperCase() }),
        h("p", { text: `${fault.message} ${fault.hint}` })
      ));
    }
    const resetBtn = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const onReset = () => {
      api.dispatch({ type: "resetFaults" });
      api.playSound("click");
      api.showToast("Faults cleared — safe high resistance restored");
    };
    resetBtn.addEventListener("click", onReset);
    faultResetCleanup = () => resetBtn.removeEventListener("click", onReset);
    faultHost.append(resetBtn);
  }

  let prevFaultSig = "";
  function render(state, providedDerived) {
    const derived = providedDerived || evaluate(state);
    // Sync controls
    for (const [key, ref] of sliders.entries()) {
      const val = Number(state[key]);
      if (Number.isFinite(val)) {
        ref.input.value = String(val);
        ref.output.textContent = ref.format(val);
      }
    }
    for (const [key, input] of toggleRefs.entries()) {
      input.checked = Boolean(state[key]);
    }

    // Update SVG bench
    emfText.textContent = `${Number(state.emfV).toFixed(1)} V`;
    battLed.setAttribute("fill", state.k1Closed ? "var(--accent-success)" : "var(--border-strong)");
    rBoxText.textContent = `${Math.round(derived.effectiveR)} Ω`;
    rBoxStateText.textContent = derived.burnoutActive ? "OVERCURRENT!" : (derived.oddDeflection ? "ODD θ — TUNE R" : "SAFE (R ≫ G)");
    rBoxStateText.setAttribute("fill", derived.burnoutActive ? "var(--accent-fault)" : (derived.oddDeflection ? "var(--accent-amber)" : "var(--accent-success)"));

    const deg = angleForDiv(derived.deflectionDiv) + 90;
    galvNeedle.setAttribute("transform", `rotate(${deg.toFixed(2)} ${GALV.cx} ${GALV.cy})`);
    galvReadout.textContent = derived.pegged ? `PEGGED` : `${derived.deflectionDiv.toFixed(1)} div`;

    loupeG.setAttribute("data-loupe-value", derived.deflectionDiv.toFixed(1));
    loupeTrack.setAttribute("transform", `translate(${(LOUPE.cx - derived.deflectionDiv * LOUPE_PX_PER_DIV).toFixed(2)}, 0)`);
    loupeReadout.textContent = `θ = ${derived.deflectionDiv.toFixed(1)} div`;

    k1Bar.setAttribute("transform", state.k1Closed ? "rotate(0 112 374)" : "rotate(-28 112 374)");
    k1Status.textContent = state.k1Closed ? "CLOSED" : "OPEN";
    k1Status.setAttribute("fill", state.k1Closed ? "var(--accent-success)" : "var(--accent-amber)");
    k2Bar.setAttribute("transform", state.k2Closed ? "rotate(0 274 374)" : "rotate(-28 274 374)");
    k2Status.textContent = state.k2Closed ? "CLOSED" : "OPEN";
    k2Status.setAttribute("fill", state.k2Closed ? "var(--accent-success)" : "var(--accent-amber)");

    const sx = shuntXFor(state.shuntResistanceS);
    shuntFill.setAttribute("x2", sx.toFixed(2));
    shuntKnob.setAttribute("transform", `translate(${sx.toFixed(2)}, 0)`);
    shuntKnob.setAttribute("aria-valuenow", String(Math.round(state.shuntResistanceS)));
    shuntReadout.textContent = `S = ${Math.round(state.shuntResistanceS)} Ω`;
    halfBadge.textContent = derived.G_exp_ohm !== null
      ? `G_exp = ${derived.G_exp_ohm.toFixed(2)} Ω  ·  k = ${derived.k_uA_per_div?.toFixed(2) ?? "—"} µA/div`
      : "Ensure R > S";

    // Fault badge below wood base
    if (derived.faults.length) {
      const primaryFault = derived.faults[0];
      const stroke = primaryFault.code === "high_resistance_R_too_small_burnout" ? "var(--accent-fault)" : "var(--accent-amber)";
      faultBadgeBg.setAttribute("display", "block");
      faultBadgeBg.setAttribute("stroke", stroke);
      faultBadge.setAttribute("fill", stroke);
      faultBadge.textContent = FAULT_TITLES[primaryFault.code] || primaryFault.code;
    } else {
      faultBadgeBg.setAttribute("display", "none");
      faultBadge.textContent = "";
    }

    const sig = derived.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevFaultSig) {
      api.playSound("fault");
    }
    prevFaultSig = sig;

    // Mirror Sprint 3 electrical companions 1:1
    galvComp.render({ range: CONSTANTS.GALVANOMETER_RANGE_DIV.value, value: derived.deflectionDiv });
    const rv = Math.round(derived.effectiveR);
    rboxComp.render({
      hundreds: Math.floor(rv / 100) % 10,
      tens: Math.floor(rv / 10) % 10,
      units: rv % 10,
      tenths: 0
    });
    batteryComp.render({ voltage: Number(state.emfV), on: Boolean(state.k1Closed) });
    keyComp.render({ closed: Boolean(state.k1Closed) });
    wireComp.render({ label: state.k2Closed ? "K₁ + K₂ SHUNT ACTIVE" : "K₁ MAIN LOOP" });

    // Telemetry + status + faults
    telemetryRefs.get("theta").textContent = `${derived.deflectionDiv.toFixed(1)} div`;
    telemetryRefs.get("thetaHalf").textContent = `${derived.theta_half_div.toFixed(1)} div`;
    telemetryRefs.get("gExp").textContent = derived.G_exp_ohm !== null ? `${derived.G_exp_ohm.toFixed(2)} Ω` : "—";
    telemetryRefs.get("kVal").textContent = derived.k_uA_per_div !== null ? `${derived.k_uA_per_div.toFixed(2)} µA/div` : "—";
    telemetryRefs.get("iGalv").textContent = `${(derived.I_active_A * 1e6).toFixed(0)} µA`;
    telemetryRefs.get("errG").textContent = derived.percent_error_G !== null ? `${derived.percent_error_G.toFixed(2)}%` : "—";
    statusEl.textContent = derived.halfDeflectionLocked
      ? `HALF-DEFLECTION LOCKED · S = ${Math.round(state.shuntResistanceS)} Ω`
      : (state.k1Closed ? (state.k2Closed ? `SHUNT ACTIVE · Target θ/2 = ${derived.theta_half_div.toFixed(1)} div` : `INITIAL θ = ${derived.theta_initial_div.toFixed(1)} div`) : "KEY K₁ OPEN");

    renderFaults(derived);
    advisoryHost.replaceChildren();
    for (const msg of [...(derived.advisories || []), ...(derived.logBlockReason && !derived.canLog ? [derived.logBlockReason] : [])]) {
      advisoryHost.append(h("p", { class: "ghd-advisory", text: msg }));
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
      if (faultResetCleanup) {
        faultResetCleanup();
        faultResetCleanup = null;
      }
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
