import { REACTIONS, evaluate } from "./sim.js";
import { mountTestTubeRack, mountBunsenBurner, mountDropperBottle, mountThermometerCalorimeter } from "../../../instruments/chemistry/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 128; const SLIDE_X1 = 560; const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  oxidized_iron_nail_slow_displacement: "OXIDIZED NAIL — SLOW DISPLACEMENT",
  overheating_feso4_so2_warning: "OVERHEATING FeSO₄ — TOXIC SO₂ FUMES"
};

function getCssVar(name, fallback = "") { try { const v = getComputedStyle(document.documentElement).getPropertyValue(name); return v ? v.trim() || fallback : fallback; } catch { return fallback; } }
const xForIdx = (i) => SLIDE_X0 + (i / 3) * (SLIDE_X1 - SLIDE_X0);
const idxForX = (x) => Math.max(0, Math.min(3, Math.round(((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 3)));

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
function nsEl(tag, attrs = {}, children = []) { const n = document.createElementNS(SVG_NS, tag); for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) n.setAttribute(k, String(v)); for (const c of children) if (c) n.append(c); return n; }
function nsText(s, attrs = {}) { const n = nsEl("text", attrs); n.textContent = s; return n; }

const STYLE_TEXT = `
.rx-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.rx-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.rx-layout{grid-template-columns:1fr}}
.rx-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.rx-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.rx-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.rx-bench-hint{font-size:11.5px;color:var(--text-muted)}
.rx-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.rx-companions{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
@media(max-width:640px){.rx-companions{grid-template-columns:1fr}}
.rx-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.rx-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.rx-section,.rx-status,.rx-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.rx-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.rx-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.rx-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.rx-nudges{display:grid;grid-template-columns:repeat(2,1fr);gap:6px;margin-bottom:10px}
.rx-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10.5px;cursor:pointer}
.rx-nudges button:hover{border-color:var(--accent-primary)}
.rx-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.rx-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.rx-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.rx-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.rx-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.rx-faults{display:flex;flex-direction:column;gap:8px}
.rx-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.rx-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.rx-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.rx-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Four types of chemical reactions overview" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("CHEMICAL REACTION TYPES · Fe + CuSO₄ → FeSO₄ + Cu", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" })
  );
  ["Combination", "Decomp.", "Displacement", "Double Disp."].forEach((lbl, i) => {
    const x = 52 + i * 160;
    root.append(
      nsEl("rect", { x, y: 74, width: 136, height: 100, rx: 8, fill: "var(--bg-app)", stroke: "var(--accent-primary)", "stroke-width": 1.8 }),
      nsText(lbl, { x: x + 68, y: 128, fill: "var(--text-primary)", "font-size": 12, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "rx-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "rx-board", "data-bench-board": "chemical-reactions-types" });
  const cRack = h("div", { class: "rx-comp" }); const cBurn = h("div", { class: "rx-comp" });
  const cDrop = h("div", { class: "rx-comp" }); const cTherm = h("div", { class: "rx-comp" });
  const bench = h("section", { class: "rx-bench", "aria-label": "Chemical reactions bench" },
    h("div", { class: "rx-bench-head" },
      h("span", { class: "rx-bench-title", text: "TYPES OF CHEMICAL REACTIONS & REACTIVITY" }),
      h("span", { class: "rx-bench-hint", text: "Drag reaction selector ◂ ▸ · arrows switch · Home/End" })
    ),
    boardHost,
    h("div", { class: "rx-companions" }, cRack, cBurn, cDrop, cTherm)
  );

  const statusEl = h("div", { class: "rx-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "rx-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "rx-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "rx-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "rx-nudges" }, ...REACTIONS.map((rx) => el("button", {
      type: "button", onclick: () => { api.dispatch({ type: "set", key: "reaction_index", value: rx.id }); api.playSound?.("click"); }
    }, rx.type))),
    makeToggle("oxidized_nail_fault", "Oxidized iron nail (fault)"),
    makeToggle("overheat_so2_fault", "Overheat FeSO₄ SO₂ (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "rx-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "rx-telemetry" }, [["dt", "ΔT"], ["tf", "Final T"], ["cv", "Conversion"], ["tp", "Type"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "rx-layout" }, bench, h("aside", { class: "rx-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const rackComp = mountTestTubeRack(cRack, { tubes: 4 });
  const burnComp = mountBunsenBurner(cBurn, { flame: initD.reaction_index === 1, airOpening: 0.65 });
  const dropComp = mountDropperBottle(cDrop, { label: "CuSO4 / BaCl2", fillLevel: 0.72 });
  const thermComp = mountThermometerCalorimeter(cTherm, { temperatureC: initD.final_temp_c, initialTempC: 25.0, massG: 100, specificHeatJGC: 4.184 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Chemical reactions 960 by 560 bench board" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Reaction beaker / vessel
    nsEl("rect", { x: 244, y: 126, width: 196, height: 224, rx: 14, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 })
  );
  const liquid = nsEl("rect", { x: 250, y: 204, width: 184, height: 140, rx: 8, fill: "var(--accent-success)", opacity: 0.45 });
  const eqText = nsText("", { x: 342, y: 92, fill: "var(--accent-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const obsText = nsText("", { x: 342, y: 382, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(liquid, eqText, obsText);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("Comb.", { x: xForIdx(0), y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Decomp.", { x: xForIdx(1), y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Disp.", { x: xForIdx(2), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Double", { x: xForIdx(3), y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const rxHandle = nsEl("g", {
    "data-interactive-handle": "reaction-selector-slider", tabindex: "0", role: "slider",
    "aria-label": "Select chemical reaction type", "aria-valuemin": "0", "aria-valuemax": "3",
    "aria-valuenow": String(initD.reaction_index), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("R", { x: 0, y: SLIDE_Y + 4, fill: "var(--bg-app)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(rxHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "5.2" });
  const loupeVal = nsText("+5.2 °C", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 20, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("T = 30.2 °C", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeCv = nsText("94% CONV", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("THERMOMETER", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeCv
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated bubbles, precipitate particles, and safety alerts");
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
    const success = getCssVar("--accent-success", "");
    ctx.fillStyle = d.reaction_index === 3 ? primary : (d.reaction_index === 0 ? amber : success);
    ctx.globalAlpha = 0.72;
    for (let i = 0; i < 8; i += 1) {
      const bx = 270 + i * 20;
      const by = 330 - ((t * 48 + i * 19) % 116);
      ctx.beginPath(); ctx.arc(bx, by, d.reaction_index === 3 ? 4.5 : 3.5, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("oxidized_iron_nail_slow_displacement")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.35 * Math.sin(t * 7);
      ctx.strokeRect(240, 122, 204, 232);
    }
    if (codes.has("overheating_feso4_so2_warning")) {
      ctx.strokeStyle = getCssVar("--accent-fault", "") || amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.5 + 0.35 * Math.cos(t * 8);
      ctx.setLineDash([7, 4]);
      ctx.strokeRect(234, 116, 216, 244);
      ctx.setLineDash([]);
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForIdx(2); };
  on(rxHandle, "pointerdown", (e) => { if (e.button !== undefined && e.button !== 0) return; dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ } e.preventDefault?.(); api.dispatch({ type: "set", key: "reaction_index", value: idxForX(svgX(e.clientX)) }); });
  on(rxHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "reaction_index", value: idxForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(rxHandle, "pointerup", endDrag); on(rxHandle, "pointercancel", endDrag);
  on(rxHandle, "keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "rxn-adjust", delta: 1 }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "rxn-adjust", delta: -1 }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "reaction_index", value: 0 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "reaction_index", value: 3 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "rx-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    liquid.setAttribute("fill", `var(${d.color_token})`);
    eqText.textContent = d.equation;
    obsText.textContent = d.observation;
    rxHandle.setAttribute("transform", `translate(${xForIdx(d.reaction_index).toFixed(1)}, 0)`);
    rxHandle.setAttribute("aria-valuenow", String(d.reaction_index));
    loupeVal.textContent = `${d.delta_t_c >= 0 ? "+" : ""}${d.delta_t_c.toFixed(1)} °C`;
    loupeSub.textContent = `T = ${d.final_temp_c.toFixed(1)} °C`;
    loupeCv.textContent = `${d.progress_pct}% CONV`;
    loupeG.setAttribute("data-loupe-value", String(d.delta_t_c));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    burnComp.render?.({ flame: d.reaction_index === 1 || state.overheat_so2_fault === 1, airOpening: 0.65 });
    thermComp.render?.({ temperatureC: d.final_temp_c, initialTempC: 25.0, massG: 100, specificHeatJGC: 4.184 });
    tel.get("dt").textContent = `${d.delta_t_c >= 0 ? "+" : ""}${d.delta_t_c.toFixed(1)} °C`;
    tel.get("tf").textContent = `${d.final_temp_c.toFixed(1)} °C`;
    tel.get("cv").textContent = `${d.progress_pct}%`;
    tel.get("tp").textContent = d.reaction_type;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `${d.reaction_type} · ΔT ${d.delta_t_c.toFixed(1)} °C`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "rx-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { rackComp.resize?.(); burnComp.resize?.(); dropComp.resize?.(); thermComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      rackComp.destroy?.(); burnComp.destroy?.(); dropComp.destroy?.(); thermComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
