import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-11-hookes-law-spring");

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
    dispatch: (a) => {
      if (a && a.type === "set" && a.key) s[a.key] = a.value;
      if (a && a.type === "toggle" && a.key) s[a.key] = s[a.key] ? 0 : 1;
      if (a && a.type === "resetFaults") { s.permanentSetCm = 0; s.parallax = 0; s.mirrorAligned = 1; }
    },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
}

const STATE = { loadN: 2, elasticLimitN: 8, springConstantNm: 50, parallax: 0, mirrorAligned: 1 };

test("hookes sim: step(null) safe", async () => {
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/sim.js");
  const next = mod.step(null, { type: "set", key: "loadN", value: 4 });
  assert.ok(next && typeof next === "object");
});

test("hookes sim: summarize(singleObj) safe", async () => {
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/sim.js");
  const row = mod.captureReading(mod.createInitialState());
  const s = mod.summarize(row);
  assert.ok(s && Array.isArray(s.items));
});

test("hookes sim: resetFaults preserves loadN", async () => {
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/sim.js");
  const state = mod.createInitialState({ loadN: 6, elasticLimitN: 5 });
  const exceeded = mod.step(state, { type: "set", key: "loadN", value: 9 });
  const cleared = mod.step(exceeded, { type: "resetFaults" });
  assert.equal(cleared.loadN, 9);
  assert.equal(cleared.permanentSetCm, 0);
  assert.ok(mod.evaluate(cleared).extensionCm > 0);
});

test("hookes sim: faults reachable and resetFaults clears", async () => {
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/sim.js");
  const g = mod.evaluate(mod.createInitialState({ loadN: 10, elasticLimitN: 8 }));
  assert.ok(g.faults.some((f) => f.code === "exceeded_elastic_limit_permanent_set"));
  const p = mod.evaluate(mod.createInitialState({ parallax: 1, mirrorAligned: 0 }));
  assert.ok(p.faults.some((f) => f.code === "parallax_mirror_scale_error"));
  const z = mod.evaluate(mod.createInitialState({ loadN: 0, springConstantNm: 50, permanentSetCm: 0 }));
  assert.ok(z.faults.some((f) => f.code === "invalid_zero_extension"));
  const cleared = mod.step(mod.createInitialState({ loadN: 10, elasticLimitN: 8, parallax: 1, mirrorAligned: 0 }), { type: "resetFaults" });
  assert.ok(!mod.evaluate(cleared).faults.some((f) => f.code === "parallax_mirror_scale_error"));
});

test("hookes sim: 100x N/m vs N/cm", async () => {
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/sim.js");
  const state = mod.createInitialState({ loadN: 4, springConstantNm: 50 });
  const d = mod.evaluate(state);
  assert.ok(Math.abs(d.springConstantNPerM - d.springConstantNPerCm * 100) < 1e-9);
});

test("hookes view: mounts bench with handle, loupe, canvas", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
  const api = makeApi(STATE);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  assert.ok(view && typeof view.render === "function");
  const boardSvg = container.querySelector('svg[aria-label="Hooke\'s law spring 960 by 560 bench board"]');
  assert.ok(boardSvg, "board svg missing");
  assert.ok(container.querySelectorAll("[data-interactive-handle]").length > 0, "missing handle");
  assert.ok(container.querySelectorAll("[data-loupe]").length > 0, "missing loupe");
  assert.ok(container.querySelectorAll("canvas").length > 0, "missing canvas");
  view.destroy();
});

test("hookes view: loupe r >= 110", async () => {
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
  const api = makeApi(STATE);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Hooke\'s law spring 960 by 560 bench board"]');
  const loupes = Array.from(boardSvg.querySelectorAll("[data-loupe]"));
  const loupe = loupes.find((l) => { const c = l.querySelector("circle"); return c && Number(c.getAttribute("r")) >= 110; });
  assert.ok(loupe, "missing 110px loupe");
  view.destroy();
});

test("hookes view: pointer drag changes load", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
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
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Load F");
  assert.ok(handle);
  const listeners = handle._listeners;
  const boardSvg = container.querySelector('svg[aria-label="Hooke\'s law spring 960 by 560 bench board"]');
  boardSvg.getBoundingClientRect = () => ({ top: 0, height: 560, left: 0, width: 960 });
  for (const fn of listeners.get("pointerdown") || []) fn({ pointerId: 1, preventDefault() {} });
  const before = state.loadN;
  for (const fn of listeners.get("pointermove") || []) fn({ clientY: 200 });
  assert.notEqual(state.loadN, before, "load should change on drag");
  view.destroy();
});

