import { BOUNDS, evaluate } from "./sim.js";
import {
  mountOpticalBench,
  mountConvexLens,
  mountOpticalPin,
  mountScreen,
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
  sign_convention_error_positive_u: "SIGN CONVENTION ERROR — POSITIVE u USED",
  pin_height_off_principal_axis: "OBJECT PIN OFF PRINCIPAL AXIS"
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
.cvl-lab { display: grid; gap: 16px; }
.cvl-layout { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 16px; align-items: start; }
@media (max-width: 1080px) { .cvl-layout { grid-template-columns: 1fr; } }
.cvl-bench { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 14px; padding: 14px; display: grid; gap: 12px; min-width: 0; }
.cvl-bench-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; }
.cvl-bench-title { font-family: var(--font-mono); font-size: 12px; font-weight: 700; letter-spacing: 0.08em; color: var(--accent-primary); }
.cvl-bench-hint { font-size: 11.5px; color: var(--text-muted); }
.cvl-board { position: relative; width: 100%; max-width: 960px; margin: 0 auto; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-subtle); background: var(--bg-app); }
.cvl-companions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; min-width: 0; }
@media (max-width: 720px) { .cvl-companions { grid-template-columns: 1fr; } }
.cvl-comp { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 10px; padding: 4px; min-width: 0; }
.cvl-drawer { display: grid; gap: 12px; min-width: 0; }
.cvl-section { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 12px; padding: 12px; display: grid; gap: 10px; }
.cvl-section h3 { margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.09em; color: var(--text-muted); font-family: var(--font-mono); }
.cvl-control { display: grid; gap: 4px; }
.cvl-control-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text-secondary); }
.cvl-control-head output { font-family: var(--font-mono); color: var(--accent-primary); font-weight: 600; }
.cvl-control input[type="range"] { width: 100%; accent-color: var(--accent-primary); }
.cvl-toggle { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-secondary); cursor: pointer; }
.cvl-toggle input { accent-color: var(--accent-primary); }
.cvl-nudges { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.cvl-nudges button { padding: 6px 4px; font-size: 11px; font-family: var(--font-mono); border-radius: 7px; border: 1px solid var(--border-strong); background: var(--bg-app); color: var(--text-primary); cursor: pointer; }
.cvl-telemetry { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.cvl-telemetry > div { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 8px; padding: 7px 8px; display: grid; gap: 2px; }
.cvl-telemetry span { font-size: 10.5px; color: var(--text-muted); }
.cvl-telemetry strong { font-family: var(--font-mono); font-size: 13px; color: var(--text-primary); }
.cvl-status { font-family: var(--font-mono); font-size: 11.5px; padding: 8px 10px; border-radius: 9px; background: var(--bg-panel); border: 1px solid var(--border-subtle); color: var(--text-secondary); }
.cvl-faults { display: grid; gap: 8px; }
.cvl-fault { background: color-mix(in srgb, var(--accent-fault) 14%, var(--bg-app)); border: 1px solid var(--accent-fault); border-radius: 9px; padding: 9px 10px; display: grid; gap: 4px; }
.cvl-fault[data-fault="pin_height_off_principal_axis"] { background: color-mix(in srgb, var(--accent-amber) 14%, var(--bg-app)); border-color: var(--accent-amber); }
.cvl-fault strong { font-family: var(--font-mono); font-size: 10.5px; color: var(--text-primary); }
.cvl-fault p { margin: 0; font-size: 11.5px; color: var(--text-secondary); line-height: 1.4; }
.cvl-advisory { margin: 0; font-size: 11.5px; color: var(--text-secondary); background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 9px; padding: 8px 10px; line-height: 1.4; }
`;

const AXIS_Y = 250;
const LENS_X = 368;
const PX_PER_CM = 4.6;
const LOUPE = { cx: 812, cy: 128, r: 115, inner: 103 };
const objXFor = (magCm) => Math.max(72, Math.min(LENS_X - 48, LENS_X - magCm * PX_PER_CM));
const imgXFor = (vCm) => Math.max(LENS_X + 48, Math.min(656, LENS_X + vCm * PX_PER_CM));
const magCmForX = (x) => {
  const raw = (LENS_X - x) / PX_PER_CM;
  return Math.max(BOUNDS.objectDistCm.min, Math.min(BOUNDS.objectDistCm.max, Math.round(raw)));
};

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Convex lens real inverted image ray diagram" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("CONVEX LENS · 1/f = 1/v − 1/u", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 15, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("line", { x1: 60, y1: 126, x2: 660, y2: 126, stroke: "var(--text-muted)", "stroke-width": 1.4 }),
    nsEl("path", { d: "M 360 54 Q 388 126 360 198 Q 332 126 360 54 Z", fill: "none", stroke: "var(--accent-primary)", "stroke-width": 3.5 }),
    nsEl("line", { x1: 190, y1: 126, x2: 190, y2: 72, stroke: "var(--accent-amber)", "stroke-width": 3 }),
    nsEl("line", { x1: 530, y1: 126, x2: 530, y2: 180, stroke: "var(--accent-success)", "stroke-width": 3 }),
    nsEl("polyline", { points: "190,72 360,72 530,180", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2 }),
    nsEl("polyline", { points: "190,72 360,126 530,180", fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2, "stroke-dasharray": "4 3" }),
    nsText("f = +15 cm · Symmetric real inverted image at 2f", { x: 360, y: 222, fill: "var(--text-muted)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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

  const root = el("div", { class: "cvl-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "cvl-board", "data-bench-board": "convex-lens-uv" });
  const cBench = h("div", { class: "cvl-comp" });
  const cLens = h("div", { class: "cvl-comp" });
  const cPin = h("div", { class: "cvl-comp" });
  const cScreen = h("div", { class: "cvl-comp" });
  const cRay = h("div", { class: "cvl-comp" });
  const bench = h("section", { class: "cvl-bench", "aria-label": "Convex lens optical bench" },
    h("div", { class: "cvl-bench-head" },
      h("span", { class: "cvl-bench-title", text: "CONVEX LENS OPTICAL BENCH" }),
      h("span", { class: "cvl-bench-hint", text: "Drag object pin ◂ ▸ · arrows ±1 cm · Shift ±5 cm · Home/End" })
    ),
    boardHost,
    h("div", { class: "cvl-companions" }, cBench, cLens, cPin, cScreen, cRay)
  );

  const statusEl = h("div", { class: "cvl-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "cvl-faults", role: "alert" });
  const advisoryHost = h("div");
  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const fmt = (v) => `${Number(v).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    on(input, "input", () => { output.textContent = fmt(input.value); api.dispatch({ type: "set", key, value: Number(input.value) }); });
    on(input, "change", () => api.playSound("click"));
    sliders.set(key, { input, output, fmt });
    return h("label", { class: "cvl-control" }, h("span", { class: "cvl-control-head" }, h("span", { text: label }), output), input);
  }
  const toggles = new Map();
  function makeToggle(key, label) {
    const input = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(input, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound("click"); });
    toggles.set(key, input);
    return h("label", { class: "cvl-toggle" }, input, h("span", { text: label }));
  }

  const controlsSection = h("section", { class: "cvl-section" },
    h("h3", { text: "Live Controls" }),
    makeSlider({ key: "objectDistCm", label: "Object |u|", unit: "cm", min: 18, max: 60, step: 1, digits: 0 }),
    makeSlider({ key: "pinOffsetCm", label: "Pin offset Δy", unit: "cm", min: -4, max: 4, step: 0.5, digits: 1 }),
    h("div", { class: "cvl-nudges" }, ...[["−5", -5], ["−1", -1], ["+1", 1], ["+5", 5]].map(([l, d]) => el("button", { type: "button", onclick: () => { api.dispatch({ type: "object-adjust", delta: d }); api.playSound("click"); } }, l))),
    makeToggle("signConventionFault", "Use positive u sign (fault)"),
    makeToggle("pinOffAxisFault", "Pin off principal axis (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "cvl-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "cvl-telemetry" }, [["u", "Object u"], ["v", "Image v"], ["f", "Calc. f"], ["m", "Mag. m"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "cvl-layout" }, bench, h("aside", { class: "cvl-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const benchComp = mountOpticalBench(cBench, { objectDistance: initial.objectDistCm, focalLength: 15 });
  const lensComp = mountConvexLens(cLens, { focalLength: 15, objectDistance: initial.objectDistCm, objectHeight: 4, showRays: true, showFocalMarkers: true });
  const pinComp = mountOpticalPin(cPin, { positionCm: -initial.objectDistCm, heightCm: 6, isImagePin: false, parallaxOffsetPx: initial.pinOffAxisFault ? 12 : 0 });
  const screenComp = mountScreen(cScreen, { positionCm: initD.vTrueCm, focusSharpness: initial.pinOffAxisFault ? 0.5 : 1, imageHeightCm: Math.min(8, 4 * Math.abs(initD.magnification)), inverted: true, brightness: 0.9 });
  const rayComp = mountRayTracer2D(cRay, { angle: Math.min(60, Math.max(15, Math.round(initial.objectDistCm))), refractiveIndex: 1.5, n1: 1.0, n2: 1.5 });

  // Build 960×560 SVG Bench
  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Convex lens 960 by 560 bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  const railTicks = [
    ["2F", LENS_X - 30 * PX_PER_CM, "var(--accent-primary)"],
    ["F", LENS_X - 15 * PX_PER_CM, "var(--accent-amber)"],
    ["O", LENS_X, "var(--text-primary)"],
    ["F′", LENS_X + 15 * PX_PER_CM, "var(--accent-amber)"],
    ["2F′", LENS_X + 30 * PX_PER_CM, "var(--accent-primary)"]
  ];
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Optical bench rail grounded on wood base
    nsEl("rect", { x: 52, y: 416, width: 620, height: 22, rx: 4, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsEl("rect", { x: 80, y: 438, width: 22, height: 32, fill: "var(--inst-bezel)" }),
    nsEl("rect", { x: 622, y: 438, width: 22, height: 32, fill: "var(--inst-bezel)" }),
    // Principal axis
    nsEl("line", { x1: 52, y1: AXIS_Y, x2: 672, y2: AXIS_Y, stroke: "var(--text-muted)", "stroke-width": 1.4, "stroke-dasharray": "5 4" }),
    // Scale ticks & labels along the bench rail (zero ray overlap)
    ...railTicks.flatMap(([lbl, x, col]) => [
      nsEl("line", { x1: x, y1: 416, x2: x, y2: 423, stroke: col, "stroke-width": 1.6 }),
      nsText(lbl, { x, y: 434, fill: col, "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
      nsEl("circle", { cx: x, cy: AXIS_Y, r: lbl === "O" ? 2.5 : 3.2, fill: col })
    ]),
    // Convex lens & grounded brass stand touching lens rim
    nsEl("path", { d: `M ${LENS_X} 148 Q ${LENS_X + 34} ${AXIS_Y} ${LENS_X} 352 Q ${LENS_X - 34} ${AXIS_Y} ${LENS_X} 148 Z`, fill: "var(--accent-primary)", opacity: 0.22, stroke: "var(--accent-primary)", "stroke-width": 3.5 }),
    nsEl("line", { x1: LENS_X - 14, y1: 352, x2: LENS_X + 14, y2: 352, stroke: "var(--inst-brass)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsEl("line", { x1: LENS_X, y1: 352, x2: LENS_X, y2: 416, stroke: "var(--inst-brass)", "stroke-width": 4 }),
    nsEl("rect", { x: LENS_X - 10, y: 408, width: 20, height: 10, rx: 2, fill: "var(--inst-brass)" }),
    nsText("LENS", { x: LENS_X, y: 138, fill: "var(--accent-primary)", "font-size": 10.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  const screenGroup = nsEl("g", {});
  const imgLine = nsEl("line", { stroke: "var(--accent-success)", "stroke-width": 3.5 });
  const imgCap = nsText("I", { fill: "var(--accent-success)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  screenGroup.append(
    nsEl("rect", { x: -4, y: 158, width: 8, height: 194, rx: 2, fill: "var(--inst-bezel-light)" }),
    nsEl("line", { x1: 0, y1: 352, x2: 0, y2: 416, stroke: "var(--inst-brass)", "stroke-width": 3.2 }),
    nsEl("rect", { x: -9, y: 408, width: 18, height: 10, rx: 2, fill: "var(--inst-brass)" }),
    nsText("SCREEN", { x: 0, y: 148, fill: "var(--text-secondary)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const ray1 = nsEl("polyline", { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2 });
  const ray2 = nsEl("polyline", { fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2, "stroke-dasharray": "4 3" });
  boardSvg.append(ray1, ray2, screenGroup, imgLine, imgCap);

  const objPinTop = nsEl("line", { x1: 0, y1: AXIS_Y, x2: 0, y2: AXIS_Y - 68, stroke: "var(--accent-amber)", "stroke-width": 4 });
  const objPinHead = nsEl("circle", { cx: 0, cy: AXIS_Y - 70, r: 6, fill: "var(--accent-amber)" });
  const objPinCap = nsText("O", { x: 0, y: AXIS_Y - 84, fill: "var(--accent-amber)", "font-size": 12, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const objHandle = nsEl("g", {
    "data-interactive-handle": "object-pin-slider", tabindex: "0", role: "slider",
    "aria-label": "Object pin position", "aria-valuemin": "18", "aria-valuemax": "60", "aria-valuenow": "30",
    "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("rect", { x: -20, y: AXIS_Y - 100, width: 40, height: 195, fill: "transparent" }),
    nsEl("line", { x1: 0, y1: AXIS_Y, x2: 0, y2: 416, stroke: "var(--inst-brass)", "stroke-width": 2.4 }),
    nsEl("rect", { x: -8, y: 408, width: 16, height: 10, rx: 2, fill: "var(--inst-brass)" }),
    objPinTop, objPinHead, objPinCap
  ]);
  boardSvg.append(objHandle);

  // Cream r=115 optical loupe
  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "15.0" });
  const loupeVal = nsText("f = +15.0 cm", { x: LOUPE.cx, y: 140, fill: "var(--inst-ink)", "font-size": 18, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("u=−30 · v=+30", { x: LOUPE.cx, y: 168, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeScaleG = nsEl("g", {});
  loupeScaleG.append(
    nsEl("line", { x1: LOUPE.cx - 68, y1: 196, x2: LOUPE.cx + 68, y2: 196, stroke: "var(--inst-ink)", "stroke-width": 1.4 }),
    nsEl("path", { d: `M ${LOUPE.cx} 178 Q ${LOUPE.cx + 12} 196 ${LOUPE.cx} 214 Q ${LOUPE.cx - 12} 196 ${LOUPE.cx} 178 Z`, fill: "var(--accent-primary)", opacity: 0.25, stroke: "var(--accent-primary)", "stroke-width": 2 }),
    nsEl("line", { x1: LOUPE.cx, y1: 176, x2: LOUPE.cx, y2: 216, stroke: "var(--accent-fault)", "stroke-width": 1.2 })
  );
  for (let i = -4; i <= 4; i += 1) {
    const tx = LOUPE.cx + i * 14;
    const major = i % 2 === 0;
    loupeScaleG.append(nsEl("line", { x1: tx, y1: 196, x2: tx, y2: major ? 208 : 203, stroke: "var(--inst-ink)", "stroke-width": major ? 1.5 : 1 }));
  }
  loupeScaleG.append(
    nsEl("circle", { cx: LOUPE.cx - 28, cy: 196, r: 3, fill: "var(--accent-amber)" }),
    nsEl("circle", { cx: LOUPE.cx + 28, cy: 196, r: 3, fill: "var(--accent-amber)" })
  );
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("FOCAL READOUT", { x: LOUPE.cx, y: 78, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 1.0, opacity: 0.85 }),
    nsText("×2.0 LOUPE", { x: LOUPE.cx, y: 94, fill: "var(--inst-ink)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.72 }),
    loupeVal, loupeSub, loupeScaleG
  );
  boardSvg.append(loupeG);

  const cardVal = nsText("v = +30.0 cm", { x: 812, y: 392, fill: "var(--accent-success)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const cardSub = nsText("REAL · INV · m = −1.00", { x: 812, y: 422, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 702, y: 332, width: 220, height: 138, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsText("SCREEN STATUS", { x: 812, y: 356, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    cardVal, cardSub
  );

  const faultBadgeBg = nsEl("rect", { x: 180, y: 523, width: 600, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-fault)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated light ray pulses and fault indicators");
  const svgHost = document.createElement("div"); svgHost.style.cssText = "position:relative;z-index:1;";
  svgHost.append(boardSvg); boardHost.append(canvas, svgHost);

  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    const scale = Math.min(width / 960, height / 560);
    ctx.save(); ctx.translate((width - 960 * scale) / 2, (height - 560 * scale) / 2); ctx.scale(scale, scale);
    ctx.beginPath(); ctx.rect(0, 0, 960, 560); ctx.clip();
    const state = api.getState(); const d = evaluate(state); const t = (elapsed || 0) / 1000;
    const ox = objXFor(state.objectDistCm);
    const ix = imgXFor(d.vTrueCm);
    const yOff = d.effectiveOffsetCm * 8;
    const tipY = AXIS_Y - 68 - yOff;
    const amber = getCssVar("--accent-amber", ""); const faultCol = getCssVar("--accent-fault", "");
    const u = (t * 0.85) % 1;
    const px = u < 0.5 ? ox + (LENS_X - ox) * (u * 2) : LENS_X + (ix - LENS_X) * ((u - 0.5) * 2);
    const ih = Math.max(22, Math.min(96, 68 * Math.abs(d.magnification)));
    const py = u < 0.5 ? tipY : tipY + (AXIS_Y + ih - tipY) * ((u - 0.5) * 2);
    ctx.fillStyle = d.faults.some((f) => f.code === "sign_convention_error_positive_u") ? faultCol : amber;
    ctx.globalAlpha = 0.92;
    ctx.beginPath(); ctx.arc(px, py, 4.2, 0, Math.PI * 2); ctx.fill();
    if (d.faults.some((f) => f.code === "sign_convention_error_positive_u")) {
      ctx.strokeStyle = faultCol; ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 8); ctx.lineWidth = 3.2;
      ctx.strokeRect(LENS_X - 38, 144, 76, 212);
    }
    if (d.faults.some((f) => f.code === "pin_height_off_principal_axis")) {
      ctx.strokeStyle = amber; ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 6); ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.arc(LOUPE.cx, LOUPE.cy, LOUPE.r + 4, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : LENS_X - 140; };
  on(objHandle, "pointerdown", (e) => { if (e.button !== undefined && e.button !== 0) return; dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } e.preventDefault?.(); api.dispatch({ type: "set", key: "objectDistCm", value: magCmForX(svgX(e.clientX)) }); });
  on(objHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "objectDistCm", value: magCmForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound("click"); };
  on(objHandle, "pointerup", endDrag); on(objHandle, "pointercancel", endDrag);
  on(objHandle, "keydown", (e) => {
    const s = e.shiftKey ? 5 : 1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "object-adjust", delta: s }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "object-adjust", delta: -s }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "objectDistCm", value: BOUNDS.objectDistCm.min }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "objectDistCm", value: BOUNDS.objectDistCm.max }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "cvl-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound("click"); api.showToast("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, r] of sliders.entries()) { r.input.value = String(state[k]); r.output.textContent = r.fmt(state[k]); }
    for (const [k, i] of toggles.entries()) i.checked = Boolean(state[k]);
    const ox = objXFor(state.objectDistCm);
    const ix = imgXFor(d.vTrueCm);
    const yOff = d.effectiveOffsetCm * 8;
    const tipY = AXIS_Y - 68 - yOff;
    objHandle.setAttribute("transform", `translate(${ox.toFixed(1)}, 0)`);
    objHandle.setAttribute("aria-valuenow", String(state.objectDistCm));
    objPinTop.setAttribute("y2", tipY.toFixed(1));
    objPinHead.setAttribute("cy", (tipY - 2).toFixed(1));
    objPinCap.setAttribute("y", (tipY - 16).toFixed(1));

    screenGroup.setAttribute("transform", `translate(${ix.toFixed(1)}, 0)`);
    const ih = Math.max(22, Math.min(96, 68 * Math.abs(d.magnification)));
    const iy2 = AXIS_Y + ih + yOff * 0.5;
    imgLine.setAttribute("x1", ix.toFixed(1)); imgLine.setAttribute("x2", ix.toFixed(1));
    imgLine.setAttribute("y1", String(AXIS_Y)); imgLine.setAttribute("y2", iy2.toFixed(1));
    imgCap.setAttribute("x", ix.toFixed(1)); imgCap.setAttribute("y", (iy2 + 15).toFixed(1));
    ray1.setAttribute("points", `${ox.toFixed(1)},${tipY.toFixed(1)} ${LENS_X},${tipY.toFixed(1)} ${ix.toFixed(1)},${iy2.toFixed(1)}`);
    ray2.setAttribute("points", `${ox.toFixed(1)},${tipY.toFixed(1)} ${LENS_X},${AXIS_Y} ${ix.toFixed(1)},${iy2.toFixed(1)}`);

    const hasSignFault = d.faults.some((f) => f.code === "sign_convention_error_positive_u");
    const hasFiniteF = d.focalLengthCm !== null && Number.isFinite(d.focalLengthCm);
    loupeVal.textContent = hasFiniteF ? `f = ${d.focalLengthCm >= 0 ? "+" : ""}${d.focalLengthCm.toFixed(1)} cm` : "f = ∞ (error)";
    loupeSub.textContent = `u=${d.uCm.toFixed(0)} · v=+${d.vCm.toFixed(0)}`;
    loupeG.setAttribute("data-loupe-value", hasFiniteF ? d.focalLengthCm.toFixed(1) : "inf");
    cardVal.textContent = `v = +${d.vCm.toFixed(1)} cm`;
    cardVal.setAttribute("fill", hasSignFault ? "var(--accent-fault)" : "var(--accent-success)");
    cardSub.textContent = hasSignFault ? "SIGN ERROR · u > 0" : `REAL · INV · m = ${d.magnification.toFixed(2)}`;

    if (d.faults.length) {
      const f = d.faults[0];
      const stroke = f.code === "sign_convention_error_positive_u" ? "var(--accent-fault)" : "var(--accent-amber)";
      faultBadgeBg.setAttribute("display", "block"); faultBadgeBg.setAttribute("stroke", stroke);
      faultBadge.setAttribute("fill", stroke); faultBadge.textContent = FAULT_TITLES[f.code] || f.code;
    } else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }

    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound("fault");
    prevSig = sig;

    benchComp.render({ objectDistance: state.objectDistCm, focalLength: 15 });
    lensComp.render({ focalLength: 15, objectDistance: state.objectDistCm, objectHeight: 4, showRays: true, showFocalMarkers: true });
    pinComp.render({ positionCm: -state.objectDistCm, heightCm: 6, isImagePin: false, parallaxOffsetPx: state.pinOffAxisFault ? 12 : 0 });
    screenComp.render({ positionCm: d.vTrueCm, focusSharpness: state.pinOffAxisFault ? 0.5 : 1, imageHeightCm: Math.min(8, 4 * Math.abs(d.magnification)), inverted: true, brightness: 0.9 });
    rayComp.render({ angle: Math.min(60, Math.max(15, Math.round(state.objectDistCm))), refractiveIndex: 1.5, n1: 1.0, n2: 1.5 });

    tel.get("u").textContent = `${d.uCm >= 0 ? "+" : ""}${d.uCm.toFixed(1)} cm`;
    tel.get("v").textContent = `+${d.vCm.toFixed(1)} cm`;
    tel.get("f").textContent = hasFiniteF ? `${d.focalLengthCm >= 0 ? "+" : ""}${d.focalLengthCm.toFixed(2)} cm` : "∞ (undef.)";
    tel.get("m").textContent = d.magnification.toFixed(2);
    statusEl.textContent = hasSignFault ? "SIGN ERROR: u treated as positive" : `u=${d.uCm.toFixed(0)} · v=+${d.vCm.toFixed(1)} cm · f=${hasFiniteF ? `+${d.focalLengthCm.toFixed(1)}` : "∞"} cm`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "cvl-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { benchComp.resize?.(); lensComp.resize?.(); pinComp.resize?.(); screenComp.resize?.(); rayComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      benchComp.destroy?.(); lensComp.destroy?.(); pinComp.destroy?.(); screenComp.destroy?.(); rayComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
