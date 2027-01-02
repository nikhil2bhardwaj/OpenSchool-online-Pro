// OpenSchool-online — 5-stage lab host.
// Pure vanilla ES module. Loads a lab from ?lab=<id>&stage=<stage>, mounts the
// unified shell, and wires IndexedDB persistence, grapher, record export & viva.
import { mountShell, getActiveTheme, applyTheme } from "./shell.js";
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
const TYPE_LABEL = { practical: "Practical", concept_activity: "Concept Activity" };
const SVG_NS = "http://www.w3.org/2000/svg";
const MAX_BACKUP_FILE_BYTES = 5 * 1024 * 1024;

let manifestCache = null;

async function loadManifestLabs() {
  if (manifestCache) return manifestCache;
  try {
    const res = await fetch("./docs/SYLLABUS_MANIFEST.json");
    if (!res.ok) throw new Error(`manifest HTTP ${res.status}`);
    const data = await res.json();
    if (Array.isArray(data?.labs)) {
      manifestCache = data.labs;
      return manifestCache;
    }
  } catch (error) {
    console.warn("Could not load SYLLABUS_MANIFEST.json:", error);
  }
  return [];
}

function labMeta(id, manifestLabs = []) {
  const found = manifestLabs.find((lab) => lab.id === id);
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
    status: "implemented",
    folder: `${subject}/${id}`
  };
}

function teardownHost(host) {
  if (!host || typeof host.dispatchEvent !== "function") return;
  try {
    host.dispatchEvent(new CustomEvent("openschool:destroy", { bubbles: false }));
  } catch { /* ignore */ }
}

function createMasteryRingSvg(fraction) {
  const pct = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0));
  const r = 20;
  const circumference = 2 * Math.PI * r;
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 48 48");
  svg.setAttribute("class", "mastery-ring");
  svg.setAttribute("aria-hidden", "true");
  const track = document.createElementNS(SVG_NS, "circle");
  track.setAttribute("cx", "24");
  track.setAttribute("cy", "24");
  track.setAttribute("r", String(r));
  track.setAttribute("class", "mastery-ring-track");
  const fill = document.createElementNS(SVG_NS, "circle");
  fill.setAttribute("cx", "24");
  fill.setAttribute("cy", "24");
  fill.setAttribute("r", String(r));
  fill.setAttribute("class", "mastery-ring-fill");
  fill.setAttribute("stroke-dasharray", circumference.toFixed(2));
  fill.setAttribute("stroke-dashoffset", (circumference * (1 - pct)).toFixed(2));
  svg.append(track, fill);
  return svg;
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

