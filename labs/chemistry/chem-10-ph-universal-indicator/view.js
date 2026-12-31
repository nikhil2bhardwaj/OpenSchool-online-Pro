import { PH_SAMPLES, evaluate } from "./sim.js";
import { mountpHStripComparator, mountTestTubeRack, mountDropperBottle } from "../../../instruments/chemistry/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 588;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  contaminated_dropper_cross_neutralization: "CONTAMINATED DROPPER — CROSS-NEUTRALIZATION",
  dry_solid_hcl_no_ionization: "DRY HCl — NO IONIZATION WITHOUT WATER"
};

function getCssVar(name, fallback = "") {
  try { const v = getComputedStyle(document.documentElement).getPropertyValue(name); return v ? v.trim() || fallback : fallback; } catch { return fallback; }
}
const xForPh = (ph) => SLIDE_X0 + (ph / 14) * (SLIDE_X1 - SLIDE_X0);
const xForIdx = (i) => SLIDE_X0 + (i / 5) * (SLIDE_X1 - SLIDE_X0);
const idxForX = (x) => Math.max(0, Math.min(5, Math.round(((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 5)));

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === "text") node.textContent = String(v);
    else if (k === "checked") node.checked = Boolean(v);
    else if (k.startsWith("on") && typeof v === "function") { const t = k.slice(2).toLowerCase(); node.addEventListener(t, v); if (typeof h._onAdd === "function") h._onAdd(node, t, v); }
    else if (v === true) node.setAttribute(k, "");
    else node.setAttribute(k, String(v));
  }
  for (const ch of children.flat()) { if (ch === undefined || ch === null || ch === false) continue; node.append(ch instanceof Node ? ch : document.createTextNode(String(ch))); }
  return node;
}
function nsEl(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) node.setAttribute(k, String(v));
  for (const ch of children) if (ch) node.append(ch);
  return node;
}
function nsText(str, attrs = {}) { const node = nsEl("text", attrs); node.textContent = str; return node; }

