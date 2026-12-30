// OpenSchool-online — 5-stage lab host.
// Pure vanilla ES module. Loads a lab from ?lab=<id>&stage=<stage>, mounts the
// unified shell, and wires IndexedDB persistence, grapher, record export & viva.
import { mountShell } from "./shell.js";
import { createAudioEngine } from "./audio.js";
import * as store from "./store.js";
import { mountGrapher } from "./grapher.js";
import { exportPracticalRecord, exportBatchPracticalRecords } from "./pdf_record.js";
import { createTutorBridge, evaluateAnswer, offlineViva } from "./tutor_bridge.js";

const STAGES = [
  { id: "primer", label: "1 · Concept Primer" },
  { id: "procedure", label: "2 · Pre-Lab & Setup" },
  { id: "bench", label: "3 · Lab Bench" },
  { id: "record", label: "4 · Practical Record" },
  { id: "viva", label: "5 · Viva & Exam" }
];

const SUBJECT_LABEL = { physics: "Physics", chemistry: "Chemistry", biology: "Biology" };
const SUBJECT_FOLDER = { phy: "physics", chem: "chemistry", bio: "biology" };

const LABS = [
  {
    id: "phy-12-meter-bridge",
    subject: "physics",
    class: 12,
    chapter: "Current Electricity",
    title: "Meter Bridge: Unknown Resistance & Specific Resistance",
    blurb: "Balance a metre-bridge wire, measure the wire with a screw gauge, and recover X and resistivity ρ."
  },
  {
    id: "chem-12-kmno4-titration",
    subject: "chemistry",
    class: 12,
    chapter: "Volumetric Analysis · d- and f-Block Elements",
    title: "KMnO₄ Titration: Oxalic Acid & Mohr's Salt",
    blurb: "Standardise KMnO₄ in acidic medium, read the burette meniscus, and calculate molarity from concordant titres."
  },
  {
    id: "bio-12-onion-mitosis",
    subject: "biology",
    class: 12,
    chapter: "Cell Cycle & Cell Division",
    title: "Onion Root Tip Mitosis: Mitotic Index",
    blurb: "Prepare a stained root-tip squash, resolve chromosomes under the compound microscope, and compute the mitotic index."
  },
  {
    id: "phy-11-vernier-calipers",
    subject: "physics",
    class: 11,
    chapter: "Units and Measurements",
    title: "Vernier Calipers: Diameter and Internal Volume of a Beaker",
    blurb: "Read MSR and VSR, correct for signed zero error, and compute beaker volume from the corrected diameter."
  },
  { id: "phy-11-screw-gauge", subject: "physics", class: 11, chapter: "Units and Measurements", title: "Screw Gauge: Diameter of a Wire", blurb: "Measure wire diameter with pitch and circular scale." },
  { id: "phy-11-spherometer", subject: "physics", class: 11, chapter: "Units and Measurements", title: "Spherometer: Radius of Curvature of a Spherical Surface", blurb: "Measure sagitta and leg spacing to find radius of curvature." },
  { id: "phy-11-simple-pendulum", subject: "physics", class: 11, chapter: "Oscillations", title: "Simple Pendulum: Acceleration Due to Gravity", blurb: "Time oscillations and compute g." },
  { id: "phy-11-hookes-law-spring", subject: "physics", class: 11, chapter: "Mechanical Properties of Solids", title: "Helical Spring: Force Constant via Load-Extension Graph", blurb: "Measure load and extension, then determine k from the graph." },
  { id: "phy-11-surface-tension-capillary", subject: "physics", class: 11, chapter: "Mechanical Properties of Fluids", title: "Surface Tension of Water by Capillary Rise Method", blurb: "Measure capillary rise and compute surface tension." },
  { id: "phy-11-stokes-viscosity", subject: "physics", class: 11, chapter: "Mechanical Properties of Fluids", title: "Coefficient of Viscosity by Terminal Velocity (Stokes' Law)", blurb: "Measure terminal velocity and compute viscosity." },
  { id: "phy-11-resonance-tube", subject: "physics", class: 11, chapter: "Waves", title: "Speed of Sound in Air Using Resonance Tube (Two Positions)", blurb: "Find two resonances and compute the speed of sound." },
  { id: "phy-11-friction-inclined", subject: "physics", class: 11, chapter: "Laws of Motion", title: "Limiting Friction and Downward Force on Inclined Plane", blurb: "Measure limiting friction and downhill force on an incline." },
  { id: "phy-09-archimedes-buoyancy", subject: "physics", class: 9, chapter: "Gravitation (Floatation)", title: "Archimedes' Principle and Relative Density of a Solid", blurb: "Weigh in air and water to find buoyant force and relative density." },
  { id: "phy-09-sound-reflection", subject: "physics", class: 9, chapter: "Sound", title: "Verification of Laws of Reflection of Sound Waves", blurb: "Verify angle_i = angle_r with a baffle." }
];

function labMeta(id) {
  const found = LABS.find((lab) => lab.id === id);
  if (found) return found;
  const match = /^(phy|chem|bio)-(\d{2})-(.+)$/.exec(id || "");
  if (!match) return null;
  const subject = SUBJECT_FOLDER[match[1]];
  return {
    id,
    subject,
    class: Number(match[2]),
    chapter: "",
    title: id,
    folder: `${subject}/${id}`
  };
}

function labFolder(meta) {
  return meta.folder || `${meta.subject}/${meta.id}`;
}

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = String(value);
    else if (key === "checked") node.checked = Boolean(value);
    else if (key === "value") node.value = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2).toLowerCase(), value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  appendChildren(node, children);
  return node;
}

function appendChildren(node, children) {
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
}

let toastTimer = null;
function showToast(message, isError = false) {
  const toast = document.getElementById("toast");
  if (!toast) return;
  toast.textContent = String(message);
  toast.className = `toast${isError ? " error" : ""}`;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
}

