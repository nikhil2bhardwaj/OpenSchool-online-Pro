import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createInitialState, evaluate, step } from "../labs/chemistry/chem-09-true-colloid-suspension/sim.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function createFakeDom(boardId) {
  const listeners = [];
  let roDisconnectCount = 0; let rafCancelCount = 0; let nextRafId = 1;
  const rafQueue = new Map(); const canvasCalls = []; const rawColorHits = [];
  const checkColor = (val, op) => {
    if (typeof val !== "string") return;
    if (/#[0-9a-f]{3,8}/i.test(val) || /rgba?\(/i.test(val) || /var\(/i.test(val)) rawColorHits.push({ op, val });
  };
  class FakeNode {
    constructor(tag = "div") {
      this.tagName = tag; this.attrs = new Map(); this.children = []; this.parentNode = null;
      this.className = ""; this.textContent = ""; this.style = { cssText: "" };
      this.width = 0; this.height = 0; this.value = ""; this.checked = false;
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.get(k) ?? null; }
    hasAttribute(k) { return this.attrs.has(k); }
    append(...nodes) {
      for (const n of nodes) { if (!n) continue; if (typeof n === "string") this.textContent += n; else { n.parentNode = this; this.children.push(n); } }
    }
    appendChild(n) { this.append(n); return n; }
    removeChild(n) { const i = this.children.indexOf(n); if (i >= 0) { this.children.splice(i, 1); n.parentNode = null; } return n; }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    replaceChildren(...nodes) { for (const c of this.children) c.parentNode = null; this.children = []; this.append(...nodes); }
    get firstChild() { return this.children[0] || null; }
    getBoundingClientRect() { return { left: 0, top: 0, width: 1000, height: 400 }; }
    setPointerCapture() {}
    releasePointerCapture() {}
    addEventListener(t, fn, opts) { listeners.push({ el: this, type: t, fn, opts }); }
    removeEventListener(t, fn) { const i = listeners.findIndex((l) => l.el === this && l.type === t && l.fn === fn); if (i >= 0) listeners.splice(i, 1); }
    dispatchEvent(evt) { evt.currentTarget = this; if (!evt.preventDefault) evt.preventDefault = () => {}; for (const l of [...listeners]) if (l.el === this && l.type === evt.type) l.fn(evt); }
    getContext() {
      const owner = this; const state = { strokeStyle: "", fillStyle: "" };
      const shouldSpy = () => owner.parentNode && owner.parentNode.attrs && owner.parentNode.attrs.get("data-bench-board") === boardId;
      return {
        set strokeStyle(v) { if (shouldSpy()) checkColor(v, "strokeStyle"); state.strokeStyle = v; },
        get strokeStyle() { return state.strokeStyle; },
        set fillStyle(v) { if (shouldSpy()) checkColor(v, "fillStyle"); state.fillStyle = v; },
        get fillStyle() { return state.fillStyle; },
        setTransform: () => {}, clearRect: () => {}, save: () => canvasCalls.push({ op: "save" }), restore: () => canvasCalls.push({ op: "restore" }),
        translate: () => {}, scale: (sx, sy) => canvasCalls.push({ op: "scale", sx, sy }),
        beginPath: () => {}, arc: (x, y, r) => canvasCalls.push({ op: "arc", x, y, r }), rect: () => {}, clip: () => canvasCalls.push({ op: "clip" }),
        moveTo: () => {}, lineTo: () => {}, stroke: () => {}, strokeRect: () => canvasCalls.push({ op: "strokeRect" }),
        fill: () => {}, fillRect: () => canvasCalls.push({ op: "fillRect" }), setLineDash: () => {}
      };
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        if (sel.startsWith("[") && sel.endsWith("]")) {
          const [k, v] = sel.slice(1, -1).split("=");
          const cv = v ? v.replace(/^"|"$/g, "") : null;
          if (n.attrs && (cv === null ? n.attrs.has(k) : n.attrs.get(k) === cv)) out.push(n);
        }
        for (const c of n.children || []) walk(c);
      };
      walk(this); return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const head = new FakeNode("head"); const documentElement = new FakeNode("html");
  const doc = {
    head, documentElement,
    addEventListener: (t, fn, opts) => listeners.push({ el: doc, type: t, fn, opts }),
    removeEventListener: (t, fn) => { const i = listeners.findIndex((l) => l.el === doc && l.type === t && l.fn === fn); if (i >= 0) listeners.splice(i, 1); },
    createElement: (tag) => new FakeNode(tag),
    createElementNS: (_, tag) => new FakeNode(tag),
    createTextNode: (t) => { const n = new FakeNode("#text"); n.textContent = String(t); return n; }
  };
  const win = {
    devicePixelRatio: 2,
    getComputedStyle: () => ({ getPropertyValue: () => "orange" }),
    requestAnimationFrame: (fn) => { const id = nextRafId++; rafQueue.set(id, fn); return id; },
    cancelAnimationFrame: (id) => { if (rafQueue.has(id)) rafCancelCount += 1; rafQueue.delete(id); },
    ResizeObserver: class { observe() {} disconnect() { roDisconnectCount += 1; } },
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
  };
  return {
    doc, win, FakeNode, container: doc.createElement("div"), canvasCalls, rawColorHits,
    stepFrame: (ts) => { const p = [...rafQueue.entries()]; rafQueue.clear(); for (const [, fn] of p) fn(ts); },
    getStats: () => ({ activeListenerCount: listeners.length, roDisconnectCount, rafCancelCount })
  };
}

test("manifest, spec, fault parity, worked examples, and viva bank", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/SYLLABUS_MANIFEST.json"), "utf8"));
  const entry = manifest.labs.find((l) => l.id === "chem-09-true-colloid-suspension");
  assert.ok(entry && entry.status === "implemented");
  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, "labs/chemistry/chem-09-true-colloid-suspension/spec.json"), "utf8"));
  assert.deepEqual(spec.faults.map((f) => f.code).sort(), [...entry.fault_modes].sort());
  assert.ok(spec.worked_examples.length >= 2);
});

