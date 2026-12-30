import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-09-sound-reflection");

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
      append(...xs) {
        for (const x of xs.flat(Infinity)) {
          if (x === null || x === undefined) continue;
          if (typeof x === "string") this.appendChild({ nodeType: 3, textContent: x, parentNode: el });
          else this.appendChild(x);
        }
      },
      replaceChildren(...xs) { children.length = 0; this.append(...xs); },
      remove() {},
      setPointerCapture() {},
      releasePointerCapture() {},
      focus() {},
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
      getBoundingClientRect() {
        return { x: 0, y: 0, left: 0, top: 0, right: 960, bottom: 560, width: 960, height: 560 };
      },
      getContext() {
        if (this._ctx) return this._ctx;
        const ctx = {
          fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {},
          moveTo() {}, lineTo() {}, rect() {}, quadraticCurveTo() {},
          stroke() {}, fill() {}, arc() {}, fillText() {}, strokeRect() {},
          save() {}, restore() {}, translate() {}, scale() {}, rotate() {}, closePath() {},
          clip() {}, setLineDash() {}, ellipse() {},
          getImageData() { const d = new Uint8ClampedArray(4); d[3] = 255; return { data: d }; },
          lineWidth: 1, font: "", globalAlpha: 1,
          _fills: [], _strokes: [], _fillRects: [], _clipCalls: 0,
          _fillTextCalls: 0, _moveToCalls: [], _lineToCalls: [],
          _scaleCalls: [], _translateCalls: []
        };
        Object.defineProperty(ctx, "fillStyle", {
          get() { return this._fill; },
          set(v) { this._fill = v; this._fills.push(v); }
        });
        Object.defineProperty(ctx, "strokeStyle", {
          get() { return this._stroke; },
          set(v) { this._stroke = v; this._strokes.push(v); }
        });
        const origClip = ctx.clip.bind(ctx);
        ctx.clip = () => { ctx._clipCalls += 1; origClip(); };
        const origFillText = ctx.fillText.bind(ctx);
        ctx.fillText = (...a) => { ctx._fillTextCalls += 1; origFillText(...a); };
        const origMoveTo = ctx.moveTo.bind(ctx);
        ctx.moveTo = (...a) => { ctx._moveToCalls.push(a); origMoveTo(...a); };
        const origLineTo = ctx.lineTo.bind(ctx);
        ctx.lineTo = (...a) => { ctx._lineToCalls.push(a); origLineTo(...a); };
        const origFillRect = ctx.fillRect.bind(ctx);
        ctx.fillRect = (...a) => { ctx._fillRects.push(a); origFillRect(...a); };
        const origScale = ctx.scale.bind(ctx);
        ctx.scale = (...a) => { ctx._scaleCalls.push(a); origScale(...a); };
        const origTranslate = ctx.translate.bind(ctx);
        ctx.translate = (...a) => { ctx._translateCalls.push(a); origTranslate(...a); };
        this._ctx = ctx;
        return ctx;
      },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const walk = (node) => {
          for (const c of (node && node._children) || []) {
            if (c && typeof c === "object") {
              if (selectorMatch(c, sel)) out.push(c);
              walk(c);
            }
          }
        };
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
      }
    };
    Object.defineProperty(el, "textContent", {
      configurable: true,
      enumerable: true,
      get() { return children.map((c) => (typeof c === "string" ? c : (c && c.textContent) || "")).join(""); },
      set(v) { children.length = 0; children.push(String(v)); }
    });
    Object.setPrototypeOf(el, (globalThis.Node || function () {}).prototype || Object.prototype);
    return el;
  }
  globalThis.Node = function () {};
  globalThis.HTMLElement = function () {};
  globalThis.document = {
    createElement: (tag) => makeEl(tag),
    createElementNS: (ns, tag) => { const e = makeEl(tag); e.namespaceURI = ns; return e; },
    createTextNode: (t) => ({ nodeType: 3, textContent: String(t) }),
    head: { append() {}, appendChild() {} },
    documentElement: { style: {} },
    addEventListener() {},
    removeEventListener() {},
    hidden: false,
    querySelector: () => null,
    querySelectorAll: () => []
  };
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.performance = { now: () => 1000 };
  globalThis.__rafQueue = [];
  globalThis.__rafCanceled = 0;
  globalThis.__roDisconnects = 0;
  globalThis.requestAnimationFrame = (cb) => { globalThis.__rafQueue.push(cb); return globalThis.__rafQueue.length; };
  globalThis.cancelAnimationFrame = () => { globalThis.__rafCanceled += 1; };
  globalThis.ResizeObserver = class {
    constructor(cb) { this.cb = cb; }
    observe() {}
    disconnect() { globalThis.__roDisconnects += 1; }
  };
  globalThis.getComputedStyle = () => ({
    getPropertyValue: (name) => ({
      "--inst-wood": "brown",
      "--inst-bezel": "gray",
      "--inst-bezel-light": "lightgray",
      "--inst-copper": "orange",
      "--inst-brass": "gold",
      "--inst-glass-stroke": "lightblue",
      "--accent-primary": "teal",
      "--accent-fault": "crimson",
      "--accent-amber": "orange",
      "--text-primary": "white",
      "--text-secondary": "silver",
      "--text-muted": "gray",
      "--bg-panel-elevated": "dimgray",
      "--border-subtle": "darkgray",
      "--inst-face": "ivory",
      "--inst-ink": "black"
    }[name] || "slategray")
  });
}