function formatSmart(value) {
  if (value === null || value === undefined || value === "") return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  if (Number.isInteger(num)) return String(num);
  const abs = Math.abs(num);
  if (abs !== 0 && abs < 1e-3) return num.toExponential(3);
  return String(Number(num.toFixed(4)));
}

function prettyGivenKey(key) {
  const units = { cm: "cm", mm: "mm", ohm: "Ω", ml: "mL", m: "m", s: "s", g: "g", degC: "°C" };
  const match = /^(.*)_([a-zA-Z]+)$/.exec(key);
  if (match && units[match[2]]) return `${match[1].replace(/_/g, " ")} (${units[match[2]]})`;
  return key.replace(/_/g, " ");
}

/* ------------------------------------------------------------------ */
/* Landing hub & error states                                          */
/* ------------------------------------------------------------------ */

function renderHub(host) {
  const cards = LABS.map((lab) => h("article", { class: "hub-card" },
    h("div", { class: "bench-toolbar-info" },
      h("span", { class: "badge teal", text: `Class ${lab.class}` }),
      h("span", { class: "badge", text: SUBJECT_LABEL[lab.subject] }),
      h("span", { class: "badge", text: "Offline-ready" })
    ),
    h("h2", { text: lab.title }),
    h("p", { class: "eyebrow", text: lab.chapter }),
    h("p", { text: lab.blurb }),
    h("a", { href: `./index.html?lab=${lab.id}&stage=bench`, text: "Open Lab Bench →" })
  ));
  host.replaceChildren(h("div", { class: "app-shell" },
    h("header", { class: "app-header" },
      h("div", { class: "app-heading" },
        h("p", { class: "eyebrow", text: "OpenSchool-online · Class 9–12 Virtual Science Laboratory" }),
        h("h1", { text: "Tactile Practical Labs, Fully Offline" })
      ),
      h("span", { class: "status-pill", text: "Zero-dependency · Local-first" })
    ),
    h("div", { class: "hub-grid" }, cards),
    h("p", { class: "hub-note", text: "Every observation, graph and viva score is stored locally in your browser with IndexedDB. No account or network connection is required after first load." })
  ));
}

function renderError(host, message) {
  host.replaceChildren(h("div", { class: "app-shell" },
    h("div", { class: "card error-card" },
      h("h2", { text: "This lab could not be opened" }),
      h("p", { class: "card-sub", text: "Check that the lab files exist under /labs and reload the page." }),
      h("pre", { text: String(message) }),
      h("p", { style: "margin-top:12px" }, h("a", { href: "./index.html", text: "← Back to all labs" }))
    )
  ));
}

/* ------------------------------------------------------------------ */
/* Lab bootstrap                                                       */
/* ------------------------------------------------------------------ */

async function boot() {
  const host = document.getElementById("app");
  if (!host) return;
  const params = new URLSearchParams(location.search);
  const qaMode = params.has("qa");
  if (!qaMode && "serviceWorker" in navigator && location.protocol.startsWith("http")) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }
  const labId = params.get("lab");
  if (!labId) {
    renderHub(host);
    return;
  }
  const meta = labMeta(labId);
  if (!meta) {
    renderError(host, `Unknown lab id "${labId}".`);
    return;
  }
  try {
    await bootLab(host, meta, params);
  } catch (error) {
    console.error(error);
    renderError(host, error?.stack || error?.message || error);
  }
}

