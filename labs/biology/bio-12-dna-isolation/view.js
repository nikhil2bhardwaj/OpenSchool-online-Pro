import { SAMPLES, evaluate } from "./sim.js";
import { mountTestTubeBioAssay } from "../../../instruments/biology/instruments.js";
import { mountDropperBottle, mountThermometerCalorimeter } from "../../../instruments/chemistry/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  warm_ethanol_poor_precipitation: "WARM ETHANOL (POOR YIELD)",
  vigorous_stirring_shears_dna_strands: "VIGOROUS STIRRING (DNA SHEARED)"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForT = (t) => SLIDE_X0 + (t / 28) * (SLIDE_X1 - SLIDE_X0);
const tForX = (x) => Math.max(0, Math.min(28, Math.round((((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 28) / 2) * 2));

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
.dn-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.dn-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.dn-layout{grid-template-columns:1fr}}
.dn-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.dn-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.dn-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.dn-bench-hint{font-size:11.5px;color:var(--text-muted)}
.dn-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.dn-companions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
@media(max-width:720px){.dn-companions{grid-template-columns:1fr}}
.dn-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.dn-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.dn-section,.dn-status,.dn-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.dn-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.dn-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.dn-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.dn-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}
.dn-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10px;cursor:pointer}
.dn-nudges button:hover{border-color:var(--accent-primary)}
.dn-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.dn-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.dn-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.dn-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.dn-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.dn-faults{display:flex;flex-direction:column;gap:8px}
.dn-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.dn-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.dn-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.dn-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "DNA isolation precipitation layers schematic" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("DNA ISOLATION · DETERGENT + NaCl + CHILLED ETHANOL", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("rect", { x: 316, y: 58, width: 88, height: 152, rx: 32, fill: "var(--bg-app)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsEl("rect", { x: 322, y: 132, width: 76, height: 72, rx: 24, fill: "var(--accent-success)", opacity: "0.45" }),
    nsEl("rect", { x: 322, y: 74, width: 76, height: 58, fill: "var(--accent-primary)", opacity: "0.28" }),
    nsEl("line", { x1: 326, y1: 130, x2: 394, y2: 130, stroke: "var(--inst-face)", "stroke-width": 4 }),
    nsText("White DNA threads precipitate at the chilled ethanol interface", { x: 360, y: 228, fill: "var(--text-muted)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "dn-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "dn-board", "data-bench-board": "dna-isolation" });
  const cTube = h("div", { class: "dn-comp" });
  const cDrop = h("div", { class: "dn-comp" });
  const cTher = h("div", { class: "dn-comp" });
  const bench = h("section", { class: "dn-bench", "aria-label": "Plant DNA isolation bench" },
    h("div", { class: "dn-bench-head" },
      h("span", { class: "dn-bench-title", text: "DNA ISOLATION · CHILLED ETHANOL PRECIPITATION" }),
      h("span", { class: "dn-bench-hint", text: "Drag ethanol °C ◂ ▸ · arrows ±2 °C · Home/End" })
    ),
    boardHost,
    h("div", { class: "dn-companions" }, cTube, cDrop, cTher)
  );

  const statusEl = h("div", { class: "dn-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "dn-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "dn-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "dn-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "dn-nudges" }, ...SAMPLES.map((sp) => el("button", {
      type: "button", onclick: () => { api.dispatch({ type: "set", key: "sample_index", value: sp.id }); api.playSound?.("click"); }
    }, sp.name))),
    makeToggle("warm_ethanol_fault", "Warm ethanol (fault)"),
    makeToggle("shear_dna_fault", "Vigorous stirring shear (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "dn-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "dn-telemetry" }, [["sp", "Sample"], ["tm", "Ethanol T"], ["yd", "DNA Yield"], ["in", "Integrity"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "dn-layout" }, bench, h("aside", { class: "dn-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const tubeComp = mountTestTubeBioAssay(cTube, { reagent: "Chilled EtOH", colorHex: "#0ea5e9" });
  const dropComp = mountDropperBottle(cDrop, { label: "95% ETHANOL", fillLevel: 0.8 });
  const therComp = mountThermometerCalorimeter(cTher, { temperatureC: initD.ethanol_temp_c, minC: 0, maxC: 40 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "DNA isolation ethanol precipitation tube bench" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Test tube
    nsEl("rect", { x: 266, y: 88, width: 144, height: 280, rx: 56, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    // Lower plant lysate aqueous layer
    nsEl("rect", { x: 274, y: 224, width: 128, height: 136, rx: 46, fill: "var(--accent-success)", opacity: "0.48" }),
    // Upper chilled ethanol layer
    nsEl("rect", { x: 274, y: 124, width: 128, height: 100, fill: "var(--accent-primary)", opacity: "0.26" })
  );
  const dnaThreads = nsEl("g", {});
  const spoolRod = nsEl("line", { x1: 338, y1: 58, x2: 338, y2: 236, stroke: "var(--inst-face)", "stroke-width": 4, opacity: "0.75" });
  const tubeTitle = nsText("", { x: 338, y: 48, fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(dnaThreads, spoolRod, tubeTitle);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("0 °C", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--accent-primary)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("4 °C (ice)", { x: xForT(4), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("28 °C", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const tHandle = nsEl("g", {
    "data-interactive-handle": "ethanol-temp-slider", tabindex: "0", role: "slider",
    "aria-label": "Adjust chilled ethanol temperature in degrees Celsius", "aria-valuemin": "0", "aria-valuemax": "28",
    "aria-valuenow": String(initD.ethanol_temp_c), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("°C", { x: 0, y: SLIDE_Y + 3.5, fill: "var(--bg-app)", "font-size": 8, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(tHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "3.20" });
  const loupeVal = nsText("3.20 mg", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 24, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("96% integrity", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeNote = nsText("Green Pea · 4 °C", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("PRECIPITATED DNA", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeNote
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated DNA precipitation flecks and fault overlays");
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
    ctx.fillStyle = primary; ctx.globalAlpha = 0.65;
    for (let i = 0; i < 6; i += 1) {
      const cx = 294 + i * 18 + 6 * Math.sin(t * 2.5 + i);
      const cy = 222 - ((t * 26 + i * 14) % 72);
      ctx.beginPath(); ctx.arc(cx, cy, 2.7, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("warm_ethanol_poor_precipitation")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 6);
      ctx.strokeRect(270, 120, 136, 108);
    }
    if (codes.has("vigorous_stirring_shears_dna_strands")) {
      ctx.strokeStyle = faultCol; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.6 + 0.3 * Math.cos(t * 7);
      ctx.setLineDash([7, 4]); ctx.strokeRect(264, 198, 148, 56); ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForT(4); };
  on(tHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "ethanol_temp_c", value: tForX(svgX(e.clientX)) });
  });
  on(tHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "ethanol_temp_c", value: tForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(tHandle, "pointerup", endDrag); on(tHandle, "pointercancel", endDrag);
  on(tHandle, "keydown", (e) => {
    const step = e.shiftKey ? 4 : 2;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "temp-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "temp-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "ethanol_temp_c", value: 0 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "ethanol_temp_c", value: 28 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "dn-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    dnaThreads.replaceChildren();
    const lines = Math.max(2, Math.round((d.dna_yield_mg / 3.2) * 8));
    for (let i = 0; i < lines; i += 1) {
      const y = 216 - i * 8;
      const spread = state.shear_dna_fault ? 16 : 52;
      dnaThreads.append(nsEl("path", {
        d: `M${338 - spread} ${y} Q338 ${y - 6} ${338 + spread} ${y + 3}`,
        fill: "none", stroke: "var(--inst-face)", "stroke-width": state.shear_dna_fault ? 1.5 : 3, opacity: d.faults.length ? "0.45" : "0.92"
      }));
    }
    tubeTitle.textContent = `${d.sample_name} · ${d.ethanol_temp_c} °C · ${d.dna_yield_mg.toFixed(2)} mg DNA`;
    tHandle.setAttribute("transform", `translate(${xForT(state.ethanol_temp_c).toFixed(1)}, 0)`);
    tHandle.setAttribute("aria-valuenow", String(state.ethanol_temp_c));
    loupeVal.textContent = `${d.dna_yield_mg.toFixed(2)} mg`;
    loupeSub.textContent = `${d.strand_integrity_pct}% integrity`;
    loupeNote.textContent = `${d.sample_name} · ${d.ethanol_temp_c} °C`;
    loupeG.setAttribute("data-loupe-value", d.dna_yield_mg.toFixed(2));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    therComp.render?.({ temperatureC: d.ethanol_temp_c, minC: 0, maxC: 40 });
    tel.get("sp").textContent = d.sample_name;
    tel.get("tm").textContent = `${d.ethanol_temp_c} °C`;
    tel.get("yd").textContent = `${d.dna_yield_mg.toFixed(2)} mg`;
    tel.get("in").textContent = `${d.strand_integrity_pct}%`;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `${d.sample_name} · ${d.dna_yield_mg.toFixed(2)} mg (${d.strand_integrity_pct}%)`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "dn-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { tubeComp.resize?.(); dropComp.resize?.(); therComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      tubeComp.destroy?.(); dropComp.destroy?.(); therComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
