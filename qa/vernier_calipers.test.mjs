import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-11-vernier-calipers");

if (typeof globalThis.document === "undefined") {
  function selectorMatch(node, sel) {
    if (!node || typeof node !== "object") return false;
    const s = String(sel).trim();
    if (!s) return false;
    if (s.includes(",")) return s.split(",").some((part) => selectorMatch(node, part.trim()));
    const m = s.match(/^([a-zA-Z]+)?\s*\[([^\]=]+)(?:="([^"]*)")?\]$/);
    if (m) {
      const [, tag, attr, val] = m;
      if (tag && String(node.tagName || "").toLowerCase() !== tag.toLowerCase()) return false;
      const actual = typeof node.getAttribute === "function" ? node.getAttribute(attr) : node[attr];
      if (val === undefined) return actual !== null && actual !== undefined;
      return String(actual) === val;
    }
    if (/^[a-zA-Z]+$/.test(s)) return String(node.tagName || "").toLowerCase() === s.toLowerCase();
    return false;
  }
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
      parentNode: null,
      clientWidth: 960,
      clientHeight: 560,
      width: 0,
      height: 0,
      getAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; },
      setAttribute(name, value) { attrs[name] = String(value); },
      removeAttribute(name) { delete attrs[name]; },
      appendChild(child) { children.push(child); if (child && typeof child === "object") child.parentNode = el; return child; },
      append(...xs) { for (const x of xs.flat(Infinity)) { if (x === null || x === undefined) continue; if (typeof x === "string") this.appendChild({ nodeType: 3, textContent: x, parentNode: el }); else this.appendChild(x); } },
      replaceChildren(...xs) { children.length = 0; this.append(...xs); },
      remove() {},
      setPointerCapture() {},
      releasePointerCapture() {},
      focus() {},
      addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
      removeEventListener(type, fn) { const arr = listeners.get(type); if (!arr) return; const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); },
      getBoundingClientRect() { const t = String(this.tagName || "").toLowerCase(); if (t === "circle") { const r = Number(this.getAttribute("r") || 0); if (r > 0) return { x: 0, y: 0, left: 0, top: 0, right: r * 2, bottom: r * 2, width: r * 2, height: r * 2 }; } return { x: 0, y: 0, left: 0, top: 0, right: 960, bottom: 560, width: 960, height: 560 }; },
      getContext() {
        if (this._ctx) return this._ctx;
        const ctx = { fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, rect() {}, quadraticCurveTo() {}, stroke() {}, fill() {}, arc() {}, fillText() {}, strokeRect() {}, save() {}, restore() {}, translate() {}, scale() {}, closePath() {}, clip() {}, setLineDash() {}, ellipse() {}, getImageData() { const d = new Uint8ClampedArray(4); d[3] = 255; return { data: d }; }, lineWidth: 1, font: "", globalAlpha: 1, _fills: [], _strokes: [], _fillRects: [], _clipCalls: 0, _fillTextCalls: 0, _moveToCalls: [], _lineToCalls: [], _scaleCalls: [], _translateCalls: [] };
        Object.defineProperty(ctx, "fillStyle", { get() { return this._fill; }, set(v) { this._fill = v; this._fills.push(v); } });
        Object.defineProperty(ctx, "strokeStyle", { get() { return this._stroke; }, set(v) { this._stroke = v; this._strokes.push(v); } });
        const origClip = ctx.clip.bind(ctx); ctx.clip = () => { ctx._clipCalls += 1; origClip(); };
        const origFillText = ctx.fillText.bind(ctx); ctx.fillText = (...a) => { ctx._fillTextCalls += 1; origFillText(...a); };
        const origMoveTo = ctx.moveTo.bind(ctx); ctx.moveTo = (...a) => { ctx._moveToCalls.push(a); origMoveTo(...a); };
        const origLineTo = ctx.lineTo.bind(ctx); ctx.lineTo = (...a) => { ctx._lineToCalls.push(a); origLineTo(...a); };
        const origScale = ctx.scale.bind(ctx); ctx.scale = (...a) => { ctx._scaleCalls.push(a); origScale(...a); };
        const origTranslate = ctx.translate.bind(ctx); ctx.translate = (...a) => { ctx._translateCalls.push(a); origTranslate(...a); };
        this._ctx = ctx;
        return ctx;
      },
      querySelector(sel) { const all = this.querySelectorAll(sel); return all.length ? all[0] : null; },
      querySelectorAll(sel) { const out = []; const walk = (node) => { for (const c of (node && node._children) || []) { if (c && typeof c === "object") { if (selectorMatch(c, sel)) out.push(c); walk(c); } } }; walk(this); return out; },
      closest(sel) { let cur = this.parentNode; while (cur) { if (selectorMatch(cur, sel)) return cur; cur = cur.parentNode; } return null; },
      parentNode: null,
    };
    Object.defineProperty(el, "textContent", { configurable: true, enumerable: true, get() { return children.map((c) => (typeof c === "string" ? c : (c && c.textContent) || "")).join(""); }, set(v) { children.length = 0; children.push(String(v)); } });
    Object.setPrototypeOf(el, (globalThis.Node || function () {}).prototype || Object.prototype);
    return el;
  }
  globalThis.Node = function () {};
  globalThis.HTMLElement = function () {};
  globalThis.document = { createElement: (tag) => makeEl(tag), createElementNS: (ns, tag) => { const e = makeEl(tag); e.namespaceURI = ns; return e; }, createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }), head: { append() {}, appendChild() {} }, documentElement: { style: {} }, addEventListener() {}, removeEventListener() {}, hidden: false, querySelector: () => null, querySelectorAll: () => [] };
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.performance = { now: () => 1000 };
  globalThis.__rafQueue = [];
  globalThis.requestAnimationFrame = (cb) => { globalThis.__rafQueue.push(cb); return globalThis.__rafQueue.length; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe() {} disconnect() {} };
  globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => "token" });
}

