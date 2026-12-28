import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-11-friction-inclined");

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
          _fills: [], _strokes: [], _arcs: [], _clipCalls: 0, _fillTextCalls: 0,
        };
        Object.defineProperty(ctx, "fillStyle", { get() { return this._fill; }, set(v) { this._fill = v; this._fills.push(v); } });
        Object.defineProperty(ctx, "strokeStyle", { get() { return this._stroke; }, set(v) { this._stroke = v; this._strokes.push(v); } });
        const origClip = ctx.clip.bind(ctx);
        ctx.clip = () => { ctx._clipCalls += 1; origClip(); };
        const origFillText = ctx.fillText.bind(ctx);
        ctx.fillText = (...a) => { ctx._fillTextCalls += 1; origFillText(...a); };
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

function makeApi(state) {
  let s = state || {};
  return {
    getState: () => s,
    setState: (ns) => { s = ns; },
    dispatch: (a) => { if (a && a.type === "set" && a.key) s[a.key] = a.value; if (a && a.type === "toggle" && a.key) s[a.key] = s[a.key] ? 0 : 1; },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
}

const STATE = { massKg: 2, angleDeg: 30, coefficientStatic: 0.4, coefficientKinetic: 0.3, appliedForceN: 5, suddenJerk: 0, springParallel: 1 };

// ---------- sim tests ----------
test("friction sim: step(null) safe", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/sim.js");
  const next = mod.step(null, { type: "set", key: "massKg", value: 3 });
  assert.ok(next && typeof next === "object");
});

test("friction sim: summarize(singleObj) safe", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/sim.js");
  const row = mod.captureReading(mod.createInitialState());
  const s = mod.summarize(row);
  assert.ok(s && Array.isArray(s.items));
});

test("friction sim: appliedForceN static friction direction", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/sim.js");
  const base = { massKg: 2, angleDeg: 30, coefficientStatic: 0.4, coefficientKinetic: 0.3, suddenJerk: 0, springParallel: 1 };
  const low = mod.evaluate(mod.createInitialState({ ...base, appliedForceN: 5 }));
  assert.equal(low.slipping, false);
  assert.ok(low.staticFrictionN > 0);
  const high = mod.evaluate(mod.createInitialState({ ...base, appliedForceN: 12 }));
  assert.equal(high.slipping, false);
  assert.ok(high.staticFrictionN < 0);
});

test("friction sim: up-plane and down-plane slip", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/sim.js");
  const up = mod.evaluate(mod.createInitialState({ massKg: 2, angleDeg: 30, coefficientStatic: 0.4, coefficientKinetic: 0.3, appliedForceN: 50, suddenJerk: 0, springParallel: 1 }));
  assert.equal(up.slipping, true);
  assert.equal(up.slipDirection, "up");
  assert.ok(up.accelerationMps2 > 0);
  const down = mod.evaluate(mod.createInitialState({ massKg: 2, angleDeg: 60, coefficientStatic: 0.1, coefficientKinetic: 0.05, appliedForceN: 0, suddenJerk: 0, springParallel: 1 }));
  assert.equal(down.slipping, true);
  assert.equal(down.slipDirection, "down");
  assert.ok(down.accelerationMps2 < 0);
});

test("friction sim: faults reachable and resetFaults clears", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/sim.js");
  const g = mod.evaluate(mod.createInitialState({ suddenJerk: 1 }));
  assert.ok(g.faults.some((f) => f.code === "sudden_jerk_breaks_static_friction"));
  const a = mod.evaluate(mod.createInitialState({ springParallel: 0 }));
  assert.ok(a.faults.some((f) => f.code === "non_parallel_pull"));
  const cleared = mod.step(mod.createInitialState({ suddenJerk: 1, springParallel: 0 }), { type: "resetFaults" });
  assert.equal(mod.evaluate(cleared).faults.length, 0);
});

test("friction sim: spec worked_examples >= 2 no ?", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
  const blob = JSON.stringify(spec.worked_examples);
  assert.ok(!blob.includes("?"), "worked_examples contains ? artifacts");
});

test("friction content: no horizontal string-pull errors", async () => {
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const blob = JSON.stringify(content);
  assert.ok(!/horizontal/i.test(blob), "content contains horizontal");
  // placeholders
  const placeholderPattern = /\{\{[^{}]*\}\}/g;
  const scopes = new Set(["latest", "result", "mean"]);
  const matches = [...blob.matchAll(placeholderPattern)];
  for (const m of matches) {
    const inner = m[0].slice(2, -2).trim();
    const parts = inner.split(".");
    assert.ok(scopes.has(parts[0]?.trim()), `unknown scope ${parts[0]}`);
    assert.equal(parts.length, 2);
    assert.ok(/^[A-Za-z0-9_]+$/.test(parts[1]?.trim()), `bad key ${parts[1]}`);
  }
});

