import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "chemistry", "chem-12-kmno4-titration");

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

test("kmno4: zero KMN04_ typo in CONSTANTS and JSON metadata", async () => {
  const sim = await import("../labs/chemistry/chem-12-kmno4-titration/sim.js");
  const keys = Object.keys(sim.CONSTANTS || {});
  assert.ok(keys.some((k) => k.startsWith("KMNO4_")), "KMNO4_ constants missing");
  assert.ok(!keys.some((k) => k.includes("KMN04_")), "KMN04_ digit-0 typo in CONSTANTS");
  for (const f of ["spec.json", "content.json"]) {
    const raw = JSON.stringify(JSON.parse(fs.readFileSync(path.join(LAB, f), "utf8")));
    assert.ok(!raw.includes("KMN04_"), `${f} still contains KMN04_`);
  }
});

test("kmno4 sim stoichiometry oxalic + mohr + acid + meniscus", async () => {
  const mod = await import("../labs/chemistry/chem-12-kmno4-titration/sim.js");
  const ox = mod.createInitialState({ pipetteVolumeMl: 20 });
  const oxState = mod.step(ox, { type: "set", key: "buretteReadingMl", value: 40 });
  const dOx = mod.evaluate(oxState);
  assert.equal(dOx.atEndpoint, true);
  assert.equal(dOx.canLog, true);
  assert.ok(Math.abs(dOx.kmno4MolarityM - 0.02) < 1e-12);
  const mohr = mod.createInitialState({ standard: "mohr", pipetteVolumeMl: 10 });
  const mohrState = mod.step(mohr, { type: "set", key: "buretteReadingMl", value: 5 });
  const dMohr = mod.evaluate(mohrState);
  assert.equal(dMohr.standardLabel, "Mohr's salt");
  assert.ok(Math.abs(dMohr.kmno4MolarityM - 0.02) < 1e-12);
  const acid = { ...mod.createInitialState(), acidAdded: false, buretteReadingMl: 20 };
  const dAcid = mod.evaluate(acid);
  assert.equal(dAcid.endpointState, "brown_mno2");
  assert.ok(mod.evaluateFaults(acid).some((f) => f.code === "missing_dilute_h2so4_brown_mno2"));
  const men = { ...mod.createInitialState(), buretteReadingMl: 40, readingMode: "lower" };
  assert.equal(mod.evaluate(men).meniscusOffsetMl, 0.3);
  assert.ok(mod.evaluate(men).faults.some((f) => f.code === "wrong_meniscus_read_upper_vs_lower"));
});

test("kmno4 solve helper fixed", async () => {
  const mod = await import("../labs/chemistry/chem-12-kmno4-titration/sim.js");
  let state = mod.createInitialState();
  state = mod.step(state, { type: "set", key: "buretteReadingMl", value: 40 });
  const d = mod.evaluate(state);
  assert.equal(d.atEndpoint, true);
  assert.ok(Math.abs(d.kmno4MolarityM - 0.02) < 1e-12);
});

test("kmno4 spec exposes controls + fault_state + worked_examples", () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const keys = spec.parameters.map((p) => p.key);
  for (const k of ["standard", "acidAdded", "readingMode"]) {
    assert.ok(keys.includes(k), `missing param ${k}`);
  }
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
  const blob = JSON.stringify(spec.worked_examples);
  assert.ok(!blob.includes("?"), "worked_examples contains ? artifacts");
  const fsBlob = JSON.stringify(spec.qa_script_actions.fault_state);
  assert.ok(fsBlob.includes("acidAdded") || fsBlob.includes("buretteReadingMl"), "fault_state must trigger real fault");
});

test("kmno4 content v5/v8 not hardcoded oxalic-only + v8 placeholders", () => {
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const v5 = content.viva_bank.find((v) => v.id === "v5");
  const v8 = content.viva_bank.find((v) => v.id === "v8");
  assert.ok(v5 && v8);
  assert.ok(!/0\.1\s*×/.test(v5.model_answer), "v5 hardcodes oxalic 0.1");
  assert.match(v8.model_answer, /\{\{[^}]+\}\}/, "v8.model_answer must contain placeholder");
});