async function loadSim() {
  return import("../labs/physics/phy-09-sound-reflection/sim.js");
}
async function loadView() {
  return import("../labs/physics/phy-09-sound-reflection/view.js");
}

function freshState(overrides = {}) {
  return {
    angleIncidenceDeg: 45,
    angleReflectionDeg: 45,
    bafflePresent: 1,
    directLeakage: 0,
    ...overrides
  };
}

function makeApi(state) {
  return {
    getState: () => state,
    dispatch(a) {
      if (a?.type === "set" && a.key) state[a.key] = a.value;
      if (a?.type === "toggle" && a.key) state[a.key] = state[a.key] ? 0 : 1;
      if (a?.type === "resetFaults") {
        state.bafflePresent = 1;
        state.directLeakage = 0;
        if (Math.abs(state.angleIncidenceDeg - state.angleReflectionDeg) > 5) {
          state.angleReflectionDeg = state.angleIncidenceDeg;
        }
      }
    },
    logReading() {},
    playSound() {},
    showToast() {}
  };
}

test("sim: intensity peak and angle mismatch", async () => {
  const sim = await loadSim();
  const d0 = sim.evaluate(sim.createInitialState({ angleIncidenceDeg: 45, angleReflectionDeg: 45 }));
  assert.equal(d0.intensityPct, 100);
  assert.equal(d0.lawVerified, true);
  assert.equal(d0.angleMismatchWarning, false);
  assert.equal(d0.faults.length, 0);
  const d1 = sim.evaluate(sim.createInitialState({ angleIncidenceDeg: 0, angleReflectionDeg: 90 }));
  assert.ok(d1.intensityPct < 1, "intensity should be near 0 at 90 deg mismatch");
  assert.ok(d1.faults.some((f) => f.code === "off_reflection_angle_weak_signal"));
});

test("sim: evaluate({}), step(null), summarize guards, faults and resetFaults", async () => {
  const sim = await loadSim();
  const d0 = sim.evaluate({});
  assert.equal(d0.faults.length, 0);
  assert.equal(d0.canLog, true);
  assert.equal(sim.step(null, { type: "reset" }).angleIncidenceDeg, 45);
  assert.deepEqual(sim.summarize([]), { items: [], values: {} });
  const row = sim.captureReading(sim.createInitialState());
  assert.equal(sim.summarize(row).values.trials, 1);

  const leakage = sim.createInitialState({ bafflePresent: 0 });
  assert.ok(sim.evaluate(leakage).faults.some((f) => f.code === "direct_sound_leakage_without_baffle"));
  assert.equal(sim.evaluate(sim.step(leakage, { type: "resetFaults" })).faults.length, 0);

  const mismatch = sim.createInitialState({ angleIncidenceDeg: 45, angleReflectionDeg: 10 });
  assert.ok(sim.evaluate(mismatch).faults.some((f) => f.code === "off_reflection_angle_weak_signal"));
  assert.equal(sim.evaluate(sim.step(mismatch, { type: "resetFaults" })).faults.length, 0);
});

