import { BOUNDS, CONSTANTS, evaluate } from "./sim.js";
import {
  mountGlassPrism,
  mountOpticalPin,
  mountRayTracer2D
} from "../../../instruments/optics/instruments.js";
import {
  prepareCanvasFrame,
  withCanvasLifecycle,
  observeCanvasResize
} from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const DEG = Math.PI / 180;
function getCssVar(name, fallback = "") {
  try { const v = getComputedStyle(document.documentElement).getPropertyValue(name); return v ? v.trim() || fallback : fallback; } catch { return fallback; }
}
const FAULT_TITLES = {
  total_internal_reflection_small_i: "TOTAL INTERNAL REFLECTION AT SECOND FACE (i ≤ 27.9°)",
  insufficient_points_around_minimum: "INSUFFICIENT POINTS AROUND MINIMUM DEVIATION"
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
.prm-lab { display: grid; gap: 16px; }
.prm-layout { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 16px; align-items: start; }
@media (max-width: 1080px) { .prm-layout { grid-template-columns: 1fr; } }
.prm-bench { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 14px; padding: 14px; display: grid; gap: 12px; min-width: 0; }
.prm-bench-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; }
.prm-bench-title { font-family: var(--font-mono); font-size: 12px; font-weight: 700; letter-spacing: 0.08em; color: var(--accent-primary); }
.prm-bench-hint { font-size: 11.5px; color: var(--text-muted); }
.prm-board { position: relative; width: 100%; max-width: 960px; margin: 0 auto; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-subtle); background: var(--bg-app); }
.prm-companions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; min-width: 0; }
@media (max-width: 720px) { .prm-companions { grid-template-columns: 1fr; } }
.prm-comp { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 10px; padding: 4px; min-width: 0; }
.prm-drawer { display: grid; gap: 12px; min-width: 0; }
.prm-section { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 12px; padding: 12px; display: grid; gap: 10px; }
.prm-section h3 { margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.09em; color: var(--text-muted); font-family: var(--font-mono); }
.prm-control { display: grid; gap: 4px; }
.prm-control-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text-secondary); }
.prm-control-head output { font-family: var(--font-mono); color: var(--accent-primary); font-weight: 600; }
.prm-control input[type="range"] { width: 100%; accent-color: var(--accent-primary); }
.prm-toggle { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-secondary); cursor: pointer; }
.prm-toggle input { accent-color: var(--accent-primary); }
.prm-nudges { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.prm-nudges button { padding: 6px 4px; font-size: 11px; font-family: var(--font-mono); border-radius: 7px; border: 1px solid var(--border-strong); background: var(--bg-app); color: var(--text-primary); cursor: pointer; }
.prm-telemetry { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.prm-telemetry > div { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 8px; padding: 7px 8px; display: grid; gap: 2px; }
.prm-telemetry span { font-size: 10.5px; color: var(--text-muted); }
.prm-telemetry strong { font-family: var(--font-mono); font-size: 13px; color: var(--text-primary); }
.prm-status { font-family: var(--font-mono); font-size: 11.5px; padding: 8px 10px; border-radius: 9px; background: var(--bg-panel); border: 1px solid var(--border-subtle); color: var(--text-secondary); }
.prm-faults { display: grid; gap: 8px; }
.prm-fault { background: color-mix(in srgb, var(--accent-fault) 14%, var(--bg-app)); border: 1px solid var(--accent-fault); border-radius: 9px; padding: 9px 10px; display: grid; gap: 4px; }
.prm-fault[data-fault="insufficient_points_around_minimum"] { background: color-mix(in srgb, var(--accent-amber) 14%, var(--bg-app)); border-color: var(--accent-amber); }
.prm-fault strong { font-family: var(--font-mono); font-size: 10.5px; color: var(--text-primary); }
.prm-fault p { margin: 0; font-size: 11.5px; color: var(--text-secondary); line-height: 1.4; }
.prm-advisory { margin: 0; font-size: 11.5px; color: var(--text-secondary); background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 9px; padding: 8px 10px; line-height: 1.4; }
`;

// Equilateral prism geometry centered at (355, 290)
const APEX = { x: 355, y: 120 };
const BL = { x: 205, y: 380 };
const BR = { x: 505, y: 380 };
const HIT_L = { x: (APEX.x + BL.x) / 2, y: (APEX.y + BL.y) / 2 }; // (280, 250)
const LOUPE = { cx: 812, cy: 128, r: 115, inner: 103 };

// Track slider coordinates for draggable handle along bottom left
const SLIDE_X0 = 90; const SLIDE_X1 = 560; const SLIDE_Y = 442;
const xForAngle = (deg) => SLIDE_X0 + ((deg - BOUNDS.angleIncidenceDeg.min) / (BOUNDS.angleIncidenceDeg.max - BOUNDS.angleIncidenceDeg.min)) * (SLIDE_X1 - SLIDE_X0);
const angleForX = (x) => {
  const t = Math.max(0, Math.min(1, (x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)));
  return Math.round(BOUNDS.angleIncidenceDeg.min + t * (BOUNDS.angleIncidenceDeg.max - BOUNDS.angleIncidenceDeg.min));
};

// Compute ray path vertices inside & leaving the prism
function tracePrism(d) {
  // Left face normal pointing outward: (-cos30, -sin30)
  const nLx = -Math.cos(30 * DEG); const nLy = -Math.sin(30 * DEG);
  // Tangent pointing up-right along left face: (cos60, -sin60)
  const tLx = 0.5; const tLy = -Math.sqrt(3) / 2;
  // Incident ray coming toward HIT_L from the left-bottom side (angle i below normal)
  const incAngle = d.angleIncidenceDeg * DEG;
  // Direction FROM HIT_L back to source
  const backX = nLx * Math.cos(incAngle) - tLx * Math.sin(incAngle);
  const backY = nLy * Math.cos(incAngle) - tLy * Math.sin(incAngle);
  const src = { x: HIT_L.x + backX * 155, y: HIT_L.y + backY * 155 };

  // Refracted ray inside prism (angle r1 from inward normal toward base)
  const r1 = d.angleR1Deg * DEG;
  const inDirX = -nLx * Math.cos(r1) - tLx * Math.sin(r1);
  const inDirY = -nLy * Math.cos(r1) - tLy * Math.sin(r1);

  // Intersect ray HIT_L + s * inDir with right face line (APEX -> BR)
  const rx = BR.x - APEX.x; const ry = BR.y - APEX.y;
  const denom = inDirX * ry - inDirY * rx;
  let hitR = { x: 430, y: 250 };
  if (Math.abs(denom) > 1e-6) {
    const s = ((APEX.x - HIT_L.x) * ry - (APEX.y - HIT_L.y) * rx) / denom;
    if (s > 10 && s < 350) hitR = { x: HIT_L.x + inDirX * s, y: HIT_L.y + inDirY * s };
  }

  // Right face outward normal: (+cos30, -sin30)
  const nRx = Math.cos(30 * DEG); const nRy = -Math.sin(30 * DEG);
  // Tangent down-right along right face
  const tRx = 0.5; const tRy = Math.sqrt(3) / 2;
  let outEnd;
  if (d.isTIR) {
    // Reflect inside across right face normal toward base
    const dot = inDirX * nRx + inDirY * nRy;
    const refX = inDirX - 2 * dot * nRx;
    const refY = inDirY - 2 * dot * nRy;
    const sBase = refY > 1e-3 ? Math.min(180, (BR.y - hitR.y) / refY) : 100;
    outEnd = { x: hitR.x + refX * sBase, y: hitR.y + refY * sBase };
  } else {
    const e = d.angleEDeg * DEG;
    const outX = nRx * Math.cos(e) + tRx * Math.sin(e);
    const outY = nRy * Math.cos(e) + tRy * Math.sin(e);
    outEnd = { x: hitR.x + outX * 155, y: hitR.y + outY * 155 };
  }
  return { src, hitL: HIT_L, hitR, outEnd };
}

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Equilateral glass prism deviation ray diagram" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("GLASS PRISM · δ = i + e − A · μ = sin((A + Dₘ)/2)/sin(A/2)", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("polygon", { points: "360,54 270,192 450,192", fill: "var(--accent-primary)", opacity: 0.16, stroke: "var(--accent-primary)", "stroke-width": 3 }),
    nsEl("polyline", { points: "160,175 315,123 405,123 560,175", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2.6 }),
    nsText("At Dₘ = 37.18°: ray inside prism runs parallel to base (i = e = 48.6°)", { x: 360, y: 222, fill: "var(--text-muted)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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

  const root = el("div", { class: "prm-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "prm-board", "data-bench-board": "prism-deviation" });
  const cPrism = h("div", { class: "prm-comp" });
  const cPin = h("div", { class: "prm-comp" });
  const cRay = h("div", { class: "prm-comp" });
  const bench = h("section", { class: "prm-bench", "aria-label": "Glass prism minimum deviation bench" },
    h("div", { class: "prm-bench-head" },
      h("span", { class: "prm-bench-title", text: "EQUILATERAL GLASS PRISM BENCH (A = 60°)" }),
      h("span", { class: "prm-bench-hint", text: "Drag incidence knob ◂ ▸ · arrows ±1° · Shift ±5° · Home/End" })
    ),
    boardHost,
    h("div", { class: "prm-companions" }, cPrism, cPin, cRay)
  );

  const statusEl = h("div", { class: "prm-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "prm-faults", role: "alert" });
  const advisoryHost = h("div");
  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const fmt = (v) => `${Number(v).toFixed(digits)}${unit ? `${unit}` : ""}`;
    on(input, "input", () => { output.textContent = fmt(input.value); api.dispatch({ type: "set", key, value: Number(input.value) }); });
    on(input, "change", () => api.playSound("click"));
    sliders.set(key, { input, output, fmt });
    return h("label", { class: "prm-control" }, h("span", { class: "prm-control-head" }, h("span", { text: label }), output), input);
  }
  const toggles = new Map();
  function makeToggle(key, label) {
    const input = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(input, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound("click"); });
    toggles.set(key, input);
    return h("label", { class: "prm-toggle" }, input, h("span", { text: label }));
  }

  const controlsSection = h("section", { class: "prm-section" },
    h("h3", { text: "Live Controls" }),
    makeSlider({ key: "angleIncidenceDeg", label: "Incidence i", unit: "°", min: 15, max: 75, step: 1, digits: 0 }),
    h("div", { class: "prm-nudges" }, ...[["−5°", -5], ["−1°", -1], ["+1°", 1], ["+5°", 5]].map(([l, d]) => el("button", { type: "button", onclick: () => { api.dispatch({ type: "angle-adjust", delta: d }); api.playSound("click"); } }, l))),
    makeToggle("insufficientPointsFault", "Few points near D_m (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "prm-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "prm-telemetry" }, [["i", "Incidence i"], ["e", "Emergence e"], ["d", "Deviation δ"], ["mu", "Index μ"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "prm-layout" }, bench, h("aside", { class: "prm-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const prismComp = mountGlassPrism(cPrism, { prismAngleDeg: 60, refractiveIndex: 1.5, angleIncidenceDeg: initial.angleIncidenceDeg, dispersion: false });
  const pinComp = mountOpticalPin(cPin, { positionCm: 0, heightCm: 6, isImagePin: false, parallaxOffsetPx: 0 });
  const rayComp = mountRayTracer2D(cRay, { angle: initial.angleIncidenceDeg, refractiveIndex: 1.5, n1: 1.0, n2: 1.5 });

  // Build 960×560 SVG Bench
  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Glass prism deviation 960 by 560 bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Prism body grounded on bench table stand
    nsEl("rect", { x: 175, y: 380, width: 360, height: 14, rx: 3, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.4 }),
    nsEl("polygon", { points: `${APEX.x},${APEX.y} ${BL.x},${BL.y} ${BR.x},${BR.y}`, fill: "var(--accent-primary)", opacity: 0.14, stroke: "var(--accent-primary)", "stroke-width": 3.5 }),
    nsText("A = 60°", { x: APEX.x, y: APEX.y - 14, fill: "var(--accent-primary)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("μ = 1.50", { x: APEX.x, y: 356, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Left normal dashed line at HIT_L
    nsEl("line", { x1: HIT_L.x - 68, y1: HIT_L.y - 39, x2: HIT_L.x + 68, y2: HIT_L.y + 39, stroke: "var(--text-muted)", "stroke-width": 1.2, "stroke-dasharray": "4 4" }),
    // Slider track for incidence angle
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("15°", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("49° (Dₘ)", { x: xForAngle(49), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("75°", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  const rayInc = nsEl("line", { stroke: "var(--accent-amber)", "stroke-width": 3 });
  const rayIn = nsEl("line", { stroke: "var(--accent-primary)", "stroke-width": 2.6 });
  const rayOut = nsEl("line", { stroke: "var(--accent-success)", "stroke-width": 3 });
  boardSvg.append(rayInc, rayIn, rayOut);

  const knobHandle = nsEl("g", {
    "data-interactive-handle": "prism-angle-slider", tabindex: "0", role: "slider",
    "aria-label": "Prism incidence angle", "aria-valuemin": "15", "aria-valuemax": "75", "aria-valuenow": "49",
    "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-amber)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("i", { x: 0, y: SLIDE_Y + 4, fill: "var(--bg-app)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(knobHandle);

  // Cream r=115 optical loupe
  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "37.2" });
  const loupeVal = nsText("δ = 37.18°", { x: LOUPE.cx, y: 140, fill: "var(--inst-ink)", "font-size": 18, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("i=49° · e=48°", { x: LOUPE.cx, y: 168, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeScaleG = nsEl("g", {});
  const arcCy = 232;
  const arcR = 48;
  loupeScaleG.append(
    nsEl("path", { d: `M ${(LOUPE.cx - 43.6).toFixed(1)} 212 A ${arcR} ${arcR} 0 0 1 ${(LOUPE.cx + 43.6).toFixed(1)} 212`, fill: "none", stroke: "var(--inst-ink)", "stroke-width": 1.5 }),
    nsEl("line", { x1: LOUPE.cx - 46, y1: 212, x2: LOUPE.cx + 46, y2: 212, stroke: "var(--inst-ink)", "stroke-width": 1, opacity: 0.45 }),
    nsEl("line", { x1: LOUPE.cx, y1: 186, x2: LOUPE.cx, y2: 212, stroke: "var(--accent-fault)", "stroke-width": 1.5 })
  );
  for (let i = -4; i <= 4; i += 1) {
    const a = (-90 + i * 16) * (Math.PI / 180);
    const r0 = i % 2 === 0 ? arcR - 10 : arcR - 6;
    loupeScaleG.append(nsEl("line", {
      x1: (LOUPE.cx + Math.cos(a) * r0).toFixed(1),
      y1: (arcCy + Math.sin(a) * r0).toFixed(1),
      x2: (LOUPE.cx + Math.cos(a) * arcR).toFixed(1),
      y2: (arcCy + Math.sin(a) * arcR).toFixed(1),
      stroke: "var(--inst-ink)", "stroke-width": i % 2 === 0 ? 1.5 : 1
    }));
  }
  loupeScaleG.append(nsEl("circle", { cx: LOUPE.cx, cy: 212, r: 2.8, fill: "var(--accent-amber)" }));
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("DEVIATION ANGLE", { x: LOUPE.cx, y: 78, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 1.0, opacity: 0.85 }),
    nsText("×2.5 LOUPE", { x: LOUPE.cx, y: 94, fill: "var(--inst-ink)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.72 }),
    loupeVal, loupeSub, loupeScaleG
  );
  boardSvg.append(loupeG);

  // Live mini i-δ curve box (bottom right, 702..922, 310..466)
  const gx0 = 724; const gx1 = 906; const gy0 = 352; const gy1 = 442;
  const mapX = (i) => gx0 + ((i - 28) / (75 - 28)) * (gx1 - gx0);
  const mapY = (del) => gy1 - ((Math.min(58, Math.max(35, del)) - 35) / (58 - 35)) * (gy1 - gy0);
  const curvePts = [];
  for (let i = 29; i <= 75; i += 2) {
    const r1 = Math.asin(Math.sin(i * DEG) / 1.5);
    const sE = 1.5 * Math.sin(60 * DEG - r1);
    if (sE < 1) {
      const del = i + (Math.asin(sE) / DEG) - 60;
      curvePts.push(`${mapX(i).toFixed(1)},${mapY(del).toFixed(1)}`);
    }
  }
  const curveDot = nsEl("circle", { r: 5, fill: "var(--accent-success)", stroke: "var(--bg-app)", "stroke-width": 1.6 });
  boardSvg.append(
    nsEl("rect", { x: 702, y: 312, width: 220, height: 158, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsText("i–δ CURVE (MIN Dₘ = 37.2°)", { x: 812, y: 334, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsEl("line", { x1: gx0, y1: gy1, x2: gx1, y2: gy1, stroke: "var(--text-muted)", "stroke-width": 1.2 }),
    nsEl("line", { x1: gx0, y1: gy0, x2: gx0, y2: gy1, stroke: "var(--text-muted)", "stroke-width": 1.2 }),
    nsEl("polyline", { points: curvePts.join(" "), fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2.2 }),
    curveDot,
    nsText("i (°)", { x: 815, y: 458, fill: "var(--text-muted)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-fault)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated photon pulses and prism TIR fault indicator");
  const svgHost = document.createElement("div"); svgHost.style.cssText = "position:relative;z-index:1;";
  svgHost.append(boardSvg); boardHost.append(canvas, svgHost);

  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    const scale = Math.min(width / 960, height / 560);
    ctx.save(); ctx.translate((width - 960 * scale) / 2, (height - 560 * scale) / 2); ctx.scale(scale, scale);
    ctx.beginPath(); ctx.rect(0, 0, 960, 560); ctx.clip();
    const state = api.getState(); const d = evaluate(state); const t = (elapsed || 0) / 1000;
    const pts = tracePrism(d);
    const amber = getCssVar("--accent-amber", ""); const faultCol = getCssVar("--accent-fault", "");
    const u = (t * 0.85) % 1;
    let px = pts.src.x; let py = pts.src.y;
    if (u < 0.33) { const k = u / 0.33; px = pts.src.x + (pts.hitL.x - pts.src.x) * k; py = pts.src.y + (pts.hitL.y - pts.src.y) * k; }
    else if (u < 0.66) { const k = (u - 0.33) / 0.33; px = pts.hitL.x + (pts.hitR.x - pts.hitL.x) * k; py = pts.hitL.y + (pts.hitR.y - pts.hitL.y) * k; }
    else { const k = (u - 0.66) / 0.34; px = pts.hitR.x + (pts.outEnd.x - pts.hitR.x) * k; py = pts.hitR.y + (pts.outEnd.y - pts.hitR.y) * k; }
    ctx.fillStyle = d.isTIR ? faultCol : amber; ctx.globalAlpha = 0.92;
    ctx.beginPath(); ctx.arc(px, py, 4.4, 0, Math.PI * 2); ctx.fill();
    if (d.faults.some((f) => f.code === "total_internal_reflection_small_i")) {
      ctx.strokeStyle = faultCol; ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 8); ctx.lineWidth = 3.2;
      ctx.strokeRect(pts.hitR.x - 24, pts.hitR.y - 24, 48, 48);
    }
    if (d.faults.some((f) => f.code === "insufficient_points_around_minimum")) {
      ctx.strokeStyle = amber; ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 6); ctx.lineWidth = 3.2;
      ctx.strokeRect(700, 310, 224, 162);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForAngle(49); };
  on(knobHandle, "pointerdown", (e) => { if (e.button !== undefined && e.button !== 0) return; dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } e.preventDefault?.(); api.dispatch({ type: "set", key: "angleIncidenceDeg", value: angleForX(svgX(e.clientX)) }); });
  on(knobHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "angleIncidenceDeg", value: angleForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound("click"); };
  on(knobHandle, "pointerup", endDrag); on(knobHandle, "pointercancel", endDrag);
  on(knobHandle, "keydown", (e) => {
    const s = e.shiftKey ? 5 : 1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "angle-adjust", delta: s }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "angle-adjust", delta: -s }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "angleIncidenceDeg", value: BOUNDS.angleIncidenceDeg.min }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "angleIncidenceDeg", value: BOUNDS.angleIncidenceDeg.max }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "prm-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound("click"); api.showToast("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, r] of sliders.entries()) { r.input.value = String(state[k]); r.output.textContent = r.fmt(state[k]); }
    for (const [k, i] of toggles.entries()) i.checked = Boolean(state[k]);
    knobHandle.setAttribute("transform", `translate(${xForAngle(state.angleIncidenceDeg).toFixed(1)}, 0)`);
    knobHandle.setAttribute("aria-valuenow", String(state.angleIncidenceDeg));

    const pts = tracePrism(d);
    rayInc.setAttribute("x1", pts.src.x.toFixed(1)); rayInc.setAttribute("y1", pts.src.y.toFixed(1));
    rayInc.setAttribute("x2", pts.hitL.x.toFixed(1)); rayInc.setAttribute("y2", pts.hitL.y.toFixed(1));
    rayIn.setAttribute("x1", pts.hitL.x.toFixed(1)); rayIn.setAttribute("y1", pts.hitL.y.toFixed(1));
    rayIn.setAttribute("x2", pts.hitR.x.toFixed(1)); rayIn.setAttribute("y2", pts.hitR.y.toFixed(1));
    rayOut.setAttribute("x1", pts.hitR.x.toFixed(1)); rayOut.setAttribute("y1", pts.hitR.y.toFixed(1));
    rayOut.setAttribute("x2", pts.outEnd.x.toFixed(1)); rayOut.setAttribute("y2", pts.outEnd.y.toFixed(1));
    rayOut.setAttribute("stroke", d.isTIR ? "var(--accent-fault)" : "var(--accent-success)");
    rayOut.setAttribute("stroke-dasharray", d.isTIR ? "5 4" : "none");

    loupeVal.textContent = d.isTIR ? "TIR FAULT" : `δ = ${d.deviationDeg.toFixed(2)}°`;
    loupeSub.textContent = d.isTIR ? `r₂=${d.angleR2Deg.toFixed(1)}° > 41.8°` : `i=${d.angleIncidenceDeg.toFixed(0)}° · e=${d.angleEDeg.toFixed(1)}°`;
    loupeG.setAttribute("data-loupe-value", d.isTIR ? "TIR" : d.deviationDeg.toFixed(1));
    if (d.isTIR) {
      curveDot.setAttribute("display", "none");
    } else {
      curveDot.setAttribute("display", "block");
      curveDot.setAttribute("cx", mapX(d.angleIncidenceDeg).toFixed(1));
      curveDot.setAttribute("cy", mapY(d.deviationDeg).toFixed(1));
    }

    if (d.faults.length) {
      const f = d.faults[0];
      const stroke = f.code === "total_internal_reflection_small_i" ? "var(--accent-fault)" : "var(--accent-amber)";
      faultBadgeBg.setAttribute("display", "block"); faultBadgeBg.setAttribute("stroke", stroke);
      faultBadge.setAttribute("fill", stroke); faultBadge.textContent = FAULT_TITLES[f.code] || f.code;
    } else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }

    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound("fault");
    prevSig = sig;

    prismComp.render({ prismAngleDeg: 60, refractiveIndex: 1.5, angleIncidenceDeg: state.angleIncidenceDeg, dispersion: false });
    pinComp.render({ positionCm: Math.max(-40, Math.min(40, state.angleIncidenceDeg - 45)), heightCm: 6, isImagePin: false, parallaxOffsetPx: 0 });
    rayComp.render({ angle: state.angleIncidenceDeg, refractiveIndex: 1.5, n1: 1.0, n2: 1.5 });

    tel.get("i").textContent = `${d.angleIncidenceDeg.toFixed(0)}°`;
    tel.get("e").textContent = d.isTIR ? "TIR" : `${d.angleEDeg.toFixed(1)}°`;
    tel.get("d").textContent = d.isTIR ? "—" : `${d.deviationDeg.toFixed(2)}°`;
    tel.get("mu").textContent = d.isTIR ? "—" : d.muEst.toFixed(3);
    statusEl.textContent = d.isTIR ? "TIR: r₂ exceeds critical angle" : `i=${d.angleIncidenceDeg.toFixed(0)}° · δ=${d.deviationDeg.toFixed(2)}° · μ≈${d.muEst.toFixed(3)}`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "prm-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { prismComp.resize?.(); pinComp.resize?.(); rayComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      prismComp.destroy?.(); pinComp.destroy?.(); rayComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
