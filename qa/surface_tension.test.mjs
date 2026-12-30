import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-11-surface-tension-capillary");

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
        ctx._lineToCalls = [];
        const origLineTo = ctx.lineTo.bind(ctx);
        ctx.lineTo = (...a) => { ctx._lineToCalls.push(a); origLineTo(...a); };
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
    dispatch: (a) => { if (a && a.type === "set" && a.key) s[a.key] = a.value; },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
}

// ---------- sim tests ----------
test("capillary sim: default water T in [0.068, 0.078]", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/sim.js");
  const d = mod.evaluate(mod.createInitialState());
  assert.ok(d.surfaceTensionNm >= 0.068 && d.surfaceTensionNm <= 0.078, `T=${d.surfaceTensionNm}`);
});

test("capillary sim: NUMBER_BOUNDS.step quantization", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/sim.js");
  const s0 = mod.createInitialState();
  const s1 = mod.step(s0, { type: "set", key: "capillaryRiseCm", value: 2.97 });
  assert.equal(s1.capillaryRiseCm, 3.0);
  const s2 = mod.step(s0, { type: "set", key: "capillaryRadiusMm", value: 0.54 });
  assert.equal(s2.capillaryRadiusMm, 0.5);
});

test("capillary sim: faults reachable and resetFaults clears", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/sim.js");
  const g = mod.evaluate(mod.createInitialState({ greasy: 1 }));
  assert.ok(g.faults.some((f) => f.code === "greasy_capillary_high_contact_angle"));
  const a = mod.evaluate(mod.createInitialState({ airBubble: 1 }));
  assert.ok(a.faults.some((f) => f.code === "air_bubble_trapped_column"));
  const cleared = mod.step(mod.createInitialState({ greasy: 1, airBubble: 1 }), { type: "resetFaults" });
  assert.equal(mod.evaluate(cleared).faults.length, 0);
});

test("capillary sim: no undeclared faults", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/sim.js");
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const faultCodes = new Set((spec.faults || []).map((f) => f.code));
  // trigger each fault code in sim
  const simFaults = new Set();
  for (const g of [0, 1]) for (const a of [0, 1]) {
    const d = mod.evaluate(mod.createInitialState({ greasy: g, airBubble: a }));
    for (const f of d.faults) simFaults.add(f.code);
  }
  for (const c of simFaults) {
    assert.ok(faultCodes.has(c), `undeclared fault ${c}`);
  }
});

test("capillary sim: spec worked_examples >= 2 no ?", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
  const blob = JSON.stringify(spec.worked_examples);
  assert.ok(!blob.includes("?"), "worked_examples contains ? artifacts");
});

test("capillary sim: content placeholders valid", async () => {
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const blob = JSON.stringify(content);
  const placeholderPattern = /\{\{[^{}]*\}\}/g;
  const scopes = new Set(["latest", "result", "mean"]);
  const matches = [...blob.matchAll(placeholderPattern)];
  assert.ok(matches.length > 0, "expected at least one placeholder");
  for (const m of matches) {
    const inner = m[0].slice(2, -2).trim();
    const parts = inner.split(".");
    const scope = parts[0]?.trim() || "";
    const key = parts[1]?.trim() || "";
    assert.ok(scopes.has(scope), `unknown scope ${scope}`);
    assert.equal(parts.length, 2, `malformed placeholder ${m[0]}`);
    assert.ok(/^[A-Za-z0-9_]+$/.test(key), `bad key ${key}`);
  }
  const without = blob.replace(placeholderPattern, "");
  assert.ok(!without.includes("{{") && !without.includes("}}"), "malformed braces");
});

// ---------- view tests ----------
test("capillary view: mounts bench with handle, loupe, canvas", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 2.96, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  assert.ok(view && typeof view.render === "function");
  assert.ok(container.querySelectorAll("[data-interactive-handle]").length > 0, "missing handle");
  assert.ok(container.querySelectorAll("[data-loupe]").length > 0, "missing loupe");
  assert.ok(container.querySelectorAll("canvas").length > 0, "missing canvas");
  view.destroy();
});

test("capillary view: loupe r >= 110", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 2.96, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const loupes = Array.from(container.querySelectorAll("[data-loupe]"));
  const loupe = loupes.find((l) => { const c = l.querySelector("circle"); return c && Number(c.getAttribute("r")) >= 115; });
  assert.ok(loupe, "missing 110px loupe");
  const circle = loupe.querySelector("circle");
  const r = Number(circle.getAttribute("r"));
  assert.ok(r >= 110, `loupe r=${r} < 110`);
  view.destroy();
});

