import { ASSAYS, evaluate } from "./sim.js";
import { mountTestTubeBioAssay } from "../../../instruments/biology/instruments.js";
import { mountBunsenBurner, mountDropperBottle } from "../../../instruments/chemistry/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  unheated_benedicts_false_negative: "UNHEATED BENEDICT'S (FALSE NEGATIVE)",
  sucrose_non_reducing_confusion: "SUCROSE NON-REDUCING SUGAR"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForA = (idx) => SLIDE_X0 + (idx / 3) * (SLIDE_X1 - SLIDE_X0);
const aForX = (x) => Math.max(0, Math.min(3, Math.round(((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 3)));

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
.bm-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.bm-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.bm-layout{grid-template-columns:1fr}}
.bm-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.bm-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.bm-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.bm-bench-hint{font-size:11.5px;color:var(--text-muted)}
.bm-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.bm-companions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
@media(max-width:720px){.bm-companions{grid-template-columns:1fr}}
.bm-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.bm-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.bm-section,.bm-status,.bm-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.bm-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.bm-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.bm-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.bm-nudges{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px}
.bm-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10px;cursor:pointer}
.bm-nudges button:hover{border-color:var(--accent-primary)}
.bm-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.bm-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.bm-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.bm-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.bm-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.bm-faults{display:flex;flex-direction:column;gap:8px}
.bm-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.bm-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.bm-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.bm-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Biomolecule food test colour matrix" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("BIOMOLECULE ASSAYS · IODINE · BENEDICT'S · BIURET · SUDAN III", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" })
  );
  ASSAYS.forEach((a, i) => {
    const x = 104 + i * 168;
    root.append(
      nsEl("rect", { x: x - 28, y: 74, width: 56, height: 108, rx: 24, fill: `var(${a.token})`, opacity: "0.75", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      nsText(a.biomolecule, { x, y: 206, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
    );
  });
  return root;
}

export function mount(container, api) {
  const listeners = [];
  const on = (t, type, fn) => { t.addEventListener(type, fn); listeners.push([t, type, fn]); };
  const el = (tag, attrs, ...children) => {
    const prev = h._onAdd; h._onAdd = (node, type, fn) => listeners.push([node, type, fn]);
    try { return h(tag, attrs, ...children); } finally { h._onAdd = prev; }
  };
  const root = el("div", { class: "bm-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "bm-board", "data-bench-board": "biomolecules-food-test" });
  const cTube = h("div", { class: "bm-comp" });
  const cBurn = h("div", { class: "bm-comp" });
  const cDrop = h("div", { class: "bm-comp" });
  const bench = h("section", { class: "bm-bench", "aria-label": "Biomolecule food tests bench" },
    h("div", { class: "bm-bench-head" },
      h("span", { class: "bm-bench-title", text: "BIOMOLECULES · STARCH · SUGAR · PROTEIN · LIPID" }),
      h("span", { class: "bm-bench-hint", text: "Drag assay selector ◂ ▸ · arrows switch test · Home/End" })
    ),
    boardHost,
    h("div", { class: "bm-companions" }, cTube, cBurn, cDrop)
  );

  const statusEl = h("div", { class: "bm-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "bm-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "bm-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "bm-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "bm-nudges" }, ...ASSAYS.map((a) => el("button", {
      type: "button", onclick: () => { api.dispatch({ type: "set", key: "assay_index", value: a.id }); api.playSound?.("click"); }
    }, a.biomolecule))),
    makeToggle("unheated_benedicts_fault", "Unheated Benedict's (fault)"),
    makeToggle("sucrose_confusion_fault", "Sucrose confusion (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "bm-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "bm-telemetry" }, [["bm", "Target"], ["rg", "Reagent"], ["nm", "Signal λ"], ["cl", "Clarity"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "bm-layout" }, bench, h("aside", { class: "bm-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const tubeComp = mountTestTubeBioAssay(cTube, { reagent: initD.reagent, colorHex: "#b45309" });
  const burnComp = mountBunsenBurner(cBurn, { flameLevel: 0.7, airHoleOpen: true });
  const dropComp = mountDropperBottle(cDrop, { label: initD.reagent.toUpperCase(), fillLevel: 0.76 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Biomolecule assay test tubes bench" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    nsEl("rect", { x: 118, y: 318, width: 440, height: 22, rx: 6, fill: "#5a3d2b" })
  );
  const tubeFills = ASSAYS.map((a, i) => {
    const cx = 176 + i * 108;
    boardSvg.append(nsEl("rect", { x: cx - 28, y: 120, width: 56, height: 204, rx: 26, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }));
    const f = nsEl("rect", { x: cx - 22, y: 196, width: 44, height: 122, rx: 20, fill: `var(${a.token})`, opacity: "0.45" });
    boardSvg.append(f, nsText(a.biomolecule.split(" ")[0], { x: cx, y: 364, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }));
    return f;
  });
  const assayTitle = nsText("", { x: 338, y: 66, fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(assayTitle);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("Starch", { x: xForA(0), y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Sugar", { x: xForA(1), y: SLIDE_Y + 20, fill: "var(--accent-fault)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Protein", { x: xForA(2), y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Lipid", { x: xForA(3), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const aHandle = nsEl("g", {
    "data-interactive-handle": "assay-slider", tabindex: "0", role: "slider",
    "aria-label": "Select biomolecule food test assay", "aria-valuemin": "0", "aria-valuemax": "3",
    "aria-valuenow": String(initD.assay_index), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("B", { x: 0, y: SLIDE_Y + 3.5, fill: "var(--bg-app)", "font-size": 9, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(aHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "640" });
  const loupeVal = nsText("Brick red", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("λ = 640 nm · 100%", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeRg = nsText("Benedict's reagent", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("ASSAY OUTCOME", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeRg
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated reagent bubbles and fault overlays");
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
    const activeX = 176 + d.assay_index * 108;
    ctx.fillStyle = primary; ctx.globalAlpha = 0.65;
    for (let i = 0; i < 5; i += 1) {
      const cx = activeX - 14 + i * 7;
      const cy = 304 - ((t * 40 + i * 22) % 90);
      ctx.beginPath(); ctx.arc(cx, cy, 2.8, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("unheated_benedicts_false_negative")) {
      ctx.strokeStyle = faultCol; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 7);
      ctx.strokeRect(252, 114, 64, 214);
    }
    if (codes.has("sucrose_non_reducing_confusion")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.3 * Math.cos(t * 6);
      ctx.setLineDash([7, 4]); ctx.strokeRect(142, 112, 396, 220); ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForA(1); };
  on(aHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "assay_index", value: aForX(svgX(e.clientX)) });
  });
  on(aHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "assay_index", value: aForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(aHandle, "pointerup", endDrag); on(aHandle, "pointercancel", endDrag);
  on(aHandle, "keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "assay-adjust", delta: 1 }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "assay-adjust", delta: -1 }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "assay_index", value: 0 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "assay_index", value: 3 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "bm-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    tubeFills.forEach((f, i) => {
      const active = i === d.assay_index;
      f.setAttribute("opacity", active ? (d.faults.length ? "0.28" : "0.95") : "0.28");
      f.setAttribute("fill", active && d.faults.length ? "var(--accent-primary)" : `var(${ASSAYS[i].token})`);
    });
    assayTitle.textContent = `${d.biomolecule} · ${d.reagent} → ${d.color_label}`;
    aHandle.setAttribute("transform", `translate(${xForA(d.assay_index).toFixed(1)}, 0)`);
    aHandle.setAttribute("aria-valuenow", String(d.assay_index));
    loupeVal.textContent = d.faults.length ? "False Neg." : d.color_label;
    loupeSub.textContent = `λ = ${d.indicator_nm} nm · ${d.confidence_pct}%`;
    loupeRg.textContent = d.reagent;
    loupeG.setAttribute("data-loupe-value", String(d.indicator_nm));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    dropComp.render?.({ label: d.reagent.toUpperCase(), fillLevel: 0.76 });
    burnComp.render?.({ flameLevel: state.unheated_benedicts_fault ? 0.0 : 0.7, airHoleOpen: true });
    tel.get("bm").textContent = d.biomolecule;
    tel.get("rg").textContent = d.reagent;
    tel.get("nm").textContent = `${d.indicator_nm} nm`;
    tel.get("cl").textContent = `${d.confidence_pct}%`;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `${d.biomolecule}: ${d.color_label}`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "bm-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { tubeComp.resize?.(); burnComp.resize?.(); dropComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      tubeComp.destroy?.(); burnComp.destroy?.(); dropComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
