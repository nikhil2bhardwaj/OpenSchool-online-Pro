import { evaluate } from "./sim.js";
import { mountPotatoOsmometer, mountCompoundMicroscope, mountSlidePrepTray } from "../../../instruments/biology/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  boiled_potato_dead_membrane_no_osmosis: "BOILED POTATO (DEAD MEMBRANE)",
  equal_isotonic_concentration: "ISOTONIC SOLUTION (NO NET FLOW)"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForM = (m) => SLIDE_X0 + ((m - 0.1) / 0.9) * (SLIDE_X1 - SLIDE_X0);
const mForX = (x) => Math.max(0.1, Math.min(1.0, Math.round((0.1 + ((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 0.9) * 10) / 10));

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
.po-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.po-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.po-layout{grid-template-columns:1fr}}
.po-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.po-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.po-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.po-bench-hint{font-size:11.5px;color:var(--text-muted)}
.po-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.po-companions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
@media(max-width:720px){.po-companions{grid-template-columns:1fr}}
.po-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.po-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.po-section,.po-status,.po-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.po-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.po-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.po-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.po-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}
.po-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10px;cursor:pointer}
.po-nudges button:hover{border-color:var(--accent-primary)}
.po-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.po-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.po-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.po-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.po-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.po-faults{display:flex;flex-direction:column;gap:8px}
.po-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.po-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.po-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.po-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Potato osmometer endosmosis schematic" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("OSMOSIS & WATER POTENTIAL · Π = i M R T · Ψ_w = Ψ_s + Ψ_p", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("rect", { x: 256, y: 80, width: 208, height: 112, rx: 8, fill: "var(--bg-app)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsEl("rect", { x: 292, y: 102, width: 136, height: 76, rx: 14, fill: "var(--accent-amber)", opacity: "0.7" }),
    nsEl("rect", { x: 320, y: 102, width: 80, height: 48, rx: 6, fill: "var(--accent-primary)", opacity: "0.55" }),
    nsText("Water diffuses inward across semi-permeable living potato cells", { x: 360, y: 222, fill: "var(--text-muted)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "po-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "po-board", "data-bench-board": "potato-osmometer" });
  const cPot = h("div", { class: "po-comp" });
  const cScope = h("div", { class: "po-comp" });
  const cTray = h("div", { class: "po-comp" });
  const bench = h("section", { class: "po-bench", "aria-label": "Potato osmometer bench" },
    h("div", { class: "po-bench-head" },
      h("span", { class: "po-bench-title", text: "POTATO OSMOMETER · Π = i M R T & Ψ_s" }),
      h("span", { class: "po-bench-hint", text: "Drag sucrose molarity ◂ ▸ · arrows ±0.1 M · Home/End" })
    ),
    boardHost,
    h("div", { class: "po-companions" }, cPot, cScope, cTray)
  );

  const statusEl = h("div", { class: "po-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "po-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "po-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "po-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "po-nudges" },
      ...[0.2, 0.5, 1.0].map((m) => el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "sucrose_molarity_m", value: m }); api.playSound?.("click"); } }, `${m.toFixed(1)} M`))
    ),
    makeToggle("boiled_potato_fault", "Boiled dead potato cup (fault)"),
    makeToggle("isotonic_fault", "Equal isotonic solution (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "po-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "po-telemetry" }, [["cm", "Sucrose M"], ["pi", "Π (bar)"], ["ps", "Ψ_s (bar)"], ["dh", "Rise Δh"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "po-layout" }, bench, h("aside", { class: "po-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const potComp = mountPotatoOsmometer(cPot, { molarity: initD.sucrose_molarity_m, levelRiseMm: initD.level_rise_mm });
  const scopeComp = mountCompoundMicroscope(cScope, { objective: 40, focus: 0.88, specimen: "onion" });
  const trayComp = mountSlidePrepTray(cTray, { coverslipLowered: true });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Potato osmometer cup and liquid rise bench" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Outer water dish
    nsEl("rect", { x: 146, y: 170, width: 384, height: 196, rx: 12, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    nsEl("rect", { x: 152, y: 246, width: 372, height: 114, rx: 6, fill: "var(--accent-primary)", opacity: "0.22" })
  );
  const potatoCup = nsEl("rect", { x: 222, y: 198, width: 232, height: 146, rx: 28, fill: "var(--accent-amber)", opacity: "0.82", stroke: "#8a623f", "stroke-width": 2 });
  const cavityBg = nsEl("rect", { x: 266, y: 198, width: 144, height: 108, rx: 10, fill: "var(--bg-app)" });
  const sugarFill = nsEl("rect", { x: 270, y: 254, width: 136, height: 50, rx: 6, fill: "var(--accent-primary)", opacity: "0.75" });
  const eqTitle = nsText("", { x: 338, y: 58, fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const pinLine = nsEl("line", { x1: 338, y1: 126, x2: 338, y2: 268, stroke: "var(--accent-fault)", "stroke-width": 2.5, "stroke-dasharray": "4 3" });
  boardSvg.append(potatoCup, cavityBg, sugarFill, pinLine, eqTitle);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("0.1 M", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("0.5 M", { x: xForM(0.5), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("1.0 M", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const mHandle = nsEl("g", {
    "data-interactive-handle": "sucrose-molarity-slider", tabindex: "0", role: "slider",
    "aria-label": "Adjust sucrose solution molarity", "aria-valuemin": "0.1", "aria-valuemax": "1.0",
    "aria-valuenow": String(initD.sucrose_molarity_m), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("M", { x: 0, y: SLIDE_Y + 3.5, fill: "var(--bg-app)", "font-size": 8.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(mHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "12.39" });
  const loupeVal = nsText("Π = 12.39 bar", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 19, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("Ψ_s = -12.39 bar", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeRise = nsText("Rise ≈ 26.0 mm", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("OSMOTIC PRESSURE", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeRise
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated osmotic water diffusion droplets and fault overlays");
  const svgHost = document.createElement("div"); svgHost.style.cssText = "position:relative;z-index:1;";
  svgHost.append(boardSvg); boardHost.append(canvas, svgHost);

  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    const scale = Math.min(width / 960, height / 560);
    ctx.save(); ctx.translate((width - 960 * scale) / 2, (height - 560 * scale) / 2); ctx.scale(scale, scale);
    ctx.beginPath(); ctx.rect(0, 0, 960, 560); ctx.clip();
    const d = evaluate(api.getState()); const t = (elapsed || 0) / 1000;
    const primary = getCssVar("--accent-primary", "");
    const amber = getCssVar("--accent-amber", "");
    const faultCol = getCssVar("--accent-fault", "") || amber;
    ctx.fillStyle = primary; ctx.globalAlpha = 0.6;
    for (let i = 0; i < 6; i += 1) {
      const side = i < 3 ? -1 : 1;
      const dx = ((t * 32 + i * 24) % 86) * -side;
      const cx = (side < 0 ? 186 : 490) + dx;
      const cy = 266 + (i % 3) * 24;
      ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("boiled_potato_dead_membrane_no_osmosis")) {
      ctx.strokeStyle = faultCol; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 6);
      ctx.strokeRect(216, 192, 244, 158);
    }
    if (codes.has("equal_isotonic_concentration")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.3 * Math.cos(t * 6);
      ctx.setLineDash([7, 4]); ctx.strokeRect(148, 242, 380, 122); ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForM(0.5); };
  on(mHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "sucrose_molarity_m", value: mForX(svgX(e.clientX)) });
  });
  on(mHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "sucrose_molarity_m", value: mForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(mHandle, "pointerup", endDrag); on(mHandle, "pointercancel", endDrag);
  on(mHandle, "keydown", (e) => {
    const step = e.shiftKey ? 0.2 : 0.1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "molarity-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "molarity-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "sucrose_molarity_m", value: 0.1 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "sucrose_molarity_m", value: 1.0 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "po-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    potatoCup.setAttribute("opacity", state.boiled_potato_fault ? "0.38" : "0.85");
    const hPx = Math.min(100, 32 + d.level_rise_mm * 1.3);
    sugarFill.setAttribute("y", (304 - hPx).toFixed(1));
    sugarFill.setAttribute("height", hPx.toFixed(1));
    eqTitle.textContent = `Π = ${d.osmotic_pressure_bar.toFixed(2)} bar · Ψ_s = ${d.solute_potential_bar.toFixed(2)} bar`;
    mHandle.setAttribute("transform", `translate(${xForM(d.sucrose_molarity_m).toFixed(1)}, 0)`);
    mHandle.setAttribute("aria-valuenow", String(d.sucrose_molarity_m));
    loupeVal.textContent = `Π = ${d.osmotic_pressure_bar.toFixed(2)} bar`;
    loupeSub.textContent = `Ψ_s = ${d.solute_potential_bar.toFixed(2)} bar`;
    loupeRise.textContent = `Rise ≈ ${d.level_rise_mm.toFixed(1)} mm`;
    loupeG.setAttribute("data-loupe-value", d.osmotic_pressure_bar.toFixed(2));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    potComp.render?.({ molarity: d.sucrose_molarity_m, levelRiseMm: d.level_rise_mm });
    tel.get("cm").textContent = `${d.sucrose_molarity_m.toFixed(1)} M`;
    tel.get("pi").textContent = `${d.osmotic_pressure_bar.toFixed(2)}`;
    tel.get("ps").textContent = `${d.solute_potential_bar.toFixed(2)}`;
    tel.get("dh").textContent = `${d.level_rise_mm.toFixed(1)} mm`;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `M = ${d.sucrose_molarity_m.toFixed(1)} M · Π = ${d.osmotic_pressure_bar.toFixed(2)} bar`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "po-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { potComp.resize?.(); scopeComp.resize?.(); trayComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      potComp.destroy?.(); scopeComp.destroy?.(); trayComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