test("capillary view: handle off capillary centerline (x=360)", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 2.96, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Travelling microscope elevation");
  const transform = handle.getAttribute("transform") || "";
  assert.ok(!/translate\(360,/.test(transform), "handle on capillary centerline");
  view.destroy();
});

test("capillary view: pointer drag updates state", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 2.96, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
  const api = {
    getState: () => state,
    dispatch: (a) => { if (a && a.type === "set" && a.key) state[a.key] = a.value; },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Travelling microscope elevation");
  assert.ok(handle);
  const before = handle.getAttribute("transform");
  const listeners = handle._listeners;
  for (const fn of listeners.get("pointerdown") || []) fn({ pointerId: 1, preventDefault() {} });
  const svg = container.querySelector('svg[aria-label="Capillary rise 960 by 560 bench board"]');
  svg.getBoundingClientRect = () => ({ top: 0, height: 560, left: 0, width: 960 });
  for (const fn of listeners.get("pointermove") || []) fn({ clientY: 300 });
  view.render(state, null);
  const after = handle.getAttribute("transform");
  assert.notEqual(before, after, "transform should change on drag");
  view.destroy();
});

test("capillary view: keydown updates state", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 2.96, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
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
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Travelling microscope elevation");
  const listeners = handle._listeners;
  for (const fn of listeners.get("keydown") || []) fn({ key: "ArrowUp", preventDefault() {} });
  assert.ok(dispatched && dispatched.type === "set", "dispatch should be called on keydown");
  view.destroy();
});

test("capillary view: canvas clip called and no fillText", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 2.96, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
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
  for (const v of [...ctx._fills, ...ctx._strokes]) {
    const s = String(v);
    assert.ok(!s.includes("var("), `fill/stroke should not contain var(: ${s}`);
    assert.ok(s !== "", `fill/stroke should not be empty`);
    assert.ok(!s.startsWith("#"), `fill/stroke should not be raw hex: ${s}`);
    assert.ok(!s.includes("rgba("), `fill/stroke should not be raw rgba: ${s}`);
  }
  view.destroy();
});

test("capillary view: destroy cleans up", async () => {
  globalThis.__roDisconnects = 0;
  globalThis.__rafCanceled = 0;
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 2.96, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Travelling microscope elevation");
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

test("capillary view: loupe ticks update on h change", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 2.96, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  view.render(state, null);
  const loupes2 = Array.from(container.querySelectorAll("[data-loupe]"));
  const loupe = loupes2.find((l) => { const c = l.querySelector("circle"); return c && Number(c.getAttribute("r")) >= 115; });
  const textsA = Array.from(loupe.querySelectorAll("text")).map((t) => t.textContent).join("|");
  const state2 = { ...state, capillaryRiseCm: 5.0 };
  api.getState = () => state2;
  view.render(state2, null);
  const textsB = Array.from(loupe.querySelectorAll("text")).map((t) => t.textContent).join("|");
  assert.notEqual(textsA, textsB, "loupe should update on h change");
  view.destroy();
});

// ---------- extra behavioral tests ----------
test("capillary view: evaluate({}) realistic water default", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/sim.js");
  const d = mod.evaluate(mod.createInitialState({}));
  assert.ok(d.surfaceTensionNm >= 0.068 && d.surfaceTensionNm <= 0.078, `T=${d.surfaceTensionNm}`);
  assert.ok(Math.abs(d.surfaceTensionNm - 0.0739) < 0.002, `T=${d.surfaceTensionNm}`);
  assert.notEqual(d.surfaceTensionNm, 0.2466);
});

test("capillary view: bench T readout matches derived", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const sim = await import("../labs/physics/phy-11-surface-tension-capillary/sim.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 3.0, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const texts = Array.from(container.querySelectorAll("text"));
  const tEl = texts.find((t) => String(t.textContent).trim().startsWith("T ="));
  assert.ok(tEl, "T readout missing");
  const derived = sim.evaluate(state);
  assert.ok(String(tEl.textContent).includes(derived.surfaceTensionNm.toFixed(4)), `readout=${tEl.textContent} derived=${derived.surfaceTensionNm}`);
  view.destroy();
});