async function bootLab(host, meta, params) {
  const labId = meta.id;
  const folder = labFolder(meta);
  const fetchJson = (name) => fetch(`./labs/${folder}/${name}`).then((res) => {
    if (!res.ok) throw new Error(`Failed to load labs/${folder}/${name} (${res.status})`);
    return res.json();
  });
  const importLab = (name) => import(new URL(`../labs/${folder}/${name}`, import.meta.url).href);

  const [spec, content, sim, view] = await Promise.all([
    fetchJson("spec.json"),
    fetchJson("content.json"),
    importLab("sim.js"),
    importLab("view.js")
  ]);

  const qaMode = params.has("qa");
  const requestedStage = params.get("stage") || "bench";
  const initialStage = STAGES.some((stage) => stage.id === requestedStage) ? requestedStage : "bench";

  let trials = [];
  let savedStudentName = "";
  let savedAudioEnabled = true;
  let tutorSettings = { aiEndpoint: "", aiModel: "", apiKey: "" };
  const stagesCompleted = [false, false, false, false, false];
  try {
    const [observationRecord, progress, settings] = await Promise.all([
      store.getObservations(labId),
      store.getProgress(labId),
      store.getSettings()
    ]);
    trials = Array.isArray(observationRecord?.trials) ? observationRecord.trials : [];
    savedStudentName = typeof settings?.studentName === "string" ? settings.studentName : "";
    savedAudioEnabled = settings?.audioEnabled !== false;
    tutorSettings = {
      aiEndpoint: typeof settings?.aiEndpoint === "string" ? settings.aiEndpoint : "",
      aiModel: typeof settings?.aiModel === "string" ? settings.aiModel : "",
      apiKey: typeof settings?.apiKey === "string" ? settings.apiKey : ""
    };
    if (Array.isArray(progress?.stagesCompleted)) {
      progress.stagesCompleted.slice(0, 5).forEach((value, index) => { stagesCompleted[index] = Boolean(value); });
    }
  } catch (error) {
    console.warn("Local storage unavailable, continuing in memory.", error);
  }

  const audio = createAudioEngine({ enabled: savedAudioEnabled });
  let state = sim.createInitialState();
  let derived = sim.evaluate(state);
  let viewHandle = null;
  let shell = null;

  host.replaceChildren();
  shell = mountShell(host, {
    title: spec.title,
    eyebrow: `Class ${spec.class} · ${SUBJECT_LABEL[meta.subject] || meta.subject} · ${spec.chapter}`,
    stages: STAGES,
    activeStage: initialStage,
    onStageChange: (stage) => { if (shell) handleStage(stage.id); },
    status: "Saved locally"
  });

  const audioToggle = h("button", {
    type: "button",
    class: "audio-toggle",
    "data-qa": "audio-toggle",
    "aria-pressed": savedAudioEnabled ? "false" : "true",
    text: savedAudioEnabled ? "Sound: On" : "Sound: Muted"
  });
  audioToggle.addEventListener("click", () => {
    savedAudioEnabled = !savedAudioEnabled;
    audio.setEnabled(savedAudioEnabled);
    audioToggle.setAttribute("aria-pressed", savedAudioEnabled ? "false" : "true");
    audioToggle.textContent = savedAudioEnabled ? "Sound: On" : "Sound: Muted";
    store.saveSettings({ audioEnabled: savedAudioEnabled }).catch(() => {});
  });
  shell.element.querySelector(".app-header")?.append(audioToggle);

  /* ---------------- Panels ---------------- */
  const panels = {
    primer: h("section", { class: "stage-panel", "data-panel": "primer", hidden: true }),
    procedure: h("section", { class: "stage-panel", "data-panel": "procedure", hidden: true }),
    bench: h("section", { class: "stage-panel", "data-panel": "bench", hidden: true }),
    record: h("section", { class: "stage-panel", "data-panel": "record", hidden: true }),
    viva: h("section", { class: "stage-panel", "data-panel": "viva", hidden: true })
  };
  Object.values(panels).forEach((panel) => shell.main.append(panel));

  buildPrimerPanel(panels.primer, spec, content, view);
  buildProcedurePanel(panels.procedure, spec, content);
  const benchRefs = buildBenchPanel(panels.bench, spec, sim, view, meta);
  const recordRefs = buildRecordPanel(panels.record, spec, savedStudentName);
  const vivaRefs = buildVivaPanel(panels.viva, content, () => trials, tutorSettings, (nextTutor) => {
    tutorSettings = { ...nextTutor };
    store.saveSettings(tutorSettings).catch(() => {});
    showToast("Tutor settings saved locally");
  });

  /* ---------------- Bench API ---------------- */
  const api = {
    getState: () => state,
    dispatch(action) {
      state = sim.step(state, action);
      derived = sim.evaluate(state);
      try {
        viewHandle?.render?.(state, derived);
      } catch (error) {
        console.error("Lab view render failed", error);
      }
      updateToolbar();
    },
    logReading: () => logReading(),
    playSound(name) {
      try { audio.play(name); } catch { /* audio is optional */ }
    },
    showToast
  };

  viewHandle = view.mount(benchRefs.viewRoot, api);
  viewHandle?.render?.(state, derived);

  /* ---------------- Persistence helpers ---------------- */
  function persistProgress() {
    store.saveProgress(labId, { stagesCompleted: [...stagesCompleted] }).catch(() => {});
  }

  function markStage(index) {
    if (index < 0 || index > 4) return;
    if (!stagesCompleted[index]) {
      stagesCompleted[index] = true;
      persistProgress();
    }
  }

  function updatePill() {
    const text = trials.length
      ? `Saved locally · ${trials.length} trial${trials.length === 1 ? "" : "s"}`
      : "Offline · Local storage";
    shell.setStatus(text);
  }

  async function logReading() {
    derived = sim.evaluate(state);
    const row = typeof sim.captureReading === "function"
      ? sim.captureReading(state)
      : sim.computeObservationRow(state);
    if (!row) {
      const reason = derived?.logBlockReason
        || derived?.faults?.[0]?.message
        || "Complete the experiment before logging a reading.";
      api.playSound("fault");
      showToast(reason, true);
      return false;
    }
    try {
      const saved = await store.addObservation(labId, { values: row });
      trials = Array.isArray(saved?.trials) ? saved.trials : [...trials, { values: row }];
    } catch (error) {
      console.warn("Could not persist reading; keeping it in memory.", error);
      trials = [...trials, { id: `mem-${Date.now()}`, values: row, loggedAt: new Date().toISOString() }];
    }
    markStage(2);
    markStage(3);
    api.playSound("log");
    showToast(`Reading logged — Trial ${trials.length}`);
    updateToolbar();
    refreshRecord();
    refreshViva();
    updatePill();
    return true;
  }

  async function removeTrial(trialId) {
    try {
      const saved = await store.deleteObservation(labId, trialId);
      trials = Array.isArray(saved?.trials) ? saved.trials : trials.filter((trial) => trial.id !== trialId);
    } catch (error) {
      trials = trials.filter((trial) => trial.id !== trialId);
    }
    refreshRecord();
    refreshViva();
    updateToolbar();
    updatePill();
    showToast("Trial removed");
  }

  /* ---------------- Bench toolbar ---------------- */
  function updateToolbar() {
    const faults = derived?.faults || [];
    const critical = faults.find((fault) => fault.severity === "critical");
    let hint = "Adjust the apparatus until the reading is valid.";
    let cls = "bench-toolbar-hint";
    if (critical) {
      hint = `FAULT · ${critical.message}`;
      cls += " fault-text";
    } else if (derived?.atBalance || derived?.canLog) {
      hint = "Reading valid — log it to the Practical Record.";
      cls += " good-text";
    } else if (derived?.logBlockReason) {
      hint = derived.logBlockReason;
    }
    benchRefs.hint.textContent = hint;
    benchRefs.hint.className = cls;
    benchRefs.count.textContent = `${trials.length} reading${trials.length === 1 ? "" : "s"} logged`;
  }

  benchRefs.logButton.addEventListener("click", () => { logReading(); });
  benchRefs.resetButton.addEventListener("click", () => {
    state = sim.createInitialState();
    derived = sim.evaluate(state);
    viewHandle?.render?.(state, derived);
    updateToolbar();
    api.playSound("click");
    showToast("Bench reset to initial setup");
  });

  /* ---------------- Record panel ---------------- */
  function summarize() {
    if (typeof sim.summarize === "function") {
      try {
        const result = sim.summarize(trials) || { items: [], values: {} };
        if (!Array.isArray(result.items)) result.items = [];
        if (typeof result.values !== "object" || result.values === null) result.values = {};
        return result;
      } catch (error) { console.warn(error); }
    }
    const rows = trials
      .map((trial) => trial?.values || trial)
      .filter((row) => row && typeof row === "object");
    if (!rows.length) return { items: [], values: {} };
    const firstKey = Object.keys(rows[0]).find((key) => Number.isFinite(Number(rows[0][key])));
    const values = {};
    if (firstKey) {
      const numericRows = rows.filter((row) => Number.isFinite(Number(row[firstKey])));
      values[firstKey] = numericRows.reduce((sum, row) => sum + Number(row[firstKey]), 0) / numericRows.length;
      values.trials = numericRows.length;
    }
    return {
      items: [{ label: "Readings logged", value: String(rows.length) }],
      values
    };
  }

  function refreshRecord() {
    const summary = summarize();
    recordRefs.renderTable(trials, spec, removeTrial);
    recordRefs.renderResults(summary, trials.length);
    const graph = spec.graph || {};
    const points = graph.enabled === false ? [] : trials
      .map((trial) => trial?.values || trial)
      .map((row, index) => ({
        x: Number(row?.[graph.x_key]),
        y: Number(row?.[graph.y_key]),
        label: `T${index + 1}`
      }))
      .filter((point) => Number.isFinite(point.x) && Number.isFinite(point.y));
    recordRefs.grapher.render(points);
  }

  const persistStudentName = () => {
    savedStudentName = recordRefs.studentInput.value.trim();
    store.saveSettings({ studentName: savedStudentName }).catch(() => {});
  };
  recordRefs.studentInput.addEventListener("change", persistStudentName);
  recordRefs.studentInput.addEventListener("blur", persistStudentName);

  function buildRecordPayload(targetMeta, targetSpec, targetContent, targetTrials, targetSummary, graphNode = null) {
    const columns = targetSpec.observation_table?.columns || [];
    const headers = columns.map((column) => `${column.header}${column.unit && column.unit !== "1" ? ` (${column.unit})` : ""}`);
    const observations = targetTrials.map((trial, index) => {
      const values = trial?.values || trial || {};
      const row = { Trial: index + 1 };
      columns.forEach((column) => {
        row[column.header + (column.unit && column.unit !== "1" ? ` (${column.unit})` : "")] =
          formatCellForRecord(values[column.key], column.decimals);
      });
      return row;
    });
    const resultText = targetSummary?.items?.length
      ? targetSummary.items.map((item) => `${item.label}: ${item.value}${item.detail ? ` (${item.detail})` : ""}`).join(". ")
      : "No readings logged yet.";
    return {
      subject: `Class ${targetSpec.class} ${SUBJECT_LABEL[targetMeta.subject] || targetMeta.subject} · ${targetSpec.chapter}`,
      title: targetSpec.title,
      student: recordRefs.studentInput.value.trim() || "—",
      date: new Date().toLocaleDateString("en-IN"),
      aim: targetSpec.aim,
      apparatus: (targetContent.apparatus_checklist || []).map((item) => item.name).join(", "),
      formula: (targetSpec.equations || []).map((equation) => equation.expression).join(" ; "),
      precautions: (targetContent.precautions || []).join(" "),
      observations,
      columns: ["Trial", ...headers],
      result: resultText,
      graph: graphNode
    };
  }

  recordRefs.exportButton.addEventListener("click", () => {
    persistStudentName();
    exportPracticalRecord(
      buildRecordPayload(meta, spec, content, trials, summarize(), recordRefs.grapher.element.cloneNode(true))
    );
    markStage(3);
  });

  recordRefs.batchExportButton.addEventListener("click", async () => {
    persistStudentName();
    try {
      const backup = await store.exportData();
      const logged = (backup.observations || []).filter((entry) => Array.isArray(entry.trials) && entry.trials.length > 0);
      if (!logged.length) {
        showToast("Log readings in at least one lab before batch PDF export");
        return;
      }
      const records = [];
      for (const entry of logged) {
        const entryMeta = LABS.find((item) => item.id === entry.labId);
        if (!entryMeta) continue;
        if (entry.labId === labId) {
          records.push(buildRecordPayload(meta, spec, content, entry.trials, summarize(), recordRefs.grapher.element.cloneNode(true)));
          continue;
        }
        try {
          const base = `./labs/${entryMeta.subject}/${entryMeta.id}`;
          const [specRes, contentRes, simMod] = await Promise.all([
            fetch(`${base}/spec.json`),
            fetch(`${base}/content.json`),
            import(`../labs/${entryMeta.subject}/${entryMeta.id}/sim.js`)
          ]);
          if (!specRes.ok || !contentRes.ok) continue;
          const [entrySpec, entryContent] = await Promise.all([specRes.json(), contentRes.json()]);
          const entrySummary = typeof simMod.summarize === "function" ? simMod.summarize(entry.trials) : { items: [] };
          records.push(buildRecordPayload(entryMeta, entrySpec, entryContent, entry.trials, entrySummary, null));
        } catch (error) {
          console.warn(`Skipping ${entry.labId} in batch export:`, error);
        }
      }
      if (!records.length) {
        showToast("No exportable logged labs found");
        return;
      }
      exportBatchPracticalRecords(records, {
        title: "Practical Record Book",
        student: recordRefs.studentInput.value.trim() || "—",
        date: new Date().toLocaleDateString("en-IN")
      });
      markStage(3);
    } catch (error) {
      console.warn(error);
      showToast("Could not prepare batch PDF export", "fault");
    }
  });

  recordRefs.clearButton.addEventListener("click", async () => {
    if (!trials.length) {
      showToast("No logged readings to clear");
      return;
    }
    try {
      await store.saveObservations(labId, []);
    } catch (error) {
      console.warn(error);
    }
    trials = [];
    refreshRecord();
    refreshViva();
    updateToolbar();
    updatePill();
    showToast("All logged readings cleared");
  });

  /* ---------------- Viva panel ---------------- */
  function placeholderValues(trialsLocal) {
    const summary = summarize();
    const latest = trialsLocal.length ? (trialsLocal[trialsLocal.length - 1].values || trialsLocal[trialsLocal.length - 1]) : {};
    const rows = trialsLocal
      .map((trial) => trial?.values || trial)
      .filter((row) => row && typeof row === "object");
    const mean = {};
    const numericKeys = new Set(rows.flatMap((row) => Object.keys(row)));
    for (const key of numericKeys) {
      const values = rows.map((row) => Number(row[key])).filter(Number.isFinite);
      if (values.length === rows.length && values.length) {
        mean[key] = values.reduce((sum, value) => sum + value, 0) / values.length;
      }
    }
    return { latest, result: summary.values || {}, mean };
  }

  function resolvePlaceholders(text) {
    const { latest, result, mean } = placeholderValues(trials);
    const sources = { latest, result, mean };
    return String(text ?? "").replace(/\{\{\s*(latest|result|mean)\.([A-Za-z0-9_]+)\s*\}\}/g, (match, scope, key) => {
      const value = sources[scope]?.[key];
      return value === undefined || value === null ? "—" : formatSmart(value);
    });
  }

  function refreshViva() {
    vivaRefs.cards.forEach(({ item, questionEl, modelEl }) => {
      questionEl.textContent = resolvePlaceholders(item.question);
      if (modelEl) modelEl.textContent = resolvePlaceholders(item.model_answer || "");
    });
  }

  /* ---------------- Stage switching ---------------- */
  function handleStage(stageId) {
    Object.entries(panels).forEach(([id, panel]) => { panel.hidden = id !== stageId; });
    const index = STAGES.findIndex((stage) => stage.id === stageId);
    if (stageId === "bench") {
      requestAnimationFrame(() => { try { viewHandle?.resize?.(); } catch { /* ignore */ } });
      updateToolbar();
    }
    if (stageId === "record") refreshRecord();
    if (stageId === "viva") refreshViva();
    if (index >= 0) markStage(index);
  }

  /* ---------------- Initial paint ---------------- */
  refreshRecord();
  refreshViva();
  updateToolbar();
  updatePill();
  handleStage(initialStage);

  // Expose a tiny read-only handle for QA probes.
  globalThis.__openschoolLab = {
    id: labId,
    getState: () => state,
    getDerived: () => derived,
    getTrials: () => trials,
    logReading,
    setStage: (id) => shell.setStage(id)
  };

  host.addEventListener("openschool:destroy", () => {
    viewHandle?.destroy?.();
    audio.destroy();
  }, { once: true });

}

