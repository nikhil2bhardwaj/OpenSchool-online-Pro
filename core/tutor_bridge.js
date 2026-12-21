const CONCEPT_HINTS = [
  { keywords: ["sign", "negative", "positive"], hint: "Write the direction of measurement and the chosen positive direction before substituting values." },
  { keywords: ["zero", "least count", "error"], hint: "Separate the zero error from the least count: corrected reading = observed reading − signed zero error." },
  { keywords: ["meniscus", "read", "burette"], hint: "Read colorless liquid at the lower meniscus and deeply colored liquid at the upper meniscus, avoiding parallax." },
  { keywords: ["magnification", "microscope"], hint: "Total magnification is the eyepiece magnification multiplied by the objective magnification." },
  { keywords: ["graph", "slope"], hint: "Use two well-separated points on the best-fit line, not necessarily the first and last raw readings." }
];

export function offlineViva(question = "", readings = []) {
  const normalized = question.toLowerCase();
  const hint = CONCEPT_HINTS.find((item) => item.keywords.some((keyword) => normalized.includes(keyword)))?.hint
    || "Relate the observation to the governing equation, then explain what would change if one variable were altered.";
  const latest = readings.length ? readings[readings.length - 1] : undefined;
  const readingText = latest ? ` Your latest recorded trial is ${JSON.stringify(latest)}.` : " No readings have been logged yet.";
  return {
    mode: "offline-rubric",
    answer: `${hint}${readingText}`,
    socraticFollowUp: "What evidence from your table supports that conclusion?"
  };
}

export function evaluateAnswer(answer = "", expectedKeywords = []) {
  const normalized = answer.toLowerCase();
  const matched = expectedKeywords.filter((keyword) => normalized.includes(keyword.toLowerCase()));
  const score = expectedKeywords.length ? Math.round((matched.length / expectedKeywords.length) * 100) : null;
  return { score, matched, complete: expectedKeywords.length > 0 && matched.length === expectedKeywords.length };
}

export function createTutorBridge({ endpoint = "", model = "", apiKey = "", fetchImpl = globalThis.fetch?.bind(globalThis) } = {}) {
  async function ask(question, { readings = [], system = "You are a Socratic science tutor. Ask guiding questions and do not simply give final answers." } = {}) {
    if (!endpoint || !fetchImpl) return offlineViva(question, readings);
    try {
      const baseEndpoint = endpoint.replace(/\/$/, "");
      const isOllama = /(^|\.)ollama(\.local)?(?::|\/|$)/i.test(baseEndpoint)
        || /localhost:11434|127\.0\.0\.1:11434/.test(baseEndpoint)
        || /\/api\/?$/.test(baseEndpoint);
      const messages = [
        { role: "system", content: system },
        { role: "user", content: `${question}\nStudent readings: ${JSON.stringify(readings)}` }
      ];
      const url = isOllama
        ? `${baseEndpoint.replace(/\/api\/?$/, "")}/api/chat`
        : `${baseEndpoint}/chat/completions`;
      const payload = isOllama
        ? { model, messages, stream: false }
        : { model, temperature: 0.3, messages };
      const response = await fetchImpl(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify(payload)
      });
      if (!response.ok) throw new Error(`Tutor request failed (${response.status})`);
      const data = await response.json();
      const answer = isOllama ? data.message?.content : data.choices?.[0]?.message?.content;
      return { mode: "ai", answer: answer || offlineViva(question, readings).answer };
    } catch (error) {
      return { ...offlineViva(question, readings), mode: "offline-fallback", warning: error.message };
    }
  }
  return { ask };
}
