import { CONSTANTS, BOUNDS, evaluate } from "./sim.js";
import { mountACSonometer } from "../../../instruments/electrical/instruments.js";
import {
  prepareCanvasFrame,
  withCanvasLifecycle,
  observeCanvasResize
} from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function getCssVar(name, fallback = "") {
  try {
    const val = getComputedStyle(document.documentElement).getPropertyValue(name);
    const trimmed = val ? val.trim() : "";
    return trimmed || fallback;
  } catch {
    return fallback;
  }
}

const FAULT_TITLES = {
  forgot_factor_of_two_ac_cycles: "FORGOT FACTOR OF 2 (REPORTED f_AC = n ≈ 100 Hz)",
  non_magnetic_brass_wire_no_resonance: "NON-MAGNETIC BRASS WIRE — NO RESONANCE"
};

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "checked") node.checked = Boolean(value);
    else if (key === "value") node.value = value;
    else if (key.startsWith("on") && typeof value === "function") {
      const type = key.slice(2).toLowerCase();
      node.addEventListener(type, value);
      if (typeof h._onAdd === "function") h._onAdd(node, type, value);
    } else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function nsEl(tag, attrs = {}, ...children) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    node.setAttribute(key, String(value));
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null) continue;
    node.append(child);
  }
  return node;
}

function nsText(content, attrs) {
  const node = nsEl("text", attrs);
  node.textContent = String(content);
  return node;
}

const STYLE_TEXT = `
.acs-lab { display: grid; gap: 16px; }
.acs-layout { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 16px; align-items: start; }
@media (max-width: 1080px) { .acs-layout { grid-template-columns: 1fr; } }
.acs-bench { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 14px; padding: 14px; display: grid; gap: 12px; min-width: 0; }
.acs-bench-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; }
.acs-bench-title { font-family: var(--font-mono); font-size: 12px; font-weight: 700; letter-spacing: 0.08em; color: var(--accent-primary); }
.acs-bench-hint { font-size: 11.5px; color: var(--text-muted); }
.acs-stage { display: grid; gap: 10px; min-width: 0; }
.acs-board { position: relative; width: 100%; max-width: 960px; margin: 0 auto; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-subtle); background: var(--bg-app); }
.acs-companion { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 10px; padding: 4px; min-width: 0; }
.acs-drawer { display: grid; gap: 12px; min-width: 0; }
.acs-section { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 12px; padding: 12px; display: grid; gap: 10px; }
.acs-section h3 { margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.09em; color: var(--text-muted); font-family: var(--font-mono); }
.acs-control { display: grid; gap: 4px; }
.acs-control-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text-secondary); }
.acs-control-head output { font-family: var(--font-mono); color: var(--accent-primary); font-weight: 600; }
.acs-control input[type="range"] { width: 100%; accent-color: var(--accent-primary); }
.acs-toggles { display: grid; gap: 7px; }
.acs-toggle { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-secondary); cursor: pointer; }
.acs-toggle input { accent-color: var(--accent-primary); }
.acs-nudges { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.acs-nudges button { padding: 6px 4px; font-size: 11px; font-family: var(--font-mono); border-radius: 7px; border: 1px solid var(--border-strong); background: var(--bg-app); color: var(--text-primary); cursor: pointer; }
.acs-telemetry { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.acs-telemetry > div { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 8px; padding: 7px 8px; display: grid; gap: 2px; }
.acs-telemetry span { font-size: 10.5px; color: var(--text-muted); }
.acs-telemetry strong { font-family: var(--font-mono); font-size: 13px; color: var(--text-primary); }
.acs-status { font-family: var(--font-mono); font-size: 11.5px; padding: 8px 10px; border-radius: 9px; background: var(--bg-panel); border: 1px solid var(--border-subtle); color: var(--text-secondary); }
.acs-faults { display: grid; gap: 8px; }
.acs-fault { background: color-mix(in srgb, var(--accent-fault) 14%, var(--bg-app)); border: 1px solid var(--accent-fault); border-radius: 9px; padding: 9px 10px; display: grid; gap: 4px; }
.acs-fault[data-fault="forgot_factor_of_two_ac_cycles"] { background: color-mix(in srgb, var(--accent-amber) 14%, var(--bg-app)); border-color: var(--accent-amber); }
.acs-fault strong { font-family: var(--font-mono); font-size: 10.5px; color: var(--text-primary); }
.acs-fault p { margin: 0; font-size: 11.5px; color: var(--text-secondary); line-height: 1.4; }
.acs-advisory { margin: 0; font-size: 11.5px; color: var(--text-secondary); background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 9px; padding: 8px 10px; line-height: 1.4; }
`;

