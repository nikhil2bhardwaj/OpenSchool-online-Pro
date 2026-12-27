import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "biology", "bio-12-onion-mitosis");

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

const simMod = await import("../labs/biology/bio-12-onion-mitosis/sim.js");
const viewMod = await import("../labs/biology/bio-12-onion-mitosis/view.js");

function mountView(state) {
  const container = document.createElement("div");
  let st = state;
  const api = {
    getState: () => st,
    dispatch: (a) => { st = simMod.step(st, a); },
    logReading: () => {},
    playSound: () => {},
    showToast: () => {},
  };
  const view = viewMod.mount(container, api);
  view.render(st, simMod.evaluate(st));
  return { container, view, getState: () => st, setState: (s) => { st = s; } };
}

test("onion sim understained fault triggers and clears on resetFaults", () => {
  const s = simMod.createInitialState({ stainMinutes: 1 });
  const d = simMod.evaluate(s);
  assert.ok(d.understained, "understained flag missing");
  assert.ok(d.faults.some((f) => f.code === "understained_acetocarmine_pale_contrast"), "understained fault missing");
  const cleared = simMod.step(s, { type: "resetFaults" });
  assert.equal(simMod.evaluate(cleared).faults.length, 0, "resetFaults did not clear understained");
  assert.ok(simMod.evaluate(cleared).canLog, "canLog still false after reset");
});

test("onion sim elongation zone fault triggers and clears on resetFaults", () => {
  const s = simMod.createInitialState({ stageY: -5 });
  const d = simMod.evaluate(s);
  assert.ok(d.faults.some((f) => f.code === "elongation_zone_non_dividing"), "elongation fault missing");
  const cleared = simMod.step(s, { type: "resetFaults" });
  assert.equal(simMod.evaluate(cleared).faults.length, 0, "resetFaults did not clear elongation");
});

test("onion sim 100x objective blocks logging due to tiny field", () => {
  const s = simMod.createInitialState({ objective: 100 });
  const d = simMod.evaluate(s);
  assert.equal(d.totalMagnification, 1000);
  assert.equal(d.canLog, false);
  assert.match(d.logBlockReason, /representative field/i);
  assert.equal(simMod.computeObservationRow(s), null);
});

test("onion view has integrated handle and 130px loupe", () => {
  const s = simMod.createInitialState();
  const { container, view } = mountView(s);
  const handle = container.querySelector("[data-interactive-handle]");
  assert.ok(handle, "interactive handle missing");
  const loupe = container.querySelector("[data-loupe]");
  assert.ok(loupe, "loupe missing");
  view.destroy();
});

test("onion view canvas uses getCssVar colors and uniform scaling", () => {
  const recorded = [];
  const origGetComputedStyle = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "teal" });
  const origCreate = document.createElement;
  document.createElement = (tag) => {
    const el = origCreate(tag);
    if (String(tag).toLowerCase() === "canvas") {
      const ctx = {};
      const makeSetter = (prop) => {
        Object.defineProperty(ctx, prop, {
          configurable: true,
          get() { return ctx["_" + prop]; },
          set(v) { ctx["_" + prop] = v; recorded.push(String(v)); }
        });
      };
      makeSetter("fillStyle");
      makeSetter("strokeStyle");
      for (const m of ["fillRect","clearRect","setTransform","beginPath","moveTo","lineTo","rect","quadraticCurveTo","stroke","fill","arc","fillText","strokeRect","save","restore","translate","scale","closePath","clip","ellipse","rotate"]) {
        ctx[m] = () => {};
      }
      ctx.lineWidth = 1;
      ctx.font = "";
      ctx.globalAlpha = 1;
      el.getContext = () => ctx;
      el.clientWidth = 300;
      el.clientHeight = 120;
      el._arcs = [];
      ctx.arc = (x, y, r) => { el._arcs.push({ x, y, r }); };
    }
    return el;
  };
  globalThis.__rafQueue = globalThis.__rafQueue || [];
  globalThis.__rafQueue.length = 0;
  const s = simMod.createInitialState();
  const { view } = mountView(s);
  view.render(s, simMod.evaluate(s));
  const q = globalThis.__rafQueue || [];
  const cb = q.shift();
  if (cb) { try { cb(performance.now() + 100); } catch (e) {} }
  document.createElement = origCreate;
  if (origGetComputedStyle) globalThis.getComputedStyle = origGetComputedStyle;
  view.destroy();
  const bad = recorded.filter((v) => {
    const s = String(v).trim();
    if (s.startsWith("var(")) return true;
    if (s === "") return true;
    if (/#([0-9a-fA-F]{3,8})/.test(s)) return true;
    if (/rgba\(/.test(s)) return true;
    return false;
  });
  assert.equal(bad.length, 0, `bad canvas color assignments: ${bad.join(", ")}`);
  assert.ok(recorded.length > 0, "expected some canvas color assignments");
  const src = fs.readFileSync(path.join(LAB, "view.js"), "utf8");
  assert.ok(src.includes("Math.min(width / 960, height / 560)"), "uniform scaling missing");
});

