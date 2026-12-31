import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-12-wire-resistivity");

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
        const tagName = String(this.tagName || "").toLowerCase();
        if (tagName === "circle") { const r = Number(this.getAttribute("r") || 0); if (r > 0) { w = r * 2; h = r * 2; } }
        else if (tagName === "rect") { w = Number(this.getAttribute("width") || 44); h = Number(this.getAttribute("height") || 44); }
        else if (tagName === "svg") { w = 960; h = 560; }
        else if (tagName === "canvas") { w = this.clientWidth || 960; h = this.clientHeight || 560; }
        return { x: 0, y: 0, left: 0, top: 0, right: w, bottom: h, width: w, height: h };
      },
      clientWidth: 960,
      clientHeight: 560,
      width: 0,
      height: 0,
      getContext() {
        if (this._ctx) return this._ctx;
        const ctx = {
          fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, rect() {}, quadraticCurveTo() {}, stroke() {}, fill() {}, arc() {}, fillText() {}, strokeRect() {}, save() {}, restore() {}, translate() {}, scale() {}, closePath() {}, clip() {}, setLineDash() {}, ellipse() {}, createRadialGradient() { const g = { addColorStop() {} }; return g; }, getImageData() { const d = new Uint8ClampedArray(4); d[3] = 255; return { data: d }; },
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
        const origArc = ctx.arc.bind(ctx);
        ctx.arc = (...a) => { ctx._arcs.push(a); origArc(...a); };
        const origScale = ctx.scale.bind(ctx);
        ctx.scale = (...a) => { ctx._scaleCalls.push(a); origScale(...a); };
        const origTranslate = ctx.translate.bind(ctx);
        ctx.translate = (...a) => { ctx._translateCalls.push(a); origTranslate(...a); };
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
    Object.setPrototypeOf(el, (globalThis.Node || function () {}).prototype || Object.prototype);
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
  globalThis.__rafCanceled = 0;
  globalThis.__roDisconnects = 0;
  globalThis.requestAnimationFrame = (cb) => { const id = globalThis.__rafQueue.length + 1; globalThis.__rafQueue.push(cb); return id; };
  globalThis.cancelAnimationFrame = () => { globalThis.__rafCanceled += 1; };
  globalThis.ResizeObserver = class {
    constructor(cb) { this.cb = cb; this.disconnected = false; }
    observe() {}
    disconnect() { this.disconnected = true; globalThis.__roDisconnects += 1; }
  };
  globalThis.Node = function () {};
  globalThis.HTMLElement = function () {};
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "token" });
}
if (typeof document !== "undefined" && !document.head) {
  document.head = { append() {}, appendChild() {} };
}

const STATE = {
  supplyVoltageV: 6,
  rheostatOhm: 10,
  wireLengthM: 1.0,
  pitchReading: 1,
  circularDivision: 0,
  zeroErrorMm: 0,
  materialIndex: 0,
  ammeterRangeIndex: 1,
  keyClosed: 1,
  excessiveHeating: 0,
  tSec: 0
};

