import { BOUNDS, evaluate } from "./sim.js";
import {
  mountOpticalBench,
  mountConvexLens,
  mountConvexMirror,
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
  lens_mirror_gap_exceeds_image_distance: "LENS–MIRROR GAP EXCEEDS IMAGE DISTANCE (x_m ≥ x_i)"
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
.cml-lab { display: grid; gap: 16px; }
.cml-layout { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 16px; align-items: start; }
@media (max-width: 1080px) { .cml-layout { grid-template-columns: 1fr; } }
.cml-bench { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 14px; padding: 14px; display: grid; gap: 12px; min-width: 0; }
.cml-bench-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; }
.cml-bench-title { font-family: var(--font-mono); font-size: 12px; font-weight: 700; letter-spacing: 0.08em; color: var(--accent-primary); }
.cml-bench-hint { font-size: 11.5px; color: var(--text-muted); }
.cml-board { position: relative; width: 100%; max-width: 960px; margin: 0 auto; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-subtle); background: var(--bg-app); }
.cml-companions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; min-width: 0; }
@media (max-width: 720px) { .cml-companions { grid-template-columns: 1fr; } }
.cml-comp { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 10px; padding: 4px; min-width: 0; }
.cml-drawer { display: grid; gap: 12px; min-width: 0; }
.cml-section { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 12px; padding: 12px; display: grid; gap: 10px; }
.cml-section h3 { margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.09em; color: var(--text-muted); font-family: var(--font-mono); }
.cml-control { display: grid; gap: 4px; }
.cml-control-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text-secondary); }
.cml-control-head output { font-family: var(--font-mono); color: var(--accent-primary); font-weight: 600; }
.cml-control input[type="range"] { width: 100%; accent-color: var(--accent-primary); }
.cml-nudges { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.cml-nudges button { padding: 6px 4px; font-size: 11px; font-family: var(--font-mono); border-radius: 7px; border: 1px solid var(--border-strong); background: var(--bg-app); color: var(--text-primary); cursor: pointer; }
.cml-telemetry { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.cml-telemetry > div { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 8px; padding: 7px 8px; display: grid; gap: 2px; }
.cml-telemetry span { font-size: 10.5px; color: var(--text-muted); }
.cml-telemetry strong { font-family: var(--font-mono); font-size: 13px; color: var(--text-primary); }
.cml-status { font-family: var(--font-mono); font-size: 11.5px; padding: 8px 10px; border-radius: 9px; background: var(--bg-panel); border: 1px solid var(--border-subtle); color: var(--text-secondary); }
.cml-faults { display: grid; gap: 8px; }
.cml-fault { background: color-mix(in srgb, var(--accent-fault) 14%, var(--bg-app)); border: 1px solid var(--accent-fault); border-radius: 9px; padding: 9px 10px; display: grid; gap: 4px; }
.cml-fault strong { font-family: var(--font-mono); font-size: 10.5px; color: var(--text-primary); }
.cml-fault p { margin: 0; font-size: 11.5px; color: var(--text-secondary); line-height: 1.4; }
.cml-advisory { margin: 0; font-size: 11.5px; color: var(--text-secondary); background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 9px; padding: 8px 10px; line-height: 1.4; }
`;

const AXIS_Y = 250;
const LENS_X = 300;
const PX_PER_CM = 5.4;
const LOUPE = { cx: 812, cy: 128, r: 115, inner: 103 };
const mirrorXFor = (gapCm) => Math.max(LENS_X + 24, Math.min(640, LENS_X + gapCm * PX_PER_CM));
const gapCmForX = (x) => Math.max(BOUNDS.lensMirrorGapCm.min, Math.min(BOUNDS.lensMirrorGapCm.max, Math.round((x - LENS_X) / PX_PER_CM)));

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Convex mirror using convex lens ray diagram" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("CONVEX MIRROR VIA LENS · R = xᵢ − xₘ, f = R/2", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("line", { x1: 60, y1: 126, x2: 650, y2: 126, stroke: "var(--text-muted)", "stroke-width": 1.4 }),
    nsEl("path", { d: "M 290 56 Q 314 126 290 196 Q 266 126 290 56 Z", fill: "none", stroke: "var(--accent-primary)", "stroke-width": 3.5 }),
    nsEl("path", { d: "M 416 74 Q 392 126 416 178", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 4 }),
    nsEl("line", { x1: 560, y1: 96, x2: 560, y2: 156, stroke: "var(--accent-success)", "stroke-width": 2.5, "stroke-dasharray": "4 3" }),
    nsEl("polyline", { points: "120,86 290,86 406,112", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2 }),
    nsEl("line", { x1: 406, y1: 112, x2: 560, y2: 146, stroke: "var(--accent-success)", "stroke-width": 1.8, "stroke-dasharray": "4 3" }),
    nsText("Normal incidence at mirror → rays retrace path back to object pin", { x: 360, y: 222, fill: "var(--text-muted)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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

  const root = el("div", { class: "cml-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "cml-board", "data-bench-board": "convex-mirror-via-lens" });
  const cBench = h("div", { class: "cml-comp" });
  const cLens = h("div", { class: "cml-comp" });
  const cMirror = h("div", { class: "cml-comp" });
  const cPin = h("div", { class: "cml-comp" });
  const cRay = h("div", { class: "cml-comp" });
  const bench = h("section", { class: "cml-bench", "aria-label": "Convex mirror via convex lens bench" },
    h("div", { class: "cml-bench-head" },
      h("span", { class: "cml-bench-title", text: "CONVEX MIRROR VIA CONVEX LENS" }),
      h("span", { class: "cml-bench-hint", text: "Drag convex mirror ◂ ▸ · arrows ±1 cm · Shift ±5 cm · Home/End" })
    ),
    boardHost,
    h("div", { class: "cml-companions" }, cBench, cLens, cMirror, cPin, cRay)
  );

  const statusEl = h("div", { class: "cml-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "cml-faults", role: "alert" });
  const advisoryHost = h("div");
  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const fmt = (v) => `${Number(v).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    on(input, "input", () => { output.textContent = fmt(input.value); api.dispatch({ type: "set", key, value: Number(input.value) }); });
    on(input, "change", () => api.playSound("click"));
    sliders.set(key, { input, output, fmt });
    return h("label", { class: "cml-control" }, h("span", { class: "cml-control-head" }, h("span", { text: label }), output), input);
  }

  const controlsSection = h("section", { class: "cml-section" },
    h("h3", { text: "Live Controls" }),
    makeSlider({ key: "objectDistCm", label: "Object |u|", unit: "cm", min: 20, max: 50, step: 1, digits: 0 }),
    makeSlider({ key: "lensMirrorGapCm", label: "Mirror gap x_m", unit: "cm", min: 4, max: 40, step: 1, digits: 0 }),
    h("div", { class: "cml-nudges" }, ...[["−5", -5], ["−1", -1], ["+1", 1], ["+5", 5]].map(([l, d]) => el("button", { type: "button", onclick: () => { api.dispatch({ type: "mirror-adjust", delta: d }); api.playSound("click"); } }, l)))
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "cml-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "cml-telemetry" }, [["xm", "Mirror x_m"], ["xi", "Image x_i"], ["R", "Radius R"], ["f", "Focal len f"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "cml-layout" }, bench, h("aside", { class: "cml-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const benchComp = mountOpticalBench(cBench, { objectDistance: initial.objectDistCm, focalLength: 15 });
  const lensComp = mountConvexLens(cLens, { focalLength: 15, objectDistance: initial.objectDistCm, objectHeight: 4, showRays: true, showFocalMarkers: true });
  const mirrorComp = mountConvexMirror(cMirror, { focalLength: 10, objectDistance: Math.max(5, Math.abs(initD.radiusCm)), objectHeight: 4, showRays: true });
  const pinComp = mountOpticalPin(cPin, { positionCm: -initial.objectDistCm, heightCm: 6, isImagePin: false, parallaxOffsetPx: 0 });
  const rayComp = mountRayTracer2D(cRay, { angle: Math.min(60, Math.max(15, Math.round(initial.lensMirrorGapCm + 15))), refractiveIndex: 1.5, n1: 1.0, n2: 1.5 });

  // Build 960×560 SVG Bench
  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Convex mirror via convex lens 960 by 560 bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    nsEl("rect", { x: 52, y: 416, width: 620, height: 22, rx: 4, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsEl("rect", { x: 80, y: 438, width: 22, height: 32, fill: "var(--inst-bezel)" }),
    nsEl("rect", { x: 622, y: 438, width: 22, height: 32, fill: "var(--inst-bezel)" }),
    nsEl("line", { x1: 52, y1: AXIS_Y, x2: 672, y2: AXIS_Y, stroke: "var(--text-muted)", "stroke-width": 1.4, "stroke-dasharray": "5 4" }),
    // Rail ruler marker at Lens x=0
    nsEl("line", { x1: LENS_X, y1: 416, x2: LENS_X, y2: 423, stroke: "var(--accent-primary)", "stroke-width": 1.6 }),
    nsText("LENS (0)", { x: LENS_X, y: 434, fill: "var(--accent-primary)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Fixed Convex Lens at LENS_X
    nsEl("path", { d: `M ${LENS_X} 148 Q ${LENS_X + 30} ${AXIS_Y} ${LENS_X} 352 Q ${LENS_X - 30} ${AXIS_Y} ${LENS_X} 148 Z`, fill: "var(--accent-primary)", opacity: 0.22, stroke: "var(--accent-primary)", "stroke-width": 3.5 }),
    nsEl("line", { x1: LENS_X - 12, y1: 352, x2: LENS_X + 12, y2: 352, stroke: "var(--inst-brass)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsEl("line", { x1: LENS_X, y1: 352, x2: LENS_X, y2: 416, stroke: "var(--inst-brass)", "stroke-width": 4 }),
    nsEl("rect", { x: LENS_X - 10, y: 408, width: 20, height: 10, rx: 2, fill: "var(--inst-brass)" }),
    nsText("CONVEX LENS", { x: LENS_X, y: 136, fill: "var(--accent-primary)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  const objLine = nsEl("line", { y1: AXIS_Y, y2: AXIS_Y - 64, stroke: "var(--accent-amber)", "stroke-width": 4 });
  const objHead = nsEl("circle", { cy: AXIS_Y - 66, r: 6, fill: "var(--accent-amber)" });
  const objPost = nsEl("line", { y1: AXIS_Y, y2: 416, stroke: "var(--inst-brass)", "stroke-width": 2.4 });
  const objRider = nsEl("rect", { y: 408, width: 16, height: 10, rx: 2, fill: "var(--inst-brass)" });
  const objCap = nsText("O", { y: AXIS_Y - 80, fill: "var(--accent-amber)", "font-size": 11.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });

  const imgMarker = nsEl("line", { y1: AXIS_Y - 40, y2: AXIS_Y + 40, stroke: "var(--accent-success)", "stroke-width": 2.8, "stroke-dasharray": "4 3" });
  const imgTick = nsText("x_i", { y: 434, fill: "var(--accent-success)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const imgCap = nsText("I (lens)", { y: AXIS_Y + 54, fill: "var(--accent-success)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const rayTop = nsEl("polyline", { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2 });
  const rayExt = nsEl("line", { stroke: "var(--accent-success)", "stroke-width": 1.8, "stroke-dasharray": "4 3" });
  const rayAxis = nsEl("line", { stroke: "var(--accent-primary)", "stroke-width": 1.8, "stroke-dasharray": "4 3" });
  boardSvg.append(rayTop, rayExt, rayAxis, objPost, objRider, objLine, objHead, objCap, imgMarker, imgTick, imgCap);

  const mirrorHandle = nsEl("g", {
    "data-interactive-handle": "convex-mirror-slider", tabindex: "0", role: "slider",
    "aria-label": "Convex mirror position", "aria-valuemin": "4", "aria-valuemax": "40", "aria-valuenow": "10",
    "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("rect", { x: -24, y: 150, width: 48, height: 270, fill: "transparent" }),
    nsEl("path", { d: "M 14 166 Q -18 250 14 334", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 5, "stroke-linecap": "round" }),
    nsEl("line", { x1: 6, y1: 334, x2: 20, y2: 334, stroke: "var(--inst-brass)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsEl("line", { x1: 14, y1: 334, x2: 14, y2: 416, stroke: "var(--inst-brass)", "stroke-width": 3.5 }),
    nsEl("rect", { x: 4, y: 408, width: 20, height: 10, rx: 2, fill: "var(--inst-brass)" }),
    nsText("MIRROR", { x: 0, y: 154, fill: "var(--accent-amber)", "font-size": 9.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(mirrorHandle);

  // Cream r=115 optical loupe
  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "10.0" });
  const loupeVal = nsText("f = +10.0 cm", { x: LOUPE.cx, y: 140, fill: "var(--inst-ink)", "font-size": 18, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("R = 20.0 cm", { x: LOUPE.cx, y: 168, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeScaleG = nsEl("g", {});
  loupeScaleG.append(
    nsEl("line", { x1: LOUPE.cx - 68, y1: 196, x2: LOUPE.cx + 68, y2: 196, stroke: "var(--inst-ink)", "stroke-width": 1.4 }),
    nsEl("path", { d: `M ${LOUPE.cx - 24} 178 Q ${LOUPE.cx - 38} 196 ${LOUPE.cx - 24} 214`, fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2.4 }),
    nsEl("line", { x1: LOUPE.cx, y1: 184, x2: LOUPE.cx, y2: 208, stroke: "var(--accent-fault)", "stroke-width": 1.4 })
  );
  for (let i = -4; i <= 4; i += 1) {
    const tx = LOUPE.cx + i * 14;
    const major = i % 2 === 0;
    loupeScaleG.append(nsEl("line", { x1: tx, y1: 196, x2: tx, y2: major ? 208 : 203, stroke: "var(--inst-ink)", "stroke-width": major ? 1.5 : 1 }));
  }
  loupeScaleG.append(
    nsEl("circle", { cx: LOUPE.cx + 28, cy: 196, r: 3, fill: "var(--accent-primary)" }),
    nsEl("circle", { cx: LOUPE.cx + 56, cy: 196, r: 3, fill: "var(--accent-success)" })
  );
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("MIRROR FOCAL", { x: LOUPE.cx, y: 78, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 1.0, opacity: 0.85 }),
    nsText("×2.0 LOUPE", { x: LOUPE.cx, y: 94, fill: "var(--inst-ink)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.72 }),
    loupeVal, loupeSub, loupeScaleG
  );
  boardSvg.append(loupeG);

  const cardVal = nsText("R = 20.0 cm", { x: 812, y: 392, fill: "var(--accent-success)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const cardSub = nsText("x_i = 30.0 · x_m = 10.0", { x: 812, y: 422, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 702, y: 332, width: 220, height: 138, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsText("CURVATURE READOUT", { x: 812, y: 356, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    cardVal, cardSub
  );

  const faultBadgeBg = nsEl("rect", { x: 150, y: 523, width: 660, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-fault)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated retracing light pulses and fault indicators");
  const svgHost = document.createElement("div"); svgHost.style.cssText = "position:relative;z-index:1;";
  svgHost.append(boardSvg); boardHost.append(canvas, svgHost);

  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    const scale = Math.min(width / 960, height / 560);
    ctx.save(); ctx.translate((width - 960 * scale) / 2, (height - 560 * scale) / 2); ctx.scale(scale, scale);
    ctx.beginPath(); ctx.rect(0, 0, 960, 560); ctx.clip();
    const state = api.getState(); const d = evaluate(state); const t = (elapsed || 0) / 1000;
    const ox = Math.max(76, LENS_X - state.objectDistCm * 4.2);
    const mx = mirrorXFor(state.lensMirrorGapCm);
    const ix = Math.min(656, LENS_X + d.xImageCm * PX_PER_CM);
    const hitY = AXIS_Y - 64 + Math.min(54, ((mx - LENS_X) / Math.max(10, ix - LENS_X)) * 64);
    const amber = getCssVar("--accent-amber", ""); const faultCol = getCssVar("--accent-fault", "");
    const u = (t * 0.9) % 1;
    // Track exact two-segment SVG rayTop polyline: (ox, AXIS_Y-64) -> (LENS_X, AXIS_Y-64) -> (mx, hitY)
    const seg1 = Math.max(1, LENS_X - ox);
    const seg2 = Math.hypot(mx - LENS_X, hitY - (AXIS_Y - 64));
    const dist = u * (seg1 + seg2);
    let px; let py;
    if (dist <= seg1) {
      px = ox + dist;
      py = AXIS_Y - 64;
    } else {
      const f = seg2 > 1e-6 ? (dist - seg1) / seg2 : 0;
      px = LENS_X + (mx - LENS_X) * f;
      py = (AXIS_Y - 64) + (hitY - (AXIS_Y - 64)) * f;
    }
    ctx.fillStyle = d.faults.length ? faultCol : amber; ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.arc(px, py, 4.2, 0, Math.PI * 2); ctx.fill();
    if (d.faults.some((f) => f.code === "lens_mirror_gap_exceeds_image_distance")) {
      ctx.strokeStyle = faultCol; ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 8); ctx.lineWidth = 3.2;
      ctx.strokeRect(mx - 26, 158, 52, 184);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : LENS_X + 60; };
  on(mirrorHandle, "pointerdown", (e) => { if (e.button !== undefined && e.button !== 0) return; dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } e.preventDefault?.(); api.dispatch({ type: "set", key: "lensMirrorGapCm", value: gapCmForX(svgX(e.clientX)) }); });
  on(mirrorHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "lensMirrorGapCm", value: gapCmForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound("click"); };
  on(mirrorHandle, "pointerup", endDrag); on(mirrorHandle, "pointercancel", endDrag);
  on(mirrorHandle, "keydown", (e) => {
    const s = e.shiftKey ? 5 : 1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "mirror-adjust", delta: s }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "mirror-adjust", delta: -s }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "lensMirrorGapCm", value: BOUNDS.lensMirrorGapCm.min }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "lensMirrorGapCm", value: BOUNDS.lensMirrorGapCm.max }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "cml-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound("click"); api.showToast("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, r] of sliders.entries()) { r.input.value = String(state[k]); r.output.textContent = r.fmt(state[k]); }
    const ox = Math.max(76, LENS_X - state.objectDistCm * 4.2);
    const mx = mirrorXFor(state.lensMirrorGapCm);
    const ix = Math.min(656, LENS_X + d.xImageCm * PX_PER_CM);
    objLine.setAttribute("x1", ox.toFixed(1)); objLine.setAttribute("x2", ox.toFixed(1));
    objHead.setAttribute("cx", ox.toFixed(1)); objPost.setAttribute("x1", ox.toFixed(1)); objPost.setAttribute("x2", ox.toFixed(1));
    objRider.setAttribute("x", (ox - 8).toFixed(1)); objCap.setAttribute("x", ox.toFixed(1));
    mirrorHandle.setAttribute("transform", `translate(${mx.toFixed(1)}, 0)`);
    mirrorHandle.setAttribute("aria-valuenow", String(state.lensMirrorGapCm));
    imgMarker.setAttribute("x1", ix.toFixed(1)); imgMarker.setAttribute("x2", ix.toFixed(1));
    imgTick.setAttribute("x", ix.toFixed(1)); imgCap.setAttribute("x", ix.toFixed(1));
    const hitY = AXIS_Y - 64 + Math.min(54, ((mx - LENS_X) / Math.max(10, ix - LENS_X)) * 64);
    rayTop.setAttribute("points", `${ox.toFixed(1)},${AXIS_Y - 64} ${LENS_X},${AXIS_Y - 64} ${mx.toFixed(1)},${hitY.toFixed(1)}`);
    rayExt.setAttribute("x1", mx.toFixed(1)); rayExt.setAttribute("y1", hitY.toFixed(1)); rayExt.setAttribute("x2", ix.toFixed(1)); rayExt.setAttribute("y2", String(AXIS_Y));
    rayAxis.setAttribute("x1", ox.toFixed(1)); rayAxis.setAttribute("y1", String(AXIS_Y - 64)); rayAxis.setAttribute("x2", ix.toFixed(1)); rayAxis.setAttribute("y2", String(AXIS_Y));

    const bad = d.faults.length > 0;
    loupeVal.textContent = bad ? "R ≤ 0 (FAULT)" : `f = +${d.focalLengthCm.toFixed(1)} cm`;
    loupeSub.textContent = `R = ${d.radiusCm.toFixed(1)} cm`;
    loupeG.setAttribute("data-loupe-value", d.focalLengthCm.toFixed(1));
    cardVal.textContent = `R = ${d.radiusCm.toFixed(1)} cm`;
    cardVal.setAttribute("fill", bad ? "var(--accent-fault)" : "var(--accent-success)");
    cardSub.textContent = `x_i = ${d.xImageCm.toFixed(1)} · x_m = ${d.xMirrorCm.toFixed(1)}`;
    if (bad) {
      faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code;
    } else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }

    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound("fault");
    prevSig = sig;

    benchComp.render({ objectDistance: state.objectDistCm, focalLength: 15 });
    lensComp.render({ focalLength: 15, objectDistance: state.objectDistCm, objectHeight: 4, showRays: true, showFocalMarkers: true });
    mirrorComp.render({ focalLength: 10, objectDistance: Math.max(5, Math.abs(d.radiusCm)), objectHeight: 4, showRays: true });
    pinComp.render({ positionCm: -state.objectDistCm, heightCm: 6, isImagePin: false, parallaxOffsetPx: 0 });
    rayComp.render({ angle: Math.min(60, Math.max(15, Math.round(state.lensMirrorGapCm + 15))), refractiveIndex: 1.5, n1: 1.0, n2: 1.5 });

    tel.get("xm").textContent = `${d.xMirrorCm.toFixed(1)} cm`;
    tel.get("xi").textContent = `${d.xImageCm.toFixed(1)} cm`;
    tel.get("R").textContent = `${d.radiusCm.toFixed(1)} cm`;
    tel.get("f").textContent = bad ? "Invalid" : `+${d.focalLengthCm.toFixed(2)} cm`;
    statusEl.textContent = bad ? "FAULT: x_mirror ≥ x_image" : `R = ${d.radiusCm.toFixed(1)} cm · f = +${d.focalLengthCm.toFixed(1)} cm`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "cml-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { benchComp.resize?.(); lensComp.resize?.(); mirrorComp.resize?.(); pinComp.resize?.(); rayComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      benchComp.destroy?.(); lensComp.destroy?.(); mirrorComp.destroy?.(); pinComp.destroy?.(); rayComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