test("capillary view: single-fire keydown +0.1", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 3.0, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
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
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Travelling microscope elevation");
  const before = state.capillaryRiseCm;
  const listeners = handle._listeners;
  for (const fn of listeners.get("keydown") || []) fn({ key: "ArrowUp", preventDefault() {} });
  assert.ok(dispatched && dispatched.type === "set", "dispatch should fire");
  assert.ok(Math.abs(state.capillaryRiseCm - (before + 0.1)) < 1e-9, `expected +0.1 got ${state.capillaryRiseCm - before}`);
  view.destroy();
});

test("capillary view: msBarrel tracks handleG on h change", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 2.0, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Travelling microscope elevation");
  const msBarrel = container.querySelector("rect"); // not reliable; find by width 110
  // find msBarrel by attribute width=110
  let barrel = null;
  for (const r of container.querySelectorAll("rect")) {
    if (r.getAttribute("width") === "110") { barrel = r; break; }
  }
  assert.ok(barrel, "msBarrel missing");
  view.render({ ...state, capillaryRiseCm: 2.0 }, null);
  const y2 = Number(barrel.getAttribute("y"));
  const handleY2 = 200 + (2.0 - 1) * 20;
  assert.equal(y2, handleY2 - 12, "msBarrel should track at 2.0");
  const st4 = { ...state, capillaryRiseCm: 4.0 };
  api.getState = () => st4;
  view.render(st4, null);
  const y4 = Number(barrel.getAttribute("y"));
  const handleY4 = 200 + (4.0 - 1) * 20;
  assert.equal(y4, handleY4 - 12, "msBarrel should track at 4.0");
  view.destroy();
});

test("capillary view: msLabel clear of loupe rim", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 2.96, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const boardSvg = container.querySelector('svg[aria-label="Capillary rise 960 by 560 bench board"]');
  const labels = Array.from(boardSvg.querySelectorAll("text"));
  const msLabel = labels.find((t) => String(t.textContent).trim() === "TRAVELLING MICROSCOPE");
  assert.ok(msLabel, "msLabel missing");
  const x = Number(msLabel.getAttribute("x"));
  const anchor = msLabel.getAttribute("text-anchor");
  assert.equal(anchor, "end", "msLabel should be end-anchored");
  assert.ok(x < 705, `msLabel x=${x} not clear of loupe rim 705`);
  view.destroy();
});

test("capillary view: faultBadge clear of wood base and beakerLabel", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 2.96, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const texts = Array.from(container.querySelectorAll("text"));
  const faultBadge = texts.find((t) => t.getAttribute("fill") === "var(--accent-fault)");
  // faultBadge may have empty text; find by y=542
  let fb = null;
  for (const t of texts) { if (t.getAttribute("y") === "542") { fb = t; break; } }
  assert.ok(fb, "faultBadge at y=542 missing");
  const fbY = Number(fb.getAttribute("y"));
  assert.ok(fbY >= 525, `faultBadge y=${fbY} < 525`);
  // beakerLabel
  let bl = null;
  for (const t of texts) { if (String(t.textContent).trim() === "BEAKER SURFACE (h₂)") { bl = t; break; } }
  assert.ok(bl, "beakerLabel missing");
  const blY = Number(bl.getAttribute("y"));
  assert.ok(Math.abs(fbY - blY) >= 35, `separation ${Math.abs(fbY - blY)} < 35`);
  view.destroy();
});

test("capillary view: concave meniscus sign", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 3.0, contactAngleDeg: 0, greasy: false, airBubble: false };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  view.render(state, null);
  const paths = Array.from(container.querySelectorAll("path"));
  const meniscus = paths.find((p) => String(p.getAttribute("d") || "").startsWith("M 354"));
  assert.ok(meniscus, "meniscus path missing");
  const d = meniscus.getAttribute("d");
  const m = d.match(/M\s+\S+\s+(\S+)\s+Q\s+\S+\s+(\S+)/);
  assert.ok(m, `bad meniscus d: ${d}`);
  const wallY = Number(m[1]);
  const ctrlY = Number(m[2]);
  assert.ok(ctrlY > wallY, `concave meniscus: ctrlY ${ctrlY} <= wallY ${wallY}`);
  // greasy flatter
  const stateG = { ...state, greasy: true };
  api.getState = () => stateG;
  view.render(stateG, null);
  const paths2 = Array.from(container.querySelectorAll("path"));
  const men2 = paths2.find((p) => String(p.getAttribute("d") || "").startsWith("M 354"));
  const m2 = men2.getAttribute("d").match(/M\s+\S+\s+(\S+)\s+Q\s+\S+\s+(\S+)/);
  const sagClean = ctrlY - wallY;
  const sagGreasy = Number(m2[2]) - Number(m2[1]);
  assert.ok(sagGreasy < sagClean, `greasy sag ${sagGreasy} not flatter than clean ${sagClean}`);
  view.destroy();
});

