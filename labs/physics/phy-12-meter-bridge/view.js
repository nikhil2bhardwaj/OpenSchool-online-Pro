import {
  svgRoot, rect, line, circle, path, text, group,
  instrumentTitle
} from "../../../instruments/instrument_utils.js";
import {
  mountMeterBridge, mountCenterZeroGalvanometer, mountResistanceBox,
  mountBatteryEliminator, mountPlugKey, mountWireRouter
} from "../../../instruments/electrical/instruments.js";
import { mountScrewGauge } from "../../../instruments/mechanics/instruments.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";
import { evaluate, CONSTANTS } from "./sim.js";

function getCssVar(name, fallback) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback || "";
  } catch {
    return fallback || "";
  }
}

const FAULT_TITLES = {
  reversed_emf_polarity: "REVERSED EMF POLARITY",
  key_open_no_current: "PLUG KEY OPEN",
  loose_copper_strip_contact: "LOOSE COPPER STRIP CONTACT",
  jockey_scraped_wire_heating: "JOCKEY SCRAPED WIRE",
  galvanometer_pegged_one_side: "GALVANOMETER PEGGED"
};

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "checked") node.checked = Boolean(value);
    else if (key === "value") node.value = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function resistanceDigits(value) {
  const tenthsTotal = Math.max(0, Math.round(Number(value) * 10));
  return {
    hundreds: Math.floor(tenthsTotal / 1000) % 10,
    tens: Math.floor(tenthsTotal / 100) % 10,
    units: Math.floor(tenthsTotal / 10) % 10,
    tenths: tenthsTotal % 10
  };
}