test("view: 960x560 SVG, loupe r >= 110 updating on interaction, and faultBadge y=542", async () => {
  const mod = await loadView();
  const state = freshState();
  const container = document.createElement("div");
  const inst = mod.mount(container, makeApi(state));

  const svg = container.querySelector('svg[aria-label="Sound reflection 960 by 560 bench board"]');
  assert.ok(svg, "bench svg missing");
  assert.equal(svg.getAttribute("viewBox"), "0 0 960 560");

  const loupe = container.querySelector('[data-loupe="true"]');
  assert.ok(loupe, "loupe missing");
  const circles = loupe.querySelectorAll("circle");
  assert.ok(circles.some((c) => Number(c.getAttribute("r")) >= 110), "loupe radius < 110");
  const val1 = loupe.getAttribute("data-loupe-value");

  state.angleReflectionDeg = 30;
  inst.render(state, {});
  const val2 = loupe.getAttribute("data-loupe-value");
  assert.notEqual(val1, val2, "loupe value did not update when r changed");

  const texts = svg.querySelectorAll("text");
  assert.ok(texts.some((t) => t.getAttribute("y") === "542"), "faultBadge at y=542 missing");
  assert.ok(texts.some((t) => t.textContent === "Source tube"), "Source tube label missing");
  assert.ok(texts.some((t) => t.textContent === "Detector tube"), "Detector tube label missing");
  const normalLine = svg.querySelectorAll("line").find((l) => l.getAttribute("x1") === "360" && l.getAttribute("x2") === "360" && l.getAttribute("stroke-dasharray"));
  assert.ok(normalLine, "dashed Normal line missing");
  assert.ok(Number(normalLine.getAttribute("y2")) <= 250, "Normal line must stop at reflecting board surface (not shoot downward)");
  inst.destroy();
});

test("view: drag guard ignores hover pointermove and keyboard single-fires", async () => {
  const mod = await loadView();
  const state = freshState();
  const container = document.createElement("div");
  const inst = mod.mount(container, makeApi(state));

  const handle = container.querySelector("[data-interactive-handle]");
  assert.ok(handle, "handle missing");
  const down = handle._listeners.get("pointerdown")[0];
  const move = handle._listeners.get("pointermove")[0];
  const up = handle._listeners.get("pointerup")[0];
  const key = handle._listeners.get("keydown")[0];

  move({ clientY: 200, pointerId: 1 });
  assert.equal(state.angleReflectionDeg, 45, "hover move without pointerdown mutated r");

  down({ clientY: 300, pointerId: 1, currentTarget: handle, preventDefault() {} });
  move({ clientY: 200, pointerId: 1 });
  const afterDrag = state.angleReflectionDeg;
  assert.notEqual(afterDrag, 45, "active drag did not change r");
  up({ pointerId: 1, currentTarget: handle });
  move({ clientY: 100, pointerId: 1 });
  assert.equal(state.angleReflectionDeg, afterDrag, "move after pointerup mutated r");

  key({ key: "ArrowRight", preventDefault() {} });
  assert.equal(state.angleReflectionDeg, afterDrag + 1);
  inst.destroy();
});

