const CONCEPT_HINTS = [
  { keywords: ["sign", "negative", "positive"], hint: "Write the direction of measurement and the chosen positive direction before substituting values." },
  { keywords: ["zero", "least count", "error"], hint: "Separate the zero error from the least count: corrected reading = observed reading − signed zero error." },
  { keywords: ["meniscus", "read", "burette"], hint: "Read colorless liquid at the lower meniscus and deeply colored liquid at the upper meniscus, avoiding parallax." },
  { keywords: ["magnification", "microscope"], hint: "Total magnification is the eyepiece magnification multiplied by the objective magnification." },
  { keywords: ["graph", "slope"], hint: "Use two well-separated points on the best-fit line, not necessarily the first and last raw readings." }
];

const DEFAULT_TIMEOUT_MS = 15_000;
const IGNORED_READING_KEYS = new Set(["id", "loggedAt", "createdAt", "updatedAt"]);
const NUMERIC_KEYWORD_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)$/;

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function formatReadingValue(val) {
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return String(val);
    return Number.isInteger(val) ? String(val) : String(Number(val.toPrecision(4)));
  }
  if (typeof val === "boolean") return val ? "yes" : "no";
  return String(val);
}

function formatReadingSummary(latest) {
  if (!latest || typeof latest !== "object") return latest === undefined || latest === null ? "" : String(latest);
  const source = latest.values && typeof latest.values === "object" && !Array.isArray(latest.values)
    ? latest.values
    : latest;
  const pairs = [];
  for (const [key, val] of Object.entries(source)) {
    if (IGNORED_READING_KEYS.has(key) || val === undefined || val === null || val === "") continue;
    if (typeof val === "object") continue;
    pairs.push(`${key} = ${formatReadingValue(val)}`);
    if (pairs.length >= 6) break;
  }
  return pairs.join(", ");
}

function keywordMatchesText(normalizedText, rawKeyword) {
  const keyword = String(rawKeyword || "").trim().toLowerCase();
  if (!keyword) return false;
  const escaped = escapeRegExp(keyword).replace(/\s+/g, "\\s+");
  if (NUMERIC_KEYWORD_RE.test(keyword)) {
    const numRe = new RegExp(`(?:^|[^\\d.])${escaped}(?![\\d.])`, "i");
    return numRe.test(normalizedText);
  }
  const wordRe = new RegExp(`(?:^|[^\\p{L}\\p{N}_])${escaped}(?:$|[^\\p{L}\\p{N}_])`, "iu");
  return wordRe.test(normalizedText);
}

export function isOllamaEndpoint(endpoint = "") {
  const baseEndpoint = String(endpoint || "").trim().replace(/\/+$/, "");
  if (!baseEndpoint) return false;
  if (/\/v1(?:\/chat\/completions)?$/i.test(baseEndpoint)) return false;
  return /(^|[./])ollama(\.local)?(?::|\/|$)/i.test(baseEndpoint)
    || /:11434(?:\/|$)/i.test(baseEndpoint)
    || /\/api(?:\/chat|\/generate)?$/i.test(baseEndpoint);
}

export function offlineViva(question = "", readings = []) {
  const normalized = String(question || "").toLowerCase();
  const hint = CONCEPT_HINTS.find((item) => item.keywords.some((keyword) => keywordMatchesText(normalized, keyword)))?.hint
    || "Relate the observation to the governing equation, then explain what would change if one variable were altered.";
  const latest = Array.isArray(readings) && readings.length ? readings[readings.length - 1] : undefined;
  const summary = formatReadingSummary(latest);
  const readingText = summary
    ? ` Your latest recorded trial shows ${summary}.`
    : " No readings have been logged yet.";
  return {
    mode: "offline-rubric",
    answer: `${hint}${readingText}`,
    socraticFollowUp: "What evidence from your table supports that conclusion?"
  };
}

export function evaluateAnswer(answer = "", expectedKeywords = []) {
  const normalized = String(answer || "").toLowerCase();
  const keywords = Array.isArray(expectedKeywords) ? expectedKeywords : [];
  const matched = keywords.filter((keyword) => keywordMatchesText(normalized, keyword));
  const score = keywords.length ? Math.round((matched.length / keywords.length) * 100) : null;
  return { score, matched, complete: keywords.length > 0 && matched.length === keywords.length };
}

export function createTutorBridge({
  endpoint = "",
  model = "",
  apiKey = "",
  timeoutMs = DEFAULT_TIMEOUT_MS,
  fetchImpl = globalThis.fetch?.bind(globalThis)
} = {}) {
  async function ask(question, { readings = [], system = "You are a Socratic science tutor. Ask guiding questions and do not simply give final answers." } = {}) {
    if (!endpoint || !fetchImpl) return offlineViva(question, readings);

    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const effectiveTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS;
    const timer = controller
      ? setTimeout(() => controller.abort(new Error(`Tutor request timed out after ${effectiveTimeout} ms`)), effectiveTimeout)
      : null;

    try {
      const baseEndpoint = endpoint.trim().replace(/\/+$/, "");
      const isOllama = isOllamaEndpoint(baseEndpoint);
      const readingSummary = Array.isArray(readings) && readings.length
        ? readings.slice(-5).map((r, i) => `Trial ${i + 1}: ${formatReadingSummary(r)}`).join("; ")
        : "none";
      const messages = [
        { role: "system", content: system },
        { role: "user", content: `${question}\nStudent readings: ${readingSummary}` }
      ];
      const url = isOllama
        ? `${baseEndpoint.replace(/\/api(?:\/chat|\/generate)?$/i, "")}/api/chat`
        : `${baseEndpoint.replace(/\/chat\/completions$/i, "")}/chat/completions`;
      const payload = isOllama
        ? { model, messages, stream: false }
        : { model, temperature: 0.3, messages };
      const response = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify(payload),
        ...(controller ? { signal: controller.signal } : {})
      });
      if (!response.ok) throw new Error(`Tutor request failed (${response.status})`);
      const data = await response.json();
      const answer = isOllama ? data.message?.content : data.choices?.[0]?.message?.content;
      return { mode: "ai", answer: answer || offlineViva(question, readings).answer };
    } catch (error) {
      return { ...offlineViva(question, readings), mode: "offline-fallback", warning: error?.message || "request failed" };
    } finally {
      if (timer !== null) clearTimeout(timer);
    }
  }
  return { ask };
}
