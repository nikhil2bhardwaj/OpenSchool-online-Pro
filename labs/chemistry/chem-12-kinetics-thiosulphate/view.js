import { evaluate } from "./sim.js";
import {
  mountBeakerCrossRig,
  mountVolumetricPipette,
  mountThermometerCalorimeter,
  mountBunsenBurner
} from "../../../instruments/chemistry/instruments.js";
import { mountDigitalStopwatch } from "../../../instruments/mechanics/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  different_cross_mark_opacity: "DIFFERENT CROSS MARK OPACITY",
  unequal_total_volume_dilution: "UNEQUAL TOTAL VOLUME DILUTION"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForVol = (v) => SLIDE_X0 + ((v - 10) / 35) * (SLIDE_X1 - SLIDE_X0);
const volForX = (x) => Math.max(10, Math.min(45, Math.round((10 + ((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 35) / 5) * 5));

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
.kn-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.kn-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.kn-layout{grid-template-columns:1fr}}
.kn-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.kn-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.kn-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.kn-bench-hint{font-size:11.5px;color:var(--text-muted)}
.kn-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.kn-companions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
@media(max-width:720px){.kn-companions{grid-template-columns:1fr}}
.kn-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.kn-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.kn-section,.kn-status,.kn-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.kn-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.kn-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.kn-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.kn-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:10px}
.kn-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10.5px;cursor:pointer}
.kn-nudges button:hover{border-color:var(--accent-primary)}
.kn-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.kn-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.kn-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.kn-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.kn-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.kn-faults{display:flex;flex-direction:column;gap:8px}
.kn-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.kn-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.kn-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.kn-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Thiosulphate kinetics flask over cross mark" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("CHEMICAL KINETICS · Rate ∝ 1/t · k = A exp(−Ea/RT)", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("rect", { x: 290, y: 74, width: 140, height: 112, rx: 10, fill: "var(--accent-amber)", opacity: 0.35, stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsText("✕", { x: 360, y: 148, fill: "var(--inst-ink)", "font-size": 40, "text-anchor": "middle", opacity: 0.65 }),
    nsText("Colloidal sulphur turbidity obscures the cross mark", { x: 360, y: 218, fill: "var(--text-muted)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "kn-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "kn-board", "data-bench-board": "kinetics-thiosulphate" });
  const cRig = h("div", { class: "kn-comp" });
  const cPip = h("div", { class: "kn-comp" });
  const cTherm = h("div", { class: "kn-comp" });
  const cWatch = h("div", { class: "kn-comp" });
  const cBurn = h("div", { class: "kn-comp" });
  const bench = h("section", { class: "kn-bench", "aria-label": "Chemical kinetics bench" },
    h("div", { class: "kn-bench-head" },
      h("span", { class: "kn-bench-title", text: "KINETICS · Na₂S₂O₃ + 2HCl → S↓" }),
      h("span", { class: "kn-bench-hint", text: "Drag Na₂S₂O₃ volume ◂ ▸ · arrows ±5 mL · Home/End" })
    ),
    boardHost,
    h("div", { class: "kn-companions" }, cRig, cPip, cTherm, cWatch, cBurn)
  );

  const statusEl = h("div", { class: "kn-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "kn-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "kn-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "kn-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "kn-nudges" },
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "thiosulphate_vol_ml", value: 15 }); api.playSound?.("click"); } }, "15 mL"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "thiosulphate_vol_ml", value: 30 }); api.playSound?.("click"); } }, "30 mL"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "thiosulphate_vol_ml", value: 45 }); api.playSound?.("click"); } }, "45 mL"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "temp_c", value: 25 }); api.playSound?.("click"); } }, "25 °C"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "temp_c", value: 35 }); api.playSound?.("click"); } }, "35 °C"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "temp_c", value: 45 }); api.playSound?.("click"); } }, "45 °C")
    ),
    makeToggle("cross_opacity_fault", "Different cross opacity (fault)"),
    makeToggle("unequal_volume_fault", "Unequal total volume (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "kn-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "kn-telemetry" }, [["t", "Time t"], ["r", "Rate 1/t"], ["w", "H₂O Added"], ["tp", "Temp T"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "kn-layout" }, bench, h("aside", { class: "kn-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const rigComp = mountBeakerCrossRig(cRig, { turbidity: initD.turbidity, elapsedS: initD.time_s });
  const pipComp = mountVolumetricPipette(cPip, { volume: initD.thiosulphate_vol_ml, delivered: true });
  const thermComp = mountThermometerCalorimeter(cTherm, { temperatureC: initD.temp_c, initialTempC: 25.0, massG: 50, specificHeatJGC: 4.184 });
  const watchComp = mountDigitalStopwatch(cWatch, { elapsedS: initD.time_s, running: false });
  const burnComp = mountBunsenBurner(cBurn, { flame: initD.temp_c > 30, airOpening: 0.6 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Thiosulphate kinetics beaker and cross rig bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // White ceramic tile & cross mark beneath beaker
    nsEl("rect", { x: 214, y: 344, width: 256, height: 22, rx: 4, fill: "var(--inst-face)" }),
    // Glass beaker
    nsEl("rect", { x: 244, y: 128, width: 196, height: 216, rx: 12, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    nsText("Na₂S₂O₃ + 2HCl → S↓ + SO₂ + H₂O", { x: 342, y: 92, fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const crossG = nsEl("g", { opacity: "0.75" }, [
    nsEl("line", { x1: 318, y1: 258, x2: 366, y2: 306, stroke: "var(--inst-ink)", "stroke-width": 7, "stroke-linecap": "round" }),
    nsEl("line", { x1: 366, y1: 258, x2: 318, y2: 306, stroke: "var(--inst-ink)", "stroke-width": 7, "stroke-linecap": "round" })
  ]);
  const sulphurFill = nsEl("rect", { x: 250, y: 194, width: 184, height: 144, rx: 8, fill: "var(--accent-amber)", opacity: "0.48" });
  const volSummary = nsText("30 mL + 15 mL H₂O + 5 mL HCl", { x: 342, y: 388, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(crossG, sulphurFill, volSummary);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("10 mL", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("30 mL", { x: xForVol(30), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("45 mL", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const volHandle = nsEl("g", {
    "data-interactive-handle": "thiosulphate-volume-slider", tabindex: "0", role: "slider",
    "aria-label": "Adjust sodium thiosulphate volume", "aria-valuemin": "10", "aria-valuemax": "45",
    "aria-valuenow": String(initD.thiosulphate_vol_ml), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("V", { x: 0, y: SLIDE_Y + 4, fill: "var(--bg-app)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(volHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "40.0" });
  const loupeVal = nsText("t = 40.0 s", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("1/t = 0.0250 s⁻¹", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeTmp = nsText("T = 30 °C · 30 mL", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("STOPWATCH", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeTmp
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated colloidal sulphur particles and fault alerts");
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
    ctx.fillStyle = amber; ctx.globalAlpha = 0.68;
    for (let i = 0; i < 8; i += 1) {
      const px = 268 + i * 20 + Math.sin(t * 1.8 + i) * 6;
      const py = 208 + ((t * (20 + 25 * d.turbidity) + i * 21) % 120);
      ctx.beginPath(); ctx.arc(px, py, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("different_cross_mark_opacity")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 7);
      ctx.strokeRect(210, 340, 264, 30);
    }
    if (codes.has("unequal_total_volume_dilution")) {
      ctx.strokeStyle = primary; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.cos(t * 6);
      ctx.setLineDash([7, 4]);
      ctx.strokeRect(238, 122, 208, 224);
      ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForVol(30); };
  on(volHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "thiosulphate_vol_ml", value: volForX(svgX(e.clientX)) });
  });
  on(volHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "thiosulphate_vol_ml", value: volForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(volHandle, "pointerup", endDrag); on(volHandle, "pointercancel", endDrag);
  on(volHandle, "keydown", (e) => {
    const step = e.shiftKey ? 10 : 5;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "vol-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "vol-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "thiosulphate_vol_ml", value: 10 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "thiosulphate_vol_ml", value: 45 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "kn-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    sulphurFill.setAttribute("opacity", Math.max(0.18, Math.min(0.88, d.turbidity * 0.72)).toFixed(2));
    crossG.setAttribute("opacity", state.cross_opacity_fault ? "0.28" : "0.75");
    volSummary.textContent = `${d.thiosulphate_vol_ml.toFixed(0)} mL + ${d.water_vol_ml.toFixed(0)} mL H₂O + 5 mL HCl`;
    volHandle.setAttribute("transform", `translate(${xForVol(d.thiosulphate_vol_ml).toFixed(1)}, 0)`);
    volHandle.setAttribute("aria-valuenow", String(d.thiosulphate_vol_ml));
    loupeVal.textContent = `t = ${d.time_s.toFixed(1)} s`;
    loupeSub.textContent = `1/t = ${d.rate_inv_s.toFixed(4)} s⁻¹`;
    loupeTmp.textContent = `T = ${d.temp_c} °C · ${d.thiosulphate_vol_ml.toFixed(0)} mL`;
    loupeG.setAttribute("data-loupe-value", d.time_s.toFixed(1));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    rigComp.render?.({ turbidity: d.turbidity, elapsedS: d.time_s });
    pipComp.render?.({ volume: d.thiosulphate_vol_ml, delivered: true });
    thermComp.render?.({ temperatureC: d.temp_c, initialTempC: 25.0, massG: 50, specificHeatJGC: 4.184 });
    watchComp.render?.({ elapsedS: d.time_s, running: false });
    burnComp.render?.({ flame: d.temp_c > 30, airOpening: 0.6 });
    tel.get("t").textContent = `${d.time_s.toFixed(1)} s`;
    tel.get("r").textContent = `${d.rate_inv_s.toFixed(4)} s⁻¹`;
    tel.get("w").textContent = `${d.water_vol_ml.toFixed(0)} mL`;
    tel.get("tp").textContent = `${d.temp_c} °C`;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `t = ${d.time_s.toFixed(1)} s · Rate ${d.rate_inv_s.toFixed(4)} s⁻¹`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "kn-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() {
      rigComp.resize?.(); pipComp.resize?.(); thermComp.resize?.(); watchComp.resize?.(); burnComp.resize?.();
      try { canvasLifecycle.resize(); } catch (_) { /* ignore */ }
    },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      rigComp.destroy?.(); pipComp.destroy?.(); thermComp.destroy?.(); watchComp.destroy?.(); burnComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
