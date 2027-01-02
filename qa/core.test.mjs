import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { linearRegression, niceDomain, detectOutliers, mountGrapher } from "../core/grapher.js";
import { installPrintStyles, exportPracticalRecord, exportBatchPracticalRecords } from "../core/pdf_record.js";
import { createTutorBridge, offlineViva, evaluateAnswer, isOllamaEndpoint } from "../core/tutor_bridge.js";
import * as audioMod from "../core/audio.js";
import { mountShell } from "../core/shell.js";
import { createHiDPICanvas } from "../core/canvas_utils.js";
import { el, SVG_NS } from "../instruments/instrument_utils.js";
import { validateBackup, importData, exportData, clearAllData, saveProgress } from "../core/store.js";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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

test("offline tutor uses deterministic hints and human-readable latest reading", () => {
  const result = offlineViva("Why is zero error important?", [{ trial: 1 }, { trial: 2, value: 4.2 }]);
  assert.equal(result.mode, "offline-rubric");
  assert.match(result.answer, /zero error/);
  assert.match(result.answer, /trial = 2/);
  assert.match(result.answer, /value = 4\.2/);
  assert.doesNotMatch(result.answer, /[{}\"]/);
  assert.equal(evaluateAnswer("use the negative sign", ["negative", "sign"]).score, 100);

  // Word-boundary and numerical-boundary matching
  assert.equal(evaluateAnswer("using a single wire", ["sin"]).score, 0);
  assert.equal(evaluateAnswer("R is 40 ohm", ["4"]).score, 0);
  assert.equal(evaluateAnswer("R is 4 ohm", ["4"]).score, 100);
  assert.equal(evaluateAnswer("measured 10 Ω", ["Ω"]).score, 100);

  // Broader Ollama endpoint detection
  assert.equal(isOllamaEndpoint("http://localhost:11434"), true);
  assert.equal(isOllamaEndpoint("http://192.168.1.25:11434"), true);
  assert.equal(isOllamaEndpoint("http://ollama.local/api"), true);
  assert.equal(isOllamaEndpoint("https://example.test/v1"), false);
});

test("audio engine synthesizes filtered-noise click burst and removes unused exports", () => {
  assert.equal(audioMod.playFoley, undefined);
  assert.equal(audioMod.destroySharedAudio, undefined);

  const prevAudioContext = globalThis.AudioContext;
  let bufferCalls = 0;
  let filterType = null;
  let filterFreq = null;
  let bufferStarted = false;

  class MockAudioContext {
    constructor() {
      this.currentTime = 0;
      this.sampleRate = 44100;
      this.state = "running";
      this.destination = {};
    }
    createBuffer(channels, length) {
      bufferCalls += 1;
      const buf = new Float32Array(length);
      return { channels, length, getChannelData: () => buf };
    }
    createBufferSource() {
      const src = {
        buffer: null,
        connect: (next) => next,
        start: () => { bufferStarted = true; },
        stop: () => {}
      };
      return src;
    }
    createBiquadFilter() {
      return {
        type: "",
        frequency: { setValueAtTime: (v) => { filterFreq = v; } },
        Q: { setValueAtTime: () => {} },
        connect: (next) => { filterType = this?.type || filterType; return next; }
      };
    }
    createGain() {
      return {
        gain: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: (next) => next
      };
    }
    createOscillator() {
      return {
        type: "sine",
        frequency: { setValueAtTime: () => {}, exponentialRampToValueAtTime: () => {} },
        connect: (next) => next,
        start: () => {},
        stop: () => {}
      };
    }
    suspend() { this.state = "suspended"; return Promise.resolve(); }
    resume() { this.state = "running"; return Promise.resolve(); }
    close() { return Promise.resolve(); }
  }

  globalThis.AudioContext = MockAudioContext;
  try {
    const engine = audioMod.createAudioEngine({ enabled: true });
    assert.equal(engine.play("click"), true);
    assert.equal(bufferCalls, 1);
    assert.equal(filterFreq, 1800);
    assert.equal(bufferStarted, true);

    engine.setEnabled(false);
    assert.equal(engine.enabled, false);
    assert.equal(engine.play("click"), false);
    engine.destroy();
  } finally {
    globalThis.AudioContext = prevAudioContext;
  }
});

test("tutor bridge enforces AbortController timeout and falls back offline", async () => {
  let receivedSignal = null;
  const bridge = createTutorBridge({
    endpoint: "http://192.168.1.25:11434",
    model: "qwen2.5vl:7b",
    timeoutMs: 25,
    fetchImpl: (_url, opts) => {
      receivedSignal = opts.signal;
      return new Promise((_resolve, reject) => {
        opts.signal.addEventListener("abort", () => reject(new Error("aborted")));
      });
    }
  });
  const res = await bridge.ask("Why does current drop?", { readings: [{ I: 0.4, V: 2.0 }] });
  assert.ok(receivedSignal, "AbortSignal should be passed to fetch");
  assert.equal(receivedSignal.aborted, true);
  assert.equal(res.mode, "offline-fallback");
  assert.match(res.answer, /I = 0\.4/);
  assert.doesNotMatch(res.answer, /[{}\"]/);
});

test("mountShell provides home link, online indicator, mute/fullscreen toggles, tablist keyboard nav, and cleanup", () => {
  const prevDocument = globalThis.document;
  const prevAddListener = globalThis.addEventListener;
  const prevRemoveListener = globalThis.removeEventListener;
  const prevNavigator = globalThis.navigator;

  const makeEl = (tag) => {
    const attrs = new Map();
    const classes = new Set();
    const listeners = new Map();
    const children = [];
    const node = {
      tagName: tag.toUpperCase(),
      children,
      dataset: {},
      textContent: "",
      href: "",
      type: "",
      focused: false,
      classList: {
        add: (...c) => c.forEach((k) => classes.add(k)),
        remove: (...c) => c.forEach((k) => classes.delete(k)),
        toggle: (k, force) => {
          const next = force === undefined ? !classes.has(k) : Boolean(force);
          if (next) classes.add(k); else classes.delete(k);
        },
        contains: (k) => classes.has(k)
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) ?? null,
      append: (...n) => children.push(...n),
      addEventListener: (t, fn) => {
        if (!listeners.has(t)) listeners.set(t, []);
        listeners.get(t).push(fn);
      },
      removeEventListener: (t, fn) => {
        if (listeners.has(t)) listeners.set(t, listeners.get(t).filter((h) => h !== fn));
      },
      dispatch: (t, ev = {}) => {
        const event = { type: t, preventDefault() {}, ...ev };
        for (const fn of listeners.get(t) || []) fn(event);
      },
      focus() { node.focused = true; },
      requestFullscreen: () => Promise.resolve(),
      remove() {},
      queryAll(pred, out = []) {
        if (pred(node)) out.push(node);
        for (const c of children) c.queryAll(pred, out);
        return out;
      }
    };
    Object.defineProperty(node, "className", {
      get: () => [...classes].join(" "),
      set: (v) => { classes.clear(); String(v).split(/\s+/).filter(Boolean).forEach((k) => classes.add(k)); }
    });
    return node;
  };

  const winListeners = new Map();
  const docListeners = new Map();
  let mockOnline = true;

  globalThis.document = {
    createElement: makeEl,
    fullscreenElement: null,
    documentElement: { requestFullscreen: () => Promise.resolve() },
    addEventListener: (t, fn) => {
      if (!docListeners.has(t)) docListeners.set(t, new Set());
      docListeners.get(t).add(fn);
    },
    removeEventListener: (t, fn) => docListeners.get(t)?.delete(fn)
  };
  globalThis.addEventListener = (t, fn) => {
    if (!winListeners.has(t)) winListeners.set(t, new Set());
    winListeners.get(t).add(fn);
  };
  globalThis.removeEventListener = (t, fn) => winListeners.get(t)?.delete(fn);
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: { get onLine() { return mockOnline; } }
  });

  try {
    const host = makeEl("div");
    let stageChanges = [];
    let mutedState = false;
    const shell = mountShell(host, {
      title: "Test Lab",
      stages: [
        { id: "primer", label: "1" },
        { id: "bench", label: "2" },
        { id: "viva", label: "3" }
      ],
      activeStage: "bench",
      homeHref: "./index.html",
      muted: false,
      onMuteToggle: (m) => { mutedState = m; },
      onStageChange: (s) => stageChanges.push(s.id)
    });

    // Home link, online pill, mute, fullscreen
    const home = shell.actions.queryAll((n) => n.getAttribute("data-qa") === "shell-home")[0];
    assert.equal(home.href, "./index.html");

    const onlinePill = shell.actions.queryAll((n) => n.getAttribute("data-qa") === "shell-online")[0];
    assert.equal(onlinePill.textContent, "Online · Cached");
    mockOnline = false;
    for (const fn of winListeners.get("offline") || []) fn();
    assert.equal(onlinePill.textContent, "Offline Mode");
    assert.equal(onlinePill.classList.contains("is-offline"), true);

    const muteBtn = shell.actions.queryAll((n) => n.getAttribute("data-qa") === "shell-mute")[0];
    assert.equal(muteBtn.getAttribute("aria-pressed"), "false");
    muteBtn.dispatch("click");
    assert.equal(mutedState, true);
    assert.equal(muteBtn.getAttribute("aria-pressed"), "true");

    const fsBtn = shell.actions.queryAll((n) => n.getAttribute("data-qa") === "shell-fullscreen")[0];
    assert.ok(fsBtn);

    // Tablist ARIA & keyboard navigation
    assert.equal(shell.nav.getAttribute("role"), "tablist");
    const tabs = shell.nav.children;
    assert.equal(tabs[1].getAttribute("aria-selected"), "true");
    assert.equal(tabs[1].getAttribute("aria-current"), "step");
    assert.equal(tabs[1].getAttribute("tabindex"), "0");
    assert.equal(tabs[0].getAttribute("tabindex"), "-1");

    shell.nav.dispatch("keydown", { key: "ArrowRight" });
    assert.equal(stageChanges.at(-1), "viva");
    assert.equal(tabs[2].focused, true);

    shell.nav.dispatch("keydown", { key: "ArrowRight" });
    assert.equal(stageChanges.at(-1), "primer");

    shell.nav.dispatch("keydown", { key: "End" });
    assert.equal(stageChanges.at(-1), "viva");

    shell.nav.dispatch("keydown", { key: "Home" });
    assert.equal(stageChanges.at(-1), "primer");

    shell.destroy();
    assert.equal(winListeners.get("online")?.size || 0, 0);
    assert.equal(winListeners.get("offline")?.size || 0, 0);
    assert.equal(docListeners.get("fullscreenchange")?.size || 0, 0);

    // CSS hygiene checks
    const tokensCss = fs.readFileSync(path.join(REPO_ROOT, "core", "tokens.css"), "utf8");
    const appCss = fs.readFileSync(path.join(REPO_ROOT, "core", "app.css"), "utf8");
    const galleryCss = fs.readFileSync(path.join(REPO_ROOT, "core", "gallery.css"), "utf8");
    assert.doesNotMatch(tokensCss, /\.gallery-header|\.instrument-card/);
    assert.match(galleryCss, /\.gallery-header/);
    assert.equal((tokensCss.match(/#0C1110/gi) || []).length, 1, "only :root --bg-app should use #0C1110");
    assert.doesNotMatch(appCss, /#0C1110/i);
    assert.match(appCss, /\.stage-nav::after\s*\{[^}]*var\(--bg-app\)/);
    assert.doesNotMatch(appCss, /\.toast\s*\{[^}]*max-width:\s*none/);
  } finally {
    globalThis.document = prevDocument;
    globalThis.addEventListener = prevAddListener;
    globalThis.removeEventListener = prevRemoveListener;
    Object.defineProperty(globalThis, "navigator", { configurable: true, value: prevNavigator });
  }
});

test("app.js drives Curriculum Explorer from manifest with evidence-based completion and clean teardown", () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, "core", "app.js"), "utf8");
  assert.match(src, /SYLLABUS_MANIFEST\.json/);
  assert.match(src, /data-qa":\s*"hub-search"/);
  assert.match(src, /data-qa":\s*"hub-filter-class"/);
  assert.match(src, /data-qa":\s*"hub-filter-subject"/);
  assert.match(src, /data-qa":\s*"hub-filter-type"/);
  assert.match(src, /data-qa":\s*"hub-filter-status"/);
  assert.match(src, /data-qa":\s*"hub-export"/);
  assert.match(src, /data-qa":\s*"hub-import"/);
  assert.match(src, /data-qa":\s*"hub-online"/);
  assert.match(src, /mastery-ring/);
  assert.match(src, /stage-dots/);
  assert.match(src, /checklistState/);
  assert.match(src, /globalThis\.confirm/);
  assert.match(src, /openschool:destroy/);
  assert.doesNotMatch(src, /content\.lab_id/);
  assert.doesNotMatch(src, /\.cloneNode\(true\)/);
  assert.doesNotMatch(src, /const LABS = \[/);
  assert.doesNotMatch(src, /innerHTML/);
});

test("instrument_utils HTML_TAGS creates HTML elements cleanly while keeping svg in SVG_NS", () => {
  const prevDocument = globalThis.document;
  const calls = [];
  const makeNode = (ns, tag) => ({
    ns, tag, textContent: "", setAttribute() {}, append() {}
  });
  globalThis.document = {
    createElement: (tag) => { calls.push(["html", tag]); return makeNode("html", tag); },
    createElementNS: (ns, tag) => { calls.push([ns, tag]); return makeNode(ns, tag); }
  };
  try {
    for (const tag of ["canvas", "input", "select", "option", "a", "pre", "code"]) {
      const node = el(tag);
      assert.equal(node.ns, "html", `${tag} should be created in HTML namespace`);
    }
    const svgNode = el("svg");
    assert.equal(svgNode.ns, SVG_NS, "svg MUST remain in SVG namespace");
  } finally {
    globalThis.document = prevDocument;
  }
});

test("createHiDPICanvas resize closure tracks live container size and instruments adopt shared lifecycle", () => {
  const prevDocument = globalThis.document;
  const prevWindow = globalThis.window;
  globalThis.window = { devicePixelRatio: 2 };
  const ctx = {
    setTransform() {}, clearRect() {}, lineCap: "", lineJoin: ""
  };
  globalThis.document = {
    createElement() {
      return {
        width: 0, height: 0, clientWidth: 320, clientHeight: 180,
        setAttribute() {}, getContext: () => ctx
      };
    }
  };
  try {
    const { canvas, resize } = createHiDPICanvas({ width: 320, height: 180 });
    assert.equal(canvas.width, 640);
    assert.equal(canvas.height, 360);

    // Simulate responsive container growth
    canvas.clientWidth = 500;
    canvas.clientHeight = 250;
    resize();
    assert.equal(canvas.width, 1000);
    assert.equal(canvas.height, 500);

    // Explicit resize arguments take precedence
    resize(400, 200);
    assert.equal(canvas.width, 800);
    assert.equal(canvas.height, 400);
  } finally {
    globalThis.document = prevDocument;
    globalThis.window = prevWindow;
  }

  for (const rel of ["instruments/chemistry/instruments.js", "instruments/biology/instruments.js"]) {
    const src = fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
    assert.match(src, /withCanvasLifecycle/, `${rel} should adopt withCanvasLifecycle`);
    assert.match(src, /observeCanvasResize/, `${rel} should adopt observeCanvasResize`);
    assert.doesNotMatch(src, /new ResizeObserver\(/, `${rel} should not hand-roll ResizeObserver`);
  }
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

test("PWA manifest.webmanifest, local PNG icons, and HTML links are valid", () => {
  const manifestPath = path.join(REPO_ROOT, "manifest.webmanifest");
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.theme_color, "#0C1110");
  assert.equal(manifest.background_color, "#0C1110");
  assert.equal(manifest.start_url, "./index.html");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length >= 3);

  const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  for (const icon of manifest.icons) {
    assert.equal(icon.type, "image/png");
    const abs = path.resolve(REPO_ROOT, icon.src.replace(/^\.\//, ""));
    const buf = fs.readFileSync(abs);
    assert.deepEqual(buf.subarray(0, 8), PNG_SIG, `${icon.src} must have valid PNG signature`);
    const [w, h] = icon.sizes.split("x").map(Number);
    assert.equal(buf.readUInt32BE(16), w, `${icon.src} IHDR width`);
    assert.equal(buf.readUInt32BE(20), h, `${icon.src} IHDR height`);
  }

  const indexHtml = fs.readFileSync(path.join(REPO_ROOT, "index.html"), "utf8");
  assert.match(indexHtml, /rel="manifest"\s+href="\.\/manifest\.webmanifest"/);
  assert.match(indexHtml, /name="theme-color"\s+content="#F3F0E8"/);
  assert.match(indexHtml, /rel="icon"/);
  assert.match(indexHtml, /rel="apple-touch-icon"/);

  const galleryHtml = fs.readFileSync(path.join(REPO_ROOT, "instruments", "gallery.html"), "utf8");
  assert.match(galleryHtml, /rel="manifest"\s+href="\.\.\/manifest\.webmanifest"/);
  assert.match(galleryHtml, /name="theme-color"\s+content="#F3F0E8"/);

  const galleryJs = fs.readFileSync(path.join(REPO_ROOT, "instruments", "gallery.js"), "utf8");
  assert.match(galleryJs, /serviceWorker\.register\("\.\.\/sw\.js"/);
});

test("sw.js serves static assets cache-first, precaches manifest/icons, and prunes old caches", async () => {
  const swCode = fs.readFileSync(path.join(REPO_ROOT, "sw.js"), "utf8");
  const listeners = new Map();
  const cacheStore = new Map();
  const cacheNames = new Set(["openschool-runtime-v4"]);
  let fetchCalled = 0;
  let lastMatchOpts = null;

  const mockCache = {
    async addAll(list) {
      for (const item of list) cacheStore.set(item, { body: `cached:${item}`, ok: true });
    },
    async match(req, opts) {
      lastMatchOpts = opts || null;
      const key = typeof req === "string" ? req : req.url;
      if (cacheStore.has(key)) return cacheStore.get(key);
      const u = new URL(key, "https://openschool.local/");
      if (cacheStore.has(`.${u.pathname}`)) return cacheStore.get(`.${u.pathname}`);
      if (opts?.ignoreSearch && u.pathname === "/index.html" && cacheStore.has("./index.html")) {
        return cacheStore.get("./index.html");
      }
      return undefined;
    },
    async put(req, res) {
      const key = typeof req === "string" ? req : req.url;
      cacheStore.set(key, res);
    }
  };

  const sandbox = {
    URL,
    Response: class MockResponse {
      constructor(body, init = {}) {
        this.body = body;
        this.status = init.status ?? 200;
        this.ok = this.status >= 200 && this.status < 300;
        this.type = "basic";
      }
      clone() { return this; }
    },
    caches: {
      async open(name) { cacheNames.add(name); return mockCache; },
      async keys() { return [...cacheNames]; },
      async delete(name) { return cacheNames.delete(name); },
      match: (...args) => mockCache.match(...args)
    },
    fetch: () => {
      fetchCalled += 1;
      // Intentionally never resolve (simulates stalled network) — cache-first must not wait
      return new Promise(() => {});
    },
    self: {
      location: { origin: "https://openschool.local" },
      addEventListener(type, fn) { listeners.set(type, fn); },
      skipWaiting: async () => {},
      clients: { claim: async () => {} }
    }
  };
  vm.runInNewContext(swCode, sandbox, { filename: "sw.js" });

  // Install precaches manifest, syllabus manifest, and icons
  let installPromise;
  listeners.get("install")({ waitUntil: (p) => { installPromise = p; } });
  await installPromise;
  for (const required of [
    "./manifest.webmanifest",
    "./docs/SYLLABUS_MANIFEST.json",
    "./assets/icons/icon-192.png",
    "./assets/icons/icon-512.png",
    "./assets/icons/icon-maskable-512.png",
    "./assets/icons/apple-touch-icon-180.png"
  ]) {
    assert.ok(cacheStore.has(required), `CORE_PRECACHE should include ${required}`);
  }

  // Activate prunes old cache v4 while keeping current cache v8
  let activatePromise;
  listeners.get("activate")({ waitUntil: (p) => { activatePromise = p; } });
  await activatePromise;
  assert.equal(cacheNames.has("openschool-runtime-v4"), false);
  assert.equal(cacheNames.has("openschool-runtime-v15"), true);

  // Cache-first returns cached response immediately without waiting on hung fetch
  let respondedWith;
  let waitedInBackground = false;
  listeners.get("fetch")({
    request: { method: "GET", url: "https://openschool.local/core/app.js", mode: "cors" },
    respondWith: (p) => { respondedWith = p; },
    waitUntil: () => { waitedInBackground = true; }
  });
  const res = await respondedWith;
  assert.equal(res.body, "cached:./core/app.js");
  assert.equal(fetchCalled, 1);
  assert.equal(waitedInBackground, true);

  // Query-string navigation uses ignoreSearch: true for offline deep links
  let navResponse;
  listeners.get("fetch")({
    request: { method: "GET", url: "https://openschool.local/index.html?lab=phy-12-meter-bridge", mode: "navigate" },
    respondWith: (p) => { navResponse = p; },
    waitUntil: () => {}
  });
  const navRes = await navResponse;
  assert.equal(navRes.body, "cached:./index.html");
  assert.equal(lastMatchOpts?.ignoreSearch, true);
});

test("grapher detects outliers cleanly, ignores near-collinear noise, and removes unused group import", () => {
  const src = fs.readFileSync(path.join(REPO_ROOT, "core", "grapher.js"), "utf8");
  assert.doesNotMatch(src, /\bgroup\b/, "unused group import must be removed");

  const noisyLine = [
    { x: 1, y: 2.001 },
    { x: 2, y: 3.999 },
    { x: 3, y: 6.002 },
    { x: 4, y: 7.998 },
    { x: 5, y: 10.001 }
  ];
  assert.equal(detectOutliers(noisyLine).size, 0);

  const withOutlier = [
    { x: 1, y: 2 },
    { x: 2, y: 4 },
    { x: 3, y: 6 },
    { x: 4, y: 8 },
    { x: 5, y: 28 }
  ];
  const flagged = detectOutliers(withOutlier);
  assert.ok(flagged.has(4), "index 4 should be flagged as an outlier");
  assert.equal(flagged.has(0), false);
});

test("mountGrapher renders error-bar T-caps, outlier halo, clamped tooltips, non-overlapping labels, and print fit class", () => {
  const prevDocument = globalThis.document;
  const makeNode = (tag) => {
    const attrs = new Map();
    const listeners = new Map();
    const children = [];
    const node = {
      tagName: tag.toUpperCase(),
      children,
      _text: "",
      get textContent() { return this._text; },
      set textContent(v) { this._text = String(v); },
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      append(...nodes) { children.push(...nodes); },
      replaceChildren(...nodes) { children.length = 0; children.push(...nodes); },
      remove() {},
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const list = listeners.get(type);
        if (list) listeners.set(type, list.filter((h) => h !== fn));
      },
      dispatch(type) {
        for (const fn of listeners.get(type) || []) fn({ type, target: node });
      },
      queryAll(pred, out = []) {
        if (pred(node)) out.push(node);
        for (const c of children) c.queryAll(pred, out);
        return out;
      }
    };
    return node;
  };

  const head = makeNode("head");
  const byId = new Map();
  globalThis.document = {
    head,
    getElementById: (id) => byId.get(id) || null,
    createElement: (tag) => {
      const n = makeNode(tag);
      const origSet = n.setAttribute;
      Object.defineProperty(n, "id", {
        get: () => n.getAttribute("id") || "",
        set: (v) => { origSet.call(n, "id", v); byId.set(v, n); }
      });
      return n;
    },
    createElementNS: (_ns, tag) => makeNode(tag)
  };

  try {
    const container = makeNode("div");
    const graph = mountGrapher(container, { title: "Hooke Test", xLabel: "Load", yLabel: "Extension", xUnit: "N", yUnit: "cm" });

    // Print CSS style injected with dark fit-line stroke
    const printStyle = head.children.find((c) => c.tagName === "STYLE");
    assert.ok(printStyle, "grapher should inject print style");
    assert.match(printStyle.textContent, /\.graph-fit-line\s*\{[^}]*stroke:\s*#111/);

    const result = graph.render([
      { x: 1, y: 2, xError: 0.1, yError: 0.2, label: "T1" },
      { x: 1.05, y: 2.05, xError: 0.1, yError: 0.2, label: "T2" },
      { x: 3, y: 6, label: "T3" },
      { x: 4, y: 8, label: "T4" },
      { x: 5, y: 28, label: "VeryLongOutlierLabel" }
    ]);
    assert.ok(result.outliers.includes(4));

    const svg = graph.element.children[0];
    // T-caps for both xError and yError (2 bars each x 2 caps = 4 caps per dual-error point, 2 points = 8 caps)
    const xCaps = svg.queryAll((n) => (n.getAttribute("class") || "").includes("x-error-bar-cap"));
    const yCaps = svg.queryAll((n) => (n.getAttribute("class") || "").includes("y-error-bar-cap"));
    assert.equal(xCaps.length, 4);
    assert.equal(yCaps.length, 4);

    // Outlier halo ring present
    const rings = svg.queryAll((n) => (n.getAttribute("class") || "").includes("graph-outlier-ring"));
    assert.equal(rings.length, 1);

    // Fit path carries print-friendly class
    const fitLines = svg.queryAll((n) => (n.getAttribute("class") || "").includes("graph-fit-line"));
    assert.equal(fitLines.length, 1);

    // Nearby T1 and T2 labels do not share the exact same coordinates
    const labels = svg.queryAll((n) => (n.getAttribute("class") || "").includes("graph-point-label"));
    const t1 = labels.find((n) => n.textContent === "T1");
    const t2 = labels.find((n) => n.textContent === "T2");
    assert.ok(t1 && t2);
    assert.ok(t1.getAttribute("x") !== t2.getAttribute("x") || t1.getAttribute("y") !== t2.getAttribute("y"), "adjacent labels must separate");

    // Hovering rightmost outlier point opens edge-clamped tooltip strictly inside 720x360
    const dots = svg.queryAll((n) => (n.getAttribute("class") || "").includes("graph-point"));
    const tip = svg.queryAll((n) => n.getAttribute("data-graph-tooltip") === "true")[0];
    const tipBg = tip.children[0];
    assert.equal(tip.getAttribute("visibility"), "hidden");
    dots[4].dispatch("pointerenter");
    assert.equal(tip.getAttribute("visibility"), "visible");
    const tx = Number(tipBg.getAttribute("x"));
    const ty = Number(tipBg.getAttribute("y"));
    const tw = Number(tipBg.getAttribute("width"));
    const th = Number(tipBg.getAttribute("height"));
    assert.ok(tx >= 8 && tx + tw <= 712, `tooltip X out of bounds: ${tx} + ${tw}`);
    assert.ok(ty >= 8 && ty + th <= 352, `tooltip Y out of bounds: ${ty} + ${th}`);
    dots[4].dispatch("pointerleave");
    assert.equal(tip.getAttribute("visibility"), "hidden");

    // Single pointerleave listener cleaned up on destroy
    graph.destroy();
  } finally {
    globalThis.document = prevDocument;
  }
});

test("pdf_record uses display:none print isolation, class selectors, print-color-adjust, batch export, and fallback cleanup", async () => {
  const prevDocument = globalThis.document;
  const prevAddListener = globalThis.addEventListener;
  const prevRemoveListener = globalThis.removeEventListener;
  const prevPrint = globalThis.print;

  const makeNode = (tag) => {
    const attrs = new Map();
    const children = [];
    const node = {
      tagName: tag.toUpperCase(),
      children,
      parentNode: null,
      textContent: "",
      type: "",
      setAttribute(k, v) { attrs.set(k, String(v)); },
      getAttribute(k) { return attrs.get(k) ?? null; },
      append(...nodes) {
        for (const n of nodes) { n.parentNode = node; node.children.push(n); }
      },
      addEventListener() {},
      remove() {
        if (node.parentNode) {
          node.parentNode.children = node.parentNode.children.filter((c) => c !== node);
          node.parentNode = null;
        }
      },
      cloneNode() { return makeNode(tag); }
    };
    Object.defineProperty(node, "id", {
      get: () => attrs.get("id") || "",
      set: (v) => attrs.set("id", String(v))
    });
    Object.defineProperty(node, "className", {
      get: () => attrs.get("class") || "",
      set: (v) => attrs.set("class", String(v))
    });
    return node;
  };

  const head = makeNode("head");
  const body = makeNode("body");
  const listeners = new Map();
  let printCalls = 0;

  globalThis.document = {
    head,
    body,
    getElementById(id) {
      const find = (root) => {
        if (root.id === id) return root;
        for (const c of root.children) {
          const hit = find(c);
          if (hit) return hit;
        }
        return null;
      };
      return find(head) || find(body);
    },
    createElement: (tag) => makeNode(tag)
  };
  globalThis.addEventListener = (type, fn) => {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
  };
  globalThis.removeEventListener = (type, fn) => {
    listeners.get(type)?.delete(fn);
  };
  globalThis.print = () => { printCalls += 1; };

  try {
    installPrintStyles();
    const style = head.children.find((c) => c.id === "openschool-print-styles");
    assert.ok(style);
    assert.match(style.textContent, /body\s*>\s*:not\(#practical-record-print\)\s*\{\s*display:\s*none\s*!important;/);
    assert.doesNotMatch(style.textContent, /visibility:\s*hidden/);
    assert.doesNotMatch(style.textContent, /:nth-child\(|:first-child/);
    assert.match(style.textContent, /print-color-adjust:\s*exact/);
    assert.match(style.textContent, /\.graph-fit-line\s*\{[^}]*stroke:\s*#111/);
    assert.match(style.textContent, /\.graph-axis-line\s*\{[^}]*stroke:\s*#111/);
    assert.match(style.textContent, /\.graph-grid-line\s*\{[^}]*stroke:\s*#d0d5dd/);

    // afterprint cleans up immediately
    exportPracticalRecord({ title: "Lab A", student: "Riya" }, { cleanupTimeoutMs: 5000 });
    assert.equal(printCalls, 1);
    assert.ok(globalThis.document.getElementById("practical-record-print"));
    for (const fn of [...(listeners.get("afterprint") || [])]) fn();
    assert.equal(globalThis.document.getElementById("practical-record-print"), null);

    // Fallback timeout cleans up even if afterprint never fires
    exportBatchPracticalRecords(
      [
        { title: "Lab A", aim: "Aim A", observations: [{ Trial: 1, R: 10 }], columns: ["Trial", "R"] },
        { title: "Lab B", aim: "Aim B", observations: [{ Trial: 1, V: 5 }], columns: ["Trial", "V"] }
      ],
      { student: "Aarav", cleanupTimeoutMs: 25 }
    );
    assert.equal(printCalls, 2);
    const batchNode = globalThis.document.getElementById("practical-record-print");
    assert.ok(batchNode);
    const pages = batchNode.children.filter((c) => c.className === "record-page");
    assert.equal(pages.length, 2);
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(globalThis.document.getElementById("practical-record-print"), null);

    // Hardcoded student name removed from core/app.js
    const appSrc = fs.readFileSync(path.join(REPO_ROOT, "core", "app.js"), "utf8");
    assert.doesNotMatch(appSrc, /OpenSchool-online Student/);
  } finally {
    globalThis.document = prevDocument;
    globalThis.addEventListener = prevAddListener;
    globalThis.removeEventListener = prevRemoveListener;
    globalThis.print = prevPrint;
  }
});