function makeApi(state) {
  let s = state || { ...STATE };
  return {
    getState: () => s,
    setState: (ns) => { s = ns; },
    dispatch: (a) => {
      if (a && a.type === "set" && a.key) s[a.key] = a.value;
      if (a && a.type === "toggle" && a.key) s[a.key] = s[a.key] ? 0 : 1;
      if (a && a.type === "resetFaults") {
        s.keyClosed = 1; s.excessiveHeating = 0; s.ammeterRangeIndex = 1;
      }
    },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
}

function runRafFrame(ts) {
  const queue = globalThis.__rafQueue;
  const batch = queue.splice(0, queue.length);
  for (const cb of batch) { try { cb(ts); } catch (_) { /* frame errors surface in assertions */ } }
}

function findBench(container) {
  for (const svg of container.querySelectorAll("svg")) {
    if (svg.getAttribute("aria-label") === "Wire resistivity 960 by 560 bench board") return svg;
  }
  return null;
}

function findHandle(container) {
  const handles = container.querySelectorAll("[data-interactive-handle]");
  return handles.length ? handles[0] : null;
}

function findLoupe(container) {
  const loupes = container.querySelectorAll("[data-loupe]");
  return loupes.length ? loupes[0] : null;
}

function collectText(node, out = []) {
  if (!node) return out;
  if (typeof node === "string") { out.push(node); return out; }
  if (node.nodeType === 3 && typeof node.textContent === "string") { out.push(node.textContent); return out; }
  for (const c of (node._children || [])) collectText(c, out);
  return out;
}

const COLOR_TOKEN_NAMES = {
  "--accent-primary": "darkcyan",
  "--accent-amber": "goldenrod",
  "--accent-fault": "crimson"
};

async function withResolvedColors(fn) {
  const prev = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({
    getPropertyValue: (name) => (Object.prototype.hasOwnProperty.call(COLOR_TOKEN_NAMES, name) ? COLOR_TOKEN_NAMES[name] : "")
  });
  try {
    return await fn();
  } finally {
    globalThis.getComputedStyle = prev;
  }
}

async function mountFresh(overrides = {}) {
  globalThis.__rafQueue = [];
  const mod = await import("../labs/physics/phy-12-wire-resistivity/view.js");
  const state = { ...STATE, ...overrides };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  return { mod, state, api, container, view };
}

// ---- Canvas: clip, no fillText, color spy, rAF diff, 1000x400 scaling ----
test("view: canvas draws clipped frames with no fillText and current dots", async () => {
  const { container, view } = await mountFresh();
  const canvas = container.querySelector("canvas");
  const ctx = canvas.getContext();
  ctx._clipCalls = 0;
  ctx._fillTextCalls = 0;
  runRafFrame(1000);
  runRafFrame(1500);
  assert.ok(ctx._clipCalls >= 2, "clip must wrap each frame");
  assert.equal(ctx._fillTextCalls, 0, "no ctx.fillText allowed");
  assert.ok(ctx._arcs.length > 0, "current dots must be drawn");
  view.destroy();
});

test("view: canvas colors resolve through getCssVar (no raw hex/rgba/var()", async () => {
  await withResolvedColors(async () => {
    const { container, view } = await mountFresh({ excessiveHeating: 1 });
    const canvas = container.querySelector("canvas");
    const ctx = canvas.getContext();
    ctx._fills.length = 0;
    ctx._strokes.length = 0;
    runRafFrame(2000);
    const seen = [...ctx._fills, ...ctx._strokes];
    assert.ok(seen.length > 0, "expected canvas paint operations");
    for (const v of seen) {
      const s = String(v);
      assert.ok(!s.includes("var("), `color contains var(: ${s}`);
      assert.ok(s !== "", "empty color assigned");
      assert.ok(!s.startsWith("#"), `raw hex color: ${s}`);
      assert.ok(!s.includes("rgba("), `raw rgba color: ${s}`);
      assert.ok(!s.includes("rgb("), `raw rgb color: ${s}`);
      assert.ok(!s.includes("hsl("), `raw hsl color: ${s}`);
    }
    view.destroy();
  });
});

test("view: canvas rAF animation advances dots across frames", async () => {
  const { container, view } = await mountFresh({ supplyVoltageV: 9, rheostatOhm: 10 });
  const canvas = container.querySelector("canvas");
  const ctx = canvas.getContext();
  ctx._arcs.length = 0;
  const t0 = performance.now();
  runRafFrame(t0 + 100);
  const frameA = ctx._arcs.map((a) => a.slice());
  ctx._arcs.length = 0;
  runRafFrame(t0 + 600);
  const frameB = ctx._arcs.map((a) => a.slice());
  assert.ok(frameA.length > 0 && frameB.length > 0, "dots must be drawn on both frames");
  const key = (a) => a.slice(0, 2).map((n) => Math.round(n * 10) / 10).join(",");
  const setA = new Set(frameA.map(key));
  const shifted = frameB.some((a) => !setA.has(key(a)));
  assert.ok(shifted, "dot positions must advance between rAF frames (speed scales with I)");
  view.destroy();
});

test("view: canvas math holds at non-16:9 host size (1000 x 400)", async () => {
  const { container, view } = await mountFresh();
  const canvas = container.querySelector("canvas");
  canvas.clientWidth = 1000;
  canvas.clientHeight = 400;
  const ctx = canvas.getContext();
  ctx._scaleCalls.length = 0;
  ctx._translateCalls.length = 0;
  view.resize();
  const s = ctx._scaleCalls[ctx._scaleCalls.length - 1];
  const t = ctx._translateCalls[ctx._translateCalls.length - 1];
  assert.equal(s.length, 2);
  assert.ok(Math.abs(s[0] - s[1]) < 1e-12, `uniform scale expected, got ${s}`);
  assert.ok(Math.abs(s[0] - Math.min(1000 / 960, 400 / 560)) < 1e-9, `scale must be min(w/960, h/560), got ${s[0]}`);
  assert.ok(Math.abs(t[1]) < 1e-9, `letterbox offset oy must be 0, got ${t[1]}`);
  assert.ok(t[0] > 0, `centered ox must be positive at 1000x400, got ${t[0]}`);
  view.destroy();
});

test("view: canvas fault overlays are gated per active fault", async () => {
  // clean frame: no fault cues at all
  const clean = await mountFresh();
  const cleanCanvas = clean.container.querySelector("canvas");
  const cleanCtx = cleanCanvas.getContext();
  cleanCtx._moveToCalls.length = 0;
  cleanCtx._dashCalls.length = 0;
  runRafFrame(3000);
  assert.equal(cleanCtx._moveToCalls.length, 0, "clean frame draws no fault cues");
  assert.equal(cleanCtx._dashCalls.length, 0, "clean frame draws no dashed rings");
  clean.view.destroy();

  // specimen overheating: shimmer strokes appear
  const heat = await mountFresh({ excessiveHeating: 1 });
  const heatCanvas = heat.container.querySelector("canvas");
  const heatCtx = heatCanvas.getContext();
  heatCtx._moveToCalls.length = 0;
  runRafFrame(4000);
  assert.ok(heatCtx._moveToCalls.length > 0, "heating fault must draw shimmer strokes");
  heat.view.destroy();

  // ammeter pegged: jagged arc rays appear (I = 3.5/5.6 = 0.625 A > 0.5 tap, P = 2.2 W < 4 W)
  const pegged = await mountFresh({ supplyVoltageV: 3.5, ammeterRangeIndex: 0, rheostatOhm: 0 });
  const peggedCanvas = pegged.container.querySelector("canvas");
  const peggedCtx = peggedCanvas.getContext();
  peggedCtx._moveToCalls.length = 0;
  runRafFrame(5000);
  assert.ok(peggedCtx._moveToCalls.length > 0, "pegged ammeter must draw arc rays");
  pegged.view.destroy();
});

// ---- destroy(): listeners, ResizeObserver, rAF ----
test("view: destroy() detaches bench listeners and cancels the canvas lifecycle", async () => {
  globalThis.__roDisconnects = 0;
  globalThis.__rafCanceled = 0;
  const { container, view } = await mountFresh();
  const handle = findHandle(container);
  const before = ["pointerdown", "pointermove", "pointerup", "pointercancel", "keydown"]
    .reduce((sum, type) => sum + (handle._listeners.get(type) || []).length, 0);
  assert.ok(before >= 5, "bench handle must carry pointer + keyboard listeners before destroy");
  view.destroy();
  const after = ["pointerdown", "pointermove", "pointerup", "pointercancel", "keydown"]
    .reduce((sum, type) => sum + (handle._listeners.get(type) || []).length, 0);
  assert.equal(after, 0, "all bench handle listeners must be removed on destroy");
  assert.ok(globalThis.__roDisconnects > 0, "ResizeObserver must disconnect on destroy");
  assert.ok(globalThis.__rafCanceled > 0, "canvas rAF must cancel on destroy");
});

// ---- Spec / content integrity (real assertions, JSON only) ----
test("sim: spec fault_state activates a real fault and worked_examples are clean", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const sim = await import("../labs/physics/phy-12-wire-resistivity/sim.js");
  // Mirror the Playwright capture order: active_state first, then fault_state.
  const state = sim.createInitialState();
  for (const a of spec.qa_script_actions.active_state) {
    if (a.type === "set_input") {
      const key = a.selector.match(/data-control="([^"]+)"/)?.[1];
      if (key) state[key] = Number(a.value);
    }
    if (a.type === "click") {
      const key = a.selector.match(/data-control="([^"]+)"/)?.[1];
      if (key) state[key] = state[key] ? 0 : 1;
    }
  }
  for (const a of spec.qa_script_actions.fault_state) {
    if (a.type === "set_input") {
      const key = a.selector.match(/data-control="([^"]+)"/)?.[1];
      if (key) state[key] = Number(a.value);
    }
    if (a.type === "click") {
      const key = a.selector.match(/data-control="([^"]+)"/)?.[1];
      if (key) state[key] = state[key] ? 0 : 1;
    }
  }
  const d = sim.evaluate(state);
  assert.ok(d.faults.length > 0, "fault_state must activate a real fault");
  assert.ok(d.faults.some((f) => f.code === "wrong_ammeter_range_pegged"), "0.5 A tap with I > 0.5 A must peg the ammeter");
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2, "need >= 2 worked examples");
  assert.ok(!JSON.stringify(spec.worked_examples).includes("?"), "worked_examples contain '?' draft text");
});

