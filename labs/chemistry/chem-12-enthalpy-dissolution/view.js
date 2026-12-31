import { SYSTEMS, evaluate } from "./sim.js";
import {
  mountThermometerCalorimeter,
  mountDigitalBalance,
  mountVolumetricPipette
} from "../../../instruments/chemistry/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  heat_loss_open_lid: "OPEN LID — HEAT LOSS TO AIR",
  forgot_calorimeter_water_equivalent: "OMITTED CALORIMETER W (20 J/°C)"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForMass = (m) => SLIDE_X0 + ((m - 2) / 6) * (SLIDE_X1 - SLIDE_X0);
const massForX = (x) => Math.max(2, Math.min(8, Math.round((2 + ((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 6) * 2) / 2));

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
.en-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.en-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.en-layout{grid-template-columns:1fr}}
.en-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.en-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.en-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.en-bench-hint{font-size:11.5px;color:var(--text-muted)}
.en-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.en-companions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
@media(max-width:720px){.en-companions{grid-template-columns:1fr}}
.en-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.en-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.en-section,.en-status,.en-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.en-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.en-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.en-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.en-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:10px}
.en-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10px;cursor:pointer}
.en-nudges button:hover{border-color:var(--accent-primary)}
.en-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.en-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.en-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.en-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.en-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.en-faults{display:flex;flex-direction:column;gap:8px}
.en-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.en-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.en-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.en-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Insulated calorimeter schematic" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("THERMOCHEMISTRY · q = (mc + W)ΔT · ΔH = −q/n", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("rect", { x: 290, y: 68, width: 140, height: 124, rx: 12, fill: "var(--bg-app)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsEl("rect", { x: 300, y: 112, width: 120, height: 70, rx: 6, fill: "var(--accent-primary)", opacity: 0.4 }),
    nsText("Sealed calorimeter minimizes heat loss to air", { x: 360, y: 218, fill: "var(--text-muted)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "en-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "en-board", "data-bench-board": "enthalpy-dissolution" });
  const cTherm = h("div", { class: "en-comp" });
  const cBal = h("div", { class: "en-comp" });
  const cPip = h("div", { class: "en-comp" });
  const bench = h("section", { class: "en-bench", "aria-label": "Thermochemistry calorimeter bench" },
    h("div", { class: "en-bench-head" },
      h("span", { class: "en-bench-title", text: "ENTHALPY OF DISSOLUTION & NEUTRALIZATION" }),
      h("span", { class: "en-bench-hint", text: "Drag solute mass ◂ ▸ · arrows ±0.5 g · Home/End" })
    ),
    boardHost,
    h("div", { class: "en-companions" }, cTherm, cBal, cPip)
  );

  const statusEl = h("div", { class: "en-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "en-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "en-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "en-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "en-nudges" }, ...SYSTEMS.map((sys) => el("button", {
      type: "button", onclick: () => { api.dispatch({ type: "set", key: "sample_index", value: sys.id }); api.playSound?.("click"); }
    }, sys.name))),
    makeToggle("open_lid_fault", "Open lid heat loss (fault)"),
    makeToggle("forgot_w_fault", "Omit calorimeter W (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "en-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "en-telemetry" }, [["dt", "ΔT"], ["q", "Heat q"], ["dh", "ΔH"], ["tp", "System"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "en-layout" }, bench, h("aside", { class: "en-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const thermComp = mountThermometerCalorimeter(cTherm, { temperatureC: initD.final_temp_c, initialTempC: 25.0, massG: 100, specificHeatJGC: 4.184 });
  const balComp = mountDigitalBalance(cBal, { massG: initD.mass_solute_g, tareOffsetG: 0, maxCapacityG: 500 });
  const pipComp = mountVolumetricPipette(cPip, { volume: 100, delivered: true });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Calorimeter dissolution bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Polystyrene calorimeter vessel
    nsEl("rect", { x: 224, y: 146, width: 236, height: 214, rx: 14, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsText("POLYSTYRENE CALORIMETER", { x: 342, y: 386, fill: "var(--text-secondary)", "font-size": 10, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const lid = nsEl("rect", { x: 214, y: 132, width: 256, height: 18, rx: 4, fill: "#5d4037" });
  const liquid = nsEl("rect", { x: 234, y: 204, width: 216, height: 146, rx: 8, fill: "var(--accent-primary)", opacity: "0.45" });
  const mercCol = nsEl("rect", { x: 334, y: 180, width: 14, height: 120, rx: 4, fill: "var(--accent-fault)" });
  const sysText = nsText("", { x: 342, y: 92, fill: "var(--accent-primary)", "font-size": 13.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(liquid, lid, nsEl("rect", { x: 331, y: 108, width: 20, height: 196, rx: 10, fill: "var(--bg-app)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }), mercCol, sysText);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("2.0 g", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("4.0 g", { x: xForMass(4), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("8.0 g", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const massHandle = nsEl("g", {
    "data-interactive-handle": "solute-mass-slider", tabindex: "0", role: "slider",
    "aria-label": "Adjust solute mass in grams", "aria-valuemin": "2", "aria-valuemax": "8",
    "aria-valuenow": String(initD.mass_solute_g), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("m", { x: 0, y: SLIDE_Y + 4, fill: "var(--bg-app)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(massHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "-66.5" });
  const loupeVal = nsText("−66.5 kJ/mol", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 18, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("ΔT = +3.80 °C", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeQ = nsText("q = 1667 J", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("CALORIMETER", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeQ
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated convection currents and heat loss alert");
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
    const dir = d.delta_t_c >= 0 ? -1 : 1;
    ctx.fillStyle = d.delta_t_c >= 0 ? amber : primary; ctx.globalAlpha = 0.65;
    for (let i = 0; i < 6; i += 1) {
      const px = 262 + i * 32;
      const py = 280 + dir * ((t * 36 + i * 18) % 62);
      ctx.beginPath(); ctx.arc(px, py, 3.4, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("heat_loss_open_lid")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 7);
      ctx.strokeRect(210, 114, 264, 42);
    }
    if (codes.has("forgot_calorimeter_water_equivalent")) {
      ctx.strokeStyle = primary; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.cos(t * 6);
      ctx.setLineDash([7, 4]);
      ctx.strokeRect(220, 142, 244, 222);
      ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForMass(4); };
  on(massHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "mass_solute_g", value: massForX(svgX(e.clientX)) });
  });
  on(massHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "mass_solute_g", value: massForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(massHandle, "pointerup", endDrag); on(massHandle, "pointercancel", endDrag);
  on(massHandle, "keydown", (e) => {
    const step = e.shiftKey ? 1.0 : 0.5;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "mass-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "mass-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "mass_solute_g", value: 2 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "mass_solute_g", value: 8 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "en-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    lid.setAttribute("transform", state.open_lid_fault ? "translate(24, -18) rotate(-8 214 132)" : "");
    liquid.setAttribute("fill", `var(${d.color_token})`);
    sysText.textContent = `${d.sample_name} · ${d.system_type}`;
    const mh = Math.max(40, Math.min(165, 110 + d.delta_t_c * 7));
    mercCol.setAttribute("y", String(300 - mh));
    mercCol.setAttribute("height", String(mh));
    massHandle.setAttribute("transform", `translate(${xForMass(d.mass_solute_g).toFixed(1)}, 0)`);
    massHandle.setAttribute("aria-valuenow", String(d.mass_solute_g));
    loupeVal.textContent = `${d.enthalpy_kj_mol.toFixed(1)} kJ/mol`;
    loupeSub.textContent = `ΔT = ${d.delta_t_c >= 0 ? "+" : ""}${d.delta_t_c.toFixed(2)} °C`;
    loupeQ.textContent = `q = ${d.heat_q_j} J`;
    loupeG.setAttribute("data-loupe-value", d.enthalpy_kj_mol.toFixed(1));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    thermComp.render?.({ temperatureC: d.final_temp_c, initialTempC: 25.0, massG: 100, specificHeatJGC: 4.184 });
    balComp.render?.({ massG: d.mass_solute_g, tareOffsetG: 0, maxCapacityG: 500 });
    tel.get("dt").textContent = `${d.delta_t_c >= 0 ? "+" : ""}${d.delta_t_c.toFixed(2)} °C`;
    tel.get("q").textContent = `${d.heat_q_j} J`;
    tel.get("dh").textContent = `${d.enthalpy_kj_mol.toFixed(1)} kJ/mol`;
    tel.get("tp").textContent = d.system_type;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `${d.sample_name} · ΔH ${d.enthalpy_kj_mol.toFixed(1)} kJ/mol`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "en-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { thermComp.resize?.(); balComp.resize?.(); pipComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      thermComp.destroy?.(); balComp.destroy?.(); pipComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
