import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-09-archimedes-buoyancy");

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

// ---------- sim tests ----------
test("archimedes sim: relativeDensityWater equals relativeDensityToLiquid in water", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/sim.js");
  const d = mod.evaluate(mod.createInitialState({ weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000 }));
  assert.ok(Math.abs(d.relativeDensityWater - d.relativeDensityToLiquid) < 1e-9);
});

test("archimedes sim: relativeDensityWater distinct in non-water liquid", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/sim.js");
  const d = mod.evaluate(mod.createInitialState({ weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1150 }));
  const rhoSolid = (10 * 1150) / 4;
  assert.ok(Math.abs(d.relativeDensityWater - rhoSolid / 1000) < 1e-6);
  assert.ok(Math.abs(d.relativeDensityToLiquid - rhoSolid / 1150) < 1e-6);
  assert.ok(Math.abs(d.relativeDensityWater - d.relativeDensityToLiquid) > 1e-6);
});

test("archimedes sim: createInitialState clamps out-of-bounds", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/sim.js");
  const s = mod.createInitialState({ weightAirN: 99, weightWaterN: -5, liquidDensityKgM3: 100 });
  assert.equal(s.weightAirN, 20);
  assert.equal(s.weightWaterN, 0);
  assert.equal(s.liquidDensityKgM3, 800);
});

test("archimedes sim: faults reachable and resetFaults clears", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/sim.js");
  const g = mod.evaluate(mod.createInitialState({ touchingBottom: 1 }));
  assert.ok(g.faults.some((f) => f.code === "solid_touching_beaker_bottom"));
  const a = mod.evaluate(mod.createInitialState({ spoutNotPrimed: 1 }));
  assert.ok(a.faults.some((f) => f.code === "overflow_spout_not_primed"));
  const cleared = mod.step(mod.createInitialState({ touchingBottom: 1, spoutNotPrimed: 1 }), { type: "resetFaults" });
  assert.equal(mod.evaluate(cleared).faults.length, 0);
});

test("archimedes sim: spec worked_examples >= 2", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
});

test("archimedes sim: content placeholders valid", async () => {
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

// ---------- view tests ----------
test("archimedes view: mounts bench with handle, loupe, canvas, spring balance", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  assert.ok(view && typeof view.render === "function");
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  assert.ok(boardSvg, "board svg missing");
  assert.ok(container.querySelectorAll("[data-interactive-handle]").length > 0, "missing handle");
  assert.ok(container.querySelectorAll("[data-loupe]").length > 0, "missing loupe");
  assert.ok(container.querySelectorAll("canvas").length > 0, "missing canvas");
  view.destroy();
});

test("archimedes view: loupe r >= 110", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  const loupes = Array.from(boardSvg.querySelectorAll("[data-loupe]"));
  const loupe = loupes.find((l) => { const c = l.querySelector("circle"); return c && Number(c.getAttribute("r")) >= 110; });
  assert.ok(loupe, "missing 110px loupe");
  view.destroy();
});

test("archimedes view: pointer drag updates state and handle transform", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = {
    getState: () => state,
    dispatch: (a) => { if (a && a.type === "set" && a.key) state[a.key] = a.value; },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Immersion depth");
  assert.ok(handle);
  const before = handle.getAttribute("transform");
  const listeners = handle._listeners;
  for (const fn of listeners.get("pointerdown") || []) fn({ pointerId: 1, preventDefault() {} });
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  boardSvg.getBoundingClientRect = () => ({ top: 0, height: 560, left: 0, width: 960 });
  for (const fn of listeners.get("pointermove") || []) fn({ clientY: 250 });
  view.render(state, null);
  const after = handle.getAttribute("transform");
  assert.notEqual(before, after, "transform should change on drag");
  view.destroy();
});

test("archimedes view: single-fire keydown moves one step", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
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
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Immersion depth");
  const listeners = handle._listeners;
  const before = state.weightWaterN;
  for (const fn of listeners.get("keydown") || []) fn({ key: "ArrowUp", preventDefault() {} });
  assert.ok(dispatched && dispatched.type === "set");
  assert.ok(Math.abs(state.weightWaterN - (before + 0.1)) < 1e-9, `expected +0.1 got ${state.weightWaterN - before}`);
  view.destroy();
});

