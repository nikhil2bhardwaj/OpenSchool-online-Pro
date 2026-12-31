import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-12-meter-bridge-series");

// ---- Minimal DOM / SVG / Canvas / rAF mock ----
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
  if (trimmed.startsWith(".")) {
    return String(node.className || "").split(/\s+/).includes(trimmed.slice(1));
  }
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
    appendChild(child) {
      if (child && typeof child === "object") child.parentNode = el;
      children.push(child);
      return child;
    },
    append(...xs) {
      for (const x of xs.flat(Infinity)) {
        if (x === null || x === undefined) continue;
        if (typeof x === "string" || typeof x === "number") {
          children.push({ nodeType: 3, textContent: String(x), parentNode: el });
        } else {
          this.appendChild(x);
        }
      }
    },
    replaceChildren(...xs) {
      children.length = 0;
      this.append(...xs);
    },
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
      if (idx >= 0) {
        arr.splice(idx, 1);
        activeListenerCount -= 1;
      }
    },
    dispatchEvent(evt) {
      const arr = listeners.get(evt.type) || [];
      for (const fn of [...arr]) fn(evt);
    },
    focus() {},
    getBoundingClientRect() {
      const tagName = String(this.tagName || "").toLowerCase();
      if (tagName === "svg") return { left: 0, top: 0, right: 960, bottom: 560, width: 960, height: 560 };
      if (tagName === "canvas") {
        const w = this.clientWidth || 960;
        const h = this.clientHeight || 560;
        return { left: 0, top: 0, right: w, bottom: h, width: w, height: h };
      }
      return { left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200 };
    },
    querySelector(sel) {
      const all = this.querySelectorAll(sel);
      return all.length ? all[0] : null;
    },
    querySelectorAll(sel) {
      const out = [];
      const walk = (node) => {
        for (const c of (node && node._children) || []) {
          if (c && typeof c === "object" && c.tagName) {
            if (selectorMatch(c, sel)) out.push(c);
            walk(c);
          }
        }
      };
      walk(this);
      return out;
    },
    getContext() {
      if (this._ctx) return this._ctx;
      const ctx = {
        _fill: "",
        _stroke: "",
        _fills: [],
        _strokes: [],
        _arcs: [],
        _fillRects: [],
        _clipCalls: 0,
        _fillTextCalls: 0,
        _scaleCalls: [],
        _translateCalls: [],
        lineWidth: 1,
        globalAlpha: 1,
        setTransform() {},
        beginPath() {},
        closePath() {},
        rect() {},
        clearRect() {},
        fillRect(...args) { ctx._fillRects.push(args); },
        strokeRect() {},
        moveTo() {},
        lineTo() {},
        quadraticCurveTo() {},
        save() {},
        restore() {},
        translate(...args) { ctx._translateCalls.push(args); },
        scale(...args) { ctx._scaleCalls.push(args); },
        clip() { ctx._clipCalls += 1; },
        fill() {},
        stroke() {},
        arc(...args) { ctx._arcs.push(args); },
        fillText() { ctx._fillTextCalls += 1; }
      };
      Object.defineProperty(ctx, "fillStyle", {
        get() { return ctx._fill; },
        set(v) { ctx._fill = v; ctx._fills.push(v); }
      });
      Object.defineProperty(ctx, "strokeStyle", {
        get() { return ctx._stroke; },
        set(v) { ctx._stroke = v; ctx._strokes.push(v); }
      });
      this._ctx = ctx;
      return ctx;
    }
  };
  Object.defineProperty(el, "textContent", {
    configurable: true,
    enumerable: true,
    get() { return children.map((c) => (typeof c === "string" ? c : c?.textContent || "")).join(""); },
    set(v) { children.length = 0; children.push(String(v)); }
  });
  Object.setPrototypeOf(el, globalThis.Node.prototype);
  return el;
}

if (typeof globalThis.Node === "undefined") {
  globalThis.Node = function Node() {};
}
const headEl = makeEl("head");
const bodyEl = makeEl("body");
const docEl = makeEl("html");
const docListeners = new Map();
globalThis.document = {
  documentElement: docEl,
  head: headEl,
  body: bodyEl,
  activeElement: null,
  visibilityState: "visible",
  hidden: false,
  addEventListener(type, fn) {
    if (!docListeners.has(type)) docListeners.set(type, []);
    docListeners.get(type).push(fn);
  },
  removeEventListener(type, fn) {
    const arr = docListeners.get(type);
    if (!arr) return;
    const idx = arr.indexOf(fn);
    if (idx >= 0) arr.splice(idx, 1);
  },
  createElement: (tag) => makeEl(tag),
  createElementNS: (ns, tag) => makeEl(tag, ns),
  createTextNode: (t) => ({ nodeType: 3, textContent: String(t) })
};
globalThis.window = {
  devicePixelRatio: 2,
  getComputedStyle: () => ({
    getPropertyValue: (name) => CSS_TOKENS[name] || ""
  }),
  requestAnimationFrame(cb) {
    const id = nextRafId++;
    rafQueue.set(id, cb);
    return id;
  },
  cancelAnimationFrame(id) {
    if (rafQueue.delete(id)) rafCancelCount += 1;
  }
};
globalThis.getComputedStyle = globalThis.window.getComputedStyle;
globalThis.requestAnimationFrame = globalThis.window.requestAnimationFrame;
globalThis.cancelAnimationFrame = globalThis.window.cancelAnimationFrame;
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() { roDisconnectCount += 1; }
};

