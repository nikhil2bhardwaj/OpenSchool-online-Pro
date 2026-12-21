const PRINT_STYLE_ID = "openschool-print-styles";

export function installPrintStyles() {
  if (document.getElementById(PRINT_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = PRINT_STYLE_ID;
  style.textContent = `
    #practical-record-print { color: #111; background: #fff; font-family: var(--font-sans); }
    #practical-record-print table { width: 100%; border-collapse: collapse; margin: 12px 0; }
    #practical-record-print th, #practical-record-print td { border: 1px solid #bbb; padding: 7px; text-align: left; }
    #practical-record-print th { background: #eee; }
    @media print {
      @page { size: A4; margin: 16mm; }
      body > * { visibility: hidden !important; }
      #practical-record-print, #practical-record-print * { visibility: visible !important; }
      #practical-record-print { position: absolute; inset: 0 auto auto 0; width: 100%; padding: 0; background: white; color: #111; }
      #practical-record-print .record-actions { display: none !important; }
      #practical-record-print tr, #practical-record-print .record-section { break-inside: avoid; }
      #practical-record-print .grapher, #practical-record-print .grapher-svg,
      #practical-record-print .grapher-svg > rect:first-child,
      #practical-record-print .grapher-svg > rect:nth-child(3) { background: #fff !important; fill: #fff !important; stroke: #ccc !important; }
      #practical-record-print .graph-title,
      #practical-record-print .graph-tick,
      #practical-record-print .graph-axis-label,
      #practical-record-print .graph-point-label,
      #practical-record-print .grapher-summary { color: #111 !important; fill: #111 !important; }
      #practical-record-print .grapher-svg line { stroke: #888 !important; }
      #practical-record-print .grapher-svg circle { fill: #fff !important; stroke: #111 !important; }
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

export function buildPracticalRecord(record = {}) {
  installPrintStyles();
  const section = document.createElement("section");
  section.id = "practical-record-print";
  section.className = "practical-record-print";
  const heading = document.createElement("header");
  heading.append(cell("p", record.subject || "OpenSchool-online", { class: "record-eyebrow" }), cell("h1", record.title || "CBSE Practical Record"));
  section.append(heading);
  const meta = document.createElement("div");
  meta.className = "record-meta";
  meta.append(cell("p", `Student: ${record.student || "—"}`), cell("p", `Date: ${record.date || new Date().toLocaleDateString("en-IN")}`));
  section.append(meta);
  for (const [title, value] of [["Aim", record.aim], ["Apparatus", record.apparatus], ["Principle / Formula", record.formula], ["Precautions", record.precautions]]) {
    const block = document.createElement("section");
    block.className = "record-section";
    block.append(cell("h2", title), cell("p", value));
    section.append(block);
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
    section.append(cell("h2", "Observation Table"), table);
  }
  const result = document.createElement("section");
  result.className = "record-section";
  result.append(cell("h2", "Result & Analysis"), cell("p", record.result || "No result calculated yet."));
  if (record.graph) result.append(record.graph.cloneNode(true));
  section.append(result);
  const actions = document.createElement("div");
  actions.className = "record-actions";
  const printButton = cell("button", "Print / Save as PDF");
  printButton.type = "button";
  printButton.addEventListener("click", () => globalThis.print());
  actions.append(printButton);
  section.append(actions);
  return section;
}

let activePrintCleanup = null;

export function exportPracticalRecord(record = {}) {
  if (activePrintCleanup) {
    globalThis.removeEventListener("afterprint", activePrintCleanup);
    activePrintCleanup = null;
  }
  document.getElementById("practical-record-print")?.remove();
  const section = buildPracticalRecord(record);
  document.body.append(section);
  const cleanup = () => {
    globalThis.removeEventListener("afterprint", cleanup);
    section.remove();
    if (activePrintCleanup === cleanup) activePrintCleanup = null;
  };
  activePrintCleanup = cleanup;
  globalThis.addEventListener("afterprint", cleanup);
  globalThis.print();
  return section;
}
