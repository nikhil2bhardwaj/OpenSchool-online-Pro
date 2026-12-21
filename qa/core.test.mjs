import test from "node:test";
import assert from "node:assert/strict";
import { linearRegression, niceDomain } from "../core/grapher.js";
import { createTutorBridge, offlineViva, evaluateAnswer } from "../core/tutor_bridge.js";

test("linear regression recovers a known analytical line", () => {
  const result = linearRegression([{ x: 0, y: 1 }, { x: 1, y: 3 }, { x: 2, y: 5 }, { x: 3, y: 7 }]);
  assert.ok(Math.abs(result.slope - 2) < 1e-12);
  assert.ok(Math.abs(result.intercept - 1) < 1e-12);
  assert.equal(result.r2, 1);
});

test("linear regression handles insufficient and zero-variance data", () => {
  assert.deepEqual(linearRegression([{ x: 1, y: 2 }]), { slope: null, intercept: null, r2: null });
  const result = linearRegression([{ x: 1, y: 2 }, { x: 1, y: 4 }]);
  assert.equal(result.slope, null);
  assert.equal(result.intercept, 3);
});

test("graph domains use whole trial ticks and clean decimal grid steps", () => {
  const singleTrial = niceDomain([1], { integer: true, minZero: true });
  assert.deepEqual(singleTrial, { min: 0, max: 2, step: 1, decimals: 0, intervals: 2 });
  const multiTrial = niceDomain([1, 2, 3, 4, 5, 6, 7], { integer: true, minZero: true });
  assert.equal(multiTrial.min, 0);
  assert.equal(multiTrial.decimals, 0);
  assert.equal(multiTrial.max % multiTrial.step, 0);
  assert.ok(multiTrial.max >= 7);
  const current = niceDomain([1.2]);
  assert.equal(current.decimals, 2);
  assert.ok(current.min < 1.2 && current.max > 1.2);
  assert.ok(Math.abs(current.step - 0.05) < 1e-12);
  assert.ok(Math.abs((current.min + current.intervals * current.step) - current.max) < 1e-9);
});

test("offline tutor uses deterministic hints and latest reading", () => {
  const result = offlineViva("Why is zero error important?", [{ trial: 1 }, { trial: 2, value: 4.2 }]);
  assert.equal(result.mode, "offline-rubric");
  assert.match(result.answer, /zero error/);
  assert.match(result.answer, /"trial":2/);
  assert.equal(evaluateAnswer("use the negative sign", ["negative", "sign"]).score, 100);
});

test("tutor bridge uses Ollama /api/chat and non-streaming payload", async () => {
  let request;
  const bridge = createTutorBridge({
    endpoint: "http://localhost:11434",
    model: "qwen2.5vl:7b",
    fetchImpl: async (url, options) => {
      request = { url, ...options, body: JSON.parse(options.body) };
      return { ok: true, json: async () => ({ message: { content: "What changed?" } }) };
    }
  });
  const result = await bridge.ask("Explain this result", { readings: [{ value: 2 }] });
  assert.equal(request.url, "http://localhost:11434/api/chat");
  assert.equal(request.body.stream, false);
  assert.equal(request.body.model, "qwen2.5vl:7b");
  assert.equal(result.answer, "What changed?");
});

test("tutor bridge uses OpenAI-compatible completions and falls back offline", async () => {
  let request;
  const bridge = createTutorBridge({
    endpoint: "https://example.test/v1/",
    model: "vision-model",
    fetchImpl: async (url, options) => {
      request = { url, body: JSON.parse(options.body) };
      return { ok: true, json: async () => ({ choices: [{ message: { content: "Guiding answer" } }] }) };
    }
  });
  const result = await bridge.ask("Explain this result");
  assert.equal(request.url, "https://example.test/v1/chat/completions");
  assert.equal(request.body.temperature, 0.3);
  assert.equal(result.answer, "Guiding answer");

  const fallback = createTutorBridge({
    endpoint: "https://example.test/v1",
    fetchImpl: async () => { throw new Error("offline"); }
  });
  const offline = await fallback.ask("What does the graph slope mean?");
  assert.equal(offline.mode, "offline-fallback");
  assert.match(offline.answer, /best-fit line/);
});