function formatCellForRecord(value, decimals) {
  if (value === null || value === undefined) return "—";
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);
  if (decimals !== undefined) return num.toFixed(decimals);
  if (Number.isInteger(num)) return String(num);
  if (Math.abs(num) < 1e-3 && Math.abs(num) > 0) return num.toExponential(3);
  return String(Number(num.toFixed(4)));
}

/* ------------------------------------------------------------------ */
/* Stage 1 — Concept Primer                                            */
/* ------------------------------------------------------------------ */

function buildPrimerPanel(panel, spec, content, view) {
  const primer = content.concept_primer || {};
  const worked = content.worked_example || {};
  const equations = new Map((spec.equations || []).map((equation) => [equation.id, equation]));
  const equationCards = (primer.equation_ids || []).map((id) => equations.get(id)).filter(Boolean).map((equation) =>
    h("div", { class: "formula-plate" },
      h("div", { class: "formula-expr", text: equation.expression }),
      h("div", { class: "formula-vars", text: `Variables: ${(equation.variables || []).join(" · ")}` })
    )
  );

  let diagram = null;
  if (typeof view.primerDiagram === "function") {
    try { diagram = view.primerDiagram(); } catch (error) { console.warn("primerDiagram failed", error); }
  }

  const givenChips = Object.entries(worked.given || {}).map(([key, value]) =>
    h("span", { text: `${prettyGivenKey(key)} = ${formatSmart(value)}` })
  );

  panel.append(
    h("div", { class: "card primer-hero" },
      h("span", { class: "badge teal", text: "Concept Primer" }),
      h("p", { class: "primer-hook", text: primer.hook || spec.aim }),
      h("p", { class: "primer-aim", text: spec.aim })
    ),
    h("div", { class: "primer-grid" },
      h("div", { class: "card" },
        h("h3", { text: "Core Intuition" }),
        h("p", { class: "primer-copy", text: primer.core_intuition }),
        h("div", { class: "sign-note" },
          h("strong", { text: "Sign & measurement convention · " }),
          primer.sign_convention_note
        )
      ),
      h("div", { class: "card" },
        h("h3", { text: "Governing Equations" }),
        h("div", { class: "formula-stack" }, equationCards)
      )
    ),
    h("div", { class: "primer-grid" },
      h("div", { class: "card" },
        h("h3", { text: "Working Principle" }),
        diagram ? h("div", { class: "diagram-card" }, diagram) : null,
        h("ul", { class: "takeaways" }, (primer.key_takeaways || []).map((text) => h("li", { text })))
      ),
      h("div", { class: "card" },
        h("h3", { text: "Worked Micro-Example" }),
        h("div", { class: "example-given" }, givenChips),
        h("ol", { class: "example-steps" }, (worked.steps || []).map((step) => h("li", { text: step }))),
        h("p", { class: "example-answer", text: `Final answer: ${formatSmart(worked.final_answer)} ${worked.unit || ""}` })
      )
    )
  );
}