const WIRE_X0 = 112;
const WIRE_X1 = 762;
const WIRE_Y = 294;
const LOUPE = { cx: 812, cy: 128, r: 115, inner: 103, clip: 101 };
const LOUPE_PX_PER_CM = 14;

function bridgeXFor(cm) {
  const clamped = Math.max(0, Math.min(100, Number(cm) || 0));
  return WIRE_X0 + (clamped / 100) * (WIRE_X1 - WIRE_X0);
}

function cmForBridgeX(x) {
  const raw = ((x - WIRE_X0) / (WIRE_X1 - WIRE_X0)) * 100;
  const clamped = Math.max(BOUNDS.bridgeDistanceCm.min, Math.min(BOUNDS.bridgeDistanceCm.max, raw));
  return Math.round(clamped / BOUNDS.bridgeDistanceCm.step) * BOUNDS.bridgeDistanceCm.step;
}

export function primerDiagram() {
  const root = nsEl("svg", {
    viewBox: "0 0 720 250",
    role: "img",
    "aria-label": "AC sonometer standing wave resonance with electromagnet and paper rider"
  });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 250, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("AC SONOMETER — RESONANCE AT 2f_AC", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 15, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsText("f_AC = n / 2", { x: 696, y: 28, fill: "var(--accent-primary)", "font-size": 16, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "end" }),
    // Wooden box
    nsEl("rect", { x: 76, y: 152, width: 520, height: 54, rx: 6, fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    // Electromagnet
    nsEl("rect", { x: 300, y: 54, width: 72, height: 48, rx: 6, fill: "var(--inst-bezel)", stroke: "var(--accent-amber)", "stroke-width": 2 }),
    nsText("AC COIL", { x: 336, y: 82, fill: "var(--accent-amber)", "font-size": 10.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    // Bridges + vibrating wire
    nsEl("path", { d: "M 132 152 L 146 122 L 160 152 Z", fill: "var(--inst-brass)" }),
    nsEl("path", { d: "M 512 152 L 526 122 L 540 152 Z", fill: "var(--inst-brass)" }),
    nsEl("path", { d: "M 146 122 Q 336 86 526 122", fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2.4 }),
    nsEl("path", { d: "M 146 122 Q 336 158 526 122", fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2.4, "stroke-dasharray": "5 4" }),
    // Pulley & mass
    nsEl("circle", { cx: 616, cy: 122, r: 16, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    nsEl("line", { x1: 632, y1: 122, x2: 632, y2: 180, stroke: "var(--inst-copper)", "stroke-width": 2.2 }),
    nsEl("rect", { x: 616, y: 180, width: 32, height: 26, rx: 4, fill: "var(--inst-brass)" }),
    nsText("M", { x: 632, y: 198, fill: "var(--inst-ink)", "font-size": 12, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Wire pulled twice per AC cycle → n = (1/2l)√(T/m) = 2f_AC", { x: 360, y: 232, fill: "var(--text-muted)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  return root;
}

export function mount(container, api) {
  const listeners = [];
  const on = (t, type, fn) => { t.addEventListener(type, fn); listeners.push([t, type, fn]); };
  const el = (tag, attrs, ...children) => {
    const prev = h._onAdd;
    h._onAdd = (node, type, fn) => listeners.push([node, type, fn]);
    try { return h(tag, attrs, ...children); } finally { h._onAdd = prev; }
  };

  const root = el("div", { class: "acs-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const boardHost = h("div", { class: "acs-board", "data-bench-board": "ac-sonometer" });
  const sonometerHost = h("div", { class: "acs-companion" });

  const benchHead = h("div", { class: "acs-bench-head" },
    h("span", { class: "acs-bench-title", text: "AC SONOMETER & ELECTROMAGNET BENCH" }),
    h("span", { class: "acs-bench-hint", text: "Drag bridge B ◂ ▸ · arrows ±0.5 cm · Shift ±2.0 cm · Home/End" })
  );
  const stage = h("div", { class: "acs-stage" }, boardHost, sonometerHost);
  const bench = h("section", { class: "acs-bench", "aria-label": "AC sonometer apparatus" }, benchHead, stage);

  const statusEl = h("div", { class: "acs-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "acs-faults", role: "alert" });
  const advisoryHost = h("div");

  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const format = (v) => `${Number(v).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    on(input, "input", () => { output.textContent = format(input.value); api.dispatch({ type: "set", key, value: Number(input.value) }); });
    on(input, "change", () => api.playSound("click"));
    sliders.set(key, { input, output, format });
    return h("label", { class: "acs-control" }, h("span", { class: "acs-control-head" }, h("span", { text: label }), output), input);
  }

  const toggleRefs = new Map();
  function makeToggle(key, label, checked) {
    const input = h("input", { type: "checkbox", "data-control": key, checked });
    on(input, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound("click"); });
    toggleRefs.set(key, input);
    return h("label", { class: "acs-toggle" }, input, h("span", { text: label }));
  }

  const controlsSection = h("section", { class: "acs-section" },
    h("h3", { text: "Live Controls" }),
    makeSlider({ key: "massKg", label: "Hanging mass M", unit: "kg", min: 0.5, max: 5.0, step: 0.5, digits: 1 }),
    makeSlider({ key: "bridgeDistanceCm", label: "Bridge distance l", unit: "cm", min: 10.0, max: 90.0, step: 0.5, digits: 1 }),
    h("div", { class: "acs-nudges" },
      ...[["−2.0", -2], ["−0.5", -0.5], ["+0.5", 0.5], ["+2.0", 2]].map(([lbl, delta]) =>
        el("button", {
          type: "button", "data-nudge": String(delta),
          onclick: () => { api.dispatch({ type: "bridge-adjust", delta }); api.playSound("click"); }
        }, `${lbl}`)
      )
    ),
    h("div", { class: "acs-toggles" },
      makeToggle("forgotFactorTwo", "Omit factor of 2 (f_AC = n fault)", false),
      makeToggle("brassWireFault", "Non-magnetic brass wire (fault)", false)
    )
  );

  const tel = new Map();
  const telemetrySection = h("section", { class: "acs-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "acs-telemetry" },
      [["fAc", "Measured f_AC"], ["nWire", "Wire n"], ["tension", "Tension T"], ["lRes", "Resonant l"]].map(([k, lbl]) => {
        const strong = h("strong", { text: "—" });
        tel.set(k, strong);
        return h("div", {}, h("span", { text: lbl }), strong);
      })
    )
  );

  root.append(h("div", { class: "acs-layout" }, bench, h("aside", { class: "acs-drawer", "aria-label": "Controls and telemetry" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  // Mount canonical Sprint 3 AC Sonometer companion mirrored 1:1
  const initial = api.getState();
  const initD = evaluate(initial);
  const sonometerComp = mountACSonometer(sonometerHost, {
    frequencyHz: CONSTANTS.TRUE_AC_FREQ_HZ.value,
    bridgeDistanceCm: initial.bridgeDistanceCm,
    linearMassKgM: CONSTANTS.LINEAR_MASS_KG_M.value,
    tensionN: initD.tensionN,
    magnetPresent: initD.magnetPresent,
    paperRiderThrown: initD.paperRiderThrown
  });

  // ---- Build 960×560 SVG Bench ----
  const boardSvg = nsEl("svg", {
    viewBox: "0 0 960 560",
    preserveAspectRatio: "xMidYMid meet",
    role: "img",
    "aria-label": "AC sonometer 960 by 560 bench board"
  });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 })
  );

  // Readout card (top left, strictly left of loupe rim x = 697)
  const cardFAc = nsText("50.0 Hz", { x: 162, y: 124, fill: "var(--accent-primary)", "font-size": 24, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const cardSub = nsText("n = 100.0 Hz  ·  RESONANCE", { x: 162, y: 150, fill: "var(--accent-success)", "font-size": 10.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 46, y: 68, width: 232, height: 112, rx: 12, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.4 }),
    nsEl("rect", { x: 58, y: 80, width: 208, height: 88, rx: 7, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    nsText("AC MAINS FREQUENCY (f_AC = n/2)", { x: 162, y: 96, fill: "var(--text-muted)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    cardFAc,
    cardSub
  );

  // AC Electromagnet (positioned cleanly above wire midpoint, left of loupe)
  const magnetG = nsEl("g");
  magnetG.append(
    nsEl("rect", { x: 416, y: 86, width: 96, height: 76, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--accent-amber)", "stroke-width": 2.4 }),
    ...Array.from({ length: 5 }, (_, i) => nsEl("line", { x1: 428, y1: 102 + i * 12, x2: 500, y2: 102 + i * 12, stroke: "var(--inst-copper)", "stroke-width": 3 })),
    nsEl("rect", { x: 434, y: 162, width: 60, height: 42, rx: 3, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 }),
    nsText("AC COIL · 2f", { x: 464, y: 74, fill: "var(--accent-amber)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  boardSvg.append(magnetG);

  // Cream Optical Loupe (r = 115, magnified bridge B scale)
  const loupeClipId = `acs-loupe-clip-${Math.random().toString(36).slice(2)}`;
  const defs = nsEl("defs");
  const clip = nsEl("clipPath", { id: loupeClipId });
  clip.append(nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.clip }));
  defs.append(clip);
  boardSvg.append(defs);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "49.5" });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "#b9b2a5", "stroke-width": 2 })
  );
  const loupeViewport = nsEl("g", { "clip-path": `url(#${loupeClipId})` });
  const loupeTrack = nsEl("g");
  for (let cm = 0; cm <= 100; cm += 1) {
    const tx = cm * LOUPE_PX_PER_CM;
    const major = cm % 5 === 0;
    loupeTrack.append(nsEl("line", { x1: tx, y1: 118, x2: tx, y2: major ? 142 : 132, stroke: "var(--inst-ink)", "stroke-width": major ? 2 : 1 }));
    if (major) {
      loupeTrack.append(nsText(String(cm), { x: tx, y: 162, fill: "var(--inst-ink)", "font-size": 12, "font-family": "var(--font-mono)", "font-weight": 700, "text-anchor": "middle" }));
    }
  }
  loupeViewport.append(loupeTrack);
  const loupeReadout = nsText("l = 49.5 cm", { x: LOUPE.cx, y: 192, fill: "var(--inst-ink)", "font-size": 16, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  loupeG.append(
    loupeViewport,
    nsEl("line", { x1: LOUPE.cx, y1: 110, x2: LOUPE.cx, y2: 146, stroke: "var(--accent-fault)", "stroke-width": 1.6 }),
    nsText("BRIDGE B SCALE", { x: LOUPE.cx, y: 74, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 1.1, opacity: 0.85 }),
    nsText("×2.4 LOUPE", { x: LOUPE.cx, y: 90, fill: "var(--inst-ink)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.72 }),
    loupeReadout
  );
  boardSvg.append(loupeG);

  // Grounded Wooden Sounding Box (resting on feet on y = 470)
  const boxLabel = nsText("HOLLOW SOUNDING BOX · STEEL WIRE (m = 2.0 g/m)", { x: 438, y: 414, fill: "var(--inst-face-dim)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 96, y: 448, width: 22, height: 22, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
    nsEl("rect", { x: 760, y: 448, width: 22, height: 22, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.2 }),
    nsEl("rect", { x: 66, y: 318, width: 746, height: 132, rx: 10, fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": 2.4 }),
    nsEl("rect", { x: 96, y: 332, width: 682, height: 40, rx: 4, fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 1.4 }),
    nsEl("circle", { cx: 186, cy: 408, r: 16, fill: "var(--bg-app)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsEl("circle", { cx: 690, cy: 408, r: 16, fill: "var(--bg-app)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    boxLabel
  );
  for (let cm = 0; cm <= 100; cm += 1) {
    const tx = bridgeXFor(cm);
    const major = cm % 10 === 0;
    const mid = cm % 5 === 0;
    boardSvg.append(nsEl("line", { x1: tx, y1: 332, x2: tx, y2: major ? 348 : (mid ? 344 : 340), stroke: "var(--inst-ink)", "stroke-width": major ? 1.5 : 0.8 }));
    if (major) {
      boardSvg.append(nsText(String(cm), { x: tx, y: 365, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "font-weight": 600, "text-anchor": "middle" }));
    }
  }

  // Wire, fixed bridge A, pulley, slotted mass hanger
  const wireLine = nsEl("line", { x1: 86, y1: WIRE_Y, x2: 836, y2: WIRE_Y, stroke: "var(--accent-primary)", "stroke-width": 2.4 });
  const weightLabel = nsText("2.0 kg", { x: 856, y: 392, fill: "var(--inst-ink)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 78, y: 282, width: 16, height: 24, rx: 3, fill: "var(--inst-brass)" }),
    wireLine,
    nsEl("circle", { cx: 836, cy: WIRE_Y, r: 20, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2.4 }),
    nsEl("line", { x1: 856, y1: WIRE_Y, x2: 856, y2: 364, stroke: "var(--inst-copper)", "stroke-width": 2.6 }),
    nsEl("rect", { x: 828, y: 364, width: 56, height: 48, rx: 6, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    weightLabel,
    // Fixed bridge A
    nsEl("path", { d: `M ${WIRE_X0 - 12} 318 L ${WIRE_X0} ${WIRE_Y} L ${WIRE_X0 + 12} 318 Z`, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.4 }),
    nsText("A", { x: WIRE_X0, y: 274, fill: "var(--text-secondary)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  // Draggable/keyboard movable bridge B
  const bridgeB = nsEl("g", {
    "data-interactive-handle": "sonometer-bridge-slider",
    tabindex: "0",
    role: "slider",
    "aria-label": "Movable bridge B distance",
    "aria-valuemin": String(BOUNDS.bridgeDistanceCm.min),
    "aria-valuemax": String(BOUNDS.bridgeDistanceCm.max),
    "aria-valuenow": "49.5",
    "aria-orientation": "horizontal",
    style: "cursor: ew-resize;"
  }, [
    nsEl("rect", { x: -20, y: WIRE_Y - 12, width: 40, height: 50, fill: "transparent" }),
    nsEl("path", { d: `M -12 318 L 0 ${WIRE_Y} L 12 318 Z`, fill: "var(--inst-brass)", stroke: "var(--accent-primary)", "stroke-width": 1.8 }),
    nsEl("circle", { cx: 0, cy: WIRE_Y, r: 4.5, fill: "var(--accent-primary)" }),
    nsText("B", { x: 0, y: 274, fill: "var(--accent-primary)", "font-size": 11.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  ]);
  boardSvg.append(bridgeB);

  // Paper rider indicator
  const riderG = nsEl("path", { d: "M -9 -14 L 0 0 L 9 -14", fill: "none", stroke: "var(--inst-face)", "stroke-width": 3.5, "stroke-linecap": "round", "stroke-linejoin": "round" });
  boardSvg.append(riderG);

  // Fault badge cleanly below wood base (y = 542)
  const faultBadgeBg = nsEl("rect", { x: 196, y: 523, width: 568, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-fault)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  // HiDPI Canvas 2D Overlay
  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated standing wave resonance and fault indicators");
  const svgHost = document.createElement("div");
  svgHost.style.cssText = "position:relative;z-index:1;";
  svgHost.append(boardSvg);
  boardHost.append(canvas, svgHost);

  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    const scale = Math.min(width / 960, height / 560);
    const ox = (width - 960 * scale) / 2;
    const oy = (height - 560 * scale) / 2;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, 960, 560);
    ctx.clip();

    const state = api.getState();
    const d = evaluate(state);
    const xB = bridgeXFor(state.bridgeDistanceCm);
    const t = (elapsed || 0) / 1000;
    const primary = getCssVar("--accent-primary", "");
    const amber = getCssVar("--accent-amber", "");
    const faultCol = getCssVar("--accent-fault", "");
    const hasBrass = d.faults.some((f) => f.code === "non_magnetic_brass_wire_no_resonance");
    const hasFactor = d.faults.some((f) => f.code === "forgot_factor_of_two_ac_cycles");

    // Vibrating standing wave between bridge A and bridge B
    const amp = hasBrass ? 0.8 : (d.atResonance ? 22 : 4.5);
    const phase = t * (d.atResonance ? 26 : 10);
    ctx.strokeStyle = hasBrass ? faultCol : (d.atResonance ? primary : amber);
    ctx.lineWidth = d.atResonance ? 3.2 : 2.0;
    ctx.globalAlpha = 0.92;
    ctx.beginPath();
    for (let i = 0; i <= 40; i += 1) {
      const u = i / 40;
      const x = WIRE_X0 + u * (xB - WIRE_X0);
      const y = WIRE_Y - amp * Math.sin(Math.PI * u) * Math.sin(phase);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // AC magnetic flux pulse indicator around coil midpoint
    if (!hasBrass) {
      const r = 16 + 4 * Math.sin(t * 10);
      ctx.strokeStyle = amber;
      ctx.globalAlpha = 0.35 + 0.45 * Math.abs(Math.sin(t * 10));
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(464, 212, r, Math.PI * 0.15, Math.PI * 0.85);
      ctx.stroke();
    }

    if (hasBrass) {
      ctx.strokeStyle = faultCol;
      ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 8);
      ctx.lineWidth = 3.5;
      ctx.strokeRect(410, 80, 108, 128);
    }
    if (hasFactor) {
      ctx.strokeStyle = amber;
      ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 6);
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(LOUPE.cx, LOUPE.cy, LOUPE.r + 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  };

  const canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const roDisconnect = observeCanvasResize(canvas, () => canvasLifecycle.resize());
  canvasLifecycle.resize();
  canvasLifecycle.start();

  // Pointer & keyboard control on bridge B
  let dragging = false;
  function clientXToSvgX(clientX) {
    const r = boardSvg.getBoundingClientRect();
    if (!r || r.width <= 0) return WIRE_X0;
    return ((clientX - r.left) / r.width) * 960;
  }
  on(bridgeB, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.();
    api.dispatch({ type: "set", key: "bridgeDistanceCm", value: cmForBridgeX(clientXToSvgX(e.clientX)) });
  });
  on(bridgeB, "pointermove", (e) => {
    if (!dragging) return;
    api.dispatch({ type: "set", key: "bridgeDistanceCm", value: cmForBridgeX(clientXToSvgX(e.clientX)) });
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    api.playSound("click");
  };
  on(bridgeB, "pointerup", endDrag);
  on(bridgeB, "pointercancel", endDrag);
  on(bridgeB, "keydown", (e) => {
    const step = e.shiftKey ? 2.0 : 0.5;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "bridge-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "bridge-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "bridgeDistanceCm", value: BOUNDS.bridgeDistanceCm.min }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "bridgeDistanceCm", value: BOUNDS.bridgeDistanceCm.max }); }
  });

  let faultResetCleanup = null;
  function renderFaults(derived) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!derived.faults.length) return;
    for (const fault of derived.faults) {
      faultHost.append(h("div", { class: "acs-fault", "data-fault": fault.code },
        h("strong", { text: FAULT_TITLES[fault.code] || fault.code.toUpperCase() }),
        h("p", { text: `${fault.message} ${fault.hint}` })
      ));
    }
    const resetBtn = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const onReset = () => { api.dispatch({ type: "resetFaults" }); api.playSound("click"); api.showToast("Faults cleared — steel wire & f_AC = n/2 restored"); };
    resetBtn.addEventListener("click", onReset);
    faultResetCleanup = () => resetBtn.removeEventListener("click", onReset);
    faultHost.append(resetBtn);
  }

  let prevSig = "";
  function render(state, providedDerived) {
    const d = providedDerived || evaluate(state);
    for (const [k, ref] of sliders.entries()) {
      const val = Number(state[k]);
      if (Number.isFinite(val)) { ref.input.value = String(val); ref.output.textContent = ref.format(val); }
    }
    for (const [k, input] of toggleRefs.entries()) input.checked = Boolean(state[k]);

    const xB = bridgeXFor(state.bridgeDistanceCm);
    bridgeB.setAttribute("transform", `translate(${xB.toFixed(2)}, 0)`);
    bridgeB.setAttribute("aria-valuenow", Number(state.bridgeDistanceCm).toFixed(1));
    weightLabel.textContent = `${Number(state.massKg).toFixed(1)} kg`;
    wireLine.setAttribute("stroke", state.brassWireFault ? "var(--inst-brass)" : "var(--accent-primary)");
    boxLabel.textContent = state.brassWireFault ? "HOLLOW SOUNDING BOX · BRASS WIRE (NON-MAGNETIC)" : "HOLLOW SOUNDING BOX · STEEL WIRE (m = 2.0 g/m)";
    magnetG.setAttribute("opacity", state.brassWireFault ? "0.35" : "1");

    const xMid = (WIRE_X0 + xB) / 2;
    riderG.setAttribute("transform", d.paperRiderThrown ? `translate(${(xMid + 26).toFixed(1)}, ${(WIRE_Y - 52).toFixed(1)}) rotate(28)` : `translate(${xMid.toFixed(1)}, ${WIRE_Y})`);

    loupeG.setAttribute("data-loupe-value", Number(state.bridgeDistanceCm).toFixed(1));
    loupeTrack.setAttribute("transform", `translate(${(LOUPE.cx - Number(state.bridgeDistanceCm) * LOUPE_PX_PER_CM).toFixed(2)}, 0)`);
    loupeReadout.textContent = `l = ${Number(state.bridgeDistanceCm).toFixed(1)} cm`;

    cardFAc.textContent = `${d.f_ac_hz.toFixed(1)} Hz`;
    cardFAc.setAttribute("fill", d.faults.length ? "var(--accent-amber)" : "var(--accent-primary)");
    cardSub.textContent = state.brassWireFault ? "NO MAGNETIC DRIVE" : (d.atResonance ? `n = ${d.n_wire_hz.toFixed(1)} Hz · RESONANCE` : `n = ${d.n_wire_hz.toFixed(1)} Hz · OFF RES`);
    cardSub.setAttribute("fill", state.brassWireFault ? "var(--accent-fault)" : (d.atResonance ? "var(--accent-success)" : "var(--accent-amber)"));

    if (d.faults.length) {
      const f = d.faults[0];
      const stroke = f.code === "non_magnetic_brass_wire_no_resonance" ? "var(--accent-fault)" : "var(--accent-amber)";
      faultBadgeBg.setAttribute("display", "block");
      faultBadgeBg.setAttribute("stroke", stroke);
      faultBadge.setAttribute("fill", stroke);
      faultBadge.textContent = FAULT_TITLES[f.code] || f.code;
    } else {
      faultBadgeBg.setAttribute("display", "none");
      faultBadge.textContent = "";
    }

    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound("fault");
    prevSig = sig;

    sonometerComp.render({
      frequencyHz: CONSTANTS.TRUE_AC_FREQ_HZ.value,
      bridgeDistanceCm: Number(state.bridgeDistanceCm),
      linearMassKgM: CONSTANTS.LINEAR_MASS_KG_M.value,
      tensionN: d.tensionN,
      magnetPresent: d.magnetPresent,
      paperRiderThrown: d.paperRiderThrown
    });

    tel.get("fAc").textContent = `${d.f_ac_hz.toFixed(2)} Hz`;
    tel.get("nWire").textContent = `${d.n_wire_hz.toFixed(1)} Hz`;
    tel.get("tension").textContent = `${d.tensionN.toFixed(1)} N`;
    tel.get("lRes").textContent = `${d.resonantLengthCm.toFixed(1)} cm`;
    statusEl.textContent = d.atResonance ? `RESONANCE · f_AC = ${d.f_ac_hz.toFixed(2)} Hz` : `l = ${Number(state.bridgeDistanceCm).toFixed(1)} cm (target ${d.resonantLengthCm.toFixed(1)} cm)`;

    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) {
      advisoryHost.append(h("p", { class: "acs-advisory", text: msg }));
    }
  }

  render(initial, initD);

  return {
    render,
    resize() {
      sonometerComp.resize();
      try { canvasLifecycle.resize(); } catch (_) { /* ignore */ }
    },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [node, type, fn] of listeners.splice(0)) {
        try { node.removeEventListener(type, fn); } catch (_) { /* ignore */ }
      }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      sonometerComp.destroy();
      style.remove();
      root.remove();
    }
  };
}
