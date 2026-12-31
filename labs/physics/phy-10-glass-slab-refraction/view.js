import { CONSTANTS, BOUNDS, evaluate } from "./sim.js";
import {
  mountGlassSlab,
  mountOpticalPin,
  mountRayTracer2D
} from "../../../instruments/optics/instruments.js";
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
  pins_too_close_angular_error: "PINS TOO CLOSE (< 5.0 cm) — SIGHTING ANGULAR ERROR",
  angle_i_outside_30_60_deg: "ANGLE OF INCIDENCE OUTSIDE 30°–60° BAND"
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
.gsl-lab { display: grid; gap: 16px; }
.gsl-layout { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 16px; align-items: start; }
@media (max-width: 1080px) { .gsl-layout { grid-template-columns: 1fr; } }
.gsl-bench { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 14px; padding: 14px; display: grid; gap: 12px; min-width: 0; }
.gsl-bench-head { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; }
.gsl-bench-title { font-family: var(--font-mono); font-size: 12px; font-weight: 700; letter-spacing: 0.08em; color: var(--accent-primary); }
.gsl-bench-hint { font-size: 11.5px; color: var(--text-muted); }
.gsl-stage { display: grid; gap: 10px; min-width: 0; }
.gsl-board { position: relative; width: 100%; max-width: 960px; margin: 0 auto; border-radius: 10px; overflow: hidden; border: 1px solid var(--border-subtle); background: var(--bg-app); }
.gsl-companions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; min-width: 0; }
@media (max-width: 720px) { .gsl-companions { grid-template-columns: 1fr; } }
.gsl-comp { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 10px; padding: 4px; min-width: 0; }
.gsl-drawer { display: grid; gap: 12px; min-width: 0; }
.gsl-section { background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 12px; padding: 12px; display: grid; gap: 10px; }
.gsl-section h3 { margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.09em; color: var(--text-muted); font-family: var(--font-mono); }
.gsl-control { display: grid; gap: 4px; }
.gsl-control-head { display: flex; justify-content: space-between; gap: 8px; font-size: 12px; color: var(--text-secondary); }
.gsl-control-head output { font-family: var(--font-mono); color: var(--accent-primary); font-weight: 600; }
.gsl-control input[type="range"] { width: 100%; accent-color: var(--accent-primary); }
.gsl-toggle { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--text-secondary); cursor: pointer; }
.gsl-toggle input { accent-color: var(--accent-primary); }
.gsl-nudges { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
.gsl-nudges button { padding: 6px 4px; font-size: 11px; font-family: var(--font-mono); border-radius: 7px; border: 1px solid var(--border-strong); background: var(--bg-app); color: var(--text-primary); cursor: pointer; }
.gsl-telemetry { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.gsl-telemetry > div { background: var(--bg-app); border: 1px solid var(--border-subtle); border-radius: 8px; padding: 7px 8px; display: grid; gap: 2px; }
.gsl-telemetry span { font-size: 10.5px; color: var(--text-muted); }
.gsl-telemetry strong { font-family: var(--font-mono); font-size: 13px; color: var(--text-primary); }
.gsl-status { font-family: var(--font-mono); font-size: 11.5px; padding: 8px 10px; border-radius: 9px; background: var(--bg-panel); border: 1px solid var(--border-subtle); color: var(--text-secondary); }
.gsl-faults { display: grid; gap: 8px; }
.gsl-fault { background: color-mix(in srgb, var(--accent-amber) 14%, var(--bg-app)); border: 1px solid var(--accent-amber); border-radius: 9px; padding: 9px 10px; display: grid; gap: 4px; }
.gsl-fault strong { font-family: var(--font-mono); font-size: 10.5px; color: var(--text-primary); }
.gsl-fault p { margin: 0; font-size: 11.5px; color: var(--text-secondary); line-height: 1.4; }
.gsl-advisory { margin: 0; font-size: 11.5px; color: var(--text-secondary); background: var(--bg-panel); border: 1px solid var(--border-subtle); border-radius: 9px; padding: 8px 10px; line-height: 1.4; }
`;

const LOUPE = { cx: 812, cy: 128, r: 115, inner: 103 };
const SLAB_X0 = 148;
const SLAB_X1 = 568;
const SLAB_CY = 262;
const PX_PER_CM = 18;
const INC_X = 290;
const RAIL_X0 = 96;
const RAIL_X1 = 620;
const RAIL_Y = 436;

function railXForAngle(deg) {
  const ratio = (deg - BOUNDS.angleIncidenceDeg.min) / (BOUNDS.angleIncidenceDeg.max - BOUNDS.angleIncidenceDeg.min);
  return RAIL_X0 + Math.max(0, Math.min(1, ratio)) * (RAIL_X1 - RAIL_X0);
}

function angleForRailX(x) {
  const ratio = Math.max(0, Math.min(1, (x - RAIL_X0) / (RAIL_X1 - RAIL_X0)));
  return Math.round(BOUNDS.angleIncidenceDeg.min + ratio * (BOUNDS.angleIncidenceDeg.max - BOUNDS.angleIncidenceDeg.min));
}

function computeRayGeometry(state, d) {
  const halfH = (state.thicknessCm * PX_PER_CM) / 2;
  const topY = SLAB_CY - halfH;
  const botY = SLAB_CY + halfH;
  const iRad = (d.angleIncidenceDeg * Math.PI) / 180;
  const rRad = (d.angleRefractionDeg * Math.PI) / 180;
  const incLen = 115;
  const x0 = INC_X - incLen * Math.sin(iRad);
  const y0 = topY - incLen * Math.cos(iRad);
  const dxGlass = (botY - topY) * Math.tan(rRad);
  const exitX = INC_X + dxGlass;
  const emLen = 110;
  const x3 = exitX + emLen * Math.sin(iRad);
  const y3 = botY + emLen * Math.cos(iRad);
  // Dashed extension of incident ray past exit face
  const extX = INC_X + (botY + emLen * Math.cos(iRad) - topY) * Math.tan(iRad);
  const extY = botY + emLen * Math.cos(iRad);
  return { topY, botY, incX: INC_X, exitX, x0, y0, x3, y3, extX, extY, iRad, rRad };
}

export function primerDiagram() {
  const root = nsEl("svg", {
    viewBox: "0 0 720 250",
    role: "img",
    "aria-label": "Refraction through rectangular glass slab showing lateral displacement"
  });
  root.append(
    nsEl("rect", { x: 0, y: 0, width: 720, height: 250, rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
    nsText("GLASS SLAB REFRACTION · SNELL'S LAW", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 15, "font-weight": 700, "font-family": "var(--font-mono)" }),
    nsText("n = sin i / sin r", { x: 696, y: 28, fill: "var(--accent-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "end" }),
    nsEl("rect", { x: 150, y: 92, width: 420, height: 74, rx: 4, fill: "var(--accent-primary)", opacity: "0.18", stroke: "var(--accent-primary)", "stroke-width": 2 }),
    nsEl("line", { x1: 280, y1: 48, x2: 280, y2: 196, stroke: "var(--text-muted)", "stroke-dasharray": "4 4", "stroke-width": 1.2 }),
    nsEl("line", { x1: 318, y1: 48, x2: 318, y2: 214, stroke: "var(--text-muted)", "stroke-dasharray": "4 4", "stroke-width": 1.2 }),
    nsEl("polyline", { points: "212,48 280,92 318,166 386,210", fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2.8 }),
    nsEl("line", { x1: 280, y1: 92, x2: 462, y2: 210, stroke: "var(--text-muted)", "stroke-dasharray": "5 4", "stroke-width": 1.5 }),
    nsText("d = t sin(i − r) / cos r  ·  ∠e = ∠i", { x: 360, y: 234, fill: "var(--text-muted)", "font-size": 11.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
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

  const root = el("div", { class: "gsl-lab" });
  const style = el("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const boardHost = h("div", { class: "gsl-board", "data-bench-board": "glass-slab-refraction" });
  const compSlabHost = h("div", { class: "gsl-comp" });
  const compRayHost = h("div", { class: "gsl-comp" });
  const compPinHost = h("div", { class: "gsl-comp" });

  const benchHead = h("div", { class: "gsl-bench-head" },
    h("span", { class: "gsl-bench-title", text: "RECTANGULAR GLASS SLAB BENCH" }),
    h("span", { class: "gsl-bench-hint", text: "Drag incidence handle ◂ ▸ · arrows ±1° · Shift ±5° · Home/End" })
  );
  const companions = h("div", { class: "gsl-companions" }, compSlabHost, compRayHost, compPinHost);
  const stage = h("div", { class: "gsl-stage" }, boardHost, companions);
  const bench = h("section", { class: "gsl-bench", "aria-label": "Glass slab refraction apparatus" }, benchHead, stage);

  const statusEl = h("div", { class: "gsl-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "gsl-faults", role: "alert" });
  const advisoryHost = h("div");

  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const format = (v) => `${Number(v).toFixed(digits)}${unit ? (unit === "°" ? "°" : ` ${unit}`) : ""}`;
    on(input, "input", () => { output.textContent = format(input.value); api.dispatch({ type: "set", key, value: Number(input.value) }); });
    on(input, "change", () => api.playSound("click"));
    sliders.set(key, { input, output, format });
    return h("label", { class: "gsl-control" }, h("span", { class: "gsl-control-head" }, h("span", { text: label }), output), input);
  }

  const toggleRefs = new Map();
  function makeToggle(key, label, checked) {
    const input = h("input", { type: "checkbox", "data-control": key, checked });
    on(input, "change", () => { api.dispatch({ type: "toggle", key }); api.playSound("click"); });
    toggleRefs.set(key, input);
    return h("label", { class: "gsl-toggle" }, input, h("span", { text: label }));
  }

  const controlsSection = h("section", { class: "gsl-section" },
    h("h3", { text: "Live Controls" }),
    makeSlider({ key: "angleIncidenceDeg", label: "Incidence angle i", unit: "°", min: 15, max: 75, step: 1, digits: 0 }),
    makeSlider({ key: "thicknessCm", label: "Slab thickness t", unit: "cm", min: 3.0, max: 10.0, step: 0.5, digits: 1 }),
    makeSlider({ key: "refractiveIndex", label: "Refractive index n", unit: "", min: 1.3, max: 1.8, step: 0.05, digits: 2 }),
    makeSlider({ key: "pinSpacingCm", label: "Pin separation s", unit: "cm", min: 2.0, max: 12.0, step: 0.5, digits: 1 }),
    h("div", { class: "gsl-nudges" },
      ...[["−5°", -5], ["−1°", -1], ["+1°", 1], ["+5°", 5]].map(([lbl, delta]) =>
        el("button", { type: "button", "data-nudge": String(delta), onclick: () => { api.dispatch({ type: "angle-adjust", delta }); api.playSound("click"); } }, lbl)
      )
    ),
    makeToggle("pinsTooCloseFault", "Pins too close (< 5 cm fault)", false)
  );

  const tel = new Map();
  const telemetrySection = h("section", { class: "gsl-section" },
    h("h3", { text: "Telemetry" }),
    h("div", { class: "gsl-telemetry" },
      [["angR", "Refracted r"], ["angE", "Emergent e"], ["shift", "Lat. shift d"], ["ratio", "sin i / sin r"]].map(([k, lbl]) => {
        const strong = h("strong", { text: "—" });
        tel.set(k, strong);
        return h("div", {}, h("span", { text: lbl }), strong);
      })
    )
  );

  root.append(h("div", { class: "gsl-layout" }, bench, h("aside", { class: "gsl-drawer", "aria-label": "Controls and telemetry" }, statusEl, faultHost, advisoryHost, controlsSection, telemetrySection)));

  // Mount all 3 canonical Sprint 3 optics companions
  const initial = api.getState();
  const initD = evaluate(initial);
  const slabComp = mountGlassSlab(compSlabHost, {
    thicknessCm: initial.thicknessCm,
    refractiveIndex: initial.refractiveIndex,
    angleIncidenceDeg: initial.angleIncidenceDeg
  });
  const rayComp = mountRayTracer2D(compRayHost, {
    angle: initial.angleIncidenceDeg,
    refractiveIndex: initial.refractiveIndex,
    n1: 1.0,
    n2: initial.refractiveIndex
  });
  const pinComp = mountOpticalPin(compPinHost, {
    positionCm: -initial.pinSpacingCm * 4,
    heightCm: 8,
    isImagePin: false,
    parallaxOffsetPx: initD.pinsTooClose ? 14 : 0
  });

  // ---- Build 960×560 SVG Bench ----
  const boardSvg = nsEl("svg", {
    viewBox: "0 0 960 560",
    preserveAspectRatio: "xMidYMid meet",
    role: "img",
    "aria-label": "Glass slab refraction 960 by 560 bench board"
  });
  boardSvg.style.cssText = "display:block;width:100%;height:auto;";
  boardSvg.append(
    nsEl("rect", { x: 0, y: 0, width: 960, height: 560, fill: "var(--bg-app)" }),
    nsEl("rect", { x: 0, y: 470, width: 960, height: 90, fill: "#3e2c22" }),
    nsEl("line", { x1: 0, y1: 470, x2: 960, y2: 470, stroke: "#694c3b", "stroke-width": 2.5 })
  );

  // Slab + normals + rays
  const slabRect = nsEl("rect", { x: SLAB_X0, y: SLAB_CY - 54, width: SLAB_X1 - SLAB_X0, height: 108, rx: 4, fill: "var(--accent-primary)", opacity: "0.14", stroke: "var(--accent-primary)", "stroke-width": 2.2 });
  const slabLabel = nsText("n = 1.50 · t = 6.0 cm", { x: 554, y: 270, fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "end" });
  const slabTag = nsText("CROWN GLASS SLAB", { x: 554, y: 252, fill: "var(--text-muted)", "font-size": 9.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "end" });
  const normalTop = nsEl("line", { x1: INC_X, y1: 110, x2: INC_X, y2: 390, stroke: "var(--text-muted)", "stroke-width": 1.2, "stroke-dasharray": "5 4" });
  const normalBot = nsEl("line", { x1: 350, y1: 160, x2: 350, y2: 395, stroke: "var(--text-muted)", "stroke-width": 1.2, "stroke-dasharray": "5 4" });
  const incRay = nsEl("line", { stroke: "var(--accent-amber)", "stroke-width": 2.8 });
  const refRay = nsEl("line", { stroke: "var(--accent-primary)", "stroke-width": 2.8 });
  const emRay = nsEl("line", { stroke: "var(--accent-amber)", "stroke-width": 2.8 });
  const extRay = nsEl("line", { stroke: "var(--text-muted)", "stroke-width": 1.5, "stroke-dasharray": "5 4" });
  const pin1 = nsEl("circle", { r: 5.5, fill: "var(--accent-fault)", stroke: "var(--inst-face)", "stroke-width": 1.5 });
  const pin2 = nsEl("circle", { r: 5.5, fill: "var(--accent-fault)", stroke: "var(--inst-face)", "stroke-width": 1.5 });
  const pin3 = nsEl("circle", { r: 5.5, fill: "var(--accent-success)", stroke: "var(--inst-face)", "stroke-width": 1.5 });
  const pin4 = nsEl("circle", { r: 5.5, fill: "var(--accent-success)", stroke: "var(--inst-face)", "stroke-width": 1.5 });
  const rayTitle = nsText("INCIDENT i = 45°  ·  REFRACTED r = 28.1°  ·  SHIFT d = 1.98 cm", { x: 358, y: 60, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(slabRect, normalTop, normalBot, extRay, incRay, refRay, emRay, pin1, pin2, pin3, pin4, slabTag, slabLabel, rayTitle);

  // Cream Optical Loupe (r = 115, magnified protractor & lateral shift readout)
  const loupeG = nsEl("g", { "data-loupe": "true", "data-loupe-value": "45" });
  loupeG.append(
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.r, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    nsEl("circle", { cx: LOUPE.cx, cy: LOUPE.cy, r: LOUPE.inner, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 })
  );
  for (let a = 0; a <= 90; a += 15) {
    const rad = ((a - 90) * Math.PI) / 180;
    const r0 = a % 30 === 0 ? 48 : 54;
    loupeG.append(nsEl("line", {
      x1: (LOUPE.cx - r0 * Math.cos(rad)).toFixed(1),
      y1: (162 + r0 * Math.sin(rad)).toFixed(1),
      x2: (LOUPE.cx - 64 * Math.cos(rad)).toFixed(1),
      y2: (162 + 64 * Math.sin(rad)).toFixed(1),
      stroke: "var(--inst-ink)", "stroke-width": a % 30 === 0 ? 2 : 1
    }));
  }
  const loupeRayLine = nsEl("line", { x1: LOUPE.cx, y1: 162, x2: LOUPE.cx - 40, y2: 120, stroke: "var(--accent-fault)", "stroke-width": 2.4, "stroke-linecap": "round" });
  const loupeReadout = nsText("i=45° · r=28.1°", { x: LOUPE.cx, y: 188, fill: "var(--inst-ink)", "font-size": 12.5, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  loupeG.append(
    nsText("PROTRACTOR", { x: LOUPE.cx, y: 66, fill: "var(--inst-ink)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 1.1, opacity: 0.85 }),
    nsText("×2.5 LOUPE", { x: LOUPE.cx, y: 81, fill: "var(--inst-ink)", "font-size": 8.5, "font-family": "var(--font-mono)", "text-anchor": "middle", opacity: 0.72 }),
    loupeRayLine,
    nsEl("circle", { cx: LOUPE.cx, cy: 162, r: 5, fill: "var(--inst-ink)" }),
    loupeReadout
  );
  boardSvg.append(loupeG);

  // Draggable angle rail on bottom of board
  boardSvg.append(
    nsEl("rect", { x: 64, y: 404, width: 588, height: 66, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.8 }),
    nsEl("rect", { x: RAIL_X0, y: RAIL_Y - 4, width: RAIL_X1 - RAIL_X0, height: 8, rx: 4, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.2 }),
    nsText("15°", { x: RAIL_X0, y: RAIL_Y + 22, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("30°", { x: railXForAngle(30), y: RAIL_Y + 22, fill: "var(--accent-success)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("60°", { x: railXForAngle(60), y: RAIL_Y + 22, fill: "var(--accent-success)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    nsText("75°", { x: RAIL_X1, y: RAIL_Y + 22, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle" })
  );
  const angleHandle = nsEl("g", {
    "data-interactive-handle": "incidence-angle-slider",
    tabindex: "0", role: "slider",
    "aria-label": "Angle of incidence slider",
    "aria-valuemin": "15", "aria-valuemax": "75", "aria-valuenow": "45", "aria-orientation": "horizontal",
    style: "cursor: ew-resize;"
  }, [
    nsEl("rect", { x: -22, y: RAIL_Y - 24, width: 44, height: 48, fill: "transparent" }),
    nsEl("circle", { cx: 0, cy: RAIL_Y, r: 14, fill: "var(--inst-brass)", stroke: "var(--accent-primary)", "stroke-width": 2.2 }),
    nsEl("circle", { cx: 0, cy: RAIL_Y, r: 4.5, fill: "var(--bg-app)" })
  ]);
  boardSvg.append(angleHandle);

  // Summary card right of rail, grounded on wood base y=470
  const shiftCardVal = nsText("1.975 cm", { x: 812, y: 392, fill: "var(--accent-primary)", "font-size": 24, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  const shiftCardSub = nsText("n = sin i / sin r = 1.500", { x: 812, y: 422, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(
    nsEl("rect", { x: 702, y: 332, width: 220, height: 138, rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    nsText("LATERAL DISPLACEMENT d", { x: 812, y: 356, fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)", "text-anchor": "middle", "letter-spacing": 0.9 }),
    shiftCardVal,
    shiftCardSub
  );

  // Fault badge cleanly below wood base (y = 542)
  const faultBadgeBg = nsEl("rect", { x: 196, y: 523, width: 568, height: 28, rx: 6, fill: "var(--bg-app)", stroke: "var(--accent-amber)", "stroke-width": 1.6, display: "none" });
  const faultBadge = nsText("", { x: 480, y: 542, fill: "var(--accent-amber)", "font-size": 11, "font-weight": 700, "font-family": "var(--font-mono)", "text-anchor": "middle" });
  boardSvg.append(faultBadgeBg, faultBadge);

  // HiDPI Canvas 2D Overlay
  boardHost.style.position = "relative";
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Animated photon pulses and optical fault indicators");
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
    const g = computeRayGeometry(state, d);
    const t = (elapsed || 0) / 1000;
    const primary = getCssVar("--accent-primary", "");
    const amber = getCssVar("--accent-amber", "");
    const faultCol = getCssVar("--accent-fault", "");
    const hasAngle = d.faults.some((f) => f.code === "angle_i_outside_30_60_deg");
    const hasPins = d.faults.some((f) => f.code === "pins_too_close_angular_error");

    // Photon pulse traveling along incident -> refracted -> emergent segments
    const segs = [
      [g.x0, g.y0, g.incX, g.topY, amber],
      [g.incX, g.topY, g.exitX, g.botY, primary],
      [g.exitX, g.botY, g.x3, g.y3, amber]
    ];
    for (let sIdx = 0; sIdx < segs.length; sIdx += 1) {
      const [ax, ay, bx, by, col] = segs[sIdx];
      ctx.fillStyle = hasAngle ? faultCol : col;
      ctx.globalAlpha = 0.92;
      const u = (t * 0.9 + sIdx * 0.33) % 1;
      ctx.beginPath();
      ctx.arc(ax + (bx - ax) * u, ay + (by - ay) * u, 4.2, 0, Math.PI * 2);
      ctx.fill();
    }

    if (hasAngle) {
      ctx.strokeStyle = faultCol;
      ctx.globalAlpha = 0.45 + 0.4 * Math.sin(t * 7);
      ctx.lineWidth = 3.2;
      ctx.strokeRect(SLAB_X0 - 6, g.topY - 6, SLAB_X1 - SLAB_X0 + 12, g.botY - g.topY + 12);
    }
    if (hasPins) {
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

  // Pointer & keyboard control
  let dragging = false;
  const clientXToSvgX = (clientX) => {
    const r = boardSvg.getBoundingClientRect();
    return r && r.width > 0 ? ((clientX - r.left) / r.width) * 960 : RAIL_X0;
  };
  on(angleHandle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    dragging = true;
    try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    e.preventDefault?.();
    api.dispatch({ type: "set", key: "angleIncidenceDeg", value: angleForRailX(clientXToSvgX(e.clientX)) });
  });
  on(angleHandle, "pointermove", (e) => {
    if (!dragging) return;
    api.dispatch({ type: "set", key: "angleIncidenceDeg", value: angleForRailX(clientXToSvgX(e.clientX)) });
  });
  const endDrag = (e) => {
    if (!dragging) return;
    dragging = false;
    try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) { /* ignore */ }
    api.playSound("click");
  };
  on(angleHandle, "pointerup", endDrag);
  on(angleHandle, "pointercancel", endDrag);
  on(angleHandle, "keydown", (e) => {
    const step = e.shiftKey ? 5 : 1;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); api.dispatch({ type: "angle-adjust", delta: step }); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); api.dispatch({ type: "angle-adjust", delta: -step }); }
    else if (e.key === "Home") { e.preventDefault?.(); api.dispatch({ type: "set", key: "angleIncidenceDeg", value: BOUNDS.angleIncidenceDeg.min }); }
    else if (e.key === "End") { e.preventDefault?.(); api.dispatch({ type: "set", key: "angleIncidenceDeg", value: BOUNDS.angleIncidenceDeg.max }); }
  });

  let faultResetCleanup = null;
  function renderFaults(derived) {
    if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
    faultHost.replaceChildren();
    if (!derived.faults.length) return;
    for (const fault of derived.faults) {
      faultHost.append(h("div", { class: "gsl-fault", "data-fault": fault.code },
        h("strong", { text: FAULT_TITLES[fault.code] || fault.code.toUpperCase() }),
        h("p", { text: `${fault.message} ${fault.hint}` })
      ));
    }
    const resetBtn = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
    const onReset = () => { api.dispatch({ type: "resetFaults" }); api.playSound("click"); api.showToast("Faults cleared — safe angle and pin spacing restored"); };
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

    const g = computeRayGeometry(state, d);
    slabRect.setAttribute("y", g.topY.toFixed(1));
    slabRect.setAttribute("height", (g.botY - g.topY).toFixed(1));
    slabLabel.textContent = `n = ${Number(state.refractiveIndex).toFixed(2)} · t = ${Number(state.thicknessCm).toFixed(1)} cm`;
    normalBot.setAttribute("x1", g.exitX.toFixed(1));
    normalBot.setAttribute("x2", g.exitX.toFixed(1));

    incRay.setAttribute("x1", g.x0.toFixed(1)); incRay.setAttribute("y1", g.y0.toFixed(1)); incRay.setAttribute("x2", g.incX.toFixed(1)); incRay.setAttribute("y2", g.topY.toFixed(1));
    refRay.setAttribute("x1", g.incX.toFixed(1)); refRay.setAttribute("y1", g.topY.toFixed(1)); refRay.setAttribute("x2", g.exitX.toFixed(1)); refRay.setAttribute("y2", g.botY.toFixed(1));
    emRay.setAttribute("x1", g.exitX.toFixed(1)); emRay.setAttribute("y1", g.botY.toFixed(1)); emRay.setAttribute("x2", g.x3.toFixed(1)); emRay.setAttribute("y2", g.y3.toFixed(1));
    extRay.setAttribute("x1", g.incX.toFixed(1)); extRay.setAttribute("y1", g.topY.toFixed(1)); extRay.setAttribute("x2", g.extX.toFixed(1)); extRay.setAttribute("y2", g.extY.toFixed(1));

    const pinFrac = state.pinsTooCloseFault ? 0.25 : Math.max(0.25, Math.min(0.85, state.pinSpacingCm / 12));
    const p1f = 0.22; const p2f = Math.min(0.92, p1f + pinFrac * 0.65);
    pin1.setAttribute("cx", (g.incX + (g.x0 - g.incX) * p1f).toFixed(1)); pin1.setAttribute("cy", (g.topY + (g.y0 - g.topY) * p1f).toFixed(1));
    pin2.setAttribute("cx", (g.incX + (g.x0 - g.incX) * p2f).toFixed(1)); pin2.setAttribute("cy", (g.topY + (g.y0 - g.topY) * p2f).toFixed(1));
    pin3.setAttribute("cx", (g.exitX + (g.x3 - g.exitX) * p1f).toFixed(1)); pin3.setAttribute("cy", (g.botY + (g.y3 - g.botY) * p1f).toFixed(1));
    pin4.setAttribute("cx", (g.exitX + (g.x3 - g.exitX) * p2f).toFixed(1)); pin4.setAttribute("cy", (g.botY + (g.y3 - g.botY) * p2f).toFixed(1));

    rayTitle.textContent = `INCIDENT i = ${d.angleIncidenceDeg}°  ·  REFRACTED r = ${d.angleRefractionDeg.toFixed(1)}°  ·  SHIFT d = ${d.displacementCm.toFixed(2)} cm`;
    shiftCardVal.textContent = `${d.displacementCm.toFixed(3)} cm`;
    shiftCardSub.textContent = `n = sin i / sin r = ${d.measuredN.toFixed(3)}`;

    const lRad = ((d.angleIncidenceDeg - 90) * Math.PI) / 180;
    loupeRayLine.setAttribute("x2", (LOUPE.cx - 46 * Math.cos(lRad)).toFixed(1));
    loupeRayLine.setAttribute("y2", (162 + 46 * Math.sin(lRad)).toFixed(1));
    loupeReadout.textContent = `i=${d.angleIncidenceDeg}° · r=${d.angleRefractionDeg.toFixed(1)}°`;
    loupeG.setAttribute("data-loupe-value", String(d.angleIncidenceDeg));

    angleHandle.setAttribute("transform", `translate(${railXForAngle(d.angleIncidenceDeg).toFixed(2)}, 0)`);
    angleHandle.setAttribute("aria-valuenow", String(d.angleIncidenceDeg));

    if (d.faults.length) {
      const f = d.faults[0];
      faultBadgeBg.setAttribute("display", "block");
      faultBadge.textContent = FAULT_TITLES[f.code] || f.code;
    } else {
      faultBadgeBg.setAttribute("display", "none");
      faultBadge.textContent = "";
    }

    const sig = d.faults.map((f) => f.code).join("|");
    if (sig && sig !== prevSig) api.playSound("fault");
    prevSig = sig;

    slabComp.render({ thicknessCm: state.thicknessCm, refractiveIndex: state.refractiveIndex, angleIncidenceDeg: state.angleIncidenceDeg });
    rayComp.render({ angle: state.angleIncidenceDeg, refractiveIndex: state.refractiveIndex, n1: 1.0, n2: state.refractiveIndex });
    pinComp.render({ positionCm: -state.pinSpacingCm * 4, heightCm: 8, isImagePin: false, parallaxOffsetPx: d.pinsTooClose ? 14 : 0 });

    tel.get("angR").textContent = `${d.angleRefractionDeg.toFixed(2)}°`;
    tel.get("angE").textContent = `${d.angleEmergenceDeg}°`;
    tel.get("shift").textContent = `${d.displacementCm.toFixed(3)} cm`;
    tel.get("ratio").textContent = d.measuredN.toFixed(3);
    statusEl.textContent = `i = ${d.angleIncidenceDeg}° · r = ${d.angleRefractionDeg.toFixed(2)}° · d = ${d.displacementCm.toFixed(3)} cm`;

    renderFaults(d);
    advisoryHost.replaceChildren();
    for (const msg of [...(d.advisories || []), ...(d.logBlockReason && !d.canLog ? [d.logBlockReason] : [])]) {
      advisoryHost.append(h("p", { class: "gsl-advisory", text: msg }));
    }
  }

  render(initial, initD);

  return {
    render,
    resize() {
      slabComp.resize?.(); rayComp.resize?.(); pinComp.resize?.();
      try { canvasLifecycle.resize(); } catch (_) { /* ignore */ }
    },
    destroy() {
      if (faultResetCleanup) { faultResetCleanup(); faultResetCleanup = null; }
      for (const [node, type, fn] of listeners.splice(0)) {
        try { node.removeEventListener(type, fn); } catch (_) { /* ignore */ }
      }
      try { canvasLifecycle.destroy(); } catch (_) { /* ignore */ }
      try { roDisconnect(); } catch (_) { /* ignore */ }
      slabComp.destroy?.(); rayComp.destroy?.(); pinComp.destroy?.();
      style.remove();
      root.remove();
    }
  };
}