/* ------------------------------------------------------------------ */
/* Stage 2 — Pre-Lab & Apparatus Setup                                 */
/* ------------------------------------------------------------------ */

function buildProcedurePanel(panel, spec, content) {
  const apparatus = content.apparatus_checklist || [];
  const apparatusProgress = h("span", { class: "check-progress", text: `0 / ${apparatus.length} verified` });
  const apparatusItems = apparatus.map((item) => {
    const checkbox = h("input", { type: "checkbox", "aria-label": `Verify ${item.name}` });
    const label = h("label", { class: "check-item" },
      checkbox,
      h("div", {},
        h("strong", { text: item.name }),
        h("span", { text: item.role }),
        h("em", { text: item.range_or_spec })
      )
    );
    checkbox.addEventListener("change", () => {
      label.classList.toggle("checked", checkbox.checked);
      const done = items.filter((entry) => entry.checkbox.checked).length;
      apparatusProgress.textContent = `${done} / ${apparatus.length} verified`;
    });
    return { checkbox, label };
  });
  const items = apparatusItems;

  const procedure = content.procedure_steps || [];
  const stepProgress = h("span", { class: "check-progress", text: `0 / ${procedure.length} steps done` });
  const stepItems = procedure.map((text, index) => {
    const checkbox = h("input", { type: "checkbox", "aria-label": `Mark step ${index + 1} done` });
    const label = h("label", { class: "step-item" },
      checkbox,
      h("span", { class: "step-num", text: String(index + 1).padStart(2, "0") }),
      h("span", { class: "step-text", text })
    );
    checkbox.addEventListener("change", () => {
      label.classList.toggle("checked", checkbox.checked);
      const done = stepItems.filter((entry) => entry.checkbox.checked).length;
      stepProgress.textContent = `${done} / ${procedure.length} steps done`;
    });
    return { checkbox, label };
  });

  const calibration = Object.entries(spec.constants || {})
    .filter(([key]) => !key.startsWith("TRUE_"))
    .map(([key, constant]) =>
      h("div", { class: "calib-cell", title: constant.description || key },
        h("span", { text: constant.symbol || key }),
        h("strong", { text: `${formatSmart(constant.value)} ${constant.unit || ""}` })
      )
    );

  const faultRows = (spec.faults || []).map((fault) =>
    h("div", { class: `fault-row${fault.severity === "critical" ? " critical" : ""}` },
      h("strong", { text: `${fault.code.replace(/_/g, " ").toUpperCase()} · ${fault.severity}` }),
      h("span", { text: fault.trigger_description }),
      h("span", { text: `Fix: ${fault.diagnostic_hint}` })
    )
  );

  panel.append(
    h("div", { class: "proc-grid" },
      h("div", { class: "proc-stack" },
        h("div", { class: "card" },
          h("div", { class: "card-head" },
            h("div", {},
              h("h2", { text: "Apparatus Checklist" }),
              h("p", { class: "card-sub", text: "Tick every instrument on the bench before you energise the circuit." })
            ),
            apparatusProgress
          ),
          h("ul", { class: "check-list" }, apparatusItems.map((entry) => entry.label))
        ),
        h("div", { class: "card" },
          h("div", { class: "card-head" },
            h("div", {},
              h("h2", { text: "Procedure" }),
              h("p", { class: "card-sub", text: "Work through each step on the Lab Bench and tick it off as you go." })
            ),
            stepProgress
          ),
          h("ul", { class: "check-list" }, stepItems.map((entry) => entry.label))
        )
      ),
      h("div", { class: "proc-stack" },
        h("div", { class: "card" },
          h("h3", { text: "Calibration & Least-Count Data" }),
          h("div", { class: "calib-grid" }, calibration)
        ),
        h("div", { class: "card" },
          h("h3", { text: "Fault Preview & Safety Gate" }),
          h("p", { class: "card-sub", style: "margin-bottom:10px", text: "Each condition below is reproducible on the bench. Recognise the symptom before it costs you a reading." }),
          h("div", { class: "fault-preview" }, faultRows)
        ),
        h("div", { class: "card" },
          h("h3", { text: "Precautions" }),
          h("ul", { class: "plain-list" }, (content.precautions || []).map((text) => h("li", { text })))
        ),
        h("div", { class: "card" },
          h("h3", { text: "Sources of Error" }),
          h("ul", { class: "plain-list" }, (content.sources_of_error || []).map((text) => h("li", { text })))
        )
      )
    )
  );
}

