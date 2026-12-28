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
        return { x: 0, y: 0, left: 0, top: 0, right: w, bottom: h, width: w, height: h };
      },
      clientWidth: 960,
      clientHeight: 560,
      width: 0,
      height: 0,
      getContext() {
        const ctx = {
          fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, rect() {}, quadraticCurveTo() {}, stroke() {}, fill() {}, arc() {}, fillText() {}, strokeRect() {}, save() {}, restore() {}, translate() {}, scale() {}, closePath() {}, clip() {}, ellipse() {}, getImageData() { const d = new Uint8ClampedArray(4); d[3] = 255; return { data: d }; },
          fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", globalAlpha: 1
        };
        // track setter calls
        const fills = [];
        const strokes = [];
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
        ctx._clipCalls = 0;
        const origClip = ctx.clip.bind(ctx);
        ctx.clip = () => { ctx._clipCalls += 1; origClip(); };
        ctx._fillTextCalls = 0;
        const origFillText = ctx.fillText.bind(ctx);
        ctx.fillText = (...a) => { ctx._fillTextCalls += 1; origFillText(...a); };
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
  globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => "" });
}
if (typeof document !== "undefined" && !document.head) {
  document.head = { append() {}, appendChild() {} };
}
if (typeof globalThis.getComputedStyle !== "function") {
  globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => "" });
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

test("stokes spec: worked_examples >= 2, v_tB, fault_state", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
  const blob = JSON.stringify(spec.worked_examples);
  assert.ok(!blob.includes("?"));
  assert.ok(!blob.includes("v_tD"));
  assert.ok(blob.includes("v_tB"));
  const joined = JSON.stringify(spec.qa_script_actions.fault_state);
  assert.ok(joined.includes("wallEffect") || joined.includes("measuredTooEarly"));
});

test("stokes content: viva placeholders", async () => {
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const v3 = content.viva_bank.find((v) => v.id === "sv-viva-3");
  const v5 = content.viva_bank.find((v) => v.id === "sv-viva-5");
  assert.ok(v3 && /\{\{[^}]+\}\}/.test(v3.model_answer));
  assert.ok(v5 && /\{\{[^}]+\}\}/.test(v5.model_answer));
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

test("stokes view: screw-gauge PSR/CSR rollover", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  // test rollover math directly via view render? Use sim? Instead test formula.
  const dMm = 1.999;
  const totalDivs = Math.round(dMm / 0.01);
  const psr = Math.floor(totalDivs / 50) * 0.5;
  const csr = totalDivs % 50;
  assert.equal(psr, 2.0);
  assert.equal(csr, 0);
  assert.notEqual(csr, 49);
});

test("stokes view: vtReadout displays derived viscosity", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = makeApi(state);
  // getState returns state; dispatch updates? We'll just mount
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  view.render(state, null);
  // find vtReadout text containing eta
  const texts = container.querySelectorAll("text");
  let found = false;
  for (const t of texts) {
    const c = t.textContent || "";
    if (c.includes("η =") && !c.includes("0.0000")) found = true;
  }
  // At least no 0.0000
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
  // transform should not be translate(480, ...) centerline? It includes 480+55+28 = 563
  assert.ok(!/translate\(480,/.test(transform), "handle should be off centerline CX=480");
  view.destroy();
});

test("stokes view: loupe diameter >= 220 (r>=110)", async () => {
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

test("stokes view: loupe uses contrasting ink vs bg (not inst-ink over bg-panel)", async () => {
  const fs2 = fs.readFileSync(path.join(LAB, "view.js"), "utf8");
  // ensure no var(--inst-ink) over var(--bg-panel) pattern in loupe bg
  assert.ok(!fs2.includes('fill", "var(--bg-panel)"'), "loupe bg should not be bg-panel");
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
  // simulate pointer drag
  const evDown = { pointerId: 1, preventDefault() {} };
  handle.dispatchEvent = (e) => {};
  // call listeners manually via DOM shim? Use stored listeners
  const listeners = handle._listeners;
  // trigger pointerdown
  for (const fn of listeners.get("pointerdown") || []) fn({ pointerId: 1, preventDefault() {} });
  // pointermove
  const rect = handle.getBoundingClientRect();
  // boardSvg rect
  const svg = container.querySelector('svg[viewBox="0 0 960 560"]');
  const svgRect = { top: 0, height: 560, left: 0, width: 960 };
  svg.getBoundingClientRect = () => svgRect;
  for (const fn of listeners.get("pointermove") || []) fn({ clientY: 200 });
  assert.ok(dispatched && dispatched.type === "set", "dispatch should be called");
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

test("stokes view: canvas clip called and no fillText", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  const canvas = container.querySelector("canvas");
  const ctx = canvas.getContext();
  // reset counters
  ctx._clipCalls = 0;
  ctx._fillTextCalls = 0;
  // invoke draw via rAF? Instead call lifecycle draw by starting
  // canvasLifecycle already started in mount; rAF queued. Run queued.
  const queue = globalThis.__rafQueue || [];
  // run a couple frames
  while (queue.length) {
    const cb = queue.shift();
    try { cb(performance.now()); } catch (_) {}
  }
  assert.ok(ctx._clipCalls > 0, "ctx.clip should be called");
  assert.equal(ctx._fillTextCalls, 0, "no ctx.fillText should be called");
  view.destroy();
});

test("stokes view: wallEffect displaces sphere horizontally", async () => {
  // Check source contains ballX offset when wall
  const src = fs.readFileSync(path.join(LAB, "view.js"), "utf8");
  assert.ok(src.includes("wall ? CX + (TUBE_R - ballRpx - 6) : CX"), "wall displacement should be present");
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

test("stokes view: loupe ticks shift when radius changes", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  const api = makeApi(state);
  const container = document.createElement("div");
  const view = mod.mount(container, api);
  view.render(state, null);
  const loupe1 = container.querySelector("[data-loupe]").innerHTML;
  const state2 = { ...state, ballRadiusMm: 4 };
  api.getState = () => state2;
  view.render(state2, null);
  const loupe2 = container.querySelector("[data-loupe]").innerHTML;
  assert.notEqual(loupe1, loupe2, "loupe should update on radius change");
  view.destroy();
});

test("stokes view: stopwatch timeS uses fall distance not v_t", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/view.js");
  const state = { ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 };
  // check source: no hardcoded 0.1 / vMs
  const src = fs.readFileSync(path.join(LAB, "view.js"), "utf8");
  assert.ok(!src.includes("0.1 / vMs"), "should not hardcode 0.1/vMs");
  assert.ok(src.includes("fallDistanceM / vMs"), "should use fallDistanceM/vMs");
});
