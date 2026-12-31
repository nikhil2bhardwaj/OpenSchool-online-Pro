import { evaluate } from "./sim.js";
import { mountCompoundMicroscope, mountSlidePrepTray } from "../../../instruments/biology/instruments.js";
import { mountDropperBottle } from "../../../instruments/chemistry/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  upper_epidermis_dicot_low_stomata: "UPPER EPIDERMIS (LOW STOMATA)",
  dried_mount_missing_glycerine: "DRIED MOUNT (MISSING GLYCERINE)"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForS = (s) => SLIDE_X0 + ((s - 4) / 24) * (SLIDE_X1 - SLIDE_X0);
const sForX = (x) => Math.max(4, Math.min(28, Math.round(4 + ((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 24)));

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
.st-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.st-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.st-layout{grid-template-columns:1fr}}
.st-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.st-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.st-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.st-bench-hint{font-size:11.5px;color:var(--text-muted)}
.st-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.st-companions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
@media(max-width:720px){.st-companions{grid-template-columns:1fr}}
.st-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.st-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.st-section,.st-status,.st-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.st-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.st-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.st-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.st-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}
.st-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10px;cursor:pointer}
.st-nudges button:hover{border-color:var(--accent-primary)}
.st-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.st-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.st-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.st-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.st-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.st-faults{display:flex;flex-direction:column;gap:8px}
.st-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.st-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.st-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.st-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Stomata and guard cell schematic" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("STOMATA & GUARD CELLS · SI = [S / (E + S)] × 100", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("ellipse", { cx: 332, cy: 124, rx: 28, ry: 52, fill: "var(--accent-success)", opacity: "0.75" }),
    nsEl("ellipse", { cx: 388, cy: 124, rx: 28, ry: 52, fill: "var(--accent-success)", opacity: "0.75" }),
    nsEl("ellipse", { cx: 360, cy: 124, rx: 12, ry: 30, fill: "var(--bg-app)" }),
    nsText("Kidney-shaped guard cells regulate stomatal pore gas exchange", { x: 360, y: 214, fill: "var(--text-muted)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "st-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "st-board", "data-bench-board": "stomata-mount" });
  const cScope = h("div", { class: "st-comp" });
  const cTray = h("div", { class: "st-comp" });
  const cDrop = h("div", { class: "st-comp" });
  const bench = h("section", { class: "st-bench", "aria-label": "Stomata leaf peel bench" },
    h("div", { class: "st-bench-head" },
      h("span", { class: "st-bench-title", text: "LEAF PEEL STOMATA · GUARD CELLS & STOMATAL INDEX" }),
      h("span", { class: "st-bench-hint", text: "Drag stomata count ◂ ▸ · arrows ±1 · Home/End" })
    ),
    boardHost,
    h("div", { class: "st-companions" }, cScope, cTray, cDrop)
  );

  const statusEl = h("div", { class: "st-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "st-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "st-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "st-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "st-nudges" },
      ...[30, 40, 60].map((ev) => el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "epidermal_count", value: ev }); api.playSound?.("click"); } }, `E = ${ev}`))
    ),
    makeToggle("upper_epidermis_fault", "Upper dicot epidermis (fault)"),
    makeToggle("dried_mount_fault", "Dried mount missing glycerine (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "st-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "st-telemetry" }, [["sc", "Stomata (S)"], ["ec", "Epidermal (E)"], ["tc", "Total (E+S)"], ["si", "SI (%)"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "st-layout" }, bench, h("aside", { class: "st-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const scopeComp = mountCompoundMicroscope(cScope, { objective: 40, focus: 0.9, specimen: "stomata" });
  const trayComp = mountSlidePrepTray(cTray, { coverslipLowered: true });
  const dropComp = mountDropperBottle(cDrop, { label: "GLYCERINE", fillLevel: 0.8 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Stomata epidermal field view bench" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    nsEl("circle", { cx: 338, cy: 230, r: 146, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 })
  );
  const stomataG = nsEl("g", {});
  const fieldTitle = nsText("", { x: 338, y: 58, fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(stomataG, fieldTitle);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("S = 4", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("S = 12", { x: xForS(12), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("S = 28", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const sHandle = nsEl("g", {
    "data-interactive-handle": "stomata-count-slider", tabindex: "0", role: "slider",
    "aria-label": "Adjust stomata count per microscope field", "aria-valuemin": "4", "aria-valuemax": "28",
    "aria-valuenow": String(initD.stomata_count), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("S", { x: 0, y: SLIDE_Y + 3.5, fill: "var(--bg-app)", "font-size": 8.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(sHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "23.1" });
  const loupeVal = nsText("SI = 23.1%", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("12 / (40 + 12)", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeHint = nsText("Lower epidermis", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("STOMATAL INDEX", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeHint
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated transpiration vapour drift and fault overlays");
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
    ctx.fillStyle = primary; ctx.globalAlpha = 0.35;
    for (let i = 0; i < 6; i += 1) {
      const ang = (i / 6) * Math.PI * 2 + t * 0.4;
      const r = 40 + ((t * 28 + i * 18) % 90);
      ctx.beginPath(); ctx.arc(338 + r * Math.cos(ang), 230 + r * Math.sin(ang), 2.5, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("upper_epidermis_dicot_low_stomata")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.3 * Math.sin(t * 6);
      ctx.strokeRect(198, 90, 280, 280);
    }
    if (codes.has("dried_mount_missing_glycerine")) {
      ctx.strokeStyle = faultCol; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.6 + 0.3 * Math.cos(t * 6);
      ctx.setLineDash([7, 4]); ctx.strokeRect(192, 84, 292, 292); ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForS(12); };
  on(sHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "stomata_count", value: sForX(svgX(e.clientX)) });
  });
  on(sHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "stomata_count", value: sForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(sHandle, "pointerup", endDrag); on(sHandle, "pointercancel", endDrag);
  on(sHandle, "keydown", (e) => {
    const step = e.shiftKey ? 4 : 1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "stomata-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "stomata-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "stomata_count", value: 4 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "stomata_count", value: 28 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "st-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    stomataG.replaceChildren();
    const count = Math.min(28, d.stomata_count);
    for (let i = 0; i < count; i += 1) {
      const a = i * 2.39996; const r = 24 + Math.sqrt(i / Math.max(1, count)) * 102;
      const cx = 338 + r * Math.cos(a); const cy = 230 + r * Math.sin(a);
      stomataG.append(
        nsEl("ellipse", { cx: cx - 5, cy, rx: 5, ry: 9, fill: "var(--accent-success)", opacity: state.dried_mount_fault ? "0.4" : "0.85" }),
        nsEl("ellipse", { cx: cx + 5, cy, rx: 5, ry: 9, fill: "var(--accent-success)", opacity: state.dried_mount_fault ? "0.4" : "0.85" }),
        nsEl("ellipse", { cx, cy, rx: 2, ry: 5, fill: "var(--bg-app)" })
      );
    }
    fieldTitle.textContent = `S = ${d.stomata_count} · E = ${d.epidermal_count} · SI = ${d.stomatal_index_pct.toFixed(1)}%`;
    sHandle.setAttribute("transform", `translate(${xForS(state.stomata_count).toFixed(1)}, 0)`);
    sHandle.setAttribute("aria-valuenow", String(state.stomata_count));
    loupeVal.textContent = `SI = ${d.stomatal_index_pct.toFixed(1)}%`;
    loupeSub.textContent = `${d.stomata_count} / (${d.epidermal_count} + ${d.stomata_count})`;
    loupeHint.textContent = state.upper_epidermis_fault ? "Upper epidermis" : "Lower epidermis";
    loupeG.setAttribute("data-loupe-value", d.stomatal_index_pct.toFixed(1));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    scopeComp.render?.({ objective: 40, focus: state.dried_mount_fault ? 0.4 : 0.92, specimen: "stomata" });
    tel.get("sc").textContent = String(d.stomata_count);
    tel.get("ec").textContent = String(d.epidermal_count);
    tel.get("tc").textContent = String(d.total_cells);
    tel.get("si").textContent = `${d.stomatal_index_pct.toFixed(1)}%`;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `SI = ${d.stomatal_index_pct.toFixed(1)}% (${d.stomata_count}/${d.total_cells})`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "st-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { scopeComp.resize?.(); trayComp.resize?.(); dropComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      scopeComp.destroy?.(); trayComp.destroy?.(); dropComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
