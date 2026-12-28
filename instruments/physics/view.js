// Shared, dependency-free bench shell for the physics experiment views.
// The lab modules retain their own mount() and primerDiagram() exports.

let nextScope = 0;

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "checked") node.checked = Boolean(value);
    else if (key === "value") node.value = value;
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function styleText(scope) {
  return `
.${scope} { display:grid; gap:14px; min-width:0; color:var(--text-primary); }
.${scope} .physics-layout { display:grid; grid-template-columns:minmax(0,1fr) 360px; gap:16px; align-items:start; min-width:0; }
.${scope} .physics-bench { border:1px solid var(--border-subtle); border-radius:var(--radius-lg); background:var(--bg-panel); overflow:hidden; min-width:0; }
.${scope} .physics-bench-head { display:flex; align-items:center; justify-content:space-between; gap:12px; padding:10px 14px; border-bottom:1px solid var(--border-subtle); flex-wrap:wrap; }
.${scope} .physics-bench-title { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.${scope} .physics-bench-title strong { font-size:12px; letter-spacing:.02em; }
.${scope} .physics-bench-hint { font-size:11px; color:var(--text-muted); font-family:var(--font-mono); overflow-wrap:anywhere; }
.${scope} .physics-stage { padding:12px; background:var(--bg-bench); display:grid; gap:12px; min-width:0; }
.${scope} .physics-instruments { display:grid; gap:12px; min-width:0; }
.${scope} .physics-instruments.two-up { grid-template-columns:repeat(2,minmax(0,1fr)); }
.${scope} .physics-instruments.three-up { grid-template-columns:repeat(3,minmax(0,1fr)); }
.${scope} .physics-drawer { display:grid; gap:8px; min-width:0; }
.${scope} .physics-section { border:1px solid var(--border-subtle); border-radius:var(--radius-lg); background:var(--bg-panel); padding:10px; display:grid; gap:8px; min-width:0; }
.${scope} .physics-section h3 { margin:0; font-size:11px; letter-spacing:.1em; text-transform:uppercase; color:var(--text-secondary); }
.${scope} .physics-control { display:grid; gap:3px; min-width:0; }
.${scope} .physics-control-head { display:flex; justify-content:space-between; gap:10px; font-size:12px; color:var(--text-secondary); }
.${scope} .physics-control-head output { color:var(--accent-primary); font-family:var(--font-mono); white-space:nowrap; font-variant-numeric:tabular-nums; }
.${scope} .physics-control input[type="range"] { margin:0; min-width:0; }
.${scope} .physics-toggles { display:grid; gap:8px; }
.${scope} .physics-toggle { display:flex; align-items:center; gap:9px; font-size:13px; color:var(--text-secondary); cursor:pointer; }
.${scope} .physics-toggle input { width:17px; height:17px; accent-color:var(--accent-primary); flex:none; }
.${scope} .physics-telemetry { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:6px; }
.${scope} .physics-telemetry > div { padding:7px 9px; border:1px solid var(--border-subtle); border-radius:var(--radius-md); background:var(--bg-bench); min-width:0; }
.${scope} .physics-telemetry span { display:block; font-size:10.5px; color:var(--text-muted); }
.${scope} .physics-telemetry strong { display:block; font:600 12.5px var(--font-mono); color:var(--text-primary); overflow-wrap:anywhere; font-variant-numeric:tabular-nums; }
.${scope} .physics-status { padding:8px 11px; border-radius:var(--radius-md); border:1px solid var(--border-subtle); font:11.5px/1.45 var(--font-mono); color:var(--text-secondary); background:var(--bg-bench); }
.${scope} .physics-status.good { border-color:var(--accent-success); color:var(--accent-success); }
.${scope} .physics-status.warn { border-color:var(--accent-amber); color:var(--accent-amber); }
.${scope} .physics-status.fault { border-color:var(--accent-fault); color:var(--accent-fault); }
.${scope} .physics-faults { display:grid; gap:8px; }
.${scope} .physics-fault { border:1px solid var(--accent-fault); border-radius:var(--radius-md); padding:9px 11px; background:rgba(244,63,94,.08); font-size:12px; color:var(--text-primary); }
.${scope} .physics-fault strong { display:block; color:var(--accent-fault); font-size:11px; letter-spacing:.04em; }
.${scope} .physics-fault p { margin:4px 0 0; color:var(--text-secondary); line-height:1.45; }
.${scope} .physics-actions { display:flex; flex-wrap:wrap; gap:8px; }
.${scope} .physics-help { margin:0; font-size:11px; line-height:1.4; color:var(--text-muted); }
.${scope} .instrument-mount { min-width:0; }
.${scope} .physics-instruments .instrument-svg { display:block; width:100%; height:auto; max-height:560px; }@media (max-width:1000px) {  .${scope} .physics-layout { grid-template-columns:minmax(0,1fr); }
  .${scope} .physics-instruments.two-up { grid-template-columns:1fr; }
  .${scope} .physics-instruments.three-up { grid-template-columns:repeat(2,minmax(0,1fr)); }
}
@media (max-width:600px) {
  .${scope} .physics-instruments.three-up { grid-template-columns:1fr; }
}
@media (max-width:600px) {
  .${scope} { gap:10px; }
  .${scope} .physics-stage { padding:7px; }
  .${scope} .physics-bench-head { padding:9px 10px; }
  .${scope} .physics-telemetry { grid-template-columns:1fr; }
  .${scope} .physics-section { padding:9px; }
}
`;
}