async function loadSim() { return import("../labs/physics/phy-11-vernier-calipers/sim.js"); }
async function loadView() { return import("../labs/physics/phy-11-vernier-calipers/view.js"); }

function makeApi(state) {
  let s = state || {};
  return {
    getState: () => s,
    dispatch(a) {
      if (a && a.type === "set" && a.key) s[a.key] = a.value;
      if (a && a.type === "toggle" && a.key) s[a.key] = s[a.key] ? 0 : 1;
      if (a && a.type === "resetFaults") { s.zeroCorrectionApplied = 1; s.parallaxView = 0; s.eyeAligned = 1; }
    },
    logReading() {},
    playSound() {},
    showToast() {}
  };
}

test("sim: initial state valid & immutable", async () => {
  const m = await loadSim();
  const st = m.createInitialState();
  assert.ok(st && typeof st === "object");
  const copy = { ...st };
  m.step(st, { type: "set", key: "mainScale", value: 5 });
  assert.deepEqual(st, copy);
});

test("sim: no CONSTANTS_LEAST_COUNT export", async () => {
  const m = await loadSim();
  assert.equal(m.CONSTANTS_LEAST_COUNT, undefined);
});

test("view: 960x560 SVG, loupe r >= 110, faultBadge y=542", async () => {
  const mod = await loadView();
  const container = document.createElement("div");
  const state = { mainScale: 2.5, vernierDivision: 18, zeroError: 0, beakerHeight: 8, zeroCorrectionApplied: 1, parallaxView: 0, eyeAligned: 1 };
  const inst = mod.mount(container, makeApi(state));
  const svgs = container.querySelectorAll("svg");
  let bench = null;
  for (const s of svgs) if (s.getAttribute("aria-label") === "Vernier Calipers 960 by 560 bench board") bench = s;
  assert.ok(bench, "bench svg missing");
  assert.equal(bench.getAttribute("viewBox"), "0 0 960 560");

  const loupes = container.querySelectorAll('[data-loupe="true"]');
  assert.ok(loupes.length >= 1, "loupe missing");
  let rMax = 0;
  function walk(n) { if (!n) return; if (n.getAttribute && n.getAttribute("r")) { const r = Number(n.getAttribute("r")); if (r > rMax) rMax = r; } for (const c of (n._children || [])) walk(c); }
  walk(loupes[0]);
  assert.ok(rMax >= 110, `loupe r ${rMax} < 110`);

  let found = false;
  function walkY(n) { if (!n) return; if (n.getAttribute && n.getAttribute("y") === "542") found = true; for (const c of (n._children || [])) walkY(c); }
  walkY(bench);
  assert.ok(found, "faultBadge y=542 missing");
  inst.destroy();
});

test("view: handle keyboard single-fire", async () => {
  const mod = await loadView();
  const container = document.createElement("div");
  const state = { mainScale: 2.5, vernierDivision: 18, zeroError: 0, beakerHeight: 8, zeroCorrectionApplied: 1, parallaxView: 0, eyeAligned: 1 };
  const api = makeApi(state);
  const inst = mod.mount(container, api);
  const handles = container.querySelectorAll("[data-interactive-handle]");
  assert.ok(handles.length >= 1, "handle missing");
  const handle = handles[0];
  const keyListeners = handle._listeners.get("keydown") || [];
  assert.ok(keyListeners.length >= 1, "keydown listener missing");
  const before = state.mainScale;
  keyListeners[0]({ key: "ArrowRight", preventDefault() {} });
  assert.notEqual(state.mainScale, before, "keyboard did not mutate mainScale");
  inst.destroy();
});

test("view: destroy drops listeners", async () => {
  const mod = await loadView();
  const container = document.createElement("div");
  const state = { mainScale: 2.5, vernierDivision: 18, zeroError: 0, beakerHeight: 8, zeroCorrectionApplied: 1, parallaxView: 0, eyeAligned: 1 };
  const api = makeApi(state);
  const inst = mod.mount(container, api);
  const handles = container.querySelectorAll("[data-interactive-handle]");
  const handle = handles[0];
  const before = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.ok(before > 0);
  inst.destroy();
  const after = (handle._listeners.get("pointerdown") || []).length + (handle._listeners.get("keydown") || []).length;
  assert.equal(after, 0);
});

test("content: worked_examples >= 2", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
});
