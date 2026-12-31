import { CONSTANTS, BOUNDS, evaluate } from "./sim.js";
import {
  mountDiodeTestRig,
  mountAnalogVoltmeter,
  mountAnalogAmmeter,
  mountWireRouter
} from "../../../instruments/electrical/instruments.js";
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
  wrong_meter_scale_mA_vs_uA: "WRONG METER SCALE (USE mA FOR FWD · µA FOR REV)",
  forward_overcurrent_thermal_runaway: "OVERCURRENT THERMAL RUNAWAY (I > 50 mA)"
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
.pnd-lab { display: grid; gap: 16px; }
.pnd-layout { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 16px; align-items: start; }
@media (max-width: 1080px) { .pnd-layout { grid-template-columns: 1fr; } }
.pnd-bench { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 14px; padding: 14px; display: grid; gap: 12px; min-width: 0; }
.pnd-bench-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; }
.pnd-bench-title { font-family: var(--font-mono); font-size: 12px; font-weight: 700; letter-spacing: 0.08em; color: var(--accent-primary); }
.pnd-bench-hint { font-size: 11.5px; color: var(--text-muted); }
.pnd-stage { display: grid; gap: 10px; min-width: 0; }
.pnd-board { position: relative; width: 100%; max-width: 960px; margin: 0 auto; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-subtle); background: var(--bg-app); }
.pnd-companions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; min-width: 0; }
@media (max-width: 720px) { .pnd-companions { grid-template-columns: 1fr; } }
.pnd-comp { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 10px; padding: 4px; min-width: 0; }
.pnd-drawer { display: grid; gap: 12px; min-width: 0; }
.pnd-section { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 12px; padding: 12px; display: grid; gap: 10px; }
.pnd-section h3 { margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.09em; color: var(--text-muted); font-family: var(--font-mono); }
.pnd-mode-row { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.pnd-mode-btn { padding: 7px 6px; font-size: 11.5px; font-family: var(--font-mono); border-radius: 7px; border: 1px solid var(--border-strong); background: var(--bg-app); color: var(--text-secondary); cursor: pointer; }
.pnd-mode-btn[aria-pressed="true"] { background: var(--accent-primary); color: var(--bg-app); border-color: var(--accent-primary); font-weight: 700; }
.pnd-control { display: grid; gap: 4px; }
.pnd-control-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text-secondary); }
.pnd-control-head output { font-family: var(--font-mono); color: var(--accent-primary); font-weight: 600; }
.pnd-control input[type="range"] { width: 100%; accent-color: var(--accent-primary); }
.pnd-toggles { display: grid; gap: 7px; }
.pnd-toggle { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-secondary); cursor: pointer; }
.pnd-toggle input { accent-color: var(--accent-primary); }
.pnd-nudges { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.pnd-nudges button { padding: 6px 4px; font-size: 11px; font-family: var(--font-mono); border-radius: 7px; border: 1px solid var(--border-strong); background: var(--bg-app); color: var(--text-primary); cursor: pointer; }
.pnd-telemetry { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.pnd-telemetry > div { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 8px; padding: 7px 8px; display: grid; gap: 2px; }
.pnd-telemetry span { font-size: 10.5px; color: var(--text-muted); }
.pnd-telemetry strong { font-family: var(--font-mono); font-size: 13px; color: var(--text-primary); }
.pnd-status { font-family: var(--font-mono); font-size: 11.5px; padding: 8px 10px; border-radius: 9px; background: var(--bg-panel); border: 1px solid var(--border-subtle); color: var(--text-secondary); }
.pnd-faults { display: grid; gap: 8px; }
.pnd-fault { background: color-mix(in srgb, var(--accent-fault) 14%, var(--bg-app)); border: 1px solid var(--accent-fault); border-radius: 9px; padding: 9px 10px; display: grid; gap: 4px; }
.pnd-fault[data-fault="wrong_meter_scale_mA_vs_uA"] { background: color-mix(in srgb, var(--accent-amber) 14%, var(--bg-app)); border-color: var(--accent-amber); }
.pnd-fault strong { font-family: var(--font-mono); font-size: 10.5px; color: var(--text-primary); }
.pnd-fault p { margin: 0; font-size: 11.5px; color: var(--text-secondary); line-height: 1.4; }
.pnd-advisory { margin: 0; font-size: 11.5px; color: var(--text-secondary); background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 9px; padding: 8px 10px; line-height: 1.4; }
`;

const LOUPE = { cx: 812, cy: 128, r: 115, inner: 103, clip: 101 };
const TRACK_X0 = 112;
const TRACK_X1 = 620;
const TRACK_Y = 414;

function knobXFor(state) {
  const b = state.biasMode === 1 ? BOUNDS.reverseVoltageV : BOUNDS.forwardVoltageV;
  const val = state.biasMode === 1 ? state.reverseVoltageV : state.forwardVoltageV;
  const ratio = Math.max(0, Math.min(1, (Number(val) - b.min) / (b.max - b.min)));
  return TRACK_X0 + ratio * (TRACK_X1 - TRACK_X0);
}

function voltageForKnobX(x, state) {
  const b = state.biasMode === 1 ? BOUNDS.reverseVoltageV : BOUNDS.forwardVoltageV;
  const ratio = Math.max(0, Math.min(1, (x - TRACK_X0) / (TRACK_X1 - TRACK_X0)));
  const raw = b.min + ratio * (b.max - b.min);
  const snapped = Math.round(raw / b.step) * b.step;
  return Number(Math.max(b.min, Math.min(b.max, snapped)).toFixed(4));
}

export function primerDiagram() {
  const root = nsEl("svg", {
    viewBox: "0 0 720 250",
    role: "img",
    "aria-label": "P-N junction diode forward and reverse bias I-V characteristic curve"
  });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 250, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("P-N JUNCTION DIODE · I–V CHARACTERISTIC", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 15, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsText("Si knee ≈ 0.70 V", { x: 696, y: 28, fill: "var(--accent-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "end" }),
    // Axes
    nsEl("line", { x1: 360, y1: 52, x2: 360, y2: 214, stroke: "var(--text-muted)", "stroke-width": 1.5 }),
    nsEl("line", { x1: 84, y1: 170, x2: 636, y2: 170, stroke: "var(--text-muted)", "stroke-width": 1.5 }),
    // Forward exponential curve
    nsEl("path", { d: "M 360 170 L 460 168 Q 520 166 550 130 T 602 58", fill: "none", stroke: "var(--accent-primary)", "stroke-width": 3 }),
    // Reverse saturation leakage
    nsEl("path", { d: "M 360 170 L 348 182 L 116 184", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2.6 }),
    nsText("Forward bias (mA)", { x: 540, y: 194, fill: "var(--accent-primary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("Reverse bias (µA)", { x: 212, y: 158, fill: "var(--accent-amber)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("I = I_s (exp(qV / nk_B T) − 1)  ·  r_d = dV/dI", { x: 360, y: 234, fill: "var(--text-muted)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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

  const root = el("div", { class: "pnd-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const boardHost = h("div", { class: "pnd-board", "data-bench-board": "pn-junction-diode" });
  const compDiodeHost = h("div", { class: "pnd-comp" });
  const compVoltHost = h("div", { class: "pnd-comp" });
  const compAmmHost = h("div", { class: "pnd-comp" });
  const compWireHost = h("div", { class: "pnd-comp" });

  const benchHead = h("div", { class: "pnd-bench-head" },
    h("span", { class: "pnd-bench-title", text: "P-N JUNCTION DIODE BENCH" }),
    h("span", { class: "pnd-bench-hint", text: "Drag bias slider ◂ ▸ · arrows ±1 step · Shift ±2 steps · Home/End" })
  );
  const companions = h("div", { class: "pnd-companions" }, compDiodeHost, compVoltHost, compAmmHost, compWireHost);
  const stage = h("div", { class: "pnd-stage" }, boardHost, companions);
  const bench = h("section", { class: "pnd-bench", "aria-label": "P-N junction diode apparatus" }, benchHead, stage);

  const statusEl = h("div", { class: "pnd-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "pnd-faults", role: "alert" });
  const advisoryHost = h("div");

  const fwdBtn = el("button", {
    type: "button", class: "pnd-mode-btn", "data-mode": "forward", "aria-pressed": "true",
    onclick: () => { api.dispatch({ type: "set", key: "biasMode", value: 0 }); api.playSound("click"); }
  }, "Forward (mA)");
  const revBtn = el("button", {
    type: "button", class: "pnd-mode-btn", "data-mode": "reverse", "aria-pressed": "false",
    onclick: () => { api.dispatch({ type: "set", key: "biasMode", value: 1 }); api.playSound("click"); }
  }, "Reverse (µA)");

  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const format = (v) => `${Number(v).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    on(input, "input", () => { output.textContent = format(input.value); api.dispatch({ type: "set", key, value: Number(input.value) }); });
    on(input, "change", () => api.playSound("click"));
    sliders.set(key, { input, output, format });
    return h("label", { class: "pnd-control" }, h("span", { class: "pnd-control-head" }, h("span", { text: label }), output), input);
  }

  const toggleRefs = new Map();
  function makeToggle(key, label, checked) {
    const input = h("input", { type: "checkbox", "data-control": key, checked });
    on(input, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound("click"); });
    toggleRefs.set(key, input);
    return h("label", { class: "pnd-toggle" }, input, h("span", { text: label }));
  }

  const controlsSection = h("section", { class: "pnd-section" },
    h("h3", { text: "Live Controls" }),
    h("div", { class: "pnd-mode-row" }, fwdBtn, revBtn),
    makeSlider({ key: "forwardVoltageV", label: "Forward voltage V_F", unit: "V", min: 0, max: 0.9, step: 0.05, digits: 2 }),
    makeSlider({ key: "reverseVoltageV", label: "Reverse |V_R|", unit: "V", min: 0, max: 50, step: 5, digits: 0 }),
    h("div", { class: "pnd-nudges" },
      ...[["−2 step", -2], ["−1 step", -1], ["+1 step", 1], ["+2 step", 2]].map(([lbl, mult]) =>
        el("button", {
          type: "button", "data-nudge": String(mult),
          onclick: () => {
            const cur = api.getState();
            const stepVal = cur.biasMode === 1 ? BOUNDS.reverseVoltageV.step : BOUNDS.forwardVoltageV.step;
            api.dispatch({ type: "voltage-adjust", delta: mult * stepVal });
            api.playSound("click");
          }
        }, lbl)
      )
    ),
    h("div", { class: "pnd-toggles" },
      makeToggle("wrongScaleFault", "Wrong meter scale (mA vs µA)", false),
      makeToggle("overcurrentFault", "Overcurrent thermal runaway (fault)", false)
    )
  );

  const tel = new Map();
  const telemetrySection = h("section", { class: "pnd-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "pnd-telemetry" },
      [["volt", "Bias V"], ["curr", "Current I"], ["rd", "Dynamic r_d"], ["dep", "Depletion w"]].map(([k, lbl]) => {
        const strong = h("strong", { text: "—" });
        tel.set(k, strong);
        return h("div", {}, h("span", { text: lbl }), strong);
      })
    )
  );

  root.append(h("div", { class: "pnd-layout" }, bench, h("aside", { class: "pnd-drawer", "aria-label": "Controls and telemetry" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  // Mount ALL 4 canonical Sprint 3 electrical companions
  const initial = api.getState();
  const initD = evaluate(initial);
  const diodeComp = mountDiodeTestRig(compDiodeHost, {
    biasMode: initD.biasMode,
    voltageV: Math.abs(initD.voltageV),
    kneeVoltageV: CONSTANTS.KNEE_VOLTAGE_V.value,
    currentMa: Math.abs(initD.currentMa)
  });
  const voltComp = mountAnalogVoltmeter(compVoltHost, {
    value: Math.abs(initD.voltageV),
    range: initD.isReverse ? 50 : 1.5,
    label: "Diode V"
  });
  const ammComp = mountAnalogAmmeter(compAmmHost, {
    value: initD.isReverse ? Math.abs(initD.currentUa) : initD.currentMa,
    range: initD.isReverse ? 1 : 50,
    unit: initD.isReverse ? "µA" : "mA",
    label: initD.isReverse ? "Leakage µA" : "Current mA"
  });
  const wireComp = mountWireRouter(compWireHost, {
    activeLeads: initD.isReverse ? 2 : 3,
    polarity: initD.isReverse ? "reversed" : "normal",
    label: initD.isReverse ? "Reverse bias leads" : "Forward bias leads"
  });

  // ---- Build 960×560 SVG Bench ----
  const boardSvg = nsEl("svg", {
    viewBox: "0 0 960 560",
    preserveAspectRatio: "xMidYMid meet",
    role: "img",
    "aria-label": "P-N junction diode 960 by 560 bench board"
  });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 })
  );

  // DC Supply Box (upper-left with clear wire routing)
  const supplyTitle = nsText("DC SUPPLY · FWD", { x: 118, y: 118, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const supplyReadout = nsText("+0.70 V", { x: 118, y: 163, fill: "var(--accent-primary)", "font-size": 19, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const supplyPolTop = nsText("+", { x: 175, y: 142, fill: "var(--accent-fault)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const supplyPolBot = nsText("−", { x: 175, y: 246, fill: "var(--accent-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 46, y: 94, width: 144, height: 174, rx: 12, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.2 }),
    nsEl("rect", { x: 56, y: 132, width: 124, height: 48, rx: 6, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.4 }),
    supplyTitle,
    supplyReadout,
    nsEl("circle", { cx: 190, cy: 138, r: 6, fill: "var(--inst-brass)" }),
    nsEl("circle", { cx: 190, cy: 242, r: 6, fill: "var(--inst-brass)" }),
    supplyPolTop,
    supplyPolBot,
    nsText("r_d = dV / dI", { x: 118, y: 214, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );

  // External circuit connecting wires (strictly outside component boxes!)
  const topWireLeft = nsEl("line", { x1: 196, y1: 138, x2: 288, y2: 138, stroke: "var(--accent-primary)", "stroke-width": 2.8 });
  const topWireRight = nsEl("line", { x1: 548, y1: 138, x2: 632, y2: 138, stroke: "var(--accent-primary)", "stroke-width": 2.8 });
  const rightWire = nsEl("line", { x1: 632, y1: 138, x2: 632, y2: 242, stroke: "var(--accent-primary)", "stroke-width": 2.8 });
  const bottomWire = nsEl("line", { x1: 196, y1: 242, x2: 632, y2: 242, stroke: "var(--accent-primary)", "stroke-width": 2.8 });
  boardSvg.append(topWireLeft, topWireRight, rightWire, bottomWire);

  // P-N Junction Crystal Box (x = 288..548, strictly left of loupe rim x = 697!)
  const pRegion = nsEl("rect", { x: 308, y: 100, width: 110, height: 76, rx: 4, fill: "var(--inst-copper)", opacity: "0.28" });
  const nRegion = nsEl("rect", { x: 418, y: 100, width: 110, height: 76, rx: 4, fill: "var(--accent-primary)", opacity: "0.22" });
  const depletionRect = nsEl("rect", { x: 404, y: 98, width: 28, height: 80, fill: "var(--inst-face)", opacity: "0.35", stroke: "var(--inst-face)", "stroke-width": 1.2, "stroke-dasharray": "4 3" });
  const depletionText = nsText("Depletion: 0.30 µm", { x: 418, y: 204, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 288, y: 84, width: 260, height: 108, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.2 }),
    pRegion,
    nRegion,
    depletionRect,
    nsText("P (+)", { x: 342, y: 143, fill: "var(--inst-copper)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("N (−)", { x: 494, y: 143, fill: "var(--accent-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("SILICON P-N JUNCTION", { x: 418, y: 74, fill: "var(--text-muted)", "font-size": 10, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    depletionText,
    // Small diode schematic badge inside bottom wire span
    nsEl("rect", { x: 334, y: 224, width: 168, height: 36, rx: 8, fill: "var(--inst-bezel)", stroke: "var(--border-strong)", "stroke-width": 1.4 })
  );
  const rdBadgeText = nsText("r_d = 6.82 Ω", { x: 418, y: 247, fill: "var(--accent-success)", "font-size": 11.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(rdBadgeText);

  // Wooden instrument base shelf (grounded onto y = 470)
  boardSvg.append(
    nsEl("rect", { x: 46, y: 318, width: 642, height: 152, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsText("DC BIAS CONTROL RAIL (DRAG OR USE ←/→)", { x: 367, y: 344, fill: "var(--text-muted)", "font-size": 10, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 0.9 }),
    nsEl("rect", { x: TRACK_X0, y: TRACK_Y - 5, width: TRACK_X1 - TRACK_X0, height: 10, rx: 5, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.4 })
  );
  const trackMinLbl = nsText("0.00 V", { x: TRACK_X0, y: TRACK_Y + 28, fill: "var(--text-secondary)", "font-size": 10, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const trackMaxLbl = nsText("0.90 V", { x: TRACK_X1, y: TRACK_Y + 28, fill: "var(--text-secondary)", "font-size": 10, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(trackMinLbl, trackMaxLbl);

  const sliderHandle = nsEl("g", {
    "data-interactive-handle": "diode-voltage-slider",
    tabindex: "0",
    role: "slider",
    "aria-label": "Diode bias voltage slider",
    "aria-valuemin": "0",
    "aria-valuemax": "0.9",
    "aria-valuenow": "0.70",
    "aria-orientation": "horizontal",
    style: "cursor: ew-resize;"
  }, [
    nsEl("rect", { x: -24, y: TRACK_Y - 26, width: 48, height: 52, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: TRACK_Y, r: 15, fill: "var(--inst-brass)", stroke: "var(--accent-primary)", "stroke-width": 2.4 }),
    nsEl("circle", { cx: 0, cy: TRACK_Y, r: 5, fill: "var(--bg-app)" })
  ]);
  boardSvg.append(sliderHandle);

  // Live I-V mini plot card (right side below loupe, grounded on wood base y=470)
  const plotCurvePath = nsEl("path", { d: "", fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2.2 });
  const plotDot = nsEl("circle", { cx: 812, cy: 380, r: 5, fill: "var(--accent-amber)", stroke: "var(--bg-app)", "stroke-width": 1.4 });
  boardSvg.append(
    nsEl("rect", { x: 706, y: 274, width: 214, height: 196, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsEl("rect", { x: 720, y: 298, width: 186, height: 146, rx: 6, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.2 }),
    nsText("LIVE I–V CURVE", { x: 813, y: 291, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 0.9 }),
    nsEl("line", { x1: 734, y1: 422, x2: 892, y2: 422, stroke: "var(--border-strong)", "stroke-width": 1 }),
    nsEl("line", { x1: 760, y1: 312, x2: 760, y2: 432, stroke: "var(--border-strong)", "stroke-width": 1 }),
    plotCurvePath,
    plotDot
  );

  // Cream Optical Loupe (r = 115, magnified dual-range ammeter/microammeter readout)
  const loupeClipId = `pnd-loupe-clip-${Math.random().toString(36).slice(2)}`;
  const defs = nsEl("defs");
  const clip = nsEl("clipPath", { id: loupeClipId });
  clip.append(nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.clip }));
  defs.append(clip);
  boardSvg.append(defs);

  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "7.58" });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 })
  );
  const loupeTitle = nsText("MILLIAMMETER (mA)", { x: LOUPE.cx, y: 66, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 1.0, opacity: 0.85 });
  const loupeReadout = nsText("7.58 mA", { x: LOUPE.cx, y: 198, fill: "var(--inst-ink)", "font-size": 16, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const loupeNeedle = nsEl("line", { x1: LOUPE.cx, y1: 162, x2: LOUPE.cx, y2: 118, stroke: "var(--accent-fault)", "stroke-width": 2.4, "stroke-linecap": "round" });
  for (let i = 0; i <= 10; i += 1) {
    const ang = -150 + i * 12;
    const rad = (ang * Math.PI) / 180;
    const r0 = i % 2 === 0 ? 48 : 53;
    const r1 = 62;
    loupeG.append(nsEl("line", {
      x1: (LOUPE.cx + r0 * Math.cos(rad)).toFixed(1),
      y1: (162 + r0 * Math.sin(rad)).toFixed(1),
      x2: (LOUPE.cx + r1 * Math.cos(rad)).toFixed(1),
      y2: (162 + r1 * Math.sin(rad)).toFixed(1),
      stroke: "var(--inst-ink)",
      "stroke-width": i % 2 === 0 ? 2 : 1
    }));
  }
  loupeG.append(
    loupeTitle,
    nsText("×3.0 LOUPE", { x: LOUPE.cx, y: 81, fill: "var(--inst-ink)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.72 }),
    loupeNeedle,
    nsEl("circle", { cx: LOUPE.cx, cy: 162, r: 5.5, fill: "var(--inst-ink)" }),
    loupeReadout
  );
  boardSvg.append(loupeG);

  // Fault badge cleanly below wood base (y = 542)
  const faultBadgeBg = nsEl("rect", { x: 196, y: 523, width: 568, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-fault)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  // HiDPI Canvas 2D Overlay
  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated carrier flow and fault indicators");
  const svgHost = document.createElement("div");
  svgHost.style.cssText = "position:relative;z-index:1;";
  svgHost.append(boardSvg);
  boardHost.append(canvas, svgHost);

  const wireSegments = [
    [196, 138, 288, 138],
    [548, 138, 632, 138],
    [632, 138, 632, 242],
    [632, 242, 504, 242],
    [334, 242, 196, 242]
  ];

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
    const t = (elapsed || 0) / 1000;
    const primary = getCssVar("--accent-primary", "");
    const amber = getCssVar("--accent-amber", "");
    const faultCol = getCssVar("--accent-fault", "");
    const hasRunaway = d.faults.some((f) => f.code === "forward_overcurrent_thermal_runaway");
    const hasScale = d.faults.some((f) => f.code === "wrong_meter_scale_mA_vs_uA");

    // Animated charge-carrier flow dots along external wires ONLY
    const speed = d.isReverse ? 0.08 : Math.min(2.6, 0.12 + Math.log10(1 + Math.max(0, d.currentMa)) * 0.9);
    const dotCol = hasRunaway ? faultCol : (d.isReverse ? amber : primary);
    ctx.fillStyle = dotCol;
    ctx.globalAlpha = d.isReverse ? 0.5 : 0.92;
    const dir = d.isReverse ? -1 : 1;
    for (const [x1, y1, x2, y2] of wireSegments) {
      for (let i = 0; i < 3; i += 1) {
        const raw = (i / 3 + dir * t * speed) % 1;
        const u = raw < 0 ? raw + 1 : raw;
        const x = x1 + (x2 - x1) * u;
        const y = y1 + (y2 - y1) * u;
        ctx.beginPath();
        ctx.arc(x, y, 3.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (hasRunaway) {
      ctx.strokeStyle = faultCol;
      ctx.globalAlpha = 0.45 + 0.45 * Math.sin(t * 9);
      ctx.lineWidth = 3.5;
      ctx.strokeRect(284, 80, 268, 116);
    }
    if (hasScale) {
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

  // Pointer & keyboard control on voltage slider handle
  let dragging = false;
  function clientXToSvgX(clientX) {
    const r = boardSvg.getBoundingClientRect();
    if (!r || r.width <= 0) return TRACK_X0;
    return ((clientX - r.left) / r.width) * 960;
  }
  const applySliderX = (clientX) => {
    const cur = api.getState();
    const key = cur.biasMode === 1 ? "reverseVoltageV" : "forwardVoltageV";
    api.dispatch({ type: "set", key, value: voltageForKnobX(clientXToSvgX(clientX), cur) });
  };
  on(sliderHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.();
    applySliderX(e.clientX);
  });
  on(sliderHandle, "pointermove", (e) => {
    if (!dragging) return;
    applySliderX(e.clientX);
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    api.playSound("click");
  };
  on(sliderHandle, "pointerup", endDrag);
  on(sliderHandle, "pointercancel", endDrag);
  on(sliderHandle, "keydown", (e) => {
    const cur = api.getState();
    const b = cur.biasMode === 1 ? BOUNDS.reverseVoltageV : BOUNDS.forwardVoltageV;
    const key = cur.biasMode === 1 ? "reverseVoltageV" : "forwardVoltageV";
    const step = e.shiftKey ? b.step * 2 : b.step;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "voltage-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "voltage-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key, value: b.min }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key, value: b.max }); }
  });

  // Precompute mini I-V curve path (reverse flat + forward exponential)
  const curvePts = [];
  for (let i = 0; i <= 12; i += 1) {
    const x = 734 + (i / 12) * 26;
    curvePts.push(`${i === 0 ? "M" : "L"} ${x.toFixed(1)} 423`);
  }
  for (let i = 1; i <= 24; i += 1) {
    const vf = (i / 24) * 0.9;
    const x = 760 + (vf / 0.9) * 130;
    const im = evaluate({ biasMode: 0, forwardVoltageV: vf }).currentMa;
    const y = 422 - Math.min(1, im / 50) * 106;
    curvePts.push(`L ${x.toFixed(1)} ${y.toFixed(1)}`);
  }
  plotCurvePath.setAttribute("d", curvePts.join(" "));

  let faultResetCleanup = null;
  function renderFaults(derived) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!derived.faults.length) return;
    for (const fault of derived.faults) {
      faultHost.append(h("div", { class: "pnd-fault", "data-fault": fault.code },
        h("strong", { text: FAULT_TITLES[fault.code] || fault.code.toUpperCase() }),
        h("p", { text: `${fault.message} ${fault.hint}` })
      ));
    }
    const resetBtn = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const onReset = () => { api.dispatch({ type: "resetFaults" }); api.playSound("click"); api.showToast("Faults cleared — safe diode range restored"); };
    resetBtn.addEventListener("click", onReset);
    faultResetCleanup = () => resetBtn.removeEventListener("click", onReset);
    faultHost.append(resetBtn);
  }

  let prevSig = "";
  function render(state, providedDerived) {
    const d = providedDerived || evaluate(state);
    fwdBtn.setAttribute("aria-pressed", d.isReverse ? "false" : "true");
    revBtn.setAttribute("aria-pressed", d.isReverse ? "true" : "false");

    for (const [k, ref] of sliders.entries()) {
      const val = Number(state[k]);
      if (Number.isFinite(val)) { ref.input.value = String(val); ref.output.textContent = ref.format(val); }
    }
    for (const [k, input] of toggleRefs.entries()) input.checked = Boolean(state[k]);

    const kx = knobXFor(state);
    sliderHandle.setAttribute("transform", `translate(${kx.toFixed(2)}, 0)`);
    const b = d.isReverse ? BOUNDS.reverseVoltageV : BOUNDS.forwardVoltageV;
    sliderHandle.setAttribute("aria-valuemin", String(b.min));
    sliderHandle.setAttribute("aria-valuemax", String(b.max));
    sliderHandle.setAttribute("aria-valuenow", d.isReverse ? String(state.reverseVoltageV) : Number(state.forwardVoltageV).toFixed(2));
    trackMinLbl.textContent = d.isReverse ? "0 V" : "0.00 V";
    trackMaxLbl.textContent = d.isReverse ? "50 V" : "0.90 V";

    // Supply polarities & readout
    supplyTitle.textContent = d.isReverse ? "DC SUPPLY · REV" : "DC SUPPLY · FWD";
    supplyReadout.textContent = d.isReverse ? `−${state.reverseVoltageV.toFixed(0)} V` : `+${Number(state.forwardVoltageV).toFixed(2)} V`;
    supplyReadout.setAttribute("fill", d.overcurrentActive ? "var(--accent-fault)" : (d.isReverse ? "var(--accent-amber)" : "var(--accent-primary)"));
    supplyPolTop.textContent = d.isReverse ? "−" : "+";
    supplyPolBot.textContent = d.isReverse ? "+" : "−";

    // Dynamic depletion width
    const depPx = Math.max(12, Math.min(92, 16 + d.depletionUm * 20));
    depletionRect.setAttribute("x", (418 - depPx / 2).toFixed(1));
    depletionRect.setAttribute("width", depPx.toFixed(1));
    depletionText.textContent = `Depletion: ${d.depletionUm.toFixed(2)} µm`;

    rdBadgeText.textContent = d.isReverse ? `r_d ≈ ${(d.dynamicResistanceOhm / 1e6).toFixed(2)} MΩ` : `r_d = ${d.dynamicResistanceOhm.toFixed(2)} Ω`;
    rdBadgeText.setAttribute("fill", d.overcurrentActive ? "var(--accent-fault)" : (d.isReverse ? "var(--accent-amber)" : "var(--accent-success)"));

    const wireCol = d.overcurrentActive ? "var(--accent-fault)" : (d.isReverse ? "var(--accent-amber)" : "var(--accent-primary)");
    for (const w of [topWireLeft, topWireRight, rightWire, bottomWire]) w.setAttribute("stroke", wireCol);

    // Mini I-V dot
    if (d.isReverse) {
      plotDot.setAttribute("cx", (760 - (state.reverseVoltageV / 50) * 26).toFixed(1));
      plotDot.setAttribute("cy", "423");
    } else {
      plotDot.setAttribute("cx", (760 + (state.forwardVoltageV / 0.9) * 130).toFixed(1));
      plotDot.setAttribute("cy", (422 - Math.min(1, d.currentMa / 50) * 106).toFixed(1));
    }

    // Loupe readout & needle
    const ratio = d.isReverse ? Math.min(1, Math.abs(d.currentUa) / 0.05) : Math.min(1, d.currentMa / 50);
    const needleAng = (-150 + ratio * 120) * (Math.PI / 180);
    loupeNeedle.setAttribute("x2", (LOUPE.cx + 44 * Math.cos(needleAng)).toFixed(1));
    loupeNeedle.setAttribute("y2", (162 + 44 * Math.sin(needleAng)).toFixed(1));
    loupeTitle.textContent = d.wrongScaleActive
      ? (d.isReverse ? "WRONG: mA SCALE" : "WRONG: µA SCALE")
      : (d.isReverse ? "MICROAMMETER (µA)" : "MILLIAMMETER (mA)");
    loupeReadout.textContent = d.displayedCurrentLabel;
    loupeG.setAttribute("data-loupe-value", d.isReverse ? Math.abs(d.currentUa).toFixed(3) : d.currentMa.toFixed(2));

    if (d.faults.length) {
      const f = d.faults[0];
      const stroke = f.code === "forward_overcurrent_thermal_runaway" ? "var(--accent-fault)" : "var(--accent-amber)";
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

    // Mirror all 4 Sprint 3 companions 1:1
    diodeComp.render({
      biasMode: d.biasMode,
      voltageV: Math.abs(d.voltageV),
      kneeVoltageV: CONSTANTS.KNEE_VOLTAGE_V.value,
      currentMa: Math.abs(d.currentMa)
    });
    voltComp.render({ value: Math.abs(d.voltageV), range: d.isReverse ? 50 : 1.5, label: "Diode V" });
    ammComp.render({
      value: d.isReverse ? Math.abs(d.currentUa) : d.currentMa,
      range: d.isReverse ? 1 : 50,
      unit: d.isReverse ? "µA" : "mA",
      label: d.isReverse ? "Leakage µA" : "Current mA"
    });
    wireComp.render({
      activeLeads: d.isReverse ? 2 : 3,
      polarity: d.isReverse ? "reversed" : "normal",
      label: d.isReverse ? "Reverse bias leads" : "Forward bias leads"
    });

    tel.get("volt").textContent = `${d.voltageV >= 0 ? "+" : ""}${d.voltageV.toFixed(2)} V`;
    tel.get("curr").textContent = d.displayedCurrentLabel;
    tel.get("rd").textContent = d.isReverse ? `${(d.dynamicResistanceOhm / 1e6).toFixed(2)} MΩ` : `${d.dynamicResistanceOhm.toFixed(2)} Ω`;
    tel.get("dep").textContent = `${d.depletionUm.toFixed(2)} µm`;
    statusEl.textContent = d.isReverse
      ? `REVERSE BIAS · I = ${d.currentUa.toFixed(3)} µA`
      : `FORWARD BIAS · I = ${d.currentMa.toFixed(2)} mA`;

    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) {
      advisoryHost.append(h("p", { class: "pnd-advisory", text: msg }));
    }
  }

  render(initial, initD);

  return {
    render,
    resize() {
      diodeComp.resize?.();
      voltComp.resize?.();
      ammComp.resize?.();
      wireComp.resize?.();
      try { canvasLifecycle.resize(); } catch (_) { /* ignore */ }
    },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [node, type, fn] of listeners.splice(0)) {
        try { node.removeEventListener(type, fn); } catch (_) { /* ignore */ }
      }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      diodeComp.destroy?.();
      voltComp.destroy?.();
      ammComp.destroy?.();
      wireComp.destroy?.();
      style.remove();
      root.remove();
    }
  };
}