function formatValue(value, digits = 2, unit = "") {
  const number = Number(value);
  const formatted = Number.isFinite(number) ? number.toFixed(digits) : "—";
  return `${formatted}${unit ? ` ${unit}` : ""}`;
}

/**
 * mountPhysicsLab builds the common controls, telemetry and lifecycle while
 * leaving apparatus construction to the experiment's shared instrument mount.
 * config.setup(host, initialState) returns { items, render(state, derived) }.
 */
export function mountPhysicsLab(container, api, config) {
  const scope = `physics-lab-${++nextScope}`;
  const root = h("div", { class: `${scope} physics-lab`, "data-lab": config.id });
  const style = h("style", { text: styleText(scope) });
  document.head.append(style);
  container.append(root);

  const listeners = [];
  const listen = (target, type, handler) => {
    target.addEventListener(type, handler);
    listeners.push(() => target.removeEventListener(type, handler));
  };

  const instrumentHost = h("div", { class: "physics-instruments" });
  const bench = h("section", { class: "physics-bench", "aria-label": `${config.title} bench` },
    h("div", { class: "physics-bench-head" },
      h("div", { class: "physics-bench-title" },
        h("span", { class: "badge teal", text: config.badge || "Physics Bench" }),
        h("strong", { text: config.title })
      ),
      h("span", { class: "physics-bench-hint", text: config.equation || "" })
    ),
    h("div", { class: "physics-stage" }, instrumentHost)
  );

  const statusEl = h("div", { class: "physics-status", role: "status", "aria-live": "polite" });
  const faultHost = h("div", { class: "physics-faults", role: "alert" });
  const controls = new Map();

  function makeSlider(control) {
    const output = h("output", { "data-output": control.key });
    const input = h("input", {
      type: "range", min: control.min, max: control.max, step: control.step,
      value: control.defaultValue ?? control.min, "aria-label": control.label,
      "data-control": control.key
    });
    const format = (value) => formatValue(value, control.digits ?? 1, control.unit || "");
    const label = h("label", { class: "physics-control" },
      h("span", { class: "physics-control-head" }, h("span", { text: control.label }), output),
      input
    );
    listen(input, "input", () => {
      output.textContent = format(input.value);
      api.dispatch({ type: "set", key: control.key, value: Number(input.value) });
    });
    listen(input, "change", () => api.playSound("click"));
    controls.set(control.key, { input, output, format, toggle: false });
    return label;
  }

  function makeToggle(control) {
    const input = h("input", { type: "checkbox", "data-control": control.key, "aria-label": control.label });
    const label = h("label", { class: "physics-toggle" }, input, h("span", { text: control.label }));
    listen(input, "change", () => {
      api.dispatch({ type: "toggle", key: control.key });
      api.playSound("click");
    });
    controls.set(control.key, { input, output: null, format: String, toggle: true });
    return label;
  }

  const setupControls = (config.controls || []).map(makeSlider);
  const setupSection = h("section", { class: "physics-section" },
    h("h3", { text: "Apparatus Setup" }),
    ...setupControls
  );
  const toggles = (config.toggles || []).map(makeToggle);
  const liveSection = h("section", { class: "physics-section" },
    h("h3", { text: "Technique & Faults" }),
    h("div", { class: "physics-toggles" }, ...toggles)
  );

  const telemetryRefs = new Map();
  const telemetry = h("div", { class: "physics-telemetry" },
    (config.telemetry || []).map((item) => {
      const valueEl = h("strong", { text: "—" });
      telemetryRefs.set(item.key, valueEl);
      return h("div", {}, h("span", { text: item.label }), valueEl);
    })
  );
  const telemetrySection = h("section", { class: "physics-section" },
    h("h3", { text: "Telemetry & Actions" }), telemetry
  );

  const resetButton = h("button", { type: "button", class: "danger", "data-qa": "reset-fault", text: "Reset Faults" });
  // The application toolbar already owns this QA selector. Add a local action
  // only for standalone mounts so strict selectors never match two buttons.
  const externalLogAction = document.querySelector('[data-qa="log-reading"]');
  const logButton = externalLogAction ? null : h("button", {
    type: "button", class: "primary", "data-qa": "log-reading", text: "Log Reading"
  });
  listen(resetButton, "click", () => {
    api.dispatch({ type: "resetFaults" });
    api.playSound("click");
  });
  if (logButton) listen(logButton, "click", () => { api.logReading(); });

  const drawer = h("aside", { class: "physics-drawer", "aria-label": `${config.title} controls and telemetry` },
    statusEl, faultHost, setupSection, liveSection, telemetrySection,
    h("div", { class: "physics-actions" }, ...(logButton ? [logButton] : []), resetButton)
  );
  root.append(h("div", { class: "physics-layout" }, bench, drawer));

  const initial = api.getState();
  const setup = config.setup(instrumentHost, initial) || {};
  const items = setup.items || [];
  if (config.hostTwoUp || setup.hostTwoUp) instrumentHost.classList.add("two-up");
  if (config.hostThreeUp || setup.hostThreeUp) instrumentHost.classList.add("three-up");
  let previousCritical = "";

  function syncControls(state) {
    for (const [key, control] of controls) {
      const value = Number(state[key]);
      if (control.toggle) control.input.checked = Boolean(value);
      else if (document.activeElement !== control.input || Number(control.input.value) !== value) {
        control.input.value = String(value);
      }
      if (control.output) control.output.textContent = control.format(value);
    }
  }

  function renderFaults(faults) {
    faultHost.replaceChildren();
    for (const fault of faults) {
      faultHost.append(h("div", { class: "physics-fault", "data-fault": fault.code },
        h("strong", { text: fault.code.toUpperCase().replaceAll("_", " ") }),
        h("p", { text: `${fault.message || ""} ${fault.hint || ""}`.trim() })
      ));
    }
  }

  function render(state, providedDerived) {
    const derived = providedDerived || config.evaluate(state);
    const faults = derived.faults || [];
    syncControls(state);
    if (typeof setup.render === "function") setup.render(state, derived);

    for (const item of config.telemetry || []) {
      const ref = telemetryRefs.get(item.key);
      if (!ref) continue;
      const value = derived[item.key];
      ref.textContent = typeof item.format === "function"
        ? item.format(value, derived)
        : formatValue(value, item.digits ?? 2, item.unit || "");
    }

    renderFaults(faults);
    const critical = faults.find((fault) => fault.severity === "critical");
    const criticalSignature = critical ? critical.code : "";
    if (critical && criticalSignature !== previousCritical) api.showToast(critical.message, true);
    previousCritical = criticalSignature;

    const status = typeof config.status === "function"
      ? config.status(derived, state)
      : derived.canLog
        ? { tone: "good", text: "READY — adjust the apparatus and log a reading" }
        : { tone: "warn", text: derived.logBlockReason || "ADJUST — complete the experiment" };
    statusEl.className = `physics-status ${status.tone || ""}`.trim();
    statusEl.textContent = status.text;
  }

  render(initial, config.evaluate(initial));

  return {
    render,
    resize() {
      for (const item of items) item.resize?.();
    },
    destroy() {
      for (const cleanup of listeners.splice(0)) cleanup();
      for (const item of items) item.destroy?.();
      if (typeof setup.destroy === "function") setup.destroy();
      style.remove();
      root.remove();
    }
  };
}