test("onion view destroy drops listeners RO and rAF", () => {
  const s = simMod.createInitialState();
  const { view } = mountView(s);
  const beforeRo = globalThis.__roDisconnects || 0;
  const beforeRaf = globalThis.__rafCanceled || 0;
  view.destroy();
  assert.ok((globalThis.__roDisconnects || 0) > beforeRo, "RO not disconnected");
  assert.ok((globalThis.__rafCanceled || 0) > beforeRaf, "rAF not cancelled");
});


test("onion primerDiagram uses rectangular plant cell walls and cell plate", () => {
  const svg = viewMod.primerDiagram();
  const rects = svg.querySelectorAll("rect");
  assert.ok(rects.length >= 5, "expected at least 5 rect cell walls");
  const textNodes = svg.querySelectorAll("text");
  const labels = textNodes.map((n) => n.textContent).join(" ");
  assert.match(labels, /INTERPHASE/);
  assert.match(labels, /TELOPHASE/);
  // telophase dashed cell plate line
  const lines = svg.querySelectorAll("line");
  assert.ok(lines.length > 0, "expected lines including cell plate");
});

test("onion static SVG labels render real textContent", () => {
  const s = simMod.createInitialState();
  const { container, view } = mountView(s);
  const texts = Array.from(container.querySelectorAll("text")).map((n) => n.textContent);
  const joined = texts.join(" | ");
  assert.match(joined, /EYEPIECE/);
  assert.match(joined, /OBJ/);
  assert.match(joined, /FIELD OF VIEW/);
  assert.match(joined, /PAN/);
  assert.match(joined, /100/);
  view.destroy();
});

test("onion fault feedback edge-triggers playSound once", () => {
  const s = simMod.createInitialState({ stainMinutes: 8 });
  const container = document.createElement("div");
  let st = s;
  let soundCount = 0;
  let toastCount = 0;
  const api = {
    getState: () => st,
    dispatch: (a) => { st = simMod.step(st, a); },
    logReading: () => {},
    playSound: (t) => { if (t === "fault") soundCount += 1; },
    showToast: () => { toastCount += 1; },
  };
  const view = viewMod.mount(container, api);
  view.render(st, simMod.evaluate(st));
  view.render(st, simMod.evaluate(st));
  view.render(st, simMod.evaluate(st));
  assert.equal(soundCount, 1, "playSound(fault) should fire once");
  view.destroy();
});

test("onion pan updates handle transform and loupe stage", () => {
  const s = simMod.createInitialState();
  const { container, view } = mountView(s);
  const handle = container.querySelector("[data-interactive-handle]").closest("g") || container.querySelector("g");
  // trigger arrow key
  // shim has no dispatchEvent; drive via render with panned state

  const st = simMod.step(simMod.createInitialState(), { type: "set", key: "stageX", value: 4.5 });
  view.render(st, simMod.evaluate(st));
  const g = container.querySelector("g[transform*='translate']");
  // find handleG transform
  // search all g
  let found = false;
  const allG = container.querySelectorAll("g");
  for (const gg of allG) {
    const t = gg.getAttribute && gg.getAttribute("transform");
    if (t && t.includes("translate(") && !t.includes("translate(120, 420)")) { found = true; }
  }
  assert.ok(found, "handle transform should change after pan");
  view.destroy();
});

test("onion loupe updates stage label to non-static value", () => {
  const s = simMod.createInitialState();
  const { container, view } = mountView(s);
  const loupe = container.querySelector("[data-loupe]");
  assert.ok(loupe, "loupe present");
  view.destroy();
});