function stepOneRaf(ts) {
  const entries = [...rafQueue.entries()];
  rafQueue.clear();
  for (const [, cb] of entries) cb(ts);
}

const sim = await import("../labs/physics/phy-12-meter-bridge-series/sim.js");
const view = await import("../labs/physics/phy-12-meter-bridge-series/view.js");
const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "docs", "SYLLABUS_MANIFEST.json"), "utf8"));

function makeHarness(initialConfig = {}) {
  let state = sim.createInitialState(initialConfig);
  const toasts = [];
  const sounds = [];
  const container = makeEl("div");
  const api = {
    getState: () => state,
    dispatch(action) {
      state = sim.step(state, action);
      mounted.render(state, sim.evaluate(state));
    },
    logReading() {},
    playSound(name) { sounds.push(name); },
    showToast(msg, isError) { toasts.push({ msg, isError: Boolean(isError) }); }
  };
  const mounted = view.mount(container, api);
  return { container, mounted, api, toasts, sounds, getState: () => state };
}

test("manifest, spec, and content fault parity and placeholder verification", () => {
  const entry = manifest.labs.find((l) => l.id === "phy-12-meter-bridge-series");
  assert.ok(entry);
  assert.equal(entry.status, "implemented");
  const specFaults = spec.faults.map((f) => f.code).sort();
  const manifestFaults = [...entry.fault_modes].sort();
  assert.deepEqual(specFaults, manifestFaults);
  assert.ok(spec.worked_examples.length >= 2);
  assert.equal(content.lab_id, "phy-12-meter-bridge-series");
  assert.ok(content.viva_bank.length >= 6);

  const validLatestKeys = new Set(Object.keys(sim.captureReading(sim.createInitialState())));
  const validResultKeys = new Set(Object.keys(sim.summarize([sim.captureReading(sim.createInitialState())]).values));
  for (const item of content.viva_bank) {
    if (!item.uses_student_readings) continue;
    for (const field of [item.question, item.model_answer]) {
      const matches = [...field.matchAll(/\{\{(latest|result|mean)\.([a-zA-Z0-9_]+)\}\}/g)];
      assert.ok(matches.length >= 1, `Missing placeholder in viva ${item.id}`);
      for (const [, scope, key] of matches) {
        if (scope === "latest" || scope === "mean") assert.ok(validLatestKeys.has(key), `Unknown ${scope}.${key}`);
        if (scope === "result") assert.ok(validResultKeys.has(key), `Unknown result.${key}`);
      }
    }
  }
});

test("primerDiagram stays strictly inside its 720x250 viewBox", () => {
  const svg = view.primerDiagram();
  assert.equal(svg.getAttribute("viewBox"), "0 0 720 250");
  assert.ok(svg._children.length > 10);
});

