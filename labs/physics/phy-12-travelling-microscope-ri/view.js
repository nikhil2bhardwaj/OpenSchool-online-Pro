import { BOUNDS, evaluate } from "./sim.js";
import { mountTravellingMicroscope } from "../../../instruments/mechanics/instruments.js";
import { mountGlassSlab } from "../../../instruments/optics/instruments.js";
import {
  prepareCanvasFrame,
  withCanvasLifecycle,
  observeCanvasResize
} from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const TRACK_TOP = 104;
const TRACK_BOT = 432;
const H_MIN = BOUNDS.microscope_height_cm.min;
const H_MAX = BOUNDS.microscope_height_cm.max;
const LOUPE = { cx: 795, cy: 196, r: 121, inner: 115 };

const FAULT_TITLES = {
  focus_backlash_error: "RACK BACKLASH ERROR (+0.25 cm SHIFT ON R2)",
  swapped_R2_and_R3: "SWAPPED R2 AND R3 — APPARENT DEPTH NEGATIVE"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch {
    return fallback;
  }
}

function hToY(h) {
  const frac = (h - H_MIN) / (H_MAX - H_MIN);
  return TRACK_BOT - frac * (TRACK_BOT - TRACK_TOP);
}

function yToH(y) {
  const frac = (TRACK_BOT - y) / (TRACK_BOT - TRACK_TOP);
  return H_MIN + Math.max(0, Math.min(1, frac)) * (H_MAX - H_MIN);
}

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "text") node.textContent = String(v);
    else if (k === "checked") node.checked = Boolean(v);
    else if (k.startsWith("on") && typeof v === "function") {
      const t = k.slice(2).toLowerCase();
      node.addEventListener(t, v);
      if (typeof h._onAdd === "function") h._onAdd(node, t, v);
    } else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  for (const ch of children.flat()) {
    if (ch === undefined || ch === null || ch === false) continue;
    node.append(ch instanceof Node ? ch : document.createTextNode(String(ch)));
  }
  return node;
}

function nsEl(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  }
  for (const ch of children) if (ch) node.append(ch);
  return node;
}

function nsText(str, attrs = {}) {
  const node = nsEl("text", attrs);
  node.textContent = str;
  return node;
}

