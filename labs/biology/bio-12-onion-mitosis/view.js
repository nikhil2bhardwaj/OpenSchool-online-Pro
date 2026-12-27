// Pure 2D SVG/Canvas view for the Class 12 onion root tip mitosis lab.
// Renders a 960x560 compound-microscope bench with HiDPI Canvas cell field,
// drag-to-pan stage handle, 130px optical loupe, and acetocarmine stain animation.
import { evaluate } from "./sim.js";
import { clampNumber } from "../../../instruments/instrument_math.js";
import {
  prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize
} from "../../../core/canvas_utils.js";
import {
  svgRoot, circle, text, line, rect, group, el
} from "../../../instruments/instrument_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function getCssVar(name, fallback) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback || "";
  } catch {
    return fallback || "";
  }
}

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text" || key === "textContent") node.textContent = value;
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

const FAULT_TITLES = {
  coarse_knob_crash_40x_slide_crack: "COARSE FOCUS CRACKED THE SLIDE",
  air_bubble_artifact_coverslip: "AIR BUBBLE ARTEFACT",
  overstained_acetocarmine_low_contrast: "OVERSTAINED — LOW CONTRAST",
  understained_acetocarmine_pale_contrast: "UNDERSTAINED — PALE CONTRAST",
  elongation_zone_non_dividing: "ELONGATION ZONE — NON-DIVIDING"
};

const STYLE_TEXT = `
.bio2-lab { display: grid; gap: 14px; min-width: 0; }
.bio2-layout { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 16px; align-items: start; }
.bio2-bench { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); overflow: hidden; min-width: 0; }
.bio2-bench-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--border-subtle); flex-wrap: wrap; }
.bio2-bench-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.bio2-bench-title strong { font-size: 12px; color: var(--text-primary); letter-spacing: .02em; }
.bio2-bench-hint { font-size: 11px; color: var(--text-muted); font-family: var(--font-mono); }
.bio2-stage { padding: 10px 12px 12px; background: radial-gradient(circle at 50% 20%, #1a2532, var(--bg-bench) 78%); min-width: 0; }
.bio2-canvas-wrap { position: relative; width: 100%; aspect-ratio: 960 / 560; }
.bio2-canvas-wrap svg { width: 100%; height: 100%; display: block; }
.bio2-canvas-wrap canvas { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 2; pointer-events: none; }
.bio2-cell-cap { text-align: center; font: 10px/1.3 var(--font-mono); color: var(--text-muted); margin-top: 4px; }
.bio2-drawer { display: grid; gap: 10px; min-width: 0; }
.bio2-section { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); padding: 12px; display: grid; gap: 8px; min-width: 0; }
.bio2-section h3 { margin: 0; font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--text-secondary); }
.bio2-seg { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.bio2-seg-btn { min-height: 34px; padding: 4px 8px; font-size: 12px; line-height: 1.25; color: var(--text-secondary); border: 1px solid var(--border-subtle); background: var(--bg-bench); border-radius: var(--radius-md); cursor: pointer; }
.bio2-seg-btn.active { background: var(--accent-primary); border-color: var(--accent-primary); color: #0B0F14; font-weight: 700; }
.bio2-control { display: grid; gap: 2px; min-width: 0; }
.bio2-control-head { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; color: var(--text-secondary); }
.bio2-control-head output { color: var(--accent-primary); font-family: var(--font-mono); white-space: nowrap; }
.bio2-control input[type="range"] { margin: 0; }
.bio2-toggles { display: grid; gap: 8px; }
.bio2-toggle { display: flex; align-items: center; gap: 9px; font-size: 13px; color: var(--text-secondary); cursor: pointer; }
.bio2-toggle input { width: 17px; height: 17px; accent-color: var(--accent-primary); flex: none; }
.bio2-status { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 8px 11px; border-radius: var(--radius-md); border: 1px solid var(--border-subtle); font: 11.5px/1.45 var(--font-mono); color: var(--text-secondary); background: var(--bg-bench); }
.bio2-status.good { border-color: var(--accent-success); color: var(--accent-success); }
.bio2-status.warn { border-color: var(--accent-amber); color: var(--accent-amber); }
.bio2-status.fault { border-color: var(--accent-fault); color: var(--accent-fault); }
.bio2-telemetry { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.bio2-telemetry div { padding: 7px 9px; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); background: var(--bg-bench); min-width: 0; }
.bio2-telemetry span { display: block; font-size: 10.5px; letter-spacing: .02em; color: var(--text-muted); }
.bio2-telemetry strong { display: block; font: 600 12.5px var(--font-mono); color: var(--text-primary); overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.bio2-faults { display: grid; gap: 8px; }
.bio2-fault { border: 1px solid var(--accent-fault); border-radius: var(--radius-md); padding: 10px 12px; background: rgba(244, 63, 94, .08); font-size: 12px; color: var(--text-primary); }
.bio2-fault.warning { border-color: var(--accent-amber); background: rgba(245, 158, 11, .08); }
.bio2-fault strong { display: block; color: var(--accent-fault); font-size: 11px; letter-spacing: .05em; }
.bio2-fault.warning strong { color: var(--accent-amber); }
.bio2-fault p { margin: 4px 0 0; color: var(--text-secondary); line-height: 1.45; }
.bio2-advisory { margin: 0; font-size: 12px; color: var(--accent-amber); line-height: 1.45; }
.bio2-help { margin: 0; font-size: 11px; line-height: 1.4; color: var(--text-muted); }
@media (max-width: 1000px) { .bio2-layout { grid-template-columns: minmax(0, 1fr); } }
`;

