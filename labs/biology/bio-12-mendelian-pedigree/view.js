import { CROSSES, evaluate } from "./sim.js";
import { mountPunnettSimCanvas } from "../../../instruments/biology/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  small_sample_size_chi_square_drift: "SMALL SAMPLE χ² DRIFT"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForN = (n) => SLIDE_X0 + ((n - 16) / 384) * (SLIDE_X1 - SLIDE_X0);
const nForX = (x) => Math.max(16, Math.min(400, Math.round((16 + ((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 384) / 16) * 16));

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
.mp-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.mp-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.mp-layout{grid-template-columns:1fr}}
.mp-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.mp-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.mp-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.mp-bench-hint{font-size:11.5px;color:var(--text-muted)}
.mp-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.mp-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.mp-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.mp-section,.mp-status,.mp-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.mp-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.mp-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.mp-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.mp-nudges{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px}
.mp-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10px;cursor:pointer}
.mp-nudges button:hover{border-color:var(--accent-primary)}
.mp-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.mp-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.mp-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.mp-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.mp-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.mp-faults{display:flex;flex-direction:column;gap:8px}
.mp-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.mp-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.mp-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.mp-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Mendelian Punnett square schematic" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("MENDELIAN INHERITANCE · 3:1 · 9:3:3:1 · χ² = Σ(O−E)²/E", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("rect", { x: 280, y: 60, width: 76, height: 64, rx: 6, fill: "var(--accent-primary)", opacity: "0.45", stroke: "var(--inst-bezel-light)" }),
    nsEl("rect", { x: 364, y: 60, width: 76, height: 64, rx: 6, fill: "var(--accent-primary)", opacity: "0.3", stroke: "var(--inst-bezel-light)" }),
    nsEl("rect", { x: 280, y: 132, width: 76, height: 64, rx: 6, fill: "var(--accent-primary)", opacity: "0.3", stroke: "var(--inst-bezel-light)" }),
    nsEl("rect", { x: 364, y: 132, width: 76, height: 64, rx: 6, fill: "var(--accent-amber)", opacity: "0.45", stroke: "var(--inst-bezel-light)" }),
    nsText("TT", { x: 318, y: 98, fill: "var(--text-primary)", "font-size": 18, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Tt", { x: 402, y: 98, fill: "var(--text-primary)", "font-size": 18, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Tt", { x: 318, y: 170, fill: "var(--text-primary)", "font-size": 18, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("tt", { x: 402, y: 170, fill: "var(--text-primary)", "font-size": 18, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Larger sample sizes N minimize random chi-square drift", { x: 360, y: 222, fill: "var(--text-muted)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "mp-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "mp-board", "data-bench-board": "mendelian-pedigree" });
  const cPun = h("div", { class: "mp-comp" });
  const bench = h("section", { class: "mp-bench", "aria-label": "Mendelian Punnett and chi-square bench" },
    h("div", { class: "mp-bench-head" },
      h("span", { class: "mp-bench-title", text: "MENDELIAN INHERITANCE · PUNNETT & χ² TEST" }),
      h("span", { class: "mp-bench-hint", text: "Drag sample size N ◂ ▸ · arrows ±16 · Home/End" })
    ),
    boardHost,
    cPun
  );

  const statusEl = h("div", { class: "mp-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "mp-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "mp-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "mp-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "mp-nudges" }, ...CROSSES.map((c) => el("button", {
      type: "button", onclick: () => { api.dispatch({ type: "set", key: "cross_index", value: c.id }); api.playSound?.("click"); }
    }, c.name))),
    makeToggle("small_sample_fault", "Small sample χ² drift (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "mp-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "mp-telemetry" }, [["cr", "Cross"], ["ns", "Sample N"], ["dm", "Obs. Dom"], ["ch", "χ²"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "mp-layout" }, bench, h("aside", { class: "mp-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const punComp = mountPunnettSimCanvas(cPun, { cross: "monohybrid", sampleSize: initD.sample_size });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Punnett square and chi-square bar chart bench" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    nsEl("rect", { x: 108, y: 84, width: 460, height: 280, rx: 12, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 })
  );
  const barsG = nsEl("g", {});
  const crTitle = nsText("", { x: 338, y: 58, fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(barsG, crTitle);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("N = 16", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("N = 160", { x: xForN(160), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("N = 400", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const nHandle = nsEl("g", {
    "data-interactive-handle": "sample-size-slider", tabindex: "0", role: "slider",
    "aria-label": "Adjust genetic cross offspring sample size N", "aria-valuemin": "16", "aria-valuemax": "400",
    "aria-valuenow": String(initD.sample_size), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("N", { x: 0, y: SLIDE_Y + 3.5, fill: "var(--bg-app)", "font-size": 9, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(nHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "0.53" });
  const loupeVal = nsText("χ² = 0.53", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 22, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("df = 1 · crit 3.841", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeFit = nsText("Fit Accepted", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("CHI-SQUARE FIT", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeFit
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated genetic sampling dots and fault overlays");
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
    ctx.fillStyle = primary; ctx.globalAlpha = 0.55;
    for (let i = 0; i < 6; i += 1) {
      const cx = 148 + i * 74 + 12 * Math.sin(t * 2 + i);
      const cy = 112 + 12 * Math.cos(t * 1.8 + i);
      ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("small_sample_size_chi_square_drift")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 6);
      ctx.strokeRect(108, 84, 460, 280);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForN(160); };
  on(nHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "sample_size", value: nForX(svgX(e.clientX)) });
  });
  on(nHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "sample_size", value: nForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(nHandle, "pointerup", endDrag); on(nHandle, "pointercancel", endDrag);
  on(nHandle, "keydown", (e) => {
    const step = e.shiftKey ? 32 : 16;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "sample-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "sample-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "sample_size", value: 16 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "sample_size", value: 400 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "mp-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    barsG.replaceChildren();
    const maxV = Math.max(...d.observed, ...d.expected, 1);
    const kCount = d.observed.length;
    const labels = kCount === 2 ? ["Dominant (3)", "Recessive (1)"] : ["Dom-Dom (9)", "Dom-Rec (3)", "Rec-Dom (3)", "Rec-Rec (1)"];
    const slotW = 380 / kCount;
    for (let i = 0; i < kCount; i += 1) {
      const bx = 148 + i * slotW + slotW * 0.14;
      const bw = slotW * 0.72;
      const hObs = (d.observed[i] / maxV) * 182;
      const hExp = (d.expected[i] / maxV) * 182;
      barsG.append(
        nsEl("rect", { x: bx, y: 332 - hObs, width: bw, height: Math.max(4, hObs), rx: 5, fill: i === 0 ? "var(--accent-primary)" : "var(--accent-amber)", opacity: "0.85" }),
        nsEl("line", { x1: bx - 4, y1: 332 - hExp, x2: bx + bw + 4, y2: 332 - hExp, stroke: "var(--inst-face)", "stroke-width": 2.5, "stroke-dasharray": "4 2" }),
        nsText(`${Math.round(d.observed[i])}`, { x: bx + bw / 2, y: 324 - hObs, fill: "var(--text-primary)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
        nsText(labels[i], { x: bx + bw / 2, y: 350, fill: "var(--text-secondary)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
      );
    }
    crTitle.textContent = `${d.cross_name} · N = ${d.sample_size} · χ² = ${d.chi_square.toFixed(2)}`;
    nHandle.setAttribute("transform", `translate(${xForN(state.sample_size).toFixed(1)}, 0)`);
    nHandle.setAttribute("aria-valuenow", String(state.sample_size));
    loupeVal.textContent = `χ² = ${d.chi_square.toFixed(2)}`;
    loupeSub.textContent = `df = ${d.df} · crit ${d.critical_chi2}`;
    loupeFit.textContent = d.fit_accepted ? "Fit Accepted" : "Significant Drift";
    loupeG.setAttribute("data-loupe-value", d.chi_square.toFixed(2));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    punComp.render?.({ cross: d.cross_index === 0 ? "monohybrid" : "dihybrid", sampleSize: d.sample_size });
    tel.get("cr").textContent = d.cross_index === 0 ? "3:1" : "9:3:3:1";
    tel.get("ns").textContent = String(d.sample_size);
    tel.get("dm").textContent = String(Math.round(d.dominant_obs));
    tel.get("ch").textContent = d.chi_square.toFixed(2);
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `${d.cross_name} · χ² = ${d.chi_square.toFixed(2)}`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "mp-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { punComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      punComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
