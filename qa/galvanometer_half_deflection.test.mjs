import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-12-galvanometer-half-deflection");

const CSS_TOKENS = {
  "--accent-primary": "#2DD4BF",
  "--accent-amber": "#F59E0B",
  "--accent-fault": "#F43F5E",
  "--accent-success": "#22C55E",
  "--accent-positive": "#EF4444",
  "--accent-negative": "#3B82F6",
  "--inst-face": "#F4F1EA",
  "--inst-ink": "#1A1E24",
  "--inst-brass": "#C99A45",
  "--inst-copper": "#D47448"
};

let activeListenerCount = 0;
let roDisconnectCount = 0;
let rafCancelCount = 0;
let nextRafId = 1;
const rafQueue = new Map();

function selectorMatch(node, sel) {
  if (!node || !sel) return false;
  const trimmed = sel.trim();
  const attrRe = /^([a-zA-Z0-9_-]+)?\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]$/;
  const m = trimmed.match(attrRe);
  if (m) {
    if (m[1] && String(node.tagName || "").toLowerCase() !== m[1].toLowerCase()) return false;
    const val = node.getAttribute(m[2]);
    if (val === null) return false;
    if (m[3] !== undefined && val !== m[3]) return false;
    return true;
  }
  if (trimmed.startsWith(".")) return String(node.className || "").split(/\s+/).includes(trimmed.slice(1));
  return String(node.tagName || "").toLowerCase() === trimmed.toLowerCase();
}

function makeEl(tag, ns = null) {
  const attrs = {};
  const children = [];
  const listeners = new Map();
  const el = {
    tagName: String(tag).toUpperCase(),
    namespaceURI: ns,
    className: "",
    style: { cssText: "" },
    dataset: {},
    clientWidth: 960,
    clientHeight: 560,
    width: 0,
    height: 0,
    parentNode: null,
    _children: children,
    _listeners: listeners,
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; },
    setAttribute(name, value) {
      attrs[name] = String(value);
      if (name === "class") el.className = String(value);
    },
    removeAttribute(name) { delete attrs[name]; },
    appendChild(child) { if (child && typeof child === "object") child.parentNode = el; children.push(child); return child; },
    append(...xs) {
      for (const x of xs.flat(Infinity)) {
        if (x === null || x === undefined) continue;
        if (typeof x === "string" || typeof x === "number") children.push({ nodeType: 3, textContent: String(x), parentNode: el });
        else this.appendChild(x);
      }
    },
    replaceChildren(...xs) { children.length = 0; this.append(...xs); },
    remove() {
      if (this.parentNode && Array.isArray(this.parentNode._children)) {
        const idx = this.parentNode._children.indexOf(this);
        if (idx >= 0) this.parentNode._children.splice(idx, 1);
      }
      this.parentNode = null;
    },
    setPointerCapture() {},
    releasePointerCapture() {},
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
      activeListenerCount += 1;
    },
    removeEventListener(type, fn) {
      const arr = listeners.get(type);
      if (!arr) return;
      const idx = arr.indexOf(fn);
      if (idx >= 0) { arr.splice(idx, 1); activeListenerCount -= 1; }
    },
    dispatchEvent(evt) {
      const arr = listeners.get(evt.type) || [];
      for (const fn of [...arr]) fn(evt);
    },
    focus() {},
    getBoundingClientRect() {
      const tagName = String(this.tagName || "").toLowerCase();
      if (tagName === "svg") return { left: 0, top: 0, right: 960, bottom: 560, width: 960, height: 560 };
      if (tagName === "canvas") return { left: 0, top: 0, right: this.clientWidth || 960, bottom: this.clientHeight || 560, width: this.clientWidth || 960, height: this.clientHeight || 560 };
      return { left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200 };
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        if (!n || !n._children) return;
        for (const c of n._children) {
          if (c.nodeType === 3) continue;
          if (selectorMatch(c, sel)) out.push(c);
          walk(c);
        }
      };
      walk(el);
      return out;
    },
    getContext(kind) {
      if (kind !== "2d") return null;
      if (!el._ctx) el._ctx = makeCtx();
      return el._ctx;
    }
  };
  Object.setPrototypeOf(el, globalThis.Node.prototype);
  return el;
}