/* ------------------------------------------------------------------ */
/* Stage 3 — Lab Bench frame                                           */
/* ------------------------------------------------------------------ */

function buildBenchPanel(panel, spec, sim, view, meta) {
  const hint = h("span", { class: "bench-toolbar-hint", text: "Adjust the apparatus until the reading is valid." });
  const count = h("span", { class: "bench-toolbar-count", text: "0 readings logged" });
  const logButton = h("button", { type: "button", class: "primary", "data-qa": "log-reading", text: "Log Reading" });
  const resetButton = h("button", { type: "button", "data-qa": "reset-bench", text: "Reset Bench" });
  const viewRoot = h("div", { id: "bench-view-root" });
  panel.append(
    h("div", { class: "bench-toolbar", role: "toolbar", "aria-label": `${spec.title} bench actions` },
      h("div", { class: "bench-toolbar-info" },
        h("span", { class: "badge teal", text: `Class ${meta.class} ${SUBJECT_LABEL[meta.subject] || meta.subject}` }),
        hint,
        count
      ),
      h("div", { class: "bench-toolbar-actions" }, resetButton, logButton)
    ),
    viewRoot
  );
  return { hint, count, logButton, resetButton, viewRoot };
}

/* ------------------------------------------------------------------ */
/* Stage 4 — Practical Record & Grapher                               */
/* ------------------------------------------------------------------ */

