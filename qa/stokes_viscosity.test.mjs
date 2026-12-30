import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-11-stokes-viscosity");

// Minimal DOM shim so view mounts can run under Node.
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
      _rafTracked: false,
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
        let w = 44, h = 44;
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
          fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, rect() {}, quadraticCurveTo() {}, stroke() {}, fill() {}, arc() {}, fillText() {}, strokeRect() {}, save() {}, restore() {}, translate() {}, scale() {}, closePath() {}, clip() {}, ellipse() {}, getImageData() { const d = new Uint8ClampedArray(4); d[3] = 255; return { data: d }; },
          fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", globalAlpha: 1
        };
        const fills = [];
        const strokes = [];
        const arcs = [];
        Object.defineProperty(ctx, "fillStyle", {
          get() { return this._fill; },
          set(v) { this._fill = v; fills.push(v); }
        });
        Object.defineProperty(ctx, "strokeStyle", {
          get() { return this._stroke; },
          set(v) { this._stroke = v; strokes.push(v); }
        });
        ctx._fills = fills;
        ctx._strokes = strokes;
        ctx._arcs = arcs;
        const origArc = ctx.arc.bind(ctx);
        ctx.arc = (...a) => { arcs.push(a); origArc(...a); };
        ctx._clipCalls = 0;
        const origClip = ctx.clip.bind(ctx);
        ctx.clip = () => { ctx._clipCalls += 1; origClip(); };
        ctx._fillTextCalls = 0;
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
      configurable: true,
      enumerable: true,
      get() { return children.map((c) => (typeof c === "string" ? c : (c && c.textContent) || "")).join(""); },
      set(v) { children.length = 0; children.push(String(v)); }
    });
    Object.setPrototypeOf(el, Node.prototype);
    return el;
  }
  function selectorMatch(node, sel) {
    if (!node || typeof node !== "object") return false;
    const s = String(sel).trim();
    if (!s) return false;
    if (s.includes(",")) return s.split(",").some((part) => selectorMatch(node, part.trim()));
    // tag + optional attribute selector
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
    dispatch: (a) => {},
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
}

const modView = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
const computeScrewGaugeReading = modView.computeScrewGaugeReading;

test("computeScrewGaugeReading: rollover correct", () => {
  const r1 = computeScrewGaugeReading(1.999);
  assert.equal(r1.pitchCount, 4);
  assert.equal(r1.psr, 2.0);
  assert.equal(r1.csr, 0);
  const r2 = computeScrewGaugeReading(4.00);
  assert.equal(r2.psr, 4.0);
  assert.equal(r2.csr, 0);
  const r3 = computeScrewGaugeReading(6.00);
  assert.equal(r3.psr, 6.0);
  assert.equal(r3.csr, 0);
});

test("stokes sim: step quantizes to NUMBER_BOUNDS.step", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/sim.js");
  const s0 = mod.createInitialState();
  const s1 = mod.step(s0, { type: "set", key: "terminalVelocityCmS", value: 5.07 });
  assert.equal(s1.terminalVelocityCmS, 5.1);
  const s2 = mod.step(s0, { type: "set", key: "ballRadiusMm", value: 2.03 });
  assert.equal(s2.ballRadiusMm, 2);
  const s3 = mod.step(s0, { type: "set", key: "ballDensityKgM3", value: 7850 });
  assert.equal(s3.ballDensityKgM3, 7900);
});

test("stokes sim: faults reachable and resetFaults clears", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/sim.js");
  const wall = mod.evaluate(mod.createInitialState({ wallEffect: 1 }));
  assert.ok(wall.faults.some((f) => f.code === "wall_effect_near_jar_edge"));
  const early = mod.evaluate(mod.createInitialState({ measuredTooEarly: 1 }));
  assert.ok(early.faults.some((f) => f.code === "measured_before_terminal_velocity"));
  const cleared = mod.step(mod.createInitialState({ wallEffect: 1, measuredTooEarly: 1 }), { type: "resetFaults" });
  assert.equal(mod.evaluate(cleared).faults.length, 0);
});

test("stokes sim: viscosity formula", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/sim.js");
  const G = mod.CONSTANTS.GRAVITY_M_S2.value;
  const state = mod.createInitialState({ ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5 });
  const d = mod.evaluate(state);
  const r = 0.002, v = 0.05;
  const expected = (2 * r * r * (7800 - 1000) * G) / (9 * v);
  assert.ok(Math.abs(d.viscosityPaS - expected) < 1e-4);
});