test("archimedes view: bench readouts match derived", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const sim = await import("../labs/physics/phy-09-archimedes-buoyancy/sim.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  const texts = Array.from(boardSvg.querySelectorAll("text")).map((t) => String(t.textContent));
  const derived = sim.evaluate(state);
  assert.ok(texts.some((t) => t.includes(derived.buoyantForceN.toFixed(2))), "F_B readout missing");
  view.destroy();
});

test("archimedes view: faultBadge below wood base", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  const texts = Array.from(boardSvg.querySelectorAll("text"));
  let fb = null;
  for (const t of texts) { if (t.getAttribute("y") === "542") { fb = t; break; } }
  assert.ok(fb, "faultBadge at y=542 missing");
  view.destroy();
});

test("archimedes view: canvas clip, no fillText, color spy, destroy", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  globalThis.__roDisconnects = 0;
  globalThis.__rafCanceled = 0;
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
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
  assert.equal(ctx._fillTextCalls, 0, "no ctx.fillText");
  for (const v of [...ctx._fills, ...ctx._strokes]) {
    const s = String(v);
    assert.ok(!s.includes("var("), `fill/stroke contains var(: ${s}`);
    assert.ok(s !== "", `fill/stroke empty`);
    assert.ok(!s.startsWith("#"), `raw hex: ${s}`);
    assert.ok(!s.includes("rgba("), `raw rgba: ${s}`);
  }
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Immersion depth");
  const beforeL = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.ok(beforeL > 0);
  view.destroy();
  const afterL = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.equal(afterL, 0, "listeners should be removed");
  assert.ok(globalThis.__roDisconnects > 0, "RO should disconnect");
  assert.ok(globalThis.__rafCanceled > 0, "rAF should cancel");
});

test("archimedes view: loupe renders contrasting dial and updates on immersion", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  const loupe = Array.from(boardSvg.querySelectorAll("[data-loupe]")).find((l) => { const c = l.querySelector("circle"); return c && Number(c.getAttribute("r")) >= 110; });
  assert.ok(loupe);
  const circle = loupe.querySelector("circle");
  assert.equal(circle.getAttribute("fill"), "var(--inst-face)");
  // update immersion
  const state2 = { ...state, weightWaterN: 4 };
  api.getState = () => state2;
  view.render(state2, null);
  assert.notEqual(loupe.getAttribute("data-loupe-value"), "6.00");
  view.destroy();
});

// ---------- new behavioral tests (S1-10 round 2) ----------
test("archimedes sim: liquidDensity step quantization 1015 -> 1020 in createInitialState", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/sim.js");
  const s = mod.createInitialState({ liquidDensityKgM3: 1015 });
  assert.equal(s.liquidDensityKgM3, 1020);
});

test("archimedes sim: liquidDensity step quantization 1015 -> 1020 in step", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/sim.js");
  const base = mod.createInitialState({ liquidDensityKgM3: 1000 });
  const s = mod.step(base, { type: "set", key: "liquidDensityKgM3", value: 1015 });
  assert.equal(s.liquidDensityKgM3, 1020);
});

test("archimedes sim: evaluate({}) default returns F_b=4 and RD_water=2.5", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/sim.js");
  const d = mod.evaluate({});
  assert.equal(d.buoyantForceN, 4);
  assert.ok(Math.abs(d.relativeDensityWater - 2.5) < 1e-9);
});

test("archimedes sim: observationRow exposes unique relativeDensityToLiquid key", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/sim.js");
  const row = mod.captureReading(mod.createInitialState({ weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000 }));
  assert.ok(row && Object.hasOwn(row, "relativeDensityToLiquid"));
  const keys = Object.keys(row).filter((k) => k === "relativeDensityToLiquid");
  assert.equal(keys.length, 1);
  assert.ok(Math.abs(row.relativeDensityToLiquid - 2.5) < 1e-9);
});

test("archimedes view: beaker label is OVERFLOW BEAKER (no h2)", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  const texts = Array.from(boardSvg.querySelectorAll("text")).map((t) => String(t.textContent));
  assert.ok(texts.includes("OVERFLOW BEAKER"), "OVERFLOW BEAKER label missing");
  assert.ok(!texts.some((t) => t.includes("h₂")), "h2 label should be gone");
  // loupe title
  assert.ok(texts.includes("SPRING SCALE"), "SPRING SCALE title missing");
  view.destroy();
});