const STYLE_TEXT = `
.ph-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.ph-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.ph-layout{grid-template-columns:1fr}}
.ph-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.ph-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.ph-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.ph-bench-hint{font-size:11.5px;color:var(--text-muted)}
.ph-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.ph-companions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
@media(max-width:720px){.ph-companions{grid-template-columns:1fr}}
.ph-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.ph-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.ph-section,.ph-status,.ph-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.ph-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.ph-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.ph-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.ph-nudges{display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-bottom:10px}
.ph-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10.5px;cursor:pointer}
.ph-nudges button:hover{border-color:var(--accent-primary)}
.ph-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.ph-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.ph-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.ph-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.ph-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.ph-faults{display:flex;flex-direction:column;gap:8px}
.ph-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.ph-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.ph-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.ph-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Universal pH scale from 0 to 14" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("UNIVERSAL pH SCALE · pH = −log₁₀[H⁺] · pH + pOH = 14", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" })
  );
  const cols = ["var(--accent-fault)", "var(--accent-amber)", "var(--accent-amber)", "var(--accent-success)", "var(--accent-primary)", "var(--accent-primary)"];
  cols.forEach((c, i) => root.append(nsEl("rect", { x: 60 + i * 100, y: 84, width: 92, height: 68, rx: 6, fill: c, opacity: 0.72 })));
  root.append(
    nsText("Strong Acid (1)  ←  Neutral Water (7)  →  Strong Base (13)", { x: 360, y: 204, fill: "var(--text-muted)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "ph-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "ph-board", "data-bench-board": "ph-universal-indicator" });
  const cComp = h("div", { class: "ph-comp" }); const cRack = h("div", { class: "ph-comp" }); const cDrop = h("div", { class: "ph-comp" });
  const bench = h("section", { class: "ph-bench", "aria-label": "pH universal indicator bench" },
    h("div", { class: "ph-bench-head" },
      h("span", { class: "ph-bench-title", text: "pH PAPER & UNIVERSAL INDICATOR BENCH" }),
      h("span", { class: "ph-bench-hint", text: "Drag sample selector ◂ ▸ · arrows switch sample · Home/End" })
    ),
    boardHost,
    h("div", { class: "ph-companions" }, cComp, cRack, cDrop)
  );

  const statusEl = h("div", { class: "ph-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "ph-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "ph-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "ph-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "ph-nudges" }, ...PH_SAMPLES.map((sp) => el("button", {
      type: "button", onclick: () => { api.dispatch({ type: "set", key: "sample_index", value: sp.id }); api.playSound?.("click"); }
    }, `${sp.id}: ${sp.name}`))),
    makeToggle("contaminated_dropper", "Contaminated dropper (fault)"),
    makeToggle("dry_hcl_fault", "Dry HCl gas (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "ph-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "ph-telemetry" }, [["ph", "pH"], ["poh", "pOH"], ["log", "log₁₀[H⁺]"], ["nat", "Nature"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "ph-layout" }, bench, h("aside", { class: "ph-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const phComp = mountpHStripComparator(cComp, { ph: initD.ph, sampleLabel: initD.sample_name });
  const rackComp = mountTestTubeRack(cRack, { tubes: 3 });
  const dropComp = mountDropperBottle(cDrop, { label: initD.sample_name.toUpperCase(), fillLevel: 0.72 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "pH comparator 960 by 560 bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // pH 0..14 comparator strip bar
    nsText("UNIVERSAL INDICATOR pH CHART (0–14)", { x: 348, y: 92, fill: "var(--text-secondary)", "font-size": 10.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  for (let p = 0; p <= 14; p += 1) {
    const bx = 92 + p * 36;
    const fill = p <= 2 ? "var(--accent-fault)" : (p <= 5 ? "var(--accent-amber)" : (p <= 8 ? "var(--accent-success)" : "var(--accent-primary)"));
    boardSvg.append(
      nsEl("rect", { x: bx, y: 116, width: 32, height: 74, rx: 4, fill, opacity: 0.72 }),
      nsText(String(p), { x: bx + 16, y: 210, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
    );
  }
  const activeBar = nsEl("rect", { x: 108, y: 256, width: 480, height: 64, rx: 8, fill: "var(--accent-amber)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 });
  const activeText = nsText("", { x: 348, y: 294, fill: "var(--bg-app)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const phMarker = nsEl("polygon", { fill: "var(--text-primary)" });
  boardSvg.append(activeBar, activeText, phMarker);

  // Slider rail
  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("HCl (1.0)", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--accent-fault)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Water (7.0)", { x: xForIdx(3), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("NaOH (13.0)", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--accent-primary)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const sampleHandle = nsEl("g", {
    "data-interactive-handle": "ph-sample-slider", tabindex: "0", role: "slider",
    "aria-label": "Select pH test sample", "aria-valuemin": "0", "aria-valuemax": "5",
    "aria-valuenow": String(initD.sample_index), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("pH", { x: 0, y: SLIDE_Y + 3.5, fill: "var(--bg-app)", "font-size": 8, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(sampleHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "2.3" });
  const loupeVal = nsText("pH = 2.3", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 20, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("pOH = 11.7", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeNat = nsText("WEAK ACID", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("STRIP READOUT", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeNat
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated reagent drop and pH indicator highlight");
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
    // Animated drop shimmer on active strip
    const px = 140 + ((t * 120) % 416);
    ctx.fillStyle = primary; ctx.globalAlpha = 0.5;
    ctx.beginPath(); ctx.arc(px, 288, 5, 0, Math.PI * 2); ctx.fill();
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("contaminated_dropper_cross_neutralization")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 7);
      ctx.strokeRect(104, 252, 488, 72);
    }
    if (codes.has("dry_solid_hcl_no_ionization")) {
      ctx.strokeStyle = primary; ctx.lineWidth = 2.5;
      ctx.globalAlpha = 0.5 + 0.3 * Math.cos(t * 5);
      ctx.setLineDash([8, 5]);
      ctx.strokeRect(100, 248, 496, 80);
      ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForIdx(1); };
  on(sampleHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "sample_index", value: idxForX(svgX(e.clientX)) });
  });
  on(sampleHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "sample_index", value: idxForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(sampleHandle, "pointerup", endDrag); on(sampleHandle, "pointercancel", endDrag);
  on(sampleHandle, "keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "sample-adjust", delta: 1 }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "sample-adjust", delta: -1 }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "sample_index", value: 0 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "sample_index", value: 5 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "ph-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    const color = d.ph <= 2.5 ? "var(--accent-fault)" : (d.ph < 6.5 ? "var(--accent-amber)" : (d.ph <= 7.8 ? "var(--accent-success)" : "var(--accent-primary)"));
    activeBar.setAttribute("fill", color);
    activeText.textContent = `${d.sample_name} · pH ${d.ph.toFixed(1)}`;
    const mx = 108 + d.ph * 36;
    phMarker.setAttribute("points", `${(mx - 7).toFixed(1)},236 ${(mx + 7).toFixed(1)},236 ${mx.toFixed(1)},248`);
    sampleHandle.setAttribute("transform", `translate(${xForIdx(d.sample_index).toFixed(1)}, 0)`);
    sampleHandle.setAttribute("aria-valuenow", String(d.sample_index));
    loupeVal.textContent = `pH = ${d.ph.toFixed(1)}`;
    loupeSub.textContent = `pOH = ${d.poh.toFixed(1)}`;
    loupeNat.textContent = d.sample_nature.toUpperCase();
    loupeG.setAttribute("data-loupe-value", d.ph.toFixed(1));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    phComp.render?.({ ph: d.ph, sampleLabel: d.sample_name });
    rackComp.render?.({ tubes: 3 });
    dropComp.render?.({ label: d.sample_name.toUpperCase(), fillLevel: 0.72 });
    tel.get("ph").textContent = d.ph.toFixed(1);
    tel.get("poh").textContent = d.poh.toFixed(1);
    tel.get("log").textContent = d.h_conc_log.toFixed(1);
    tel.get("nat").textContent = d.sample_nature;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `${d.sample_name} · pH ${d.ph.toFixed(1)}`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "ph-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { phComp.resize?.(); rackComp.resize?.(); dropComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      phComp.destroy?.(); rackComp.destroy?.(); dropComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