test("view: canvas clip, no fillText, color spy, rAF diff, 1000x400 scaling, fault gating, destroy", async () => {
  const mod = await loadView();
  const state = freshState();
  const roBefore = globalThis.__roDisconnects || 0;
  const rafBefore = globalThis.__rafCanceled || 0;
  globalThis.__rafQueue = [];

  const container = document.createElement("div");
  const inst = mod.mount(container, makeApi(state));
  const canvas = container.querySelector("canvas");
  assert.ok(canvas, "canvas missing");
  const ctx = canvas.getContext();

  const cb1 = globalThis.__rafQueue.shift();
  assert.ok(cb1, "first rAF missing");
  cb1(1100);
  const moves1 = JSON.stringify(ctx._lineToCalls);
  const cleanRects = ctx._fillRects.length;

  ctx._lineToCalls = [];
  const cb2 = globalThis.__rafQueue.shift();
  assert.ok(cb2, "second rAF missing");
  cb2(1600);
  const moves2 = JSON.stringify(ctx._lineToCalls);
  assert.notEqual(moves1, moves2, "rAF animation coordinates did not advance");

  for (const col of [...ctx._fills, ...ctx._strokes]) {
    const s = String(col || "");
    assert.ok(s.length > 0 && !/^#|rgba?\(|^var\(--|^token$/i.test(s), `bad canvas color: ${s}`);
  }
  assert.ok(ctx._clipCalls > 0, "canvas clip not called");
  assert.equal(ctx._fillTextCalls, 0, "canvas must not call fillText");
  assert.equal(cleanRects, 0, "clean frame should not paint fault fillRect");

  state.bafflePresent = 0;
  state.directLeakage = 1;
  ctx._fillRects = [];
  const cb3 = globalThis.__rafQueue.shift();
  cb3(1800);
  assert.ok(ctx._fillRects.length > 0, "leakage fault should paint Canvas warning rect");

  canvas.clientWidth = 1000;
  canvas.clientHeight = 400;
  ctx._scaleCalls = [];
  ctx._translateCalls = [];
  const cb4 = globalThis.__rafQueue.shift();
  cb4(2000);
  const expectedScale = Math.min(1000 / 960, 400 / 560);
  assert.ok(ctx._scaleCalls.some(([sx, sy]) => Math.abs(sx - expectedScale) < 1e-4 && Math.abs(sy - expectedScale) < 1e-4), "non-16:9 scale mismatch");

  const handle = container.querySelector("[data-interactive-handle]");
  inst.destroy();
  for (const type of ["pointerdown", "pointermove", "pointerup", "pointercancel", "keydown"]) {
    assert.equal((handle._listeners.get(type) || []).length, 0, `listener ${type} leaked`);
  }
  assert.ok((globalThis.__roDisconnects || 0) > roBefore, "ResizeObserver not disconnected");
  assert.ok((globalThis.__rafCanceled || 0) > rafBefore, "rAF not canceled");
});

test("content: placeholders match core/app.js resolvePlaceholders keys", async () => {
  const sim = await loadSim();
  const { readFile } = await import("node:fs/promises");
  const appSource = await readFile(path.join(ROOT, "core", "app.js"), "utf8");
  const match = appSource.match(/function resolvePlaceholders[\s\S]*?\.replace\(\s*(\/[^/]+\/[gimsuy]*)/);
  assert.ok(match, "resolvePlaceholders regex missing in core/app.js");
  const singleRe = new RegExp(`^${new Function(`return ${match[1]}`)().source}$`);

  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const initState = sim.createInitialState();
  const row = sim.captureReading(initState) || {};
  const ev = sim.evaluate(initState) || {};
  const sum = sim.summarize([row, row]).values || {};
  const obsKeys = new Set((spec.observation_table?.columns || []).map((c) => c.key));
  const outKeys = new Set((spec.outputs || []).map((o) => o.key));
  const valid = {
    latest: new Set([...Object.keys(row), ...Object.keys(ev), ...obsKeys]),
    result: new Set([...Object.keys(sum), ...Object.keys(ev), ...outKeys]),
    mean: new Set([...Object.keys(row), ...obsKeys])
  };

  for (const item of content.viva_bank || []) {
    if (!item.uses_student_readings) continue;
    for (const field of ["question", "model_answer"]) {
      const tokens = String(item[field] || "").match(/\{\{[^{}]*\}\}/g) || [];
      assert.ok(tokens.length > 0, `${item.id}.${field} missing placeholder`);
      for (const tok of tokens) {
        const m = tok.match(singleRe);
        assert.ok(m, `bad placeholder ${tok}`);
        assert.ok(valid[m[1]].has(m[2]), `unknown key ${m[1]}.${m[2]}`);
      }
    }
  }
});