test("archimedes view: block lowers downward as immersion increases", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  function blockY() {
    const rects = Array.from(boardSvg.querySelectorAll("rect"));
    const b = rects.find((r) => r.getAttribute("width") === "44" && r.getAttribute("height") === "56");
    return Number(b.getAttribute("y"));
  }
  view.render(state, null);
  const y0 = blockY();
  const state2 = { ...state, weightWaterN: 2 };
  api.getState = () => state2;
  view.render(state2, null);
  const y1 = blockY();
  assert.ok(y1 > y0, `block should lower: ${y0} -> ${y1}`);
  // submerged: topY > surface(320)+? at full immersion (ww near 0)
  const state3 = { ...state, weightWaterN: 0.1 };
  api.getState = () => state3;
  view.render(state3, null);
  const yFull = blockY();
  assert.ok(yFull > 320, `full immersion block topY should be > 320, got ${yFull}`);
  view.destroy();
});

test("archimedes view: touchingBottom seats block on beaker floor (414)", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 1, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  const rects = Array.from(boardSvg.querySelectorAll("rect"));
  const b = rects.find((r) => r.getAttribute("width") === "44" && r.getAttribute("height") === "56");
  assert.equal(Number(b.getAttribute("y")), 414);
  view.destroy();
});

test("archimedes view: handle lowers downward as immersion increases", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Immersion depth");
  view.render(state, null);
  const y0 = Number(String(handle.getAttribute("transform")).match(/translate\([^,]+,\s*([^)]+)\)/)[1]);
  const state2 = { ...state, weightWaterN: 2 };
  api.getState = () => state2;
  view.render(state2, null);
  const y1 = Number(String(handle.getAttribute("transform")).match(/translate\([^,]+,\s*([^)]+)\)/)[1]);
  assert.ok(y1 > y0, `handle should lower: ${y0} -> ${y1}`);
  view.destroy();
});

test("archimedes view: cord attached to moving arm (x=420) and block top", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  const lines = Array.from(boardSvg.querySelectorAll("line"));
  // cord: copper stroke, vertical
  const cord = lines.find((l) => l.getAttribute("stroke") === "var(--inst-copper)" && l.getAttribute("x1") === l.getAttribute("x2"));
  assert.ok(cord, "cord missing");
  const cx = Number(cord.getAttribute("x1"));
  assert.equal(cx, 420);
  // arm: bezel stroke, x2=430
  const arm = lines.find((l) => l.getAttribute("stroke") === "var(--inst-bezel)" && l.getAttribute("stroke-width") === "4");
  assert.ok(arm, "arm missing");
  const ax1 = Number(arm.getAttribute("x1"));
  const ax2 = Number(arm.getAttribute("x2"));
  assert.ok(ax1 <= cx && cx <= ax2, `cord x ${cx} not within arm [${ax1},${ax2}]`);
  // lockstep y
  const armY = Number(arm.getAttribute("y1"));
  assert.equal(Number(cord.getAttribute("y1")), armY);
  const rects = Array.from(boardSvg.querySelectorAll("rect"));
  const block = rects.find((r) => r.getAttribute("width") === "44" && r.getAttribute("height") === "56");
  assert.equal(Number(cord.getAttribute("y2")), Number(block.getAttribute("y")));
  view.destroy();
});

test("archimedes view: keydown ArrowDown increases immersion (decreases W)", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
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
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Immersion depth");
  const listeners = handle._listeners;
  const before = state.weightWaterN;
  for (const fn of listeners.get("keydown") || []) fn({ key: "ArrowDown", preventDefault() {} });
  assert.ok(dispatched && dispatched.type === "set");
  assert.ok(state.weightWaterN < before, `ArrowDown should decrease W: ${state.weightWaterN} vs ${before}`);
  view.destroy();
});

test("archimedes view: pointer drag downward increases immersion", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = {
    getState: () => state,
    dispatch: (a) => { if (a && a.type === "set" && a.key) state[a.key] = a.value; },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Immersion depth");
  const listeners = handle._listeners;
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  boardSvg.getBoundingClientRect = () => ({ top: 0, height: 560, left: 0, width: 960 });
  for (const fn of listeners.get("pointerdown") || []) fn({ pointerId: 1, preventDefault() {} });
  const before = state.weightWaterN;
  for (const fn of listeners.get("pointermove") || []) fn({ clientY: 400 });
  assert.ok(state.weightWaterN < before, `drag down should decrease W: ${state.weightWaterN} vs ${before}`);
  view.destroy();
});

