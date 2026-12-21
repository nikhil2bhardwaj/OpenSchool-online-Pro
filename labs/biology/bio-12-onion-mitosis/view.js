// Pure 2D SVG/Canvas view for the Class 12 onion root tip mitosis lab.
// Renders the compound microscope, slide prep tray and acetocarmine dropper,
// drives the simulation via api.dispatch, and shows telemetry + faults.
import {
  mountCompoundMicroscope, mountSlidePrepTray
} from "../../../instruments/biology/instruments.js";
import { mountDropperBottle } from "../../../instruments/chemistry/instruments.js";
import { evaluate } from "./sim.js";

const FAULT_TITLES = {
  coarse_knob_crash_40x_slide_crack: "COARSE FOCUS CRACKED THE SLIDE",
  air_bubble_artifact_coverslip: "AIR BUBBLE ARTEFACT",
  overstained_acetocarmine_low_contrast: "OVERSTAINED — LOW CONTRAST"
};

const PHASE_LABELS = {
  interphase: "Interphase",
  prophase: "Prophase",
  metaphase: "Metaphase",
  anaphase: "Anaphase",
  telophase: "Telophase"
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

// Simple schematic of the five mitotic stages for the concept primer.
export function primerDiagram() {
  const root = svgRoot(
    "0 0 720 300",
    "Stages of mitosis in an onion root tip: interphase, prophase, metaphase, anaphase, telophase — scored as dividing cells.",
    "primer-diagram"
  );
  const stages = [
    ["INTERPHASE", "round nucleus • nucleolus", "#a31545"],
    ["PROPHASE", "chromatin condenses", "#a31545"],
    ["METAPHASE", "chromosomes at equator", "#a31545"],
    ["ANAPHASE", "chromatids to poles", "#a31545"],
    ["TELOPHASE", "two daughter nuclei", "#a31545"]
  ];
  const cx = [100, 260, 420, 580, 740];
  stages.forEach(([name, note, color], i) => {
    const x = cx[i];
    root.append(
      circle(x, 130, 34, { fill: color, opacity: 0.12, stroke: color, "stroke-width": 2 }),
      circle(x, 130, 10, { fill: color }),
      text(x, 90, name, { fill: "var(--text-primary)", "font-size": 12, "font-family": "var(--font-mono)", "font-weight": 700, "text-anchor": "middle" }),
      text(x, 174, note, { fill: "var(--text-secondary)", "font-size": 10.5, "font-family": "var(--font-mono)", "text-anchor": "middle" }),
      i < 4 ? line(x + 38, 130, cx[i + 1] - 38, 130, { stroke: "var(--border-subtle)", "stroke-width": 1.2, "stroke-dasharray": "4 4" }) : null
    );
  });
  root.append(text(360, 232, "MITOTIC INDEX = (prophase + metaphase + anaphase + telophase) ÷ total cells × 100", { fill: "var(--text-muted)", "font-size": 11, "font-family": "var(--font-mono)", "text-anchor": "middle" }));
  return root;
}

const STYLE_TEXT = `
.bio-lab { display: grid; gap: 14px; min-width: 0; }
.bio-layout { display: grid; grid-template-columns: minmax(0, 1fr) 360px; gap: 16px; align-items: start; min-width: 0; }
.bio-bench { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); overflow: hidden; min-width: 0; display: grid; gap: 0; }
.bio-bench-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 14px; border-bottom: 1px solid var(--border-subtle); flex-wrap: wrap; }
.bio-bench-title { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.bio-bench-title strong { font-size: 12px; color: var(--text-primary); letter-spacing: .02em; }
.bio-bench-hint { font-size: 11px; color: var(--text-muted); font-family: var(--font-mono); }
.bio-stage { padding: 10px 12px 12px; background: radial-gradient(circle at 50% 20%, #1a2532, var(--bg-bench) 78%); display: grid; gap: 12px; align-items: start; min-width: 0; }
@media (min-width: 1000px) {
  .bio-stage { grid-template-columns: 1.5fr 0.7fr; }
}
.bio-microscope-cell { min-width: 0; display: grid; gap: 6px; align-items: start; }
/* Microscope wrap: compact schematic stacked above the large live FOV canvas. */
.bio-microscope-wrap { min-width: 0; display: grid; gap: 8px; align-items: start; grid-template-rows: auto 1fr; }
.bio-microscope-wrap > div { display: grid; gap: 8px; align-items: start; min-width: 0; }
.bio-microscope-wrap svg { max-height: 220px; width: auto; display: block; }
.bio-microscope-wrap .instrument-canvas { max-height: none; width: 100%; margin: 0; height: auto; min-height: 300px; }
.bio-specimen-cell { min-width: 0; display: grid; gap: 10px; align-items: start; }
.bio-instrument { min-width: 0; display: flex; align-items: center; justify-content: center; }
.bio-instrument > div { width: 100%; min-width: 0; }
.bio-instrument .instrument-svg { width: 100%; height: auto; display: block; }
.bio-cell-cap { text-align: center; font: 10px/1.3 var(--font-mono); color: var(--text-muted); }
.bio-drawer { display: grid; gap: 8px; min-width: 0; }
.bio-section { border: 1px solid var(--border-subtle); border-radius: var(--radius-lg); background: var(--bg-panel); padding: 10px; display: grid; gap: 6px; min-width: 0; }
.bio-section h3 { margin: 0; font-size: 11px; letter-spacing: .1em; text-transform: uppercase; color: var(--text-secondary); }
.bio-seg { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
.bio-seg-3 { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 6px; }
.bio-seg-btn { min-height: 34px; padding: 4px 8px; font-size: 12px; line-height: 1.25; color: var(--text-secondary); border: 1px solid var(--border-subtle); background: var(--bg-bench); border-radius: var(--radius-md); cursor: pointer; }
.bio-seg-label { font: 600 10px/1.2 var(--font-mono); color: var(--text-secondary); letter-spacing: .05em; margin-bottom: 2px; grid-column: 1 / -1; }
.bio-seg-btn.active { background: var(--accent-primary); border-color: var(--accent-primary); color: #0B0F14; font-weight: 700; }
.bio-control { display: grid; gap: 2px; min-width: 0; }
.bio-control-head { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; color: var(--text-secondary); }
.bio-control-head output { color: var(--accent-primary); font-family: var(--font-mono); white-space: nowrap; }
.bio-control input[type="range"] { margin: 0; }
.bio-coarse { display: grid; gap: 8px; }
.bio-coarse button { min-height: 40px; font: 600 13px var(--font-mono); }
.bio-toggles { display: grid; gap: 8px; }
.bio-toggle { display: flex; align-items: center; gap: 9px; font-size: 13px; color: var(--text-secondary); cursor: pointer; }
.bio-toggle input { width: 17px; height: 17px; accent-color: var(--accent-primary); flex: none; }
.bio-status { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 8px 11px; border-radius: var(--radius-md); border: 1px solid var(--border-subtle); font: 11.5px/1.45 var(--font-mono); color: var(--text-secondary); background: var(--bg-bench); }
.bio-status.good { border-color: var(--accent-success); color: var(--accent-success); }
.bio-status.warn { border-color: var(--accent-amber); color: var(--accent-amber); }
.bio-status.fault { border-color: var(--accent-fault); color: var(--accent-fault); }
.bio-telemetry { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 4px; }
.bio-telemetry div { padding: 5px 7px; border: 1px solid var(--border-subtle); border-radius: var(--radius-md); background: var(--bg-bench); min-width: 0; }
.bio-telemetry span { display: block; font-size: 10.5px; letter-spacing: .02em; color: var(--text-muted); }
.bio-telemetry strong { display: block; font: 600 12.5px var(--font-mono); color: var(--text-primary); overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
.bio-faults { display: grid; gap: 8px; }
.bio-fault { border: 1px solid var(--accent-fault); border-radius: var(--radius-md); padding: 10px 12px; background: rgba(244, 63, 94, .08); font-size: 12px; color: var(--text-primary); }
.bio-fault strong { display: block; color: var(--accent-fault); font-size: 11px; letter-spacing: .05em; }
.bio-fault p { margin: 4px 0 0; color: var(--text-secondary); line-height: 1.45; }
.bio-advisory { margin: 0; font-size: 12px; color: var(--accent-amber); line-height: 1.45; }
.bio-help { margin: 0; font-size: 11px; line-height: 1.4; color: var(--text-muted); }
@media (max-width: 1000px) {
  .bio-layout { grid-template-columns: minmax(0, 1fr); }
  .bio-stage { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 600px) {
  .bio-seg-3 { grid-template-columns: 1fr 1fr; }
}
`;

export function mount(container, api) {
  const root = h("div", { class: "bio-lab" });
  const style = h("style", { text: STYLE_TEXT });
  document.head.append(style);
  container.append(root);

  const microscopeHost = h("div", { class: "bio-instrument" });
  const slideHost = h("div", { class: "bio-instrument" });
  const dropperHost = h("div", { class: "bio-instrument" });

  const bench = h("section", { class: "bio-bench", "aria-label": "Compound microscope bench — onion root tip mitosis" },
    h("div", { class: "bio-bench-head" },
      h("div", { class: "bio-bench-title" },
        h("span", { class: "badge teal", text: "Microscopy Bench" }),
        h("strong", { text: "Acetocarmine-stained onion root tip" })
      ),
      h("span", { class: "bio-bench-hint", text: "Fine focus only at 40× / 100× — coarse knob cracks the slide" })
    ),
    h("div", { class: "bio-stage" },
      h("div", { class: "bio-microscope-cell" },
        microscopeHost
      ),
      h("div", { class: "bio-specimen-cell" },
        slideHost,
        dropperHost
      )
    )
  );

  const statusEl = h("div", { class: "bio-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "bio-faults", role: "alert" });
  const advisoryHost = h("div");

  const sliders = new Map();
  function makeSlider({ key, label, unit, min, max, step, digits }) {
    const output = h("output", { "data-output": key });
    const input = h("input", {
      type: "range", min, max, step, value: 0,
      "aria-label": label, "data-control": key
    });
    const format = (value) => `${Number(value).toFixed(digits)}${unit ? ` ${unit}` : ""}`;
    const control = h("label", { class: "bio-control" },
      h("span", { class: "bio-control-head" }, h("span", { text: label }), output),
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

  // Segmented button group helper.
  function makeSeg(groupKey, options, stateKey) {
    return options.map(([value, label]) => {
      const button = h("button", { type: "button", class: "bio-seg-btn", "data-seg": groupKey, "data-value": value, text: label });
      button.addEventListener("click", () => {
        api.dispatch({ type: "set", key: stateKey, value });
        api.playSound("click");
      });
      return button;
    });
  }

  const eyepieceButtons = makeSeg("eyepiece", [[10, "10×"], [15, "15×"]], "eyepiece");
  const objectiveButtons = makeSeg("objective", [[40, "40×"], [100, "100×"]], "objective");
  const coverslipButtons = makeSeg("coverslipMode", [["angled", "Angled 45°"], ["dropped", "Dropped flat"]], "coverslipMode");

  const coarseButton = h("button", {
    type: "button", class: "danger", "data-qa": "coarse-knob", text: "Coarse knob (cracks slide at high power)",
    onclick: () => { api.dispatch({ type: "coarseKnob" }); api.playSound("click"); }
  });
  const resetFaultsButton = h("button", {
    type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults / Replace Slide",
    onclick: () => { api.dispatch({ type: "resetFaults" }); api.playSound("click"); api.showToast("Faults cleared — remount a fresh root tip"); }
  });

  const controlsSection = h("section", { class: "bio-section" },
    h("h3", { text: "Optics & Stage" }),
    h("div", { class: "bio-seg", role: "group", "aria-label": "Eyepiece" },
      h("span", { class: "bio-seg-label", text: "EYEPIECE" }),
      eyepieceButtons
    ),
    h("div", { class: "bio-seg", role: "group", "aria-label": "Objective" },
      h("span", { class: "bio-seg-label", text: "OBJECTIVE" }),
      objectiveButtons
    ),
    makeSlider({ key: "stageX", label: "Stage X", unit: "mm", min: -10, max: 10, step: 0.5, digits: 1 }),
    makeSlider({ key: "stageY", label: "Stage Y (meristem ↑)", unit: "mm", min: -10, max: 10, step: 0.5, digits: 1 }),
    makeSlider({ key: "fineFocus", label: "Fine focus (0.50 = sharp)", unit: "a.u.", min: 0, max: 1, step: 0.01, digits: 2 }),
    h("div", { class: "bio-coarse" }, coarseButton),
    h("h3", { text: "Mount" }),
    h("div", { class: "bio-seg-3", role: "group", "aria-label": "Coverslip & stain" }, coverslipButtons),
    makeSlider({ key: "stainMinutes", label: "Staining time", unit: "min", min: 1, max: 10, step: 0.5, digits: 1 }),
    h("p", { class: "bio-help", text: "Stain 3–5 min. Over 6 min collapses contrast. Lower coverslip at 45° to avoid bubbles." })
  );

  const telemetryRefs = new Map();
  const telemetry = h("div", { class: "bio-telemetry" },
    [["totalMagnification", "Total magnification"],
     ["zone", "Specimen zone"],
     ["totalCells", "Total cells"],
     ["dividingCells", "Dividing cells"],
     ["mitoticIndexPct", "Mitotic index"],
     ["focusPercent", "Focus"]].map(([key, label]) => {
      const valueEl = h("strong", { text: "—" });
      telemetryRefs.set(key, valueEl);
      return h("div", {}, h("span", { text: label }), valueEl);
    })
  );

  const drawer = h("aside", { class: "bio-drawer", "aria-label": "Microscopy controls and telemetry" },
    statusEl, faultHost, advisoryHost, controlsSection, telemetry
  );
  root.append(h("div", { class: "bio-layout" }, bench, drawer));

  const initial = api.getState();
  const microscope = mountCompoundMicroscope(microscopeHost, {
    eyepiece: initial.eyepiece, objective: initial.objective, focus: initial.fineFocus,
    stageX: initial.stageX, stageY: initial.stageY, specimen: "mitosis",
    overstained: false, bubble: false, cracked: false,
    cells: null, fieldRadiusUm: null
  });
  microscope.element.classList.add("bio-microscope-wrap");
  const slide = mountSlidePrepTray(slideHost, { stain: "acetocarmine", coverslip: true, bubble: false });
  const dropper = mountDropperBottle(dropperHost, { label: "ACETOCARMINE", fillLevel: 0.6, liquidColor: "#a31545", lifted: false });
  const instruments = [microscope, slide, dropper];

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
    for (const button of coverslipButtons) {
      const active = button.dataset.value === state.coverslipMode;
      button.classList.toggle("active", active);
      button.setAttribute("aria-pressed", String(active));
    }
  }

  function renderFaults(derived) {
    faultHost.replaceChildren();
    if (!derived.faults.length) {
      faultHost.append(resetFaultsButton);
      resetFaultsButton.hidden = true;
      return;
    }
    resetFaultsButton.hidden = false;
    for (const fault of derived.faults) {
      faultHost.append(h("div", { class: "bio-fault", "data-fault": fault.code },
        h("strong", { text: FAULT_TITLES[fault.code] || fault.code.toUpperCase() }),
        h("p", { text: `${fault.message} ${fault.hint}` })
      ));
    }
    faultHost.append(resetFaultsButton);
  }

  function render(state, providedDerived) {
    const derived = providedDerived || evaluate(state);
    syncControls(state);

    microscope.render({
      eyepiece: state.eyepiece, objective: state.objective, focus: state.fineFocus,
      stageX: state.stageX, stageY: state.stageY, specimen: "mitosis",
      overstained: derived.overstained, bubble: derived.bubble, cracked: derived.cracked,
      cells: derived.fieldCells, fieldRadiusUm: derived.fieldRadiusUm
    });
    slide.render({ stain: "acetocarmine", coverslip: true, bubble: derived.bubble });
    dropper.render({ label: "ACETOCARMINE", fillLevel: 0.6, liquidColor: "#a31545", lifted: false });

    const totalMag = derived.totalMagnification;
    const dividing = derived.dividingCells;
    const total = derived.totalCells;
    telemetryRefs.get("totalMagnification").textContent = `${totalMag}×`;
    telemetryRefs.get("zone").textContent = derived.zoneLabel;
    telemetryRefs.get("totalCells").textContent = String(total);
    telemetryRefs.get("dividingCells").textContent = String(dividing);
    telemetryRefs.get("mitoticIndexPct").textContent = `${derived.mitoticIndexPct.toFixed(2)} %`;
    telemetryRefs.get("focusPercent").textContent = `${derived.focusPercent}%`;

    const critical = derived.faults.find((fault) => fault.severity === "critical");
    if (critical) {
      statusEl.className = "bio-status fault";
      statusEl.textContent = `FAULT • ${critical.message}`;
      api.showToast(critical.message, true);
    } else if (derived.canLog) {
      statusEl.className = "bio-status good";
      statusEl.textContent = `FIELD VALID • ${total} cells, ${dividing} dividing — MI ${derived.mitoticIndexPct.toFixed(2)}% — log the reading`;
    } else if (derived.logBlockReason) {
      statusEl.className = "bio-status warn";
      statusEl.textContent = `BLOCKED • ${derived.logBlockReason}`;
    } else {
      statusEl.className = "bio-status";
      statusEl.textContent = "ADJUST • Bring the field into focus over the meristem";
    }

    renderFaults(derived);
    advisoryHost.replaceChildren();
    if (!derived.canLog && !critical && derived.logBlockReason) {
      advisoryHost.append(h("p", { class: "bio-advisory", text: derived.logBlockReason }));
    }
    advisoryHost.append(h("p", { class: "bio-help", text: "Log ≥3 meristem fields at 400×; the record graphs dividing vs total cells." }));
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

// Needed by the primer panel (buildPrimerPanel calls view.primerDiagram).
function svgRoot(viewBox, ariaLabel, className) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", viewBox);
  svg.setAttribute("aria-label", ariaLabel);
  svg.setAttribute("class", className || "");
  svg.style.cssText = "width:100%;height:auto;display:block;";
  return svg;
}
function circle(cx, cy, r, attrs) {
  const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
  c.setAttribute("cx", cx); c.setAttribute("cy", cy); c.setAttribute("r", r);
  for (const [k, v] of Object.entries(attrs || {})) c.setAttribute(k, v === true ? "" : String(v));
  return c;
}
function text(x, y, content, attrs) {
  const t = document.createElementNS("http://www.w3.org/2000/svg", "text");
  t.setAttribute("x", x); t.setAttribute("y", y);
  for (const [k, v] of Object.entries(attrs || {})) t.setAttribute(k, v === true ? "" : String(v));
  t.textContent = content;
  return t;
}
function line(x1, y1, x2, y2, attrs) {
  const l = document.createElementNS("http://www.w3.org/2000/svg", "line");
  l.setAttribute("x1", x1); l.setAttribute("y1", y1); l.setAttribute("x2", x2); l.setAttribute("y2", y2);
  for (const [k, v] of Object.entries(attrs || {})) l.setAttribute(k, v === true ? "" : String(v));
  return l;
}