test("hookes view: single-fire keydown moves one step", async () => {
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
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
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Load F");
  const listeners = handle._listeners;
  const before = state.loadN;
  for (const fn of listeners.get("keydown") || []) fn({ key: "ArrowDown", preventDefault() {} });
  assert.ok(dispatched && dispatched.type === "set");
  assert.equal(state.loadN, before + 0.1);
  view.destroy();
});

test("hookes view: canvas clip, no fillText, color spy, destroy", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  globalThis.__roDisconnects = 0;
  globalThis.__rafCanceled = 0;
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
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
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Load F");
  const beforeL = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.ok(beforeL > 0);
  view.destroy();
  const afterL = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.equal(afterL, 0, "listeners should be removed");
  assert.ok(globalThis.__roDisconnects > 0, "RO should disconnect");
  assert.ok(globalThis.__rafCanceled > 0, "rAF should cancel");
});

test("hookes view: faultBadge at y=542", async () => {
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
  const api = makeApi(STATE);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Hooke\'s law spring 960 by 560 bench board"]');
  const texts = Array.from(boardSvg.querySelectorAll("text"));
  let fb = null;
  for (const t of texts) { if (t.getAttribute("y") === "542") { fb = t; break; } }
  assert.ok(fb, "faultBadge at y=542 missing");
  view.destroy();
});

test("hookes sim: spec fault_state activates real fault", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/sim.js");
  const state = mod.createInitialState();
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
  const d = mod.evaluate(state);
  assert.ok(d.faults.length > 0, "fault_state should activate a real fault");
});

test("hookes sim: spec worked_examples >= 2 no ?", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
  const blob = JSON.stringify(spec.worked_examples);
  assert.ok(!blob.includes("?"), "worked_examples contains ? artifacts");
});

test("hookes content: placeholders valid", async () => {
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const blob = JSON.stringify(content);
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

// ---- Round 2 behavioral tests ----

test("hookes round2: evaluate({}) zero-fault default", async () => {
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/sim.js");
  const d = mod.evaluate({});
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
});

test("hookes round2: 4+ distinct elastic points & permanent set persistence", async () => {
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/sim.js");
  const loads = [1, 2, 4, 6];
  const exts = loads.map((F) => mod.evaluate(mod.createInitialState({ loadN: F, springConstantNm: 50 })).extensionCm);
  const distinct = new Set(exts.map((v) => v.toFixed(6)));
  assert.equal(distinct.size, loads.length);
  // unload yielded spring keeps fault
  let state = mod.createInitialState({ loadN: 2, elasticLimitN: 5, springConstantNm: 50 });
  state = mod.step(state, { type: "set", key: "loadN", value: 9 });
  assert.ok(state.permanentSetCm > 0);
  state = mod.step(state, { type: "set", key: "loadN", value: 0 });
  const d = mod.evaluate(state);
  assert.ok(d.faults.length > 0);
  assert.equal(d.canLog, false);
  const cleared = mod.step(state, { type: "resetFaults" });
  assert.ok(!mod.evaluate(cleared).faults.some((f) => f.code === "permanent_set_residual"));
  assert.equal(cleared.permanentSetCm, 0);
});

test("hookes round2: SpringBalance reading matches loadN", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
  const state = { loadN: 2, elasticLimitN: 8, springConstantNm: 50, parallax: 0, mirrorAligned: 1 };
  const api = {
    getState: () => state,
    dispatch: (a) => { if (a && a.type === "set" && a.key) state[a.key] = a.value; },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  function collectText(node, out) {
    if (!node) return;
    if (typeof node.textContent === "string") out.push(node.textContent);
    for (const c of (node._children || [])) collectText(c, out);
  }
  const texts1 = [];
  collectText(container, texts1);
  assert.ok(texts1.some((t) => t.includes("2.0 N")), "expected 2.0 N at loadN=2");
  state.loadN = 4;
  view.render(state, {});
  const texts2 = [];
  collectText(container, texts2);
  assert.ok(texts2.some((t) => t.includes("4.0 N")), "expected 4.0 N at loadN=4");
  view.destroy();
});

test("hookes round2: horizontal pointer needle", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
  const state = { loadN: 2, elasticLimitN: 8, springConstantNm: 50, parallax: 0, mirrorAligned: 1 };
  const api = { getState: () => state, dispatch: (a) => { if (a && a.type === "set" && a.key) state[a.key] = a.value; }, logReading: () => {}, playSound: () => {}, showToast: () => {} };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Hooke\'s law spring 960 by 560 bench board"]');
  const lines = Array.from(boardSvg.querySelectorAll("line"));
  // pointer is the line with stroke accent-fault and stroke-width 2.5
  const pointer = lines.find((l) => l.getAttribute("stroke-width") === "2.5");
  assert.ok(pointer, "pointer line missing");
  assert.equal(Number(pointer.getAttribute("y1")), Number(pointer.getAttribute("y2")), "pointer must be horizontal");
  // change load
  state.loadN = 8;
  view.render(state, {});
  const lines2 = Array.from(boardSvg.querySelectorAll("line"));
  const pointer2 = lines2.find((l) => l.getAttribute("stroke-width") === "2.5");
  assert.equal(Number(pointer2.getAttribute("y1")), Number(pointer2.getAttribute("y2")), "pointer must stay horizontal at 8N");
  view.destroy();
});