test("archimedes view: spring scale title in loupe", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  const texts = Array.from(boardSvg.querySelectorAll("text")).map((t) => String(t.textContent));
  assert.ok(texts.includes("SPRING SCALE"));
  view.destroy();
});

test("archimedes view: fault draws clipped, no fillText, destroy drops listeners", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  globalThis.__roDisconnects = 0;
  globalThis.__rafCanceled = 0;
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 1, spoutNotPrimed: 1 };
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
  assert.ok(ctx._clipCalls >= 2, "clip should be called (liquid + fault)");
  assert.equal(ctx._fillTextCalls, 0, "no ctx.fillText");
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Immersion depth");
  view.destroy();
  const afterL = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.equal(afterL, 0, "listeners should be removed");
  assert.ok(globalThis.__roDisconnects > 0);
  assert.ok(globalThis.__rafCanceled > 0);
});

test("archimedes view: canvas shimmer differs across frames", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const canvas = container.querySelector("canvas");
  const ctx = canvas.getContext();
  const frameCalls = [];
  let cur = null;
  const origLineTo = ctx.lineTo.bind(ctx);
  ctx.lineTo = (...a) => { if (cur) cur.push(a.slice()); origLineTo(...a); };
  const queue = globalThis.__rafQueue;
  const t0 = performance.now();
  // frame 1
  cur = [];
  frameCalls.push(cur);
  let batch = queue.splice(0);
  for (const cb of batch) { try { cb(t0 + 100); } catch (_) {} }
  // frame 2 (newly scheduled)
  cur = [];
  frameCalls.push(cur);
  batch = queue.splice(0);
  for (const cb of batch) { try { cb(t0 + 600); } catch (_) {} }
  view.destroy();
  assert.ok(frameCalls.length === 2);
  assert.ok(frameCalls[0].length > 0, "frame1 should draw");
  assert.ok(frameCalls[1].length > 0, "frame2 should draw");
  // shimmer y values should differ due to time-dependent sin
  const sig1 = JSON.stringify(frameCalls[0]);
  const sig2 = JSON.stringify(frameCalls[1]);
  assert.notEqual(sig1, sig2, "frames should differ");
});

test("archimedes spec: worked_examples >= 2 and no ? placeholders", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
  const blob = JSON.stringify(spec.worked_examples);
  assert.ok(!blob.includes("?"), "worked_examples contains ? placeholder");
});

test("archimedes view: blockLabel clears beakerLabel on floor contact", async () => {
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 1, spoutNotPrimed: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Archimedes buoyancy 960 by 560 bench board"]');
  view.render(state, null);
  const texts = Array.from(boardSvg.querySelectorAll("text"));
  const blockLabel = texts.find((t) => String(t.textContent).startsWith("m ="));
  const beakerLabel = texts.find((t) => String(t.textContent) === "OVERFLOW BEAKER");
  assert.ok(blockLabel, "blockLabel missing");
  assert.ok(beakerLabel, "beakerLabel missing");
  const blockY = Number(blockLabel.getAttribute("y"));
  const beakerY = Number(beakerLabel.getAttribute("y"));
  assert.ok(blockY < 465, `blockLabel y ${blockY} should be < 465`);
  assert.ok(Math.abs(blockY - beakerY) >= 24, `blockLabel ${blockY} too close to beakerLabel ${beakerY}`);
  view.destroy();
});

test("archimedes view: runtime non-16:9 (1000x400) canvas scaling", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-09-archimedes-buoyancy/view.js");
  const state = { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: 0, spoutNotPrimed: 0 };
  const api = makeApi(state);
  globalThis.__rafQueue = [];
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
  assert.ok(Math.abs(scales[0][0] - scale) < 1e-9, `scale x expected ${scale}, got ${scales[0][0]}`);
  assert.ok(Math.abs(scales[0][1] - scale) < 1e-9, `scale y expected ${scale}, got ${scales[0][1]}`);
  const ox = (1000 - 960 * scale) / 2;
  const oy = (400 - 560 * scale) / 2;
  assert.ok(translates.length > 0, "ctx.translate should be called");
  assert.ok(Math.abs(translates[0][0] - ox) < 1e-6, `ox expected ${ox}, got ${translates[0][0]}`);
  assert.ok(Math.abs(translates[0][1] - oy) < 1e-6, `oy expected ${oy}, got ${translates[0][1]}`);
  view.destroy();
});