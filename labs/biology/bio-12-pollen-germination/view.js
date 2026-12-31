import { evaluate } from "./sim.js";
import { mountCompoundMicroscope, mountSlidePrepTray } from "../../../instruments/biology/instruments.js";
import { mountDropperBottle } from "../../../instruments/chemistry/instruments.js";
import { mountDigitalStopwatch } from "../../../instruments/mechanics/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  pure_water_pollen_burst_hypotonic: "HYPOTONIC BURST (PURE WATER)",
  excess_sucrose_hypertonic_inhibition: "HYPERTONIC INHIBITION"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForP = (p) => SLIDE_X0 + ((p - 2) / 22) * (SLIDE_X1 - SLIDE_X0);
const pForX = (x) => Math.max(2, Math.min(24, Math.round((2 + ((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 22) / 2) * 2));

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
.pg-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.pg-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.pg-layout{grid-template-columns:1fr}}
.pg-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.pg-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.pg-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.pg-bench-hint{font-size:11.5px;color:var(--text-muted)}
.pg-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.pg-companions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media(max-width:640px){.pg-companions{grid-template-columns:1fr}}
.pg-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.pg-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.pg-section,.pg-status,.pg-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.pg-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.pg-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.pg-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.pg-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}
.pg-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10px;cursor:pointer}
.pg-nudges button:hover{border-color:var(--accent-primary)}
.pg-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.pg-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.pg-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.pg-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.pg-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.pg-faults{display:flex;flex-direction:column;gap:8px}
.pg-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.pg-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.pg-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.pg-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Pollen tube germination schematic" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("POLLEN GERMINATION · 10% SUCROSE + BORIC ACID", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("circle", { cx: 280, cy: 128, r: 28, fill: "var(--accent-amber)", opacity: "0.85" }),
    nsEl("path", { d: "M308 128 Q380 112 456 134", fill: "none", stroke: "var(--accent-success)", "stroke-width": 8, "stroke-linecap": "round" }),
    nsText("Optimal 10% sucrose + trace boric acid stimulates tube emergence", { x: 360, y: 214, fill: "var(--text-muted)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "pg-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "pg-board", "data-bench-board": "pollen-germination" });
  const cScope = h("div", { class: "pg-comp" });
  const cTray = h("div", { class: "pg-comp" });
  const cDrop = h("div", { class: "pg-comp" });
  const cStop = h("div", { class: "pg-comp" });
  const bench = h("section", { class: "pg-bench", "aria-label": "Pollen germination bench" },
    h("div", { class: "pg-bench-head" },
      h("span", { class: "pg-bench-title", text: "POLLEN GERMINATION · SUCROSE & BORIC ACID" }),
      h("span", { class: "pg-bench-hint", text: "Drag sucrose % ◂ ▸ · arrows ±2% · Home/End" })
    ),
    boardHost,
    h("div", { class: "pg-companions" }, cScope, cTray, cDrop, cStop)
  );

  const statusEl = h("div", { class: "pg-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "pg-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "pg-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "pg-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "pg-nudges" },
      ...[4, 10, 20].map((v) => el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "sucrose_pct", value: v }); api.playSound?.("click"); } }, `${v}%`))
    ),
    makeToggle("hypotonic_burst_fault", "Pure water burst (fault)"),
    makeToggle("hypertonic_inhibit_fault", "Excess sucrose inhibition (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "pg-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "pg-telemetry" }, [["sc", "Sucrose"], ["tt", "Total"], ["gm", "Germinated"], ["gp", "Germ. %"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "pg-layout" }, bench, h("aside", { class: "pg-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const scopeComp = mountCompoundMicroscope(cScope, { objective: 10, focus: 0.9, specimen: "pollen" });
  const trayComp = mountSlidePrepTray(cTray, { coverslipLowered: true });
  const dropComp = mountDropperBottle(cDrop, { label: "10% SUCROSE", fillLevel: 0.78 });
  const stopComp = mountDigitalStopwatch(cStop, { elapsedSeconds: 900, running: false });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Pollen germination cavity slide bench" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    nsEl("circle", { cx: 338, cy: 230, r: 146, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 })
  );
  const pollenG = nsEl("g", {});
  const fieldTitle = nsText("", { x: 338, y: 58, fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(pollenG, fieldTitle);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("2%", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("10% (opt)", { x: xForP(10), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("24%", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const pHandle = nsEl("g", {
    "data-interactive-handle": "sucrose-pct-slider", tabindex: "0", role: "slider",
    "aria-label": "Adjust sucrose nutrient medium concentration", "aria-valuemin": "2", "aria-valuemax": "24",
    "aria-valuenow": String(initD.sucrose_pct), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("%", { x: 0, y: SLIDE_Y + 3.5, fill: "var(--bg-app)", "font-size": 9, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(pHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "85.0" });
  const loupeVal = nsText("85.0%", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 24, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("17 / 20 grains", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeMed = nsText("10% sucrose + H₃BO₃", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("GERMINATION RATE", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeMed
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated pollen tube growth tip shimmer and fault overlays");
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
    ctx.fillStyle = primary; ctx.globalAlpha = 0.45;
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2 + t * 0.5;
      const r = 36 + ((t * 24 + i * 16) % 88);
      ctx.beginPath(); ctx.arc(338 + r * Math.cos(ang), 230 + r * Math.sin(ang), 2.6, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("pure_water_pollen_burst_hypotonic")) {
      ctx.strokeStyle = faultCol; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 7);
      ctx.strokeRect(198, 90, 280, 280);
    }
    if (codes.has("excess_sucrose_hypertonic_inhibition")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.3 * Math.cos(t * 6);
      ctx.setLineDash([7, 4]); ctx.strokeRect(192, 84, 292, 292); ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForP(10); };
  on(pHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "sucrose_pct", value: pForX(svgX(e.clientX)) });
  });
  on(pHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "sucrose_pct", value: pForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(pHandle, "pointerup", endDrag); on(pHandle, "pointercancel", endDrag);
  on(pHandle, "keydown", (e) => {
    const step = e.shiftKey ? 4 : 2;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "sucrose-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "sucrose-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "sucrose_pct", value: 2 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "sucrose_pct", value: 24 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "pg-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    pollenG.replaceChildren();
    for (let i = 0; i < d.total_pollen; i += 1) {
      const a = i * 2.39996; const r = 20 + Math.sqrt(i / d.total_pollen) * 96;
      const cx = 338 + r * Math.cos(a); const cy = 230 + r * Math.sin(a);
      const isGerm = i < d.germinated_pollen;
      if (isGerm) {
        const tx = cx + 22 * Math.cos(a); const ty = cy + 22 * Math.sin(a);
        pollenG.append(nsEl("line", { x1: cx, y1: cy, x2: tx, y2: ty, stroke: "var(--accent-success)", "stroke-width": 3, "stroke-linecap": "round" }));
      }
      pollenG.append(nsEl("circle", { cx, cy, r: 7, fill: state.hypotonic_burst_fault ? "var(--accent-fault)" : "var(--accent-amber)", opacity: state.hypotonic_burst_fault ? "0.45" : "0.9" }));
    }
    fieldTitle.textContent = `${d.sucrose_pct}% sucrose · ${d.germinated_pollen}/${d.total_pollen} germinated (${d.germination_pct.toFixed(1)}%)`;
    pHandle.setAttribute("transform", `translate(${xForP(d.sucrose_pct).toFixed(1)}, 0)`);
    pHandle.setAttribute("aria-valuenow", String(d.sucrose_pct));
    loupeVal.textContent = `${d.germination_pct.toFixed(1)}%`;
    loupeSub.textContent = `${d.germinated_pollen} / ${d.total_pollen} grains`;
    loupeMed.textContent = `${d.sucrose_pct}% sucrose + H₃BO₃`;
    loupeG.setAttribute("data-loupe-value", d.germination_pct.toFixed(1));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    dropComp.render?.({ label: `${d.sucrose_pct}% SUCROSE`, fillLevel: 0.78 });
    tel.get("sc").textContent = `${d.sucrose_pct}%`;
    tel.get("tt").textContent = String(d.total_pollen);
    tel.get("gm").textContent = String(d.germinated_pollen);
    tel.get("gp").textContent = `${d.germination_pct.toFixed(1)}%`;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `Germination ${d.germination_pct.toFixed(1)}% (${d.germinated_pollen}/${d.total_pollen})`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "pg-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { scopeComp.resize?.(); trayComp.resize?.(); dropComp.resize?.(); stopComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      scopeComp.destroy?.(); trayComp.destroy?.(); dropComp.destroy?.(); stopComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