const STYLE_TEXT = `
.tm-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.tm-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.tm-layout{grid-template-columns:1fr}}
.tm-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.tm-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.tm-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.tm-bench-hint{font-size:11.5px;color:var(--text-muted)}
.tm-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.tm-companions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media(max-width:640px){.tm-companions{grid-template-columns:1fr}}
.tm-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.tm-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.tm-section,.tm-status,.tm-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.tm-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.tm-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.tm-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.tm-control{display:flex;flex-direction:column;gap:6px;margin-bottom:10px}
.tm-control-head{display:flex;justify-content:space-between;font-size:12.5px;color:var(--text-secondary)}
.tm-control-head output{font-family:var(--font-mono);color:var(--accent-primary);font-weight:700}
.tm-control input[type=range]{width:100%;accent-color:var(--accent-primary)}
.tm-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:10px}
.tm-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:11px;cursor:pointer}
.tm-nudges button:hover{border-color:var(--accent-primary)}
.tm-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.tm-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.tm-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.tm-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.tm-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.tm-faults{display:flex;flex-direction:column;gap:8px}
.tm-fault{background:var(--bg-panel);border:1px solid var(--accent-fault);border-radius:10px;padding:10px}
.tm-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-fault);margin-bottom:4px}
.tm-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.tm-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-fault);color:var(--accent-fault);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Real and apparent depth in a glass slab using a travelling microscope" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("TRAVELLING MICROSCOPE · μ = (R3 − R1) / (R3 − R2)", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("rect", { x: 240, y: 74, width: 240, height: 112, rx: 4, fill: "var(--accent-primary)", opacity: 0.16, stroke: "var(--accent-primary)", "stroke-width": 2.5 }),
    nsEl("line", { x1: 210, y1: 186, x2: 520, y2: 186, stroke: "var(--text-muted)", "stroke-dasharray": "4 4" }),
    nsEl("line", { x1: 210, y1: 148, x2: 520, y2: 148, stroke: "var(--accent-success)", "stroke-dasharray": "4 4" }),
    nsEl("line", { x1: 210, y1: 74, x2: 520, y2: 74, stroke: "var(--accent-amber)", "stroke-dasharray": "4 4" }),
    nsText("R3 (powder)", { x: 528, y: 78, fill: "var(--accent-amber)", "font-size": 11, "font-family": "var(--font-mono)" }),
    nsText("R2 (apparent)", { x: 528, y: 152, fill: "var(--accent-success)", "font-size": 11, "font-family": "var(--font-mono)" }),
    nsText("R1 (paper mark)", { x: 528, y: 190, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)" }),
    nsText("t = 6.0 cm, μ = 1.50 → R1 = 2.00 cm, R2 = 4.00 cm, R3 = 8.00 cm", { x: 360, y: 222, fill: "var(--text-muted)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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

  const root = el("div", { class: "tm-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const boardHost = h("div", { class: "tm-board", "data-bench-board": "travelling-microscope-ri" });
  const cMicro = h("div", { class: "tm-comp" });
  const cSlab = h("div", { class: "tm-comp" });
  const bench = h("section", { class: "tm-bench", "aria-label": "Travelling microscope glass slab bench" },
    h("div", { class: "tm-bench-head" },
      h("span", { class: "tm-bench-title", text: "TRAVELLING MICROSCOPE · REAL & APPARENT DEPTH" }),
      h("span", { class: "tm-bench-hint", text: "Drag carriage ↕ · arrows ±0.1 cm · Shift ±0.5 cm · Home/End" })
    ),
    boardHost,
    h("div", { class: "tm-companions" }, cMicro, cSlab)
  );

  const statusEl = h("div", { class: "tm-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "tm-faults", role: "alert" });
  const advisoryHost = h("div");
  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const fmt = (v) => `${Number(v).toFixed(digits)} ${unit}`;
    on(input, "input", () => { output.textContent = fmt(input.value); api.dispatch({ type: "set", key, value: Number(input.value) }); });
    on(input, "change", () => api.playSound?.("click"));
    sliders.set(key, { input, output, fmt });
    return h("label", { class: "tm-control" }, h("span", { class: "tm-control-head" }, h("span", { text: label }), output), input);
  }
  const toggles = new Map();
  function makeToggle(key, label) {
    const input = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(input, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, input);
    return h("label", { class: "tm-toggle" }, input, h("span", { text: label }));
  }

  const controlsSection = h("section", { class: "tm-section" },
    h("h3", { text: "Live Controls" }),
    makeSlider({ key: "slab_thickness_cm", label: "Slab thickness t", unit: "cm", min: 3, max: 9, step: 0.5, digits: 1 }),
    makeSlider({ key: "microscope_height_cm", label: "Focus height h", unit: "cm", min: 1, max: 12, step: 0.1, digits: 1 }),
    h("div", { class: "tm-nudges" }, ...["R1", "R2", "R3"].map((plane) => el("button", {
      type: "button",
      onclick: () => { api.dispatch({ type: "focus-plane", plane }); api.playSound?.("click"); }
    }, `Focus ${plane}`))),
    makeToggle("backlash_error", "Rack backlash error (fault)"),
    makeToggle("swap_r2_r3", "Swap R2 and R3 (fault)")
  );

  const tel = new Map();
  const telemetrySection = h("section", { class: "tm-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "tm-telemetry" }, [["r1", "R1 (paper)"], ["r2", "R2 (slab)"], ["r3", "R3 (powder)"], ["mu", "Index μ"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );

  root.append(h("div", { class: "tm-layout" }, bench, h("aside", { class: "tm-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState();
  const initD = evaluate(initial);
  const microComp = mountTravellingMicroscope(cMicro, { magnification: 40, focus: initD.microscope_height_cm - 4.0 });
  cMicro.querySelectorAll("[data-loupe]").forEach((node) => node.removeAttribute?.("data-loupe"));
  const slabComp = mountGlassSlab(cSlab, { thicknessCm: initD.slab_thickness_cm, refractiveIndex: 1.5, angleIncidenceDeg: 28 });

  // 960×560 SVG bench
  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Travelling microscope 960 by 560 bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Cast-iron pillar & scale
    nsEl("rect", { x: 130, y: 452, width: 204, height: 18, rx: 4, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }),
    nsEl("rect", { x: 158, y: 74, width: 24, height: 378, rx: 4, fill: "var(--bg-panel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    nsText("SCALE (cm)", { x: 170, y: 58, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  for (let val = 1; val <= 12; val += 1) {
    const ty = hToY(val);
    boardSvg.append(
      nsEl("line", { x1: 150, y1: ty, x2: 158, y2: ty, stroke: "var(--text-muted)", "stroke-width": 1.2 }),
      nsText(String(val), { x: 142, y: ty + 3.5, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "end" })
    );
  }

  // Dynamic apparatus elements
  const paperPlate = nsEl("rect", { x: 344, width: 224, height: 12, rx: 2, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 });
  const paperLbl = nsText("Paper cross-mark", { x: 456, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const slabRect = nsEl("rect", { x: 364, width: 184, rx: 3, fill: "var(--accent-primary)", opacity: 0.16, stroke: "var(--accent-primary)", "stroke-width": 2.2 });
  const slabLbl = nsText("", { x: 456, fill: "var(--accent-primary)", "font-size": 10.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const powderGroup = nsEl("g", {});
  const lineR1 = nsEl("line", { x1: 182, x2: 584, stroke: "var(--text-muted)", "stroke-width": 1, "stroke-dasharray": "4 4" });
  const lblR1 = nsText("", { x: 590, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)" });
  const lineR2 = nsEl("line", { x1: 182, x2: 584, stroke: "var(--accent-success)", "stroke-width": 1.2, "stroke-dasharray": "4 4" });
  const lblR2 = nsText("", { x: 590, fill: "var(--accent-success)", "font-size": 9.5, "font-family": "var(--font-mono)", "font-weight": 700 });
  const lineR3 = nsEl("line", { x1: 182, x2: 584, stroke: "var(--accent-amber)", "stroke-width": 1.2, "stroke-dasharray": "4 4" });
  const lblR3 = nsText("", { x: 590, fill: "var(--accent-amber)", "font-size": 9.5, "font-family": "var(--font-mono)", "font-weight": 700 });

  const armRect = nsEl("rect", { x: 182, width: 256, height: 14, rx: 3, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.5 });
  const tubeRect = nsEl("rect", { x: 438, width: 36, height: 68, rx: 5, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 });
  const lensCone = nsEl("polygon", { fill: "var(--inst-bezel)" });

  boardSvg.append(paperPlate, paperLbl, slabRect, slabLbl, powderGroup, lineR1, lblR1, lineR2, lblR2, lineR3, lblR3, armRect, tubeRect, lensCone);

  // Interactive vertical carriage handle
  const carriageHandle = nsEl("g", {
    "data-interactive-handle": "microscope-height-slider", tabindex: "0", role: "slider",
    "aria-label": "Microscope focus height in centimetres", "aria-valuemin": String(H_MIN), "aria-valuemax": String(H_MAX),
    "aria-valuenow": String(initD.microscope_height_cm), "aria-orientation": "vertical", style: "cursor: ns-resize;"
  }, [
    nsEl("rect", { x: -22, y: -13, width: 44, height: 26, rx: 6, fill: "var(--inst-brass)", stroke: "var(--bg-app)", "stroke-width": 2 }),
    nsText("h", { x: 0, y: 4, fill: "var(--bg-app)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(carriageHandle);

  // Cream r=115 eyepiece loupe
  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "1.500" });
  const loupeTitle = nsText("EYEPIECE · R2", { x: LOUPE.cx, y: 122, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 1.0, opacity: 0.85 });
  const loupeVal = nsText("μ = 1.500", { x: LOUPE.cx, y: 262, fill: "var(--inst-ink)", "font-size": 16, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("h = 4.00 cm", { x: LOUPE.cx, y: 282, fill: "var(--inst-ink)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeReticleG = nsEl("g", { opacity: 0.72 });
  loupeReticleG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: 54, fill: "none", stroke: "var(--inst-ink)", "stroke-width": 1.2 }),
    nsEl("line", { x1: LOUPE.cx - 54, y1: LOUPE.cy, x2: LOUPE.cx + 54, y2: LOUPE.cy, stroke: "var(--inst-ink)", "stroke-width": 1 }),
    nsEl("line", { x1: LOUPE.cx, y1: LOUPE.cy - 54, x2: LOUPE.cx, y2: LOUPE.cy + 54, stroke: "var(--inst-ink)", "stroke-width": 1 })
  );
  for (let i = -3; i <= 3; i += 1) {
    if (i === 0) continue;
    const d = i * 14;
    loupeReticleG.append(
      nsEl("line", { x1: LOUPE.cx + d, y1: LOUPE.cy - 4, x2: LOUPE.cx + d, y2: LOUPE.cy + 4, stroke: "var(--inst-ink)", "stroke-width": 1 }),
      nsEl("line", { x1: LOUPE.cx - 4, y1: LOUPE.cy + d, x2: LOUPE.cx + 4, y2: LOUPE.cy + d, stroke: "var(--inst-ink)", "stroke-width": 1 })
    );
  }
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    loupeReticleG,
    loupeTitle, loupeVal, loupeSub
  );
  boardSvg.append(loupeG);

  // Summary box right side below loupe
  const sumReal = nsText("", { x: 795, y: 392, fill: "var(--accent-primary)", "font-size": 11.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const sumApp = nsText("", { x: 795, y: 414, fill: "var(--accent-success)", "font-size": 11.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const sumShift = nsText("", { x: 795, y: 436, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 682, y: 344, width: 226, height: 108, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsText("REAL vs APPARENT DEPTH", { x: 795, y: 368, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    sumReal, sumApp, sumShift
  );

  // Fault badge cleanly below wood base (y = 542)
  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-fault)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated eyepiece reticle and refracted ray pulses");
  const svgHost = document.createElement("div");
  svgHost.style.cssText = "position:relative;z-index:1;";
  svgHost.append(boardSvg);
  boardHost.append(canvas, svgHost);

  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    const scale = Math.min(width / 960, height / 560);
    ctx.save();
    ctx.translate((width - 960 * scale) / 2, (height - 560 * scale) / 2);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, 960, 560);
    ctx.clip();

    const state = api.getState();
    const d = evaluate(state);
    const t = (elapsed || 0) / 1000;
    const primary = getCssVar("--accent-primary", "");
    const positive = getCssVar("--accent-success", "");
    const amber = getCssVar("--accent-amber", "");
    const faultCol = getCssVar("--accent-fault", "");
    const ink = getCssVar("--inst-ink", "");

    const hasSwap = d.faults.some((f) => f.code === "swapped_R2_and_R3");
    const hasBacklash = d.faults.some((f) => f.code === "focus_backlash_error");

    // 1. Clipped eyepiece reticle view inside cream loupe
    ctx.save();
    ctx.beginPath();
    ctx.arc(LOUPE.cx, LOUPE.cy, 88, 0, Math.PI * 2);
    ctx.clip();
    const blur = (1 - d.sharpness) * 10;
    const pulse = Math.sin(t * 4) * 2.2;
    ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.25;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(LOUPE.cx - 82, LOUPE.cy);
    ctx.lineTo(LOUPE.cx + 82, LOUPE.cy);
    ctx.moveTo(LOUPE.cx, LOUPE.cy - 82);
    ctx.lineTo(LOUPE.cx, LOUPE.cy + 82);
    ctx.stroke();
    ctx.globalAlpha = 0.92;
    if (d.active_plane === "R3") {
      ctx.fillStyle = amber;
      for (let i = 0; i < 10; i += 1) {
        const ang = (i / 10) * Math.PI * 2;
        const rad = 18 + (i % 3) * 14 + pulse * 0.4;
        ctx.beginPath();
        ctx.arc(LOUPE.cx + Math.cos(ang) * rad, LOUPE.cy + Math.sin(ang) * rad, 3 + blur * 0.25, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.strokeStyle = hasSwap ? faultCol : (d.active_plane === "R2" ? positive : ink);
      ctx.lineWidth = 3.6 + blur * 0.65;
      ctx.beginPath();
      ctx.moveTo(LOUPE.cx - 24 - pulse, LOUPE.cy - 24 - pulse);
      ctx.lineTo(LOUPE.cx + 24 + pulse, LOUPE.cy + 24 + pulse);
      ctx.moveTo(LOUPE.cx - 24 - pulse, LOUPE.cy + 24 + pulse);
      ctx.lineTo(LOUPE.cx + 24 + pulse, LOUPE.cy - 24 - pulse);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Clipped optical axis ray pulse from mark through slab
    const r1Y = hToY(d.r1_cm);
    const r2Y = hToY(d.r2_true_cm);
    const r3Y = hToY(d.r3_true_cm);
    ctx.save();
    ctx.beginPath();
    ctx.rect(350, 74, 212, 390);
    ctx.clip();
    ctx.strokeStyle = hasSwap ? faultCol : primary;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.moveTo(456, r1Y); ctx.lineTo(436, r3Y); ctx.lineTo(426, r3Y - 34);
    ctx.moveTo(456, r1Y); ctx.lineTo(476, r3Y); ctx.lineTo(486, r3Y - 34);
    ctx.stroke();
    const u = (t * 0.8) % 1;
    const py = r1Y - u * Math.max(24, r1Y - r3Y + 26);
    ctx.fillStyle = hasSwap ? faultCol : positive;
    ctx.globalAlpha = 0.95;
    ctx.beginPath();
    ctx.arc(456, py, 4.2, 0, Math.PI * 2);
    ctx.fill();

    if (hasBacklash) {
      ctx.strokeStyle = amber;
      ctx.lineWidth = 2.8;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 7);
      ctx.strokeRect(426, r2Y - 12, 60, 24);
    }
    if (hasSwap) {
      ctx.strokeStyle = faultCol;
      ctx.lineWidth = 3.2;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 8);
      ctx.strokeRect(362, r3Y - 6, 188, Math.max(24, r1Y - r3Y + 12));
    }
    ctx.restore();
    ctx.restore();
  };

  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize();
  canvasLifecycle.start();

  let dragging = false;
  const svgY = (cy) => {
    const r = boardSvg.getBoundingClientRect();
    return r && r.height > 0 ? ((cy - r.top) / r.height) * 560 : hToY(4.0);
  };
  on(carriageHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.();
    api.dispatch({ type: "set", key: "microscope_height_cm", value: yToH(svgY(e.clientY)) });
  });
  on(carriageHandle, "pointermove", (e) => {
    if (!dragging) return;
    api.dispatch({ type: "set", key: "microscope_height_cm", value: yToH(svgY(e.clientY)) });
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    api.playSound?.("click");
  };
  on(carriageHandle, "pointerup", endDrag);
  on(carriageHandle, "pointercancel", endDrag);
  on(carriageHandle, "keydown", (e) => {
    const step = e.shiftKey ? 0.5 : 0.1;
    if (e.key === "ArrowUp" || e.key === "ArrowRight") { e.preventDefault?.(); api.dispatch({ type: "height-adjust", delta: step }); }
    else if (e.key === "ArrowDown" || e.key === "ArrowLeft") { e.preventDefault?.(); api.dispatch({ type: "height-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "microscope_height_cm", value: H_MIN }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "microscope_height_cm", value: H_MAX }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) {
      faultHost.append(h("div", { class: "tm-fault", "data-fault": f.code },
        h("strong", { text: FAULT_TITLES[f.code] || f.code }),
        h("p", { text: `${f.message} ${f.hint}` })
      ));
    }
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn);
    faultResetCleanup = () => b.removeEventListener("click", fn);
    faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, r] of sliders.entries()) { r.input.value = String(state[k]); r.output.textContent = r.fmt(state[k]); }
    for (const [k, i] of toggles.entries()) i.checked = Boolean(state[k]);

    const r1Y = hToY(d.r1_cm);
    const r2Y = hToY(d.r2_true_cm);
    const r3Y = hToY(d.r3_true_cm);
    const hY = hToY(d.microscope_height_cm);
    const slabH = Math.max(24, r1Y - r3Y);
    const hasSwap = d.faults.some((f) => f.code === "swapped_R2_and_R3");

    paperPlate.setAttribute("y", r1Y.toFixed(1));
    paperLbl.setAttribute("y", (r1Y + 26).toFixed(1));
    slabRect.setAttribute("y", r3Y.toFixed(1));
    slabRect.setAttribute("height", slabH.toFixed(1));
    slabRect.setAttribute("stroke", hasSwap ? "var(--accent-fault)" : "var(--accent-primary)");
    slabLbl.setAttribute("y", Math.max(46, r3Y - 44).toFixed(1));
    slabLbl.textContent = `Glass Slab (t=${d.slab_thickness_cm.toFixed(1)} cm)`;

    powderGroup.replaceChildren();
    for (let i = 0; i < 9; i += 1) {
      powderGroup.append(nsEl("circle", { cx: 382 + i * 18.5, cy: (r3Y - 2).toFixed(1), r: 2.3, fill: "var(--accent-amber)" }));
    }

    lineR1.setAttribute("y1", r1Y.toFixed(1)); lineR1.setAttribute("y2", r1Y.toFixed(1));
    lblR1.setAttribute("y", (r1Y + 3.5).toFixed(1)); lblR1.textContent = `R1 ${d.r1_cm.toFixed(2)}`;
    lineR2.setAttribute("y1", r2Y.toFixed(1)); lineR2.setAttribute("y2", r2Y.toFixed(1));
    lblR2.setAttribute("y", (r2Y + 3.5).toFixed(1)); lblR2.textContent = `R2 ${d.r2_cm.toFixed(2)}`;
    lineR3.setAttribute("y1", r3Y.toFixed(1)); lineR3.setAttribute("y2", r3Y.toFixed(1));
    lblR3.setAttribute("y", (r3Y + 3.5).toFixed(1)); lblR3.textContent = `R3 ${d.r3_cm.toFixed(2)}`;

    armRect.setAttribute("y", (hY - 7).toFixed(1));
    tubeRect.setAttribute("y", (hY - 40).toFixed(1));
    lensCone.setAttribute("points", `444,${(hY + 28).toFixed(1)} 468,${(hY + 28).toFixed(1)} 462,${(hY + 42).toFixed(1)} 450,${(hY + 42).toFixed(1)}`);

    carriageHandle.setAttribute("transform", `translate(212, ${hY.toFixed(1)})`);
    carriageHandle.setAttribute("aria-valuenow", String(d.microscope_height_cm));

    loupeTitle.textContent = `EYEPIECE · ${d.active_plane}`;
    loupeVal.textContent = hasSwap ? "R2/R3 SWAP" : `μ = ${(d.measured_mu ?? 0).toFixed(3)}`;
    loupeSub.textContent = `h = ${d.microscope_height_cm.toFixed(2)} cm`;
    loupeG.setAttribute("data-loupe-value", hasSwap ? "FAULT" : (d.measured_mu ?? 0).toFixed(3));

    sumReal.textContent = `Real (R3−R1) = ${d.real_depth_cm.toFixed(2)} cm`;
    sumApp.setAttribute("fill", hasSwap ? "var(--accent-fault)" : "var(--accent-success)");
    sumApp.textContent = `App (R3−R2) = ${d.apparent_depth_cm.toFixed(2)} cm`;
    sumShift.textContent = `Shift Δ = ${d.normal_shift_cm.toFixed(2)} cm`;

    if (d.faults.length) {
      const f = d.faults[0];
      const stroke = f.code === "swapped_R2_and_R3" ? "var(--accent-fault)" : "var(--accent-amber)";
      faultBadgeBg.setAttribute("display", "block"); faultBadgeBg.setAttribute("stroke", stroke);
      faultBadge.setAttribute("fill", stroke); faultBadge.textContent = FAULT_TITLES[f.code] || f.code;
    } else {
      faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = "";
    }

    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;

    microComp.render?.({ magnification: 40, focus: Number((d.microscope_height_cm - 4.0).toFixed(2)) });
    cMicro.querySelectorAll("[data-loupe]").forEach((node) => node.removeAttribute?.("data-loupe"));
    slabComp.render?.({ thicknessCm: d.slab_thickness_cm, refractiveIndex: 1.5, angleIncidenceDeg: 28 });

    tel.get("r1").textContent = `${d.r1_cm.toFixed(2)} cm`;
    tel.get("r2").textContent = `${d.r2_cm.toFixed(2)} cm`;
    tel.get("r3").textContent = `${d.r3_cm.toFixed(2)} cm`;
    tel.get("mu").textContent = d.measured_mu === null ? "—" : d.measured_mu.toFixed(3);
    statusEl.textContent = hasSwap ? "FAULT: R2 and R3 swapped" : `t=${d.slab_thickness_cm.toFixed(1)} cm · μ=${(d.measured_mu ?? 0).toFixed(3)}`;

    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) {
      advisoryHost.append(h("p", { class: "tm-advisory", text: msg }));
    }
  }

  render(initial, initD);
  return {
    render,
    resize() { microComp.resize?.(); slabComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      microComp.destroy?.(); slabComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
