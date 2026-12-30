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
          _fills: [], _strokes: [], _arcs: [], _clipCalls: 0, _fillTextCalls: 0, _moveToCalls: [], _lineToCalls: [], _scaleCalls: [],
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