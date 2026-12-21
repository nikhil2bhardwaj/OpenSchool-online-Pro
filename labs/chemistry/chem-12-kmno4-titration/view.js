import {
  svgRoot, rect, circle, path, text, line
} from "../../../instruments/instrument_utils.js";
import {
  mountGraduatedBurette, mountConicalFlask, mountVolumetricPipette,
  mountBunsenBurner, mountDropperBottle
} from "../../../instruments/chemistry/instruments.js";
import { evaluate, CONSTANTS } from "./sim.js";
import { clampNumber } from "../../../instruments/instrument_math.js";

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

const KMN04_COLOR = "#7a1b6c";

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

export function primerDiagram() {
  const root = svgRoot(
    "0 0 720 320",
    "Redox titration schematic: deep purple KMnO4 drops from a burette into a flask of standard solution that turns pale pink at the endpoint, with equations 2 M1 V1 = 5 M2 V2 for oxalic acid and M1 V1 = 5 M2 V2 for Mohr's salt.",
    "primer-diagram"
  );
  root.append(
    text("REDOX TITRATION — SELF-INDICATING ENDPOINT", 24, 28, { fill: "var(--text-primary)", "font-size": 16, "font-weight": 650 }),
    text("KMnO₄ (n = 5) in burette", 696, 28, { fill: "var(--accent-primary)", "font-size": 13, "font-family": "var(--font-mono)", "text-anchor": "end" }),

    // Burette with deep purple KMnO4.
    rect(178, 48, 44, 122, { rx: 8, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
    rect(181, 66, 38, 100, { fill: KMN04_COLOR, opacity: 0.92 }),
    path("M 181 66 Q 200 74 219 66", { fill: "none", stroke: "#e05a9a", "stroke-width": 2 }),
    rect(190, 170, 20, 10, { rx: 3, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
    ...[0, 1, 2, 3].map((i) => line(222, 82 + i * 24, 232, 82 + i * 24, { stroke: "var(--text-secondary)", "stroke-width": 1.2 })),
    text("KMnO₄", 168, 98, { fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "text-anchor": "end" }),
    text("deep purple", 168, 114, { fill: "var(--text-secondary)", "font-size": 11, "text-anchor": "end" }),
    text("read upper meniscus", 168, 129, { fill: "var(--accent-amber)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "end" }),
    text("0.05 mL LC", 168, 148, { fill: "var(--text-muted)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "end" }),
    circle(200, 188, 3.2, { fill: KMN04_COLOR }),
    circle(200, 200, 2.4, { fill: KMN04_COLOR }),

    // Conical flask with the pale pink endpoint.
    text("Standard + dil. H₂SO₄", 370, 164, { fill: "var(--text-secondary)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
    path("M 352 178 L 352 206 L 302 268 Q 294 283 314 283 L 426 283 Q 446 283 438 268 L 388 206 L 388 178 Z", { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
    path("M 330 234 Q 370 226 410 234 L 437 274 Q 442 281 428 281 L 312 281 Q 298 281 303 274 Z", { fill: "#f08fb8", opacity: 0.8 }),
    path("M 330 234 Q 370 226 410 234", { fill: "none", stroke: "#ffe1ee", "stroke-width": 2 }),
    rect(344, 170, 52, 12, { rx: 5, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
    text("Pale persistent pink = ENDPOINT", 370, 306, { fill: "var(--accent-success)", "font-size": 12, "font-family": "var(--font-mono)", "text-anchor": "middle" }),

    // Equivalence panel.
    rect(490, 58, 206, 244, { rx: 12, fill: "var(--bg-bench)", stroke: "var(--border-subtle)" }),
    text("EQUIVALENTS AT ENDPOINT", 502, 78, { fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "letter-spacing": ".06em" }),
    rect(500, 88, 186, 48, { rx: 8, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
    text("Oxalic acid (n = 2)", 510, 106, { fill: "var(--text-secondary)", "font-size": 10.5 }),
    text("2 M₁ V₁ = 5 M₂ V₂", 510, 126, { fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    rect(500, 144, 186, 48, { rx: 8, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
    text("Mohr's salt (n = 1)", 510, 162, { fill: "var(--text-secondary)", "font-size": 10.5 }),
    text("M₁ V₁ = 5 M₂ V₂", 510, 182, { fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": "var(--font-mono)" }),
    circle(510, 218, 7, { fill: "#dbeafe", stroke: "var(--border-strong)" }),
    text("colourless — keep swirling", 524, 222, { fill: "var(--text-secondary)", "font-size": 11 }),
    circle(510, 242, 7, { fill: "#f08fb8", stroke: "var(--border-strong)" }),
    text("pale pink — stop & read", 524, 246, { fill: "var(--text-primary)", "font-size": 11, "font-weight": 600 }),
    circle(510, 266, 7, { fill: "#a40f5c", stroke: "var(--border-strong)" }),
    text("deep magenta — overshot", 524, 270, { fill: "var(--accent-fault)", "font-size": 11 }),
    text("M1, V1 = pipetted standard  ·  M2, V2 = KMnO₄", 502, 294, { fill: "var(--text-muted)", "font-size": 9.5, "font-family": "var(--font-mono)" })
  );
  return root;
}

const STYLE_TEXT = `
.ck-lab { display: grid; gap: 14px; min-width: 0; }
.ck-layout { display: grid; grid-template-columns: minmax(0, 1fr) 356px; gap: 16px; align-items: start; }
.ck-bench { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); overflow: hidden; min-width: 0; }
.ck-bench-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--border-subtle); flex-wrap: wrap; }
.ck-bench-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ck-bench-title strong { font-size: 12px; color: var(--text-primary); letter-spacing: .02em; }
.ck-bench-hint { font-size: 11px; color: var(--text-muted); font-family: var(--font-mono); }
.ck-stage { padding: 10px 12px 12px; background: radial-gradient(circle at 50% 20%, #1a2532, var(--bg-bench) 78%); display: grid; gap: 8px; min-width: 0; }
.ck-row-top { display: grid; grid-template-columns: minmax(0, 1.22fr) minmax(0, 1fr); gap: 8px; align-items: center; min-width: 0; }
.ck-row-bottom { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; align-items: end; min-width: 0; }
.ck-cell { min-width: 0; display: grid; gap: 4px; justify-items: stretch; }
.ck-instrument { min-width: 0; display: flex; align-items: center; justify-content: center; }
.ck-instrument > div { width: 100%; min-width: 0; }
.ck-instrument .instrument-svg { width: 100%; height: auto; display: block; }
.ck-burette-cell .instrument-svg { max-height: 292px; }
.ck-flask-cell .instrument-svg { max-height: 228px; }
.ck-pipette-cell .instrument-svg, .ck-dropper-cell .instrument-svg { max-height: 150px; }
.ck-burner-cell .instrument-canvas { height: 142px !important; max-width: 100% !important; margin: 0 !important; }
.ck-flask-status { text-align: center; font: 600 11px/1.35 var(--font-mono); padding: 5px 8px; border-radius: var(--radius-md); border: 1px solid var(--border-subtle); background: var(--bg-panel); color: var(--text-secondary); }
.ck-flask-status.good { border-color: var(--accent-success); color: var(--accent-success); }
.ck-flask-status.fault { border-color: var(--accent-fault); color: var(--accent-fault); }
.ck-flask-status.warn { border-color: var(--accent-amber); color: var(--accent-amber); }
.ck-cell-cap { text-align: center; font: 10px/1.3 var(--font-mono); color: var(--text-muted); }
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
@media (max-width: 1000px) {
  .ck-layout { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 600px) {
  .ck-row-top { grid-template-columns: minmax(0, 1fr); }
  .ck-row-bottom { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ck-burette-cell .instrument-svg { max-height: 250px; }
  .ck-flask-cell .instrument-svg { max-height: 210px; }
  .ck-pipette-cell .instrument-svg, .ck-dropper-cell .instrument-svg { max-height: 150px; }
  .ck-burner-cell { grid-column: 1 / -1; }
  .ck-burner-cell .instrument-canvas { height: 132px !important; }
  .ck-stage { padding: 8px; }
}
`;

export function mount(container, api) {
  const root = h("div", { class: "ck-lab" });
  const style = h("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const buretteHost = h("div", { class: "ck-instrument" });
  const flaskHost = h("div", { class: "ck-instrument" });
  const pipetteHost = h("div", { class: "ck-instrument" });
  const burnerHost = h("div", { class: "ck-instrument" });
  const dropperHost = h("div", { class: "ck-instrument" });
  const flaskStatusEl = h("div", { class: "ck-flask-status", role: "status", "aria-live": "polite", text: "Colourless solution" });

  const bench = h("section", { class: "ck-bench", "aria-label": "KMnO4 volumetric titration apparatus" },
    h("div", { class: "ck-bench-head" },
      h("div", { class: "ck-bench-title" },
        h("span", { class: "badge teal", text: "Titration Bench" }),
        h("strong", { text: "KMnO₄ (burette) vs standard aliquot (flask)" })
      ),
      h("span", { class: "ck-bench-hint", text: "Add dropwise near the pale pink endpoint" })
    ),
    h("div", { class: "ck-stage" },
      h("div", { class: "ck-row-top" },
        h("div", { class: "ck-cell ck-burette-cell" }, buretteHost, h("span", { class: "ck-cell-cap", text: "Deep purple KMnO₄ — read upper meniscus" })),
        h("div", { class: "ck-cell ck-flask-cell" }, flaskHost, flaskStatusEl)
      ),
      h("div", { class: "ck-row-bottom" },
        h("div", { class: "ck-cell ck-pipette-cell" }, pipetteHost, h("span", { class: "ck-cell-cap", text: "Volumetric pipette · standard aliquot V1" })),
        h("div", { class: "ck-cell ck-burner-cell" }, burnerHost, h("span", { class: "ck-cell-cap", text: "Bunsen burner · warm oxalic acid to 60–70 °C" })),
        h("div", { class: "ck-cell ck-dropper-cell" }, dropperHost, h("span", { class: "ck-cell-cap", text: "Dilute H₂SO₄ dropper · acidify first" }))
      )
    )
  );

  const statusEl = h("div", { class: "ck-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "ck-faults", role: "alert" });
  const advisoryHost = h("div");

  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", {
      type: "range", min, max, step, value: 0,
      "aria-label": label, "data-control": key
    });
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

  // Standard selection (segmented buttons).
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
        h("button", {
          type: "button", "data-drop": delta,
          "aria-label": `Change burette reading by ${label} mL`,
          onclick: () => { api.dispatch({ type: "drop", delta }); api.playSound("click"); }
        }, `${label} mL`)
      )
    )
  );

  const telemetryItems = [
    ["endpoint", "Flask endpoint"],
    ["titre", "Titre V2 read"],
    ["molarity", "Molarity of KMnO₄ M2"],
    ["strength", "Strength of KMnO₄"]
  ];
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

  const meniscusToggleInput = h("input", { type: "checkbox", "data-control": "readLowerMeniscus" });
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
  const burette = mountGraduatedBurette(buretteHost, {
    volume: initial.buretteReadingMl,
    capacity: CONSTANTS.BURETTE_CAPACITY_ML.value,
    colored: true,
    liquidColor: KMN04_COLOR
  });
  const flask = mountConicalFlask(flaskHost, { fillLevel: 0.42, swirl: 0, solutionColor: "#dbeafe" });
  const pipette = mountVolumetricPipette(pipetteHost, { volume: initial.pipetteVolumeMl, delivered: true });
  const burner = mountBunsenBurner(burnerHost, { flame: true, airOpening: 0.7 });
  const dropper = mountDropperBottle(dropperHost, {
    label: "DIL. H₂SO₄",
    fillLevel: 0.72,
    liquidColor: "#cfe8ff",
    lifted: false
  });
  const instruments = [burette, flask, pipette, burner, dropper];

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
      onclick: () => {
        api.dispatch({ type: "resetFaults" });
        api.playSound("click");
        api.showToast("Faults cleared — acid, meniscus and bench restored");
      }
    }));
  }

  function render(state, providedDerived) {
    const derived = providedDerived || evaluate(state);
    syncControls(state);

    burette.render({
      volume: state.buretteReadingMl,
      capacity: CONSTANTS.BURETTE_CAPACITY_ML.value,
      colored: true,
      liquidColor: KMN04_COLOR
    });
    flask.render({ fillLevel: clampNumber((state.pipetteVolumeMl + state.buretteReadingMl) / 250, 0, 1, 0), swirl: 0, solutionColor: derived.flaskColor });
    pipette.render({ volume: state.pipetteVolumeMl, delivered: true });
    burner.render({ flame: state.standard === "oxalic" && state.temperatureC >= 35, airOpening: 0.7 });
    dropper.render({ label: "DIL. H₂SO₄", fillLevel: 0.72, liquidColor: "#cfe8ff", lifted: false });

    telemetryRefs.get("endpoint").textContent = derived.atEndpoint
      ? "Pale pink ✓"
      : (ENDPOINT_LABELS[derived.endpointState] || derived.endpointState);
    telemetryRefs.get("titre").textContent = `${derived.titreVolumeMl.toFixed(2)} mL${derived.meniscusOffsetMl > 0 ? " (misread)" : ""}`;
    telemetryRefs.get("molarity").textContent = derived.kmno4MolarityM === null
      ? "—"
      : `${derived.kmno4MolarityM.toFixed(4)} mol/L`;
    telemetryRefs.get("strength").textContent = derived.kmno4StrengthGL === null
      ? "—"
      : `${derived.kmno4StrengthGL.toFixed(3)} g/L`;

    flaskStatusEl.textContent = derived.flaskLabel;
    flaskStatusEl.className = `ck-flask-status${derived.endpointState === "pale_pink" ? " good" : derived.endpointState === "deep_magenta" || derived.endpointState === "brown_mno2" ? " fault" : derived.coldOxalic ? " warn" : ""}`;

    const critical = derived.faults.filter((fault) => fault.severity === "critical");
    const criticalSignature = critical.map((fault) => fault.code).join("|");
    if (criticalSignature && criticalSignature !== previousCriticalSignature) {
      api.playSound("fault");
    }
    previousCriticalSignature = criticalSignature;

    if (critical.length) {
      statusEl.className = "ck-status fault";
      statusEl.textContent = `FAULT • ${critical[0].message}`;
      api.showToast(critical[0].message, true);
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
      for (const instrument of instruments) instrument.resize();
    },
    destroy() {
      for (const instrument of instruments) instrument.destroy();
      style.remove();
      root.remove();
    }
  };
}