// ---------- view tests ----------
test("friction view: mounts bench with handle, loupe, canvas", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const api = makeApi(STATE);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  assert.ok(view && typeof view.render === "function");
  const boardSvg = container.querySelector('svg[aria-label="Inclined plane friction 960 by 560 bench board"]');
  assert.ok(boardSvg, "board svg missing");
  assert.ok(container.querySelectorAll("[data-interactive-handle]").length > 0, "missing handle");
  assert.ok(container.querySelectorAll("[data-loupe]").length > 0, "missing loupe");
  assert.ok(container.querySelectorAll("canvas").length > 0, "missing canvas");
  view.destroy();
});

test("friction view: loupe r >= 110", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const api = makeApi(STATE);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Inclined plane friction 960 by 560 bench board"]');
  const loupes = Array.from(boardSvg.querySelectorAll("[data-loupe]"));
  const loupe = loupes.find((l) => { const c = l.querySelector("circle"); return c && Number(c.getAttribute("r")) >= 110; });
  assert.ok(loupe, "missing 110px loupe");
  view.destroy();
});

test("friction view: pointer drag changes angle", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const state = { ...STATE };
  const api = {
    getState: () => state,
    dispatch: (a) => { if (a && a.type === "set" && a.key) state[a.key] = a.value; },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Incline angle");
  assert.ok(handle);
  const listeners = handle._listeners;
  const boardSvg = container.querySelector('svg[aria-label="Inclined plane friction 960 by 560 bench board"]');
  boardSvg.getBoundingClientRect = () => ({ top: 0, height: 560, left: 0, width: 960 });
  for (const fn of listeners.get("pointerdown") || []) fn({ pointerId: 1, preventDefault() {} });
  const before = state.angleDeg;
  for (const fn of listeners.get("pointermove") || []) fn({ clientY: 200 });
  assert.notEqual(state.angleDeg, before, "angle should change on drag");
  view.destroy();
});

test("friction view: single-fire keydown moves one step", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const state = { ...STATE };
  let dispatched = null;
  const api = {
    getState: () => state,
    dispatch: (a) => { dispatched = a; if (a && a.type === "set" && a.key) state[a.key] = a.value; },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Incline angle");
  const listeners = handle._listeners;
  const before = state.angleDeg;
  for (const fn of listeners.get("keydown") || []) fn({ key: "ArrowUp", preventDefault() {} });
  assert.ok(dispatched && dispatched.type === "set");
  assert.equal(state.angleDeg, before + 1);
  view.destroy();
});

test("friction view: canvas clip, no fillText, color spy, destroy", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  globalThis.__roDisconnects = 0;
  globalThis.__rafCanceled = 0;
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const api = makeApi(STATE);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const canvas = container.querySelector("canvas");
  const ctx = canvas.getContext();
  ctx._clipCalls = 0;
  ctx._fillTextCalls = 0;
  const queue = globalThis.__rafQueue;
  const t0 = performance.now();
  const runFrame = (ts) => { const batch = queue.splice(0); for (const cb of batch) { try { cb(ts); } catch (_) {} } };
  runFrame(t0 + 100);
  runFrame(t0 + 600);
  assert.ok(ctx._clipCalls > 0, "ctx.clip should be called");
  assert.equal(ctx._fillTextCalls, 0, "no ctx.fillText");
  for (const v of [...ctx._fills, ...ctx._strokes]) {
    const s = String(v);
    assert.ok(!s.includes("var("), `fill/stroke contains var(: ${s}`);
    assert.ok(s !== "", `fill/stroke empty`);
    assert.ok(!s.startsWith("#"), `raw hex: ${s}`);
    assert.ok(!s.includes("rgba("), `raw rgba: ${s}`);
  }
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Incline angle");
  const beforeL = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.ok(beforeL > 0);
  view.destroy();
  const afterL = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.equal(afterL, 0, "listeners should be removed");
  assert.ok(globalThis.__roDisconnects > 0, "RO should disconnect");
  assert.ok(globalThis.__rafCanceled > 0, "rAF should cancel");
});

test("friction view: faultBadge at y=542", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const api = makeApi(STATE);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Inclined plane friction 960 by 560 bench board"]');
  const texts = Array.from(boardSvg.querySelectorAll("text"));
  let fb = null;
  for (const t of texts) { if (t.getAttribute("y") === "542") { fb = t; break; } }
  assert.ok(fb, "faultBadge at y=542 missing");
  view.destroy();
});

test("friction view: loupe title present", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const api = makeApi(STATE);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Inclined plane friction 960 by 560 bench board"]');
  const texts = Array.from(boardSvg.querySelectorAll("text")).map((t) => String(t.textContent));
  assert.ok(texts.includes("INCLINE & FORCE LOUPE"));
  view.destroy();
});