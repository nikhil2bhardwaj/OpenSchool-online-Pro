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

test("friction view: Canvas static friction arrow flips direction between low and high appliedForceN", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const base = { massKg: 2, angleDeg: 30, coefficientStatic: 0.4, coefficientKinetic: 0.3, suddenJerk: 0, springParallel: 1 };
  const state = { ...base, appliedForceN: 5 };
  const api = { getState: () => state, dispatch: (a) => { if (a?.type === "set") state[a.key] = a.value; }, logReading: () => {}, playSound: () => {}, showToast: () => {} };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const canvas = container.querySelector("canvas");
  const ctx = canvas.getContext();
  const pairs = [];
  const origMove = ctx.moveTo.bind(ctx);
  const origLine = ctx.lineTo.bind(ctx);
  let lastM = null;
  ctx.moveTo = (x, y) => { lastM = [x, y]; origMove(x, y); };
  ctx.lineTo = (x, y) => { if (lastM) { pairs.push([lastM, [x, y]]); lastM = null; } origLine(x, y); };
  const runFrame = (ts) => { const b = globalThis.__rafQueue.splice(0); for (const cb of b) { try { cb(ts); } catch (_) {} } };
  runFrame(performance.now() + 100);
  const lowPairs = pairs.slice();
  pairs.length = 0;
  state.appliedForceN = 12;
  runFrame(performance.now() + 200);
  const highPairs = pairs.slice();
  assert.ok(lowPairs.some(([[x1, y1], [x2, y2]]) => Math.abs((x2 - x1) * Math.sin(Math.PI / 6) + (y2 - y1) * Math.cos(Math.PI / 6)) < 1e-2 && (x2 - x1) > 2 && (y2 - y1) < -1), "expected up-plane static friction arrow at F=5 N");
  assert.ok(highPairs.some(([[x1, y1], [x2, y2]]) => Math.abs((x2 - x1) * Math.sin(Math.PI / 6) + (y2 - y1) * Math.cos(Math.PI / 6)) < 1e-2 && (x2 - x1) < -2 && (y2 - y1) > 1), "expected down-plane static friction arrow at F=12 N");
  view.destroy();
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

test("friction sim: evaluate({}) zero faults", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/sim.js");
  const d = mod.evaluate({});
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
});

test("friction view: force labels clear loupe rim", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const api = makeApi(STATE);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Inclined plane friction 960 by 560 bench board"]');
  const texts = Array.from(boardSvg.querySelectorAll("text"));
  for (const t of texts) {
    const content = String(t.textContent || "");
    if (/^(N = |f = |mg sin|F_app = )/.test(content)) {
      const x = Number(t.getAttribute("x"));
      assert.ok(x < 705, `label "${content}" at x=${x} not clear of loupe rim`);
    }
  }
  view.destroy();
});

test("friction view: handle mounted on vertical prop", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const api = makeApi(STATE);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Incline angle");
  const transform = handle.getAttribute("transform") || "";
  const m = transform.match(/translate\(([-0-9.]+)[ ,]+([-0-9.]+)/);
  assert.ok(m, "handle transform missing");
  const hx = Number(m[1]);
  const expected = 140 + 520 * Math.cos(30 * Math.PI / 180);
  assert.ok(Math.abs(hx - expected) < 2, `handle x ${hx} != prop x ${expected}`);
  view.destroy();
});

test("friction view: spring balance shows applied force", async () => {
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const state = { ...STATE, appliedForceN: 5 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const text = container.textContent || "";
  assert.ok(/5\.0\s*N/.test(text), "spring balance should show 5.0 N");
  view.destroy();
});

test("friction view: rAF shimmer produces differing coords", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  globalThis.__rafQueue = [];
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const api = makeApi(STATE);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const canvas = container.querySelector("canvas");
  const ctx = canvas.getContext();
  const moves = [];
  const origMoveTo = ctx.moveTo.bind(ctx);
  ctx.moveTo = (...a) => { moves.push(a.slice()); origMoveTo(...a); };
  const queue = globalThis.__rafQueue;
  const t0 = performance.now();
  const b1 = queue.splice(0);
  for (const cb of b1) { try { cb(t0 + 100); } catch (_) {} }
  const snap1 = moves.slice();
  moves.length = 0;
  // re-queue by triggering? canvas lifecycle already running; request new frames via render
  view.render(api.getState(), {});
  const q2 = globalThis.__rafQueue;
  const b2 = q2.splice(0);
  for (const cb of b2) { try { cb(t0 + 600); } catch (_) {} }
  const snap2 = moves.slice();
  // at least one coordinate differs
  let differs = snap1.length !== snap2.length;
  if (!differs) {
    for (let i = 0; i < Math.min(snap1.length, snap2.length); i++) {
      if (snap1[i][0] !== snap2[i][0] || snap1[i][1] !== snap2[i][1]) { differs = true; break; }
    }
  }
  assert.ok(differs, "rAF frames should produce differing canvas coordinates");
  view.destroy();
});

test("friction view: runtime non-16:9 (1000x400) canvas scaling", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  globalThis.__rafQueue = [];
  const mod = await import("../labs/physics/phy-11-friction-inclined/view.js");
  const state = { ...STATE };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const canvas = container.querySelector("canvas");
  canvas.clientWidth = 1000;
  canvas.clientHeight = 400;
  canvas.getBoundingClientRect = () => ({ top: 0, left: 0, width: 1000, height: 400, right: 1000, bottom: 400 });
  const ctx = canvas.getContext();
  const translates = [];
  const scales = [];
  const origTranslate = ctx.translate.bind(ctx);
  const origScale = ctx.scale.bind(ctx);
  ctx.translate = (...a) => { translates.push(a.slice()); origTranslate(...a); };
  ctx.scale = (...a) => { scales.push(a.slice()); origScale(...a); };
  const queue = globalThis.__rafQueue;
  const t0 = performance.now();
  const batch = queue.splice(0);
  for (const cb of batch) { try { cb(t0 + 100); } catch (_) {} }
  const scale = Math.min(1000 / 960, 400 / 560);
  assert.ok(scales.length > 0, "ctx.scale should be called");
  assert.ok(Math.abs(scales[0][0] - scale) < 1e-9);
  assert.ok(Math.abs(scales[0][1] - scale) < 1e-9);
  const ox = (1000 - 960 * scale) / 2;
  const oy = (400 - 560 * scale) / 2;
  assert.ok(translates.length > 0, "ctx.translate should be called");
  assert.ok(Math.abs(translates[0][0] - ox) < 1e-6);
  assert.ok(Math.abs(translates[0][1] - oy) < 1e-6);
  view.destroy();
});

test("friction sim: spec fault_state activates real fault", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const ROOT = path.resolve(__dirname, "..");
  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, "labs", "physics", "phy-11-friction-inclined", "spec.json"), "utf8"));
  const mod = await import("../labs/physics/phy-11-friction-inclined/sim.js");
  const state = mod.createInitialState();
  // apply fault_state toggles
  for (const a of spec.qa_script_actions.fault_state) {
    if (a.type === "click") {
      if (a.selector.includes("suddenJerk")) state.suddenJerk = state.suddenJerk ? 0 : 1;
      if (a.selector.includes("springParallel")) state.springParallel = state.springParallel ? 0 : 1;
    }
  }
  const d = mod.evaluate(state);
  assert.ok(d.faults.length > 0, "fault_state should activate a real fault");
});