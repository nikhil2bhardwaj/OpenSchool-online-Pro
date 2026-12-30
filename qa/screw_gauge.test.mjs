import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-11-screw-gauge");

// ---- DOM mock (minimal) ----
if (typeof globalThis.document === "undefined") {
  function makeEl(tag) {
    const attrs = {};
    const children = [];
    const listeners = new Map();
    const el = {
      tagName: String(tag).toUpperCase(),
      style: { cssText: "" },
      dataset: {},
      classList: { add() {}, remove() {}, toggle() { return false; }, contains() { return false; } },
      _children: children,
      _listeners: listeners,
      namespaceURI: null,
      getAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; },
      setAttribute(name, value) { attrs[name] = String(value); },
      removeAttribute(name) { delete attrs[name]; },
      appendChild(child) { children.push(child); if (child) child.parentNode = el; return child; },
      append(...xs) { for (const x of xs.flat(Infinity)) { if (x === null || x === undefined) continue; if (typeof x === "string") this.appendChild({ nodeType: 3, textContent: x, parentNode: el }); else this.appendChild(x); } },
      replaceChildren(...xs) { children.length = 0; this.append(...xs); },
      remove() {},
      setPointerCapture() {},
      releasePointerCapture() {},
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const arr = listeners.get(type);
        if (!arr) return;
        const i = arr.indexOf(fn);
        if (i >= 0) arr.splice(i, 1);
      },
      focus() {},
      getBoundingClientRect() {
        let w = 960, h = 560;
        const tag = String(this.tagName || "").toLowerCase();
        if (tag === "circle") { const r = Number(this.getAttribute("r") || 0); if (r > 0) { w = r * 2; h = r * 2; } }
        else if (tag === "rect") { w = Number(this.getAttribute("width") || 44); h = Number(this.getAttribute("height") || 44); }
        else if (tag === "svg") { w = 960; h = 560; }
        else if (tag === "canvas") { w = 960; h = 560; }
        return { x: 0, y: 0, left: 0, top: 0, right: w, bottom: h, width: w, height: h };
      },
      clientWidth: 960,
      clientHeight: 560,
      width: 0,
      height: 0,
      getContext() {
        if (this._ctx) return this._ctx;
        const ctx = {
          fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, rect() {}, quadraticCurveTo() {}, stroke() {}, fill() {}, arc() {}, fillText() {}, strokeRect() {}, save() {}, restore() {}, translate() {}, scale() {}, closePath() {}, clip() {}, setLineDash() {}, ellipse() {}, getImageData() { const d = new Uint8ClampedArray(4); d[3] = 255; return { data: d }; },
          fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", globalAlpha: 1,
          _fills: [], _strokes: [], _arcs: [], _clipCalls: 0, _fillTextCalls: 0, _moveToCalls: [], _lineToCalls: [], _scaleCalls: [], _translateCalls: [], _fillRectCalls: [], _dashCalls: [],
        };
        Object.defineProperty(ctx, "fillStyle", { get() { return this._fill; }, set(v) { this._fill = v; this._fills.push(v); } });
        Object.defineProperty(ctx, "strokeStyle", { get() { return this._stroke; }, set(v) { this._stroke = v; this._strokes.push(v); } });
        const origClip = ctx.clip.bind(ctx);
        ctx.clip = () => { ctx._clipCalls += 1; origClip(); };
        const origFillText = ctx.fillText.bind(ctx);
        ctx.fillText = (...a) => { ctx._fillTextCalls += 1; origFillText(...a); };
        const origMoveTo = ctx.moveTo.bind(ctx);
        ctx.moveTo = (...a) => { ctx._moveToCalls.push(a); origMoveTo(...a); };
        const origLineTo = ctx.lineTo.bind(ctx);
        ctx.lineTo = (...a) => { ctx._lineToCalls.push(a); origLineTo(...a); };
        const origScale = ctx.scale.bind(ctx);
        ctx.scale = (...a) => { ctx._scaleCalls.push(a); origScale(...a); };
        const origTranslate = ctx.translate.bind(ctx);
        ctx.translate = (...a) => { ctx._translateCalls.push(a); origTranslate(...a); };
        const origFillRect = ctx.fillRect.bind(ctx);
        ctx.fillRect = (...a) => { ctx._fillRectCalls.push(a); origFillRect(...a); };
        const origSetLineDash = ctx.setLineDash.bind(ctx);
        ctx.setLineDash = (...a) => { ctx._dashCalls.push(a); origSetLineDash(...a); };
        this._ctx = ctx;
        return ctx;
      },
      toDataURL() { return "data:image/png;base64,AAAA"; },
      querySelector(sel) {
        const all = this.querySelectorAll(sel);
        return all.length ? all[0] : null;
      },
      querySelectorAll(sel) {
        const out = [];
        function walk(node) {
          for (const c of (node && node._children) || []) {
            if (c && typeof c === "object") {
              if (selectorMatch(c, sel)) out.push(c);
              walk(c);
            }
          }
        }
        walk(this);
        return out;
      },
      closest(sel) {
        let cur = this.parentNode;
        while (cur) {
          if (selectorMatch(cur, sel)) return cur;
          cur = cur.parentNode;
        }
        return null;
      },
      parentNode: null,
    };
    Object.defineProperty(el, "textContent", {
      configurable: true, enumerable: true,
      get() { return children.map((c) => (typeof c === "string" ? c : (c && c.textContent) || "")).join(""); },
      set(v) { children.length = 0; children.push(String(v)); }
    });
    Object.setPrototypeOf(el, (globalThis.Node || function(){}).prototype || Object.prototype);
    return el;
  }
  function selectorMatch(node, sel) {
    if (!node || typeof node !== "object") return false;
    const s = String(sel).trim();
    if (!s) return false;
    if (s.includes(",")) return s.split(",").some((part) => selectorMatch(node, part.trim()));
    const m = s.match(/^([a-zA-Z]+)?\s*\[([^\]=]+)(?:="([^"]*)")?\]$/);
    if (m) {
      const tag = m[1];
      const attr = m[2];
      const val = m[3];
      if (tag && String(node.tagName || "").toLowerCase() !== tag.toLowerCase()) return false;
      const actual = typeof node.getAttribute === "function" ? node.getAttribute(attr) : node[attr];
      if (val === undefined) return actual !== null && actual !== undefined;
      return String(actual) === val;
    }
    if (/^[a-zA-Z]+$/.test(s)) return String(node.tagName || "").toLowerCase() === s.toLowerCase();
    const am = s.match(/^\[([^\]=]+)(?:="([^"]*)")?\]$/);
    if (am) {
      const attr = am[1];
      const val = am[2];
      const actual = typeof node.getAttribute === "function" ? node.getAttribute(attr) : node[attr];
      if (val === undefined) return actual !== null && actual !== undefined;
      return String(actual) === val;
    }
    return false;
  }
  const head = { append() {}, appendChild() {} };
  globalThis.document = {
    _listeners: new Map(),
    createElement(tag) { return makeEl(tag); },
    createElementNS(ns, tag) { const el = makeEl(tag); el.namespaceURI = ns; return el; },
    createTextNode(t) { return { nodeType: 3, textContent: String(t) }; },
    head,
    documentElement: { style: {} },
    addEventListener() {},
    removeEventListener() {},
    hidden: false,
    querySelector() { return null; },
    querySelectorAll() { return []; },
  };
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.performance = { now: () => Date.now() };
  globalThis.__rafQueue = [];
  globalThis.requestAnimationFrame = (cb) => { const id = globalThis.__rafQueue.length + 1; globalThis.__rafQueue.push(cb); return id; };
  globalThis.cancelAnimationFrame = (id) => { globalThis.__rafCanceled = (globalThis.__rafCanceled || 0) + 1; };
  globalThis.ResizeObserver = class {
    constructor(cb) { this.cb = cb; this.disconnected = false; }
    observe() {}
    disconnect() { this.disconnected = true; globalThis.__roDisconnects = (globalThis.__roDisconnects || 0) + 1; }
  };
  globalThis.Node = function () {};
  globalThis.HTMLElement = function () {};
  globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => "token" });
}
if (typeof document !== "undefined" && !document.head) {
  document.head = { append() {}, appendChild() {} };
}
if (typeof globalThis.getComputedStyle !== "function") {
  globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => "token" });
}

