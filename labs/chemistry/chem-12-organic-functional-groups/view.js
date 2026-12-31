import { GROUPS, evaluate } from "./sim.js";
import { mountTestTubeRack, mountBunsenBurner, mountDropperBottle } from "../../../instruments/chemistry/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  heated_tollens_directly_no_water_bath: "DIRECT FLAME ON TOLLENS — HAZARD",
  wet_test_tube_sodium_metal_hazard: "WET TUBE + SODIUM — H₂ HAZARD"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForIdx = (i) => SLIDE_X0 + (i / 5) * (SLIDE_X1 - SLIDE_X0);
const idxForX = (x) => Math.max(0, Math.min(5, Math.round(((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 5)));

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
.fg-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.fg-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.fg-layout{grid-template-columns:1fr}}
.fg-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.fg-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.fg-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.fg-bench-hint{font-size:11.5px;color:var(--text-muted)}
.fg-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.fg-companions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
@media(max-width:720px){.fg-companions{grid-template-columns:1fr}}
.fg-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.fg-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.fg-section,.fg-status,.fg-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.fg-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.fg-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.fg-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.fg-nudges{display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-bottom:10px}
.fg-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10px;cursor:pointer}
.fg-nudges button:hover{border-color:var(--accent-primary)}
.fg-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.fg-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.fg-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.fg-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.fg-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.fg-faults{display:flex;flex-direction:column;gap:8px}
.fg-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.fg-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.fg-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.fg-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Organic functional group wet tests chart" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("ORGANIC FUNCTIONAL GROUP TESTS", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" })
  );
  ["C=C", "−OH", "Ar−OH", "−CHO", "−COOH", "−NH₂"].forEach((lbl, i) => {
    const x = 44 + i * 108;
    root.append(
      nsEl("rect", { x, y: 74, width: 92, height: 96, rx: 8, fill: "var(--bg-app)", stroke: "var(--accent-primary)", "stroke-width": 1.6 }),
      nsText(lbl, { x: x + 46, y: 126, fill: "var(--text-primary)", "font-size": 12, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "fg-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "fg-board", "data-bench-board": "organic-functional-groups" });
  const cRack = h("div", { class: "fg-comp" });
  const cBurn = h("div", { class: "fg-comp" });
  const cDrop = h("div", { class: "fg-comp" });
  const bench = h("section", { class: "fg-bench", "aria-label": "Organic functional groups bench" },
    h("div", { class: "fg-bench-head" },
      h("span", { class: "fg-bench-title", text: "ORGANIC FUNCTIONAL GROUP TESTS" }),
      h("span", { class: "fg-bench-hint", text: "Drag group selector ◂ ▸ · arrows switch test · Home/End" })
    ),
    boardHost,
    h("div", { class: "fg-companions" }, cRack, cBurn, cDrop)
  );

  const statusEl = h("div", { class: "fg-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "fg-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "fg-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "fg-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "fg-nudges" }, ...GROUPS.map((g) => el("button", {
      type: "button", onclick: () => { api.dispatch({ type: "set", key: "group_index", value: g.id }); api.playSound?.("click"); }
    }, g.label))),
    makeToggle("direct_heat_tollens_fault", "Direct flame on Tollens (fault)"),
    makeToggle("wet_tube_sodium_fault", "Wet tube + Na metal (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "fg-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "fg-telemetry" }, [["rg", "Reagent"], ["tp", "Temp"], ["nm", "Color λ"], ["cl", "Clarity"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "fg-layout" }, bench, h("aside", { class: "fg-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const rackComp = mountTestTubeRack(cRack, { tubes: 4 });
  const burnComp = mountBunsenBurner(cBurn, { flame: initD.bath_temp_c >= 70, airOpening: 0.65 });
  const dropComp = mountDropperBottle(cDrop, { label: initD.reagent.toUpperCase(), fillLevel: 0.72 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Organic functional group water bath bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Water bath beaker
    nsEl("rect", { x: 224, y: 178, width: 236, height: 176, rx: 12, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsEl("rect", { x: 234, y: 220, width: 216, height: 126, rx: 6, fill: "var(--accent-primary)", opacity: "0.18" }),
    // Test tube inside bath
    nsEl("rect", { x: 306, y: 108, width: 72, height: 224, rx: 36, fill: "var(--bg-app)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 })
  );
  const tubeLiq = nsEl("rect", { x: 314, y: 186, width: 56, height: 138, rx: 24, fill: "var(--accent-success)", opacity: "0.62" });
  const titleText = nsText("", { x: 342, y: 78, fill: "var(--accent-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const obsText = nsText("", { x: 342, y: 386, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(tubeLiq, titleText, obsText);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("C=C", { x: xForIdx(0), y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("−CHO", { x: xForIdx(3), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("−NH₂", { x: xForIdx(5), y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const fgHandle = nsEl("g", {
    "data-interactive-handle": "functional-group-slider", tabindex: "0", role: "slider",
    "aria-label": "Select organic functional group test", "aria-valuemin": "0", "aria-valuemax": "5",
    "aria-valuenow": String(initD.group_index), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("FG", { x: 0, y: SLIDE_Y + 3.5, fill: "var(--bg-app)", "font-size": 8, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(fgHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "70" });
  const loupeVal = nsText("T = 70 °C", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 21, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("Tollens Reagent", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeCl = nsText("96% clarity · 480 nm", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("REACTION BATH", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeCl
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated bubbles, silver shimmer, and safety alerts");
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
      const bx = 326 + i * 6 + Math.sin(t * 2.5 + i) * 6;
      const by = 310 - ((t * 42 + i * 20) % 108);
      ctx.beginPath(); ctx.arc(bx, by, 3.0, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("heated_tollens_directly_no_water_bath")) {
      ctx.strokeStyle = faultCol; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 8);
      ctx.strokeRect(218, 172, 248, 188);
    }
    if (codes.has("wet_test_tube_sodium_metal_hazard")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.cos(t * 7);
      ctx.setLineDash([7, 4]);
      ctx.strokeRect(300, 102, 84, 236);
      ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForIdx(3); };
  on(fgHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "group_index", value: idxForX(svgX(e.clientX)) });
  });
  on(fgHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "group_index", value: idxForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(fgHandle, "pointerup", endDrag); on(fgHandle, "pointercancel", endDrag);
  on(fgHandle, "keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "group-adjust", delta: 1 }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "group-adjust", delta: -1 }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "group_index", value: 0 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "group_index", value: 5 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "fg-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    tubeLiq.setAttribute("fill", `var(${d.color_token})`);
    titleText.textContent = `${d.group_label}  ·  ${d.reagent}`;
    obsText.textContent = d.observation;
    fgHandle.setAttribute("transform", `translate(${xForIdx(d.group_index).toFixed(1)}, 0)`);
    fgHandle.setAttribute("aria-valuenow", String(d.group_index));
    loupeVal.textContent = `T = ${d.bath_temp_c} °C`;
    loupeSub.textContent = d.reagent;
    loupeCl.textContent = `${d.confidence_pct}% clarity · ${d.color_nm} nm`;
    loupeG.setAttribute("data-loupe-value", String(d.bath_temp_c));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    burnComp.render?.({ flame: d.bath_temp_c >= 70, airOpening: 0.65 });
    dropComp.render?.({ label: d.reagent.toUpperCase(), fillLevel: 0.72 });
    tel.get("rg").textContent = d.reagent;
    tel.get("tp").textContent = `${d.bath_temp_c} °C`;
    tel.get("nm").textContent = `${d.color_nm} nm`;
    tel.get("cl").textContent = `${d.confidence_pct}%`;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `${d.group_label} · ${d.reagent}`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "fg-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { rackComp.resize?.(); burnComp.resize?.(); dropComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      rackComp.destroy?.(); burnComp.destroy?.(); dropComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