test("stokes view: mounts bench with handle, loupe, canvas", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const api = makeApi({ ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 });
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  assert.ok(view && typeof view.render === "function");
  const allHandles = container.querySelectorAll("[data-interactive-handle]");
  assert.ok(allHandles.length > 0, "missing interactive handle");
  const allLoupes = container.querySelectorAll("[data-loupe]");
  assert.ok(allLoupes.length > 0, "missing loupe");
  const allCanvas = container.querySelectorAll("canvas");
  assert.ok(allCanvas.length > 0, "missing canvas");
  view.destroy();
});

test("stokes view: vtReadout displays derived viscosity", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  view.render(state, null);
  const texts = container.querySelectorAll("text");
  let zeroFound = false;
  for (const t of texts) {
    const c = t.textContent || "";
    if (c.includes("0.0000")) zeroFound = true;
  }
  assert.equal(zeroFound, false, "vtReadout should not show 0.0000");
  view.destroy();
});

test("stokes view: handle off centerline", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handles = container.querySelectorAll("[data-interactive-handle]");
  assert.ok(handles.length > 0);
  const h = handles[0];
  const transform = h.getAttribute("transform") || "";
  assert.ok(!/translate\(480,/.test(transform), "handle should be off centerline CX=480");
  view.destroy();
});

test("stokes view: loupe diameter >= 110", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const loupes = container.querySelectorAll("[data-loupe]");
  assert.ok(loupes.length > 0);
  const loupe = loupes[0];
  const circle = loupe.querySelector("circle");
  const r = Number(circle.getAttribute("r"));
  assert.ok(r >= 110, `loupe r=${r} < 110`);
  view.destroy();
});

test("stokes view: hLabel in cm not px", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  view.render(state, null);
  const texts = container.querySelectorAll("text");
  let pxFound = false;
  for (const t of texts) {
    const c = t.textContent || "";
    if (/px/.test(c)) pxFound = true;
  }
  assert.equal(pxFound, false, "hLabel should not contain px");
  view.destroy();
});

test("stokes view: pointer drag updates handle transform and state", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  let dispatched = null;
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = {
    getState: () => state,
    dispatch: (a) => { dispatched = a; if (a.type === "set") state[a.key] = a.value; },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = container.querySelector("[data-interactive-handle]");
  assert.ok(handle);
  const before = handle.getAttribute("transform");
  const listeners = handle._listeners;
  for (const fn of listeners.get("pointerdown") || []) fn({ pointerId: 1, preventDefault() {} });
  const svg = container.querySelector('svg[viewBox="0 0 960 560"]');
  const svgRect = { top: 0, height: 560, left: 0, width: 960 };
  svg.getBoundingClientRect = () => svgRect;
  for (const fn of listeners.get("pointermove") || []) fn({ clientY: 200 });
  assert.ok(dispatched && dispatched.type === "set", "dispatch should be called");
  view.render(state, null);
  const after = handle.getAttribute("transform");
  assert.notEqual(before, after, "transform should change on drag");
  view.destroy();
});

test("stokes view: keydown updates state", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  let dispatched = null;
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = {
    getState: () => state,
    dispatch: (a) => { dispatched = a; if (a.type === "set") state[a.key] = a.value; },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = container.querySelector("[data-interactive-handle]");
  const listeners = handle._listeners;
  for (const fn of listeners.get("keydown") || []) fn({ key: "ArrowUp", preventDefault() {} });
  assert.ok(dispatched && dispatched.type === "set", "dispatch should be called on keydown");
  view.destroy();
});

test("stokes view: canvas clip called and no fillText (no hang)", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = makeApi(state);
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
  assert.equal(ctx._fillTextCalls, 0, "no ctx.fillText should be called");
  // canvas color setter spy
  assert.ok(ctx._fills.length > 0 || ctx._strokes.length > 0, "color setters should be called");
  for (const v of [...ctx._fills, ...ctx._strokes]) {
    const s = String(v);
    assert.ok(!s.includes("var("), `fill/stroke should not contain var(: ${s}`);
    assert.ok(s !== "", `fill/stroke should not be empty`);
    assert.ok(!s.startsWith("#"), `fill/stroke should not be raw hex: ${s}`);
    assert.ok(!s.includes("rgba("), `fill/stroke should not be raw rgba: ${s}`);
  }
  view.destroy();
});