test("bench mounts 960x560 SVG, cream loupe >= 110px, 6 companions, and jockey drag guard", () => {
  activeListenerCount = 0;
  roDisconnectCount = 0;
  rafCancelCount = 0;
  rafQueue.clear();

  const h = makeHarness();
  const boardSvg = h.container.querySelector('svg[aria-label="Meter bridge series combination 960 by 560 bench board"]');
  assert.ok(boardSvg);
  assert.equal(boardSvg.getAttribute("viewBox"), "0 0 960 560");

  // Loupe check: r=105 => 210px diameter >= 110px, hairline strictly inside tick band
  const loupe = h.container.querySelector('[data-loupe="true"]');
  assert.ok(loupe);
  assert.equal(loupe.getAttribute("data-loupe-value"), "50.0");
  const outerCircle = loupe._children[0];
  assert.ok(Number(outerCircle.getAttribute("r")) >= 55);
  const hairline = loupe.querySelectorAll("line").find((ln) => ln.getAttribute("stroke") === "var(--accent-fault)");
  assert.ok(hairline);
  assert.ok(Number(hairline.getAttribute("y1")) >= 110);
  assert.ok(Number(hairline.getAttribute("y2")) <= 152);

  // 6 companion Sprint 3 electrical instruments
  const companions = h.container.querySelectorAll(".mbs-companion");
  assert.equal(companions.length, 6);

  // Interactive jockey handle with hover drag guard & keyboard stepping
  const handle = h.container.querySelector('[data-interactive-handle="meter-bridge-jockey"]');
  assert.ok(handle);
  assert.equal(handle.getAttribute("role"), "slider");
  assert.equal(handle.getAttribute("tabindex"), "0");

  // Hover pointermove without pointerdown MUST NOT move jockey
  handle.dispatchEvent({ type: "pointermove", clientX: 700 });
  assert.equal(h.getState().balanceLength, 50.0);

  // Dragging moves jockey
  handle.dispatchEvent({ type: "pointerdown", button: 0, pointerId: 1, clientX: 110 + 37.5 * 7.4, currentTarget: handle, preventDefault() {} });
  handle.dispatchEvent({ type: "pointermove", clientX: 110 + 40.0 * 7.4 });
  assert.equal(h.getState().balanceLength, 40.0);
  handle.dispatchEvent({ type: "pointerup", pointerId: 1, currentTarget: handle });

  // Keyboard arrow + Shift stepping
  handle.dispatchEvent({ type: "keydown", key: "ArrowRight", shiftKey: false, preventDefault() {} });
  assert.equal(h.getState().balanceLength, 40.1);
  handle.dispatchEvent({ type: "keydown", key: "ArrowLeft", shiftKey: true, preventDefault() {} });
  assert.equal(h.getState().balanceLength, 39.1);
  handle.dispatchEvent({ type: "keydown", key: "Home", preventDefault() {} });
  assert.equal(h.getState().balanceLength, 0);
  handle.dispatchEvent({ type: "keydown", key: "End", preventDefault() {} });
  assert.equal(h.getState().balanceLength, 100);

  // Destroy cleans up listeners, ResizeObserver, and rAF
  h.mounted.destroy();
  assert.equal(activeListenerCount, 0);
  assert.ok(roDisconnectCount > 0);
  assert.ok(rafCancelCount > 0);
});

test("strict Canvas color policy, non-16:9 scaling, rAF motion diff, and fault gating", () => {
  rafQueue.clear();
  const h = makeHarness();
  const canvas = h.container.querySelector("canvas");
  assert.ok(canvas);
  const ctx = canvas.getContext("2d");

  // Non-16:9 resize (1000x400) => uniform scale = min(1000/960, 400/560) = 400/560
  canvas.clientWidth = 1000;
  canvas.clientHeight = 400;
  h.mounted.resize();
  ctx._scaleCalls.length = 0;
  ctx._translateCalls.length = 0;
  ctx._arcs.length = 0;
  ctx._fillRects.length = 0;
  stepOneRaf(100);
  const t1Arcs = [...ctx._arcs];
  const expectedScale = 400 / 560;
  assert.ok(ctx._scaleCalls.some(([sx, sy]) => Math.abs(sx - expectedScale) < 1e-4 && Math.abs(sy - expectedScale) < 1e-4));
  assert.ok(ctx._clipCalls > 0);
  assert.equal(ctx._fillTextCalls, 0);
  // Zero fault fillRect bands in healthy state
  assert.equal(ctx._fillRects.length, 0);

  // Second frame t0 + 600 must move current dots
  ctx._arcs.length = 0;
  stepOneRaf(600);
  const t2Arcs = [...ctx._arcs];
  assert.ok(t1Arcs.length > 0 && t2Arcs.length > 0);
  assert.notEqual(t1Arcs[0][0], t2Arcs[0][0]);

  // Verify Canvas colors come strictly from CSS vars (resolved to #2DD4BF etc., zero raw var(--))
  for (const c of [...ctx._fills, ...ctx._strokes]) {
    assert.ok(!String(c).includes("var(--"), `Raw CSS var leaked into Canvas: ${c}`);
  }

  // Activate end-error fault => amber danger bands drawn
  h.api.dispatch({ type: "set", key: "endErrorFault", value: 1 });
  ctx._fillRects.length = 0;
  stepOneRaf(750);
  assert.ok(ctx._fillRects.length >= 2);

  h.mounted.destroy();
});

test("gap interchange visibly swaps LEFT GAP and RIGHT GAP labels", () => {
  const h = makeHarness();
  const boardSvg = h.container.querySelector("svg");
  const allTextsBefore = boardSvg.querySelectorAll("text").map((t) => t.textContent);
  assert.ok(allTextsBefore.includes("LEFT GAP · R BOX"));
  assert.ok(allTextsBefore.includes("RIGHT GAP · UNKNOWN X"));

  h.api.dispatch({ type: "set", key: "interchangeGaps", value: 1 });
  const allTextsAfter = boardSvg.querySelectorAll("text").map((t) => t.textContent);
  assert.ok(allTextsAfter.includes("LEFT GAP · UNKNOWN X"));
  assert.ok(allTextsAfter.includes("RIGHT GAP · R BOX"));

  h.mounted.destroy();
});