function makeCtx() {
  const ctx = {
    _scaleCalls: [], _translateCalls: [], _arcs: [], _strokeRects: [], _fills: [], _strokes: [], _clipCalls: 0, _fillTextCalls: 0,
    globalAlpha: 1, lineWidth: 1, lineCap: "butt", lineJoin: "miter",
    _fillStyle: "", _strokeStyle: "",
    set fillStyle(v) { this._fillStyle = v; this._fills.push(String(v)); },
    get fillStyle() { return this._fillStyle; },
    set strokeStyle(v) { this._strokeStyle = v; this._strokes.push(String(v)); },
    get strokeStyle() { return this._strokeStyle; },
    save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, rect() {},
    translate(x, y) { this._translateCalls.push([x, y]); },
    scale(sx, sy) { this._scaleCalls.push([sx, sy]); },
    clip() { this._clipCalls += 1; },
    setTransform() {}, clearRect() {},
    fillRect() {},
    strokeRect(x, y, w, h) { this._strokeRects.push([x, y, w, h, this._strokeStyle]); },
    arc(x, y, r) { this._arcs.push([x, y, r, this._strokeStyle || this._fillStyle]); },
    fill() {}, stroke() {},
    fillText() { this._fillTextCalls += 1; }
  };
  return ctx;
}

const docListeners = new Map();
globalThis.Node = class MockNode {};
globalThis.document = {
  documentElement: {},
  head: makeEl("head"),
  body: makeEl("body"),
  visibilityState: "visible",
  hidden: false,
  createElement: (tag) => makeEl(tag, null),
  createElementNS: (ns, tag) => makeEl(tag, ns),
  createTextNode: (text) => ({ nodeType: 3, textContent: String(text), parentNode: null }),
  addEventListener(type, fn) {
    if (!docListeners.has(type)) docListeners.set(type, []);
    docListeners.get(type).push(fn);
  },
  removeEventListener(type, fn) {
    const arr = docListeners.get(type);
    if (!arr) return;
    const idx = arr.indexOf(fn);
    if (idx >= 0) arr.splice(idx, 1);
  }
};
globalThis.window = { devicePixelRatio: 2 };
globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => CSS_TOKENS[name] || "" });
globalThis.requestAnimationFrame = (cb) => { const id = nextRafId++; rafQueue.set(id, cb); return id; };
globalThis.cancelAnimationFrame = (id) => { if (rafQueue.delete(id)) rafCancelCount += 1; };
globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe() {} disconnect() { roDisconnectCount += 1; } };

function stepOneRaf(ts) {
  const first = rafQueue.entries().next();
  if (first.done) return false;
  const [id, cb] = first.value;
  rafQueue.delete(id);
  cb(ts);
  return true;
}

const simMod = await import("../labs/physics/phy-12-galvanometer-half-deflection/sim.js");
const viewMod = await import("../labs/physics/phy-12-galvanometer-half-deflection/view.js");

function makeHarness(overrides = {}) {
  const container = makeEl("div");
  let state = simMod.createInitialState(overrides);
  let mounted = null;
  const api = {
    getState: () => state,
    dispatch(action) {
      state = simMod.step(state, action);
      if (mounted) mounted.render(state, simMod.evaluate(state));
    },
    playSound() {},
    showToast() {}
  };
  mounted = viewMod.mount(container, api);
  return { container, api, mounted, getState: () => state };
}

test("manifest, spec, and content fault parity and placeholder verification", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "docs", "SYLLABUS_MANIFEST.json"), "utf8"));
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const entry = manifest.labs.find((l) => l.id === spec.id);
  assert.ok(entry);
  assert.equal(entry.status, "implemented");
  assert.deepEqual([...spec.faults.map((f) => f.code)].sort(), [...entry.fault_modes].sort());
  assert.ok(spec.worked_examples.length >= 2);
  for (const ex of spec.worked_examples) {
    assert.ok(!JSON.stringify(ex).includes("?"));
  }
  const sample = simMod.captureReading(simMod.createInitialState());
  const sum = simMod.summarize([sample]);
  const pools = { latest: sample, result: sum.values, mean: sample };
  for (const v of content.viva_bank.filter((x) => x.uses_student_readings)) {
    const matches = [...`${v.question} ${v.model_answer}`.matchAll(/\{\{(latest|result|mean)\.([A-Za-z0-9_]+)\}\}/g)];
    assert.ok(matches.length >= 2);
    for (const [, scope, key] of matches) {
      assert.ok(Object.prototype.hasOwnProperty.call(pools[scope], key), `Missing placeholder ${scope}.${key}`);
    }
  }
});

test("primerDiagram stays strictly inside 720x250 viewBox", () => {
  const svg = viewMod.primerDiagram();
  assert.equal(svg.getAttribute("viewBox"), "0 0 720 250");
  assert.ok(svg.querySelectorAll("rect").length >= 3);
  assert.ok(svg.querySelectorAll("text").length >= 5);
});