test("capillary view: greasy/airBubble canvas inside clip and airBubble radius", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 3.0, contactAngleDeg: 0, greasy: true, airBubble: true };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const canvas = container.querySelector("canvas");
  const ctx = canvas.getContext();
  ctx._clipCalls = 0;
  const arcsBefore = ctx._arcs.length;
  const queue = globalThis.__rafQueue;
  const t0 = performance.now();
  const runFrame = (ts) => { const batch = queue.splice(0); for (const cb of batch) { try { cb(ts); } catch (_) {} } };
  runFrame(t0 + 100);
  assert.ok(ctx._clipCalls > 0, "ctx.clip should be called");
  // airBubble radius < 5 (bore half width ~5)
  const newArcs = ctx._arcs.slice(arcsBefore).filter((a) => a && a.length >= 4);
  assert.ok(newArcs.length > 0, "airBubble arc should be drawn");
  const r = newArcs[newArcs.length - 1][2];
  assert.ok(r <= 5, `airBubble radius ${r} >= bore half width`);
  view.destroy();
});

test("capillary view: microscope receives mm", async () => {
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 3.0, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  // microscope mount renders focus mm; search text for 30.00
  const allText = Array.from(container.querySelectorAll("text")).map((t) => String(t.textContent)).join(" | ");
  assert.ok(allText.includes("30.00") || allText.includes("30.0"), `microscope mm not found: ${allText.slice(0,200)}`);
  view.destroy();
});

test("capillary view: rAF shimmer monotonic + scaling + color spy + destroy", async () => {
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  globalThis.__roDisconnects = 0;
  globalThis.__rafCanceled = 0;
  const mod = await import("../labs/physics/phy-11-surface-tension-capillary/view.js");
  const state = { capillaryRadiusMm: 0.5, capillaryRiseCm: 2.96, contactAngleDeg: 0, greasy: 0, airBubble: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const canvas = container.querySelector("canvas");
  canvas.getBoundingClientRect = () => ({ top: 0, left: 0, width: 1000, height: 400, right: 1000, bottom: 400 });
  const ctx = canvas.getContext();
  ctx._clipCalls = 0;
  ctx._fillTextCalls = 0;
  const fillsBefore = ctx._fills.length;
  const queue = globalThis.__rafQueue;
  const t0 = performance.now();
  const runFrame = (ts) => { const batch = queue.splice(0); for (const cb of batch) { try { cb(ts); } catch (_) {} } };
  runFrame(t0 + 100);
  const ys1 = ctx._lineToCalls.map(([, y]) => y);
  const ops1 = JSON.stringify(ctx._lineToCalls);
  ctx._lineToCalls = [];
  runFrame(t0 + 600);
  const ys2 = ctx._lineToCalls.map(([, y]) => y);
  const ops2 = JSON.stringify(ctx._lineToCalls);
  assert.ok(ys1.length > 0 && ys2.length > 0, "expected shimmer draw calls in both rAF frames");
  assert.notEqual(ops1, ops2, "rAF shimmer coordinates must advance between t0+100 and t0+600");
  assert.ok(ys1.some((y, idx) => Math.abs((ys2[idx] ?? y) - y) > 1e-6) || ops1 !== ops2, "shimmer Y should change across frames");
  assert.equal(ctx._fillTextCalls, 0, "no ctx.fillText");
  for (const v of [...ctx._fills, ...ctx._strokes]) {
    const s = String(v);
    assert.ok(!s.includes("var("), `fill/stroke contains var(: ${s}`);
    assert.ok(s !== "", `fill/stroke empty`);
    assert.ok(!s.startsWith("#"), `raw hex: ${s}`);
    assert.ok(!s.includes("rgba("), `raw rgba: ${s}`);
  }
  // destroy
  const handle = Array.from(container.querySelectorAll("[data-interactive-handle]")).find((h) => h.getAttribute("aria-label") === "Travelling microscope elevation");
  const beforeL = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.ok(beforeL > 0);
  view.destroy();
  const afterL = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.equal(afterL, 0, "listeners should be removed");
  assert.ok(globalThis.__roDisconnects > 0, "RO should disconnect");
  assert.ok(globalThis.__rafCanceled > 0, "rAF should cancel");
});