function buildRecordPanel(panel, spec, initialStudentName = "") {
  const studentInput = h("input", {
    type: "text",
    class: "student-name-input",
    "data-qa": "student-name",
    placeholder: "Student name",
    "aria-label": "Student name for practical record",
    value: initialStudentName
  });
  const batchExportButton = h("button", { type: "button", "data-qa": "export-batch-pdf", text: "Export All Logged PDF" });
  const exportButton = h("button", { type: "button", class: "primary", "data-qa": "export-pdf", text: "Export Practical Record PDF" });
  const clearButton = h("button", { type: "button", class: "danger", "data-qa": "clear-trials", text: "Clear Readings" });
  const tableHost = h("div", { class: "table-wrap" });
  const resultHost = h("div", { class: "result-grid" });
  const graphHost = h("div", { class: "card graph-card" });
  const graphSpec = spec.graph || {};
  const columns = spec.observation_table?.columns || [];
  const xColumn = columns.find((column) => column.key === graphSpec.x_key);
  const yColumn = columns.find((column) => column.key === graphSpec.y_key);
  const grapher = mountGrapher(graphHost, {
    title: graphSpec.enabled === false
      ? "Graph (disabled for this lab)"
      : `${graphSpec.y_label || "Y"} vs ${graphSpec.x_label || "X"}`,
    xLabel: graphSpec.x_label || "x",
    yLabel: graphSpec.y_label || "y",
    xUnit: xColumn?.unit && xColumn.unit !== "1" ? xColumn.unit : "",
    yUnit: yColumn?.unit && yColumn.unit !== "1" ? yColumn.unit : ""
  });

  panel.append(
    h("div", { class: "card record-head" },
      h("div", {},
        h("span", { class: "badge teal", text: "Practical Record" }),
        h("h2", { style: "margin-top:8px", text: "Observation Table, Graph & Result" }),
        h("p", { class: "card-sub", text: "Every logged bench reading appears here automatically and is saved on this device." })
      ),
      h("div", { class: "record-actions" }, studentInput, clearButton, batchExportButton, exportButton)
    ),
    tableHost,
    resultHost,
    graphHost
  );

  function renderTable(trials, specData, onRemove) {
    tableHost.replaceChildren();
    const cols = specData.observation_table?.columns || [];
    if (!trials.length) {
      tableHost.append(h("div", { class: "table-empty", text: "No readings yet — switch to Stage 3 Lab Bench, reach a valid reading, and press Log Reading." }));
      return;
    }
    const headerCells = [h("th", {}, "Trial"), ...cols.map((column) =>
      h("th", {}, column.header, column.unit && column.unit !== "1" ? h("small", { text: column.unit }) : null)
    ), h("th", {}, "")];
    const bodyRows = trials.map((trial, index) => {
      const values = trial?.values || trial || {};
      const cells = cols.map((column) => {
        const text = formatCellForRecord(values[column.key], column.decimals);
        return h("td", { class: column.derived ? "derived" : "", text });
      });
      const remove = h("button", {
        type: "button",
        class: "delete-trial",
        "aria-label": `Delete trial ${index + 1}`,
        text: "Delete"
      });
      remove.addEventListener("click", () => onRemove(trial.id));
      return h("tr", {}, h("td", { class: "trial-cell", text: String(index + 1) }), cells, h("td", {}, remove));
    });
    tableHost.append(h("table", { class: "obs-table" },
      h("thead", {}, h("tr", {}, headerCells)),
      h("tbody", {}, bodyRows)
    ));
  }

  function renderResults(summary, trialCount) {
    resultHost.replaceChildren();
    const items = summary?.items || [];
    if (!items.length) {
      resultHost.append(h("div", { class: "card" },
        h("h3", { text: "Result" }),
        h("p", { class: "card-sub", text: "Log at least one valid reading on the bench to compute the experimental result." })
      ));
      return;
    }
    for (const item of items) {
      resultHost.append(h("div", { class: "result-card" },
        h("span", { text: item.label }),
        h("strong", { text: item.value }),
        item.detail ? h("small", { text: item.detail }) : null
      ));
    }
    if (trialCount === 1) {
      resultHost.append(h("div", { class: "result-card" },
        h("span", { text: "Next step" }),
        h("strong", { text: "Repeat the measurement" }),
        h("small", { text: "Log at least two readings with distinct graph x values; the graph fit needs two distinct points." })
      ));
    }
  }

  return { studentInput, batchExportButton, exportButton, clearButton, grapher, renderTable, renderResults };
}

/* ------------------------------------------------------------------ */
/* Stage 5 — Socratic Viva & Exam Bridge                               */
/* ------------------------------------------------------------------ */