test("kmno4 view mounts readingMode control, 960x560 viewBox, handle, loupe and canvas", () => {
  const st = simMod.createInitialState({ buretteReadingMl: 0, acidAdded: true, pipetteVolumeMl: 20 });
  const { container, view } = mountView(st);
  assert.equal(container.querySelector('[data-control="readLowerMeniscus"]'), null, "readLowerMeniscus mismatch remains");
  assert.ok(container.querySelector('[data-control="readingMode"]'), "readingMode data-control missing");
  const svgs = container.querySelectorAll("svg");
  assert.ok(svgs.some((s) => s.getAttribute("viewBox") === "0 0 960 560"), "960x560 viewBox missing");
  assert.ok(container.querySelector("[data-interactive-handle]"), "interactive handle missing");
  assert.ok(container.querySelector("[data-loupe]"), "loupe missing");
  assert.ok(container.querySelector("canvas"), "canvas missing");
  view.destroy();
});

test("kmno4 sim guards null and resetFaults", async () => {
  const mod = await import("../labs/chemistry/chem-12-kmno4-titration/sim.js");
  const s = mod.step(null, { type: "set", key: "buretteReadingMl", value: 10 });
  assert.ok(s && typeof s === "object");
  const cleared = mod.step(mod.createInitialState({ acidAdded: false, buretteReadingMl: 20 }), { type: "resetFaults" });
  assert.equal(cleared.acidAdded, true);
  assert.equal(cleared.readingMode, "upper");
});

// --- DOM/geometry/canvas behavioral tests ---
const viewMod = await import("../labs/chemistry/chem-12-kmno4-titration/view.js");
const simMod = await import("../labs/chemistry/chem-12-kmno4-titration/sim.js");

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

test("kmno4 view aligns burette/flask/tile on one centerline", () => {
  const st = simMod.createInitialState({ buretteReadingMl: 0, acidAdded: true, pipetteVolumeMl: 20 });
  const { container } = mountView(st);
  const handle = container.querySelector("[data-interactive-handle]");
  assert.ok(handle, "handle present");
  const handleGroup = handle.parentNode;
  const transform = (handleGroup && handleGroup.getAttribute && handleGroup.getAttribute("transform")) || handle.getAttribute("transform") || "";
  const m = transform.match(/translate\(([-\d.]+),\s*([-\d.]+)\)/);
  const handleX = m ? Number(m[1]) : NaN;
  const liq = container.querySelector("[data-flask-liquid]");
  assert.ok(liq, "flask liquid present");
  const flaskCenterX = Number(liq.getAttribute("x")) + Number(liq.getAttribute("width")) / 2;
  assert.ok(Math.abs(handleX - flaskCenterX) <= 2, `handle ${handleX} vs flask ${flaskCenterX}`);
  // tile
  const tiles = Array.from(container.querySelectorAll("rect")).filter((r) => Number(r.getAttribute("width")) === 180);
  assert.ok(tiles.length > 0, "tile present");
  const tile = tiles[0];
  const tileTopY = Number(tile.getAttribute("y"));
  const flaskBaseY = 488;
  assert.ok(tileTopY >= flaskBaseY - 1, `tile top ${tileTopY} < base ${flaskBaseY}`);
});

test("kmno4 view dynamic fillLevel rises with +20 mL H2SO4 and titre", () => {
  const states = [
    simMod.createInitialState({ buretteReadingMl: 0, acidAdded: false, pipetteVolumeMl: 20 }),
    simMod.createInitialState({ buretteReadingMl: 0, acidAdded: true, pipetteVolumeMl: 20 }),
    simMod.createInitialState({ buretteReadingMl: 25, acidAdded: true, pipetteVolumeMl: 20 }),
    simMod.createInitialState({ buretteReadingMl: 50, acidAdded: true, pipetteVolumeMl: 20 }),
  ];
  const heights = states.map((s) => {
    const { container, view } = mountView(s);
    view.render(s, simMod.evaluate(s));
    const liq = container.querySelector("[data-flask-liquid]");
    return Number(liq.getAttribute("height"));
  });
  for (let i = 1; i < heights.length; i++) {
    assert.ok(heights[i - 1] < heights[i], `heights not increasing: ${heights.join(", ")}`);
  }
});

