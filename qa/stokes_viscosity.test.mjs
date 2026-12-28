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
      getContext() { return { fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, rect() {}, quadraticCurveTo() {}, stroke() {}, fill() {}, arc() {}, fillText() {}, strokeRect() {}, save() {}, restore() {}, translate() {}, scale() {}, closePath() {}, clip() {}, ellipse() {}, getImageData() { const d = new Uint8ClampedArray(4); d[3] = 255; return { data: d }; }, fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", globalAlpha: 1 }; },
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

test("stokes sim: step quantizes to NUMBER_BOUNDS.step", async () => {
  const mod = await import("../labs/physics/phy-11-stokes-viscosity/sim.js");
  const s0 = mod.createInitialState();
  const s1 = mod.step(s0, { type: "set", key: "terminalVelocityCmS", value: 5.07 });
  // step 0.1 -> 5.1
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

test("stokes spec: worked_examples >= 2 and fault_state triggers real fault", async () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
  const blob = JSON.stringify(spec.worked_examples);
  assert.ok(!blob.includes("?"));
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
  const api = {
    getState: () => ({ ballRadiusMm: 2, ballDensityKgM3: 7800, fluidDensityKgM3: 1000, terminalVelocityCmS: 5, wallEffect: 0, measuredTooEarly: 0 }),
    dispatch: () => {},
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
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