// ---- helpers ----
function readSrc(p) { return fs.readFileSync(p, "utf8"); }

async function loadSim() {
  return await import("../labs/physics/phy-11-screw-gauge/sim.js");
}

function makeApi(state) {
  let s = state || {};
  return {
    getState: () => s,
    setState: (ns) => { s = ns; },
    dispatch: (a) => {
      if (a && a.type === "set" && a.key) s[a.key] = a.value;
      if (a && a.type === "toggle" && a.key) s[a.key] = s[a.key] ? 0 : 1;
      if (a && a.type === "resetFaults") { s.zeroCorrectionApplied = 1; s.ratchetUsed = 1; s.overtightened = 0; s.backlash = 0; s.backlashCompensated = 1; s.zeroErrorSignFlipped = 0; }
    },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
}

function freshState(overrides = {}) {
  return {
    pitchReading: 10,
    circularDivision: 32,
    zeroError: 0,
    zeroCorrectionApplied: 1,
    ratchetUsed: 1,
    overtightened: 0,
    backlash: 0,
    backlashCompensated: 1,
    zeroErrorSignFlipped: 0,
    ...overrides,
  };
}

function runRafFrame(ts) {
  const queue = globalThis.__rafQueue;
  if (!Array.isArray(queue) || !queue.length) return false;
  const cb = queue.shift();
  if (typeof cb !== "function") return false;
  cb(ts);
  return true;
}

function walkAll(node, out = []) {
  if (!node) return out;
  for (const child of node._children || []) {
    if (child && typeof child === "object") {
      out.push(child);
      walkAll(child, out);
    }
  }
  return out;
}

function findBench(container) {
  for (const svg of container.querySelectorAll("svg")) {
    if (svg.getAttribute("aria-label") === "Screw gauge 960 by 560 bench board") return svg;
  }
  return null;
}

function findHandle(container) {
  const handles = container.querySelectorAll('[data-interactive-handle]');
  return handles.length ? handles[0] : null;
}

function textNodes(root, predicate) {
  return walkAll(root).filter((el) => String(el.tagName || "").toUpperCase() === "TEXT" && predicate(el));
}

const COLOR_TOKEN_NAMES = {
  "--inst-ink": "darkslategray",
  "--accent-amber": "goldenrod",
  "--accent-fault": "crimson",
  "--inst-copper": "peru",
  "--inst-glass-stroke": "slategray",
  "--inst-glass-fill": "aliceblue",
};

async function withResolvedColors(fn) {
  const prev = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({
    getPropertyValue: (name) => (Object.prototype.hasOwnProperty.call(COLOR_TOKEN_NAMES, name) ? COLOR_TOKEN_NAMES[name] : ""),
  });
  try {
    return await fn();
  } finally {
    globalThis.getComputedStyle = prev;
  }
}

function mountWithFrame(mod, overrides = {}, frameTs = null) {
  globalThis.__rafQueue = [];
  const container = document.createElement("div");
  const state = freshState(overrides);
  const api = makeApi(state);
  const inst = mod.mount(container, api);
  const canvasEl = container.querySelector("canvas");
  const ctx = canvasEl ? canvasEl.getContext() : null;
  if (ctx) {
    ctx._fills.length = 0;
    ctx._strokes.length = 0;
    ctx._fillTextCalls = 0;
    ctx._moveToCalls.length = 0;
    ctx._lineToCalls.length = 0;
    ctx._fillRectCalls.length = 0;
    ctx._translateCalls.length = 0;
    ctx._scaleCalls.length = 0;
    ctx._dashCalls.length = 0;
    runRafFrame(frameTs ?? Date.now() + 100);
  }
  return { container, state, api, inst, canvasEl, ctx };
}

// ============ SIM TESTS ============
test("sim: initial state valid & immutable", async () => {
  const m = await loadSim();
  const st = m.createInitialState();
  assert.equal(st.pitchReading, 10);
  assert.equal(st.circularDivision, 32);
  const copy = { ...st };
  m.step(st, 0.016);
  assert.deepEqual(st, copy);
});

test("sim: zeroErrorSignFlipped distorts by 2*|ZE|", async () => {
  const m = await loadSim();
  const ze = 0.02;
  const base = m.createInitialState({ pitchReading: 5, circularDivision: 10, zeroError: ze, zeroCorrectionApplied: 1, zeroErrorSignFlipped: 0 });
  const flipped = m.createInitialState({ pitchReading: 5, circularDivision: 10, zeroError: ze, zeroCorrectionApplied: 1, zeroErrorSignFlipped: 1 });
  const d0 = m.evaluate(base);
  const d1 = m.evaluate(flipped);
  const diff = Math.abs(d1.correctedReadingMm - d0.correctedReadingMm);
  assert.ok(Math.abs(diff - 2 * Math.abs(ze)) < 1e-9, `diff ${diff}`);
});

test("sim: zeroError range accepts +/-0.05", async () => {
  const m = await loadSim();
  for (const v of [-0.05, 0.05]) {
    const s = m.createInitialState({ zeroError: v });
    assert.equal(s.zeroError, v);
    const s2 = m.step(m.createInitialState(), { type: "set", key: "zeroError", value: v });
    assert.equal(s2.zeroError, v);
  }
  // clamp outside
  const hi = m.step(m.createInitialState(), { type: "set", key: "zeroError", value: 0.1 });
  assert.equal(hi.zeroError, 0.05);
  const lo = m.step(m.createInitialState(), { type: "set", key: "zeroError", value: -0.1 });
  assert.equal(lo.zeroError, -0.05);
});

test("sim: uncorrected_zero_error declared===emitted", async () => {
  const m = await loadSim();
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const declared = new Set((spec.faults || []).map((f) => f.code));
  const scenarios = [
    m.createInitialState({ zeroError: 0.02, zeroCorrectionApplied: 0 }),
    m.createInitialState({ backlash: 1, backlashCompensated: 0 }),
    m.createInitialState({ ratchetUsed: 0, overtightened: 1 }),
    m.createInitialState({ zeroErrorSignFlipped: 1 }),
  ];
  for (const s of scenarios) {
    const emitted = m.evaluate(s).faults.map((f) => f.code);
    for (const c of emitted) assert.ok(declared.has(c), `undeclared ${c}`);
  }
  // uncorrected triggers
  assert.ok(m.evaluate(m.createInitialState({ zeroError: 0.02, zeroCorrectionApplied: 0 })).faults.some((f) => f.code === "uncorrected_zero_error"));
});

test("sim: computeScrewGaugeReading rollover", async () => {
  const m = await loadSim();
  const fn = m.computeScrewGaugeReading;
  assert.ok(typeof fn === "function");
  for (const obs of [0.499, 0.999, 1.999]) {
    const r = fn(obs, 0.5, 50);
    assert.equal(r.csr, 0, `csr for ${obs} = ${r.csr}`);
  }
});

test("sim: evaluate({}) zero-fault default", async () => {
  const m = await loadSim();
  const d = m.evaluate({});
  assert.equal((d.faults || []).length, 0);
  assert.equal(d.canLog, true);
});

test("sim: NUMBER_BOUNDS step quantization", async () => {
  const m = await loadSim();
  // zeroError step 0.01
  const s = m.step(m.createInitialState(), { type: "set", key: "zeroError", value: 0.023 });
  assert.equal(s.zeroError, 0.02);
});

test("sim: step(null) safe", async () => {
  const m = await loadSim();
  const next = m.step(null, { type: "set", key: "pitchReading", value: 4 });
  assert.ok(next && typeof next === "object");
});

test("sim: summarize(singleObj) safe", async () => {
  const m = await loadSim();
  const row = m.captureReading(m.createInitialState());
  const s = m.summarize(row);
  assert.ok(s && Array.isArray(s.items));
});

test("sim: summarize empty", async () => {
  const m = await loadSim();
  assert.deepEqual(m.summarize([]), { items: [], values: {} });
  assert.deepEqual(m.summarize(null), { items: [], values: {} });
  assert.deepEqual(m.summarize(undefined), { items: [], values: {} });
});

// ============ VIEW TESTS ============
// We'll use the global DOM mock instead
async function loadView() {
  const mod = await import("../labs/physics/phy-11-screw-gauge/view.js");
  return mod;
}

test("view: bench svg aria-label present", async () => {
  const mod = await loadView();
  const container = document.createElement("div");
  const api = makeApi({ pitchReading: 10, circularDivision: 32, zeroError: 0, zeroCorrectionApplied: 1, ratchetUsed: 1, overtightened: 0, backlash: 0, backlashCompensated: 1, zeroErrorSignFlipped: 0 });
  const inst = mod.mount(container, api);
  // find svg with aria-label
  const svgs = container.querySelectorAll("svg");
  let found = null;
  for (const s of svgs) {
    if (s.getAttribute("aria-label") === "Screw gauge 960 by 560 bench board") found = s;
  }
  assert.ok(found, "bench svg not found");
  assert.equal(found.getAttribute("viewBox"), "0 0 960 560");
  inst.destroy();
});

test("view: loupe r >= 110", async () => {
  const mod = await loadView();
  const container = document.createElement("div");
  const api = makeApi({ pitchReading: 10, circularDivision: 32, zeroError: 0, zeroCorrectionApplied: 1, ratchetUsed: 1, overtightened: 0, backlash: 0, backlashCompensated: 1, zeroErrorSignFlipped: 0 });
  const inst = mod.mount(container, api);
  const loupes = container.querySelectorAll('[data-loupe="true"]');
  assert.ok(loupes.length >= 1);
  const c = loupes[0].querySelector("circle");
  // find circle with r
  let rMax = 0;
  function walk(n) {
    if (!n) return;
    if (n.getAttribute && n.getAttribute("r")) {
      const r = Number(n.getAttribute("r"));
      if (r > rMax) rMax = r;
    }
    for (const c of (n._children || [])) walk(c);
  }
  walk(loupes[0]);
  assert.ok(rMax >= 110, `rMax ${rMax}`);
  inst.destroy();
});

test("view: handle keyboard single-fire", async () => {
  const mod = await loadView();
  const container = document.createElement("div");
  const state = { pitchReading: 10, circularDivision: 32, zeroError: 0, zeroCorrectionApplied: 1, ratchetUsed: 1, overtightened: 0, backlash: 0, backlashCompensated: 1, zeroErrorSignFlipped: 0 };
  const api = makeApi(state);
  const inst = mod.mount(container, api);
  // find handle
  const handles = container.querySelectorAll('[data-interactive-handle]');
  assert.ok(handles.length >= 1);
  const handle = handles[0];
  // dispatch keydown ArrowRight
  const ev = { key: "ArrowRight", preventDefault() {} };
  const listeners = handle._listeners.get("keydown");
  assert.ok(listeners && listeners.length === 1, `keydown listeners ${listeners ? listeners.length : 0}`);
  listeners[0](ev);
  assert.equal(state.circularDivision, 33);
  inst.destroy();
});

test("view: destroy drops listeners", async () => {
  const mod = await loadView();
  const container = document.createElement("div");
  const state = { pitchReading: 10, circularDivision: 32, zeroError: 0, zeroCorrectionApplied: 1, ratchetUsed: 1, overtightened: 0, backlash: 0, backlashCompensated: 1, zeroErrorSignFlipped: 0 };
  const api = makeApi(state);
  const inst = mod.mount(container, api);
  const handles = container.querySelectorAll('[data-interactive-handle]');
  const handle = handles[0];
  const before = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.ok(before > 0);
  inst.destroy();
  const after = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.equal(after, 0);
});

test("view: canvas clip > 0 and no fillText", async () => {
  const mod = await loadView();
  const container = document.createElement("div");
  const state = { pitchReading: 10, circularDivision: 32, zeroError: 0, zeroCorrectionApplied: 1, ratchetUsed: 1, overtightened: 0, backlash: 0, backlashCompensated: 1, zeroErrorSignFlipped: 0 };
  const api = makeApi(state);
  globalThis.__rafQueue = [];
  const inst = mod.mount(container, api);
  const canvases = container.querySelectorAll("canvas");
  assert.ok(canvases.length >= 1);
  const ctx = canvases[0].getContext();
  // trigger raf
  const raf = globalThis.__rafQueue;
  if (raf.length) { const cb = raf.shift(); cb(100); }
  if (raf.length) { const cb = raf.shift(); cb(600); }
  assert.ok(ctx._clipCalls > 0, `clipCalls ${ctx._clipCalls}`);
  assert.equal(ctx._fillTextCalls, 0);
  inst.destroy();
});

test("view: formula contains times p (DOM + primer)", async () => {
  const mod = await loadView();
  const container = document.createElement("div");
  const state = { pitchReading: 10, circularDivision: 32, zeroError: 0, zeroCorrectionApplied: 1, ratchetUsed: 1, overtightened: 0, backlash: 0, backlashCompensated: 1, zeroErrorSignFlipped: 0 };
  const api = makeApi(state);
  const inst = mod.mount(container, api);
  assert.ok((container.textContent || "").includes("× p"), "mounted DOM missing × p");
  inst.destroy();
  const pd = mod.primerDiagram();
  const svgText = (pd && (pd.outerHTML || pd.textContent)) || String(pd);
  assert.ok(svgText.includes("× p"), "primer missing × p");
});

test("view: content placeholders validated", async () => {
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const items = (content.viva_bank || content.viva || []);
  for (const v of items) {
    if (v.uses_student_readings) {
      assert.ok(/\{\{/.test(v.question || ""), "question missing placeholder");
      assert.ok(/\{\{/.test(v.model_answer || ""), "model_answer missing placeholder");
    }
  }
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
});

test("view: fault badge y >= 525", async () => {
  const mod = await loadView();
  const container = document.createElement("div");
  const state = { pitchReading: 10, circularDivision: 32, zeroError: 0, zeroCorrectionApplied: 1, ratchetUsed: 1, overtightened: 0, backlash: 0, backlashCompensated: 1, zeroErrorSignFlipped: 0 };
  const api = makeApi(state);
  const inst = mod.mount(container, api);
  const svgs = container.querySelectorAll("svg");
  let bench = null;
  for (const s of svgs) if (s.getAttribute("aria-label") === "Screw gauge 960 by 560 bench board") bench = s;
  // find text with y 542
  let found = false;
  function walk(n) {
    if (!n) return;
    if (n.getAttribute && n.getAttribute("y") === "542") found = true;
    for (const c of (n._children || [])) walk(c);
  }
  walk(bench);
  assert.ok(found);
  inst.destroy();
});

test("view: bench labels left of loupe rim 705", async () => {
  const mod = await loadView();
  const container = document.createElement("div");
  const state = { pitchReading: 10, circularDivision: 32, zeroError: 0, zeroCorrectionApplied: 1, ratchetUsed: 1, overtightened: 0, backlash: 0, backlashCompensated: 1, zeroErrorSignFlipped: 0 };
  const api = makeApi(state);
  const inst = mod.mount(container, api);
  const svgs = container.querySelectorAll("svg");
  let bench = null;
  for (const s of svgs) if (s.getAttribute("aria-label") === "Screw gauge 960 by 560 bench board") bench = s;
  // all text x <= 705 (rough)
  let ok = true;
  function walk(n, inLoupe) {
    if (!n) return;
    if (n.getAttribute && n.getAttribute("data-loupe") === "true") inLoupe = true;
    if (!inLoupe && n.getAttribute && n.getAttribute("x")) {
      const x = Number(n.getAttribute("x"));
      if (Number.isFinite(x) && x > 705) ok = false;
    }
    for (const c of (n._children || [])) walk(c, inLoupe);
  }
  walk(bench, false);
  assert.ok(ok, "label beyond loupe rim");
  inst.destroy();
});

test("view: canvas color setters resolve via CSS vars (no raw hex/rgba/var/token)", async () => {
  const mod = await loadView();
  const scenarios = [
    freshState(),
    freshState({ zeroError: 0.02, zeroCorrectionApplied: 0 }),
    freshState({ zeroError: -0.03, zeroErrorSignFlipped: 1 }),
    freshState({ ratchetUsed: 0, overtightened: 1 }),
    freshState({ backlash: 1, backlashCompensated: 0, pitchReading: 20 }),
  ];
  const seen = await withResolvedColors(async () => {
    const values = [];
    for (const scenario of scenarios) {
      const { inst, ctx } = mountWithFrame(mod, scenario);
      assert.ok(ctx, "canvas context missing");
      assert.equal(ctx._fillTextCalls, 0);
      values.push(...ctx._fills, ...ctx._strokes);
      inst.destroy();
    }
    return values;
  });
  assert.ok(seen.length > 0, "no canvas style assignments recorded");
  const allowed = new Set(Object.values(COLOR_TOKEN_NAMES));
  for (const value of seen) {
    assert.equal(typeof value, "string");
    assert.notEqual(value.trim(), "", "empty canvas style assignment");
    assert.ok(!/^#|rgba?\(|^var\(--|^token$/i.test(value), `raw or unresolved canvas color: ${value}`);
    assert.ok(allowed.has(value), `unexpected unresolved color ${value}`);
  }
});

test("view: canvas rAF animation changes moveTo/lineTo coordinates across frames", async () => {
  const mod = await loadView();
  globalThis.__rafQueue = [];
  const container = document.createElement("div");
  const api = makeApi(freshState());
  const inst = mod.mount(container, api);
  const canvasEl = container.querySelector("canvas");
  assert.ok(canvasEl, "canvas missing");
  const ctx = canvasEl.getContext();
  ctx._moveToCalls.length = 0;
  ctx._lineToCalls.length = 0;
  const t0 = Date.now();
  assert.ok(runRafFrame(t0 + 100), "first rAF frame missing");
  const movesA = ctx._moveToCalls.map((a) => a.slice());
  const linesA = ctx._lineToCalls.map((a) => a.slice());
  ctx._moveToCalls.length = 0;
  ctx._lineToCalls.length = 0;
  assert.ok(runRafFrame(t0 + 600), "second rAF frame missing");
  const movesB = ctx._moveToCalls.map((a) => a.slice());
  const linesB = ctx._lineToCalls.map((a) => a.slice());
  assert.ok(movesA.length > 0 && linesA.length > 0, "no moveTo/lineTo recorded");
  assert.equal(movesA.length, movesB.length);
  assert.equal(linesA.length, linesB.length);
  let maxDiff = 0;
  for (let i = 0; i < movesA.length; i++) {
    for (let j = 0; j < 2; j++) {
      maxDiff = Math.max(maxDiff, Math.abs((movesA[i][j] || 0) - (movesB[i][j] || 0)));
    }
  }
  for (let i = 0; i < linesA.length; i++) {
    for (let j = 0; j < 2; j++) {
      maxDiff = Math.max(maxDiff, Math.abs((linesA[i][j] || 0) - (linesB[i][j] || 0)));
    }
  }
  assert.ok(maxDiff > 0.05, `expected animated coordinate shift, got ${maxDiff}`);
  inst.destroy();
});

test("view: canvas runtime non-16:9 scaling uses xMidYMid meet transform", async () => {
  const mod = await loadView();
  globalThis.__rafQueue = [];
  const container = document.createElement("div");
  const api = makeApi(freshState());
  const inst = mod.mount(container, api);
  const canvasEl = container.querySelector("canvas");
  assert.ok(canvasEl, "canvas missing");
  const ctx = canvasEl.getContext();
  canvasEl.clientWidth = 1000;
  canvasEl.clientHeight = 400;
  ctx._scaleCalls.length = 0;
  ctx._translateCalls.length = 0;
  assert.ok(runRafFrame(Date.now() + 100), "rAF frame missing");
  const expectedScale = Math.min(1000 / 960, 400 / 560);
  const expectedOx = (1000 - 960 * expectedScale) / 2;
  const expectedOy = (400 - 560 * expectedScale) / 2;
  assert.ok(ctx._scaleCalls.length >= 1, "scale not called");
  const lastScale = ctx._scaleCalls[ctx._scaleCalls.length - 1];
  assert.ok(Math.abs(lastScale[0] - expectedScale) < 1e-6 && Math.abs(lastScale[1] - expectedScale) < 1e-6, `scale ${lastScale}`);
  assert.ok(ctx._translateCalls.length >= 1, "translate not called");
  const lastTranslate = ctx._translateCalls[ctx._translateCalls.length - 1];
  assert.ok(Math.abs(lastTranslate[0] - expectedOx) < 1e-6, `translate x ${lastTranslate[0]} vs ${expectedOx}`);
  assert.ok(Math.abs(lastTranslate[1] - expectedOy) < 1e-6, `translate y ${lastTranslate[1]} vs ${expectedOy}`);
  assert.ok(Math.abs(expectedOx - 157.142857) < 0.01);
  assert.equal(canvasEl.width, 1000);
  assert.equal(canvasEl.height, 400);
  inst.destroy();
});

test("view: per-fault canvas overlays gate on active fault codes", async () => {
  const mod = await loadView();
  const hasCall = (calls, target) => calls.some((c) => c.length >= 2 && Math.abs(c[0] - target[0]) < 1e-6 && Math.abs(c[1] - target[1]) < 1e-6);

  const clean = mountWithFrame(mod, {}, Date.now() + 100);
  assert.equal(clean.ctx._fillRectCalls.length, 0, "clean frame should draw no fault fillRect");
  assert.ok(!hasCall(clean.ctx._moveToCalls, [300, 220]), "clean frame drew uncorrected-zero-error cue");
  assert.ok(!hasCall(clean.ctx._moveToCalls, [360, 230]), "clean frame drew sign-flip cue");
  clean.inst.destroy();

  const uncorrected = mountWithFrame(mod, { zeroError: 0.02, zeroCorrectionApplied: 0 }, Date.now() + 100);
  assert.ok(hasCall(uncorrected.ctx._moveToCalls, [300, 220]), "uncorrected cue missing");
  assert.ok(hasCall(uncorrected.ctx._lineToCalls, [300, 260]), "uncorrected line missing");
  assert.equal(uncorrected.ctx._fillRectCalls.length, 0);
  assert.ok(!hasCall(uncorrected.ctx._moveToCalls, [360, 230]));
  uncorrected.inst.destroy();

  const flipped = mountWithFrame(mod, { zeroError: 0.02, zeroErrorSignFlipped: 1 }, Date.now() + 100);
  assert.ok(hasCall(flipped.ctx._moveToCalls, [360, 230]), "sign-flip cue missing");
  assert.ok(hasCall(flipped.ctx._lineToCalls, [400, 230]), "sign-flip line missing");
  assert.equal(flipped.ctx._fillRectCalls.length, 0);
  assert.ok(!hasCall(flipped.ctx._moveToCalls, [300, 220]));
  flipped.inst.destroy();

  const overtight10 = mountWithFrame(mod, { ratchetUsed: 0, overtightened: 1, pitchReading: 10 }, Date.now() + 100);
  const rects10 = overtight10.ctx._fillRectCalls.filter((c) => c.length >= 4 && c[0] === 602 && c[1] === 172 && c[2] === 56 && c[3] === 136);
  assert.ok(rects10.length >= 1, "overtightened highlight missing at ratchet base X");
  assert.ok(!hasCall(overtight10.ctx._moveToCalls, [300, 220]));
  overtight10.inst.destroy();

  const overtight20 = mountWithFrame(mod, { ratchetUsed: 0, overtightened: 1, pitchReading: 20 }, Date.now() + 100);
  const rects20 = overtight20.ctx._fillRectCalls.filter((c) => c.length >= 4 && c[0] === 632 && c[1] === 172 && c[2] === 56 && c[3] === 136);
  assert.ok(rects20.length >= 1, "overtightened highlight did not track ratchet at PSR 20");
  overtight20.inst.destroy();
});

test("view: loupe readout and centered CSR tick shift from 32 to 40", async () => {
  const mod = await loadView();
  globalThis.__rafQueue = [];
  const container = document.createElement("div");
  const state = freshState({ circularDivision: 32 });
  const api = makeApi(state);
  const inst = mod.mount(container, api);
  const loupe = container.querySelector('[data-loupe="true"]');
  assert.ok(loupe, "loupe missing");
  assert.equal(loupe.getAttribute("data-loupe-value"), "5.320");
  const centeredLabel = () => textNodes(loupe, (el) => el.getAttribute("x") === "842" && el.getAttribute("y") === "163")[0];
  assert.ok(centeredLabel(), "centered CSR numeral missing");
  assert.equal(centeredLabel().textContent, "32");
  state.circularDivision = 40;
  inst.render(state);
  assert.equal(loupe.getAttribute("data-loupe-value"), "5.400");
  assert.equal(centeredLabel().textContent, "40");
  inst.destroy();
});

test("view: lockstep axial motion, loupe clearance and monotonic specimen width", async () => {
  const mod = await loadView();
  globalThis.__rafQueue = [];
  const container = document.createElement("div");
  const state = freshState({ pitchReading: 10, circularDivision: 32 });
  const api = makeApi(state);
  const inst = mod.mount(container, api);
  const bench = findBench(container);
  assert.ok(bench, "bench missing");
  const all = walkAll(bench);
  const thimble = all.find((el) => String(el.tagName).toUpperCase() === "RECT" && el.getAttribute("width") === "120" && el.getAttribute("height") === "220");
  const ratchet = all.find((el) => String(el.tagName).toUpperCase() === "RECT" && el.getAttribute("width") === "60" && el.getAttribute("height") === "140");
  const specimen = all.find((el) => String(el.tagName).toUpperCase() === "RECT" && el.getAttribute("fill") === "var(--inst-copper)");
  const circGroup = all.find((el) => String(el.tagName).toUpperCase() === "G" && (el._children || []).length === 50 && el._children.every((c) => String(c.tagName).toUpperCase() === "LINE"));
  const handle = findHandle(container);
  assert.ok(thimble && ratchet && specimen && circGroup && handle, "apparatus parts missing");

  const parseTranslate = (el) => {
    const m = /translate\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/.exec(el.getAttribute("transform") || "");
    return m ? [Number(m[1]), Number(m[2])] : null;
  };

  // Default PSR 10
  assert.equal(thimble.getAttribute("x"), "480");
  assert.equal(ratchet.getAttribute("x"), "600");
  assert.equal(circGroup.getAttribute("transform"), "translate(0 0)");
  const h10 = parseTranslate(handle);
  assert.deepEqual(h10, [560, 273]);
  assert.equal(specimen.getAttribute("width"), "70");
  const anchor10 = Number(specimen.getAttribute("x")) + Number(specimen.getAttribute("width"));
  assert.equal(anchor10, 180);

  // PSR 8 -> dx = -6
  state.pitchReading = 8;
  inst.render(state);
  assert.equal(Number(thimble.getAttribute("x")), 474);
  assert.equal(Number(ratchet.getAttribute("x")), 594);
  assert.equal(circGroup.getAttribute("transform"), "translate(-6 0)");
  const h8 = parseTranslate(handle);
  assert.deepEqual(h8, [554, 273]);
  assert.equal(h8[0] - h10[0], -6);
  assert.equal(specimen.getAttribute("width"), "64");
  assert.equal(Number(specimen.getAttribute("x")) + Number(specimen.getAttribute("width")), 180);

  // PSR 20 -> dx = +30; ratchet right edge must stay clear of loupe rim (<= 695)
  state.pitchReading = 20;
  inst.render(state);
  const th20 = Number(thimble.getAttribute("x"));
  const ra20 = Number(ratchet.getAttribute("x"));
  assert.equal(th20, 510);
  assert.equal(ra20, 630);
  assert.ok(ra20 + 60 <= 695, `ratchet right edge ${ra20 + 60}`);
  assert.ok(ra20 + 60 <= 700, "ratchet overlaps loupe rim");
  assert.equal(ra20 - 600, 30);
  assert.equal(th20 - 480, 30);
  assert.equal(circGroup.getAttribute("transform"), "translate(30 0)");
  const h20 = parseTranslate(handle);
  assert.deepEqual(h20, [590, 273]);
  assert.equal(h20[0] - h10[0], 30);
  assert.equal(specimen.getAttribute("width"), "100");
  assert.equal(Number(specimen.getAttribute("x")) + Number(specimen.getAttribute("width")), 180);
  assert.ok(64 < 70 && 70 < 100, "specimen width not monotonic with pitchReading");
  inst.destroy();
});

test("view: PSR numerals legible inside cream barrel and loupe hairline stops before numeral", async () => {
  const mod = await loadView();
  const { container, inst } = mountWithFrame(mod, {}, Date.now() + 100);
  const bench = findBench(container);
  assert.ok(bench, "bench missing");
  const barrel = walkAll(bench).find((el) => String(el.tagName).toUpperCase() === "RECT" && el.getAttribute("x") === "180" && el.getAttribute("width") === "360" && el.getAttribute("height") === "180");
  assert.ok(barrel, "barrel missing");
  const barrelTop = Number(barrel.getAttribute("y"));
  const barrelBottom = barrelTop + Number(barrel.getAttribute("height"));
  const psrLabels = textNodes(bench, (el) => el.getAttribute("y") === "194" && el.getAttribute("font-size") === "9");
  assert.equal(psrLabels.length, 11, `expected 11 PSR numerals, got ${psrLabels.length}`);
  assert.deepEqual(psrLabels.map((el) => el.textContent), ["0", "2", "4", "6", "8", "10", "12", "14", "16", "18", "20"]);
  for (const lbl of psrLabels) {
    assert.equal(lbl.getAttribute("fill"), "var(--inst-ink)");
    assert.ok(Number(lbl.getAttribute("y")) > 180 && Number(lbl.getAttribute("y")) < barrelBottom, "PSR numeral outside barrel face");
    assert.ok(Number(lbl.getAttribute("x")) > 180 && Number(lbl.getAttribute("x")) < 480, "PSR numeral outside barrel width");
  }
  const loupe = container.querySelector('[data-loupe="true"]');
  assert.ok(loupe, "loupe missing");
  const hairline = walkAll(loupe).find((el) => String(el.tagName).toUpperCase() === "LINE" && el.getAttribute("stroke") === "var(--accent-fault)" && el.getAttribute("y1") === "160" && el.getAttribute("y2") === "160");
  assert.ok(hairline, "loupe hairline missing");
  const x2 = Number(hairline.getAttribute("x2"));
  assert.equal(x2, 838);
  assert.equal(barrelTop, 150);
  const numeralX = Number(textNodes(loupe, (el) => el.getAttribute("y") === "163")[0].getAttribute("x"));
  assert.ok(x2 < numeralX, `hairline x2 ${x2} should stop before numeral x ${numeralX}`);
  inst.destroy();
});

test("view: pointer drag guard ignores hover and updates CSR only while dragging", async () => {
  const mod = await loadView();
  globalThis.__rafQueue = [];
  const container = document.createElement("div");
  const state = freshState({ circularDivision: 32 });
  const api = makeApi(state);
  const inst = mod.mount(container, api);
  const handle = findHandle(container);
  assert.ok(handle, "handle missing");
  const moves = handle._listeners.get("pointermove") || [];
  const downs = handle._listeners.get("pointerdown") || [];
  const ups = handle._listeners.get("pointerup") || [];
  assert.equal(moves.length, 1);
  assert.equal(downs.length, 1);
  assert.equal(ups.length, 1);
  const makeEvent = (clientY, pointerId) => ({ clientY, pointerId, currentTarget: handle, preventDefault() {} });
  moves[0](makeEvent(165, 1));
  assert.equal(state.circularDivision, 32, "hover without pointerdown mutated circularDivision");
  downs[0](makeEvent(165, 1));
  moves[0](makeEvent(165, 1));
  assert.equal(state.circularDivision, 5, "drag did not map Y to CSR 5");
  ups[0](makeEvent(165, 1));
  moves[0](makeEvent(265, 1));
  assert.equal(state.circularDivision, 5, "move after pointerup mutated circularDivision");
  inst.destroy();
});

test("view: destroy removes listeners, disconnects ResizeObserver and cancels rAF", async () => {
  const mod = await loadView();
  const roBefore = globalThis.__roDisconnects || 0;
  const rafBefore = globalThis.__rafCanceled || 0;
  globalThis.__rafQueue = [];
  const container = document.createElement("div");
  const api = makeApi(freshState());
  const inst = mod.mount(container, api);
  const handle = findHandle(container);
  assert.ok(handle, "handle missing");
  const eventTypes = ["pointerdown", "pointermove", "pointerup", "pointercancel", "keydown"];
  for (const type of eventTypes) {
    assert.ok((handle._listeners.get(type) || []).length >= 1, `missing ${type} listener before destroy`);
  }
  assert.ok(globalThis.__rafQueue.length >= 1, "rAF not scheduled before destroy");
  inst.destroy();
  for (const type of eventTypes) {
    assert.equal((handle._listeners.get(type) || []).length, 0, `listener ${type} survived destroy`);
  }
  assert.ok((globalThis.__roDisconnects || 0) > roBefore, "ResizeObserver not disconnected");
  assert.ok((globalThis.__rafCanceled || 0) > rafBefore, "rAF not canceled");
});

test("view: real content.json placeholders match core/app.js resolver and sim keys", async () => {
  const appPath = path.join(ROOT, "core", "app.js");
  const appSource = fs.readFileSync(appPath, "utf8");
  const match = appSource.match(/function resolvePlaceholders[\s\S]*?\.replace\(\s*(\/[^/]+\/[gimsuy]*)/);
  assert.ok(match, "resolvePlaceholders regex not found in core/app.js");
  const resolverRegex = new Function(`return ${match[1]}`)();
  const singleRe = new RegExp(`^${resolverRegex.source}$`);

  const sim = await loadSim();
  const initState = sim.createInitialState();
  const sampleRow = sim.captureReading(initState) || {};
  const sampleEval = sim.evaluate(initState) || {};
  const sampleSummary = (sim.summarize([sampleRow, sampleRow]) || {}).values || {};
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const obsKeys = new Set((spec.observation_table?.columns || []).map((c) => c.key));
  const outputKeys = new Set((spec.outputs || []).map((o) => o.key));
  const validKeys = {
    latest: new Set([...Object.keys(sampleRow), ...Object.keys(sampleEval), ...obsKeys]),
    result: new Set([...Object.keys(sampleSummary), ...Object.keys(sampleEval), ...outputKeys]),
    mean: new Set([...Object.keys(sampleRow), ...obsKeys]),
  };

  const tokens = [];
  (function collect(node) {
    if (typeof node === "string") {
      const found = node.match(/\{\{[^{}]*\}\}/g) || [];
      tokens.push(...found);
    } else if (Array.isArray(node)) {
      node.forEach(collect);
    } else if (node && typeof node === "object") {
      Object.values(node).forEach(collect);
    }
  })(content);

  assert.ok(tokens.length >= 5, `expected content placeholders, found ${tokens.length}`);
  for (const token of tokens) {
    const m = token.match(singleRe);
    assert.ok(m, `invalid placeholder syntax ${token}`);
    const scope = m[1];
    const key = m[2];
    assert.ok(Object.prototype.hasOwnProperty.call(validKeys, scope), `invalid placeholder scope ${scope}`);
    assert.ok(validKeys[scope].has(key), `unknown placeholder key ${scope}.${key}`);
  }
  for (const item of content.viva_bank || []) {
    if (!item.uses_student_readings) continue;
    const qTokens = String(item.question || "").match(/\{\{[^{}]*\}\}/g) || [];
    const aTokens = String(item.model_answer || "").match(/\{\{[^{}]*\}\}/g) || [];
    assert.ok(qTokens.length > 0, `${item.id} question missing placeholder`);
    assert.ok(aTokens.length > 0, `${item.id} model_answer missing placeholder`);
  }
});