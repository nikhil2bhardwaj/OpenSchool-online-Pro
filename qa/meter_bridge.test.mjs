import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-12-meter-bridge");

test("meter bridge sim computes Wheatstone balance and resistivity", async () => {
  const mod = await import("../labs/physics/phy-12-meter-bridge/sim.js");
  const state = mod.createInitialState({ knownResistance: 10, balanceLength: 40 });
  const derived = mod.evaluate(state);
  assert.equal(derived.derived.X_ohm, 15);
  assert.ok(Math.abs(derived.derived.resistivity_ohm_m - 4.71238898038469e-7) < 1e-12);
  assert.ok(Math.abs(derived.trueNullLength - 40) < 1e-9);
});

test("meter bridge sim guards null/invalid and resetFaults clears", async () => {
  const mod = await import("../labs/physics/phy-12-meter-bridge/sim.js");
  const s = mod.step(null, { type: "set", key: "balanceLength", value: 50 });
  assert.ok(s && typeof s === "object");
  const d = mod.evaluate(mod.createInitialState({ polarityReversed: true, looseContact: true }));
  assert.ok(Array.isArray(d.faults) && d.faults.length > 0);
  const cleared = mod.step(mod.createInitialState({ polarityReversed: true, looseContact: true }), { type: "resetFaults" });
  assert.equal(cleared.polarityReversed, false);
  assert.equal(cleared.looseContact, false);
});

test("meter bridge sim stores lengths/positions in SI meters and looseContact varies with tSec", async () => {
  const mod = await import("../labs/physics/phy-12-meter-bridge/sim.js");
  const state = mod.createInitialState({ knownResistance: 10, balanceLength: 40 });
  assert.equal(state.bridgeLengthM, 1.0);
  assert.ok(state.balanceLengthM >= 0 && state.balanceLengthM <= 1);
  assert.ok(state.jockeyPosM >= 0 && state.jockeyPosM <= 1);

  const base = mod.createInitialState({ knownResistance: 10, balanceLength: 40, looseContact: true });
  const d1 = mod.evaluate(base, { tSec: 0.2 });
  const d2 = mod.evaluate(base, { tSec: 1.7 });
  assert.notEqual(d1.deflectionDiv, d2.deflectionDiv);
});

test("meter bridge sim jockey-adjust and SI sync", async () => {
  const mod = await import("../labs/physics/phy-12-meter-bridge/sim.js");
  const s0 = mod.createInitialState({ balanceLength: 40 });
  const s1 = mod.step(s0, { type: "jockey-adjust", delta: 5 });
  assert.equal(s1.balanceLength, 45);
  assert.ok(Math.abs(s1.balanceLengthM - 0.45) < 1e-9);
  assert.ok(Math.abs(s1.jockeyPosM - 0.45) < 1e-9);
});

test("meter bridge spec exposes 4 boolean toggles and worked_examples >= 2", () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const keys = spec.parameters.map((p) => p.key);
  for (const k of ["keyClosed", "polarityReversed", "looseContact", "jockeyScraped"]) {
    assert.ok(keys.includes(k), `missing toggle ${k}`);
  }
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
  assert.ok(Array.isArray(spec.qa_script_actions.fault_state));
  const joined = JSON.stringify(spec.qa_script_actions.fault_state);
  assert.ok(joined.includes("looseContact") || joined.includes("polarityReversed"), "fault_state must trigger a real fault");
});

test("meter bridge spec worked_examples[1] includes R = 10.0 Ω and no ? artifacts", () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const ex = spec.worked_examples[1];
  assert.ok(ex, "worked_examples[1] missing");
  assert.ok(JSON.stringify(ex.given).includes("10.0"), "given must include R = 10.0 Ω");
  const blob = JSON.stringify(ex);
  assert.ok(!blob.includes("?"), "worked_examples[1] must not contain ? draft artifacts");
});

test("meter bridge content v6/v7 include model_answer placeholders", () => {
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const v6 = content.viva_bank.find((v) => v.id === "v6");
  const v7 = content.viva_bank.find((v) => v.id === "v7");
  assert.ok(v6 && v6.model_answer, "v6 missing model_answer");
  assert.ok(v7 && v7.model_answer, "v7 missing model_answer");
  assert.match(v6.model_answer, /\{\{[^}]+\}\}/, "v6.model_answer must contain a placeholder");
  assert.match(v7.model_answer, /\{\{[^}]+\}\}/, "v7.model_answer must contain a placeholder");
});

