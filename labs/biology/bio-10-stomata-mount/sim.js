export const CONSTANTS = { STANDARD_E: 40 };

export const BOUNDS = {
  stomata_count: { min: 4, max: 28, step: 1, default: 12 },
  epidermal_count: { min: 20, max: 80, step: 5, default: 40 },
  upper_epidermis_fault: { min: 0, max: 1, step: 1, default: 0 },
  dried_mount_fault: { min: 0, max: 1, step: 1, default: 0 }
};

export function snapToStep(value, step, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  const c = Number.isFinite(min) && Number.isFinite(max) ? Math.max(min, Math.min(max, n)) : n;
  if (!Number.isFinite(step) || step <= 0) return c;
  const s = c / step;
  const r = s >= 0 ? Math.floor(s + 0.5 + 1e-12) : Math.ceil(s - 0.5 - 1e-12);
  const out = Number((r * step).toFixed(6));
  return Number.isFinite(min) && Number.isFinite(max) ? Math.max(min, Math.min(max, out)) : out;
}

const finiteOr = (v, f) => (Number.isFinite(Number(v)) ? Number(v) : f);
const round = (v, d = 1) => Number(v.toFixed(d));

export function createInitialState() {
  return { stomata_count: 12, epidermal_count: 40, upper_epidermis_fault: 0, dried_mount_fault: 0 };
}

function normalizeState(raw) {
  const base = createInitialState();
  const s = raw && typeof raw === "object" ? raw : base;
  return {
    stomata_count: snapToStep(finiteOr(s.stomata_count, base.stomata_count), 1, 4, 28),
    epidermal_count: snapToStep(finiteOr(s.epidermal_count, base.epidermal_count), 5, 20, 80),
    upper_epidermis_fault: s.upper_epidermis_fault ? 1 : 0,
    dried_mount_fault: s.dried_mount_fault ? 1 : 0
  };
}

export function evaluate(rawState = {}) {
  const s = normalizeState(rawState);
  const effS = s.upper_epidermis_fault ? Math.max(1, Math.round(s.stomata_count * 0.15)) : s.stomata_count;
  const total = effS + s.epidermal_count;
  const si = total > 0 ? (effS / total) * 100 : 0;
  const faults = [];
  if (s.upper_epidermis_fault === 1) {
    faults.push({
      code: "upper_epidermis_dicot_low_stomata",
      severity: "warning",
      message: "Upper dicot epidermis shows very sparse stomata compared to the lower surface.",
      hint: "Mount the lower (abaxial) epidermis peel of the dicot leaf."
    });
  }
  if (s.dried_mount_fault === 1) {
    faults.push({
      code: "dried_mount_missing_glycerine",
      severity: "warning",
      message: "Missing glycerine caused the peel to dry and curl under illumination.",
      hint: "Add one drop of glycerine before sealing the coverslip."
    });
  }
  const canLog = faults.length === 0;
  return {
    stomata_count: effS,
    epidermal_count: s.epidermal_count,
    total_cells: total,
    stomatal_index_pct: round(si, 1),
    faults,
    advisories: faults.length ? [] : [`Stomatal index SI = (${effS} / ${total}) × 100 = ${si.toFixed(1)}%.`],
    canLog,
    logBlockReason: canLog ? "" : faults[0].hint
  };
}

export function step(rawState, action) {
  if (!action || typeof action !== "object") return normalizeState(rawState);
  if (action.type === "reset") return createInitialState();
  const s = normalizeState(rawState);
  if (action.type === "resetFaults") return normalizeState({ ...s, upper_epidermis_fault: 0, dried_mount_fault: 0 });
  if (action.type === "set" && action.key in BOUNDS) {
    const b = BOUNDS[action.key];
    return normalizeState({ ...s, [action.key]: snapToStep(action.value, b.step, b.min, b.max) });
  }
  if (action.type === "toggle" && (action.key === "upper_epidermis_fault" || action.key === "dried_mount_fault")) {
    return normalizeState({ ...s, [action.key]: s[action.key] ? 0 : 1 });
  }
  if (action.type === "stomata-adjust") return normalizeState({ ...s, stomata_count: s.stomata_count + finiteOr(action.delta, 0) });
  return s;
}

export function captureReading(rawState) {
  const d = evaluate(rawState);
  if (!d.canLog) return null;
  return {
    stomata_count: d.stomata_count,
    epidermal_count: d.epidermal_count,
    total_cells: d.total_cells,
    stomatal_index_pct: d.stomatal_index_pct
  };
}

function unwrapRow(r) {
  return r && typeof r === "object" ? (r.values && typeof r.values === "object" ? r.values : r) : null;
}

export function summarize(input) {
  const list = Array.isArray(input) ? input : (input && typeof input === "object" ? [input] : []);
  const rows = list.map(unwrapRow).filter((r) => r && Number.isFinite(Number(r.stomatal_index_pct)));
  if (!rows.length) {
    return {
      items: [
        { label: "Mean SI", value: "—", unit: "%" },
        { label: "Mean stomata", value: "—", unit: "count" }
      ],
      values: { stomatal_index_pct: null, stomata_count: null },
      fit: null
    };
  }
  const n = rows.length;
  const meanSi = rows.reduce((a, r) => a + Number(r.stomatal_index_pct), 0) / n;
  const meanS = rows.reduce((a, r) => a + Number(r.stomata_count || 0), 0) / n;
  return {
    items: [
      { label: "Mean SI", value: meanSi.toFixed(1), unit: "%" },
      { label: "Mean stomata", value: meanS.toFixed(1), unit: "count" }
    ],
    values: { stomatal_index_pct: round(meanSi, 1), stomata_count: round(meanS, 1) },
    fit: null
  };
}