test("hookes round2: mirror scale downward & loupe clearance", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
  const state = { loadN: 2, elasticLimitN: 8, springConstantNm: 50, parallax: 0, mirrorAligned: 1 };
  const api = { getState: () => state, dispatch: (a) => { if (a && a.type === "set" && a.key) state[a.key] = a.value; }, logReading: () => {}, playSound: () => {}, showToast: () => {} };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Hooke\'s law spring 960 by 560 bench board"]');
  // scale backing rect exists with fill inst-face
  const rects = Array.from(boardSvg.querySelectorAll("rect"));
  const backing = rects.find((r) => r.getAttribute("fill") === "var(--inst-face)" && r.getAttribute("width") === "56");
  assert.ok(backing, "scale backing missing");
  // loupe clearance: backing maxX 625 < 705
  const maxX = Number(backing.getAttribute("x")) + Number(backing.getAttribute("width"));
  assert.ok(maxX >= 640, "scale backing must contain two-digit numerals");
  assert.ok(maxX < 705, "scale must be left of loupe rim");
  // downward: find scale line y2 > y1
  const lines = Array.from(boardSvg.querySelectorAll("line"));
  // scale vertical line x=600
  const scaleLine = lines.find((l) => l.getAttribute("x1") === "600" && l.getAttribute("x2") === "600");
  assert.ok(scaleLine, "vertical scale line missing");
  assert.ok(Number(scaleLine.getAttribute("y2")) > Number(scaleLine.getAttribute("y1")), "scale must increase downward");
  view.destroy();
});

test("hookes round2: visible F handle clear of hanger", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
  const state = { loadN: 2, elasticLimitN: 8, springConstantNm: 50, parallax: 0, mirrorAligned: 1 };
  const api = { getState: () => state, dispatch: (a) => { if (a && a.type === "set" && a.key) state[a.key] = a.value; }, logReading: () => {}, playSound: () => {}, showToast: () => {} };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Load F");
  assert.ok(handle, "handle missing");
  const transform = handle.getAttribute("transform") || "";
  const m = transform.match(/translate\(([-\d.]+)\s+([-\d.]+)\)/);
  assert.ok(m, "handle transform missing");
  const handleX = Number(m[1]);
  const anchorX = 420;
  assert.ok(Math.abs(handleX - anchorX) > 30, "handle must be clear of hanger (anchorX±26)");
  view.destroy();
});

test("hookes round2: ArrowDown increments loadN", async () => {
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
  const state = { loadN: 2, elasticLimitN: 8, springConstantNm: 50, parallax: 0, mirrorAligned: 1 };
  const api = { getState: () => state, dispatch: (a) => { if (a && a.type === "set" && a.key) state[a.key] = a.value; }, logReading: () => {}, playSound: () => {}, showToast: () => {} };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Load F");
  const listeners = handle._listeners;
  const before = state.loadN;
  for (const fn of listeners.get("keydown") || []) fn({ key: "ArrowDown", preventDefault() {} });
  assert.ok(Math.abs(state.loadN - (before + 0.1)) < 1e-9, "ArrowDown should increment loadN by 0.1");
  // ArrowUp decrements
  const before2 = state.loadN;
  for (const fn of listeners.get("keydown") || []) fn({ key: "ArrowUp", preventDefault() {} });
  assert.ok(Math.abs(state.loadN - (before2 - 0.1)) < 1e-9, "ArrowUp should decrement loadN by 0.1");
  view.destroy();
});