test("meter bridge view mounts 960x560 bench with 5 Bezier cables, live jockey/loupe update, G dial & destroy cleanup", async () => {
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
      parentNode: null,
      clientWidth: 960,
      clientHeight: 560,
      getAttribute(n) { return Object.prototype.hasOwnProperty.call(attrs, n) ? attrs[n] : null; },
      setAttribute(n, v) { attrs[n] = String(v); },
      removeAttribute(n) { delete attrs[n]; },
      appendChild(c) { children.push(c); if (c && typeof c === "object") c.parentNode = el; return c; },
      append(...xs) { for (const x of xs.flat(Infinity)) { if (x != null) this.appendChild(typeof x === "string" ? { nodeType: 3, textContent: x, parentNode: el } : x); } },
      replaceChildren(...xs) { children.length = 0; this.append(...xs); },
      remove() {},
      setPointerCapture() {},
      releasePointerCapture() {},
      addEventListener(t, fn) { if (!listeners.has(t)) listeners.set(t, []); listeners.get(t).push(fn); },
      removeEventListener(t, fn) { const a = listeners.get(t); if (!a) return; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); },
      getBoundingClientRect() { return { x: 0, y: 0, left: 0, top: 0, right: 960, bottom: 560, width: 960, height: 560 }; },
      getContext() {
        return {
          fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, rect() {},
          stroke() {}, fill() {}, arc() {}, save() {}, restore() {}, translate() {}, scale() {}, closePath() {},
          clip() {}, setLineDash() {}, lineWidth: 1, globalAlpha: 1, fillStyle: "", strokeStyle: ""
        };
      },
      querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const match = (n) => {
          if (!n || typeof n !== "object") return false;
          const s = String(sel).trim();
          const m = s.match(/^([a-zA-Z]+)?\s*\[([^\]=]+)(?:="([^"]*)")?\]$/);
          if (m) {
            if (m[1] && String(n.tagName || "").toLowerCase() !== m[1].toLowerCase()) return false;
            const a = n.getAttribute?.(m[2]);
            return m[3] === undefined ? a != null : String(a) === m[3];
          }
          return /^[a-zA-Z]+$/.test(s) && String(n.tagName || "").toLowerCase() === s.toLowerCase();
        };
        const walk = (n) => { for (const c of (n?._children || [])) { if (c && typeof c === "object") { if (match(c)) out.push(c); walk(c); } } };
        walk(this);
        return out;
      }
    };
    Object.defineProperty(el, "textContent", {
      configurable: true,
      get() { return children.map((c) => typeof c === "string" ? c : c?.textContent || "").join(""); },
      set(v) { children.length = 0; children.push(String(v)); }
    });
    if (globalThis.Node?.prototype) Object.setPrototypeOf(el, globalThis.Node.prototype);
    return el;
  }
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevNode = globalThis.Node;
  const prevHTMLEl = globalThis.HTMLElement;
  const prevPerf = globalThis.performance;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancel = globalThis.cancelAnimationFrame;
  const prevRO = globalThis.ResizeObserver;
  const prevStyle = globalThis.getComputedStyle;
  let roDisc = 0, rafCanc = 0;
  globalThis.Node = function () {};
  globalThis.HTMLElement = function () {};
  globalThis.document = { createElement: makeEl, createElementNS: (_, t) => makeEl(t), createTextNode: (t) => ({ textContent: t }), head: { append() {}, appendChild() {} }, documentElement: { style: {} }, addEventListener() {}, removeEventListener() {}, hidden: false, querySelector: () => null, querySelectorAll: () => [] };
  globalThis.window = { devicePixelRatio: 1 };
  globalThis.performance = { now: () => 1000 };
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => { rafCanc += 1; };
  globalThis.ResizeObserver = class { observe() {} disconnect() { roDisc += 1; } };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "teal" });
  try {
    const sim = await import("../labs/physics/phy-12-meter-bridge/sim.js");
    const mod = await import("../labs/physics/phy-12-meter-bridge/view.js");
    assert.equal(typeof mod.primerDiagram, "function");
    const state = sim.createInitialState({ knownResistance: 10, balanceLength: 40 });
    const container = makeEl("div");
    const view = mod.mount(container, { getState: () => state, dispatch(a) { if (a?.type === "set") state[a.key] = a.value; }, logReading() {}, playSound() {}, showToast() {} });
    const svg = container.querySelectorAll("svg").find((s) => s.getAttribute("viewBox") === "0 0 960 560");
    assert.ok(svg, "960x560 bench SVG missing");
    const bezierPaths = svg.querySelectorAll("path").filter((p) => / C /.test(p.getAttribute("d") || ""));
    assert.ok(bezierPaths.length >= 5, `expected >= 5 cubic Bezier cables, got ${bezierPaths.length}`);
    const jockey = svg.querySelector("[data-interactive-handle]");
    const loupe = svg.querySelector('[data-loupe="true"]');
    assert.ok(jockey && loupe, "jockey handle and loupe required");
    const t1 = jockey.getAttribute("transform");
    const l1 = loupe.textContent;
    state.balanceLength = 65;
    view.render(state, sim.evaluate(state));
    assert.notEqual(jockey.getAttribute("transform"), t1, "jockey transform did not update");
    assert.notEqual(loupe.textContent, l1, "loupe readout did not update");
    const gCircle = svg.querySelectorAll("circle").find((c) => c.getAttribute("cx") === "480" && c.getAttribute("cy") === "110");
    assert.ok(gCircle && Number(gCircle.getAttribute("r")) >= 48, "G dial radius should be >= 48");
    view.destroy();
    assert.equal((jockey._listeners.get("keydown") || []).length, 0, "jockey keydown leaked");
    assert.ok(rafCanc > 0 || roDisc > 0, "destroy should cancel rAF or disconnect RO");
  } finally {
    globalThis.document = prevDoc; globalThis.window = prevWin; globalThis.Node = prevNode; globalThis.HTMLElement = prevHTMLEl;
    globalThis.performance = prevPerf; globalThis.requestAnimationFrame = prevRaf; globalThis.cancelAnimationFrame = prevCancel;
    globalThis.ResizeObserver = prevRO; globalThis.getComputedStyle = prevStyle;
  }
});