test("bench mounts 960x560 SVG, r=115 cream loupe, 5 companions, shunt drag guard, and clean destroy", () => {
  activeListenerCount = 0;
  roDisconnectCount = 0;
  rafCancelCount = 0;
  rafQueue.clear();
  const h = makeHarness();

  const boardSvg = h.container.querySelector('svg[aria-label="Galvanometer half-deflection 960 by 560 bench board"]');
  assert.ok(boardSvg);
  assert.equal(boardSvg.getAttribute("viewBox"), "0 0 960 560");

  const loupe = h.container.querySelector('[data-loupe="true"]');
  assert.ok(loupe);
  assert.equal(Number(loupe._children[0].getAttribute("r")), 115);
  assert.equal(loupe.getAttribute("data-loupe-value"), "20.0");

  assert.equal(h.container.querySelectorAll(".ghd-companion").length, 5);

  const handle = h.container.querySelector('[data-interactive-handle="shunt-resistance-slider"]');
  assert.ok(handle);
  assert.equal(handle.getAttribute("role"), "slider");

  // Hover pointermove without pointerdown must not mutate S
  handle.dispatchEvent({ type: "pointermove", clientX: 700 });
  assert.equal(h.getState().shuntResistanceS, 100);

  // Drag moves S
  handle.dispatchEvent({ type: "pointerdown", button: 0, pointerId: 1, clientX: 472 + 160, currentTarget: handle, preventDefault() {} });
  handle.dispatchEvent({ type: "pointermove", clientX: 472 + 200 });
  assert.notEqual(h.getState().shuntResistanceS, 100);
  handle.dispatchEvent({ type: "pointerup", pointerId: 1, currentTarget: handle });

  // Keyboard stepping
  const beforeKey = h.getState().shuntResistanceS;
  handle.dispatchEvent({ type: "keydown", key: "ArrowRight", shiftKey: false, preventDefault() {} });
  assert.equal(h.getState().shuntResistanceS, beforeKey + 5);
  handle.dispatchEvent({ type: "keydown", key: "ArrowLeft", shiftKey: true, preventDefault() {} });
  assert.equal(h.getState().shuntResistanceS, beforeKey - 20);
  handle.dispatchEvent({ type: "keydown", key: "Home", preventDefault() {} });
  assert.equal(h.getState().shuntResistanceS, 10);
  handle.dispatchEvent({ type: "keydown", key: "End", preventDefault() {} });
  assert.equal(h.getState().shuntResistanceS, 500);

  h.mounted.destroy();
  assert.equal(activeListenerCount, 0);
  assert.ok(roDisconnectCount > 0);
  assert.ok(rafCancelCount > 0);
});

test("strict Canvas color policy, 1000x400 scaling, rAF motion diff, and per-fault gating", () => {
  rafQueue.clear();
  const h = makeHarness();
  const canvas = h.container.querySelector("canvas");
  const ctx = canvas.getContext("2d");

  canvas.clientWidth = 1000;
  canvas.clientHeight = 400;
  h.mounted.resize();
  ctx._scaleCalls.length = 0;
  ctx._arcs.length = 0;
  ctx._strokeRects.length = 0;
  stepOneRaf(100);
  const t1Arcs = [...ctx._arcs];
  const expectedScale = 400 / 560;
  assert.ok(ctx._scaleCalls.some(([sx, sy]) => Math.abs(sx - expectedScale) < 1e-4 && Math.abs(sy - expectedScale) < 1e-4));
  assert.ok(ctx._clipCalls > 0);
  assert.equal(ctx._fillTextCalls, 0);
  assert.equal(ctx._strokeRects.length, 0);

  ctx._arcs.length = 0;
  stepOneRaf(600);
  const t2Arcs = [...ctx._arcs];
  assert.ok(t1Arcs.length > 0 && t2Arcs.length > 0);
  assert.notEqual(t1Arcs[0][0], t2Arcs[0][0]);

  for (const c of [...ctx._fills, ...ctx._strokes]) {
    assert.ok(!String(c).includes("var(--"), `Raw CSS var leaked: ${c}`);
  }

  // Trigger burnout fault => red strokeRect appears
  h.api.dispatch({ type: "set", key: "smallRFault", value: 1 });
  ctx._strokeRects.length = 0;
  stepOneRaf(750);
  assert.ok(ctx._strokeRects.some((r) => r[4] === "#F43F5E"));

  // Clear burnout, trigger odd deflection => amber ring, zero burnout strokeRect
  h.api.dispatch({ type: "set", key: "smallRFault", value: 0 });
  h.api.dispatch({ type: "set", key: "highResistanceR", value: 3900 });
  ctx._strokeRects.length = 0;
  ctx._arcs.length = 0;
  stepOneRaf(900);
  assert.equal(ctx._strokeRects.length, 0);
  assert.ok(ctx._arcs.some((a) => a[2] > 110 && a[3] === "#F59E0B"));

  h.mounted.destroy();
});
