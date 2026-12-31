import { BOUNDS, evaluate } from "./sim.js";
import {
  mountOpticalBench,
  mountConvexLens,
  mountConcaveLens,
  mountOpticalPin,
  mountRayTracer2D
} from "../../../instruments/optics/instruments.js";
import {
  prepareCanvasFrame,
  withCanvasLifecycle,
  observeCanvasResize
} from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
function getCssVar(name, fallback = "") {
  try { const v = getComputedStyle(document.documentElement).getPropertyValue(name); return v ? v.trim() || fallback : fallback; } catch { return fallback; }
}
const FAULT_TITLES = {
  virtual_object_distance_exceeds_f_concave: "VIRTUAL OBJECT u ≥ |f_concave| — DIVERGING BEAM"
};

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = v;
    else if (k === "checked") node.checked = Boolean(v);
    else if (k === "value") node.value = v;
    else if (k.startsWith("on") && typeof v === "function") {
      const t = k.slice(2).toLowerCase();
      node.addEventListener(t, v);
      if (typeof h._onAdd === "function") h._onAdd(node, t, v);
    } else node.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of children.flat()) {
    if (c === undefined || c === null || c === false) continue;
    node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return node;
}
function nsEl(tag, attrs = {}, ...children) {
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) n.setAttribute(k, String(v));
  for (const c of children.flat()) if (c !== undefined && c !== null) n.append(c);
  return n;
}
function nsText(txt, attrs) { const n = nsEl("text", attrs); n.textContent = String(txt); return n; }

const STYLE_TEXT = `
.clv-lab { display: grid; gap: 16px; }
.clv-layout { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 16px; align-items: start; }
@media (max-width: 1080px) { .clv-layout { grid-template-columns: 1fr; } }
.clv-bench { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 14px; padding: 14px; display: grid; gap: 12px; min-width: 0; }
.clv-bench-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; }
.clv-bench-title { font-family: var(--font-mono); font-size: 12px; font-weight: 700; letter-spacing: 0.08em; color: var(--accent-primary); }
.clv-bench-hint { font-size: 11.5px; color: var(--text-muted); }
.clv-board { position: relative; width: 100%; max-width: 960px; margin: 0 auto; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-subtle); background: var(--bg-app); }
.clv-companions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; min-width: 0; }
@media (max-width: 720px) { .clv-companions { grid-template-columns: 1fr; } }
.clv-comp { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 10px; padding: 4px; min-width: 0; }
.clv-drawer { display: grid; gap: 12px; min-width: 0; }
.clv-section { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 12px; padding: 12px; display: grid; gap: 10px; }
.clv-section h3 { margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.09em; color: var(--text-muted); font-family: var(--font-mono); }
.clv-control { display: grid; gap: 4px; }
.clv-control-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text-secondary); }
.clv-control-head output { font-family: var(--font-mono); color: var(--accent-primary); font-weight: 600; }
.clv-control input[type="range"] { width: 100%; accent-color: var(--accent-primary); }
.clv-nudges { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.clv-nudges button { padding: 6px 4px; font-size: 11px; font-family: var(--font-mono); border-radius: 7px; border: 1px solid var(--border-strong); background: var(--bg-app); color: var(--text-primary); cursor: pointer; }
.clv-telemetry { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.clv-telemetry > div { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 8px; padding: 7px 8px; display: grid; gap: 2px; }
.clv-telemetry span { font-size: 10.5px; color: var(--text-muted); }
.clv-telemetry strong { font-family: var(--font-mono); font-size: 13px; color: var(--text-primary); }
.clv-status { font-family: var(--font-mono); font-size: 11.5px; padding: 8px 10px; border-radius: 9px; background: var(--bg-panel); border: 1px solid var(--border-subtle); color: var(--text-secondary); }
.clv-faults { display: grid; gap: 8px; }
.clv-fault { background: color-mix(in srgb, var(--accent-fault) 14%, var(--bg-app)); border: 1px solid var(--accent-fault); border-radius: 9px; padding: 9px 10px; display: grid; gap: 4px; }
.clv-fault strong { font-family: var(--font-mono); font-size: 10.5px; color: var(--text-primary); }
.clv-fault p { margin: 0; font-size: 11.5px; color: var(--text-secondary); line-height: 1.4; }
.clv-advisory { margin: 0; font-size: 11.5px; color: var(--text-secondary); background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 9px; padding: 8px 10px; line-height: 1.4; }
`;

