import { evaluate, CONSTANTS } from "./sim.js";
import { clampNumber } from "../../../instruments/instrument_math.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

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

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    node.setAttribute(key, String(value));
  }
  return node;
}

const FAULT_TITLES = {
  missing_dilute_h2so4_brown_mno2: "DILUTE H₂SO₄ MISSING — BROWN MnO₂",
  temperature_too_low_oxalic_slow: "OXALIC ACID TOO COLD",
  endpoint_overshoot_deep_magenta: "ENDPOINT OVERSHOT — DEEP MAGENTA",
  wrong_meniscus_read_upper_vs_lower: "WRONG MENISCUS — READ UPPER EDGE"
};

const ENDPOINT_LABELS = {
  colourless: "Colourless",
  pale_pink: "Pale pink",
  deep_magenta: "Deep magenta",
  brown_mno2: "Brown MnO2"
};

const KMNO4_COLOR = "#7a1b6c";

const STYLE_TEXT = `
.ck-lab { display: grid; gap: 14px; min-width: 0; }
.ck-layout { display: grid; grid-template-columns: minmax(0, 1fr) 356px; gap: 16px; align-items: start; }
.ck-bench { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); overflow: hidden; min-width: 0; }
.ck-bench-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--border-subtle); flex-wrap: wrap; }
.ck-bench-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ck-bench-title strong { font-size: 12px; color: var(--text-primary); letter-spacing: .02em; }
.ck-bench-hint { font-size: 11px; color: var(--text-muted); font-family: var(--font-mono); }
.ck-stage { padding: 10px 12px 12px; background: radial-gradient(circle at 50% 20%, #1a2532, var(--bg-bench) 78%); display: grid; gap: 8px; min-width: 0; }
.ck-canvas-wrap { position: relative; width: 100%; aspect-ratio: 960 / 560; }
.ck-canvas-wrap svg { width: 100%; height: 100%; display: block; }
.ck-canvas-wrap canvas { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 2; pointer-events: none; }
.ck-cell-cap { text-align: center; font: 10px/1.3 var(--font-mono); color: var(--text-muted); margin-top: 4px; }
.ck-drawer { display: grid; gap: 10px; min-width: 0; }
.ck-section { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); padding: 12px; display: grid; gap: 8px; min-width: 0; }
.ck-section h3 { margin: 0; font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--text-secondary); }
.ck-seg { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.ck-seg-btn { min-height: 34px; padding: 4px 8px; font-size: 12px; line-height: 1.25; color: var(--text-secondary); }
.ck-seg-btn.active { background: var(--accent-primary); border-color: var(--accent-primary); color: #0B0F14; font-weight: 700; }
.ck-control { display: grid; gap: 2px; min-width: 0; }
.ck-control-head { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; color: var(--text-secondary); }
.ck-control-head output { color: var(--accent-primary); font-family: var(--font-mono); white-space: nowrap; }
.ck-control input[type="range"] { margin: 0; }
.ck-nudges { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.ck-nudges button { min-height: 30px; padding: 3px 6px; font: 12px var(--font-mono); }
.ck-toggles { display: grid; gap: 8px; }
.ck-toggle { display: flex; align-items: center; gap: 9px; font-size: 13px; color: var(--text-secondary); cursor: pointer; }
.ck-toggle input { width: 17px; height: 17px; accent-color: var(--accent-primary); flex: none; }
.ck-status { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 8px 11px; border-radius: var(--radius-md); border: 1px solid var(--border-subtle); font: 11.5px/1.45 var(--font-mono); color: var(--text-secondary); background: var(--bg-bench); }
.ck-status.good { border-color: var(--accent-success); color: var(--accent-success); }
.ck-status.warn { border-color: var(--accent-amber); color: var(--accent-amber); }
.ck-status.fault { border-color: var(--accent-fault); color: var(--accent-fault); }
.ck-telemetry { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.ck-telemetry div { padding: 7px 9px; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); background: var(--bg-bench); min-width: 0; }
.ck-telemetry span { display: block; font-size: 10.5px; letter-spacing: .02em; color: var(--text-muted); }
.ck-telemetry strong { display: block; font: 600 12.5px var(--font-mono); color: var(--text-primary); overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.ck-faults { display: grid; gap: 8px; }
.ck-fault { border: 1px solid var(--accent-fault); border-radius: var(--radius-md); padding: 10px 12px; background: rgba(244, 63, 94, .08); font-size: 12px; color: var(--text-primary); }
.ck-fault.warning { border-color: var(--accent-amber); background: rgba(245, 158, 11, .08); }
.ck-fault strong { display: block; color: var(--accent-fault); font-size: 11px; letter-spacing: .05em; }
.ck-fault.warning strong { color: var(--accent-amber); }
.ck-fault p { margin: 4px 0 0; color: var(--text-secondary); line-height: 1.45; }
.ck-advisory { margin: 0; font-size: 12px; color: var(--accent-amber); line-height: 1.45; }
.ck-help { margin: 0; font-size: 11px; line-height: 1.4; color: var(--text-muted); }
@media (max-width: 1000px) { .ck-layout { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 600px) {
  .ck-row-top { grid-template-columns: minmax(0, 1fr); }
  .ck-bench-hint { display: none; }
}
`;