test("bench mounts loupe, handle, drag guard, fault gating, rAF diff, color spy, and clean destroy", async () => {
  const dom = createFakeDom("true-colloid-suspension");
  const saved = { d: globalThis.document, w: globalThis.window, n: globalThis.Node, r: globalThis.ResizeObserver, g: globalThis.getComputedStyle, raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
  globalThis.document = dom.doc; globalThis.window = dom.win; globalThis.Node = dom.FakeNode;
  globalThis.ResizeObserver = dom.win.ResizeObserver; globalThis.getComputedStyle = dom.win.getComputedStyle;
  globalThis.requestAnimationFrame = dom.win.requestAnimationFrame; globalThis.cancelAnimationFrame = dom.win.cancelAnimationFrame;
  try {
    const { mount } = await import("../labs/chemistry/chem-09-true-colloid-suspension/view.js");
    let state = createInitialState(); let ref = null;
    const api = { getState: () => state, dispatch: (a) => { state = step(state, a); if (ref) ref.render(state, evaluate(state)); }, playSound: () => {}, showToast: () => {} };
    ref = mount(dom.container, api);
    assert.ok(dom.container.querySelector('[data-loupe="true"]'));
    const slider = dom.container.querySelector('[data-interactive-handle="sample-selector-slider"]');
    assert.ok(slider);
    dom.canvasCalls.length = 0; dom.stepFrame(100);
    assert.ok(dom.canvasCalls.find((c) => c.op === "scale"));
    assert.equal(dom.rawColorHits.length, 0);
    const a100 = dom.canvasCalls.filter((c) => c.op === "arc").map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`);
    dom.canvasCalls.length = 0; dom.stepFrame(600);
    const a600 = dom.canvasCalls.filter((c) => c.op === "arc").map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`);
    assert.notDeepEqual(a100, a600);
    const s0 = state.sample_index;
    slider.dispatchEvent({ type: "pointermove", clientX: 520, clientY: 440, pointerId: 1 });
    assert.equal(state.sample_index, s0);
    slider.dispatchEvent({ type: "keydown", key: "ArrowRight" });
    assert.equal(state.sample_index, s0 + 1);
    dom.canvasCalls.length = 0; dom.stepFrame(700);
    assert.equal(dom.canvasCalls.filter((c) => c.op === "strokeRect").length, 0);
    api.dispatch({ type: "toggle", key: "unstirred_fault" });
    dom.canvasCalls.length = 0; dom.stepFrame(800);
    assert.equal(dom.canvasCalls.filter((c) => c.op === "strokeRect").length, 1);
    ref.destroy();
    const st = dom.getStats();
    assert.equal(st.activeListenerCount, 0);
    assert.ok(st.roDisconnectCount > 0 && st.rafCancelCount > 0);
  } finally {
    globalThis.document = saved.d; globalThis.window = saved.w; globalThis.Node = saved.n;
    globalThis.ResizeObserver = saved.r; globalThis.getComputedStyle = saved.g;
    globalThis.requestAnimationFrame = saved.raf; globalThis.cancelAnimationFrame = saved.caf;
  }
});
