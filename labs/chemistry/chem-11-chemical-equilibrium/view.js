import { evaluate } from "./sim.js";
import { mountTestTubeRack, mountDropperBottle } from "../../../instruments/chemistry/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  reference_control_tube_altered: "CONTROL TUBE ALTERED — INVALID COMPARISON"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForFe = (c) => SLIDE_X0 + ((c - 1) / 9) * (SLIDE_X1 - SLIDE_X0);
const feForX = (x) => Math.max(1, Math.min(10, Math.round((1 + ((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 9) * 2) / 2));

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
.eq-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.eq-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.eq-layout{grid-template-columns:1fr}}
.eq-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.eq-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.eq-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.eq-bench-hint{font-size:11.5px;color:var(--text-muted)}
.eq-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.eq-companions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media(max-width:640px){.eq-companions{grid-template-columns:1fr}}
.eq-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.eq-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.eq-section,.eq-status,.eq-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.eq-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.eq-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.eq-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.eq-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:10px}
.eq-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10.5px;cursor:pointer}
.eq-nudges button:hover{border-color:var(--accent-primary)}
.eq-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.eq-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.eq-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.eq-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.eq-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.eq-faults{display:flex;flex-direction:column;gap:8px}
.eq-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.eq-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.eq-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.eq-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Le Chatelier equilibrium shift schematic" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("LE CHATELIER EQUILIBRIUM · Fe³⁺ + SCN⁻ ⇌ [Fe(SCN)]²⁺", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("rect", { x: 180, y: 74, width: 44, height: 112, rx: 22, fill: "var(--accent-amber)", opacity: 0.45, stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsEl("rect", { x: 496, y: 74, width: 44, height: 112, rx: 22, fill: "var(--accent-fault)", opacity: 0.78, stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsText("Control (pale)  →  Added Fe³⁺ / Cold (blood red)", { x: 360, y: 218, fill: "var(--text-muted)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "eq-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "eq-board", "data-bench-board": "chemical-equilibrium" });
  const cRack = h("div", { class: "eq-comp" });
  const cDrop = h("div", { class: "eq-comp" });
  const bench = h("section", { class: "eq-bench", "aria-label": "Chemical equilibrium bench" },
    h("div", { class: "eq-bench-head" },
      h("span", { class: "eq-bench-title", text: "LE CHATELIER EQUILIBRIUM · [Fe(SCN)]²⁺" }),
      h("span", { class: "eq-bench-hint", text: "Drag [Fe³⁺] slider ◂ ▸ · arrows ±0.5 mM · Home/End" })
    ),
    boardHost,
    h("div", { class: "eq-companions" }, cRack, cDrop)
  );

  const statusEl = h("div", { class: "eq-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "eq-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "eq-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "eq-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "eq-nudges" },
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "fe3_conc_mm", value: 2.0 }); api.playSound?.("click"); } }, "2 mM Fe³⁺"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "fe3_conc_mm", value: 4.0 }); api.playSound?.("click"); } }, "4 mM Fe³⁺"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "fe3_conc_mm", value: 8.0 }); api.playSound?.("click"); } }, "8 mM Fe³⁺"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "temp_c", value: 15 }); api.playSound?.("click"); } }, "Ice 15 °C"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "temp_c", value: 25 }); api.playSound?.("click"); } }, "Room 25 °C"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "temp_c", value: 45 }); api.playSound?.("click"); } }, "Warm 45 °C")
    ),
    makeToggle("control_tube_altered_fault", "Alter reference control tube (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "eq-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "eq-telemetry" }, [["kc", "Kc"], ["eq", "[Fe(SCN)]²⁺"], ["abs", "Absorbance"], ["sh", "Shift"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "eq-layout" }, bench, h("aside", { class: "eq-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const rackComp = mountTestTubeRack(cRack, { tubes: 3 });
  const dropComp = mountDropperBottle(cDrop, { label: "FeCl₃ / KSCN", fillLevel: 0.72 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Equilibrium comparison rack 960 by 560 bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    nsText("Fe³⁺ + SCN⁻ ⇌ [Fe(SCN)]²⁺  (EXOTHERMIC · ΔH < 0)", { x: 338, y: 84, fill: "var(--accent-primary)", "font-size": 12.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Wooden test-tube rack base
    nsEl("rect", { x: 146, y: 344, width: 384, height: 18, rx: 4, fill: "#5d4037" }),
    // Control tube A
    nsEl("rect", { x: 200, y: 128, width: 58, height: 216, rx: 29, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsText("CONTROL (A)", { x: 229, y: 386, fill: "var(--text-secondary)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Active stressed tube B
    nsEl("rect", { x: 310, y: 128, width: 58, height: 216, rx: 29, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsText("TEST TUBE (B)", { x: 339, y: 386, fill: "var(--accent-primary)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Thermal bath tube C
    nsEl("rect", { x: 420, y: 128, width: 58, height: 216, rx: 29, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsText("TEMP (C)", { x: 449, y: 386, fill: "var(--text-secondary)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const liqA = nsEl("rect", { x: 206, y: 200, width: 46, height: 138, rx: 20, fill: "var(--accent-fault)", opacity: 0.45 });
  const liqB = nsEl("rect", { x: 316, y: 200, width: 46, height: 138, rx: 20, fill: "var(--accent-fault)", opacity: 0.45 });
  const liqC = nsEl("rect", { x: 426, y: 200, width: 46, height: 138, rx: 20, fill: "var(--accent-fault)", opacity: 0.45 });
  const tempLbl = nsText("25 °C", { x: 449, y: 116, fill: "var(--text-muted)", "font-size": 10, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(liqA, liqB, liqC, tempLbl);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("1 mM Fe³⁺", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("4 mM (ref)", { x: xForFe(4), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("10 mM Fe³⁺", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--accent-fault)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const feHandle = nsEl("g", {
    "data-interactive-handle": "fe3-concentration-slider", tabindex: "0", role: "slider",
    "aria-label": "Adjust initial iron(III) concentration", "aria-valuemin": "1", "aria-valuemax": "10",
    "aria-valuenow": String(initD.fe3_conc_mm), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("Fe", { x: 0, y: SLIDE_Y + 3.5, fill: "var(--bg-app)", "font-size": 8.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(feHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "1.13" });
  const loupeVal = nsText("1.13 mM", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("Kc = 138.0 M⁻¹", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeAbs = nsText("A = 0.453 AU", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("COLORIMETER", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeAbs
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated equilibrium ion exchange and control fault alert");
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
    // Animated dynamic equilibrium ions colliding in tube B
    ctx.fillStyle = primary; ctx.globalAlpha = 0.65;
    for (let i = 0; i < 6; i += 1) {
      const ix = 339 + Math.sin(t * 2.2 + i * 1.1) * 14;
      const iy = 225 + ((t * 28 + i * 18) % 96);
      ctx.beginPath(); ctx.arc(ix, iy, 3.2, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("reference_control_tube_altered")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 7);
      ctx.strokeRect(194, 122, 70, 228);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForFe(4); };
  on(feHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "fe3_conc_mm", value: feForX(svgX(e.clientX)) });
  });
  on(feHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "fe3_conc_mm", value: feForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(feHandle, "pointerup", endDrag); on(feHandle, "pointercancel", endDrag);
  on(feHandle, "keydown", (e) => {
    const step = e.shiftKey ? 1.0 : 0.5;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "fe3-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "fe3-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "fe3_conc_mm", value: 1 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "fe3_conc_mm", value: 10 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "eq-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    const opB = Math.max(0.22, Math.min(0.95, 0.18 + d.complex_conc_mm * 0.28));
    const opC = Math.max(0.22, Math.min(0.95, 0.18 + (d.kc_m_inv / 138) * 0.35));
    liqA.setAttribute("opacity", state.control_tube_altered_fault ? "0.18" : "0.48");
    liqB.setAttribute("opacity", opB.toFixed(2));
    liqC.setAttribute("opacity", opC.toFixed(2));
    tempLbl.textContent = `${d.temp_c} °C`;
    feHandle.setAttribute("transform", `translate(${xForFe(d.fe3_conc_mm).toFixed(1)}, 0)`);
    feHandle.setAttribute("aria-valuenow", String(d.fe3_conc_mm));
    loupeVal.textContent = `${d.complex_conc_mm.toFixed(2)} mM`;
    loupeSub.textContent = `Kc = ${d.kc_m_inv.toFixed(1)} M⁻¹`;
    loupeAbs.textContent = `A = ${d.absorbance.toFixed(3)} AU`;
    loupeG.setAttribute("data-loupe-value", d.complex_conc_mm.toFixed(2));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    rackComp.render?.({ tubes: 3 });
    dropComp.render?.({ label: "FeCl₃ / KSCN", fillLevel: 0.72 });
    tel.get("kc").textContent = `${d.kc_m_inv.toFixed(1)} M⁻¹`;
    tel.get("eq").textContent = `${d.complex_conc_mm.toFixed(2)} mM`;
    tel.get("abs").textContent = `${d.absorbance.toFixed(3)}`;
    tel.get("sh").textContent = d.shift_direction;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `${d.shift_direction} · ${d.complex_conc_mm.toFixed(2)} mM`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "eq-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { rackComp.resize?.(); dropComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      rackComp.destroy?.(); dropComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