function buildVivaPanel(panel, content, getReadings, initialTutor = {}, onSaveTutor = () => {}) {
  const cards = [];
  const vivaStack = h("div", { class: "viva-stack" });
  const scores = [];
  const tutorState = {
    aiEndpoint: initialTutor.aiEndpoint || "",
    aiModel: initialTutor.aiModel || "",
    apiKey: initialTutor.apiKey || ""
  };
  const difficultyLabel = {
    foundation: "Foundation",
    board: "CBSE Board",
    olympiad_jee_neet: "JEE / NEET"
  };

  const endpointInput = h("input", {
    type: "text",
    "data-qa": "tutor-endpoint",
    placeholder: "Local Ollama or OpenAI-compatible URL (optional)",
    "aria-label": "AI tutor endpoint URL",
    value: tutorState.aiEndpoint
  });
  const modelInput = h("input", {
    type: "text",
    "data-qa": "tutor-model",
    placeholder: "Model name (e.g. qwen2.5vl:7b)",
    "aria-label": "AI tutor model name",
    value: tutorState.aiModel
  });
  const apiKeyInput = h("input", {
    type: "password",
    "data-qa": "tutor-api-key",
    placeholder: "API key (optional, stored locally)",
    "aria-label": "AI tutor API key",
    autocomplete: "off",
    value: tutorState.apiKey
  });
  const saveTutorBtn = h("button", { type: "button", "data-qa": "tutor-save", text: "Save Tutor Settings" });
  saveTutorBtn.addEventListener("click", () => {
    tutorState.aiEndpoint = endpointInput.value.trim();
    tutorState.aiModel = modelInput.value.trim();
    tutorState.apiKey = apiKeyInput.value.trim();
    onSaveTutor(tutorState);
  });
  const tutorSettingsCard = h("details", { class: "card tutor-settings" },
    h("summary", { text: "Optional Local / AI Tutor Settings (Offline Rubric Fallback Always Active)" }),
    h("div", { class: "tutor-settings-grid" },
      h("label", {}, h("span", { text: "Endpoint URL" }), endpointInput),
      h("label", {}, h("span", { text: "Model" }), modelInput),
      h("label", {}, h("span", { text: "API Key" }), apiKeyInput),
      saveTutorBtn
    )
  );

  for (const item of content.viva_bank || []) {
    const questionEl = h("p", { class: "viva-q", "data-viva-id": item.id });
    const answerEl = h("textarea", {
      class: "viva-answer",
      rows: 3,
      placeholder: "Write your reasoning in a sentence or two…",
      "aria-label": `Answer to viva question ${item.id}`
    });
    const feedback = h("p", { class: "viva-feedback", "aria-live": "polite" });
    const model = h("p", { class: "viva-model", text: item.model_answer, hidden: true });
    const checkButton = h("button", { type: "button", class: "primary", text: "Check Answer" });
    const hintButton = h("button", { type: "button", text: "Socratic Hint" });
    const modelButton = h("button", { type: "button", text: "Model Answer" });

    checkButton.addEventListener("click", () => {
      const result = evaluateAnswer(answerEl.value, item.expected_concepts || []);
      const score = result.score ?? 0;
      feedback.className = `viva-feedback ${score >= 75 ? "good" : score >= 40 ? "mid" : ""}`;
      feedback.textContent = score >= 75
        ? `Strong answer — ${score}% of key concepts present. Matched: ${result.matched.join(", ") || "—"}.`
        : score > 0
          ? `Partly correct — ${score}% of key concepts present. Matched: ${result.matched.join(", ")}. Try adding: ${(item.expected_concepts || []).filter((c) => !result.matched.includes(c)).join(", ")}.`
          : "Not yet — use the Socratic Hint, then try to include the governing principle and the relevant equation.";
      model.hidden = false;
      const existing = scores.findIndex((entry) => entry.id === item.id);
      const entry = { id: item.id, score };
      if (existing >= 0) scores[existing] = entry; else scores.push(entry);
      const average = Math.round(scores.reduce((sum, value) => sum + value.score, 0) / scores.length);
      store.saveProgress(content.lab_id, { vivaScore: average }).catch(() => {});
    });
    hintButton.addEventListener("click", async () => {
      const readings = getReadings();
      if (!tutorState.aiEndpoint) {
        const hint = offlineViva(questionEl.textContent, readings);
        feedback.className = "viva-feedback";
        feedback.textContent = hint.answer;
        return;
      }
      hintButton.disabled = true;
      feedback.className = "viva-feedback";
      feedback.textContent = "Asking tutor…";
      try {
        const bridge = createTutorBridge({
          endpoint: tutorState.aiEndpoint,
          model: tutorState.aiModel,
          apiKey: tutorState.apiKey
        });
        const hint = await bridge.ask(questionEl.textContent, { readings });
        feedback.textContent = hint.warning
          ? `${hint.answer} (Offline fallback: ${hint.warning})`
          : hint.answer;
      } finally {
        hintButton.disabled = false;
      }
    });
    modelButton.addEventListener("click", () => { model.hidden = !model.hidden; });

    vivaStack.append(h("article", { class: "viva-card" },
      h("div", { class: "viva-card-head" },
        h("span", { class: "badge teal", text: `Viva ${item.id.toUpperCase()}` }),
        h("span", { class: "badge amber", text: difficultyLabel[item.difficulty] || item.difficulty })
      ),
      questionEl,
      answerEl,
      h("div", { class: "viva-buttons" }, checkButton, hintButton, modelButton),
      feedback,
      model
    ));
    cards.push({ item, questionEl, modelEl: model });
  }

  const trapStack = h("div", { class: "viva-stack" },
    ...(content.exam_traps || []).map((trap) =>
      h("article", { class: "trap-card" },
        h("span", { class: "badge amber", text: trap.exam_tag }),
        h("p", { class: "trap-misconception", text: `Trap: ${trap.misconception}` }),
        h("p", { class: "trap-correction", text: trap.correction }),
        h("p", { class: "trap-check", text: `Quick check: ${trap.quick_check}` })
      )
    )
  );

  panel.append(
    h("div", { class: "card" },
      h("span", { class: "badge teal", text: "Socratic Viva" }),
      h("h2", { style: "margin-top:8px", text: "Defend Your Observations" }),
      h("p", { class: "card-sub", text: "Questions marked with your logged values update automatically from your observation table. The tutor grades keyword coverage offline." })
    ),
    tutorSettingsCard,
    h("div", { class: "viva-grid" },
      h("div", { class: "viva-stack" }, vivaStack),
      h("div", { class: "viva-stack" },
        h("div", { class: "card" },
          h("h3", { text: "Exam Trap Cards" }),
          h("p", { class: "card-sub", text: "High-yield misconceptions that cost marks in CBSE Board, JEE and NEET." })
        ),
        trapStack
      )
    )
  );

  return { cards };
}

boot();
