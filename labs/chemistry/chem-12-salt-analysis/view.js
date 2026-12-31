import { SALTS, evaluate } from "./sim.js";
import { mountTestTubeRack, mountBunsenBurner, mountDropperBottle } from "../../../instruments/chemistry/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  skipped_group_order_false_precipitate: "SKIPPED GROUP ORDER — FALSE PPT",
  excess_nh4oh_dissolves_zn_cu: "EXCESS NH₄OH DISSOLVES PPT",
  dirty_platinum_wire_sodium_masking: "DIRTY WIRE — Na⁺ YELLOW MASK"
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
.sa-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.sa-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.sa-layout{grid-template-columns:1fr}}
.sa-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.sa-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.sa-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.sa-bench-hint{font-size:11.5px;color:var(--text-muted)}
.sa-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.sa-companions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
@media(max-width:720px){.sa-companions{grid-template-columns:1fr}}
.sa-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.sa-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.sa-section,.sa-status,.sa-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.sa-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.sa-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.sa-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.sa-nudges{display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-bottom:10px}
.sa-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10px;cursor:pointer}
.sa-nudges button:hover{border-color:var(--accent-primary)}
.sa-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.sa-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.sa-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.sa-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.sa-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.sa-faults{display:flex;flex-direction:column;gap:8px}
.sa-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.sa-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.sa-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.sa-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Qualitative salt analysis group chart" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("SALT ANALYSIS · GROUPS 0 → V (Q_ip > K_sp)", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" })
  );
  ["G0 NH₄⁺", "G1 Pb²⁺", "G2 Cu²⁺", "G3 Fe³⁺", "G4 Zn²⁺", "G5 Ca²⁺"].forEach((lbl, i) => {
    const x = 44 + i * 108;
    root.append(
      nsEl("rect", { x, y: 74, width: 92, height: 96, rx: 8, fill: "var(--bg-app)", stroke: "var(--accent-primary)", "stroke-width": 1.6 }),
      nsText(lbl, { x: x + 46, y: 126, fill: "var(--text-primary)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "sa-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "sa-board", "data-bench-board": "salt-analysis" });
  const cRack = h("div", { class: "sa-comp" });
  const cBurn = h("div", { class: "sa-comp" });
  const cDrop = h("div", { class: "sa-comp" });
  const bench = h("section", { class: "sa-bench", "aria-label": "Qualitative salt analysis bench" },
    h("div", { class: "sa-bench-head" },
      h("span", { class: "sa-bench-title", text: "QUALITATIVE SALT ANALYSIS · WET & FLAME TESTS" }),
      h("span", { class: "sa-bench-hint", text: "Drag salt selector ◂ ▸ · arrows switch salt · Home/End" })
    ),
    boardHost,
    h("div", { class: "sa-companions" }, cRack, cBurn, cDrop)
  );

  const statusEl = h("div", { class: "sa-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "sa-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "sa-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "sa-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "sa-nudges" }, ...SALTS.map((st) => el("button", {
      type: "button", onclick: () => { api.dispatch({ type: "set", key: "salt_index", value: st.id }); api.playSound?.("click"); }
    }, st.formula))),
    makeToggle("skip_group_fault", "Skipped group order (fault)"),
    makeToggle("excess_nh4oh_fault", "Excess NH₄OH (fault)"),
    makeToggle("dirty_wire_fault", "Dirty platinum wire (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "sa-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "sa-telemetry" }, [["cat", "Cation"], ["an", "Anion"], ["ksp", "log₁₀ K_sp"], ["fl", "Flame"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "sa-layout" }, bench, h("aside", { class: "sa-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const rackComp = mountTestTubeRack(cRack, { tubes: 4 });
  const burnComp = mountBunsenBurner(cBurn, { flame: true, airOpening: 0.72 });
  const dropComp = mountDropperBottle(cDrop, { label: "GROUP REAGENT", fillLevel: 0.75 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Salt analysis burner and test tube bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Test tube
    nsEl("rect", { x: 186, y: 126, width: 82, height: 222, rx: 41, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    // Bunsen burner barrel
    nsEl("rect", { x: 398, y: 248, width: 26, height: 112, rx: 4, fill: "var(--inst-bezel-light)" }),
    nsEl("rect", { x: 372, y: 356, width: 78, height: 16, rx: 4, fill: "var(--inst-bezel)" })
  );
  const tubeLiq = nsEl("rect", { x: 194, y: 214, width: 66, height: 124, rx: 28, fill: "var(--accent-primary)", opacity: "0.52" });
  const flameCone = nsEl("path", { d: "M 411 132 Q 444 198 424 248 L 398 248 Q 378 198 411 132 Z", fill: "var(--accent-primary)", opacity: "0.78" });
  const saltTitle = nsText("", { x: 338, y: 84, fill: "var(--accent-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const pptLabel = nsText("", { x: 338, y: 396, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(tubeLiq, flameCone, saltTitle, pptLabel);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("G0 NH₄⁺", { x: xForIdx(0), y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("G2 Cu²⁺", { x: xForIdx(2), y: SLIDE_Y + 20, fill: "var(--accent-primary)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("G5 Ca²⁺", { x: xForIdx(5), y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const saltHandle = nsEl("g", {
    "data-interactive-handle": "salt-sample-slider", tabindex: "0", role: "slider",
    "aria-label": "Select inorganic salt sample", "aria-valuemin": "0", "aria-valuemax": "5",
    "aria-valuenow": String(initD.salt_index), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("S", { x: 0, y: SLIDE_Y + 4, fill: "var(--bg-app)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(saltHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "-35.2" });
  const loupeVal = nsText("Group 2 · Cu²⁺", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 18, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("log₁₀ K_sp = −35.2", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeFl = nsText("515 nm · Bluish-green", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("CATION ID", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeFl
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated flame sparks, precipitate settling, and fault alerts");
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
    // Animated flame sparks rising above burner
    ctx.fillStyle = api.getState().dirty_wire_fault ? amber : primary;
    ctx.globalAlpha = 0.72;
    for (let i = 0; i < 6; i += 1) {
      const sx = 411 + Math.sin(t * 4.2 + i * 1.4) * 14;
      const sy = 216 - ((t * 58 + i * 20) % 92);
      ctx.beginPath(); ctx.arc(sx, sy, 3.0, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("skipped_group_order_false_precipitate")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 7);
      ctx.strokeRect(180, 120, 94, 234);
    }
    if (codes.has("excess_nh4oh_dissolves_zn_cu")) {
      ctx.strokeStyle = primary; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.cos(t * 6);
      ctx.setLineDash([7, 4]);
      ctx.strokeRect(174, 114, 106, 246);
      ctx.setLineDash([]);
    }
    if (codes.has("dirty_platinum_wire_sodium_masking")) {
      ctx.strokeStyle = faultCol; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 8);
      ctx.strokeRect(374, 126, 74, 130);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForIdx(2); };
  on(saltHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "salt_index", value: idxForX(svgX(e.clientX)) });
  });
  on(saltHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "salt_index", value: idxForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(saltHandle, "pointerup", endDrag); on(saltHandle, "pointercancel", endDrag);
  on(saltHandle, "keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "salt-adjust", delta: 1 }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "salt-adjust", delta: -1 }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "salt_index", value: 0 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "salt_index", value: 5 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "sa-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    tubeLiq.setAttribute("fill", `var(${d.color_token})`);
    flameCone.setAttribute("fill", state.dirty_wire_fault ? "var(--accent-amber)" : `var(${d.color_token})`);
    saltTitle.textContent = `${d.salt_formula}  ·  Group ${d.group_number} (${d.cation} / ${d.anion})`;
    pptLabel.textContent = d.precipitate;
    saltHandle.setAttribute("transform", `translate(${xForIdx(d.salt_index).toFixed(1)}, 0)`);
    saltHandle.setAttribute("aria-valuenow", String(d.salt_index));
    loupeVal.textContent = `Group ${d.group_number} · ${d.cation}`;
    loupeSub.textContent = `log₁₀ K_sp = ${d.log_ksp.toFixed(1)}`;
    loupeFl.textContent = `${d.flame_nm} nm · ${d.flame_label}`;
    loupeG.setAttribute("data-loupe-value", String(d.log_ksp));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    rackComp.render?.({ tubes: 4 });
    burnComp.render?.({ flame: true, airOpening: state.dirty_wire_fault ? 0.25 : 0.72 });
    tel.get("cat").textContent = `${d.cation} (G${d.group_number})`;
    tel.get("an").textContent = d.anion;
    tel.get("ksp").textContent = d.log_ksp.toFixed(1);
    tel.get("fl").textContent = d.flame_label;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `${d.salt_formula} · ${d.cation} / ${d.anion}`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "sa-advisory", text: msg }));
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