export function primerDiagram() {
  const root = svgRoot("0 0 960 300", "Stages of mitosis in an onion root tip", "primer-diagram");
  const stages = [
    ["INTERPHASE", "intact nucleus + nucleolus", (g) => {
      g.append(rect(-26, -22, 52, 44, { rx: 4, fill: "var(--inst-glass-fill)", stroke: "var(--accent-primary)", "stroke-width": 2 }));
      g.append(rect(-22, -18, 44, 36, { rx: 3, fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": 1 }));
      g.append(circle(0, -4, 9, { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 1.5 }));
      g.append(circle(0, -4, 3, { fill: "var(--accent-amber)" }));
    }],
    ["PROPHASE", "condensing threads", (g) => {
      g.append(rect(-26, -22, 52, 44, { rx: 4, fill: "var(--inst-glass-fill)", stroke: "var(--accent-primary)", "stroke-width": 2, "stroke-dasharray": "4 3" }));
      g.append(rect(-22, -18, 44, 36, { rx: 3, fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": 1 }));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        g.append(line(Math.cos(a) * 4, Math.sin(a) * 4 - 4, Math.cos(a) * 12, Math.sin(a) * 12 - 4, { stroke: "var(--accent-positive)", "stroke-width": 1.5 }));
      }
    }],
    ["METAPHASE", "chromosomes at equator", (g) => {
      g.append(rect(-26, -22, 52, 44, { rx: 4, fill: "var(--inst-glass-fill)", stroke: "var(--accent-primary)", "stroke-width": 2 }));
      g.append(rect(-22, -18, 44, 36, { rx: 3, fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": 1 }));
      g.append(line(-22, 0, 22, 0, { stroke: "var(--text-muted)", "stroke-width": 1, "stroke-dasharray": "3 3" }));
      for (let i = -2; i <= 2; i++) {
        g.append(rect(i * 6 - 2, -3, 4, 6, { fill: "var(--accent-positive)", stroke: "none" }));
      }
    }],
    ["ANAPHASE", "chromatids to poles", (g) => {
      g.append(rect(-26, -22, 52, 44, { rx: 4, fill: "var(--inst-glass-fill)", stroke: "var(--accent-primary)", "stroke-width": 2 }));
      g.append(rect(-22, -18, 44, 36, { rx: 3, fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": 1 }));
      for (const s of [-1, 1]) {
        for (let i = 0; i < 2; i++) {
          g.append(rect(s * (10 + i * 6) - 2, -2, 4, 4, { fill: "var(--accent-positive)" }));
        }
      }
    }],
    ["TELOPHASE", "cell plate forming", (g) => {
      g.append(rect(-26, -22, 52, 44, { rx: 4, fill: "var(--inst-glass-fill)", stroke: "var(--accent-primary)", "stroke-width": 2 }));
      g.append(rect(-22, -18, 44, 36, { rx: 3, fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": 1 }));
      g.append(circle(-12, 0, 8, { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 1.5 }));
      g.append(circle(12, 0, 8, { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 1.5 }));
      g.append(line(-20, 0, 20, 0, { stroke: "var(--accent-success)", "stroke-width": 2, "stroke-dasharray": "3 2" }));
    }]
  ];
  const xs = [100, 290, 480, 670, 860];
  stages.forEach(([name, note, draw], i) => {
    const cx = xs[i];
    const cy = 150;
    const g = group({ transform: `translate(${cx}, ${cy})` });
    draw(g);
    root.append(g);
    root.append(text(name, cx, cy - 52, { fill: "var(--text-primary)", "font-size": 13, "font-family": "var(--font-mono)", "font-weight": 700, "text-anchor": "middle" }));
    root.append(text(note, cx, cy + 52, { fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }));
    if (i < 4) {
      root.append(line(cx + 38, cy, xs[i + 1] - 38, cy, { stroke: "var(--border-subtle)", "stroke-width": 1.2, "stroke-dasharray": "4 4" }));
    }
  });
  root.append(text("MITOTIC INDEX = (prophase + metaphase + anaphase + telophase) / total cells x 100", 480, 260, { fill: "var(--text-muted)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" }));
  return root;
}

export function mount(container, api) {
  const root = h("div", { class: "bio2-lab" });
  const style = h("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  // SVG bench
  const boardSvg = document.createElementNS(SVG_NS, "svg");
  boardSvg.setAttribute("viewBox", "0 0 960 560");
  boardSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  boardSvg.classList.add("instrument-svg");

  // microscope chassis (all outside FOV ring: center 480,260 r150)
  const chassis = document.createElementNS(SVG_NS, "g");
  // eyepiece (raised so it clears FIELD OF VIEW label)
  chassis.append(el("rect", { x: 440, y: 18, width: 80, height: 50, rx: 8, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }));
  chassis.append(el("text", { x: 480, y: 46, fill: "var(--text-secondary)", "font-size": 10, "font-family": "var(--font-mono)", "text-anchor": "middle", text: "EYEPIECE" }));
  // body tube (stops at top of FOV ring y=110)
  chassis.append(el("rect", { x: 460, y: 100, width: 40, height: 12, rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }));
  // stage (below FOV ring bottom y=410)
  chassis.append(el("rect", { x: 200, y: 420, width: 560, height: 24, rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }));
  // base
  chassis.append(el("rect", { x: 260, y: 500, width: 440, height: 24, rx: 8, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }));
  // OBJ badge outside FOV ring (upper-left)
  chassis.append(el("rect", { x: 60, y: 48, width: 62, height: 22, rx: 6, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 }));
  chassis.append(el("text", { x: 91, y: 63, fill: "var(--inst-ink)", "font-size": 10, "font-family": "var(--font-mono)", "text-anchor": "middle", text: "OBJ" }));
  boardSvg.append(chassis);

  // field of view circle
  const fovG = document.createElementNS(SVG_NS, "g");
  fovG.append(el("circle", { cx: 480, cy: 260, r: 150, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }));
  fovG.append(el("text", { x: 480, y: 92, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle", text: "FIELD OF VIEW" }));
  boardSvg.append(fovG);

  // magnification badge
  const magBadge = el("text", { x: 820, y: 60, fill: "var(--accent-primary)", "font-size": 16, "font-family": "var(--font-mono)", "font-weight": 700, "text-anchor": "middle", text: "400×" });
  boardSvg.append(magBadge);

  // stain timer indicator
  const stainText = el("text", { x: 820, y: 90, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle", text: "Stain: 4.0 min" });
  boardSvg.append(stainText);

  // fault badge
  const faultBadge = el("text", { x: 480, y: 540, fill: "var(--accent-fault)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle", text: "" });
  boardSvg.append(faultBadge);

  // stage pan handle (interactive)
  const handleG = document.createElementNS(SVG_NS, "g");
  handleG.setAttribute("transform", "translate(120, 420)");
  const handleRect = el("rect", { x: -18, y: -12, width: 36, height: 24, rx: 6, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 });
  handleRect.setAttribute("data-interactive-handle", "");
  handleRect.setAttribute("tabindex", "0");
  handleRect.setAttribute("role", "slider");
  handleRect.setAttribute("aria-label", "Stage pan X / Y");
  handleRect.setAttribute("aria-valuemin", "-10");
  handleRect.setAttribute("aria-valuemax", "10");
  handleRect.style.cursor = "grab";
  handleG.append(handleRect);
  handleG.append(el("text", { x: 0, y: 4, fill: "var(--inst-ink)", "font-size": 9, "font-family": "var(--font-mono)", "text-anchor": "middle", text: "PAN" }));
  boardSvg.append(handleG);

  // scale bar (inside base, clear of y=500 top stroke)
  boardSvg.append(el("line", { x1: 260, y1: 528, x2: 360, y2: 528, stroke: "var(--text-secondary)", "stroke-width": 2 }));
  boardSvg.append(el("text", { x: 310, y: 518, fill: "var(--text-secondary)", "font-size": 10, "font-family": "var(--font-mono)", "text-anchor": "middle", text: "100 µm" }));

  // loupe
  const loupeG = document.createElementNS(SVG_NS, "g");
  loupeG.setAttribute("data-loupe", "true");
  loupeG.setAttribute("data-loupe-value", "");
  const loupeR = 65;
  const loupeCx = 820, loupeCy = 260;
  const clipIdL = `bio-loupe-clip-${Math.random().toString(36).slice(2)}`;
  const defsL = document.createElementNS(SVG_NS, "defs");
  const clipL = document.createElementNS(SVG_NS, "clipPath");
  clipL.setAttribute("id", clipIdL);
  const clipCircleL = document.createElementNS(SVG_NS, "circle");
  clipCircleL.setAttribute("cx", loupeCx); clipCircleL.setAttribute("cy", loupeCy); clipCircleL.setAttribute("r", String(loupeR - 8));
  clipL.append(clipCircleL);
  defsL.append(clipL);
  boardSvg.append(defsL);
  loupeG.append(el("circle", { cx: loupeCx, cy: loupeCy, r: loupeR, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }));
  const loupeScaleG = document.createElementNS(SVG_NS, "g");
  loupeScaleG.setAttribute("clip-path", `url(#${clipIdL})`);
  loupeG.append(loupeScaleG);
  const loupeReadout = el("text", { x: loupeCx, y: loupeCy + loupeR - 8, fill: "var(--text-primary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle", text: "Interphase" });
  loupeG.append(loupeReadout);
  boardSvg.append(loupeG);

  // canvas wrap
  const canvas = document.createElement("canvas");
  canvas.style.position = "absolute";
  canvas.style.inset = "0";
  canvas.style.width = "100%";
  canvas.style.height = "100%";
  canvas.style.zIndex = "2";
  canvas.style.pointerEvents = "none";
  const canvasWrap = document.createElement("div");
  canvasWrap.className = "bio2-canvas-wrap";
  canvasWrap.append(boardSvg, canvas);

  const bench = h("section", { class: "bio2-bench", "aria-label": "Compound microscope bench — onion root tip mitosis" },
    h("div", { class: "bio2-bench-head" },
      h("div", { class: "bio2-bench-title" },
        h("span", { class: "badge teal", text: "Microscopy Bench" }),
        h("strong", { text: "Acetocarmine-stained onion root tip" })
      ),
      h("span", { class: "bio2-bench-hint", text: "Fine focus only at 40× / 100× — coarse knob cracks the slide" })
    ),
    h("div", { class: "bio2-stage" },
      canvasWrap,
      h("span", { class: "bio2-cell-cap", text: "Drag stage handle or use arrows to pan the tissue; loupe shows magnified cell" })
    )
  );

  // controls drawer (minimal)
  const statusEl = h("div", { class: "bio2-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "bio2-faults", role: "alert" });
  const advisoryHost = h("div");

  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const format = (value) => `${Number(value).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    const control = h("label", { class: "bio2-control" },
      h("span", { class: "bio2-control-head" }, h("span", { text: label }), output),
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

  const eyepieceButtons = [[10, "10×"], [15, "15×"]].map(([value, label]) => {
    const button = h("button", { type: "button", class: "bio2-seg-btn", "data-seg": "eyepiece", "data-value": value, text: label });
    button.addEventListener("click", () => { api.dispatch({ type: "set", key: "eyepiece", value }); api.playSound("click"); });
    return button;
  });
  const objectiveButtons = [[40, "40×"], [100, "100×"]].map(([value, label]) => {
    const button = h("button", { type: "button", class: "bio2-seg-btn", "data-seg": "objective", "data-value": value, text: label });
    button.addEventListener("click", () => { api.dispatch({ type: "set", key: "objective", value }); api.playSound("click"); });
    return button;
  });

  const controlsSection = h("section", { class: "bio2-section" },
    h("h3", { text: "Optics & Stage" }),
    h("div", { class: "bio2-seg", role: "group", "aria-label": "Eyepiece" },
      h("span", { class: "bio2-seg-label", text: "EYEPIECE" }), eyepieceButtons
    ),
    h("div", { class: "bio2-seg", role: "group", "aria-label": "Objective" },
      h("span", { class: "bio2-seg-label", text: "OBJECTIVE" }), objectiveButtons
    ),
    makeSlider({ key: "stageX", label: "Stage X", unit: "mm", min: -10, max: 10, step: 0.5, digits: 1 }),
    makeSlider({ key: "stageY", label: "Stage Y (meristem ↑)", unit: "mm", min: -10, max: 10, step: 0.5, digits: 1 }),
    makeSlider({ key: "fineFocus", label: "Fine focus", unit: "a.u.", min: 0, max: 1, step: 0.01, digits: 2 }),
    makeSlider({ key: "stainMinutes", label: "Staining time", unit: "min", min: 1, max: 10, step: 0.5, digits: 1 })
  );

  const telemetryRefs = new Map();
  const telemetry = h("div", { class: "bio2-telemetry" },
    [["totalMagnification", "Total magnification"], ["zone", "Specimen zone"], ["totalCells", "Total cells"], ["mitoticIndexPct", "Mitotic index"]].map(([key, label]) => {
      const valueEl = h("strong", { text: "—" });
      telemetryRefs.set(key, valueEl);
      return h("div", {}, h("span", { text: label }), valueEl);
    })
  );

  const drawer = h("aside", { class: "bio2-drawer", "aria-label": "Microscopy controls and telemetry" },
    statusEl, faultHost, advisoryHost, controlsSection, telemetry
  );
  root.append(h("div", { class: "bio2-layout" }, bench, drawer));

  const initial = api.getState();

  let currentDerived = evaluate(initial);
  let currentStageX = initial.stageX;
  let currentStageY = initial.stageY;
  let dragging = false;
  let dragStartX = 0, dragStartY = 0;
  let dragStartStageX = 0, dragStartStageY = 0;

  // loupe dynamic stage renderer
  function drawLoupeStage(stage, stain) {
    loupeScaleG.replaceChildren();
    const cx = loupeCx, cy = loupeCy;
    const wall = "var(--accent-primary)";
    const chrom = "var(--accent-positive)";
    const amber = "var(--accent-amber)";
    const green = "var(--accent-success)";
    const s = Number(stain) || 4;
    let tintFill = "var(--inst-glass-fill)";
    let tintAlpha = 0.0;
    let chromAlpha = 0.9;
    if (s < 2.5) { tintFill = "var(--text-muted)"; tintAlpha = 0.22; chromAlpha = 0.3; }
    else if (s > 6) { tintFill = "var(--accent-fault)"; tintAlpha = 0.5; chromAlpha = 0.95; }
    loupeScaleG.append(el("rect", { x: cx - 32, y: cy - 22, width: 64, height: 44, rx: 4, fill: "var(--inst-glass-fill)", stroke: wall, "stroke-width": 2 }));
    loupeScaleG.append(el("rect", { x: cx - 28, y: cy - 18, width: 56, height: 36, rx: 3, fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": 1 }));
    const stageKey = String(stage || "interphase").toLowerCase();
    if (stageKey === "interphase") {
      loupeScaleG.append(el("circle", { cx, cy: cy - 4, r: 9, fill: "none", stroke: amber, "stroke-width": 1.5 }));
      loupeScaleG.append(el("circle", { cx, cy: cy - 4, r: 3, fill: amber }));
    } else if (stageKey === "prophase") {
      loupeScaleG.append(el("rect", { x: cx - 10, y: cy - 10, width: 20, height: 14, rx: 2, fill: "none", stroke: chrom, "stroke-width": 1.5, "stroke-dasharray": "3 2" }));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        loupeScaleG.append(el("line", { x1: cx + Math.cos(a) * 4, y1: cy - 4 + Math.sin(a) * 4, x2: cx + Math.cos(a) * 12, y2: cy - 4 + Math.sin(a) * 12, stroke: chrom, "stroke-width": 1.5 }));
      }
    } else if (stageKey === "metaphase") {
      loupeScaleG.append(el("line", { x1: cx - 26, y1: cy, x2: cx + 26, y2: cy, stroke: "var(--text-muted)", "stroke-width": 1, "stroke-dasharray": "3 3" }));
      for (let i = -2; i <= 2; i++) loupeScaleG.append(el("rect", { x: cx + i * 6 - 2, y: cy - 3, width: 4, height: 6, fill: chrom }));
      loupeScaleG.append(el("line", { x1: cx - 26, y1: cy - 18, x2: cx, y2: cy, stroke: "var(--text-muted)", "stroke-width": 0.8 }));
      loupeScaleG.append(el("line", { x1: cx + 26, y1: cy - 18, x2: cx, y2: cy, stroke: "var(--text-muted)", "stroke-width": 0.8 }));
    } else if (stageKey === "anaphase") {
      for (const sg of [-1, 1]) {
        loupeScaleG.append(el("rect", { x: cx + sg * 10 - 2, y: cy - 2, width: 4, height: 4, fill: chrom }));
        loupeScaleG.append(el("rect", { x: cx + sg * 16 - 2, y: cy - 2, width: 4, height: 4, fill: chrom }));
      }
      loupeScaleG.append(el("line", { x1: cx - 24, y1: cy, x2: cx - 8, y2: cy, stroke: "var(--text-muted)", "stroke-width": 0.8 }));
      loupeScaleG.append(el("line", { x1: cx + 8, y1: cy, x2: cx + 24, y2: cy, stroke: "var(--text-muted)", "stroke-width": 0.8 }));
    } else if (stageKey === "telophase") {
      loupeScaleG.append(el("circle", { cx: cx - 12, cy, r: 8, fill: "none", stroke: amber, "stroke-width": 1.5 }));
      loupeScaleG.append(el("circle", { cx: cx + 12, cy, r: 8, fill: "none", stroke: amber, "stroke-width": 1.5 }));
      loupeScaleG.append(el("line", { x1: cx - 20, y1: cy, x2: cx + 20, y2: cy, stroke: green, "stroke-width": 2, "stroke-dasharray": "3 2" }));
    }
    // stain tint overlay (reflects understained / overstained regime)
    loupeScaleG.append(el("rect", { x: cx - 32, y: cy - 22, width: 64, height: 44, rx: 4, fill: tintFill, opacity: tintAlpha, "pointer-events": "none" }));
    // ticks
    for (let i = 0; i <= 10; i++) {
      const y = cy - 40 + i * 8;
      loupeScaleG.append(el("line", { x1: cx + 32, y1: y, x2: cx + (i % 5 === 0 ? 44 : 38), y2: y, stroke: "var(--text-secondary)", "stroke-width": i % 5 === 0 ? 1.2 : 0.6 }));
    }
    loupeReadout.textContent = stageKey.charAt(0).toUpperCase() + stageKey.slice(1);
    loupeG.setAttribute("data-loupe-value", s);
  }

  // canvas
  let canvasLifecycle = null;
  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    const scale = Math.min(width / 960, height / 560);
    const ox = (width - 960 * scale) / 2;
    const oy = (height - 560 * scale) / 2;
    const toX = (vx) => ox + vx * scale;
    const toY = (vy) => oy + vy * scale;

    const wallColor = getCssVar("--accent-primary", "#2DD4BF");
    const chromColor = getCssVar("--accent-positive", "#EF4444");
    const stain = currentDerived.stainMinutes || 4;
    let stainAlpha = 0.9;
    let nucleusFill = chromColor;
    let wallAlpha = 0.9;
    let cytoplasmWash = null;
    if (stain < 2.5) {
      stainAlpha = 0.25;
      nucleusFill = getCssVar("--text-muted", "#6B7E99");
      wallAlpha = 0.45;
      cytoplasmWash = { color: getCssVar("--text-muted", "#6B7E99"), alpha: 0.22 };
    } else if (stain > 6) {
      stainAlpha = 0.95;
      nucleusFill = getCssVar("--accent-fault", "#F43F5E");
      wallAlpha = 0.7;
      cytoplasmWash = { color: getCssVar("--accent-fault", "#F43F5E"), alpha: 0.5 };
    }

    // field aperture clip
    ctx.save();
    ctx.beginPath();
    ctx.arc(toX(480), toY(260), 150 * scale, 0, Math.PI * 2);
    ctx.clip();

    // cytoplasm wash for overstained/understained regimes
    if (cytoplasmWash) {
      ctx.save();
      ctx.globalAlpha = cytoplasmWash.alpha;
      ctx.fillStyle = cytoplasmWash.color;
      ctx.fillRect(toX(330), toY(110), toX(630) - toX(330), toY(410) - toY(110));
      ctx.restore();
    }

    const radius = 130;
    const cells = currentDerived.fieldCells || [];
    const elongation = currentDerived.zone === "elongation";

    for (const cell of cells) {
      const px = toX(480 + (cell.x * radius));
      const py = toY(260 + (cell.y * radius));
      // use simpler brick sizes
      const bw = Math.max(6, (elongation ? 10 : 14) * scale);
      const bh = Math.max(4, (elongation ? 13 : 9) * scale);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(cell.angle || 0);
      ctx.globalAlpha = wallAlpha;
      ctx.strokeStyle = wallColor;
      ctx.lineWidth = 1.2 * scale;
      ctx.strokeRect(-bw / 2, -bh / 2, bw, bh);
      // middle lamella gap (inner rect)
      ctx.globalAlpha = 0.4;
      ctx.strokeRect(-bw / 2 + 1, -bh / 2 + 1, bw - 2, bh - 2);
      // nucleus / chromatin
      ctx.globalAlpha = stainAlpha;
      ctx.fillStyle = nucleusFill;
      const phase = cell.phase;
      if (phase === "interphase") {
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2, 4 * scale), 0, Math.PI * 2);
        ctx.fill();
      } else if (phase === "prophase") {
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(2, 4 * scale), 0, Math.PI * 2);
        ctx.stroke();
        for (let i = 0; i < 3; i++) {
          ctx.beginPath();
          ctx.arc((i - 1) * 3 * scale, 0, 1.5 * scale, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (phase === "metaphase") {
        ctx.fillRect(-6 * scale, -1.5 * scale, 12 * scale, 3 * scale);
      } else if (phase === "anaphase") {
        ctx.fillRect(-8 * scale, -1 * scale, 5 * scale, 2 * scale);
        ctx.fillRect(3 * scale, -1 * scale, 5 * scale, 2 * scale);
      } else if (phase === "telophase") {
        ctx.beginPath();
        ctx.arc(-4 * scale, 0, 3 * scale, 0, Math.PI * 2);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(4 * scale, 0, 3 * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // stain diffusion wave animation
    const t = (elapsed % 2000) / 2000;
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = chromColor;
    ctx.beginPath();
    ctx.arc(toX(480), toY(260), 40 * scale + t * 80 * scale, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.restore();
  };

  canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });

  const resizeCanvasFn = () => {
    const rect = canvasWrap.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      try { canvasLifecycle.resize(); } catch (_) {}
    }
  };
  const roDisconnect = observeCanvasResize(canvas, () => resizeCanvasFn());
  canvasLifecycle.start();

  // handle events
  function updateHandleReadout() {
    handleRect.setAttribute("aria-valuenow", String(currentStageX));
    handleRect.setAttribute("aria-valuetext", `X ${Number(currentStageX).toFixed(1)} mm, Y ${Number(currentStageY).toFixed(1)} mm`);
  }

  function syncHandleTransform() {
    const hx = 120 + (currentStageX || 0) * 8;
    const hy = 420 - (currentStageY || 0) * 8;
    handleG.setAttribute("transform", `translate(${hx}, ${hy})`);
  }

  function onPointerDown(e) {
    dragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragStartStageX = currentStageX;
    dragStartStageY = currentStageY;
    handleRect.style.cursor = "grabbing";
    const captureTarget = e.currentTarget;
    try { if (captureTarget && typeof captureTarget.setPointerCapture === "function") captureTarget.setPointerCapture(e.pointerId); } catch (_) {}
  }
  function onPointerMove(e) {
    if (!dragging) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    const newX = clampNumber(dragStartStageX + dx / 30, -10, 10);
    const newY = clampNumber(dragStartStageY - dy / 30, -10, 10);
    const snappedX = Math.round(newX * 2) / 2;
    const snappedY = Math.round(newY * 2) / 2;
    api.dispatch({ type: "set", key: "stageX", value: snappedX });
    api.dispatch({ type: "set", key: "stageY", value: snappedY });
    currentStageX = snappedX;
    currentStageY = snappedY;
    currentDerived = evaluate(api.getState());
    syncHandleTransform();
    api.playSound("click");
  }
  function onPointerUp(e) {
    dragging = false;
    handleRect.style.cursor = "grab";
    const captureTarget = (e && e.currentTarget) ? e.currentTarget : handleRect;
    try { if (captureTarget && typeof captureTarget.releasePointerCapture === "function") captureTarget.releasePointerCapture(e.pointerId); } catch (_) {}
  }
  handleRect.addEventListener("pointerdown", onPointerDown);
  handleRect.addEventListener("pointermove", onPointerMove);
  handleRect.addEventListener("pointerup", onPointerUp);
  handleRect.addEventListener("pointercancel", onPointerUp);
  boardSvg.addEventListener("pointerdown", onPointerDown);
  boardSvg.addEventListener("pointermove", onPointerMove);
  boardSvg.addEventListener("pointerup", onPointerUp);
  boardSvg.addEventListener("pointercancel", onPointerUp);
  document.addEventListener("pointermove", onPointerMove);
  document.addEventListener("pointerup", onPointerUp);

  function keyHandler(e) {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "BUTTON")) return;
    let dx = 0, dy = 0;
    if (e.key === "ArrowRight") dx = 0.5;
    else if (e.key === "ArrowLeft") dx = -0.5;
    else if (e.key === "ArrowUp") dy = 0.5;
    else if (e.key === "ArrowDown") dy = -0.5;
    if (dx !== 0 || dy !== 0) {
      e.preventDefault();
      const newX = clampNumber(currentStageX + dx, -10, 10);
      const newY = clampNumber(currentStageY + dy, -10, 10);
      api.dispatch({ type: "set", key: "stageX", value: newX });
      api.dispatch({ type: "set", key: "stageY", value: newY });
      currentStageX = newX;
      currentStageY = newY;
      currentDerived = evaluate(api.getState());
      syncHandleTransform();
      api.playSound("click");
    }
  }
  handleRect.addEventListener("keydown", keyHandler);
  boardSvg.addEventListener("keydown", keyHandler);

  const resetFaultsButton = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults / Replace Slide",
    onclick: () => { api.dispatch({ type: "resetFaults" }); api.playSound("click"); api.showToast("Faults cleared — remount a fresh root tip"); }
  });

  function syncControls(state) {
    for (const [key, control] of sliders) {
      const value = Number(state[key]);
      if (document.activeElement !== control.input || Number(control.input.value) !== value) {
        control.input.value = String(value);
      }
      control.output.textContent = control.format(value);
    }
    for (const button of eyepieceButtons) {
      const active = Number(button.dataset.value) === state.eyepiece;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    for (const button of objectiveButtons) {
      const active = Number(button.dataset.value) === state.objective;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
  }

  function renderFaults(derived) {
    faultHost.replaceChildren();
    if (!derived.faults.length) {
      resetFaultsButton.hidden = true;
      faultHost.append(resetFaultsButton);
      return;
    }
    resetFaultsButton.hidden = false;
    for (const fault of derived.faults) {
      faultHost.append(h("div", { class: `bio2-fault${fault.severity === "warning" ? " warning" : ""}`, "data-fault": fault.code },
        h("strong", { text: FAULT_TITLES[fault.code] || fault.code.toUpperCase() }),
        h("p", { text: `${fault.message} ${fault.hint}` })
      ));
    }
    faultHost.append(resetFaultsButton);
  }

  let previousFaultSignature = "";
  let previousFaultSoundSig = "";
  function render(state, providedDerived) {
    const derived = providedDerived || evaluate(state);
    syncControls(state);

    currentDerived = derived;
    currentStageX = state.stageX;
    currentStageY = state.stageY;

    // update SVG readouts
    magBadge.textContent = `${derived.totalMagnification}×`;
    stainText.textContent = `Stain: ${Number(state.stainMinutes).toFixed(1)} min`;
    const critical = derived.faults.find((f) => f.severity === "critical");
    const faultSig = derived.faults.map((f) => f.code).join("|");
    if (faultSig && faultSig !== previousFaultSoundSig) {
      api.playSound("fault");
    }
    previousFaultSoundSig = faultSig;
    faultBadge.textContent = critical ? FAULT_TITLES[critical.code] || critical.code.toUpperCase() : (derived.faults.length ? FAULT_TITLES[derived.faults[0].code] || derived.faults[0].code.toUpperCase() : "");
    // dynamic loupe stage
    const featuredPhase = (derived.fieldCells && derived.fieldCells.length)
      ? (derived.fieldCells.find(c => c.phase !== "interphase")?.phase || "interphase")
      : "interphase";
    drawLoupeStage(featuredPhase, derived.stainMinutes);
    updateHandleReadout();
    syncHandleTransform();

    // telemetry
    telemetryRefs.get("totalMagnification").textContent = `${derived.totalMagnification}×`;
    telemetryRefs.get("zone").textContent = derived.zoneLabel;
    telemetryRefs.get("totalCells").textContent = String(derived.totalCells);
    telemetryRefs.get("mitoticIndexPct").textContent = `${derived.mitoticIndexPct.toFixed(2)} %`;

    // status
    if (critical) {
      statusEl.className = "bio2-status fault";
      statusEl.textContent = `FAULT — ${critical.message}`;
    } else if (derived.canLog) {
      statusEl.className = "bio2-status good";
      statusEl.textContent = `FIELD VALID — ${derived.totalCells} cells, ${derived.dividingCells} dividing — MI ${derived.mitoticIndexPct.toFixed(2)}%`;
    } else if (derived.logBlockReason) {
      statusEl.className = "bio2-status warn";
      statusEl.textContent = `BLOCKED — ${derived.logBlockReason}`;
    } else {
      statusEl.className = "bio2-status";
      statusEl.textContent = "ADJUST — Bring the field into focus over the meristem";
    }

    renderFaults(derived);
    advisoryHost.replaceChildren();
    if (!derived.canLog && !critical && derived.logBlockReason) {
      advisoryHost.append(h("p", { class: "bio2-advisory", text: derived.logBlockReason }));
    }
    advisoryHost.append(h("p", { class: "bio2-help", text: "Log ≥3 meristem fields at 400×; the record graphs dividing vs total cells." }));
  }

  return {
    render,
    resize() {
      try { canvasLifecycle && canvasLifecycle.resize(); } catch (_) {}
    },
    destroy() {
      try { canvasLifecycle && canvasLifecycle.destroy(); } catch (_) {}
      try { roDisconnect && roDisconnect(); } catch (_) {}
      try { handleRect.removeEventListener("pointerdown", onPointerDown); } catch (_) {}
      try { handleRect.removeEventListener("pointermove", onPointerMove); } catch (_) {}
      try { handleRect.removeEventListener("pointerup", onPointerUp); } catch (_) {}
      try { handleRect.removeEventListener("pointercancel", onPointerUp); } catch (_) {}
      try { handleRect.removeEventListener("keydown", keyHandler); } catch (_) {}
      try { boardSvg.removeEventListener("pointerdown", onPointerDown); } catch (_) {}
      try { boardSvg.removeEventListener("pointermove", onPointerMove); } catch (_) {}
      try { boardSvg.removeEventListener("pointerup", onPointerUp); } catch (_) {}
      try { boardSvg.removeEventListener("pointercancel", onPointerUp); } catch (_) {}
      try { boardSvg.removeEventListener("keydown", keyHandler); } catch (_) {}
      try { document.removeEventListener("pointermove", onPointerMove); } catch (_) {}
      try { document.removeEventListener("pointerup", onPointerUp); } catch (_) {}
      style.remove();
      root.remove();
    }
  };
}