test("stokes view: wallEffect displaces sphere horizontally", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 1, measuredTooEarly: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const canvas = container.querySelector("canvas");
  const ctx = canvas.getContext();
  const arcs = ctx._arcs;
  arcs.length = 0;
  const queue = globalThis.__rafQueue;
  const t0 = performance.now();
  const runFrame = (ts) => { const batch = queue.splice(0); for (const cb of batch) { try { cb(ts); } catch (_) {} } };
  runFrame(t0 + 100);
  // find arc calls with ball radius ~6 (ballRpx = r*3 = 6)
  const ballArcs = arcs.filter((a) => Math.abs(a[2] - 6) < 0.5);
  assert.ok(ballArcs.length > 0, "ball arc should be drawn");
  const offCenter = ballArcs.some((a) => Math.abs(a[0] - 480) > 1);
  assert.ok(offCenter, "wallEffect should displace sphere horizontally away from CX");
  view.destroy();
});

test("stokes view: destroy cleans up", async () => {
  globalThis.__roDisconnects = 0;
  globalThis.__rafCanceled = 0;
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = container.querySelector("[data-interactive-handle]");
  const beforeListeners = (handle._listeners.get("pointerdown") || []).length +
    (handle._listeners.get("keydown") || []).length;
  assert.ok(beforeListeners > 0);
  view.destroy();
  const afterListeners = (handle._listeners.get("pointerdown") || []).length +
    (handle._listeners.get("keydown") || []).length;
  assert.equal(afterListeners, 0, "listeners should be removed");
  assert.ok(globalThis.__roDisconnects > 0, "RO should disconnect");
  assert.ok(globalThis.__rafCanceled > 0, "rAF should cancel");
});

test("stokes view: loupe ticks reflect radius change", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  view.render(state, null);
  const loupe = container.querySelector("[data-loupe]");
  const lines1 = loupe.querySelectorAll("line");
  const xs1 = Array.from(lines1).map((l) => l.getAttribute("x1"));
  const state2 = { ...state, ballRadiusMm: 4 };
  api.getState = () => state2;
  view.render(state2, null);
  const lines2 = loupe.querySelectorAll("line");
  const xs2 = Array.from(lines2).map((l) => l.getAttribute("x1"));
  // sleeve labels should change; check text content changed
  const texts1 = Array.from(loupe.querySelectorAll("text")).map((t) => t.textContent).join("|");
  // re-render state1 to compare
  api.getState = () => state;
  view.render(state, null);
  const textsA = Array.from(loupe.querySelectorAll("text")).map((t) => t.textContent).join("|");
  api.getState = () => state2;
  view.render(state2, null);
  const textsB = Array.from(loupe.querySelectorAll("text")).map((t) => t.textContent).join("|");
  assert.notEqual(textsA, textsB, "loupe should update on radius change");
  view.destroy();
});

test("stokes view: markALabel and handleG separated", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  view.render(state, null);
  const handle = container.querySelector("[data-interactive-handle]");
  const handleX = parseFloat((handle.getAttribute("transform") || "").match(/translate\(([-\d.]+)/)?.[1] || "0");
  // find Mark A label
  const texts = container.querySelectorAll("text");
  let labelX = null;
  for (const t of texts) {
    if ((t.textContent || "").trim() === "Mark A") {
      labelX = parseFloat(t.getAttribute("x"));
    }
  }
  assert.ok(labelX !== null, "Mark A label should exist");
  assert.ok(Math.abs(labelX - handleX) >= 40, `label and handle too close: ${labelX} vs ${handleX}`);
  view.destroy();
});

test("stokes view: mounted stopwatch timeS uses fallDistanceM / terminalVelocityMPerS", async () => {
  const sim = await import("../labs/physics/phy-11-stokes-viscosity/sim.js");
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const st = sim.createInitialState({ fallDistanceCm: 20 });
  const d = sim.evaluate(st);
  const container = document.createElement("div");
  const view = mod.mount(container, makeApi(st));
  view.render(st, d);
  const texts = container.querySelectorAll("text").map((t) => String(t.textContent || "").trim());
  const hLine = texts.find((t) => /^h = [\d.]+ cm$/.test(t));
  assert.ok(hLine, "expected live h = ... cm label");
  const hCm = Number(hLine.match(/([\d.]+)/)[1]);
  const expectedTimeS = (hCm / 100) / d.terminalVelocityMPerS;
  const lcdText = texts.find((t) => /^\d{2}:\d{2}\.\d{2}$/.test(t));
  assert.ok(lcdText, `expected mounted stopwatch MM:SS.cc LCD text, got: ${texts.slice(0, 12).join(", ")}`);
  const [mm, ss] = lcdText.split(":");
  const actualTimeS = Number(mm) * 60 + Number(ss);
  assert.ok(
    Math.abs(actualTimeS - expectedTimeS) <= 0.02,
    `stopwatch LCD ${lcdText} (${actualTimeS}s) diverged from h/v_t (${expectedTimeS.toFixed(3)}s)`
  );
  view.destroy();
});