test("sim: spec.faults codes match manifest fault_modes exactly", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "docs", "SYLLABUS_MANIFEST.json"), "utf8"));
  const entry = (manifest.labs || []).find((l) => l.id === "phy-12-wire-resistivity");
  assert.ok(entry, "manifest entry missing");
  const specCodes = (spec.faults || []).map((f) => f.code).sort();
  const manifestCodes = [...(entry.fault_modes || [])].sort();
  assert.deepEqual(specCodes, manifestCodes);
  assert.deepEqual(specCodes, ["excessive_current_wire_heating", "wrong_ammeter_range_pegged"]);
});

test("sim: spec instruments match manifest instruments exactly", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "docs", "SYLLABUS_MANIFEST.json"), "utf8"));
  const entry = (manifest.labs || []).find((l) => l.id === "phy-12-wire-resistivity");
  assert.deepEqual([...spec.instruments].sort(), [...entry.instruments].sort());
  assert.deepEqual([...spec.instruments].sort(), [
    "AnalogAmmeter", "AnalogVoltmeter", "BatteryEliminator", "PlugKey",
    "ScrewGauge", "SlidingRheostat", "WireRouter"
  ].sort());
});

test("content: placeholders match core/app.js resolver and sim keys", async () => {
  const appPath = path.join(ROOT, "core", "app.js");
  const appSource = fs.readFileSync(appPath, "utf8");
  const match = appSource.match(/function resolvePlaceholders[\s\S]*?\.replace\(\s*(\/[^/]+\/[gimsuy]*)/);
  assert.ok(match, "resolvePlaceholders regex not found in core/app.js");
  const resolverRegex = new Function(`return ${match[1]}`)();
  const singleRe = new RegExp(`^${resolverRegex.source}$`);

  const sim = await import("../labs/physics/phy-12-wire-resistivity/sim.js");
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
    mean: new Set([...Object.keys(sampleRow), ...obsKeys])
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

test("view: mounts 960x560 board with handle, loupe and canvas", async () => {
  const { container, view } = await mountFresh();
  const board = findBench(container);
  assert.ok(board, "bench board svg missing");
  assert.equal(board.getAttribute("viewBox"), "0 0 960 560");
  const handle = findHandle(container);
  assert.ok(handle, "interactive handle missing");
  assert.equal(handle.getAttribute("tabindex"), "0");
  assert.equal(handle.getAttribute("role"), "slider");
  assert.ok(handle.closest('svg[viewBox="0 0 960 560"]'), "handle must live inside the 960x560 bench svg");
  const loupe = findLoupe(container);
  assert.ok(loupe, "loupe missing");
  const loupeCircles = loupe.querySelectorAll("circle");
  const outer = loupeCircles.length ? Math.max(...Array.from(loupeCircles).map((c) => Number(c.getAttribute("r") || 0))) : 0;
  assert.ok(outer >= 100, `loupe outer radius ${outer}px must render >= 110px wide`);
  assert.ok(container.querySelectorAll("canvas").length >= 1, "bench canvas missing");
  view.destroy();
});

test("view: loupe tracks the ammeter and updates on interaction, including the 0.5 A tap", async () => {
  const { container, state, api, view } = await mountFresh();
  const loupe = findLoupe(container);
  assert.equal(loupe.getAttribute("data-loupe-value"), "0.385", "default current 0.385 A expected");
  api.dispatch({ type: "set", key: "rheostatOhm", value: 4 });
  view.render(state, undefined);
  assert.equal(loupe.getAttribute("data-loupe-value"), "0.625", "loupe value must track the ammeter current");
  // switch to the 0.5 A tap: loupe numerals re-draw for the low range
  api.dispatch({ type: "toggle", key: "ammeterRangeIndex" });
  view.render(state, undefined);
  const loupeTexts = collectText(loupe).join("|");
  assert.ok(loupeTexts.includes("0.5"), `0.5 A tap numeral missing in loupe: ${loupeTexts}`);
  assert.ok(loupeTexts.includes("0 – 0.5 A"), `loupe range label must show the low tap: ${loupeTexts}`);
  view.destroy();
});

test("view: dial face numerals re-draw for the 0.5 A tap", async () => {
  const { container, api, state, view } = await mountFresh();
  const board = findBench(container);
  const textsBefore = collectText(board);
  assert.ok(textsBefore.includes("0 – 2 A"), "2 A range label missing");
  api.dispatch({ type: "toggle", key: "ammeterRangeIndex" });
  view.render(state, undefined);
  const textsAfter = collectText(board).join("|");
  assert.ok(textsAfter.includes("0 – 0.5 A"), "0.5 A range label must replace 0 – 2 A on the dial");
  assert.ok(textsAfter.includes("0.25"), "0.25 mid numeral must render on the low tap");
  view.destroy();
});

test("view: pointer down + move drags the rheostat wiper in lockstep", async () => {
  const { container, state, api, view } = await mountFresh();
  const board = findBench(container);
  board.getBoundingClientRect = () => ({ x: 0, y: 0, left: 0, top: 0, right: 960, bottom: 560, width: 960, height: 560 });
  const handle = findHandle(container);
  const listeners = handle._listeners;
  for (const fn of listeners.get("pointerdown") || []) fn({ pointerId: 7, button: 0, preventDefault() {}, currentTarget: handle });
  for (const fn of listeners.get("pointermove") || []) fn({ pointerId: 7, clientX: 181, preventDefault() {} });
  // (181 - 66) / 230 = 0.5 -> 25.0 ohms
  assert.equal(state.rheostatOhm, 25);
  view.render(state, undefined);
  const wiperTransform = handle.getAttribute("transform");
  assert.ok(wiperTransform && wiperTransform.includes("181"), `wiper transform must track clientX: ${wiperTransform}`);
  // the flexing Bézier lead follows the wiper too
  const lead = Array.from(board.querySelectorAll("path")).find((p) => String(p.getAttribute("d") || "").startsWith("M 181 420"));
  assert.ok(lead, "Wiper lead L2 must start at the wiper position");
  for (const fn of listeners.get("pointerup") || []) fn({ pointerId: 7, preventDefault() {}, currentTarget: handle });
  view.destroy();
});

test("view: stray hover pointermove never mutates state", async () => {
  const { container, state, view } = await mountFresh();
  const handle = findHandle(container);
  const listeners = handle._listeners;
  for (const fn of listeners.get("pointermove") || []) fn({ pointerId: 9, clientX: 470 });
  assert.equal(state.rheostatOhm, 10, "hover without pointerdown must not drag the wiper");
  view.destroy();
});

test("view: keyboard ArrowRight/End/Home drive the wiper", async () => {
  const { container, state, view } = await mountFresh();
  const handle = findHandle(container);
  const listeners = handle._listeners;
  const fire = (key, shiftKey = false) => {
    for (const fn of listeners.get("keydown") || []) fn({ key, shiftKey, preventDefault() {} });
  };
  fire("ArrowRight");
  assert.equal(state.rheostatOhm, 10.5);
  fire("ArrowRight", true);
  assert.equal(state.rheostatOhm, 12.5);
  fire("End");
  assert.equal(state.rheostatOhm, 50);
  fire("ArrowLeft");
  assert.equal(state.rheostatOhm, 49.5);
  fire("Home");
  assert.equal(state.rheostatOhm, 0);
  view.destroy();
});

test("view: lockstep wiper, energized winding and Bézier lead update", async () => {
  const { container, api, state, view } = await mountFresh();
  const board = findBench(container);
  const handle = findHandle(container);
  api.dispatch({ type: "set", key: "rheostatOhm", value: 30 });
  view.render(state, undefined);
  // wx = 66 + (30/50) * 230 = 204
  assert.equal(handle.getAttribute("transform"), "translate(204, 0)");
  const winding = Array.from(board.querySelectorAll("path")).find((p) => {
    const d = String(p.getAttribute("d") || "");
    return d.startsWith("M 48.0 349.0") && d.endsWith("204.0 349.0");
  });
  assert.ok(winding, "energized winding path must start at the left end and end under the wiper");
  const lead = Array.from(board.querySelectorAll("path")).find((p) => String(p.getAttribute("d") || "").startsWith("M 204 420"));
  assert.ok(lead, "wiper Bézier lead must flex with the wiper");
  view.destroy();
});

test("view: material switch re-labels the specimen panel and board", async () => {
  const { container, api, state, view } = await mountFresh();
  const board = findBench(container);
  const textsBefore = collectText(board).join("|");
  assert.ok(textsBefore.includes("NICHROME"));
  api.dispatch({ type: "set", key: "materialIndex", value: 1 });
  view.render(state, undefined);
  const textsAfter = collectText(board).join("|");
  assert.ok(textsAfter.includes("CONSTANTAN"), `specimen panel must re-label to Constantan: ${textsAfter.slice(0, 300)}`);
  api.dispatch({ type: "set", key: "materialIndex", value: 2 });
  view.render(state, undefined);
  assert.ok(collectText(board).join("|").includes("MANGANIN"));
  const materialButton = Array.from(container.querySelectorAll("[data-material]")).find((b) => b.getAttribute("data-material") === "2");
  assert.equal(materialButton && materialButton.getAttribute("aria-pressed"), "true", "Manganin button must be pressed");
  view.destroy();
});

test("view: open key lifts the plug bar visually", async () => {
  const { container, api, state, view } = await mountFresh();
  api.dispatch({ type: "toggle", key: "keyClosed" });
  view.render(state, undefined);
  const board = findBench(container);
  const rotated = Array.from(board.querySelectorAll("g")).find((g) => String(g.getAttribute("transform") || "").includes("rotate(-30"));
  assert.ok(rotated, "plug bar must rotate open when the key is open");
  view.destroy();
});

test("view: active fault shows the badge below the base and clears on resetFaults", async () => {
  const { container, api, state, view } = await mountFresh({ supplyVoltageV: 3.5, ammeterRangeIndex: 0, rheostatOhm: 0 });
  const board = findBench(container);
  const badge = () => Array.from(board.querySelectorAll("text")).find((t) => t.getAttribute("y") === "542");
  assert.notEqual(badge().getAttribute("display"), "none", "fault badge must appear");
  assert.ok(String(badge().textContent).includes("PEGGED"), `badge must name the pegged range, got: ${badge().textContent}`);
  api.dispatch({ type: "resetFaults" });
  view.render(state, undefined);
  assert.equal(badge().getAttribute("display"), "none", "fault badge must hide after resetFaults");
  view.destroy();
});

test("view: excessive heating badge names the specimen drift", async () => {
  const { container, state, view } = await mountFresh({ excessiveHeating: 1 });
  const board = findBench(container);
  const badge = Array.from(board.querySelectorAll("text")).find((t) => t.getAttribute("y") === "542");
  assert.notEqual(badge.getAttribute("display"), "none");
  assert.ok(String(badge.textContent).includes("OVERHEATING"), `badge must name overheating, got: ${badge.textContent}`);
  view.destroy();
});

// ---- Clearance coordinate checks (Round 2 S4-01 lessons applied) ----
test("view: buildDial unit sits strictly below pivot + tail, range label below unit", async () => {
  const { container, view } = await mountFresh();
  const board = findBench(container);
  const texts = Array.from(board.querySelectorAll("text"));
  for (const [unit, range] of [["A", "0 – 2 A"], ["V", "0 – 10 V"]]) {
    const unitEl = texts.find((t) => t.textContent === unit);
    const rangeEl = texts.find((t) => t.textContent === range);
    assert.ok(unitEl, `dial unit "${unit}" missing`);
    assert.ok(rangeEl, `dial range label "${range}" missing`);
    const unitY = Number(unitEl.getAttribute("y"));
    const rangeY = Number(rangeEl.getAttribute("y"));
    const cy = 128;
    assert.ok(unitY > cy + 12, `unit "${unit}" y=${unitY} must sit strictly below pivot + tail (y > ${cy + 12})`);
    assert.ok(rangeY > unitY, `range label y=${rangeY} must sit below unit y=${unitY}`);
  }
  view.destroy();
});

test("view: loupe hairline stays inside the tick band, clear of label, readout and '1'", async () => {
  const { container, view } = await mountFresh();
  const loupe = findLoupe(container);
  const hairline = Array.from(loupe.querySelectorAll("line")).find((l) =>
    l.getAttribute("x1") === l.getAttribute("x2") &&
    String(l.getAttribute("stroke") || "").includes("accent-fault")
  );
  assert.ok(hairline, "fixed vertical red hairline missing in the loupe");
  const hy1 = Number(hairline.getAttribute("y1"));
  const hy2 = Number(hairline.getAttribute("y2"));
  const texts = Array.from(loupe.querySelectorAll("text"));
  const label = texts.find((t) => t.textContent === "AMMETER");
  const one = texts.find((t) => t.textContent === "1");
  assert.ok(label && one, "loupe label / '1' numeral missing");
  const readout = texts.find((t) => /^\d+\.\d{3} A$/.test(t.textContent));
  assert.ok(readout, "loupe readout missing");
  const labelY = Number(label.getAttribute("y"));
  const oneY = Number(one.getAttribute("y"));
  const readoutY = Number(readout.getAttribute("y"));
  assert.ok(hy1 > labelY, `hairline top y=${hy1} must sit below "AMMETER" (y=${labelY})`);
  assert.ok(hy2 < oneY, `hairline bottom y=${hy2} must clear the "1" numeral (y=${oneY}) — no slicing`);
  assert.ok(hy2 < readoutY, `hairline bottom y=${hy2} must stop clear above loupeReadout (y=${readoutY})`);
  view.destroy();
});

test("view: rheostat readout sits above the tube, clear of the L5 return lead", async () => {
  const { container, view } = await mountFresh();
  const board = findBench(container);
  const value = Array.from(board.querySelectorAll("text")).find((t) => t.textContent === "10.0 Ω");
  assert.ok(value, "rheostat value readout missing");
  const y = Number(value.getAttribute("y"));
  assert.ok(y < 420, `rheostat readout y=${y} must sit clear of the L5 blue return lead (y < 420)`);
  assert.ok(y < 328, `rheostat readout y=${y} must clear the rheostat tube top (y = 328)`);
  view.destroy();
});

test("view: red L4 feed lead arches cleanly above the specimen board into the wire start post", async () => {
  const { container, view } = await mountFresh();
  const board = findBench(container);
  const l4 = Array.from(board.querySelectorAll("path")).find((p) =>
    String(p.getAttribute("d") || "").startsWith("M 489 340")
  );
  assert.ok(l4, "L4 lead path missing");
  const d = l4.getAttribute("d");
  const nums = String(d).match(/-?\d+(?:\.\d+)?/g).map(Number);
  assert.equal(nums.length, 8, `expected a single M + cubic Bézier, got: ${d}`);
  const [x0, y0, c1x, c1y, c2x, c2y, x1, y1] = nums;
  const ctrlMinY = Math.min(c1y, c2y);
  assert.ok(ctrlMinY < 330, `L4 control points must arch above the wire board (min control y = ${ctrlMinY}, need < 330)`);
  assert.ok(x0 < 520 && y0 > 330, "L4 must start at the plug-key terminal left of the board");
  assert.ok(Math.abs(x1 - 564) < 0.01, `L4 must terminate at the wire start post x ≈ 564, got ${x1}`);
  // Sample the cubic: across the board left edge the wire must stay above the board top (y = 296)
  let maxY = -Infinity;
  for (let i = 0; i <= 100; i += 1) {
    const t = i / 100;
    const mt = 1 - t;
    const x = mt ** 3 * x0 + 3 * mt * mt * t * c1x + 3 * mt * t * t * c2x + t ** 3 * x1;
    const y = mt ** 3 * y0 + 3 * mt * mt * t * c1y + 3 * mt * t * t * c2y + t ** 3 * y1;
    if (x >= 520 && x <= 558) maxY = Math.max(maxY, y);
  }
  assert.ok(maxY < 330, `L4 must clear the board top region x ∈ [520, 558]; deepest point y = ${maxY}`);
  view.destroy();
});

test("view: specimen board shows material panel, wire and cm scale", async () => {
  const { container, view } = await mountFresh();
  const board = findBench(container);
  const bag = collectText(board).join("|");
  assert.ok(bag.includes("SPECIMEN WIRE"), "board title missing");
  assert.ok(bag.includes("NICHROME"), "material label missing");
  assert.ok(bag.includes("ρ₀ = 1.10 µΩ·m"), "rho readout missing");
  assert.ok(bag.includes("L = 100.0 cm"), "length readout missing");
  for (const mark of ["0", "50", "100", "150"]) {
    assert.ok(bag.includes(mark), `cm scale mark ${mark} missing`);
  }
  view.destroy();
});

test("view: companions mirror the sim state", async () => {
  const { container, api, state, view } = await mountFresh();
  const bag = () => collectText(container).join("|");
  assert.ok(bag().includes("6.0 V DC"), "battery eliminator must show the sim voltage");
  api.dispatch({ type: "set", key: "supplyVoltageV", value: 9 });
  view.render(state, undefined);
  assert.ok(bag().includes("9.0 V DC"), "eliminator readout must follow the sim state");
  assert.ok(bag().includes("SCREW GAUGE"), "screw gauge companion must mount");
  view.destroy();
});

test("view: telemetry reflects the measured resistance and current", async () => {
  const { container, api, state, view } = await mountFresh();
  api.dispatch({ type: "set", key: "supplyVoltageV", value: 12 });
  view.render(state, undefined);
  // nichrome L=1 m, d=0.5 mm: R0=5.60 Ω; I = 12/(5.60+10) = 0.769 A
  const bag = collectText(container).join("|");
  assert.ok(bag.includes("+0.769 A"), `expected +0.769 A, got telemetry: ${bag.slice(0, 240)}`);
  assert.ok(bag.includes("5.60 Ω"), "measured R must read ≈5.60 Ω");
  view.destroy();
});