const AXIS_Y = 250;
const L1_X = 210;
const PX_PER_CM = 7.2;
const LOUPE = { cx: 812, cy: 128, r: 115, inner: 103 };
const l2XFor = (sepCm) => Math.max(L1_X + 36, Math.min(480, L1_X + sepCm * PX_PER_CM));
const sepCmForX = (x) => Math.max(BOUNDS.lensSepCm.min, Math.min(BOUNDS.lensSepCm.max, Math.round((x - L1_X) / PX_PER_CM)));

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Concave lens via convex lens ray diagram" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("CONCAVE LENS VIA CONVEX LENS · 1/f = 1/v − 1/u", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("line", { x1: 60, y1: 126, x2: 660, y2: 126, stroke: "var(--text-muted)", "stroke-width": 1.4 }),
    nsEl("path", { d: "M 220 58 Q 242 126 220 194 Q 198 126 220 58 Z", fill: "none", stroke: "var(--accent-primary)", "stroke-width": 3.5 }),
    nsEl("path", { d: "M 356 66 Q 372 126 356 186 L 384 186 Q 368 126 384 66 Z", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 3 }),
    nsEl("line", { x1: 470, y1: 96, x2: 470, y2: 156, stroke: "var(--accent-amber)", "stroke-width": 2.4, "stroke-dasharray": "4 3" }),
    nsEl("line", { x1: 590, y1: 86, x2: 590, y2: 166, stroke: "var(--accent-success)", "stroke-width": 3 }),
    nsText("Virtual object I₁ (u > 0) shifted outward to real image I₂ (v > u)", { x: 360, y: 222, fill: "var(--text-muted)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  return root;
}

export function mount(container, api) {
  const listeners = [];
  const on = (t, type, fn) => { t.addEventListener(type, fn); listeners.push([t, type, fn]); };
  const el = (tag, attrs, ...children) => {
    const prev = h._onAdd; h._onAdd = (node, type, fn) => listeners.push([node, type, fn]);
    try { return h(tag, attrs, ...children); } finally { h._onAdd = prev; }
  };

  const root = el("div", { class: "clv-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "clv-board", "data-bench-board": "concave-lens-via-lens" });
  const cBench = h("div", { class: "clv-comp" });
  const cConv = h("div", { class: "clv-comp" });
  const cConc = h("div", { class: "clv-comp" });
  const cPin = h("div", { class: "clv-comp" });
  const cRay = h("div", { class: "clv-comp" });
  const bench = h("section", { class: "clv-bench", "aria-label": "Concave lens via convex lens bench" },
    h("div", { class: "clv-bench-head" },
      h("span", { class: "clv-bench-title", text: "CONCAVE LENS VIA CONVEX LENS" }),
      h("span", { class: "clv-bench-hint", text: "Drag concave lens L₂ ◂ ▸ · arrows ±1 cm · Shift ±5 cm · Home/End" })
    ),
    boardHost,
    h("div", { class: "clv-companions" }, cBench, cConv, cConc, cPin, cRay)
  );

  const statusEl = h("div", { class: "clv-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "clv-faults", role: "alert" });
  const advisoryHost = h("div");
  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const fmt = (v) => `${Number(v).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    on(input, "input", () => { output.textContent = fmt(input.value); api.dispatch({ type: "set", key, value: Number(input.value) }); });
    on(input, "change", () => api.playSound("click"));
    sliders.set(key, { input, output, fmt });
    return h("label", { class: "clv-control" }, h("span", { class: "clv-control-head" }, h("span", { text: label }), output), input);
  }

  const controlsSection = h("section", { class: "clv-section" },
    h("h3", { text: "Live Controls" }),
    makeSlider({ key: "firstImagePosCm", label: "First image x_i1", unit: "cm", min: 22, max: 45, step: 1, digits: 0 }),
    makeSlider({ key: "lensSepCm", label: "Lens separation x_L2", unit: "cm", min: 5, max: 28, step: 1, digits: 0 }),
    h("div", { class: "clv-nudges" }, ...[["−5", -5], ["−1", -1], ["+1", 1], ["+5", 5]].map(([l, d]) => el("button", { type: "button", onclick: () => { api.dispatch({ type: "lens-adjust", delta: d }); api.playSound("click"); } }, l)))
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "clv-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "clv-telemetry" }, [["u", "Virtual u"], ["v", "Final v"], ["f", "Concave f_c"], ["sep", "Sep x_L2"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "clv-layout" }, bench, h("aside", { class: "clv-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const benchComp = mountOpticalBench(cBench, { objectDistance: 30, focalLength: 15 });
  const convComp = mountConvexLens(cConv, { focalLength: 15, objectDistance: 30, objectHeight: 4, showRays: true, showFocalMarkers: true });
  const concComp = mountConcaveLens(cConc, { focalLength: -20, objectDistance: Math.max(5, Math.abs(initD.uVirtualCm)), objectHeight: 4, showRays: true });
  const pinComp = mountOpticalPin(cPin, { positionCm: Math.min(40, Math.max(-40, initD.firstImagePosCm)), heightCm: 6, isImagePin: true, parallaxOffsetPx: 0 });
  const rayComp = mountRayTracer2D(cRay, { angle: Math.min(60, Math.max(15, Math.round(initial.lensSepCm + 10))), refractiveIndex: 1.5, n1: 1.0, n2: 1.5 });

  // Build 960×560 SVG Bench
  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Concave lens via convex lens 960 by 560 bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    nsEl("rect", { x: 52, y: 416, width: 620, height: 22, rx: 4, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsEl("rect", { x: 80, y: 438, width: 22, height: 32, fill: "var(--inst-bezel)" }),
    nsEl("rect", { x: 622, y: 438, width: 22, height: 32, fill: "var(--inst-bezel)" }),
    nsEl("line", { x1: 52, y1: AXIS_Y, x2: 672, y2: AXIS_Y, stroke: "var(--text-muted)", "stroke-width": 1.4, "stroke-dasharray": "5 4" }),
    // Fixed Auxiliary Convex Lens L1
    nsEl("path", { d: `M ${L1_X} 148 Q ${L1_X + 28} ${AXIS_Y} ${L1_X} 352 Q ${L1_X - 28} ${AXIS_Y} ${L1_X} 148 Z`, fill: "var(--accent-primary)", opacity: 0.22, stroke: "var(--accent-primary)", "stroke-width": 3.5 }),
    nsEl("line", { x1: L1_X - 12, y1: 352, x2: L1_X + 12, y2: 352, stroke: "var(--inst-brass)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsEl("line", { x1: L1_X, y1: 352, x2: L1_X, y2: 416, stroke: "var(--inst-brass)", "stroke-width": 4 }),
    nsEl("rect", { x: L1_X - 10, y: 408, width: 20, height: 10, rx: 2, fill: "var(--inst-brass)" }),
    nsText("L₁ (CONVEX)", { x: L1_X, y: 136, fill: "var(--accent-primary)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("L₁ (0)", { x: L1_X, y: 434, fill: "var(--accent-primary)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  const i1Line = nsEl("line", { y1: AXIS_Y - 40, y2: AXIS_Y + 40, stroke: "var(--accent-amber)", "stroke-width": 2.4, "stroke-dasharray": "4 3" });
  const i1Cap = nsText("I₁ (virt)", { y: AXIS_Y - 48, fill: "var(--accent-amber)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const i1Tick = nsText("x_i1", { y: 434, fill: "var(--accent-amber)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const i2Line = nsEl("line", { y1: AXIS_Y, y2: AXIS_Y + 56, stroke: "var(--accent-success)", "stroke-width": 3.5 });
  const i2Cap = nsText("I₂ (real)", { y: AXIS_Y + 72, fill: "var(--accent-success)", "font-size": 9.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const rayIn = nsEl("polyline", { fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2 });
  const rayOut = nsEl("line", { stroke: "var(--accent-success)", "stroke-width": 2.2 });
  const rayVirt = nsEl("line", { stroke: "var(--accent-amber)", "stroke-width": 1.6, "stroke-dasharray": "4 3" });
  boardSvg.append(rayIn, rayVirt, rayOut, i1Line, i1Cap, i1Tick, i2Line, i2Cap);

  // Draggable Concave Lens L2
  const l2Handle = nsEl("g", {
    "data-interactive-handle": "concave-lens-slider", tabindex: "0", role: "slider",
    "aria-label": "Concave lens position", "aria-valuemin": "5", "aria-valuemax": "28", "aria-valuenow": "20",
    "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("rect", { x: -24, y: 148, width: 48, height: 270, fill: "transparent" }),
    nsEl("path", { d: "M -14 156 Q 0 250 -14 344 L 14 344 Q 0 250 14 156 Z", fill: "var(--accent-amber)", opacity: 0.22, stroke: "var(--accent-amber)", "stroke-width": 3 }),
    nsEl("line", { x1: -12, y1: 344, x2: 12, y2: 344, stroke: "var(--inst-brass)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsEl("line", { x1: 0, y1: 344, x2: 0, y2: 416, stroke: "var(--inst-brass)", "stroke-width": 3.5 }),
    nsEl("rect", { x: -10, y: 408, width: 20, height: 10, rx: 2, fill: "var(--inst-brass)" }),
    nsText("L₂ (CONCAVE)", { x: 0, y: 142, fill: "var(--accent-amber)", "font-size": 9.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(l2Handle);

  // Cream r=115 optical loupe
  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "-20.0" });
  const loupeVal = nsText("f = −20.0 cm", { x: LOUPE.cx, y: 140, fill: "var(--inst-ink)", "font-size": 18, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("u=+10 · v=+20", { x: LOUPE.cx, y: 168, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeScaleG = nsEl("g", {});
  loupeScaleG.append(
    nsEl("line", { x1: LOUPE.cx - 68, y1: 196, x2: LOUPE.cx + 68, y2: 196, stroke: "var(--inst-ink)", "stroke-width": 1.4 }),
    nsEl("path", { d: `M ${LOUPE.cx - 10} 178 Q ${LOUPE.cx} 196 ${LOUPE.cx - 10} 214 L ${LOUPE.cx + 10} 214 Q ${LOUPE.cx} 196 ${LOUPE.cx + 10} 178 Z`, fill: "var(--accent-amber)", opacity: 0.25, stroke: "var(--accent-amber)", "stroke-width": 2 }),
    nsEl("line", { x1: LOUPE.cx, y1: 176, x2: LOUPE.cx, y2: 216, stroke: "var(--accent-fault)", "stroke-width": 1.2 })
  );
  for (let i = -4; i <= 4; i += 1) {
    const tx = LOUPE.cx + i * 14;
    const major = i % 2 === 0;
    loupeScaleG.append(nsEl("line", { x1: tx, y1: 196, x2: tx, y2: major ? 208 : 203, stroke: "var(--inst-ink)", "stroke-width": major ? 1.5 : 1 }));
  }
  loupeScaleG.append(
    nsEl("circle", { cx: LOUPE.cx - 28, cy: 196, r: 3, fill: "var(--accent-amber)" }),
    nsEl("circle", { cx: LOUPE.cx + 28, cy: 196, r: 3, fill: "var(--accent-success)" })
  );
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("CONCAVE FOCAL", { x: LOUPE.cx, y: 78, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 1.0, opacity: 0.85 }),
    nsText("×2.0 LOUPE", { x: LOUPE.cx, y: 94, fill: "var(--inst-ink)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.72 }),
    loupeVal, loupeSub, loupeScaleG
  );
  boardSvg.append(loupeG);

  const cardVal = nsText("v = +20.0 cm", { x: 812, y: 392, fill: "var(--accent-success)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const cardSub = nsText("REAL IMAGE · u = +10.0 cm", { x: 812, y: 422, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 702, y: 332, width: 220, height: 138, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsText("FINAL IMAGE I₂", { x: 812, y: 356, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    cardVal, cardSub
  );

  const faultBadgeBg = nsEl("rect", { x: 150, y: 523, width: 660, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-fault)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated beam pulses and fault indicators");
  const svgHost = document.createElement("div"); svgHost.style.cssText = "position:relative;z-index:1;";
  svgHost.append(boardSvg); boardHost.append(canvas, svgHost);

  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    const scale = Math.min(width / 960, height / 560);
    ctx.save(); ctx.translate((width - 960 * scale) / 2, (height - 560 * scale) / 2); ctx.scale(scale, scale);
    ctx.beginPath(); ctx.rect(0, 0, 960, 560); ctx.clip();
    const state = api.getState(); const d = evaluate(state); const t = (elapsed || 0) / 1000;
    const lx = l2XFor(state.lensSepCm);
    const amber = getCssVar("--accent-amber", ""); const faultCol = getCssVar("--accent-fault", "");
    const u = (t * 0.9) % 1;
    const px = 80 + (lx + 150 - 80) * u;
    const py = AXIS_Y - 56 + (px > L1_X ? ((px - L1_X) / 240) * 56 : 0);
    ctx.fillStyle = d.isDiverging ? faultCol : amber; ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.arc(px, py, 4.2, 0, Math.PI * 2); ctx.fill();
    if (d.faults.some((f) => f.code === "virtual_object_distance_exceeds_f_concave")) {
      ctx.strokeStyle = faultCol; ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 8); ctx.lineWidth = 3.2;
      ctx.strokeRect(lx - 26, 150, 52, 200);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : L1_X + 120; };
  on(l2Handle, "pointerdown", (e) => { if (e.button !== undefined && e.button !== 0) return; dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } e.preventDefault?.(); api.dispatch({ type: "set", key: "lensSepCm", value: sepCmForX(svgX(e.clientX)) }); });
  on(l2Handle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "lensSepCm", value: sepCmForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound("click"); };
  on(l2Handle, "pointerup", endDrag); on(l2Handle, "pointercancel", endDrag);
  on(l2Handle, "keydown", (e) => {
    const s = e.shiftKey ? 5 : 1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "lens-adjust", delta: s }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "lens-adjust", delta: -s }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "lensSepCm", value: BOUNDS.lensSepCm.min }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "lensSepCm", value: BOUNDS.lensSepCm.max }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "clv-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound("click"); api.showToast("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, r] of sliders.entries()) { r.input.value = String(state[k]); r.output.textContent = r.fmt(state[k]); }
    const lx = l2XFor(state.lensSepCm);
    const i1x = Math.min(640, L1_X + state.firstImagePosCm * PX_PER_CM);
    const i2x = d.isDiverging ? 656 : Math.min(656, lx + Math.max(40, d.vImageCm * 4.5));
    l2Handle.setAttribute("transform", `translate(${lx.toFixed(1)}, 0)`);
    l2Handle.setAttribute("aria-valuenow", String(state.lensSepCm));
    i1Line.setAttribute("x1", i1x.toFixed(1)); i1Line.setAttribute("x2", i1x.toFixed(1));
    i1Cap.setAttribute("x", i1x.toFixed(1)); i1Tick.setAttribute("x", i1x.toFixed(1));
    i2Line.setAttribute("x1", i2x.toFixed(1)); i2Line.setAttribute("x2", i2x.toFixed(1));
    i2Line.setAttribute("stroke", d.isDiverging ? "var(--accent-fault)" : "var(--accent-success)");
    i2Line.setAttribute("stroke-dasharray", d.isDiverging ? "5 4" : "none");
    i2Cap.setAttribute("x", i2x.toFixed(1)); i2Cap.textContent = d.isDiverging ? "DIVERGES" : "I₂ (real)";
    i2Cap.setAttribute("fill", d.isDiverging ? "var(--accent-fault)" : "var(--accent-success)");

    const hitY = AXIS_Y - 56 + ((lx - L1_X) / Math.max(20, i1x - L1_X)) * 56;
    rayIn.setAttribute("points", `80,${AXIS_Y - 56} ${L1_X},${AXIS_Y - 56} ${lx.toFixed(1)},${hitY.toFixed(1)}`);
    rayVirt.setAttribute("x1", lx.toFixed(1)); rayVirt.setAttribute("y1", hitY.toFixed(1)); rayVirt.setAttribute("x2", i1x.toFixed(1)); rayVirt.setAttribute("y2", String(AXIS_Y));
    rayOut.setAttribute("x1", lx.toFixed(1)); rayOut.setAttribute("y1", hitY.toFixed(1));
    rayOut.setAttribute("x2", i2x.toFixed(1)); rayOut.setAttribute("y2", (d.isDiverging ? AXIS_Y - 62 : AXIS_Y).toFixed(1));
    rayOut.setAttribute("stroke", d.isDiverging ? "var(--accent-fault)" : "var(--accent-success)");

    const bad = d.faults.length > 0;
    loupeVal.textContent = bad ? "DIVERGING" : `f = ${d.fConcaveCm.toFixed(1)} cm`;
    loupeSub.textContent = `u=${d.uVirtualCm >= 0 ? "+" : ""}${d.uVirtualCm.toFixed(0)} · v=${bad ? "virt" : `+${d.vImageCm.toFixed(0)}`}`;
    loupeG.setAttribute("data-loupe-value", d.fConcaveCm.toFixed(1));
    cardVal.textContent = bad ? "DIVERGING" : `v = +${d.vImageCm.toFixed(1)} cm`;
    cardVal.setAttribute("fill", bad ? "var(--accent-fault)" : "var(--accent-success)");
    cardSub.textContent = `u = ${d.uVirtualCm >= 0 ? "+" : ""}${d.uVirtualCm.toFixed(1)} · x_L2 = ${state.lensSepCm}`;
    if (bad) {
      faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code;
    } else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }

    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound("fault");
    prevSig = sig;

    benchComp.render({ objectDistance: 30, focalLength: 15 });
    convComp.render({ focalLength: 15, objectDistance: 30, objectHeight: 4, showRays: true, showFocalMarkers: true });
    concComp.render({ focalLength: -20, objectDistance: Math.max(5, Math.abs(d.uVirtualCm)), objectHeight: 4, showRays: true });
    pinComp.render({ positionCm: Math.min(40, Math.max(-40, d.firstImagePosCm)), heightCm: 6, isImagePin: true, parallaxOffsetPx: 0 });
    rayComp.render({ angle: Math.min(60, Math.max(15, Math.round(state.lensSepCm + 10))), refractiveIndex: 1.5, n1: 1.0, n2: 1.5 });

    tel.get("u").textContent = `${d.uVirtualCm >= 0 ? "+" : ""}${d.uVirtualCm.toFixed(1)} cm`;
    tel.get("v").textContent = bad ? "Diverging" : `+${d.vImageCm.toFixed(1)} cm`;
    tel.get("f").textContent = `${d.fConcaveCm.toFixed(2)} cm`;
    tel.get("sep").textContent = `${state.lensSepCm.toFixed(1)} cm`;
    statusEl.textContent = bad ? "FAULT: u ≥ |f_concave| (diverging)" : `u=+${d.uVirtualCm.toFixed(0)} · v=+${d.vImageCm.toFixed(1)} cm · f_c=${d.fConcaveCm.toFixed(1)} cm`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "clv-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { benchComp.resize?.(); convComp.resize?.(); concComp.resize?.(); pinComp.resize?.(); rayComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      benchComp.destroy?.(); convComp.destroy?.(); concComp.destroy?.(); pinComp.destroy?.(); rayComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