export function primerDiagram() {
  const root = svgEl("svg", { viewBox: "0 0 720 320", class: "primer-diagram" });
  // reuse simple schematic
  root.append(
    svgEl("text", { x: 24, y: 28, fill: "var(--text-primary)", "font-size": 16, "font-weight": 650, textContent: "REDOX TITRATION — SELF-INDICATING ENDPOINT" }),
  );
  return root;
}

export function mount(container, api) {
  const root = h("div", { class: "ck-lab" });
  const style = h("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  // SVG bench
  const boardSvg = document.createElementNS(SVG_NS, "svg");
  boardSvg.setAttribute("viewBox", "0 0 960 560");
  boardSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
  boardSvg.classList.add("instrument-svg");

  // retort stand
  const standG = document.createElementNS(SVG_NS, "g");
  // base
  standG.append(svgEl("rect", { x: 230, y: 500, width: 120, height: 14, rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }));
  // rod
  standG.append(svgEl("rect", { x: 286, y: 80, width: 8, height: 420, rx: 4, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1 }));
  // clamp
  standG.append(svgEl("rect", { x: 270, y: 110, width: 40, height: 12, rx: 4, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1 }));
  boardSvg.append(standG);

  // burette tube
  const buretteG = document.createElementNS(SVG_NS, "g");
  const buretteLeft = 298, buretteRight = 332, buretteTop = 60, buretteBottom = 430;
  buretteG.append(svgEl("rect", { x: buretteLeft, y: buretteTop, width: buretteRight - buretteLeft, height: buretteBottom - buretteTop, rx: 6, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }));
  // liquid rect (will update)
  const liquidRect = svgEl("rect", { x: buretteLeft + 2, y: buretteTop + 20, width: buretteRight - buretteLeft - 4, height: 300, fill: KMNO4_COLOR, opacity: 0.85 });
  buretteG.append(liquidRect);
  // meniscus top
  const meniscusPath = svgEl("path", { d: `M ${buretteLeft + 2} ${buretteTop + 20} Q ${ (buretteLeft+buretteRight)/2 } ${buretteTop + 28} ${buretteRight - 2} ${buretteTop + 20}`, fill: "none", stroke: "#e05a9a", "stroke-width": 1.5 });
  buretteG.append(meniscusPath);
  // graduations
  const gradG = document.createElementNS(SVG_NS, "g");
  for (let i = 0; i <= 50; i += 5) {
    const y = buretteTop + (i / 50) * (buretteBottom - buretteTop - 30) + 15;
    const isMajor = true;
    gradG.append(svgEl("line", { x1: buretteRight, y1: y, x2: buretteRight + (i % 10 === 0 ? 10 : 6), y2: y, stroke: "var(--text-secondary)", "stroke-width": 1 }));
    if (i % 10 === 0) {
      const t = svgEl("text", { x: buretteRight + 14, y: y + 4, fill: "var(--text-secondary)", "font-size": 10, "font-family": "var(--font-mono)", textContent: String(i) });
      gradG.append(t);
    }
  }
  buretteG.append(gradG);
  boardSvg.append(buretteG);

  // stopcock
  const stopcockG = document.createElementNS(SVG_NS, "g");
  stopcockG.setAttribute("transform", `translate(315, ${buretteBottom + 2})`);
  stopcockG.append(svgEl("rect", { x: -14, y: 0, width: 28, height: 18, rx: 4, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }));
  // nozzle
  stopcockG.append(svgEl("path", { d: "M -4 18 L -2 34 L 2 34 L 4 18 Z", fill: "var(--inst-glass-stroke)", stroke: "var(--inst-glass-stroke)", "stroke-width": 1 }));
  boardSvg.append(stopcockG);

  // interactive handle (lever) on stopcock
  const handleG = document.createElementNS(SVG_NS, "g");
  handleG.setAttribute("data-interactive-handle", "");
  handleG.setAttribute("tabindex", "0");
  handleG.setAttribute("role", "slider");
  handleG.setAttribute("aria-label", "Stopcock / burette reading");
  handleG.setAttribute("aria-valuemin", "0");
  handleG.setAttribute("aria-valuemax", "50");
  handleG.style.cursor = "grab";
  handleG.setAttribute("transform", "translate(315, 440)");
  const handleRect = svgEl("rect", { x: -16, y: -10, width: 32, height: 20, rx: 6, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 });
  handleG.append(handleRect);
  const handleText = svgEl("text", { x: 0, y: 4, fill: "var(--inst-ink)", "font-size": 10, "font-weight": 700, "text-anchor": "middle", textContent: "STOPCOCK" });
  handleG.append(handleText);
  boardSvg.append(handleG);

  // white tile
  boardSvg.append(svgEl("rect", { x: 470, y: 470, width: 180, height: 14, rx: 4, fill: "#f4f1ea", stroke: "var(--border-subtle)", "stroke-width": 1 }));

  // conical flask
  const flaskG = document.createElementNS(SVG_NS, "g");
  flaskG.append(svgEl("path", { d: "M 520 380 L 520 410 L 480 470 Q 472 488 492 488 L 588 488 Q 608 488 600 470 L 560 410 L 560 380 Z", fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }));
  // liquid fill (will update)
  const flaskLiquid = svgEl("path", { d: "M 500 450 Q 540 440 580 450 L 596 478 Q 600 484 588 484 L 492 484 Q 480 484 484 478 Z", fill: "#dbeafe", opacity: 0.7 });
  flaskG.append(flaskLiquid);
  flaskG.append(svgEl("rect", { x: 516, y: 372, width: 48, height: 12, rx: 5, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }));
  boardSvg.append(flaskG);

  // labels
  boardSvg.append(svgEl("text", { x: 315, y: 45, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle", textContent: "KMnO₄ burette — read upper meniscus" }));
  boardSvg.append(svgEl("text", { x: 540, y: 360, fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle", textContent: "Conical flask + dil. H₂SO₄" }));

  // loupe
  const loupeG = document.createElementNS(SVG_NS, "g");
  loupeG.setAttribute("data-loupe", "true");
  loupeG.setAttribute("data-loupe-value", "");
  const loupeR = 65;
  const loupeCx = 820, loupeCy = 150;
  const clipId = `km-loupe-clip-${Math.random().toString(36).slice(2)}`;
  const defs = document.createElementNS(SVG_NS, "defs");
  const clip = document.createElementNS(SVG_NS, "clipPath");
  clip.setAttribute("id", clipId);
  const clipCircle = document.createElementNS(SVG_NS, "circle");
  clipCircle.setAttribute("cx", loupeCx); clipCircle.setAttribute("cy", loupeCy); clipCircle.setAttribute("r", String(loupeR - 8));
  clip.append(clipCircle);
  defs.append(clip);
  boardSvg.append(defs);
  const loupeBg = svgEl("circle", { cx: loupeCx, cy: loupeCy, r: loupeR, fill: "var(--bg-panel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 });
  loupeG.append(loupeBg);
  const loupeScaleG = document.createElementNS(SVG_NS, "g");
  loupeScaleG.setAttribute("clip-path", `url(#${clipId})`);
  loupeG.append(loupeScaleG);
  const hairline = svgEl("line", { x1: loupeCx, y1: loupeCy - loupeR + 6, x2: loupeCx, y2: loupeCy + loupeR - 26, stroke: "var(--accent-fault)", "stroke-width": 1 });
  loupeG.append(hairline);
  const loupeReadout = svgEl("text", { x: loupeCx, y: loupeCy + loupeR - 8, fill: "var(--text-primary)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle", textContent: "0.00 mL" });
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
  canvasWrap.className = "ck-canvas-wrap";
  canvasWrap.append(boardSvg, canvas);

  const bench = h("section", { class: "ck-bench", "aria-label": "KMnO4 volumetric titration apparatus" },
    h("div", { class: "ck-bench-head" },
      h("div", { class: "ck-bench-title" },
        h("span", { class: "badge teal", text: "Titration Bench" }),
        h("strong", { text: "KMnO₄ (burette) vs standard aliquot (flask)" })
      ),
      h("span", { class: "ck-bench-hint", text: "Add dropwise near the pale pink endpoint" })
    ),
    h("div", { class: "ck-stage" },
      canvasWrap,
      h("span", { class: "ck-cell-cap", text: "Deep purple KMnO₄ — read upper meniscus; drag stopcock to adjust titre" })
    )
  );

  // controls drawer
  const statusEl = h("div", { class: "ck-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "ck-faults", role: "alert" });
  const advisoryHost = h("div");

  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", { type: "range", min, max, step, value: 0, "aria-label": label, "data-control": key });
    const format = (value) => `${Number(value).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    const control = h("label", { class: "ck-control" },
      h("span", { class: "ck-control-head" }, h("span", { text: label }), output),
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

  const standardButtons = [["oxalic", "Oxalic acid · 0.1 M"], ["mohr", "Mohr's salt · 0.05 M"]].map(([value, label]) => {
    const button = h("button", { type: "button", class: "ck-seg-btn", "data-standard": value, text: label });
    button.addEventListener("click", () => {
      api.dispatch({ type: "set", key: "standard", value });
      api.playSound("click");
    });
    return button;
  });

  const setupSection = h("section", { class: "ck-section" },
    h("h3", { text: "Standard & Temperature" }),
    h("div", { class: "ck-seg", role: "group", "aria-label": "Primary standard solution" }, standardButtons),
    makeSlider({ key: "pipetteVolumeMl", label: "Standard pipetted V1", unit: "mL", min: 10, max: 25, step: 5, digits: 0 }),
    makeSlider({ key: "temperatureC", label: "Flask temperature (oxalic acid)", unit: "°C", min: 25, max: 80, step: 1, digits: 0 }),
    h("p", { class: "ck-help", text: "Oxalic acid: 60–70 °C · Mohr's salt: room temperature." })
  );

  const buretteSection = h("section", { class: "ck-section" },
    h("h3", { text: "Burette Delivery" }),
    makeSlider({ key: "buretteReadingMl", label: "Burette reading (KMnO₄ delivered)", unit: "mL", min: 0, max: 50, step: 0.05, digits: 2 }),
    h("div", { class: "ck-nudges" },
      ...[["−0.50", -0.5], ["−0.05", -0.05], ["+0.05", 0.05], ["+0.50", 0.5]].map(([label, delta]) =>
        h("button", { type: "button", "data-drop": delta, "aria-label": `Change burette reading by ${label} mL`,
          onclick: () => { api.dispatch({ type: "drop", delta }); api.playSound("click"); }
        }, `${label} mL`)
      )
    )
  );

  const telemetryItems = [["endpoint", "Flask endpoint"], ["titre", "Titre V2 read"], ["molarity", "Molarity of KMnO₄ M2"], ["strength", "Strength of KMnO₄"]];
  const telemetryRefs = new Map();
  const telemetry = h("div", { class: "ck-telemetry" },
    telemetryItems.map(([key, label]) => {
      const valueEl = h("strong", { text: "—" });
      telemetryRefs.set(key, valueEl);
      return h("div", {}, h("span", { text: label }), valueEl);
    })
  );
  buretteSection.append(telemetry);

  const acidToggleInput = h("input", { type: "checkbox", "data-control": "acidAdded", checked: true });
  const acidToggle = h("label", { class: "ck-toggle" }, acidToggleInput, h("span", { text: "Dilute H₂SO₄ added to flask" }));
  acidToggleInput.addEventListener("change", () => {
    api.dispatch({ type: "set", key: "acidAdded", value: acidToggleInput.checked });
    api.playSound("click");
  });

  const meniscusToggleInput = h("input", { type: "checkbox", "data-control": "readingMode" });
  const meniscusToggle = h("label", { class: "ck-toggle" }, meniscusToggleInput, h("span", { text: "Read lower meniscus (wrong for deep KMnO₄)" }));
  meniscusToggleInput.addEventListener("change", () => {
    api.dispatch({ type: "set", key: "readingMode", value: meniscusToggleInput.checked ? "lower" : "upper" });
    api.playSound("click");
  });

  const checksSection = h("section", { class: "ck-section" },
    h("h3", { text: "Acid & Meniscus Checks" }),
    h("div", { class: "ck-toggles" }, acidToggle, meniscusToggle),
    h("p", { class: "ck-help", text: "No H₂SO₄ → brown MnO₂ · read KMnO₄ at the upper meniscus." })
  );

  const drawer = h("aside", { class: "ck-drawer", "aria-label": "Titration controls and telemetry" },
    statusEl, faultHost, advisoryHost, setupSection, buretteSection, checksSection
  );
  root.append(h("div", { class: "ck-layout" }, bench, drawer));

  const initial = api.getState();

  // state for canvas
  let currentReading = Number(initial.buretteReadingMl) || 0;
  let currentDerived = evaluate(initial);
  let currentAcid = initial.acidAdded !== false;
  let currentStandard = initial.standard || "oxalic";

  // handle drag state
  let dragging = false;
  let dragStartX = 0;
  let dragStartReading = 0;

  function updateHandle(reading) {
    const angle = (reading / 50) * 60 - 30; // -30..30 deg
    handleG.setAttribute("transform", `translate(315, 440) rotate(${angle})`);
    handleG.setAttribute("aria-valuenow", String(reading));
    handleG.setAttribute("aria-valuetext", `${Number(reading).toFixed(2)} mL`);
  }

  function updateBuretteLiquid(reading) {
    const frac = clampNumber((50 - reading) / 50, 0, 1);
    const liqHeight = 15 + frac * (buretteBottom - buretteTop - 40);
    const topY = buretteBottom - liqHeight;
    liquidRect.setAttribute("y", topY);
    liquidRect.setAttribute("height", liqHeight);
    meniscusPath.setAttribute("d", `M ${buretteLeft + 2} ${topY} Q ${ (buretteLeft+buretteRight)/2 } ${topY + 8} ${buretteRight - 2} ${topY}`);
  }

  function updateFlask(derived) {
    const color = derived.flaskColor || "#dbeafe";
    flaskLiquid.setAttribute("fill", color);
  }

  function updateLoupe(reading) {
    loupeScaleG.replaceChildren();
    const scale = 2.2;
    // magnified scale ticks around reading
    const base = Math.floor(reading);
    for (let i = base - 6; i <= base + 6; i++) {
      if (i < 0 || i > 50) continue;
      const px = loupeCx + (i - reading) * 12;
      if (px < loupeCx - loupeR + 8 || px > loupeCx + loupeR - 8) continue;
      const tick = document.createElementNS(SVG_NS, "line");
      tick.setAttribute("x1", px); tick.setAttribute("y1", loupeCy - 18);
      tick.setAttribute("x2", px); tick.setAttribute("y2", loupeCy + 18);
      tick.setAttribute("stroke", "var(--text-secondary)"); tick.setAttribute("stroke-width", i % 5 === 0 ? 1.5 : 0.8);
      loupeScaleG.append(tick);
      if (i % 5 === 0) {
        const t = document.createElementNS(SVG_NS, "text");
        t.setAttribute("x", px); t.setAttribute("y", loupeCy + 32);
        t.setAttribute("fill", "var(--text-primary)"); t.setAttribute("font-size", "10");
        t.setAttribute("font-family", "var(--font-mono)"); t.setAttribute("text-anchor", "middle");
        t.textContent = i.toFixed(1);
        loupeScaleG.append(t);
      }
    }
    loupeReadout.textContent = `${Number(reading).toFixed(2)} mL`;
    loupeG.setAttribute("data-loupe-value", Number(reading).toFixed(2));
  }

  // canvas
  let canvasLifecycle = null;
  const drawCanvas = (cvs, cssW, cssH, elapsed) => {
    const surface = prepareCanvasFrame(cvs, cssW, cssH);
    const { ctx, width, height } = surface;
    const cx = 315 * (width / 960);
    const cy = 440 * (height / 560);
    // falling drops if reading increasing? just animate drops when acid? 
    const dropY = 430 + (elapsed % 600) / 600 * 60;
    const purple = getCssVar("--accent-primary", "#2DD4BF"); // fallback
    // use kmno4 color
    ctx.fillStyle = getCssVar("--inst-brass", "#C99A45"); // placeholder not used
    // draw a few drops
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = KMNO4_COLOR;
    for (let i = 0; i < 3; i++) {
      const t = (elapsed / 400 + i * 0.33) % 1;
      const x = 315 * (width / 960) + (i - 1) * 3;
      const y = (430 + t * 40) * (height / 560);
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
    // swirl rings in flask
    const flaskX = 540 * (width / 960);
    const flaskY = 455 * (height / 560);
    const swirlColor = currentDerived.flaskColor || "#dbeafe";
    ctx.globalAlpha = 0.35;
    ctx.strokeStyle = swirlColor;
    ctx.lineWidth = 1.5;
    for (let r = 6; r <= 24; r += 6) {
      const phase = (elapsed / 300 + r) % (Math.PI * 2);
      ctx.beginPath();
      ctx.ellipse(flaskX, flaskY, r * (width / 960), (r * 0.5) * (height / 560), phase, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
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

  // handle events
  function onPointerDown(e) {
    dragging = true;
    dragStartX = e.clientX;
    dragStartReading = currentReading;
    handleG.style.cursor = "grabbing";
    try { handleG.setPointerCapture(e.pointerId); } catch (_) {}
    e.preventDefault();
  }
  function onPointerMove(e) {
    if (!dragging) return;
    const dx = e.clientX - dragStartX;
    const newReading = clampNumber(dragStartReading + dx / 6, 0, 50);
    const snapped = Math.round(newReading * 20) / 20;
    api.dispatch({ type: "set", key: "buretteReadingMl", value: snapped });
    api.playSound("click");
  }
  function onPointerUp(e) {
    dragging = false;
    handleG.style.cursor = "grab";
    try { handleG.releasePointerCapture(e.pointerId); } catch (_) {}
  }
  handleG.addEventListener("pointerdown", onPointerDown);
  handleG.addEventListener("pointermove", onPointerMove);
  handleG.addEventListener("pointerup", onPointerUp);
  handleG.addEventListener("pointercancel", onPointerUp);

  function keyHandler(e) {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "BUTTON")) return;
    let delta = 0;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") delta = 0.05;
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") delta = -0.05;
    if (delta !== 0) {
      e.preventDefault();
      const newReading = clampNumber(currentReading + delta, 0, 50);
      api.dispatch({ type: "set", key: "buretteReadingMl", value: newReading });
      api.playSound("click");
    }
  }
  handleG.addEventListener("keydown", keyHandler);
  // also host-level for safety
  // root.addEventListener("keydown", keyHandler);

  // initial visuals
  updateHandle(initial.buretteReadingMl);
  updateBuretteLiquid(initial.buretteReadingMl);
  updateFlask(currentDerived);
  updateLoupe(initial.buretteReadingMl);

  let previousCriticalSignature = "";

  function syncControls(state) {
    for (const [key, control] of sliders) {
      const value = Number(state[key]);
      if (document.activeElement !== control.input || Number(control.input.value) !== value) {
        control.input.value = String(value);
      }
      control.output.textContent = control.format(value);
    }
    for (const button of standardButtons) {
      const active = button.dataset.standard === state.standard;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
    acidToggleInput.checked = state.acidAdded !== false;
    meniscusToggleInput.checked = state.readingMode === "lower";
  }

  function renderFaults(derived) {
    faultHost.replaceChildren();
    if (!derived.faults.length) return;
    for (const fault of derived.faults) {
      faultHost.append(h("div", { class: `ck-fault${fault.severity === "warning" ? " warning" : ""}`, "data-fault": fault.code },
        h("strong", { text: FAULT_TITLES[fault.code] || fault.code.toUpperCase() }),
        h("p", { text: `${fault.message} ${fault.hint}` })
      ));
    }
    faultHost.append(h("button", {
      type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults",
      onclick: () => { api.dispatch({ type: "resetFaults" }); api.playSound("click"); api.showToast("Faults cleared — acid, meniscus and bench restored"); }
    }));
  }

  function render(state, providedDerived) {
    const derived = providedDerived || evaluate(state);
    syncControls(state);

    currentReading = Number(state.buretteReadingMl) || 0;
    currentDerived = derived;
    currentAcid = state.acidAdded !== false;
    currentStandard = state.standard || "oxalic";

    updateHandle(currentReading);
    updateBuretteLiquid(currentReading);
    updateFlask(derived);
    updateLoupe(currentReading);

    const telemetryRefsLocal = telemetryRefs;
    telemetryRefsLocal.get("endpoint").textContent = derived.atEndpoint ? "Pale pink ✓" : (ENDPOINT_LABELS[derived.endpointState] || derived.endpointState);
    telemetryRefsLocal.get("titre").textContent = `${derived.titreVolumeMl.toFixed(2)} mL${derived.meniscusOffsetMl > 0 ? " (misread)" : ""}`;
    telemetryRefsLocal.get("molarity").textContent = derived.kmno4MolarityM === null ? "—" : `${derived.kmno4MolarityM.toFixed(4)} mol/L`;
    telemetryRefsLocal.get("strength").textContent = derived.kmno4StrengthGL === null ? "—" : `${derived.kmno4StrengthGL.toFixed(3)} g/L`;

    statusEl.textContent = derived.flaskLabel;
    // status class
    const critical = derived.faults.filter((f) => f.severity === "critical");
    const criticalSignature = critical.map((f) => f.code).join("|");
    if (criticalSignature && criticalSignature !== previousCriticalSignature) {
      api.playSound("fault");
    }
    previousCriticalSignature = criticalSignature;

    if (critical.length) {
      statusEl.className = "ck-status fault";
      statusEl.textContent = `FAULT • ${critical[0].message}`;
    } else if (derived.canLog) {
      statusEl.className = "ck-status good";
      statusEl.textContent = "ENDPOINT • Pale pink persists — ready to log the reading";
    } else if (derived.atEndpoint) {
      statusEl.className = "ck-status warn";
      statusEl.textContent = `CHECK • ${derived.logBlockReason || "Resolve the warning before logging"}`;
    } else if (derived.readingMl <= 0) {
      statusEl.className = "ck-status";
      statusEl.textContent = "TITRATING • Flask colourless — add KMnO₄ dropwise";
    } else {
      statusEl.className = "ck-status warn";
      statusEl.textContent = `TITRATING • ${derived.flaskLabel}`;
    }

    renderFaults(derived);
    advisoryHost.replaceChildren();
    if (!derived.canLog && !critical.length && derived.logBlockReason && derived.readingMl > 0) {
      advisoryHost.append(h("p", { class: "ck-advisory", text: derived.logBlockReason }));
    }
  }

  return {
    render,
    resize() {
      try { canvasLifecycle && canvasLifecycle.resize(); } catch (_) {}
    },
    destroy() {
      try { canvasLifecycle && canvasLifecycle.destroy(); } catch (_) {}
      try { roDisconnect && roDisconnect(); } catch (_) {}
      try { handleG.removeEventListener("pointerdown", onPointerDown); } catch (_) {}
      try { handleG.removeEventListener("pointermove", onPointerMove); } catch (_) {}
      try { handleG.removeEventListener("pointerup", onPointerUp); } catch (_) {}
      try { handleG.removeEventListener("pointercancel", onPointerUp); } catch (_) {}
      try { handleG.removeEventListener("keydown", keyHandler); } catch (_) {}
      style.remove();
      root.remove();
    }
  };
}