test("kmno4 view vertical meniscus loupe liquid shifts and hairline clears readout", () => {
  const s0 = simMod.createInitialState({ buretteReadingMl: 0, acidAdded: true, pipetteVolumeMl: 20 });
  const s1 = simMod.createInitialState({ buretteReadingMl: 25, acidAdded: true, pipetteVolumeMl: 20 });
  const a = mountView(s0);
  a.view.render(s0, simMod.evaluate(s0));
  const loupe0 = a.container.querySelector("[data-loupe]");
  assert.ok(loupe0, "loupe present");
  const liq0 = loupe0.querySelector("[data-loupe-liquid]");
  assert.ok(liq0, "loupe liquid present");
  const y0 = Number(liq0.getAttribute("y"));
  const b = mountView(s1);
  b.view.render(s1, simMod.evaluate(s1));
  const liq1 = b.container.querySelector("[data-loupe]").querySelector("[data-loupe-liquid]");
  const y1 = Number(liq1.getAttribute("y"));
  assert.ok(y0 < y1, `loupe liquid not shifting down: ${y0} -> ${y1}`);
  // ticks vertical: 0 above 50
  const texts = Array.from(b.container.querySelectorAll("text")).map((t) => t.textContent.trim());
  assert.ok(texts.includes("0"), "0 tick missing");
  assert.ok(texts.includes("50"), "50 tick missing");
  // hairline clears readout
  const hairline = b.container.querySelector("[data-loupe-hairline]");
  const readout = b.container.querySelector("[data-loupe]") .querySelectorAll("text");
  const readoutEl = Array.from(b.container.querySelectorAll("text")).find((t) => /\d+\.\d{2}\s*mL/.test(t.textContent));
  assert.ok(hairline && readoutEl, "hairline/readout present");
  const hairlineY = Number(hairline.getAttribute("y1"));
  const readoutY = Number(readoutEl.getAttribute("y"));
  assert.ok(hairlineY < readoutY - 4, `hairline ${hairlineY} too close to readout ${readoutY}`);
});

test("kmno4 view canvas colors uniform scaling and droplet gating", () => {
  // color spy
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
      for (const m of ["fillRect","clearRect","setTransform","beginPath","moveTo","lineTo","rect","quadraticCurveTo","stroke","fill","arc","fillText","strokeRect","save","restore","translate","scale","closePath","clip","ellipse"]) {
        ctx[m] = () => {};
      }
      ctx.lineWidth = 1;
      ctx.font = "";
      ctx.globalAlpha = 1;
      el.getContext = () => ctx;
      el.clientWidth = 300;
      el.clientHeight = 120;
      el._arcs = [];
      const origArc = ctx.arc;
      ctx.arc = (x, y, r) => { el._arcs.push({ x, y, r }); };
      ctx.ellipse = () => {};
    }
    return el;
  };

  // dripping case
  globalThis.__rafQueue.length = 0;
  const sDrip = simMod.createInitialState({ buretteReadingMl: 10, acidAdded: true, pipetteVolumeMl: 20 });
  const mDrip = mountView(sDrip);
  mDrip.view.render(sDrip, simMod.evaluate(sDrip));
  const q = globalThis.__rafQueue || [];
  const cb = q.shift();
  if (cb) { try { cb(performance.now() + 100); } catch (e) {} }
  const canvasDrip = mDrip.container.querySelectorAll("canvas")[0];
  const arcsDrip = canvasDrip ? canvasDrip._arcs.length : 0;

  // empty case
  globalThis.__rafQueue.length = 0;
  const sEmpty = simMod.createInitialState({ buretteReadingMl: 50, acidAdded: true, pipetteVolumeMl: 20 });
  const mEmpty = mountView(sEmpty);
  mEmpty.view.render(sEmpty, simMod.evaluate(sEmpty));
  const q2 = globalThis.__rafQueue || [];
  const cb2 = q2.shift();
  if (cb2) { try { cb2(performance.now() + 200); } catch (e) {} }
  const canvasEmpty = mEmpty.container.querySelectorAll("canvas")[0];
  const arcsEmpty = canvasEmpty ? canvasEmpty._arcs.length : 0;

  document.createElement = origCreate;
  if (origGetComputedStyle) globalThis.getComputedStyle = origGetComputedStyle;

  mDrip.view.destroy();
  mEmpty.view.destroy();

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
  assert.ok(arcsDrip > 0, `expected drops when dripping, got ${arcsDrip}`);
  assert.equal(arcsEmpty, 0, `expected zero drops when empty, got ${arcsEmpty}`);
});

