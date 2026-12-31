import { BOUNDS, evaluate, intensityAtY } from "./sim.js";
import {
  mountSlitDiffractionRig,
  mountScreen
} from "../../../instruments/optics/instruments.js";
import {
  prepareCanvasFrame,
  withCanvasLifecycle,
  observeCanvasResize
} from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 112;
const SLIDE_X1 = 592;
const SLIDE_Y = 440;
const LOUPE = { cx: 800, cy: 190, r: 121, inner: 115 };
const FAULT_TITLES = {
  slit_too_wide_geometric_shadow: "SLIT TOO WIDE (a ≥ 1.20 mm) — GEOMETRIC SHADOW"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch {
    return fallback;
  }
}

function xForSlit(a) {
  const frac = (a - BOUNDS.slit_width_mm.min) / (BOUNDS.slit_width_mm.max - BOUNDS.slit_width_mm.min);
  return SLIDE_X0 + Math.max(0, Math.min(1, frac)) * (SLIDE_X1 - SLIDE_X0);
}

function slitForX(x) {
  const frac = (x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0);
  return BOUNDS.slit_width_mm.min + Math.max(0, Math.min(1, frac)) * (BOUNDS.slit_width_mm.max - BOUNDS.slit_width_mm.min);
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
.sd-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.sd-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.sd-layout{grid-template-columns:1fr}}
.sd-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.sd-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.sd-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.sd-bench-hint{font-size:11.5px;color:var(--text-muted)}
.sd-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.sd-companions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media(max-width:640px){.sd-companions{grid-template-columns:1fr}}
.sd-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.sd-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.sd-section,.sd-status,.sd-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.sd-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.sd-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.sd-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.sd-control{display:flex;flex-direction:column;gap:6px;margin-bottom:10px}
.sd-control-head{display:flex;justify-content:space-between;font-size:12.5px;color:var(--text-secondary)}
.sd-control-head output{font-family:var(--font-mono);color:var(--accent-primary);font-weight:700}
.sd-control input[type=range]{width:100%;accent-color:var(--accent-primary)}
.sd-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:4px}
.sd-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:11px;cursor:pointer}
.sd-nudges button:hover{border-color:var(--accent-primary)}
.sd-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.sd-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.sd-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.sd-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.sd-faults{display:flex;flex-direction:column;gap:8px}
.sd-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.sd-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.sd-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.sd-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Single-slit Fraunhofer diffraction intensity curve" });
  const pts = [];
  for (let i = 0; i <= 120; i += 1) {
    const x = 180 + (i / 120) * 360;
    const u = (i / 120 - 0.5) * 6 * Math.PI;
    const val = Math.abs(u) < 1e-4 ? 1 : (Math.sin(u) / u) ** 2;
    const y = 184 - val * 116;
    pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
  }
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("SINGLE-SLIT DIFFRACTION · I(θ) = I₀ (sin β / β)²", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("line", { x1: 180, y1: 184, x2: 540, y2: 184, stroke: "var(--text-muted)", "stroke-width": 1.2 }),
    nsEl("polyline", { points: pts.join(" "), fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2.8 }),
    nsText("Central maximum width W = 2λD / a · dark minima at a sin θ = nλ", { x: 360, y: 218, fill: "var(--text-muted)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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

  const root = el("div", { class: "sd-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const boardHost = h("div", { class: "sd-board", "data-bench-board": "single-slit-diffraction" });
  const cRig = h("div", { class: "sd-comp" });
  const cScreen = h("div", { class: "sd-comp" });
  const bench = h("section", { class: "sd-bench", "aria-label": "Single-slit diffraction bench" },
    h("div", { class: "sd-bench-head" },
      h("span", { class: "sd-bench-title", text: "WAVE OPTICS · SINGLE-SLIT DIFFRACTION BENCH" }),
      h("span", { class: "sd-bench-hint", text: "Drag slit slider ◂ ▸ · arrows ±0.05 mm · Shift ±0.20 mm · Home/End" })
    ),
    boardHost,
    h("div", { class: "sd-companions" }, cRig, cScreen)
  );

  const statusEl = h("div", { class: "sd-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "sd-faults", role: "alert" });
  const advisoryHost = h("div");
  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const fmt = (v) => `${Number(v).toFixed(digits)} ${unit}`;
    on(input, "input", () => { output.textContent = fmt(input.value); api.dispatch({ type: "set", key, value: Number(input.value) }); });
    on(input, "change", () => api.playSound?.("click"));
    sliders.set(key, { input, output, fmt });
    return h("label", { class: "sd-control" }, h("span", { class: "sd-control-head" }, h("span", { text: label }), output), input);
  }

  const controlsSection = h("section", { class: "sd-section" },
    h("h3", { text: "Live Controls" }),
    makeSlider({ key: "slit_width_mm", label: "Slit width a", unit: "mm", min: 0.05, max: 2.0, step: 0.05, digits: 2 }),
    makeSlider({ key: "wavelength_nm", label: "Wavelength λ", unit: "nm", min: 400, max: 700, step: 1, digits: 0 }),
    makeSlider({ key: "screen_distance_m", label: "Screen distance D", unit: "m", min: 0.5, max: 2.0, step: 0.1, digits: 2 }),
    h("div", { class: "sd-nudges" }, ...[["0.15 mm", 0.15], ["0.20 mm", 0.2], ["1.50 mm", 1.5]].map(([lbl, val]) => el("button", {
      type: "button",
      onclick: () => { api.dispatch({ type: "set", key: "slit_width_mm", value: val }); api.playSound?.("click"); }
    }, lbl)))
  );

  const tel = new Map();
  const telemetrySection = h("section", { class: "sd-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "sd-telemetry" }, [["w", "Width W"], ["y1", "1st min y₁"], ["th", "2θ₁"], ["ia", "1 / a"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );

  root.append(h("div", { class: "sd-layout" }, bench, h("aside", { class: "sd-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState();
  const initD = evaluate(initial);
  const rigComp = mountSlitDiffractionRig(cRig, {
    slitWidthMm: initD.slit_width_mm,
    wavelengthNm: initD.wavelength_nm,
    screenDistanceM: initD.screen_distance_m
  });
  const screenComp = mountScreen(cScreen, {
    positionCm: 30,
    focusSharpness: initD.is_shadow_fault ? 0.3 : 1,
    imageHeightCm: 4,
    inverted: false,
    brightness: 0.9
  });

  // 960×560 SVG bench
  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Single-slit diffraction 960 by 560 bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Laser housing
    nsEl("rect", { x: 46, y: 204, width: 92, height: 48, rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    nsText("LASER", { x: 92, y: 233, fill: "var(--accent-amber)", "font-size": 10.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Incoming collimated beam
    nsEl("line", { x1: 138, y1: 228, x2: 244, y2: 228, stroke: "var(--accent-amber)", "stroke-width": 5, opacity: 0.85 }),
    // Optical axis line
    nsEl("line", { x1: 244, y1: 228, x2: 486, y2: 228, stroke: "var(--text-muted)", "stroke-width": 1, "stroke-dasharray": "4 4" }),
    // Slit baffle labels
    nsText("SINGLE SLIT", { x: 252, y: 66, fill: "var(--accent-primary)", "font-size": 9.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("SCREEN", { x: 516, y: 66, fill: "var(--accent-primary)", "font-size": 9.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Observation screen frame (x = 486..546, y = 80..376)
    nsEl("rect", { x: 486, y: 80, width: 60, height: 296, rx: 4, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    // Slider rail for slit width a
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("0.05 mm", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("1.20 mm (shadow)", { x: xForSlit(1.2), y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("2.00 mm", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  const upperBaffle = nsEl("rect", { x: 244, y: 80, width: 16, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 });
  const lowerBaffle = nsEl("rect", { x: 244, width: 16, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 });
  boardSvg.append(upperBaffle, lowerBaffle);

  const slitHandle = nsEl("g", {
    "data-interactive-handle": "slit-width-slider", tabindex: "0", role: "slider",
    "aria-label": "Single slit width in millimetres", "aria-valuemin": "0.05", "aria-valuemax": "2.00",
    "aria-valuenow": String(initD.slit_width_mm), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("a", { x: 0, y: SLIDE_Y + 4, fill: "var(--bg-app)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(slitHandle);

  // Cream r=115 optical loupe
  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "6.33" });
  const loupeVal = nsText("W = 6.33 mm", { x: LOUPE.cx, y: 186, fill: "var(--inst-ink)", "font-size": 16, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("y₁ = ±3.17 mm", { x: LOUPE.cx, y: 214, fill: "var(--inst-ink)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeMeta = nsText("a=0.20mm · λ=633nm", { x: LOUPE.cx, y: 238, fill: "var(--inst-ink)", "font-size": 10, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("CENTRAL MAXIMUM", { x: LOUPE.cx, y: 122, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 1.0, opacity: 0.85 }),
    nsText("×2.0 LOUPE", { x: LOUPE.cx, y: 138, fill: "var(--inst-ink)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.72 }),
    loupeVal, loupeSub, loupeMeta
  );
  boardSvg.append(loupeG);

  // Live intensity plot card bottom right (x = 684..916, y = 330..456)
  const plotLine = nsEl("polyline", { fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2.2 });
  boardSvg.append(
    nsEl("rect", { x: 684, y: 330, width: 232, height: 126, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsText("I(θ) = I₀ (sin β / β)²", { x: 800, y: 352, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsEl("line", { x1: 704, y1: 434, x2: 896, y2: 434, stroke: "var(--text-muted)", "stroke-width": 1.2 }),
    plotLine,
    nsText("Screen position y (±10 mm)", { x: 800, y: 448, fill: "var(--text-muted)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  // Fault badge cleanly below wood base (y = 542)
  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated wavefronts and Fraunhofer diffraction fringe intensity band");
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
    const amber = getCssVar("--accent-amber", "");
    const faultCol = getCssVar("--accent-fault", "");

    // 1. Expanding Huygens wavefront arcs between slit (x=260) and screen (x=486)
    ctx.save();
    ctx.beginPath();
    ctx.rect(260, 82, 224, 292);
    ctx.clip();
    ctx.strokeStyle = d.is_shadow_fault ? amber : primary;
    ctx.lineWidth = 1.6;
    for (let k = 0; k < 5; k += 1) {
      const r = 18 + (((t * 78) + k * 46) % 230);
      ctx.globalAlpha = Math.max(0.12, 0.72 * (1 - r / 240));
      ctx.beginPath();
      ctx.arc(260, 228, r, -0.78, 0.78);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Diffraction fringe intensity band inside screen frame (x=490..542, y=84..372)
    ctx.save();
    ctx.beginPath();
    ctx.rect(490, 84, 52, 288);
    ctx.clip();
    const barColor = d.is_shadow_fault ? amber : primary;
    for (let py = 84; py < 372; py += 2) {
      const yMm = ((py - 228) / 144) * 10;
      const inten = intensityAtY(yMm, state);
      ctx.fillStyle = barColor;
      ctx.globalAlpha = Math.max(0.03, Math.pow(inten, 0.75));
      ctx.fillRect(490, py, 52, 2);
    }
    ctx.restore();

    // 3. Strictly gated geometric shadow fault highlight
    if (d.faults.some((f) => f.code === "slit_too_wide_geometric_shadow")) {
      ctx.strokeStyle = amber || faultCol;
      ctx.lineWidth = 3;
      ctx.globalAlpha = 0.5 + 0.35 * Math.sin(t * 7);
      ctx.strokeRect(486, 80, 60, 296);
    }
    ctx.restore();
  };

  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize();
  canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => {
    const r = boardSvg.getBoundingClientRect();
    return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForSlit(0.2);
  };
  on(slitHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.();
    api.dispatch({ type: "set", key: "slit_width_mm", value: slitForX(svgX(e.clientX)) });
  });
  on(slitHandle, "pointermove", (e) => {
    if (!dragging) return;
    api.dispatch({ type: "set", key: "slit_width_mm", value: slitForX(svgX(e.clientX)) });
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    api.playSound?.("click");
  };
  on(slitHandle, "pointerup", endDrag);
  on(slitHandle, "pointercancel", endDrag);
  on(slitHandle, "keydown", (e) => {
    const step = e.shiftKey ? 0.2 : 0.05;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "slit-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "slit-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "slit_width_mm", value: BOUNDS.slit_width_mm.min }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "slit_width_mm", value: BOUNDS.slit_width_mm.max }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) {
      faultHost.append(h("div", { class: "sd-fault", "data-fault": f.code },
        h("strong", { text: FAULT_TITLES[f.code] || f.code }),
        h("p", { text: `${f.message} ${f.hint}` })
      ));
    }
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Slit reset to 0.20 mm"); };
    b.addEventListener("click", fn);
    faultResetCleanup = () => b.removeEventListener("click", fn);
    faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, r] of sliders.entries()) { r.input.value = String(state[k]); r.output.textContent = r.fmt(state[k]); }

    // Slit aperture gap scales visibly with slit width
    const gapPx = Math.max(8, Math.min(82, d.slit_width_mm * 40));
    upperBaffle.setAttribute("height", Math.max(40, 148 - gapPx / 2).toFixed(1));
    lowerBaffle.setAttribute("y", (228 + gapPx / 2).toFixed(1));
    lowerBaffle.setAttribute("height", Math.max(40, 148 - gapPx / 2).toFixed(1));

    slitHandle.setAttribute("transform", `translate(${xForSlit(d.slit_width_mm).toFixed(1)}, 0)`);
    slitHandle.setAttribute("aria-valuenow", String(d.slit_width_mm));

    // Update SVG I(theta) curve
    const pts = [];
    for (let i = 0; i <= 96; i += 1) {
      const yMm = -10 + (i / 96) * 20;
      const inten = intensityAtY(yMm, state);
      const px = 704 + (i / 96) * 192;
      const py = 434 - inten * 66;
      pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
    }
    plotLine.setAttribute("points", pts.join(" "));
    plotLine.setAttribute("stroke", d.is_shadow_fault ? "var(--accent-amber)" : "var(--accent-primary)");

    loupeVal.textContent = d.is_shadow_fault ? "GEOM SHADOW" : `W = ${d.central_max_width_mm.toFixed(2)} mm`;
    loupeSub.textContent = `y₁ = ±${d.first_min_y_mm.toFixed(2)} mm`;
    loupeMeta.textContent = `a=${d.slit_width_mm.toFixed(2)}mm · λ=${d.wavelength_nm}nm`;
    loupeG.setAttribute("data-loupe-value", d.is_shadow_fault ? "SHADOW" : d.central_max_width_mm.toFixed(2));

    if (d.faults.length) {
      faultBadgeBg.setAttribute("display", "block");
      faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code;
    } else {
      faultBadgeBg.setAttribute("display", "none");
      faultBadge.textContent = "";
    }

    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;

    rigComp.render?.({
      slitWidthMm: d.slit_width_mm,
      wavelengthNm: d.wavelength_nm,
      screenDistanceM: d.screen_distance_m
    });
    screenComp.render?.({
      positionCm: Math.min(40, Math.max(-40, Math.round((d.screen_distance_m - 0.5) * 26))),
      focusSharpness: d.is_shadow_fault ? 0.3 : 1,
      imageHeightCm: Math.max(1, Math.min(10, d.central_max_width_mm)),
      inverted: false,
      brightness: d.is_shadow_fault ? 0.55 : 0.92
    });

    tel.get("w").textContent = `${d.central_max_width_mm.toFixed(2)} mm`;
    tel.get("y1").textContent = `±${d.first_min_y_mm.toFixed(2)} mm`;
    tel.get("th").textContent = `${d.angular_width_deg.toFixed(3)}°`;
    tel.get("ia").textContent = `${d.inv_slit_mm.toFixed(2)} mm⁻¹`;
    statusEl.textContent = d.is_shadow_fault ? "Geometric shadow: narrow slit a" : `a=${d.slit_width_mm.toFixed(2)} mm · W=${d.central_max_width_mm.toFixed(2)} mm`;

    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) {
      advisoryHost.append(h("p", { class: "sd-advisory", text: msg }));
    }
  }

  render(initial, initD);
  return {
    render,
    resize() { rigComp.resize?.(); screenComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      rigComp.destroy?.(); screenComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