export function primerDiagram() {
  const root = svgRoot("0 0 720 320", "Meter bridge schematic: known resistance R, unknown resistance X, galvanometer G, 100 cm wire with jockey at length l, and battery with plug key.", "primer-diagram");
  const ticks = Array.from({ length: 21 }, (_, index) => {
    const x = 80 + index * 28;
    const major = index % 5 === 0;
    return line(x, 196, x, major ? 206 : 202, { stroke: "var(--inst-face)", "stroke-width": major ? 1.6 : 0.9 });
  });
  root.append(
    text("METRE BRIDGE — BALANCE CONDITION", 24, 28, { fill: "var(--text-primary)", "font-size": 16, "font-weight": 650 }),
    text("R / X = l / (100 − l)", 694, 28, { fill: "var(--accent-primary)", "font-size": 15, "font-family": "var(--font-mono)", "text-anchor": "end" }),
    rect(120, 58, 130, 50, { rx: 8, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    text("R (known)", 185, 88, { fill: "var(--inst-ink)", "font-size": 15, "font-weight": 700, "text-anchor": "middle" }),
    rect(470, 58, 130, 50, { rx: 8, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    text("X (unknown)", 535, 88, { fill: "var(--inst-ink)", "font-size": 15, "font-weight": 700, "text-anchor": "middle" }),
    line(80, 83, 120, 83, { stroke: "var(--inst-copper)", "stroke-width": 3 }),
    line(250, 83, 470, 83, { stroke: "var(--inst-copper)", "stroke-width": 3 }),
    line(600, 83, 640, 83, { stroke: "var(--inst-copper)", "stroke-width": 3 }),
    line(80, 83, 80, 196, { stroke: "var(--inst-copper)", "stroke-width": 3 }),
    line(640, 83, 640, 196, { stroke: "var(--inst-copper)", "stroke-width": 3 }),
    circle(360, 83, 4, { fill: "var(--inst-copper)" }),
    line(360, 83, 360, 122, { stroke: "var(--text-secondary)", "stroke-width": 2 }),
    circle(360, 148, 26, { fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
    text("G", 360, 156, { fill: "var(--inst-ink)", "font-size": 23, "font-weight": 700, "text-anchor": "middle" }),
    line(80, 196, 640, 196, { stroke: "var(--inst-copper)", "stroke-width": 4 }),
    ...ticks,
    ...[0, 25, 50, 75, 100].map((label, index) => text(String(label), 80 + index * 140, 222, {
      fill: "var(--text-secondary)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle"
    })),
    line(360, 122, 360, 168, { stroke: "var(--accent-amber)", "stroke-width": 2 }),
    rect(350, 166, 20, 30, { rx: 4, fill: "var(--inst-bezel)", stroke: "var(--accent-amber)", "stroke-width": 2 }),
    line(80, 240, 360, 240, { stroke: "var(--accent-primary)", "stroke-width": 1.6 }),
    line(360, 240, 640, 240, { stroke: "var(--accent-amber)", "stroke-width": 1.6 }),
    line(80, 234, 80, 246, { stroke: "var(--accent-primary)", "stroke-width": 1.6 }),
    line(360, 234, 360, 246, { stroke: "var(--accent-primary)", "stroke-width": 1.6 }),
    line(640, 234, 640, 246, { stroke: "var(--accent-amber)", "stroke-width": 1.6 }),
    text("l (cm)", 220, 262, { fill: "var(--accent-primary)", "font-size": 14, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    text("100 − l (cm)", 500, 262, { fill: "var(--accent-amber)", "font-size": 14, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    line(80, 196, 80, 284, { stroke: "var(--accent-positive)", "stroke-width": 2.4 }),
    line(640, 196, 640, 284, { stroke: "var(--accent-negative)", "stroke-width": 2.4 }),
    line(80, 284, 640, 284, { stroke: "var(--text-secondary)", "stroke-width": 2.4 }),
    circle(420, 284, 5, { fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
    circle(460, 284, 5, { fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
    line(420, 284, 452, 264, { stroke: "var(--inst-brass)", "stroke-width": 4, "stroke-linecap": "round" }),
    text("2 V DC battery", 330, 310, { fill: "var(--text-secondary)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    text("plug key", 470, 310, { fill: "var(--text-secondary)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  return root;
}

const STYLE_TEXT = `
.mb-lab { display: grid; gap: 14px; min-width: 0; }
.mb-layout { display: grid; grid-template-columns: minmax(0, 1fr) 356px; gap: 16px; align-items: start; }
.mb-bench { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); overflow: hidden; min-width: 0; }
.mb-bench-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--border-subtle); flex-wrap: wrap; }
.mb-tabs { display: flex; gap: 6px; flex-wrap: wrap; }
.mb-tab { min-height: 34px; padding: 5px 12px; font-size: 12px; color: var(--text-secondary); }
.mb-tab.active { background: var(--accent-primary); border-color: var(--accent-primary); color: #0B0F14; font-weight: 700; }
.mb-bench-hint { font-size: 11px; color: var(--text-muted); font-family: var(--font-mono); }
.mb-stage { padding: 10px 12px 12px; background-color: var(--bg-bench); background-image: var(--bench-bg-image); background-size: var(--bench-bg-size); display: grid; gap: 8px; min-width: 0; }
.mb-instrument { min-width: 0; display: flex; align-items: center; justify-content: center; }
.mb-instrument > div { width: 100%; min-width: 0; }
.mb-instrument .instrument-svg { width: 100%; height: auto; display: block; }
.mb-bridge-main .instrument-svg { width: 100%; max-height: none; }
.mb-bench-top { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr); gap: 8px; align-items: center; min-width: 0; }
.mb-row-2 { display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; min-width: 0; }
.mb-row-2 .instrument-svg { max-height: 150px; }
.mb-row-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; min-width: 0; }
.mb-row-3 .instrument-svg { max-height: 168px; }
.mb-screw-stage .instrument-svg { max-height: 300px; }
.mb-panel-note { margin: 0; padding: 0 4px; color: var(--text-secondary); font-size: 12px; line-height: 1.5; }
.mb-drawer { display: grid; gap: 12px; min-width: 0; }
.mb-section { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); padding: 10px; display: grid; gap: 6px; min-width: 0; }
.mb-section h3 { margin: 0; font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--text-secondary); }
.mb-control { display: grid; gap: 4px; min-width: 0; }
.mb-control-head { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; color: var(--text-secondary); }
.mb-control-head output { color: var(--accent-primary); font-family: var(--font-mono); white-space: nowrap; }
.mb-control input[type="range"] { margin: 0; }
.mb-nudges { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.mb-nudges button { min-height: 34px; padding: 4px 6px; font: 12px var(--font-mono); }
.mb-toggles { display: grid; gap: 8px; }
.mb-toggle { display: flex; align-items: center; gap: 9px; font-size: 13px; color: var(--text-secondary); cursor: pointer; }
.mb-toggle input { width: 17px; height: 17px; accent-color: var(--accent-primary); flex: none; }
.mb-status { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 10px 12px; border-radius: var(--radius-md); border: 1px solid var(--border-subtle); font: 12px var(--font-mono); color: var(--text-secondary); background: var(--bg-bench); }
.mb-status.good { border-color: var(--accent-success); color: var(--accent-success); }
.mb-status.warn { border-color: var(--accent-amber); color: var(--accent-amber); }
.mb-status.fault { border-color: var(--accent-fault); color: var(--accent-fault); }
.mb-telemetry { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
.mb-telemetry div { padding: 8px 10px; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); background: var(--bg-bench); min-width: 0; }
.mb-telemetry span { display: block; font-size: 10.5px; letter-spacing: .02em; color: var(--text-muted); }
.mb-telemetry strong { display: block; font: 600 14px var(--font-mono); color: var(--text-primary); overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.mb-faults { display: grid; gap: 8px; }
.mb-fault { border: 1px solid var(--accent-fault); border-radius: var(--radius-md); padding: 10px 12px; background: rgba(244, 63, 94, .08); font-size: 12px; color: var(--text-primary); }
.mb-fault.warning { border-color: var(--accent-amber); background: rgba(245, 158, 11, .08); }
.mb-fault strong { display: block; color: var(--accent-fault); font-size: 11px; letter-spacing: .05em; }
.mb-fault.warning strong { color: var(--accent-amber); }
.mb-fault p { margin: 4px 0 0; color: var(--text-secondary); line-height: 1.45; }
.mb-advisory { margin: 0; font-size: 12px; color: var(--accent-amber); line-height: 1.45; }
.mb-help { margin: 0; font-size: 12px; color: var(--text-muted); line-height: 1.45; }
.mb-board { position: relative; width: 100%; aspect-ratio: 960 / 560; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); overflow: hidden; background: var(--bg-bench); }
.mb-board .instrument-svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
@media (max-width: 1000px) {
  .mb-layout { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 600px) {
  .mb-bench-top { grid-template-columns: minmax(0, 1fr); }
  .mb-row-2 { grid-template-columns: minmax(0, 1fr); }
  .mb-row-3 { grid-template-columns: repeat(1, minmax(0, 1fr)); }
  .mb-bridge-main .instrument-svg { max-height: none; }
  .mb-row-2 .instrument-svg { max-height: 190px; }
  .mb-row-3 .instrument-svg { max-height: 176px; }
  .mb-stage { padding: 8px; }
  .mb-telemetry { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`;

export function mount(container, api) {
  const root = h("div", { class: "mb-lab" });
  const style = h("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const bridgeHost = h("div", { class: "mb-instrument mb-bridge-main" });
  const galvoHost = h("div", { class: "mb-instrument" });
  const boxHost = h("div", { class: "mb-instrument" });
  const batteryHost = h("div", { class: "mb-instrument" });
  const plugKeyHost = h("div", { class: "mb-instrument" });
  const wireHost = h("div", { class: "mb-instrument" });
  const screwHost = h("div", { class: "mb-instrument" });

  const boardHost = h("div", { class: "mb-board", "data-bench-board": "meter-bridge" });
  const benchPanel = h("div", { class: "mb-stage", "data-bench-panel": "bridge" },
    boardHost,
    h("div", { class: "mb-bench-top" },
      bridgeHost,
      h("div", { class: "mb-row-2" }, galvoHost, boxHost)
    ),
    h("div", { class: "mb-row-3" }, batteryHost, plugKeyHost, wireHost)
  );
  const screwPanel = h("div", { class: "mb-stage mb-screw-stage", "data-bench-panel": "screw", hidden: true },
    screwHost,
    h("p", { class: "mb-panel-note", text: "Screw gauge: pitch 0.5 mm, 50 circular divisions, least count 0.01 mm. Corrected diameter d = pitch-scale reading + circular-scale reading − signed zero error." })
  );

  const tabBridge = h("button", { type: "button", class: "mb-tab active", "data-bench-tab": "bridge", text: "Bridge circuit" });
  const tabScrew = h("button", { type: "button", class: "mb-tab", "data-bench-tab": "screw", text: "Wire diameter (screw gauge)" });
  const bench = h("section", { class: "mb-bench", "aria-label": "Meter bridge apparatus" },
    h("div", { class: "mb-bench-head" },
      h("div", { class: "mb-tabs", role: "tablist", "aria-label": "Bench apparatus view" }, tabBridge, tabScrew),
      h("span", { class: "mb-bench-hint", text: "Lift the jockey before moving it" })
    ),
    benchPanel,
    screwPanel
  );

  const statusEl = h("div", { class: "mb-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "mb-faults", role: "alert" });
  const advisoryHost = h("div");

  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", {
      type: "range", min, max, step, value: 0,
      "aria-label": label, "data-control": key
    });
    const format = (value) => `${Number(value).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    const control = h("label", { class: "mb-control" },
      h("span", { class: "mb-control-head" }, h("span", { text: label }), output),
      input
    );
    input.addEventListener("input", () => {
      output.textContent = format(input.value);
      api.dispatch({ type: "set", key, value: Number(input.value) });
    });
    input.addEventListener("change", () => api.playSound("click"));
    sliders.set(key, { input, output, format });
    return control;
  }

  function makeToggle(key, label, checked) {
    const input = h("input", { type: "checkbox", "data-control": key, checked });
    const wrapper = h("label", { class: "mb-toggle" }, input, h("span", { text: label }));
    input.addEventListener("change", () => {
      api.dispatch({ type: "toggle", key });
      api.playSound("click");
    });
    return { wrapper, input };
  }

  const toggleRefs = new Map();
  function registerToggle(toggle) {
    toggleRefs.set(toggle.input.dataset.control, toggle.input);
    return toggle.wrapper;
  }

  const liveSection = h("section", { class: "mb-section" },
    h("h3", { text: "Live Controls" }),
    makeSlider({ key: "knownResistance", label: "Known resistance R", unit: "Ω", min: 2, max: 50, step: 0.1, digits: 1 }),
    makeSlider({ key: "balanceLength", label: "Jockey length l", unit: "cm", min: 0, max: 100, step: 0.1, digits: 1 }),
    h("div", { class: "mb-nudges" },
      ...[["−1.0", -1], ["−0.1", -0.1], ["+0.1", 0.1], ["+1.0", 1]].map(([label, delta]) =>
        h("button", {
          type: "button", "data-nudge": delta,
          "aria-label": `Move jockey ${label} cm`,
          onclick: () => { api.dispatch({ type: "jockey-adjust", delta }); api.playSound("click"); }
        }, `${label} cm`)
      )
    )
  );

  const telemetryItems = [
    ["deflection", "Deflection"],
    ["X", "X from current l"],
    ["diameter", "Wire diameter d"],
    ["rho", "Specific resistance ρ"]
  ];
  const telemetryRefs = new Map();
  const telemetry = h("div", { class: "mb-telemetry" },
    telemetryItems.map(([key, label]) => {
      const valueEl = h("strong", { text: "—" });
      telemetryRefs.set(key, valueEl);
      return h("div", {}, h("span", { text: label }), valueEl);
    })
  );
  liveSection.append(telemetry);

  const gaugeSection = h("section", { class: "mb-section" },
    h("h3", { text: "Wire Diameter — Screw Gauge" }),
    makeSlider({ key: "wireLengthCm", label: "Wire coil length L", unit: "cm", min: 50, max: 150, step: 0.1, digits: 1 }),
    makeSlider({ key: "pitchReading", label: "Pitch-scale divisions (0.5 mm)", unit: "div", min: 0, max: 20, step: 1, digits: 0 }),
    makeSlider({ key: "circularDivision", label: "Circular-scale division", unit: "div", min: 0, max: 49, step: 1, digits: 0 }),
    makeSlider({ key: "zeroErrorMm", label: "Signed zero error", unit: "mm", min: -0.03, max: 0.03, step: 0.01, digits: 2 }),
    h("p", { class: "mb-help", text: "LC = pitch / 50 = 0.01 mm. Corrected d = pitch reading + circular reading − signed zero error." })
  );

  const faultSection = h("section", { class: "mb-section" },
    h("h3", { text: "Circuit Checks & Faults" }),
    h("div", { class: "mb-toggles" },
      registerToggle(makeToggle("keyClosed", "Plug key closed", true)),
      registerToggle(makeToggle("polarityReversed", "Reversed battery polarity", false)),
      registerToggle(makeToggle("looseContact", "Loose copper strip contact", false)),
      registerToggle(makeToggle("jockeyScraped", "Jockey scraped / wire heating", false))
    )
  );

  gaugeSection.hidden = true;
  const drawer = h("aside", { class: "mb-drawer", "aria-label": "Controls and telemetry" },
    statusEl, faultHost, advisoryHost, liveSection, gaugeSection, faultSection
  );
  root.append(h("div", { class: "mb-layout" }, bench, drawer));

  const initial = api.getState();
  const meterBridge = mountMeterBridge(bridgeHost, {
    knownResistance: initial.knownResistance,
    unknownResistance: initial.trueUnknownResistance,
    balanceLength: initial.balanceLength,
    showSolution: false
  });
  const galvo = mountCenterZeroGalvanometer(galvoHost, { range: CONSTANTS.GALVANOMETER_RANGE_DIV.value, value: 0 });
  const resistanceBox = mountResistanceBox(boxHost, resistanceDigits(initial.knownResistance));
  const battery = mountBatteryEliminator(batteryHost, { voltage: 2, on: true, reversed: false });
  const plugKey = mountPlugKey(plugKeyHost, { closed: true });
  const wireRouter = mountWireRouter(wireHost, { sag: 35, polarity: true });
  const screwGauge = mountScrewGauge(screwHost, {
    pitchReading: initial.pitchReading,
    circularDivision: initial.circularDivision,
    zeroError: initial.zeroErrorMm
  });
  screwHost.querySelectorAll("[data-interactive-handle]").forEach((el) => el.removeAttribute("data-interactive-handle"));
  screwHost.querySelectorAll("[data-loupe]").forEach((el) => el.removeAttribute("data-loupe"));
  const instruments = [meterBridge, galvo, resistanceBox, battery, plugKey, wireRouter, screwGauge];

  // ---- Integrated 960x560 bench board ----
  const SVG_NS = "http://www.w3.org/2000/svg";
  const boardSvg = document.createElementNS(SVG_NS, "svg");
  boardSvg.setAttribute("viewBox", "0 0 960 560");
  boardSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  boardSvg.setAttribute("class", "instrument-svg");
  boardSvg.setAttribute("role", "img");
  boardSvg.setAttribute("aria-label", "Meter bridge 960 by 560 bench board");

  // wooden base board
  const wood = document.createElementNS(SVG_NS, "rect");
  wood.setAttribute("x", "60"); wood.setAttribute("y", "200");
  wood.setAttribute("width", "840"); wood.setAttribute("height", "120");
  wood.setAttribute("rx", "8");
  wood.setAttribute("fill", "var(--inst-wood)"); wood.setAttribute("stroke", "var(--inst-bezel)"); wood.setAttribute("stroke-width", "2");
  boardSvg.append(wood);

  // title
  const title = document.createElementNS(SVG_NS, "text");
  title.setAttribute("x", "480"); title.setAttribute("y", "40");
  title.setAttribute("fill", "var(--text-primary)"); title.setAttribute("font-size", "16");
  title.setAttribute("font-weight", "650"); title.setAttribute("text-anchor", "middle");
  title.textContent = "METER BRIDGE BENCH BOARD";
  boardSvg.append(title);

  // wire scale
  const wireY = 260;
  const wireX0 = 120, wireX1 = 840;
  function wireX(cm) { return wireX0 + (wireX1 - wireX0) * (cm / 100); }
  const wireLine = document.createElementNS(SVG_NS, "line");
  wireLine.setAttribute("x1", wireX0); wireLine.setAttribute("y1", wireY);
  wireLine.setAttribute("x2", wireX1); wireLine.setAttribute("y2", wireY);
  wireLine.setAttribute("stroke", "var(--inst-copper)"); wireLine.setAttribute("stroke-width", "5");
  boardSvg.append(wireLine);
  for (let i = 0; i <= 100; i += 5) {
    const t = document.createElementNS(SVG_NS, "line");
    t.setAttribute("x1", wireX(i)); t.setAttribute("y1", wireY + (i % 10 === 0 ? 0 : 4));
    t.setAttribute("x2", wireX(i)); t.setAttribute("y2", wireY + (i % 10 === 0 ? 16 : 10));
    t.setAttribute("stroke", "var(--inst-face)"); t.setAttribute("stroke-width", i % 10 === 0 ? "1.6" : "0.9");
    boardSvg.append(t);
    if (i % 10 === 0) {
      const lbl = document.createElementNS(SVG_NS, "text");
      const lx = i === 0 ? wireX(i) + 12 : (i === 100 ? wireX(i) - 14 : wireX(i));
      lbl.setAttribute("x", lx); lbl.setAttribute("y", wireY + 32);
      lbl.setAttribute("fill", "var(--inst-face)"); lbl.setAttribute("font-size", "11");
      lbl.setAttribute("font-family", "var(--font-mono)"); lbl.setAttribute("text-anchor", "middle");
      lbl.textContent = String(i);
      boardSvg.append(lbl);
    }
  }

  // copper strips / terminals
  // left end terminal
  const leftTerm = document.createElementNS(SVG_NS, "rect");
  leftTerm.setAttribute("x", "95"); leftTerm.setAttribute("y", "230");
  leftTerm.setAttribute("width", "25"); leftTerm.setAttribute("height", "60");
  leftTerm.setAttribute("fill", "var(--inst-brass)"); leftTerm.setAttribute("stroke", "var(--inst-bezel)"); leftTerm.setAttribute("stroke-width", "1.5");
  boardSvg.append(leftTerm);
  // right end terminal
  const rightTerm = document.createElementNS(SVG_NS, "rect");
  rightTerm.setAttribute("x", "840"); rightTerm.setAttribute("y", "230");
  rightTerm.setAttribute("width", "25"); rightTerm.setAttribute("height", "60");
  rightTerm.setAttribute("fill", "var(--inst-brass)"); rightTerm.setAttribute("stroke", "var(--inst-bezel)"); rightTerm.setAttribute("stroke-width", "1.5");
  boardSvg.append(rightTerm);
  // center terminal (galvanometer junction)
  const centerTerm = document.createElementNS(SVG_NS, "rect");
  centerTerm.setAttribute("x", "468"); centerTerm.setAttribute("y", "230");
  centerTerm.setAttribute("width", "24"); centerTerm.setAttribute("height", "60");
  centerTerm.setAttribute("fill", "var(--inst-brass)"); centerTerm.setAttribute("stroke", "var(--inst-bezel)"); centerTerm.setAttribute("stroke-width", "1.5");
  boardSvg.append(centerTerm);

  // R and X gap labels
  const rLabel = document.createElementNS(SVG_NS, "text");
  rLabel.setAttribute("x", "290"); rLabel.setAttribute("y", "210");
  rLabel.setAttribute("fill", "var(--inst-face)"); rLabel.setAttribute("font-size", "13"); rLabel.setAttribute("font-family", "var(--font-mono)"); rLabel.setAttribute("text-anchor", "middle");
  rLabel.textContent = "R (left gap)";
  boardSvg.append(rLabel);
  const xLabel = document.createElementNS(SVG_NS, "text");
  xLabel.setAttribute("x", "660"); xLabel.setAttribute("y", "210");
  xLabel.setAttribute("fill", "var(--inst-face)"); xLabel.setAttribute("font-size", "13"); xLabel.setAttribute("font-family", "var(--font-mono)"); xLabel.setAttribute("text-anchor", "middle");
  xLabel.textContent = "X (right gap)";
  boardSvg.append(xLabel);

  // galvanometer chassis G at top center (r=48 gives clean room for -30..30 numerals)
  const gCx = 480, gCy = 110;
  const gCircle = document.createElementNS(SVG_NS, "circle");
  gCircle.setAttribute("cx", gCx); gCircle.setAttribute("cy", gCy); gCircle.setAttribute("r", "48");
  gCircle.setAttribute("fill", "var(--inst-face)"); gCircle.setAttribute("stroke", "var(--inst-bezel)"); gCircle.setAttribute("stroke-width", "3");
  boardSvg.append(gCircle);
  // arc markings -30..+30 spread cleanly across 150° arc
  for (let d = -30; d <= 30; d += 5) {
    const ang = (d / 30) * (Math.PI * 5 / 12) - Math.PI / 2;
    const r1 = 42, r2 = d % 10 === 0 ? 33 : 37;
    const tick = document.createElementNS(SVG_NS, "line");
    tick.setAttribute("x1", gCx + Math.cos(ang) * r2); tick.setAttribute("y1", gCy + Math.sin(ang) * r2);
    tick.setAttribute("x2", gCx + Math.cos(ang) * r1); tick.setAttribute("y2", gCy + Math.sin(ang) * r1);
    tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", d % 10 === 0 ? "1.4" : "0.8");
    boardSvg.append(tick);
    if (d % 10 === 0) {
      const lbl = document.createElementNS(SVG_NS, "text");
      lbl.setAttribute("x", gCx + Math.cos(ang) * 24); lbl.setAttribute("y", gCy + Math.sin(ang) * 24 + 3);
      lbl.setAttribute("fill", "var(--inst-ink)"); lbl.setAttribute("font-size", "8.5");
      lbl.setAttribute("font-family", "var(--font-mono)"); lbl.setAttribute("text-anchor", "middle");
      lbl.textContent = String(d);
      boardSvg.append(lbl);
    }
  }
  const gLabel = document.createElementNS(SVG_NS, "text");
  gLabel.setAttribute("x", gCx - 12); gLabel.setAttribute("y", gCy + 64);
  gLabel.setAttribute("fill", "var(--text-secondary)"); gLabel.setAttribute("font-size", "11");
  gLabel.setAttribute("font-family", "var(--font-mono)"); gLabel.setAttribute("text-anchor", "end");
  gLabel.textContent = "G (centre-zero)";
  boardSvg.append(gLabel);

  // battery + key icons (top left)
  const batt = document.createElementNS(SVG_NS, "rect");
  batt.setAttribute("x", "120"); batt.setAttribute("y", "60");
  batt.setAttribute("width", "60"); batt.setAttribute("height", "30");
  batt.setAttribute("rx", "4"); batt.setAttribute("fill", "var(--inst-bezel)"); batt.setAttribute("stroke", "var(--inst-brass)"); batt.setAttribute("stroke-width", "2");
  boardSvg.append(batt);
  const battLbl = document.createElementNS(SVG_NS, "text");
  battLbl.setAttribute("x", "150"); battLbl.setAttribute("y", "80");
  battLbl.setAttribute("fill", "var(--inst-face)"); battLbl.setAttribute("font-size", "11"); battLbl.setAttribute("font-family", "var(--font-mono)"); battLbl.setAttribute("text-anchor", "middle");
  battLbl.textContent = "2V";
  boardSvg.append(battLbl);
  const keyRect = document.createElementNS(SVG_NS, "rect");
  keyRect.setAttribute("x", "760"); keyRect.setAttribute("y", "60");
  keyRect.setAttribute("width", "60"); keyRect.setAttribute("height", "30");
  keyRect.setAttribute("rx", "4"); keyRect.setAttribute("fill", "var(--inst-bezel)"); keyRect.setAttribute("stroke", "var(--inst-brass)"); keyRect.setAttribute("stroke-width", "2");
  boardSvg.append(keyRect);
  const keyLbl = document.createElementNS(SVG_NS, "text");
  keyLbl.setAttribute("x", "790"); keyLbl.setAttribute("y", "80");
  keyLbl.setAttribute("fill", "var(--inst-face)"); keyLbl.setAttribute("font-size", "11"); keyLbl.setAttribute("font-family", "var(--font-mono)"); keyLbl.setAttribute("text-anchor", "middle");
  keyLbl.textContent = "K";
  boardSvg.append(keyLbl);

  // Bézier cable paths
  const mkPath = (d, stroke, width) => {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", stroke);
    p.setAttribute("stroke-width", width);
    p.setAttribute("stroke-linecap", "round");
    return p;
  };
  // battery -> key (top)
  const cableTop = mkPath("M 180 75 C 400 40, 560 40, 760 75", "var(--accent-positive)", "2.4");
  boardSvg.append(cableTop);
  // battery -> left end terminal
  const cableLeft = mkPath("M 120 90 C 90 160, 90 200, 107 230", "var(--accent-positive)", "2.4");
  boardSvg.append(cableLeft);
  // key -> right end terminal
  const cableRight = mkPath("M 820 90 C 850 160, 850 200, 852 230", "var(--accent-negative)", "2.4");
  boardSvg.append(cableRight);
  // center terminal -> galvanometer
  const cableG = mkPath("M 480 230 C 480 180, 480 160, 480 152", "var(--text-secondary)", "2");
  boardSvg.append(cableG);
  // galvanometer -> jockey (dynamic)
  const cableJockey = mkPath("M 480 152 C 480 200, 480 230, 480 260", "var(--accent-amber)", "2");
  boardSvg.append(cableJockey);

  // jockey handle
  const jockeyG = document.createElementNS(SVG_NS, "g");
  jockeyG.setAttribute("data-interactive-handle", "");
  jockeyG.setAttribute("tabindex", "0");
  jockeyG.setAttribute("role", "slider");
  jockeyG.setAttribute("aria-label", "Jockey balancing length");
  jockeyG.setAttribute("aria-valuemin", "0");
  jockeyG.setAttribute("aria-valuemax", "100");
  jockeyG.style.cursor = "grab";
  const jockeyRect = document.createElementNS(SVG_NS, "rect");
  jockeyRect.setAttribute("x", "-14"); jockeyRect.setAttribute("y", "-35");
  jockeyRect.setAttribute("width", "28"); jockeyRect.setAttribute("height", "70");
  jockeyRect.setAttribute("rx", "6");
  jockeyRect.setAttribute("fill", "var(--inst-bezel)"); jockeyRect.setAttribute("stroke", "var(--inst-brass)");
  jockeyRect.setAttribute("stroke-width", "2");
  jockeyG.append(jockeyRect);
  const jockeyLine = document.createElementNS(SVG_NS, "line");
  jockeyLine.setAttribute("x1", "0"); jockeyLine.setAttribute("y1", "-35");
  jockeyLine.setAttribute("x2", "0"); jockeyLine.setAttribute("y2", "0");
  jockeyLine.setAttribute("stroke", "var(--accent-amber)"); jockeyLine.setAttribute("stroke-width", "4");
  jockeyG.append(jockeyLine);
  const jockeyDot = document.createElementNS(SVG_NS, "circle");
  jockeyDot.setAttribute("cx", "0"); jockeyDot.setAttribute("cy", "0"); jockeyDot.setAttribute("r", "5");
  jockeyDot.setAttribute("fill", "var(--accent-amber)");
  jockeyG.append(jockeyDot);
  const jockeyLabel = document.createElementNS(SVG_NS, "text");
  jockeyLabel.setAttribute("x", "0"); jockeyLabel.setAttribute("y", "-48");
  jockeyLabel.setAttribute("fill", "var(--text-primary)"); jockeyLabel.setAttribute("font-size", "11");
  jockeyLabel.setAttribute("font-weight", "700"); jockeyLabel.setAttribute("text-anchor", "middle");
  jockeyLabel.textContent = "JOCKEY";
  jockeyG.append(jockeyLabel);
  boardSvg.append(jockeyG);

  // loupe
  const loupeG = document.createElementNS(SVG_NS, "g");
  loupeG.setAttribute("data-loupe", "true");
  loupeG.setAttribute("data-loupe-value", "");
  const loupeR = 65;
  const loupeCx = 880, loupeCy = 120;
  const clipId = `mb-loupe-clip-${Math.random().toString(36).slice(2)}`;
  const defs = document.createElementNS(SVG_NS, "defs");
  const clip = document.createElementNS(SVG_NS, "clipPath");
  clip.setAttribute("id", clipId);
  const clipCircle = document.createElementNS(SVG_NS, "circle");
  clipCircle.setAttribute("cx", loupeCx); clipCircle.setAttribute("cy", loupeCy); clipCircle.setAttribute("r", String(loupeR - 10));
  clip.append(clipCircle);
  defs.append(clip);
  boardSvg.append(defs);
  const loupeBg = document.createElementNS(SVG_NS, "circle");
  loupeBg.setAttribute("cx", loupeCx); loupeBg.setAttribute("cy", loupeCy); loupeBg.setAttribute("r", loupeR);
  loupeBg.setAttribute("fill", "var(--bg-panel)"); loupeBg.setAttribute("stroke", "var(--inst-bezel-light)");
  loupeBg.setAttribute("stroke-width", "3");
  loupeG.append(loupeBg);
  const loupeScaleG = document.createElementNS(SVG_NS, "g");
  loupeScaleG.setAttribute("clip-path", `url(#${clipId})`);
  loupeG.append(loupeScaleG);
  const hairline = document.createElementNS(SVG_NS, "line");
  hairline.setAttribute("x1", loupeCx); hairline.setAttribute("y1", loupeCy - loupeR + 4);
  hairline.setAttribute("x2", loupeCx); hairline.setAttribute("y2", loupeCy + loupeR - 26);
  hairline.setAttribute("stroke", "var(--accent-fault)"); hairline.setAttribute("stroke-width", "1");
  loupeG.append(hairline);
  const loupeReadout = document.createElementNS(SVG_NS, "text");
  loupeReadout.setAttribute("x", loupeCx); loupeReadout.setAttribute("y", loupeCy + loupeR - 10);
  loupeReadout.setAttribute("fill", "var(--text-primary)"); loupeReadout.setAttribute("font-size", "12");
  loupeReadout.setAttribute("font-family", "var(--font-mono)"); loupeReadout.setAttribute("text-anchor", "middle");
  loupeReadout.textContent = "0.00 cm";
  loupeG.append(loupeReadout);
  boardSvg.append(loupeG);

  // canvas overlay
  const canvas = document.createElement("canvas");
  canvas.style.position = "absolute";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.zIndex = "2";
  canvas.style.pointerEvents = "none";
  const canvasWrap = document.createElement("div");
  canvasWrap.style.position = "relative";
  canvasWrap.style.width = "100%";
  canvasWrap.style.aspectRatio = "960 / 560";
  canvasWrap.append(boardSvg, canvas);
  boardHost.append(canvasWrap);

  // state for drag
  let dragging = false;
  let currentBalance = initial.balanceLength;

  function setBalance(cm) {
    cm = Math.max(0, Math.min(100, cm));
    cm = Math.round(cm * 10) / 10;
    currentBalance = cm;
    api.dispatch({ type: "set", key: "balanceLength", value: cm });
  }

  function updateJockey(cm) {
    const x = wireX(cm);
    jockeyG.setAttribute("transform", `translate(${x}, ${wireY})`);
    // update galvanometer->jockey cable endpoint/control points
    const cpX = (480 + x) / 2;
    cableJockey.setAttribute("d", `M 480 152 C ${cpX} 200, ${cpX} 230, ${x} ${wireY}`);
    // loupe scale
    loupeScaleG.replaceChildren();
    const scale = 2.5;
    for (let i = 0; i <= 100; i += 1) {
      const px = loupeCx + (wireX(i) - wireX(cm)) * scale;
      if (px < loupeCx - loupeR + 8 || px > loupeCx + loupeR - 8) continue;
      const isMajor = i % 5 === 0;
      const tick = document.createElementNS(SVG_NS, "line");
      tick.setAttribute("x1", px); tick.setAttribute("y1", loupeCy - (isMajor ? 14 : 8));
      tick.setAttribute("x2", px); tick.setAttribute("y2", loupeCy + (isMajor ? 14 : 8));
      tick.setAttribute("stroke", "var(--inst-face)"); tick.setAttribute("stroke-width", isMajor ? "1.4" : "0.8");
      loupeScaleG.append(tick);
      if (isMajor) {
        const lbl = document.createElementNS(SVG_NS, "text");
        lbl.setAttribute("x", px); lbl.setAttribute("y", loupeCy + 28);
        lbl.setAttribute("fill", "var(--text-secondary)"); lbl.setAttribute("font-size", "9");
        lbl.setAttribute("font-family", "var(--font-mono)"); lbl.setAttribute("text-anchor", "middle");
        lbl.textContent = String(i);
        loupeScaleG.append(lbl);
      }
    }
    loupeReadout.textContent = `${cm.toFixed(2)} cm`;
    loupeG.setAttribute("data-loupe-value", cm.toFixed(2));
  }

  // pointer events
  function onPointerDown(e) {
    dragging = true;
    jockeyG.style.cursor = "grabbing";
    try { jockeyG.setPointerCapture(e.pointerId); } catch (_) {}
    e.preventDefault();
  }
  function onPointerMove(e) {
    if (!dragging) return;
    const rect = boardSvg.getBoundingClientRect();
    const svgX = (e.clientX - rect.left) * (960 / rect.width);
    const cm = ((svgX - wireX0) / (wireX1 - wireX0)) * 100;
    setBalance(cm);
    updateJockey(currentBalance);
  }
  function onPointerUp(e) {
    dragging = false;
    jockeyG.style.cursor = "grab";
    try { jockeyG.releasePointerCapture(e.pointerId); } catch (_) {}
  }
  jockeyG.addEventListener("pointerdown", onPointerDown);
  jockeyG.addEventListener("pointermove", onPointerMove);
  jockeyG.addEventListener("pointerup", onPointerUp);
  jockeyG.addEventListener("pointercancel", onPointerUp);
  const keyHandler = (e) => {
    let delta = 0;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") delta = e.shiftKey ? 1 : 0.1;
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") delta = e.shiftKey ? -1 : -0.1;
    if (delta !== 0) {
      e.preventDefault();
      setBalance(currentBalance + delta);
      updateJockey(currentBalance);
      api.playSound("click");
    }
  };
  jockeyG.addEventListener("keydown", keyHandler);

  // canvas lifecycle
  let canvasLifecycle = null;
  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    // transform to 960x560 coords
    const scale = Math.min(cssW / 960, cssH / 560);
    const ox = (cssW - 960 * scale) / 2;
    const oy = (cssH - 560 * scale) / 2;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    const state = api.getState();
    const derived = evaluate(state);
    const deflection = derived.deflectionDiv || 0;
    const loose = state.looseContact === true;

    // galvanometer dial (already SVG, but draw needle on canvas overlay at gCx,gCy)
    const cx = gCx, cy = gCy;
    // dial arc (subtle)
    ctx.strokeStyle = getCssVar("--inst-bezel-light", "");
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(cx, cy, 36, -Math.PI * 2 / 3, -Math.PI / 3);
    ctx.stroke();

    // needle angle
    let angle = -Math.PI / 2 + (deflection / 30) * (Math.PI / 3);
    if (loose) {
      angle += Math.sin(elapsed * 0.01) * 0.3 + Math.sin(elapsed * 0.017) * 0.2;
    }
    // needle
    ctx.strokeStyle = getCssVar("--accent-amber", "");
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(angle) * 32, cy + Math.sin(angle) * 32);
    ctx.stroke();
    // pivot cap
    ctx.fillStyle = getCssVar("--inst-brass", "");
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();

    // loose contact indicator drawn as non-text pulse ring (SVG faultBadge carries label)
    if (loose) {
      ctx.strokeStyle = getCssVar("--accent-fault", "");
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 40, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  };
  canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
  const resizeCanvasFn = () => {
    const rect = canvasWrap.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      canvasLifecycle.resize();
    }
  };
  const roDisconnect = observeCanvasResize(canvas, () => resizeCanvasFn());
  canvasLifecycle.start();

  // initial
  updateJockey(initial.balanceLength);
  currentBalance = initial.balanceLength;

  function selectTab(name) {
    const isBridge = name !== "screw";
    benchPanel.hidden = !isBridge;
    screwPanel.hidden = isBridge;
    gaugeSection.hidden = isBridge;
    tabBridge.classList.toggle("active", isBridge);
    tabScrew.classList.toggle("active", !isBridge);
    tabBridge.setAttribute("aria-selected", String(isBridge));
    tabScrew.setAttribute("aria-selected", String(!isBridge));
  }
  tabBridge.addEventListener("click", () => { selectTab("bridge"); api.playSound("click"); });
  tabScrew.addEventListener("click", () => { selectTab("screw"); api.playSound("click"); });

  let previousCriticalSignature = "";

  function syncControls(state) {
    for (const [key, control] of sliders) {
      const value = Number(state[key]);
      if (document.activeElement !== control.input || Number(control.input.value) !== value) {
        control.input.value = String(value);
      }
      control.output.textContent = control.format(value);
    }
    for (const [key, input] of toggleRefs) {
      input.checked = Boolean(state[key]);
    }
  }

  function renderFaults(derived) {
    faultHost.replaceChildren();
    if (!derived.faults.length) return;
    for (const fault of derived.faults) {
      faultHost.append(h("div", { class: `mb-fault${fault.severity === "warning" ? " warning" : ""}`, "data-fault": fault.code },
        h("strong", { text: FAULT_TITLES[fault.code] || fault.code.toUpperCase() }),
        h("p", { text: `${fault.message} ${fault.hint}` })
      ));
    }
    faultHost.append(h("button", {
      type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults",
      onclick: () => { api.dispatch({ type: "resetFaults" }); api.playSound("click"); api.showToast("Faults cleared — circuit restored"); }
    }));
  }

  function render(state, providedDerived) {
    const derived = providedDerived || evaluate(state);
    syncControls(state);
    if (typeof updateJockey === "function") {
      updateJockey(state.balanceLength);
      currentBalance = state.balanceLength;
    }

    meterBridge.render({
      knownResistance: state.knownResistance,
      unknownResistance: state.trueUnknownResistance,
      balanceLength: state.balanceLength,
      showSolution: false
    });
    galvo.render({ range: CONSTANTS.GALVANOMETER_RANGE_DIV.value, value: derived.deflectionDiv });
    resistanceBox.render(resistanceDigits(state.knownResistance));
    battery.render({ voltage: 2, on: true, reversed: state.polarityReversed });
    plugKey.render({ closed: state.keyClosed });
    wireRouter.render({ sag: 35, polarity: !state.polarityReversed });
    screwGauge.render({
      pitchReading: state.pitchReading,
      circularDivision: state.circularDivision,
      zeroError: state.zeroErrorMm
    });
    screwHost.querySelectorAll("[data-interactive-handle]").forEach((el) => el.removeAttribute("data-interactive-handle"));
    screwHost.querySelectorAll("[data-loupe]").forEach((el) => el.removeAttribute("data-loupe"));

    const signedDeflection = `${derived.deflectionDiv >= 0 ? "+" : ""}${derived.deflectionDiv.toFixed(1)} div`;
    telemetryRefs.get("deflection").textContent = signedDeflection;
    telemetryRefs.get("X").textContent = derived.derived.X_ohm === null ? "—" : `${derived.derived.X_ohm.toFixed(2)} Ω`;
    telemetryRefs.get("diameter").textContent = `${derived.diameterMm.toFixed(2)} mm`;
    telemetryRefs.get("rho").textContent = derived.derived.resistivity_ohm_m === null
      ? "—"
      : `${(derived.derived.resistivity_ohm_m * 1e7).toFixed(3)} ×10⁻⁷ Ω·m`;

    const critical = derived.faults.filter((fault) => fault.severity === "critical");
    const criticalSignature = critical.map((fault) => fault.code).join("|");
    if (criticalSignature && criticalSignature !== previousCriticalSignature) {
      api.playSound("fault");
      if (critical.length) api.showToast(critical[0].message, true);
    }
    previousCriticalSignature = criticalSignature;

    if (critical.length) {
      statusEl.className = "mb-status fault";
      statusEl.textContent = `FAULT • ${critical[0].message}`;
    } else if (derived.atBalance) {
      statusEl.className = "mb-status good";
      statusEl.textContent = "NULL POINT • Galvanometer reads zero — ready to log the reading";
    } else if (derived.pegged) {
      statusEl.className = "mb-status warn";
      statusEl.textContent = "PEGGED • Needle beyond ±30 div — move the jockey toward the null point";
    } else if (!state.keyClosed) {
      statusEl.className = "mb-status warn";
      statusEl.textContent = "OPEN KEY • Close the plug key to send current through the bridge";
    } else {
      statusEl.className = "mb-status warn";
      statusEl.textContent = `OFF BALANCE • Deflection ${signedDeflection} — adjust the jockey until the needle sits at 0`;
    }

    renderFaults(derived);
    advisoryHost.replaceChildren();
    for (const advisory of [...(derived.advisories || []), ...(derived.logBlockReason && !derived.atBalance ? [derived.logBlockReason] : [])]) {
      advisoryHost.append(h("p", { class: "mb-advisory", text: advisory }));
    }
  }

  return {
    render,
    resize() {
      for (const instrument of instruments) instrument.resize();
      try { canvasLifecycle && canvasLifecycle.resize(); } catch (_) {}
    },
    destroy() {
      try { canvasLifecycle && canvasLifecycle.destroy(); } catch (_) {}
      try { roDisconnect && roDisconnect(); } catch (_) {}
      try { jockeyG.removeEventListener("pointerdown", onPointerDown); } catch (_) {}
      try { jockeyG.removeEventListener("pointermove", onPointerMove); } catch (_) {}
      try { jockeyG.removeEventListener("pointerup", onPointerUp); } catch (_) {}
      try { jockeyG.removeEventListener("pointercancel", onPointerUp); } catch (_) {}
      try { jockeyG.removeEventListener("keydown", keyHandler); } catch (_) {}
      for (const instrument of instruments) instrument.destroy();
      style.remove();
      root.remove();
    }
  };
}