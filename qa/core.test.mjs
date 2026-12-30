import test from "node:test";
import assert from "node:assert/strict";
import { linearRegression, niceDomain } from "../core/grapher.js";
import { createTutorBridge, offlineViva, evaluateAnswer } from "../core/tutor_bridge.js";
import { validateBackup, importData, exportData, clearAllData, saveProgress } from "../core/store.js";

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

test("store validateBackup accepts valid backup and rejects malformed shapes, oversize, and __proto__", async () => {
  await clearAllData();
  const valid = {
    format: "openschool-backup",
    version: 1,
    exportedAt: "2026-12-30T12:00:00.000Z",
    progress: [
      {
        labId: "phy-12-meter-bridge",
        stagesCompleted: [true, true, false, false, false],
        lastOpened: "2026-12-30T11:55:00.000Z",
        vivaScore: 87.5
      }
    ],
    observations: [
      {
        labId: "phy-12-meter-bridge",
        trials: [{ id: "t-1", values: { R_ohm: 10, l_cm: 40 }, loggedAt: "2026-12-30T11:58:00.000Z" }],
        updatedAt: "2026-12-30T11:58:00.000Z"
      }
    ],
    settings: {
      key: "preferences",
      audioEnabled: true,
      parallaxEnabled: false,
      aiEndpoint: "",
      aiModel: ""
    }
  };
  assert.doesNotThrow(() => validateBackup(valid));

  // Invalid stagesCompleted length / type
  assert.throws(
    () => validateBackup({ ...valid, progress: [{ ...valid.progress[0], stagesCompleted: [true, false] }] }),
    /stagesCompleted/
  );
  assert.throws(
    () => validateBackup({ ...valid, progress: [{ ...valid.progress[0], stagesCompleted: [true, true, true, true, "yes"] }] }),
    /stagesCompleted/
  );

  // Invalid vivaScore range / type
  assert.throws(
    () => validateBackup({ ...valid, progress: [{ ...valid.progress[0], vivaScore: 105 }] }),
    /vivaScore/
  );
  assert.throws(
    () => validateBackup({ ...valid, progress: [{ ...valid.progress[0], vivaScore: -1 }] }),
    /vivaScore/
  );
  assert.throws(
    () => validateBackup({ ...valid, progress: [{ ...valid.progress[0], vivaScore: "90" }] }),
    /vivaScore/
  );

  // Invalid trials shape
  assert.throws(
    () => validateBackup({ ...valid, observations: [{ labId: "phy-12-meter-bridge", trials: "oops" }] }),
    /trials/
  );
  assert.throws(
    () => validateBackup({ ...valid, observations: [{ labId: "phy-12-meter-bridge", trials: [{ id: "t-1", values: [1, 2] }] }] }),
    /trial\.values/
  );

  // Invalid settings shape & URL protocol
  assert.throws(
    () => validateBackup({ ...valid, settings: { audioEnabled: "yes" } }),
    /audioEnabled/
  );
  assert.throws(
    () => validateBackup({ ...valid, settings: { aiEndpoint: "javascript:alert(1)" } }),
    /aiEndpoint/
  );
  assert.throws(
    () => validateBackup({ ...valid, settings: { unknownField: true } }),
    /unknownField/
  );

  // Oversize check via option and via actual payload size (> 5 MB)
  assert.throws(() => validateBackup(valid, { byteSize: 6 * 1024 * 1024 }), /maximum allowed size/i);
  const huge = {
    ...valid,
    observations: [
      { labId: "phy-12-meter-bridge", trials: [{ id: "big", values: { pad: "x".repeat(5 * 1024 * 1024 + 64) } }] }
    ]
  };
  assert.throws(() => validateBackup(huge), /maximum allowed size/i);

  // Prototype pollution guard via JSON.parse(__proto__) and nested constructor/prototype keys
  const polluted = JSON.parse(
    '{"format":"openschool-backup","version":1,"progress":[],"observations":[],"settings":{"__proto__":{"polluted":true}}}'
  );
  assert.throws(() => validateBackup(polluted), /forbidden property "__proto__"/);
  const nestedProto = JSON.parse(
    '{"format":"openschool-backup","version":1,"progress":[],"observations":[{"labId":"phy-12-meter-bridge","trials":[{"id":"t1","values":{"constructor":{"x":1}}}]}]}'
  );
  assert.throws(() => validateBackup(nestedProto), /forbidden property "constructor"/);
  assert.equal(({}).polluted, undefined);

  // importData / exportData round-trip in memory fallback
  const imported = await importData(valid);
  assert.equal(imported.imported, 2);
  const exported = await exportData();
  assert.equal(exported.progress[0].vivaScore, 87.5);
  assert.equal(exported.observations[0].trials.length, 1);
});

test("store resets databasePromise on db.onversionchange so next call reopens", async () => {
  const prevIndexedDB = globalThis.indexedDB;
  let openCalls = 0;
  const closedDbs = [];

  const makeMockDb = (id) => {
    const storeMap = new Map();
    const db = {
      id,
      closed: false,
      onversionchange: null,
      objectStoreNames: { contains: () => true },
      createObjectStore() {},
      close() {
        db.closed = true;
        closedDbs.push(id);
      },
      transaction() {
        const tx = {
          oncomplete: null,
          onerror: null,
          onabort: null,
          abort() {},
          objectStore() {
            return {
              get(key) {
                const req = { result: storeMap.get(key), error: null, onsuccess: null, onerror: null };
                queueMicrotask(() => req.onsuccess?.());
                return req;
              },
              put(val) {
                storeMap.set(val.labId || val.key, val);
                queueMicrotask(() => tx.oncomplete?.());
              },
              getAll() {
                const req = { result: [...storeMap.values()], error: null, onsuccess: null, onerror: null };
                queueMicrotask(() => req.onsuccess?.());
                return req;
              },
              clear() {
                storeMap.clear();
                queueMicrotask(() => tx.oncomplete?.());
              }
            };
          }
        };
        return tx;
      }
    };
    return db;
  };

  const dbs = [];
  globalThis.indexedDB = {
    open() {
      openCalls += 1;
      const db = makeMockDb(openCalls);
      dbs.push(db);
      const req = { result: db, error: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null };
      queueMicrotask(() => req.onsuccess?.());
      return req;
    }
  };

  try {
    await saveProgress("phy-12-meter-bridge", { stagesCompleted: [true, false, false, false, false] });
    assert.equal(openCalls, 1);
    assert.equal(typeof dbs[0].onversionchange, "function");

    // Simulate another tab triggering IndexedDB schema upgrade
    dbs[0].onversionchange();
    assert.equal(dbs[0].closed, true);
    assert.deepEqual(closedDbs, [1]);

    // Next operation must reopen a fresh connection instead of reusing closed db #1
    await saveProgress("phy-12-meter-bridge", { stagesCompleted: [true, true, false, false, false] });
    assert.equal(openCalls, 2);
  } finally {
    // Reset module-level databasePromise so no mock DB leaks to subsequent tests
    dbs.at(-1)?.onversionchange?.();
    globalThis.indexedDB = prevIndexedDB;
  }
});
