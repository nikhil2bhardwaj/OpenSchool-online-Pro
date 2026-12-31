import { BOUNDS, SAMPLES, evaluate } from "./sim.js";
import { mountTestTubeRack, mountDropperBottle } from "../../../instruments/chemistry/instruments.js";
import { mountRayTracer2D } from "../../../instruments/optics/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 150;
const SLIDE_X1 = 530;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  unstirred_suspension_settled_false_negative: "UNSTIRRED SUSPENSION — SETTLED FALSE NEGATIVE"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}

function xForSample(idx) {
  return SLIDE_X0 + (idx / 2) * (SLIDE_X1 - SLIDE_X0);
}
function sampleForX(x) {
  const frac = (x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0);
  return Math.max(0, Math.min(2, Math.round(frac * 2)));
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
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  for (const ch of children) if (ch) node.append(ch);
  return node;
}
function nsText(str, attrs = {}) {
  const node = nsEl("text", attrs);
  node.textContent = str;
  return node;
}

const STYLE_TEXT = `
.ty-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.ty-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.ty-layout{grid-template-columns:1fr}}
.ty-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.ty-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.ty-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.ty-bench-hint{font-size:11.5px;color:var(--text-muted)}
.ty-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.ty-companions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
@media(max-width:720px){.ty-companions{grid-template-columns:1fr}}
.ty-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.ty-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.ty-section,.ty-status,.ty-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.ty-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.ty-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.ty-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.ty-control{display:flex;flex-direction:column;gap:6px;margin-bottom:10px}
.ty-control-head{display:flex;justify-content:space-between;font-size:12.5px;color:var(--text-secondary)}
.ty-control-head output{font-family:var(--font-mono);color:var(--accent-primary);font-weight:700}
.ty-control input[type=range]{width:100%;accent-color:var(--accent-primary)}
.ty-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}
.ty-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:11px;cursor:pointer}
.ty-nudges button:hover{border-color:var(--accent-primary)}
.ty-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);cursor:pointer}
.ty-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ty-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.ty-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.ty-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.ty-faults{display:flex;flex-direction:column;gap:8px}
.ty-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.ty-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.ty-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.ty-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Tyndall effect across true solution, colloid, and suspension" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("TYNDALL EFFECT · True (<1 nm) · Colloid (1–1000 nm) · Suspension (>1000 nm)", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("rect", { x: 140, y: 66, width: 96, height: 120, rx: 12, fill: "var(--accent-primary)", opacity: 0.08, stroke: "var(--accent-primary)", "stroke-width": 2 }),
    nsEl("rect", { x: 312, y: 66, width: 96, height: 120, rx: 12, fill: "var(--accent-amber)", opacity: 0.25, stroke: "var(--accent-amber)", "stroke-width": 2 }),
    nsEl("rect", { x: 484, y: 66, width: 96, height: 120, rx: 12, fill: "var(--text-muted)", opacity: 0.3, stroke: "var(--text-muted)", "stroke-width": 2 }),
    nsEl("line", { x1: 80, y1: 126, x2: 640, y2: 126, stroke: "var(--accent-amber)", "stroke-width": 4, opacity: 0.7 }),
    nsText("No Cone", { x: 188, y: 212, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Bright Cone", { x: 360, y: 212, fill: "var(--accent-amber)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Opaque / Settles", { x: 532, y: 212, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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

  const root = el("div", { class: "ty-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const boardHost = h("div", { class: "ty-board", "data-bench-board": "true-colloid-suspension" });
  const cRack = h("div", { class: "ty-comp" });
  const cDrop = h("div", { class: "ty-comp" });
  const cRay = h("div", { class: "ty-comp" });
  const bench = h("section", { class: "ty-bench", "aria-label": "Tyndall effect test tube bench" },
    h("div", { class: "ty-bench-head" },
      h("span", { class: "ty-bench-title", text: "TYNDALL EFFECT · TRUE, COLLOID & SUSPENSION" }),
      h("span", { class: "ty-bench-hint", text: "Drag tube selector ◂ ▸ · arrows switch sample · Home/End" })
    ),
    boardHost,
    h("div", { class: "ty-companions" }, cRack, cDrop, cRay)
  );

  const statusEl = h("div", { class: "ty-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "ty-faults", role: "alert" });
  const advisoryHost = h("div");
  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const fmt = (v) => `${Number(v).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    on(input, "input", () => { output.textContent = fmt(input.value); api.dispatch({ type: "set", key, value: Number(input.value) }); });
    on(input, "change", () => api.playSound?.("click"));
    sliders.set(key, { input, output, fmt });
    return h("label", { class: "ty-control" }, h("span", { class: "ty-control-head" }, h("span", { text: label }), output), input);
  }
  const toggleEl = h("input", { type: "checkbox", "data-control": "unstirred_fault", checked: false });
  on(toggleEl, "change", () => { api.dispatch({ type: "toggle", key: "unstirred_fault" }); api.playSound?.("click"); });

  const controlsSection = h("section", { class: "ty-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "ty-nudges" }, ...[["True (A)", 0], ["Colloid (B)", 1], ["Susp. (C)", 2]].map(([l, idx]) => el("button", {
      type: "button", onclick: () => { api.dispatch({ type: "set", key: "sample_index", value: idx }); api.playSound?.("click"); }
    }, l))),
    makeSlider({ key: "beam_intensity", label: "Beam intensity", unit: "%", min: 20, max: 100, step: 5, digits: 0 }),
    h("label", { class: "ty-toggle" }, toggleEl, h("span", { text: "Unstirred settled fault" }))
  );

  const tel = new Map();
  const telemetrySection = h("section", { class: "ty-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "ty-telemetry" }, [["size", "Particle size"], ["scat", "Scattering"], ["tr", "Transmittance"], ["res", "Filter residue"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );

  root.append(h("div", { class: "ty-layout" }, bench, h("aside", { class: "ty-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const rackComp = mountTestTubeRack(cRack, { tubes: 3, fillColors: ["var(--accent-primary)", "var(--accent-amber)", "var(--text-muted)"] });
  const dropComp = mountDropperBottle(cDrop, { label: "STARCH SOL", fillLevel: 0.7 });
  const rayComp = mountRayTracer2D(cRay, { angle: 12, refractiveIndex: 1.33, n1: 1.0, n2: 1.33 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Tyndall effect 960 by 560 bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Laser pointer on left
    nsEl("rect", { x: 28, y: 214, width: 76, height: 34, rx: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    nsText("BEAM", { x: 66, y: 235, fill: "var(--accent-amber)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Rack base bar
    nsEl("rect", { x: 124, y: 372, width: 492, height: 14, rx: 4, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 })
  );

  // 3 test tubes at x = 210, 360, 510
  const tubeXs = [210, 360, 510];
  const tubeLabels = ["A · TRUE", "B · COLLOID", "C · SUSPENSION"];
  const tubeFrames = [];
  tubeXs.forEach((cx, i) => {
    const frame = nsEl("rect", { x: cx - 44, y: 120, width: 88, height: 252, rx: 14, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 });
    const liquid = nsEl("rect", { x: cx - 40, y: 158, width: 80, height: 210, rx: 10, fill: i === 0 ? "var(--accent-primary)" : (i === 1 ? "var(--accent-amber)" : "var(--text-muted)"), opacity: i === 0 ? 0.14 : (i === 1 ? 0.24 : 0.34) });
    tubeFrames.push(frame);
    boardSvg.append(frame, liquid, nsText(tubeLabels[i], { x: cx, y: 104, fill: "var(--text-secondary)", "font-size": 9.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }));
  });

  // Slider rail
  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("True", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Colloid", { x: xForSample(1), y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Suspension", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  const sampleHandle = nsEl("g", {
    "data-interactive-handle": "sample-selector-slider", tabindex: "0", role: "slider",
    "aria-label": "Select mixture tube", "aria-valuemin": "0", "aria-valuemax": "2",
    "aria-valuenow": String(initD.sample_index), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-amber)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("S", { x: 0, y: SLIDE_Y + 4, fill: "var(--bg-app)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(sampleHandle);

  // Cream r=115 optical loupe
  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "180" });
  const loupeTitle = nsText("COLLOID (1–1000 nm)", { x: LOUPE.cx, y: 120, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 });
  const loupeVal = nsText("64.8%", { x: LOUPE.cx, y: 266, fill: "var(--inst-ink)", "font-size": 16, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("TYNDALL SCATTER", { x: LOUPE.cx, y: 286, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.75 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    loupeTitle, loupeVal, loupeSub
  );
  boardSvg.append(loupeG);

  const infoBox = nsText("", { x: 798, y: 404, fill: "var(--accent-primary)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const infoSub = nsText("", { x: 798, y: 426, fill: "var(--text-secondary)", "font-size": 10, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 682, y: 360, width: 232, height: 86, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsText("ACTIVE TUBE PROFILE", { x: 798, y: 382, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    infoBox, infoSub
  );

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated Tyndall scattering beam and Brownian particle motion");
  const svgHost = document.createElement("div");
  svgHost.style.cssText = "position:relative;z-index:1;";
  svgHost.append(boardSvg);
  boardHost.append(canvas, svgHost);

  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    const scale = Math.min(width / 960, height / 560);
    ctx.save(); ctx.translate((width - 960 * scale) / 2, (height - 560 * scale) / 2); ctx.scale(scale, scale);
    ctx.beginPath(); ctx.rect(0, 0, 960, 560); ctx.clip();

    const state = api.getState(); const d = evaluate(state); const t = (elapsed || 0) / 1000;
    const amber = getCssVar("--accent-amber", "");
    const primary = getCssVar("--accent-primary", "");
    const muted = getCssVar("--text-muted", "");

    // Animated Tyndall laser beam across selected tube
    const activeX = tubeXs[d.sample_index];
    ctx.fillStyle = amber;
    ctx.globalAlpha = 0.72 * (d.beam_intensity / 100);
    ctx.fillRect(104, 226, activeX - 104 - 40, 10);
    if (d.tyndall_visible) {
      ctx.globalAlpha = Math.min(0.85, (d.scattering_pct / 100) * (0.75 + 0.15 * Math.sin(t * 4)));
      ctx.fillRect(activeX - 42, 220, 84, 22);
    }

    // Brownian particles in cream loupe
    ctx.save();
    ctx.beginPath(); ctx.arc(LOUPE.cx, LOUPE.cy, 62, 0, Math.PI * 2); ctx.clip();
    const count = d.sample_index === 0 ? 5 : (d.sample_index === 1 ? 12 : 16);
    const rad = d.sample_index === 0 ? 2.5 : (d.sample_index === 1 ? 5.5 : 8.5);
    ctx.fillStyle = d.sample_index === 0 ? primary : (d.sample_index === 1 ? amber : muted);
    ctx.globalAlpha = 0.85;
    for (let i = 0; i < count; i += 1) {
      const ang = i * 1.9 + t * (d.sample_index === 2 && d.is_settled_fault ? 0.1 : 1.1);
      const px = LOUPE.cx + Math.cos(ang) * (16 + (i % 4) * 11);
      const py = d.is_settled_fault && d.sample_index === 2
        ? LOUPE.cy + 34 + (i % 3) * 6
        : LOUPE.cy + Math.sin(ang * 1.3) * (12 + (i % 3) * 13);
      ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();

    if (d.faults.some((f) => f.code === "unstirred_suspension_settled_false_negative")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 7);
      ctx.strokeRect(tubeXs[2] - 48, 116, 96, 260);
    }
    ctx.restore();
  };

  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForSample(1); };
  on(sampleHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "sample_index", value: sampleForX(svgX(e.clientX)) });
  });
  on(sampleHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "sample_index", value: sampleForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(sampleHandle, "pointerup", endDrag); on(sampleHandle, "pointercancel", endDrag);
  on(sampleHandle, "keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "sample-adjust", delta: 1 }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "sample-adjust", delta: -1 }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "sample_index", value: 0 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "sample_index", value: 2 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "ty-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Stir Suspension (Reset)" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Suspension stirred"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, r] of sliders.entries()) { r.input.value = String(state[k]); r.output.textContent = r.fmt(state[k]); }
    toggleEl.checked = Boolean(state.unstirred_fault);

    tubeFrames.forEach((f, i) => {
      f.setAttribute("stroke", i === d.sample_index ? "var(--accent-amber)" : "var(--inst-bezel-light)");
      f.setAttribute("stroke-width", i === d.sample_index ? "3.2" : "2");
    });

    sampleHandle.setAttribute("transform", `translate(${xForSample(d.sample_index).toFixed(1)}, 0)`);
    sampleHandle.setAttribute("aria-valuenow", String(d.sample_index));

    loupeTitle.textContent = d.sample_type.toUpperCase();
    loupeVal.textContent = `${d.scattering_pct.toFixed(1)}%`;
    loupeSub.textContent = d.is_settled_fault ? "FALSE NEGATIVE" : (d.tyndall_visible ? "TYNDALL POSITIVE" : "NO TYNDALL CONE");
    loupeG.setAttribute("data-loupe-value", String(d.particle_size_nm));

    infoBox.textContent = `${d.sample_name}`;
    infoSub.textContent = `Size ≈ ${d.particle_size_nm} nm · ${d.filter_residue}`;

    if (d.faults.length) {
      faultBadgeBg.setAttribute("display", "block");
      faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code;
    } else {
      faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = "";
    }

    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;

    rackComp.render?.({ tubes: 3 });
    dropComp.render?.({ label: SAMPLES[d.sample_index].type.toUpperCase(), fillLevel: 0.7 });
    rayComp.render?.({ angle: 12 + d.sample_index * 8, refractiveIndex: 1.33, n1: 1.0, n2: 1.33 });

    tel.get("size").textContent = `${d.particle_size_nm} nm`;
    tel.get("scat").textContent = `${d.scattering_pct.toFixed(1)}%`;
    tel.get("tr").textContent = `${d.transmittance_pct.toFixed(1)}%`;
    tel.get("res").textContent = d.filter_residue;
    statusEl.textContent = d.is_settled_fault ? "FAULT: suspension settled" : `${d.sample_type} · Scatter ${d.scattering_pct.toFixed(1)}%`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "ty-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { rackComp.resize?.(); dropComp.resize?.(); rayComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      rackComp.destroy?.(); dropComp.destroy?.(); rayComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
