const PRINT_STYLE_ID = "openschool-print-styles";
const DEFAULT_CLEANUP_TIMEOUT_MS = 60_000;

export function installPrintStyles() {
  if (typeof document === "undefined" || !document.head) return;
  if (document.getElementById(PRINT_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = PRINT_STYLE_ID;
  style.textContent = `
    #practical-record-print { color: #111; background: #fff; font-family: var(--font-sans); }
    #practical-record-print table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    #practical-record-print th, #practical-record-print td { border: 1px solid #bbb; padding: 7px; text-align: left; }
    #practical-record-print th { background: #eee; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    #practical-record-print .record-page { margin-bottom: 24px; }
    #practical-record-print .record-cover { margin-bottom: 20px; padding-bottom: 12px; border-bottom: 2px solid #111; }
    @media print {
      @page { size: A4; margin: 16mm; }
      body > :not(#practical-record-print) { display: none !important; }
      #practical-record-print { display: block !important; position: static; width: 100%; margin: 0; padding: 0; background: #fff; color: #111; }
      #practical-record-print .record-actions { display: none !important; }
      #practical-record-print .record-page { page-break-after: always; break-after: page; margin-bottom: 0; }
      #practical-record-print .record-page:last-of-type { page-break-after: auto; break-after: auto; }
      #practical-record-print tr, #practical-record-print .record-section { break-inside: avoid; }
      #practical-record-print th { background: #e8ecf1 !important; color: #111 !important; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      #practical-record-print .grapher,
      #practical-record-print .grapher-svg,
      #practical-record-print .graph-bg,
      #practical-record-print .graph-plot-bg { background: #fff !important; fill: #fff !important; stroke: #cbd5e1 !important; }
      #practical-record-print .graph-title,
      #practical-record-print .graph-tick,
      #practical-record-print .graph-axis-label,
      #practical-record-print .graph-point-label,
      #practical-record-print .grapher-summary { color: #111 !important; fill: #111 !important; }
      #practical-record-print .graph-grid-line { stroke: #d0d5dd !important; stroke-width: 1 !important; }
      #practical-record-print .graph-axis-line { stroke: #111 !important; stroke-width: 1.5 !important; }
      #practical-record-print .graph-fit-line { stroke: #111 !important; stroke-width: 2.2 !important; }
      #practical-record-print .x-error-bar,
      #practical-record-print .y-error-bar,
      #practical-record-print .error-bar-cap { stroke: #444 !important; }
      #practical-record-print .graph-point { fill: #fff !important; stroke: #111 !important; }
      #practical-record-print .graph-point-outlier,
      #practical-record-print .graph-outlier-ring { stroke: #991b1b !important; }
      #practical-record-print .graph-tooltip { display: none !important; }
    }
  `;
  document.head.append(style);
}

function cell(tag, value, attrs = {}) {
  const node = document.createElement(tag);
  node.textContent = value === undefined || value === null || value === "" ? "—" : String(value);
  Object.entries(attrs).forEach(([key, val]) => node.setAttribute(key, val));
  return node;
}

function renderRecordArticle(record = {}) {
  const article = document.createElement("article");
  article.className = "record-page";
  const heading = document.createElement("header");
  heading.append(
    cell("p", record.subject || "OpenSchool-online", { class: "record-eyebrow" }),
    cell("h1", record.title || "CBSE Practical Record")
  );
  article.append(heading);
  const meta = document.createElement("div");
  meta.className = "record-meta";
  meta.append(
    cell("p", `Student: ${record.student || "—"}`),
    cell("p", `Date: ${record.date || new Date().toLocaleDateString("en-IN")}`)
  );
  article.append(meta);
  for (const [title, value] of [
    ["Aim", record.aim],
    ["Apparatus", record.apparatus],
    ["Principle / Formula", record.formula],
    ["Precautions", record.precautions]
  ]) {
    const block = document.createElement("section");
    block.className = "record-section";
    block.append(cell("h2", title), cell("p", value));
    article.append(block);
  }
  if (Array.isArray(record.observations) && record.observations.length) {
    const columns = record.columns || Object.keys(record.observations[0]).filter((key) => key !== "id" && key !== "loggedAt");
    const table = document.createElement("table");
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    columns.forEach((column) => headRow.append(cell("th", column)));
    head.append(headRow);
    const body = document.createElement("tbody");
    record.observations.forEach((observation) => {
      const row = document.createElement("tr");
      columns.forEach((column) => row.append(cell("td", observation[column])));
      body.append(row);
    });
    table.append(head, body);
    article.append(cell("h2", "Observation Table"), table);
  }
  const result = document.createElement("section");
  result.className = "record-section";
  result.append(
    cell("h2", "Result & Analysis"),
    cell("p", record.result || "No result calculated yet.")
  );
  if (record.graph) result.append(record.graph.cloneNode(true));
  article.append(result);
  return article;
}

function appendPrintActions(section) {
  const actions = document.createElement("div");
  actions.className = "record-actions";
  const printButton = cell("button", "Print / Save as PDF");
  printButton.type = "button";
  printButton.addEventListener("click", () => globalThis.print());
  actions.append(printButton);
  section.append(actions);
}

export function buildPracticalRecord(record = {}) {
  installPrintStyles();
  const section = document.createElement("section");
  section.id = "practical-record-print";
  section.className = "practical-record-print";
  section.append(renderRecordArticle(record));
  appendPrintActions(section);
  return section;
}

export function buildBatchPracticalRecords(records = [], options = {}) {
  installPrintStyles();
  const list = Array.isArray(records) ? records : [];
  const section = document.createElement("section");
  section.id = "practical-record-print";
  section.className = "practical-record-print practical-record-batch";

  const cover = document.createElement("header");
  cover.className = "record-cover record-section";
  cover.append(
    cell("p", "OpenSchool-online · CBSE Class 9–12 Virtual Science Laboratory", { class: "record-eyebrow" }),
    cell("h1", options.title || "Practical Record Book"),
    cell("p", `Student: ${options.student || "—"}`),
    cell("p", `Date: ${options.date || new Date().toLocaleDateString("en-IN")}`),
    cell("p", `Experiments included: ${list.length}`)
  );
  section.append(cover);

  for (const record of list) {
    section.append(renderRecordArticle({
      student: options.student,
      date: options.date,
      ...record
    }));
  }
  appendPrintActions(section);
  return section;
}

let activePrintCleanup = null;
let activePrintTimer = null;

function clearActivePrintState() {
  if (activePrintTimer !== null) {
    clearTimeout(activePrintTimer);
    activePrintTimer = null;
  }
  if (activePrintCleanup) {
    globalThis.removeEventListener("afterprint", activePrintCleanup);
    activePrintCleanup = null;
  }
}

function mountAndPrint(section, options = {}) {
  clearActivePrintState();
  document.getElementById("practical-record-print")?.remove();
  document.body.append(section);

  const timeoutMs = Number.isFinite(options.cleanupTimeoutMs) && options.cleanupTimeoutMs >= 0
    ? options.cleanupTimeoutMs
    : DEFAULT_CLEANUP_TIMEOUT_MS;

  const cleanup = () => {
    clearActivePrintState();
    section.remove();
  };
  activePrintCleanup = cleanup;
  globalThis.addEventListener("afterprint", cleanup);
  // Fallback cleanup if the browser/print preview never dispatches afterprint
  activePrintTimer = setTimeout(cleanup, timeoutMs);
  globalThis.print();
  return section;
}

export function exportPracticalRecord(record = {}, options = {}) {
  const section = buildPracticalRecord(record);
  return mountAndPrint(section, options);
}

export function exportBatchPracticalRecords(records = [], options = {}) {
  const section = buildBatchPracticalRecords(records, options);
  return mountAndPrint(section, options);
}