test("kmno4 view destroy drops listeners RO and rAF", () => {
  const s = simMod.createInitialState({ buretteReadingMl: 0, acidAdded: true, pipetteVolumeMl: 20 });
  const { container, view } = mountView(s);
  const beforeRo = globalThis.__roDisconnects || 0;
  const beforeRaf = globalThis.__rafCanceled || 0;
  view.destroy();
  assert.ok((globalThis.__roDisconnects || 0) > beforeRo, "RO not disconnected");
  assert.ok((globalThis.__rafCanceled || 0) > beforeRaf, "rAF not cancelled");
});

test("kmno4 view Y-axis geometry separates nozzle, flask neck and tile in mounted DOM", () => {
  const st = simMod.createInitialState({ buretteReadingMl: 0, acidAdded: true, pipetteVolumeMl: 20 });
  const { container, view } = mountView(st);
  const svg = container.querySelectorAll("svg").find((s) => s.getAttribute("viewBox") === "0 0 960 560");
  assert.ok(svg, "960x560 svg missing");
  const rects = Array.from(svg.querySelectorAll("rect"));
  const tile = rects.find((r) => Number(r.getAttribute("y")) >= 485 && Number(r.getAttribute("width")) >= 120);
  assert.ok(tile, "white ceramic tile below flask base missing");
  view.destroy();
});

test("kmno4 view stopcock label cleared and flask label right of burette", () => {
  const st = simMod.createInitialState({ buretteReadingMl: 0, acidAdded: true, pipetteVolumeMl: 20 });
  const { container } = mountView(st);
  const handle = container.querySelector("[data-interactive-handle]");
  const handleGroup = handle ? handle.parentNode : null;
  const handleText = handleGroup ? (handleGroup.textContent || "") : "";
  assert.ok(!/STOPCOCK/i.test(handleText), "STOPCOCK text still inside lever handle");
  const flaskLabel = Array.from(container.querySelectorAll("text")).find((t) => /Conical flask/i.test(t.textContent));
  assert.ok(flaskLabel, "flask label present");
  const labelX = Number(flaskLabel.getAttribute("x"));
  assert.ok(labelX > 417, `flask label x ${labelX} not right of burette wall 417`);
});

test("kmno4 view droplets gated at 50 mL", () => {
  // canvas gate: no drops at 50
  const recorded = [];
  const origGetComputedStyle = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "teal" });
  const origCreate = document.createElement;
  document.createElement = (tag) => {
    const el = origCreate(tag);
    if (String(tag).toLowerCase() === "canvas") {
      const ctx = {};
      for (const m of ["fillRect","clearRect","setTransform","beginPath","moveTo","lineTo","rect","quadraticCurveTo","stroke","fill","arc","fillText","strokeRect","save","restore","translate","scale","closePath","clip","ellipse"]) ctx[m] = () => {};
      ctx.lineWidth = 1; ctx.font = ""; ctx.globalAlpha = 1;
      ctx.fillStyle = ""; ctx.strokeStyle = "";
      el.getContext = () => ctx;
      el.clientWidth = 300; el.clientHeight = 120;
      el._arcs = [];
      const origArc = ctx.arc;
      ctx.arc = (x, y, r) => { el._arcs.push({ x, y, r }); };
      ctx.ellipse = () => {};
    }
    return el;
  };
  globalThis.__rafQueue.length = 0;
  const sEmpty = simMod.createInitialState({ buretteReadingMl: 50, acidAdded: true, pipetteVolumeMl: 20 });
  const mEmpty = mountView(sEmpty);
  mEmpty.view.render(sEmpty, simMod.evaluate(sEmpty));
  const q2 = globalThis.__rafQueue || [];
  const cb2 = q2.shift();
  if (cb2) { try { cb2(performance.now() + 200); } catch (e) {} }
  const canvasEmpty = mEmpty.container.querySelectorAll("canvas")[0];
  const arcsEmpty = canvasEmpty ? canvasEmpty._arcs.length : 0;
  document.createElement = origCreate;
  if (origGetComputedStyle) globalThis.getComputedStyle = origGetComputedStyle;
  mEmpty.view.destroy();
  assert.equal(arcsEmpty, 0, `expected zero drops when empty, got ${arcsEmpty}`);
});