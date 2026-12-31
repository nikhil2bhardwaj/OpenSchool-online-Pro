import { PIGMENTS, evaluate } from "./sim.js";
import { mountChromatographyJar, mountDropperBottle } from "../../../instruments/chemistry/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  spot_submerged_below_solvent_line: "SPOT SUBMERGED BELOW SOLVENT LINE",
  ink_pen_baseline_bleed: "INK PEN BASELINE BLEED"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForFront = (cm) => SLIDE_X0 + ((cm - 4) / 8) * (SLIDE_X1 - SLIDE_X0);
const frontForX = (x) => Math.max(4, Math.min(12, Math.round((4 + ((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 8) * 2) / 2));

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
.ch-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.ch-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.ch-layout{grid-template-columns:1fr}}
.ch-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.ch-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.ch-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.ch-bench-hint{font-size:11.5px;color:var(--text-muted)}
.ch-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.ch-companions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media(max-width:640px){.ch-companions{grid-template-columns:1fr}}
.ch-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.ch-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.ch-section,.ch-status,.ch-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.ch-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.ch-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.ch-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.ch-nudges{display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-bottom:10px}
.ch-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10px;cursor:pointer}
.ch-nudges button:hover{border-color:var(--accent-primary)}
.ch-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.ch-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ch-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.ch-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.ch-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.ch-faults{display:flex;flex-direction:column;gap:8px}
.ch-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.ch-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.ch-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.ch-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Paper chromatography Rf schematic" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("PAPER CHROMATOGRAPHY · Rf = d_solute / d_solvent", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("rect", { x: 300, y: 54, width: 120, height: 150, rx: 6, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsEl("line", { x1: 308, y1: 180, x2: 412, y2: 180, stroke: "var(--inst-ink)", "stroke-width": 1.5 }),
    nsEl("circle", { cx: 360, cy: 112, r: 9, fill: "var(--accent-primary)" }),
    nsEl("circle", { cx: 360, cy: 76, r: 8, fill: "var(--accent-amber)" }),
    nsText("Keep pencil origin baseline at least 2 cm above solvent", { x: 360, y: 226, fill: "var(--text-muted)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "ch-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "ch-board", "data-bench-board": "paper-chromatography" });
  const cJar = h("div", { class: "ch-comp" });
  const cDrop = h("div", { class: "ch-comp" });
  const bench = h("section", { class: "ch-bench", "aria-label": "Paper chromatography bench" },
    h("div", { class: "ch-bench-head" },
      h("span", { class: "ch-bench-title", text: "PAPER CHROMATOGRAPHY · PIGMENT SEPARATION" }),
      h("span", { class: "ch-bench-hint", text: "Drag solvent front ◂ ▸ · arrows ±0.5 cm · Home/End" })
    ),
    boardHost,
    h("div", { class: "ch-companions" }, cJar, cDrop)
  );

  const statusEl = h("div", { class: "ch-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "ch-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "ch-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "ch-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "ch-nudges" }, ...PIGMENTS.map((p) => el("button", {
      type: "button", onclick: () => { api.dispatch({ type: "set", key: "pigment_index", value: p.id }); api.playSound?.("click"); }
    }, p.name))),
    makeToggle("spot_submerged_fault", "Spot submerged in solvent (fault)"),
    makeToggle("ink_bleed_fault", "Ink pen baseline bleed (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "ch-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "ch-telemetry" }, [["pg", "Pigment"], ["df", "d_solvent"], ["ds", "d_solute"], ["rf", "Rf"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "ch-layout" }, bench, h("aside", { class: "ch-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const jarComp = mountChromatographyJar(cJar, { progress: initD.progress, solventHeightCm: initD.solvent_front_cm });
  const dropComp = mountDropperBottle(cDrop, { label: "LEAF EXTRACT", fillLevel: 0.72 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Chromatography jar and paper strip bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Glass developing jar
    nsEl("rect", { x: 224, y: 88, width: 236, height: 294, rx: 14, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    nsEl("rect", { x: 214, y: 74, width: 256, height: 18, rx: 4, fill: "var(--inst-bezel-light)" }),
    // Filter paper strip
    nsEl("rect", { x: 274, y: 102, width: 136, height: 266, rx: 3, fill: "var(--inst-face)" }),
    // Solvent pool at bottom
    nsEl("rect", { x: 228, y: 342, width: 228, height: 36, rx: 4, fill: "var(--accent-primary)", opacity: "0.28" })
  );
  const baseline = nsEl("line", { x1: 280, y1: 318, x2: 404, y2: 318, stroke: "var(--inst-ink)", "stroke-width": 2 });
  const frontLine = nsEl("line", { x1: 276, y1: 152, x2: 408, y2: 152, stroke: "var(--accent-primary)", "stroke-width": 2, "stroke-dasharray": "5 3" });
  const spotEls = PIGMENTS.map((p) => nsEl("ellipse", { cx: 342, cy: 220, rx: 22, ry: 9, fill: `var(${p.colorToken})`, opacity: "0.85" }));
  const bleedRect = nsEl("rect", { x: 282, y: 270, width: 120, height: 48, fill: "var(--accent-negative)", opacity: "0", rx: 4 });
  const pigTitle = nsText("", { x: 342, y: 58, fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(baseline, bleedRect, frontLine, ...spotEls, pigTitle);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("4.0 cm", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("10.0 cm", { x: xForFront(10), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("12.0 cm", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const frontHandle = nsEl("g", {
    "data-interactive-handle": "solvent-front-slider", tabindex: "0", role: "slider",
    "aria-label": "Adjust solvent front distance in centimetres", "aria-valuemin": "4", "aria-valuemax": "12",
    "aria-valuenow": String(initD.solvent_front_cm), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("Rf", { x: 0, y: SLIDE_Y + 3.5, fill: "var(--bg-app)", "font-size": 8, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(frontHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "0.58" });
  const loupeVal = nsText("Rf = 0.58", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("5.80 / 10.0 cm", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupePg = nsText("Chlorophyll a", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("RETENTION RATIO", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupePg
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated capillary solvent rise and fault alerts");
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
    ctx.fillStyle = primary; ctx.globalAlpha = 0.55;
    for (let i = 0; i < 6; i += 1) {
      const cx = 290 + i * 21;
      const cy = 338 - ((t * 42 + i * 22) % Math.max(30, d.solvent_front_cm * 15));
      ctx.beginPath(); ctx.arc(cx, cy, 2.8, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("spot_submerged_below_solvent_line")) {
      ctx.strokeStyle = faultCol; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 7);
      ctx.strokeRect(224, 338, 236, 44);
    }
    if (codes.has("ink_pen_baseline_bleed")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.cos(t * 6);
      ctx.setLineDash([7, 4]);
      ctx.strokeRect(274, 266, 136, 62);
      ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForFront(10); };
  on(frontHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "solvent_front_cm", value: frontForX(svgX(e.clientX)) });
  });
  on(frontHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "solvent_front_cm", value: frontForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(frontHandle, "pointerup", endDrag); on(frontHandle, "pointercancel", endDrag);
  on(frontHandle, "keydown", (e) => {
    const step = e.shiftKey ? 1.0 : 0.5;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "front-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "front-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "solvent_front_cm", value: 4 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "solvent_front_cm", value: 12 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "ch-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    const baseY = state.spot_submerged_fault ? 354 : 318;
    const risePx = d.solvent_front_cm * 16.5;
    baseline.setAttribute("y1", String(baseY));
    baseline.setAttribute("y2", String(baseY));
    baseline.setAttribute("stroke", state.ink_bleed_fault ? "var(--accent-negative)" : "var(--inst-ink)");
    bleedRect.setAttribute("opacity", state.ink_bleed_fault ? "0.35" : "0");
    frontLine.setAttribute("y1", (baseY - risePx).toFixed(1));
    frontLine.setAttribute("y2", (baseY - risePx).toFixed(1));
    PIGMENTS.forEach((p, idx) => {
      const sy = state.spot_submerged_fault ? 358 : baseY - p.rf * risePx;
      spotEls[idx].setAttribute("cy", sy.toFixed(1));
      spotEls[idx].setAttribute("opacity", idx === d.pigment_index ? "0.98" : "0.35");
      spotEls[idx].setAttribute("rx", idx === d.pigment_index ? "26" : "18");
    });
    pigTitle.textContent = `${d.pigment_name} · ${d.pigment_hue} · Rf = ${d.rf_value.toFixed(2)}`;
    frontHandle.setAttribute("transform", `translate(${xForFront(d.solvent_front_cm).toFixed(1)}, 0)`);
    frontHandle.setAttribute("aria-valuenow", String(d.solvent_front_cm));
    loupeVal.textContent = `Rf = ${d.rf_value.toFixed(2)}`;
    loupeSub.textContent = `${d.solute_distance_cm.toFixed(2)} / ${d.solvent_front_cm.toFixed(1)} cm`;
    loupePg.textContent = d.pigment_name;
    loupeG.setAttribute("data-loupe-value", d.rf_value.toFixed(2));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    jarComp.render?.({ progress: d.progress, solventHeightCm: d.solvent_front_cm });
    tel.get("pg").textContent = d.pigment_name;
    tel.get("df").textContent = `${d.solvent_front_cm.toFixed(1)} cm`;
    tel.get("ds").textContent = `${d.solute_distance_cm.toFixed(2)} cm`;
    tel.get("rf").textContent = d.rf_value.toFixed(2);
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `${d.pigment_name} · Rf = ${d.rf_value.toFixed(2)}`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "ch-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { jarComp.resize?.(); dropComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      jarComp.destroy?.(); dropComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
