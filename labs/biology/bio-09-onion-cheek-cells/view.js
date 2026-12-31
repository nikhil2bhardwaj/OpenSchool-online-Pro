import { evaluate } from "./sim.js";
import { mountCompoundMicroscope, mountSlidePrepTray } from "../../../instruments/biology/instruments.js";
import { mountDropperBottle } from "../../../instruments/chemistry/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const SLIDE_X0 = 108;
const SLIDE_X1 = 568;
const SLIDE_Y = 440;
const LOUPE = { cx: 798, cy: 196, r: 121, inner: 115 };
const FAULT_TITLES = {
  folded_epidermal_peel: "FOLDED EPIDERMAL PEEL",
  wrong_stain_safranin_vs_methylene_blue: "WRONG STAIN APPLIED",
  air_bubble_artifact_coverslip: "AIR BUBBLE UNDER COVERSLIP"
};

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name);
    return v ? v.trim() || fallback : fallback;
  } catch { return fallback; }
}
const xForObj = (m) => SLIDE_X0 + ((m - 4) / 36) * (SLIDE_X1 - SLIDE_X0);
const objForX = (x) => Math.max(4, Math.min(40, Math.round(4 + ((x - SLIDE_X0) / (SLIDE_X1 - SLIDE_X0)) * 36)));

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
.oc-lab{display:flex;flex-direction:column;gap:14px;width:100%}
.oc-layout{display:grid;grid-template-columns:minmax(0,1fr) 310px;gap:14px;align-items:start}
@media(max-width:980px){.oc-layout{grid-template-columns:1fr}}
.oc-bench{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:14px;padding:12px;display:flex;flex-direction:column;gap:10px;min-width:0}
.oc-bench-head{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:6px}
.oc-bench-title{font-family:var(--font-mono);font-size:11px;font-weight:700;letter-spacing:.1em;color:var(--accent-primary)}
.oc-bench-hint{font-size:11.5px;color:var(--text-muted)}
.oc-board{position:relative;width:100%;max-width:960px;margin:0 auto;border-radius:10px;overflow:hidden;border:1px solid var(--border-subtle);background:var(--bg-app)}
.oc-companions{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
@media(max-width:720px){.oc-companions{grid-template-columns:1fr}}
.oc-comp{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:10px;padding:8px;overflow:hidden}
.oc-drawer{display:flex;flex-direction:column;gap:10px;min-width:0}
.oc-section,.oc-status,.oc-advisory{background:var(--bg-panel);border:1px solid var(--border-subtle);border-radius:12px;padding:12px}
.oc-status{font-family:var(--font-mono);font-size:11.5px;color:var(--text-primary)}
.oc-advisory{margin:0;font-size:12px;color:var(--text-secondary);line-height:1.45}
.oc-section h3{margin:0 0 10px;font-family:var(--font-mono);font-size:10.5px;letter-spacing:.12em;text-transform:uppercase;color:var(--text-muted)}
.oc-nudges{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:8px}
.oc-nudges button{background:var(--bg-app);border:1px solid var(--border-subtle);color:var(--text-primary);border-radius:8px;padding:6px;font-family:var(--font-mono);font-size:10px;cursor:pointer}
.oc-nudges button:hover{border-color:var(--accent-primary)}
.oc-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);margin-top:6px;cursor:pointer}
.oc-telemetry{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.oc-telemetry div{background:var(--bg-app);border:1px solid var(--border-subtle);border-radius:8px;padding:8px}
.oc-telemetry span{display:block;font-size:10.5px;color:var(--text-muted);margin-bottom:2px}
.oc-telemetry strong{font-family:var(--font-mono);font-size:13px;color:var(--text-primary)}
.oc-faults{display:flex;flex-direction:column;gap:8px}
.oc-fault{background:var(--bg-panel);border:1px solid var(--accent-amber);border-radius:10px;padding:10px}
.oc-fault strong{display:block;font-family:var(--font-mono);font-size:10.5px;color:var(--accent-amber);margin-bottom:4px}
.oc-fault p{margin:0;font-size:11.5px;color:var(--text-secondary);line-height:1.4}
.oc-faults button.danger{background:var(--bg-app);border:1px solid var(--accent-amber);color:var(--accent-amber);border-radius:8px;padding:7px 10px;font-weight:700;cursor:pointer}
`;

export function primerDiagram() {
  const root = nsEl("svg", { viewBox: "0 0 720 240", role: "img", "aria-label": "Plant vs animal cell structure schematic" });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 240, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("PLANT vs ANIMAL CELL MOUNTS · M_total = Eyepiece × Objective", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsEl("rect", { x: 96, y: 66, width: 170, height: 112, rx: 6, fill: "var(--inst-face)", stroke: "var(--accent-fault)", "stroke-width": 4 }),
    nsEl("circle", { cx: 181, cy: 122, r: 16, fill: "var(--accent-fault)", opacity: "0.8" }),
    nsText("Onion Peel (Safranin)", { x: 181, y: 204, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsEl("ellipse", { cx: 520, cy: 122, rx: 86, ry: 52, fill: "var(--inst-face)", stroke: "var(--accent-primary)", "stroke-width": 2.5, "stroke-dasharray": "6 3" }),
    nsEl("circle", { cx: 520, cy: 122, r: 15, fill: "var(--accent-primary)", opacity: "0.8" }),
    nsText("Cheek Cell (Methylene blue)", { x: 520, y: 204, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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
  const root = el("div", { class: "oc-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style); container.append(root);

  const boardHost = h("div", { class: "oc-board", "data-bench-board": "onion-cheek-cells" });
  const cScope = h("div", { class: "oc-comp" });
  const cTray = h("div", { class: "oc-comp" });
  const cDrop = h("div", { class: "oc-comp" });
  const bench = h("section", { class: "oc-bench", "aria-label": "Plant and animal cell microscopy bench" },
    h("div", { class: "oc-bench-head" },
      h("span", { class: "oc-bench-title", text: "TEMPORARY MOUNTS · ONION PEEL vs CHEEK CELLS" }),
      h("span", { class: "oc-bench-hint", text: "Drag objective slider ◂ ▸ · arrows ±1× · Home/End" })
    ),
    boardHost,
    h("div", { class: "oc-companions" }, cScope, cTray, cDrop)
  );

  const statusEl = h("div", { class: "oc-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "oc-faults", role: "alert" });
  const advisoryHost = h("div");
  const toggles = new Map();
  const makeToggle = (key, label) => {
    const inp = h("input", { type: "checkbox", "data-control": key, checked: false });
    on(inp, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound?.("click"); });
    toggles.set(key, inp);
    return h("label", { class: "oc-toggle" }, inp, h("span", { text: label }));
  };
  const controlsSection = h("section", { class: "oc-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "oc-nudges" },
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "specimen_index", value: 0 }); api.playSound?.("click"); } }, "Onion Peel"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "specimen_index", value: 1 }); api.playSound?.("click"); } }, "Cheek Cells"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "objective_x", value: 10 }); api.playSound?.("click"); } }, "10× (100×)"),
      el("button", { type: "button", onclick: () => { api.dispatch({ type: "set", key: "objective_x", value: 40 }); api.playSound?.("click"); } }, "40× (400×)")
    ),
    makeToggle("folded_peel_fault", "Folded epidermal peel (fault)"),
    makeToggle("wrong_stain_fault", "Wrong stain applied (fault)"),
    makeToggle("air_bubble_fault", "Air bubble artifact (fault)")
  );
  const tel = new Map();
  const telemetrySection = h("section", { class: "ch-section oc-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "oc-telemetry" }, [["sp", "Specimen"], ["ob", "Objective"], ["tm", "Total Mag"], ["fv", "Field Ø"]].map(([k, l]) => {
      const s = h("strong", { text: "—" }); tel.set(k, s); return h("div", {}, h("span", { text: l }), s);
    }))
  );
  root.append(h("div", { class: "oc-layout" }, bench, h("aside", { class: "oc-drawer" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  const initial = api.getState(); const initD = evaluate(initial);
  const scopeComp = mountCompoundMicroscope(cScope, { objective: initD.objective_x, focus: 0.9, specimen: "onion" });
  const trayComp = mountSlidePrepTray(cTray, { coverslipLowered: true });
  const dropComp = mountDropperBottle(cDrop, { label: initD.stain_name.toUpperCase(), fillLevel: 0.78 });

  const boardSvg = nsEl("svg", { viewBox: "0 0 960 560", preserveAspectRatio: "xMidYMid meet", role: "img", "aria-label": "Microscopy glass slide and field of view bench" });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 }),
    // Microscope slide on stage
    nsEl("rect", { x: 112, y: 120, width: 452, height: 210, rx: 10, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    nsEl("rect", { x: 204, y: 148, width: 268, height: 154, rx: 6, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 })
  );
  const cellGroup = nsEl("g", {});
  const specTitle = nsText("", { x: 338, y: 66, fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const specNote = nsText("", { x: 338, y: 368, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(cellGroup, specTitle, specNote);

  boardSvg.append(
    nsEl("line", { x1: SLIDE_X0, y1: SLIDE_Y, x2: SLIDE_X1, y2: SLIDE_Y, stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    nsText("4× (40×)", { x: SLIDE_X0, y: SLIDE_Y + 20, fill: "var(--text-muted)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("10× (100×)", { x: xForObj(10), y: SLIDE_Y + 20, fill: "var(--accent-success)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("40× (400×)", { x: SLIDE_X1, y: SLIDE_Y + 20, fill: "var(--accent-amber)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const objHandle = nsEl("g", {
    "data-interactive-handle": "objective-power-slider", tabindex: "0", role: "slider",
    "aria-label": "Adjust microscope objective lens magnification", "aria-valuemin": "4", "aria-valuemax": "40",
    "aria-valuenow": String(initD.objective_x), "aria-orientation": "horizontal", style: "cursor: ew-resize;"
  }, [
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 22, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: SLIDE_Y, r: 10, fill: "var(--accent-primary)", stroke: "var(--bg-app)", "stroke-width": 2.5 }),
    nsText("×", { x: 0, y: SLIDE_Y + 4, fill: "var(--bg-app)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(objHandle);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "100" });
  const loupeVal = nsText("100×", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 24, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeSub = nsText("10× × 10× objective", { x: LOUPE.cx, y: 220, fill: "var(--inst-ink)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeFv = nsText("Field Ø 1800 µm", { x: LOUPE.cx, y: 244, fill: "var(--inst-ink)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.78 });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
    nsText("TOTAL MAGNIFICATION", { x: LOUPE.cx, y: 124, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.85 }),
    loupeVal, loupeSub, loupeFv
  );
  boardSvg.append(loupeG);

  const faultBadgeBg = nsEl("rect", { x: 140, y: 523, width: 680, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Animated microscopy light beam and fault overlays");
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
    // Live illumination condenser shimmer dots
    ctx.fillStyle = primary; ctx.globalAlpha = 0.25;
    for (let i = 0; i < 6; i += 1) {
      const x = 230 + i * 42 + 6 * Math.sin(t * 2 + i);
      const y = 175 + 48 * Math.sin(t * 1.4 + i * 1.1) + 48;
      ctx.beginPath(); ctx.arc(x, y, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    const codes = new Set(d.faults.map((f) => f.code));
    if (codes.has("folded_epidermal_peel")) {
      ctx.strokeStyle = amber; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.6 + 0.3 * Math.sin(t * 6);
      ctx.strokeRect(204, 148, 128, 154);
    }
    if (codes.has("wrong_stain_safranin_vs_methylene_blue")) {
      ctx.strokeStyle = faultCol; ctx.lineWidth = 3;
      ctx.globalAlpha = 0.55 + 0.3 * Math.cos(t * 6);
      ctx.setLineDash([7, 4]); ctx.strokeRect(204, 148, 268, 154); ctx.setLineDash([]);
    }
    if (codes.has("air_bubble_artifact_coverslip")) {
      ctx.strokeStyle = faultCol; ctx.lineWidth = 4; ctx.globalAlpha = 0.85;
      ctx.beginPath(); ctx.arc(386, 224, 24, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize(); canvasLifecycle.start();

  let dragging = false;
  const svgX = (cx) => { const r = boardSvg.getBoundingClientRect(); return r && r.width > 0 ? ((cx - r.left) / r.width) * 960 : xForObj(10); };
  on(objHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.(); api.dispatch({ type: "set", key: "objective_x", value: objForX(svgX(e.clientX)) });
  });
  on(objHandle, "pointermove", (e) => { if (!dragging) return; api.dispatch({ type: "set", key: "objective_x", value: objForX(svgX(e.clientX)) }); });
  const endDrag = (e) => { if (!dragging) return; dragging = false; try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ } api.playSound?.("click"); };
  on(objHandle, "pointerup", endDrag); on(objHandle, "pointercancel", endDrag);
  on(objHandle, "keydown", (e) => {
    const step = e.shiftKey ? 5 : 1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "objective-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "objective-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "objective_x", value: 4 }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "objective_x", value: 40 }); }
  });

  let faultResetCleanup = null;
  function renderFaults(d) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!d.faults.length) return;
    for (const f of d.faults) faultHost.append(h("div", { class: "oc-fault", "data-fault": f.code }, h("strong", { text: FAULT_TITLES[f.code] || f.code }), h("p", { text: `${f.message} ${f.hint}` })));
    const b = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const fn = () => { api.dispatch({ type: "resetFaults" }); api.playSound?.("click"); api.showToast?.("Faults cleared"); };
    b.addEventListener("click", fn); faultResetCleanup = () => b.removeEventListener("click", fn); faultHost.append(b);
  }

  let prevSig = "";
  function render(state, pd) {
    const d = pd || evaluate(state);
    for (const [k, inp] of toggles.entries()) inp.checked = Boolean(state[k]);
    cellGroup.replaceChildren();
    const stainCol = state.wrong_stain_fault
      ? (d.specimen_index === 0 ? "var(--accent-primary)" : "var(--accent-fault)")
      : `var(${d.color_token})`;
    if (d.specimen_index === 0) {
      for (let r = 0; r < 3; r += 1) {
        for (let c = 0; c < 4; c += 1) {
          const rx = 216 + c * 62; const ry = 158 + r * 44;
          cellGroup.append(nsEl("rect", { x: rx, y: ry, width: 58, height: 40, rx: 3, fill: "transparent", stroke: stainCol, "stroke-width": 2.2 }));
          cellGroup.append(nsEl("circle", { cx: rx + 29, cy: ry + 20, r: 5.5, fill: stainCol, opacity: "0.8" }));
        }
      }
    } else {
      for (const [cx, cy] of [[275, 198], [362, 192], [312, 256], [412, 248]]) {
        cellGroup.append(nsEl("ellipse", { cx, cy, rx: 34, ry: 22, fill: stainCol, opacity: "0.14", stroke: stainCol, "stroke-width": 1.6, "stroke-dasharray": "4 2" }));
        cellGroup.append(nsEl("circle", { cx: cx + 4, cy, r: 6.5, fill: stainCol, opacity: "0.85" }));
      }
    }
    specTitle.textContent = `${d.specimen_name} · ${d.stain_name} · ${d.total_magnification_x}×`;
    specNote.textContent = d.shape_note;
    objHandle.setAttribute("transform", `translate(${xForObj(d.objective_x).toFixed(1)}, 0)`);
    objHandle.setAttribute("aria-valuenow", String(d.objective_x));
    loupeVal.textContent = `${d.total_magnification_x}×`;
    loupeSub.textContent = `10× × ${d.objective_x}× objective`;
    loupeFv.textContent = `Field Ø ${d.field_diameter_um} µm`;
    loupeG.setAttribute("data-loupe-value", String(d.total_magnification_x));
    if (d.faults.length) { faultBadgeBg.setAttribute("display", "block"); faultBadge.textContent = FAULT_TITLES[d.faults[0].code] || d.faults[0].code; }
    else { faultBadgeBg.setAttribute("display", "none"); faultBadge.textContent = ""; }
    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound?.("fault");
    prevSig = sig;
    scopeComp.render?.({ objective: d.objective_x, focus: 0.9, specimen: d.specimen_index === 0 ? "onion" : "cheek" });
    dropComp.render?.({ label: d.stain_name.toUpperCase(), fillLevel: 0.78 });
    tel.get("sp").textContent = d.specimen_index === 0 ? "Onion" : "Cheek";
    tel.get("ob").textContent = `${d.objective_x}×`;
    tel.get("tm").textContent = `${d.total_magnification_x}×`;
    tel.get("fv").textContent = `${d.field_diameter_um} µm`;
    statusEl.textContent = d.faults.length ? `FAULT: ${d.faults[0].code}` : `${d.specimen_name} · ${d.total_magnification_x}×`;
    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) advisoryHost.append(h("p", { class: "oc-advisory", text: msg }));
  }

  render(initial, initD);
  return {
    render,
    resize() { scopeComp.resize?.(); trayComp.resize?.(); dropComp.resize?.(); try { canvasLifecycle.resize(); } catch (_) { /* ignore */ } },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [n, t, fn] of listeners.splice(0)) try { n.removeEventListener(t, fn); } catch (_) { /* ignore */ }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      scopeComp.destroy?.(); trayComp.destroy?.(); dropComp.destroy?.();
      style.remove(); root.remove();
    }
  };
}
