import { evaluate } from "./sim.js";
import {
  mountGraduatedBurette,
  mountConicalFlask,
  mountVolumetricPipette,
  mountDropperBottle,
  mountDigitalBalance
} from "../../../instruments/chemistry/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  wrong_indicator_methyl_orange_weak_acid: "WRONG INDICATOR — METHYL ORANGE",
  air_bubble_burette_nozzle: "AIR BUBBLE IN BURETTE NOZZLE",
  endpoint_overshoot: "ENDPOINT OVERSHOOT — DEEP MAGENTA"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForVol = (v) => SLIDE_X0 + (v / 40) * (SLIDE_X1 - SLIDE_X0);
const volForX = (x) => Math.max(0, Math.min(40, Math.round(((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 400) / 10));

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
  const n = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) n.setAttribute(k, String(v));
  for (const c of children) if (c) n.append(c);
  return n;
}
function nsText(s, attrs = {}) { const n = nsEl("text", attrs); n.textContent = s; return n; }

const STYLE_TEXT = `
.ab-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.ab-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.ab-layout{grid-template-columns:1fr}}
.ab-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.ab-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.ab-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.ab-bench-hint{font-size:11.5px;color:var(--text-muted)}
.ab-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.ab-companions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
@media(max-width:720px){.ab-companions{grid-template-columns:1fr}}
.ab-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.ab-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.ab-section,.ab-status,.ab-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.ab-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.ab-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.ab-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.ab-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:10px}
.ab-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10.5px;cursor:pointer}
.ab-nudges button:hover{border-color:var(--accent-primary)}
.ab-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.ab-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ab-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.ab-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.ab-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.ab-faults{display:flex;flex-direction:column;gap:8px}
.ab-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.ab-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.ab-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.ab-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Acid-base titration setup schematic" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("ACID–BASE TITRATION · a₁M₁V₁ = a₂M₂V₂", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("rect", { x: 332, y: 48, width: 32, height: 108, rx: 4, fill: "var(--bg-app)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsEl("polygon", { points: "320,174 376,174 398,214 298,214", fill: "var(--accent-fault)", opacity: 0.35, stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsText("NaOH (burette) → Oxalic acid + phenolphthalein", { x: 360, y: 230, fill: "var(--text-muted)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "ab-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "ab-board", "data-bench-board": "acid-base-titration" });
  const cBur = h("div", { class: "ab-comp" });
  const cFlk = h("div", { class: "ab-comp" });
  const cPip = h("div", { class: "ab-comp" });
  const cDrp = h("div", { class: "ab-comp" });
  const cBal = h("div", { class: "ab-comp" });
  const bench = h("section", { class: "ab-bench", "aria-label": "Acid-base titration bench" },
    h("div", { class: "ab-bench-head" },
      h("span", { class: "ab-bench-title", text: "VOLUMETRIC ANALYSIS · NaOH vs OXALIC ACID" }),
      h("span", { class: "ab-bench-hint", text: "Drag stopcock slider ◂ ▸ · arrows ±0.1 mL · Home/End" })
    ),
    boardHost,
    h("div", { class: "ab-companions" }, cBur, cFlk, cPip, cDrp, cBal)
  );

  const statusEl = h("div", { class: "ab-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "ab-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "ab-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "ab-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "ab-nudges" },
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "titrant_volume_ml", value: 15.0 }); api.playSound?.("click"); } }, "15.0 mL"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "titrant_volume_ml", value: 20.0 }); api.playSound?.("click"); } }, "20.0 mL"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "titrant_volume_ml", value: 24.0 }); api.playSound?.("click"); } }, "24.0 mL")
    ),
    makeToggle("wrong_indicator_fault", "Methyl orange indicator (fault)"),
    makeToggle("air_bubble_fault", "Air bubble in nozzle (fault)"),
    makeToggle("endpoint_overshoot_fault", "Endpoint overshoot (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "ab-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "ab-telemetry" }, [["v2", "V₂ (NaOH)"], ["m2", "Molarity M₂"], ["str", "Strength"], ["ph", "Flask pH"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "ab-layout" }, bench, h("aside", { class: "ab-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const burComp = mountGraduatedBurette(cBur, { volume: initD.titrant_volume_ml, capacity: 50, colored: false });
  cBur.querySelectorAll("[data-loupe]").forEach((node) => node.removeAttribute?.("data-loupe"));
  const flkComp = mountConicalFlask(cFlk, { fillLevel: 0.5, swirl: 0 });
  const pipComp = mountVolumetricPipette(cPip, { volume: initD.pipette_volume_ml, delivered: true });
  const drpComp = mountDropperBottle(cDrp, { label: "PHENOLPHTHALEIN", fillLevel: 0.72 });
  const balComp = mountDigitalBalance(cBal, { massG: 1.26, tareOffsetG: 0, maxCapacityG: 500 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Titration burette and flask 960 by 560 bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Retort stand & clamp
    nsEl("rect", { x: 186, y: 74, width: 12, height: 396, rx: 3, fill: "var(--inst-bezel-light)" }),
    nsEl("rect", { x: 164, y: 152, width: 88, height: 10, rx: 3, fill: "var(--inst-bezel-light)" }),
    // Burette glass column
    nsEl("rect", { x: 250, y: 64, width: 40, height: 222, rx: 6, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsText("BURETTE (NaOH)", { x: 270, y: 50, fill: "var(--text-secondary)", "font-size": 10, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Conical flask
    nsEl("polygon", { points: "256,310 284,310 318,392 222,392", fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    // Mini titration curve panel
    nsEl("rect", { x: 374, y: 98, width: 252, height: 196, rx: 8, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.6 }),
    nsText("TITRATION CURVE (pH vs V₂)", { x: 500, y: 118, fill: "var(--text-secondary)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const buretteLiquid = nsEl("rect", { x: 254, y: 175, width: 32, height: 107, rx: 3, fill: "var(--accent-primary)", opacity: 0.45 });
  const flaskLiquid = nsEl("polygon", { points: "238,354 302,354 316,389 224,389", fill: "var(--accent-fault)", opacity: 0.32 });
  const curveDot = nsEl("circle", { cx: 500, cy: 190, r: 6, fill: "var(--accent-amber)", stroke: "var(--bg-app)", "stroke-width": 2 });
  const curvePath = nsEl("polyline", { fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2, points: "396,262 436,246 476,228 498,186 520,136 560,126 604,122" });
  const eqLabel = nsText("V_eq = 20.0 mL", { x: 500, y: 282, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(buretteLiquid, flaskLiquid, curvePath, curveDot, eqLabel);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("0 mL", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("20 mL (eq)", { x: xForVol(20), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("40 mL", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--accent-fault)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const volHandle = nsEl("g", {
    "data-interactive-handle": "burette-volume-slider", tabindex: "0", role: "slider",
    "aria-label": "Adjust NaOH burette volume delivered", "aria-valuemin": "0", "aria-valuemax": "40",
    "aria-valuenow": String(initD.titrant_volume_ml), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("V", { x: 0, y: SLIDE_Y + 4, fill: "var(--bg-app)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(volHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "20.0" });
  const loupeVal = nsText("20.0 mL", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("M₂ = 0.100 M", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeStr = nsText("4.00 g/L · pH 8.70", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  const loupeMeniscusLine = nsEl("path", { d: `M ${LOUPE.cx - 46} 152 Q ${LOUPE.cx} 162 ${LOUPE.cx + 46} 152`, fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2.4 });
  const loupeMeniscusFill = nsEl("rect", { x: LOUPE.cx - 46, y: 155, width: 92, height: 14, fill: "var(--accent-primary)", opacity: 0.24 });
  const loupeScaleG = nsEl("g", {});
  loupeScaleG.append(
    nsEl("rect", { x: LOUPE.cx - 48, y: 136, width: 96, height: 34, rx: 3, fill: "none", stroke: "var(--inst-ink)", "stroke-width": 1.3 }),
    loupeMeniscusFill,
    loupeMeniscusLine,
    nsEl("line", { x1: LOUPE.cx - 56, y1: 157, x2: LOUPE.cx + 56, y2: 157, stroke: "var(--accent-fault)", "stroke-width": 1.2, "stroke-dasharray": "3 2" })
  );
  for (let i = 0; i < 6; i += 1) {
    const ty = 139 + i * 5.2;
    const major = i % 2 === 0;
    loupeScaleG.append(nsEl("line", { x1: LOUPE.cx - 46, y1: ty.toFixed(1), x2: LOUPE.cx - (major ? 30 : 37), y2: ty.toFixed(1), stroke: "var(--inst-ink)", "stroke-width": major ? 1.4 : 0.9 }));
  }
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("MENISCUS LOUPE", { x: LOUPE.cx, y: 122, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeScaleG,
    loupeVal, loupeSub, loupeStr
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated burette droplets and fault highlights");
  const svgHost = document.createElement("div"); svgHost.style.cssText = "position:relative;z-index:1;";
  svgHost.append(boardSvg); boardHost.append(canvas, svgHost);

  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    const scale = Math.min(width / 960, height / 560);
    ctx.save(); ctx.translate((width - 960 * scale) / 2, (height - 560 * scale) / 2); ctx.scale(scale, scale);
    ctx.beginPath(); ctx.rect(0, 0, 960, 560); ctx.clip();
    const d = evaluate(api.getState()); const t = (elapsed || 0) / 1000;
    const amber = getCssVar("--accent-amber", "");
    const primary = getCssVar("--accent-primary", "");
    const faultCol = getCssVar("--accent-fault", "") || amber;
    // Animated falling drop from burette tip into flask
    const dy = 290 + ((t * 65) % 62);
    ctx.fillStyle = primary; ctx.globalAlpha = 0.78;
    ctx.beginPath(); ctx.arc(270, dy, 3.8, 0, Math.PI * 2); ctx.fill();
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("wrong_indicator_methyl_orange_weak_acid")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 7);
      ctx.strokeRect(216, 304, 108, 92);
    }
    if (codes.has("air_bubble_burette_nozzle")) {
      ctx.strokeStyle = primary; ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.65 + 0.25 * Math.cos(t * 6);
      ctx.beginPath(); ctx.arc(270, 276, 6, 0, Math.PI * 2); ctx.stroke();
    }
    if (codes.has("endpoint_overshoot")) {
      ctx.strokeStyle = faultCol; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 8);
      ctx.setLineDash([7, 4]);
      ctx.strokeRect(212, 300, 116, 100);
      ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForVol(20); };
  on(volHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "titrant_volume_ml", value: volForX(svgX(e.clientX)) });
  });
  on(volHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "titrant_volume_ml", value: volForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(volHandle, "pointerup", endDrag); on(volHandle, "pointercancel", endDrag);
  on(volHandle, "keydown", (e) => {
    const step = e.shiftKey ? 1.0 : 0.1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "volume-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "volume-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "titrant_volume_ml", value: 0 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "titrant_volume_ml", value: 40 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "ab-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    const frac = Math.max(0.05, Math.min(0.95, 1 - d.titrant_volume_ml / 50));
    const liqH = Math.round(212 * frac);
    buretteLiquid.setAttribute("y", String(282 - liqH));
    buretteLiquid.setAttribute("height", String(liqH));
    flaskLiquid.setAttribute("fill", `var(${d.solution_token})`);
    flaskLiquid.setAttribute("opacity", d.flask_ph >= 9.6 ? "0.78" : (d.flask_ph >= 8.2 ? "0.32" : "0.18"));
    curveDot.setAttribute("cx", (396 + (d.titrant_volume_ml / 40) * 208).toFixed(1));
    curveDot.setAttribute("cy", (270 - ((d.flask_ph - 1.5) / 11.5) * 146).toFixed(1));
    volHandle.setAttribute("transform", `translate(${xForVol(d.titrant_volume_ml).toFixed(1)}, 0)`);
    volHandle.setAttribute("aria-valuenow", String(d.titrant_volume_ml));
    loupeVal.textContent = `${d.titrant_volume_ml.toFixed(1)} mL`;
    loupeSub.textContent = `M₂ = ${d.naoh_molarity_m.toFixed(3)} M`;
    loupeStr.textContent = `${d.naoh_strength_gl.toFixed(2)} g/L · pH ${d.flask_ph.toFixed(2)}`;
    loupeG.setAttribute("data-loupe-value", d.titrant_volume_ml.toFixed(1));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    const mY = 140 + (d.titrant_volume_ml % 1) * 18;
    loupeMeniscusLine.setAttribute("d", `M ${LOUPE.cx - 46} ${mY.toFixed(1)} Q ${LOUPE.cx} ${(mY + 9).toFixed(1)} ${LOUPE.cx + 46} ${mY.toFixed(1)}`);
    loupeMeniscusFill.setAttribute("y", (mY + 3).toFixed(1));
    loupeMeniscusFill.setAttribute("height", Math.max(2, 169 - (mY + 3)).toFixed(1));
    burComp.render?.({ volume: d.titrant_volume_ml, capacity: 50, colored: false });
    cBur.querySelectorAll("[data-loupe]").forEach((node) => node.removeAttribute?.("data-loupe"));
    flkComp.render?.({ fillLevel: Math.min(0.85, 0.35 + d.titrant_volume_ml / 90), swirl: 0.25 });
    pipComp.render?.({ volume: d.pipette_volume_ml, delivered: true });
    tel.get("v2").textContent = `${d.titrant_volume_ml.toFixed(1)} mL`;
    tel.get("m2").textContent = `${d.naoh_molarity_m.toFixed(3)} M`;
    tel.get("str").textContent = `${d.naoh_strength_gl.toFixed(2)} g/L`;
    tel.get("ph").textContent = d.flask_ph.toFixed(2);
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `V₂ ${d.titrant_volume_ml.toFixed(1)} mL · M₂ ${d.naoh_molarity_m.toFixed(3)} M`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "ab-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() {
      burComp.resize?.(); flkComp.resize?.(); pipComp.resize?.(); drpComp.resize?.(); balComp.resize?.();
      try { canvasLifecycle.resize(); } catch (_) { /* ignore */ }
    },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      burComp.destroy?.(); flkComp.destroy?.(); pipComp.destroy?.(); drpComp.destroy?.(); balComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
