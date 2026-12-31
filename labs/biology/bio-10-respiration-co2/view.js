import { evaluate } from "./sim.js";
import { mountRespirometer } from "../../../instruments/biology/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  air_leak_cork_no_water_rise: "AIR LEAK IN CORK",
  dry_non_germinating_seeds: "DRY NON-GERMINATING SEEDS",
  forgot_koh_absorber: "MISSING KOH ABSORBER"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForT = (m) => SLIDE_X0 + (m / 60) * (SLIDE_X1 - SLIDE_X0);
const tForX = (x) => Math.max(0, Math.min(60, Math.round((((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 60) / 5) * 5));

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
.rp-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.rp-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.rp-layout{grid-template-columns:1fr}}
.rp-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.rp-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.rp-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.rp-bench-hint{font-size:11.5px;color:var(--text-muted)}
.rp-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.rp-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.rp-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.rp-section,.rp-status,.rp-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.rp-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.rp-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.rp-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.rp-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:8px}
.rp-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10px;cursor:pointer}
.rp-nudges button:hover{border-color:var(--accent-primary)}
.rp-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.rp-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.rp-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.rp-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.rp-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.rp-faults{display:flex;flex-direction:column;gap:8px}
.rp-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.rp-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.rp-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.rp-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Respirometer CO2 absorption schematic" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("RESPIRATION CO₂ · 2KOH + CO₂ → K₂CO₃ + H₂O", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("polygon", { points: "190,192 270,192 246,102 214,102", fill: "var(--bg-app)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsEl("path", { d: "M230 102 L230 68 L452 68 L452 170", fill: "none", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("rect", { x: 416, y: 126, width: 72, height: 70, rx: 6, fill: "var(--accent-primary)", opacity: "0.35", stroke: "var(--accent-primary)", "stroke-width": 1.5 }),
    nsText("KOH absorbs CO₂ → partial vacuum pulls water up", { x: 360, y: 224, fill: "var(--text-muted)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "rp-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "rp-board", "data-bench-board": "respiration-co2" });
  const cResp = h("div", { class: "rp-comp" });
  const bench = h("section", { class: "rp-bench", "aria-label": "Respiration CO2 release bench" },
    h("div", { class: "rp-bench-head" },
      h("span", { class: "rp-bench-title", text: "CO₂ RELEASE DURING RESPIRATION · KOH RESPIROMETER" }),
      h("span", { class: "rp-bench-hint", text: "Drag time slider ◂ ▸ · arrows ±5 min · Home/End" })
    ),
    boardHost,
    cResp
  );

  const statusEl = h("div", { class: "rp-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "rp-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "rp-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "rp-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "rp-nudges" },
      ...[10, 20, 40].map((m) => el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "seed_mass_g", value: m }); api.playSound?.("click"); } }, `${m} g`))
    ),
    makeToggle("air_leak_fault", "Air leak in cork (fault)"),
    makeToggle("dry_seeds_fault", "Dry non-germinating seeds (fault)"),
    makeToggle("no_koh_fault", "Forgot KOH absorber (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "rp-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "rp-telemetry" }, [["tm", "Time"], ["sm", "Seeds"], ["wr", "Rise Δh"], ["co", "CO₂ abs."]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "rp-layout" }, bench, h("aside", { class: "rp-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const respComp = mountRespirometer(cResp, { elapsedMin: initD.elapsed_min, waterRiseCm: initD.water_rise_cm });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Conical flask respirometer and rising water column" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Conical flask
    nsEl("polygon", { points: "126,356 296,356 244,168 178,168", fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    // Bent glass delivery tube
    nsEl("path", { d: "M211 168 L211 112 L468 112 L468 332", fill: "none", stroke: "var(--inst-bezel-light)", "stroke-width": 10, "stroke-linecap": "round" }),
    nsEl("path", { d: "M211 168 L211 112 L468 112 L468 332", fill: "none", stroke: "var(--bg-app)", "stroke-width": 5, "stroke-linecap": "round" }),
    // Beaker on right
    nsEl("rect", { x: 410, y: 266, width: 118, height: 90, rx: 6, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsEl("rect", { x: 414, y: 314, width: 110, height: 38, rx: 4, fill: "var(--accent-primary)", opacity: "0.3" })
  );
  const corkEl = nsEl("rect", { x: 174, y: 156, width: 74, height: 22, rx: 4, fill: "#7a5338" });
  const kohEl = nsEl("rect", { x: 204, y: 214, width: 22, height: 54, rx: 4, fill: "var(--accent-amber)", opacity: "0.85" });
  const seedG = nsEl("g", {});
  for (let i = 0; i < 8; i += 1) {
    seedG.append(nsEl("ellipse", { cx: 154 + (i % 4) * 34, cy: 336 - Math.floor(i / 4) * 18, rx: 12, ry: 8, fill: "var(--accent-success)", opacity: "0.82" }));
  }
  const riseCol = nsEl("rect", { x: 465, y: 280, width: 6, height: 38, fill: "var(--accent-primary)" });
  const eqTitle = nsText("", { x: 336, y: 58, fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(corkEl, kohEl, seedG, riseCol, eqTitle);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("0 min", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("30 min", { x: xForT(30), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("60 min", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const tHandle = nsEl("g", {
    "data-interactive-handle": "respiration-time-slider", tabindex: "0", role: "slider",
    "aria-label": "Adjust respiration observation time in minutes", "aria-valuemin": "0", "aria-valuemax": "60",
    "aria-valuenow": String(initD.elapsed_min), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("t", { x: 0, y: SLIDE_Y + 3.5, fill: "var(--bg-app)", "font-size": 9.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(tHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "4.20" });
  const loupeVal = nsText("Δh = 4.20 cm", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 20, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("CO₂: 3.4 mL", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeNote = nsText("30 min · 20 g seeds", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("WATER COLUMN RISE", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeNote
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated gas diffusion and fault alerts");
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
    ctx.fillStyle = amber; ctx.globalAlpha = 0.55;
    for (let i = 0; i < 6; i += 1) {
      const cx = 180 + i * 12;
      const cy = 310 - ((t * 28 + i * 18) % 90);
      ctx.beginPath(); ctx.arc(cx, cy, 2.5, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("air_leak_cork_no_water_rise")) {
      ctx.strokeStyle = faultCol; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 7);
      ctx.strokeRect(168, 150, 86, 34);
    }
    if (codes.has("dry_non_germinating_seeds")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.3 * Math.cos(t * 6);
      ctx.setLineDash([7, 4]); ctx.strokeRect(130, 306, 160, 48); ctx.setLineDash([]);
    }
    if (codes.has("forgot_koh_absorber")) {
      ctx.strokeStyle = primary; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 6);
      ctx.strokeRect(198, 208, 34, 66);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForT(30); };
  on(tHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "elapsed_min", value: tForX(svgX(e.clientX)) });
  });
  on(tHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "elapsed_min", value: tForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(tHandle, "pointerup", endDrag); on(tHandle, "pointercancel", endDrag);
  on(tHandle, "keydown", (e) => {
    const step = e.shiftKey ? 10 : 5;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "time-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "time-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "elapsed_min", value: 0 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "elapsed_min", value: 60 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "rp-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    kohEl.setAttribute("opacity", state.no_koh_fault ? "0.1" : "0.9");
    corkEl.setAttribute("opacity", state.air_leak_fault ? "0.45" : "1");
    seedG.setAttribute("opacity", state.dry_seeds_fault ? "0.38" : "1");
    const hPx = Math.min(180, d.water_rise_cm * 12);
    riseCol.setAttribute("y", (314 - hPx).toFixed(1));
    riseCol.setAttribute("height", Math.max(4, hPx).toFixed(1));
    eqTitle.textContent = `2KOH + CO₂ → K₂CO₃ + H₂O · Δh = ${d.water_rise_cm.toFixed(2)} cm`;
    tHandle.setAttribute("transform", `translate(${xForT(d.elapsed_min).toFixed(1)}, 0)`);
    tHandle.setAttribute("aria-valuenow", String(d.elapsed_min));
    loupeVal.textContent = `Δh = ${d.water_rise_cm.toFixed(2)} cm`;
    loupeSub.textContent = `CO₂: ${d.co2_absorbed_ml.toFixed(1)} mL`;
    loupeNote.textContent = `${d.elapsed_min} min · ${d.seed_mass_g} g seeds`;
    loupeG.setAttribute("data-loupe-value", d.water_rise_cm.toFixed(2));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    respComp.render?.({ elapsedMin: d.elapsed_min, waterRiseCm: d.water_rise_cm });
    tel.get("tm").textContent = `${d.elapsed_min} min`;
    tel.get("sm").textContent = `${d.seed_mass_g} g`;
    tel.get("wr").textContent = `${d.water_rise_cm.toFixed(2)} cm`;
    tel.get("co").textContent = `${d.co2_absorbed_ml.toFixed(1)} mL`;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `Δh = ${d.water_rise_cm.toFixed(2)} cm · CO₂ = ${d.co2_absorbed_ml.toFixed(1)} mL`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "rp-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { respComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      respComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