test("hookes round2: Canvas yield highlight only when permanentSetCm>0", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
  const state = { loadN: 2, elasticLimitN: 8, springConstantNm: 50, parallax: 0, mirrorAligned: 1, permanentSetCm: 0 };
  const api = { getState: () => state, dispatch: (a) => { if (a && a.type === "set" && a.key) state[a.key] = a.value; }, logReading: () => {}, playSound: () => {}, showToast: () => {} };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const canvas = container.querySelector("canvas");
  const ctx = canvas.getContext();
  const fillRectArgs = [];
  const origFillRect = ctx.fillRect.bind(ctx);
  ctx.fillRect = (...a) => { fillRectArgs.push(a); origFillRect(...a); };
  const q = globalThis.__rafQueue;
  const t0 = performance.now();
  const runFrame = (ts) => { const batch = q.splice(0); for (const cb of batch) { try { cb(ts); } catch (_) {} } };
  runFrame(t0 + 100);
  const before = fillRectArgs.filter((a) => a[0] === 380 && a[2] === 80).length;
  assert.equal(before, 0, "no yield-zone fillRect when permanentSetCm=0");
  state.parallax = 1;
  state.mirrorAligned = 0;
  runFrame(t0 + 300);
  const afterParallax = fillRectArgs.filter((a) => a[0] === 380 && a[2] === 80).length;
  assert.equal(afterParallax, 0, "parallax-only fault must not paint permanent-set yield rect");
  state.permanentSetCm = 5;
  runFrame(t0 + 600);
  const after = fillRectArgs.filter((a) => a[0] === 380 && a[2] === 80).length;
  assert.ok(after > before, "yield-zone fillRect should appear when permanentSetCm>0");
  view.destroy();
});

test("hookes round2: rAF diff, non-16:9 scaling, destroy", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  globalThis.__roDisconnects = 0;
  globalThis.__rafCanceled = 0;
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/view.js");
  const state = { loadN: 4, elasticLimitN: 8, springConstantNm: 50, parallax: 0, mirrorAligned: 1 };
  const api = { getState: () => state, dispatch: (a) => { if (a && a.type === "set" && a.key) state[a.key] = a.value; }, logReading: () => {}, playSound: () => {}, showToast: () => {} };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const canvas = container.querySelector("canvas");
  const ctx = canvas.getContext();
  canvas.clientWidth = 1000;
  canvas.clientHeight = 400;
  canvas.getBoundingClientRect = () => ({ top: 0, left: 0, width: 1000, height: 400, right: 1000, bottom: 400, x: 0, y: 0 });
  const q = globalThis.__rafQueue;
  const t0 = performance.now();
  const runFrame = (ts) => { const batch = q.splice(0); for (const cb of batch) { try { cb(ts); } catch (_) {} } };
  const frame1 = [];
  const frame2 = [];
  let recording = frame1;
  const origMoveTo = ctx.moveTo.bind(ctx);
  const origLineTo = ctx.lineTo.bind(ctx);
  ctx.moveTo = (x, y) => { recording.push(["M", x, y]); origMoveTo(x, y); };
  ctx.lineTo = (x, y) => { recording.push(["L", x, y]); origLineTo(x, y); };
  // scale/translate called
  let scaled = false;
  const origScale = ctx.scale.bind(ctx);
  ctx.scale = (...a) => { if (a[0] !== 1) scaled = true; origScale(...a); };
  runFrame(t0 + 100);
  recording = frame2;
  runFrame(t0 + 600);
  assert.ok(scaled, "ctx.scale should be called for non-16:9");
  assert.ok(frame1.length > 0, "frame1 coords non-empty");
  assert.ok(frame2.length > 0, "frame2 coords non-empty");
  assert.notDeepEqual(frame1, frame2, "coords should differ between frames");
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Load F");
  const beforeL = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.ok(beforeL > 0);
  view.destroy();
  const afterL = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.equal(afterL, 0, "listeners should drop to 0");
  assert.ok(globalThis.__roDisconnects > 0);
  assert.ok(globalThis.__rafCanceled > 0);
});

test("hookes round3: every emitted fault code declared in spec.json", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const declared = new Set((spec.faults || []).map((f) => f.code));
  const mod = await import("../labs/physics/phy-11-hookes-law-spring/sim.js");
  const scenarios = [
    mod.createInitialState({ loadN: 10, elasticLimitN: 8 }),
    mod.createInitialState({ parallax: 1, mirrorAligned: 0 }),
    mod.createInitialState({ loadN: 0, springConstantNm: 50, permanentSetCm: 0 }),
    (() => {
      let s = mod.createInitialState({ loadN: 9, elasticLimitN: 5, springConstantNm: 50 });
      s = mod.step(s, { type: "set", key: "loadN", value: 0 });
      return s;
    })(),
    mod.createInitialState({ loadN: 0, permanentSetCm: 2 }),
  ];
  for (const st of scenarios) {
    const d = mod.evaluate(st);
    for (const f of d.faults || []) {
      assert.ok(declared.has(f.code), `undeclared fault code: ${f.code}`);
    }
  }
});