function createHeroHorizonSvg() {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 1200 320");
  svg.setAttribute("preserveAspectRatio", "xMidYMax slice");
  svg.setAttribute("class", "hub-hero-bg");
  svg.setAttribute("aria-hidden", "true");
  const curves = [
    ["M -40 245 Q 280 120 620 198 T 1240 142", "rgba(217, 164, 65, 0.14)", "1.2"],
    ["M -40 278 Q 340 175 720 228 T 1240 184", "rgba(67, 179, 161, 0.10)", "1"],
    ["M -40 304 Q 420 218 820 264 T 1240 226", "rgba(242, 239, 231, 0.06)", "1"]
  ];
  for (const [d, stroke, width] of curves) {
    const p = document.createElementNS(SVG_NS, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", "none");
    p.setAttribute("stroke", stroke);
    p.setAttribute("stroke-width", width);
    svg.append(p);
  }
  const axis = document.createElementNS(SVG_NS, "line");
  axis.setAttribute("x1", "0");
  axis.setAttribute("y1", "292");
  axis.setAttribute("x2", "1200");
  axis.setAttribute("y2", "292");
  axis.setAttribute("stroke", "rgba(217, 164, 65, 0.09)");
  axis.setAttribute("stroke-dasharray", "3 9");
  svg.append(axis);
  return svg;
}

function formatConstantLabel(constant, key) {
  const raw = (constant?.symbol || key || "").trim();
  const explicit = {
    L_wire: "L (wire)",
    theta_range: "θ range",
    d_wire: "d (wire)",
    rho_true: "ρ (true)",
    X_true: "X (true)",
    R_std: "R (std)",
    LC: "Least count"
  };
  if (explicit[key]) return explicit[key];
  if (explicit[raw]) return explicit[raw];
  return raw
    .replace(/\btheta\b/gi, "θ")
    .replace(/\brho\b/gi, "ρ")
    .replace(/\bomega\b/gi, "ω")
    .replace(/\blambda\b/gi, "λ")
    .replace(/\bmu\b/gi, "μ")
    .replace(/\bdelta\b/gi, "Δ")
    .replace(/_/g, " ");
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

async function renderHub(host) {
  teardownHost(host);
  const [labs, backup] = await Promise.all([
    loadManifestLabs(),
    store.exportData().catch(() => ({ progress: [], observations: [] }))
  ]);

  const progressMap = new Map((backup.progress || []).map((item) => [item.labId, item]));
  const trialMap = new Map((backup.observations || []).map((item) => [item.labId, Array.isArray(item.trials) ? item.trials.length : 0]));

  const implementedLabs = labs.filter((lab) => lab.status === "implemented");
  const totalStagesPossible = implementedLabs.length * 5;
  const completedStagesTotal = implementedLabs.reduce((sum, lab) => {
    const arr = progressMap.get(lab.id)?.stagesCompleted || [];
    return sum + arr.slice(0, 5).filter(Boolean).length;
  }, 0);
  const completedLabsCount = implementedLabs.filter((lab) => {
    const arr = progressMap.get(lab.id)?.stagesCompleted || [];
    return arr.length >= 5 && arr.slice(0, 5).every(Boolean);
  }).length;
  const masteryFraction = totalStagesPossible > 0 ? completedStagesTotal / totalStagesPossible : 0;

  const onlineBadge = h("span", { class: "status-pill online-pill", "data-qa": "hub-online", role: "status", "aria-live": "polite" });
  const syncOnline = () => {
    const online = typeof navigator === "undefined" || navigator.onLine !== false;
    onlineBadge.textContent = online ? "Online · Cached" : "Offline Mode";
    onlineBadge.classList.toggle("is-offline", !online);
  };
  syncOnline();
  globalThis.addEventListener("online", syncOnline);
  globalThis.addEventListener("offline", syncOnline);
  host.addEventListener("openschool:destroy", () => {
    globalThis.removeEventListener("online", syncOnline);
    globalThis.removeEventListener("offline", syncOnline);
  }, { once: true });

  const exportBtn = h("button", { type: "button", "data-qa": "hub-export", text: "Export Backup" });
  exportBtn.addEventListener("click", async () => {
    try {
      const payload = await store.exportData();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = h("a", {
        href: url,
        download: `openschool-backup-${new Date().toISOString().slice(0, 10)}.openschool.json`
      });
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("Backup exported (.openschool.json)");
    } catch (error) {
      showToast(`Export failed: ${error.message}`, true);
    }
  });

  const fileInput = h("input", {
    type: "file",
    accept: ".json,.openschool.json,application/json",
    "aria-label": "Import .openschool.json backup",
    hidden: true
  });
  const importBtn = h("button", { type: "button", "data-qa": "hub-import", text: "Import Backup" });
  importBtn.addEventListener("click", () => fileInput.click());
  fileInput.addEventListener("change", async () => {
    const file = fileInput.files?.[0];
    fileInput.value = "";
    if (!file) return;
    if (file.size > MAX_BACKUP_FILE_BYTES) {
      showToast("Backup file exceeds 5 MB limit.", true);
      return;
    }
    try {
      const parsed = JSON.parse(await file.text());
      const res = await store.importData(parsed, { byteSize: file.size });
      showToast(`Imported ${res.imported} record${res.imported === 1 ? "" : "s"}`);
      renderHub(host);
    } catch (error) {
      showToast(`Invalid backup: ${error.message}`, true);
    }
  });

  const searchInput = h("input", {
    type: "search",
    "data-qa": "hub-search",
    placeholder: "Search labs, chapters, instruments…",
    "aria-label": "Search labs"
  });
  const classSelect = h("select", { "data-qa": "hub-filter-class", "aria-label": "Filter by class" },
    h("option", { value: "", text: "All Classes" }),
    [9, 10, 11, 12].map((cls) => h("option", { value: String(cls), text: `Class ${cls}` }))
  );
  const subjectSelect = h("select", { "data-qa": "hub-filter-subject", "aria-label": "Filter by subject" },
    h("option", { value: "", text: "All Subjects" }),
    Object.entries(SUBJECT_LABEL).map(([k, v]) => h("option", { value: k, text: v }))
  );
  const typeSelect = h("select", { "data-qa": "hub-filter-type", "aria-label": "Filter by lab type" },
    h("option", { value: "", text: "All Types" }),
    Object.entries(TYPE_LABEL).map(([k, v]) => h("option", { value: k, text: v }))
  );
  const statusSelect = h("select", { "data-qa": "hub-filter-status", "aria-label": "Filter by availability" },
    h("option", { value: "", text: "All Statuses" }),
    h("option", { value: "implemented", text: "Ready Offline" }),
    h("option", { value: "planned", text: "Planned" })
  );
  const countNode = h("span", { class: "hub-filter-count", "data-qa": "hub-count", "aria-live": "polite" });
  const grid = h("div", { class: "hub-grid", "data-qa": "hub-grid" });

  function renderCards() {
    const q = searchInput.value.trim().toLowerCase();
    const cls = classSelect.value;
    const subj = subjectSelect.value;
    const typ = typeSelect.value;
    const st = statusSelect.value;

    const filtered = labs.filter((lab) => {
      if (cls && String(lab.class) !== cls) return false;
      if (subj && lab.subject !== subj) return false;
      if (typ && lab.type !== typ) return false;
      if (st && lab.status !== st) return false;
      if (q) {
        const hay = `${lab.id} ${lab.title} ${lab.chapter || ""} ${(lab.instruments || []).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    countNode.textContent = `${filtered.length} / ${labs.length} labs`;
    grid.replaceChildren(...filtered.map((lab) => {
      const isImpl = lab.status === "implemented";
      const prog = progressMap.get(lab.id);
      const stages = Array.isArray(prog?.stagesCompleted) ? prog.stagesCompleted.slice(0, 5) : [false, false, false, false, false];
      const doneCount = stages.filter(Boolean).length;
      const trialCount = trialMap.get(lab.id) || 0;
      const vivaScore = Number.isFinite(prog?.vivaScore) ? prog.vivaScore : null;

      return h("article", { class: `hub-card${isImpl ? "" : " planned"}`, "data-lab-id": lab.id },
        h("div", { class: "hub-card-top" },
          h("span", {
            class: "hub-card-meta",
            text: [`Class ${lab.class}`, SUBJECT_LABEL[lab.subject] || lab.subject, lab.type ? (TYPE_LABEL[lab.type] || lab.type) : ""].filter(Boolean).join(" · ")
          }),
          h("span", {
            class: `hub-card-status${isImpl ? " is-ready" : ""}`,
            text: isImpl ? "Ready" : `Wave ${lab.wave ?? "?"}`
          })
        ),
        h("h2", { text: lab.title }),
        lab.chapter ? h("p", { class: "hub-card-chapter", text: lab.chapter }) : null,
        lab.primary_equations?.length
          ? h("p", { class: "hub-card-eq", text: lab.primary_equations.slice(0, 2).join("  ·  ") })
          : null,
        isImpl
          ? h("div", { class: "stage-dots", "aria-label": `${doneCount} of 5 stages completed` },
              [0, 1, 2, 3, 4].map((idx) => h("span", {
                class: `stage-dot${stages[idx] ? " done" : ""}`,
                title: `${STAGES[idx].label}: ${stages[idx] ? "Complete" : "Pending"}`
              })),
              h("span", {
                class: "stage-dots-label",
                text: `${doneCount}/5${trialCount ? ` · ${trialCount} trial${trialCount === 1 ? "" : "s"}` : ""}${vivaScore !== null ? ` · Viva ${vivaScore}%` : ""}`
              })
            )
          : null,
        isImpl
          ? h("a", { class: "hub-card-cta", href: `./index.html?lab=${lab.id}&stage=bench`, text: "Open Lab Bench →" })
          : h("span", { class: "hub-planned-pill", text: `Planned · Curriculum Wave ${lab.wave ?? "TBD"}` })
      );
    }));
  }

  for (const ctrl of [searchInput, classSelect, subjectSelect, typeSelect, statusSelect]) {
    ctrl.addEventListener("input", renderCards);
    ctrl.addEventListener("change", renderCards);
  }
  renderCards();

  const plannedCount = labs.length - implementedLabs.length;
  const disciplineRows = ["physics", "chemistry", "biology"].map((subj) => {
    const group = labs.filter((l) => l.subject === subj);
    const ready = group.filter((l) => l.status === "implemented").length;
    const pct = group.length > 0 ? Math.round((ready / group.length) * 100) : 0;
    return h("div", { class: "ledger-row" },
      h("div", { class: "ledger-row-head" },
        h("span", { class: "ledger-subject", text: SUBJECT_LABEL[subj] }),
        h("span", { class: "ledger-count", text: `${ready} / ${group.length}` })
      ),
      h("div", { class: "ledger-track", "aria-hidden": "true" },
        h("span", { class: "ledger-fill", style: `width:${pct}%` })
      )
    );
  });

  const heroTitle = h("h1", { class: "hub-hero-title" },
    "Virtual ",
    h("em", { text: "STEM" }),
    h("br"),
    "Laboratory"
  );

  let hubTheme = getActiveTheme();
  const hubThemeBtn = h("button", {
    type: "button",
    class: "shell-action-btn",
    "data-qa": "shell-theme",
    "aria-pressed": hubTheme === "dark" ? "true" : "false",
    "aria-label": hubTheme === "dark" ? "Switch to light drafting-paper theme" : "Switch to dark obsidian theme",
    text: hubTheme === "dark" ? "Theme: Dark" : "Theme: Light",
    onclick: () => {
      hubTheme = applyTheme(hubTheme === "dark" ? "light" : "dark");
      hubThemeBtn.setAttribute("aria-pressed", hubTheme === "dark" ? "true" : "false");
      hubThemeBtn.setAttribute("aria-label", hubTheme === "dark" ? "Switch to light drafting-paper theme" : "Switch to dark obsidian theme");
      hubThemeBtn.textContent = hubTheme === "dark" ? "Theme: Dark" : "Theme: Light";
      store.saveSettings({ theme: hubTheme }).catch(() => {});
    }
  });

  host.replaceChildren(h("div", { class: "app-shell hub-shell" },
    h("header", { class: "app-header hub-header" },
      h("div", { class: "app-brand-lockup" },
        h("span", { class: "brand-mark", "aria-hidden": "true", text: "OS" }),
        h("div", { class: "app-heading" },
          h("p", { class: "eyebrow", text: "NCERT Virtual Science Laboratory" }),
          h("h1", { text: "OpenSchool" })
        )
      ),
      h("div", { class: "hub-actions" },
        onlineBadge,
        hubThemeBtn,
        h("a", { class: "shell-home-link", href: "./instruments/gallery.html", text: "Instrument Gallery" }),
        exportBtn,
        importBtn,
        fileInput
      )
    ),
    h("section", { class: "hub-hero" },
      createHeroHorizonSvg(),
      h("div", { class: "hub-hero-main" },
        h("p", { class: "hub-kicker", text: "Class IX–XII · Offline-First · Zero-Build" }),
        heroTitle,
        h("div", { class: "brass-rule", "aria-hidden": "true" }, h("span", { class: "brass-diamond" })),
        h("p", {
          class: "hub-hero-sub",
          text: "Tactile, NCERT-aligned practicals built with precision SVG apparatus, HiDPI Canvas phenomena, and local-first observation notebooks."
        }),
        h("div", { class: "hub-hero-ctas" },
          h("a", { class: "hub-cta-primary", href: "#catalog", text: "Browse the catalog ↓" }),
          h("a", { class: "hub-cta-secondary", href: "./instruments/gallery.html", text: "Inspect instruments →" })
        ),
        h("div", { class: "hub-hero-stats" },
          h("div", { class: "hero-stat" }, h("strong", { text: String(labs.length) }), h("span", { text: "total experiments" })),
          h("div", { class: "hero-stat" }, h("strong", { text: String(implementedLabs.length) }), h("span", { text: "ready offline" })),
          h("div", { class: "hero-stat" }, h("strong", { text: "4" }), h("span", { text: "classes IX–XII" })),
          h("div", { class: "hero-stat" }, h("strong", { text: String(plannedCount) }), h("span", { text: "planned" }))
        )
      ),
      h("aside", { class: "field-ledger", "aria-label": "Field Ledger curriculum overview" },
        h("div", { class: "field-ledger-head" },
          h("span", { class: "eyebrow", text: "Field Ledger" }),
          h("span", { class: "field-ledger-vol", text: "Vol. IX–XII" })
        ),
        h("div", { class: "ledger-rows" }, disciplineRows),
        h("div", { class: "field-ledger-foot" },
          h("span", { text: "Storage" }),
          h("strong", { text: "IndexedDB local notebook" })
        )
      )
    ),
    h("section", { id: "catalog", class: "catalog-section" },
      h("div", { class: "catalog-head" },
        h("div", {},
          h("p", { class: "eyebrow", text: "Index of Practicals" }),
          h("h2", { class: "catalog-title", text: "Curriculum Explorer" })
        ),
        h("div", { class: "hub-mastery" },
          h("div", { class: "hub-mastery-text" },
            h("strong", { text: `${Math.round(masteryFraction * 100)}% Mastery` }),
            h("span", { text: `${completedLabsCount} / ${implementedLabs.length} ready labs · ${completedStagesTotal} / ${totalStagesPossible} stages` })
          ),
          createMasteryRingSvg(masteryFraction)
        )
      ),
      h("section", { class: "hub-filters", "aria-label": "Filter curriculum" },
        searchInput, classSelect, subjectSelect, typeSelect, statusSelect, countNode
      ),
      grid,
      h("p", { class: "hub-note", text: "Every observation, graph, checklist and viva score is stored locally in your browser with IndexedDB. Export a .openschool.json backup anytime to move progress across devices." })
    )
  ));
}

function renderError(host, message) {
  teardownHost(host);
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
  const manifestLabs = await loadManifestLabs();
  const labId = params.get("lab");
  if (!labId) {
    await renderHub(host);
    return;
  }
  const meta = labMeta(labId, manifestLabs);
  if (!meta) {
    renderError(host, `Unknown lab id "${labId}".`);
    return;
  }
  try {
    await bootLab(host, meta, { requestedStage: params.get("stage") || "bench", manifestLabs });
  } catch (error) {
    console.error(error);
    renderError(host, error?.stack || error?.message || error);
  }
}

async function bootLab(host, meta, { requestedStage = "bench", manifestLabs = [] } = {}) {
  teardownHost(host);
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

  const initialStage = STAGES.some((stage) => stage.id === requestedStage) ? requestedStage : "bench";

  let trials = [];
  let savedStudentName = "";
  let savedAudioEnabled = true;
  let savedTheme = getActiveTheme();
  let tutorSettings = { aiEndpoint: "", aiModel: "", apiKey: "" };
  let checklistState = { apparatus: [], steps: [] };
  let savedVivaScores = {};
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
    if (settings?.theme === "dark" || settings?.theme === "light") {
      savedTheme = applyTheme(settings.theme);
    }
    tutorSettings = {
      aiEndpoint: typeof settings?.aiEndpoint === "string" ? settings.aiEndpoint : "",
      aiModel: typeof settings?.aiModel === "string" ? settings.aiModel : "",
      apiKey: typeof settings?.apiKey === "string" ? settings.apiKey : ""
    };
    if (progress?.checklistState && typeof progress.checklistState === "object") {
      checklistState = {
        apparatus: Array.isArray(progress.checklistState.apparatus) ? progress.checklistState.apparatus.map(Boolean) : [],
        steps: Array.isArray(progress.checklistState.steps) ? progress.checklistState.steps.map(Boolean) : []
      };
    }
    if (progress?.vivaScores && typeof progress.vivaScores === "object") {
      savedVivaScores = { ...progress.vivaScores };
    }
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
    status: "Local notebook",
    homeHref: "./index.html",
    muted: !savedAudioEnabled,
    onMuteToggle: (nextMuted) => {
      savedAudioEnabled = !nextMuted;
      audio.setEnabled(savedAudioEnabled);
      store.saveSettings({ audioEnabled: savedAudioEnabled }).catch(() => {});
    },
    theme: savedTheme,
    onThemeToggle: (nextTheme) => {
      savedTheme = nextTheme;
      store.saveSettings({ theme: nextTheme }).catch(() => {});
      requestAnimationFrame(() => {
        try { viewHandle?.render?.(state, derived); } catch { /* ignore */ }
        try { viewHandle?.resize?.(); } catch { /* ignore */ }
        try { refreshRecord(); } catch { /* ignore */ }
      });
    }
  });

  /* ---------------- Panels ---------------- */
  const panels = {
    primer: h("section", { class: "stage-panel", "data-panel": "primer", hidden: true }),
    procedure: h("section", { class: "stage-panel", "data-panel": "procedure", hidden: true }),
    bench: h("section", { class: "stage-panel", "data-panel": "bench", hidden: true }),
    record: h("section", { class: "stage-panel", "data-panel": "record", hidden: true }),
    viva: h("section", { class: "stage-panel", "data-panel": "viva", hidden: true })
  };
  Object.values(panels).forEach((panel) => shell.main.append(panel));

  buildPrimerPanel(panels.primer, spec, content, view, {
    completed: stagesCompleted[0],
    onComplete: () => {
      markStage(0);
      showToast("Concept Primer marked complete");
    }
  });
  buildProcedurePanel(panels.procedure, spec, content, {
    initialState: checklistState,
    onChange: (nextState, allChecked) => {
      checklistState = nextState;
      store.saveProgress(labId, { checklistState }).catch(() => {});
      if (allChecked) markStage(1);
    }
  });
  const benchRefs = buildBenchPanel(panels.bench, spec, sim, view, meta);
  const recordRefs = buildRecordPanel(panels.record, spec, savedStudentName);
  const vivaRefs = buildVivaPanel(panels.viva, content, () => trials, tutorSettings, (nextTutor) => {
    tutorSettings = { ...nextTutor };
    store.saveSettings(tutorSettings).catch(() => {});
    showToast("Tutor settings saved locally");
  }, {
    labId,
    initialScores: savedVivaScores,
    onScoreUpdate: (nextScores, average) => {
      savedVivaScores = nextScores;
      store.saveProgress(labId, { vivaScore: average, vivaScores: savedVivaScores }).catch(() => {});
      markStage(4);
    }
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
      ? `${trials.length} trial${trials.length === 1 ? "" : "s"} logged`
      : "Local notebook";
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
    if (trials.length >= 2) markStage(3);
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
      buildRecordPayload(meta, spec, content, trials, summarize(), recordRefs.grapher.element)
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
        const entryMeta = labMeta(entry.labId, manifestLabs);
        if (!entryMeta || entryMeta.status !== "implemented") continue;
        if (entry.labId === labId) {
          records.push(buildRecordPayload(meta, spec, content, entry.trials, summarize(), recordRefs.grapher.element));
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
      showToast("Could not prepare batch PDF export", true);
    }
  });

  recordRefs.clearButton.addEventListener("click", async () => {
    if (!trials.length) {
      showToast("No logged readings to clear");
      return;
    }
    const confirmed = typeof globalThis.confirm === "function"
      ? globalThis.confirm(`Clear all ${trials.length} logged reading${trials.length === 1 ? "" : "s"} for this lab? This cannot be undone.`)
      : true;
    if (!confirmed) return;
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
    if (stageId === "bench") {
      requestAnimationFrame(() => { try { viewHandle?.resize?.(); } catch { /* ignore */ } });
      updateToolbar();
    }
    if (stageId === "record") refreshRecord();
    if (stageId === "viva") refreshViva();
  }

  /* ---------------- Initial paint ---------------- */
  refreshRecord();
  refreshViva();
  updateToolbar();
  updatePill();
  handleStage(initialStage);

  const destroyLab = () => teardownHost(host);

  // Expose a tiny read-only handle for QA probes.
  globalThis.__openschoolLab = {
    id: labId,
    getState: () => state,
    getDerived: () => derived,
    getTrials: () => trials,
    logReading,
    setStage: (id) => shell.setStage(id),
    destroy: destroyLab
  };

  const onPageHide = () => destroyLab();
  globalThis.addEventListener("beforeunload", onPageHide);
  host.addEventListener("openschool:destroy", () => {
    globalThis.removeEventListener("beforeunload", onPageHide);
    viewHandle?.destroy?.();
    shell?.destroy?.();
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

function buildPrimerPanel(panel, spec, content, view, { completed = false, onComplete = () => {} } = {}) {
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
        h("p", { class: "example-answer", text: `Final answer: ${formatSmart(worked.final_answer)} ${worked.unit || ""}` }),
        h("div", { class: "primer-complete-row" }, (() => {
          const btn = h("button", {
            type: "button",
            class: completed ? "" : "primary",
            "data-qa": "primer-complete",
            text: completed ? "Primer Completed ✓" : "Mark Concept Primer Complete ✓"
          });
          btn.addEventListener("click", () => {
            btn.className = "";
            btn.textContent = "Primer Completed ✓";
            onComplete();
          });
          return btn;
        })())
      )
    )
  );
}

/* ------------------------------------------------------------------ */
/* Stage 2 — Pre-Lab & Apparatus Setup                                 */
/* ------------------------------------------------------------------ */

function buildProcedurePanel(panel, spec, content, { initialState = {}, onChange = () => {} } = {}) {
  const savedApp = Array.isArray(initialState.apparatus) ? initialState.apparatus : [];
  const savedSteps = Array.isArray(initialState.steps) ? initialState.steps : [];

  const apparatus = content.apparatus_checklist || [];
  const procedure = content.procedure_steps || [];

  const apparatusProgress = h("span", { class: "check-progress" });
  const stepProgress = h("span", { class: "check-progress" });

  let apparatusItems = [];
  let stepItems = [];

  const syncProgress = (emitChange = false) => {
    const appStates = apparatusItems.map((entry) => entry.checkbox.checked);
    const stepStates = stepItems.map((entry) => entry.checkbox.checked);
    const appDone = appStates.filter(Boolean).length;
    const stepDone = stepStates.filter(Boolean).length;
    apparatusProgress.textContent = `${appDone} / ${apparatus.length} verified`;
    stepProgress.textContent = `${stepDone} / ${procedure.length} steps done`;
    if (emitChange) {
      const allChecked = appDone === apparatus.length && stepDone === procedure.length && (apparatus.length > 0 || procedure.length > 0);
      onChange({ apparatus: appStates, steps: stepStates }, allChecked);
    }
  };

  apparatusItems = apparatus.map((item, idx) => {
    const checkbox = h("input", { type: "checkbox", "aria-label": `Verify ${item.name}`, checked: Boolean(savedApp[idx]) });
    const label = h("label", { class: `check-item${savedApp[idx] ? " checked" : ""}` },
      checkbox,
      h("div", {},
        h("strong", { text: item.name }),
        h("span", { text: item.role }),
        h("em", { text: item.range_or_spec })
      )
    );
    checkbox.addEventListener("change", () => {
      label.classList.toggle("checked", checkbox.checked);
      syncProgress(true);
    });
    return { checkbox, label };
  });

  stepItems = procedure.map((text, index) => {
    const checkbox = h("input", { type: "checkbox", "aria-label": `Mark step ${index + 1} done`, checked: Boolean(savedSteps[index]) });
    const label = h("label", { class: `step-item${savedSteps[index] ? " checked" : ""}` },
      checkbox,
      h("span", { class: "step-num", text: String(index + 1).padStart(2, "0") }),
      h("span", { class: "step-text", text })
    );
    checkbox.addEventListener("change", () => {
      label.classList.toggle("checked", checkbox.checked);
      syncProgress(true);
    });
    return { checkbox, label };
  });
  syncProgress(false);

  const calibration = Object.entries(spec.constants || {})
    .filter(([key]) => !key.startsWith("TRUE_"))
    .map(([key, constant]) =>
      h("div", { class: "calib-cell", title: constant.description || key },
        h("div", { class: "calib-meta" },
          h("span", { class: "calib-symbol", text: formatConstantLabel(constant, key) }),
          constant.description ? h("small", { class: "calib-desc", text: constant.description }) : null
        ),
        h("strong", { class: "calib-value", text: `${formatSmart(constant.value)}${constant.unit ? ` ${constant.unit}` : ""}` })
      )
    );

  const faultRows = (spec.faults || []).map((fault) =>
    h("div", { class: `fault-row${fault.severity === "critical" ? " critical" : ""}` },
      h("div", { class: "fault-row-head" },
        h("strong", { text: fault.code.replace(/_/g, " ").toUpperCase() }),
        h("span", { class: `fault-sev${fault.severity === "critical" ? " is-critical" : ""}`, text: String(fault.severity || "warning").toUpperCase() })
      ),
      h("span", { class: "fault-desc", text: fault.trigger_description }),
      h("span", { class: "fault-fix", text: `Fix: ${fault.diagnostic_hint}` })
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

function buildVivaPanel(panel, content, getReadings, initialTutor = {}, onSaveTutor = () => {}, { initialScores = {}, onScoreUpdate = () => {} } = {}) {
  const cards = [];
  const vivaStack = h("div", { class: "viva-stack" });
  const scoresMap = { ...(initialScores && typeof initialScores === "object" ? initialScores : {}) };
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
      scoresMap[item.id] = score;
      const vals = Object.values(scoresMap).filter(Number.isFinite);
      const average = vals.length ? Math.round(vals.reduce((sum, value) => sum + value, 0) / vals.length) : score;
      onScoreUpdate({ ...scoresMap }, average);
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
