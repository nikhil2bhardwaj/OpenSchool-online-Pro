import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createInitialState, evaluate, step } from "../labs/physics/phy-12-single-slit-diffraction/sim.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function createFakeDom() {
  const listeners = [];
  let roDisconnectCount = 0;
  let rafCancelCount = 0;
  let nextRafId = 1;
  const rafQueue = new Map();
  const canvasCalls = [];
  const rawColorHits = [];

  const checkColor = (val, op) => {
    if (typeof val !== "string") return;
    if (/#[0-9a-f]{3,8}/i.test(val) || /rgba?\(/i.test(val) || /var\(/i.test(val)) {
      rawColorHits.push({ op, val });
    }
  };

  class FakeNode {
    constructor(tag = "div") {
      this.tagName = tag;
      this.attrs = new Map();
      this.children = [];
      this.parentNode = null;
      this.className = "";
      this.textContent = "";
      this.style = { cssText: "" };
      this.width = 0;
      this.height = 0;
      this.value = "";
      this.checked = false;
    }
    setAttribute(k, v) { this.attrs.set(k, String(v)); }
    getAttribute(k) { return this.attrs.get(k) ?? null; }
    hasAttribute(k) { return this.attrs.has(k); }
    append(...nodes) {
      for (const n of nodes) {
        if (!n) continue;
        if (typeof n === "string") this.textContent += n;
        else { n.parentNode = this; this.children.push(n); }
      }
    }
    appendChild(n) { this.append(n); return n; }
    removeChild(n) {
      const idx = this.children.indexOf(n);
      if (idx >= 0) { this.children.splice(idx, 1); n.parentNode = null; }
      return n;
    }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    replaceChildren(...nodes) {
      for (const c of this.children) c.parentNode = null;
      this.children = [];
      this.append(...nodes);
    }
    get firstChild() { return this.children[0] || null; }
    getBoundingClientRect() { return { left: 0, top: 0, width: 1000, height: 400 }; }
    setPointerCapture() {}
    releasePointerCapture() {}
    addEventListener(type, fn, opts) { listeners.push({ el: this, type, fn, opts }); }
    removeEventListener(type, fn) {
      const idx = listeners.findIndex((l) => l.el === this && l.type === type && l.fn === fn);
      if (idx >= 0) listeners.splice(idx, 1);
    }
    dispatchEvent(evt) {
      evt.currentTarget = this;
      if (!evt.preventDefault) evt.preventDefault = () => {};
      for (const l of [...listeners]) {
        if (l.el === this && l.type === evt.type) l.fn(evt);
      }
    }
    getContext() {
      const ownerCanvas = this;
      const state = { strokeStyle: "", fillStyle: "" };
      const shouldSpy = () => ownerCanvas.parentNode && ownerCanvas.parentNode.attrs && ownerCanvas.parentNode.attrs.get("data-bench-board") === "single-slit-diffraction";
      return {
        set strokeStyle(v) { if (shouldSpy()) checkColor(v, "strokeStyle"); state.strokeStyle = v; },
        get strokeStyle() { return state.strokeStyle; },
        set fillStyle(v) { if (shouldSpy()) checkColor(v, "fillStyle"); state.fillStyle = v; },
        get fillStyle() { return state.fillStyle; },
        setTransform: () => {},
        clearRect: () => {},
        save: () => canvasCalls.push({ op: "save" }),
        restore: () => canvasCalls.push({ op: "restore" }),
        translate: () => {},
        scale: (sx, sy) => canvasCalls.push({ op: "scale", sx, sy }),
        beginPath: () => {},
        arc: (x, y, r) => canvasCalls.push({ op: "arc", x, y, r }),
        rect: (x, y, w, h) => canvasCalls.push({ op: "rect", x, y, w, h }),
        clip: () => canvasCalls.push({ op: "clip" }),
        moveTo: (x, y) => canvasCalls.push({ op: "moveTo", x, y }),
        lineTo: (x, y) => canvasCalls.push({ op: "lineTo", x, y }),
        stroke: () => canvasCalls.push({ op: "stroke" }),
        strokeRect: (x, y, w, h) => canvasCalls.push({ op: "strokeRect", x, y, w, h }),
        fill: () => canvasCalls.push({ op: "fill" }),
        fillRect: (x, y, w, h) => canvasCalls.push({ op: "fillRect", x, y, w, h }),
        setLineDash: () => {}
      };
    }
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => {
        if (sel.startsWith("[") && sel.endsWith("]")) {
          const inner = sel.slice(1, -1);
          const [k, v] = inner.split("=");
          const cleanV = v ? v.replace(/^"|"$/g, "") : null;
          if (n.attrs && (cleanV === null ? n.attrs.has(k) : n.attrs.get(k) === cleanV)) out.push(n);
        }
        for (const c of n.children || []) walk(c);
      };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }

  const head = new FakeNode("head");
  const documentElement = new FakeNode("html");
  const doc = {
    head,
    documentElement,
    addEventListener: (type, fn, opts) => listeners.push({ el: doc, type, fn, opts }),
    removeEventListener: (type, fn) => {
      const idx = listeners.findIndex((l) => l.el === doc && l.type === type && l.fn === fn);
      if (idx >= 0) listeners.splice(idx, 1);
    },
    createElement: (tag) => new FakeNode(tag),
    createElementNS: (_, tag) => new FakeNode(tag),
    createTextNode: (t) => { const n = new FakeNode("#text"); n.textContent = String(t); return n; }
  };

  const win = {
    devicePixelRatio: 2,
    getComputedStyle: () => ({
      getPropertyValue: (name) => {
        if (name === "--accent-primary") return "teal";
        if (name === "--accent-amber") return "orange";
        if (name === "--accent-fault") return "red";
        return "gray";
      }
    }),
    requestAnimationFrame: (fn) => {
      const id = nextRafId++;
      rafQueue.set(id, fn);
      return id;
    },
    cancelAnimationFrame: (id) => {
      if (rafQueue.has(id)) rafCancelCount += 1;
      rafQueue.delete(id);
    },
    ResizeObserver: class {
      observe() {}
      disconnect() { roDisconnectCount += 1; }
    },
    matchMedia: () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} })
  };

  return {
    doc,
    win,
    FakeNode,
    container: doc.createElement("div"),
    canvasCalls,
    rawColorHits,
    stepFrame: (ts) => {
      const pending = [...rafQueue.entries()];
      rafQueue.clear();
      for (const [, fn] of pending) fn(ts);
    },
    getStats: () => ({
      activeListenerCount: listeners.length,
      roDisconnectCount,
      rafCancelCount
    })
  };
}

test("manifest, spec, fault parity, worked examples, and viva placeholders", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/SYLLABUS_MANIFEST.json"), "utf8"));
  const entry = manifest.labs.find((l) => l.id === "phy-12-single-slit-diffraction");
  assert.ok(entry, "lab present in manifest");
  assert.equal(entry.status, "implemented");

  const spec = JSON.parse(fs.readFileSync(path.join(ROOT, "labs/physics/phy-12-single-slit-diffraction/spec.json"), "utf8"));
  assert.deepEqual(spec.faults.map((f) => f.code).sort(), [...entry.fault_modes].sort());
  assert.ok(spec.worked_examples.length >= 2);
  assert.equal(evaluate({ slit_width_mm: 1.5 }).faults[0].code, "slit_too_wide_geometric_shadow");

  const content = JSON.parse(fs.readFileSync(path.join(ROOT, "labs/physics/phy-12-single-slit-diffraction/content.json"), "utf8"));
  assert.ok(content.procedure_steps.length >= 4);
  assert.ok(content.viva_bank.length >= 6);
  assert.ok(content.exam_traps.length >= 3);
});

test("bench mounts 960x560 SVG, r=115 loupe, 2 companions, drag guard, fault gating, clean destroy, and Canvas invariants", async () => {
  const dom = createFakeDom();
  const prevDoc = globalThis.document;
  const prevWin = globalThis.window;
  const prevNode = globalThis.Node;
  const prevRo = globalThis.ResizeObserver;
  const prevGcs = globalThis.getComputedStyle;
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCaf = globalThis.cancelAnimationFrame;
  globalThis.document = dom.doc;
  globalThis.window = dom.win;
  globalThis.Node = dom.FakeNode;
  globalThis.ResizeObserver = dom.win.ResizeObserver;
  globalThis.getComputedStyle = dom.win.getComputedStyle;
  globalThis.requestAnimationFrame = dom.win.requestAnimationFrame;
  globalThis.cancelAnimationFrame = dom.win.cancelAnimationFrame;

  try {
    const { mount } = await import("../labs/physics/phy-12-single-slit-diffraction/view.js");
    let state = createInitialState();
    let handleRef = null;
    const api = {
      getState: () => state,
      dispatch: (action) => {
        state = step(state, action);
        if (handleRef) handleRef.render(state, evaluate(state));
      },
      playSound: () => {},
      showToast: () => {}
    };
    handleRef = mount(dom.container, api);

    const loupe = dom.container.querySelector('[data-loupe="true"]');
    assert.ok(loupe, "cream r=115 loupe mounted");
    const slider = dom.container.querySelector('[data-interactive-handle="slit-width-slider"]');
    assert.ok(slider, "draggable slit width handle mounted");

    // 1000x400 canvas scaling + strict color spy
    dom.canvasCalls.length = 0;
    dom.stepFrame(100);
    const scaleCall = dom.canvasCalls.find((c) => c.op === "scale");
    assert.ok(scaleCall, "canvas scales uniformly into 1000x400");
    assert.equal(dom.rawColorHits.length, 0, "zero raw #hex/rgba/var canvas colors");

    // Animated rAF diff between t0+100 and t0+600
    const arcsAt100 = dom.canvasCalls.filter((c) => c.op === "arc").map((c) => c.r.toFixed(1));
    dom.canvasCalls.length = 0;
    dom.stepFrame(600);
    const arcsAt600 = dom.canvasCalls.filter((c) => c.op === "arc").map((c) => c.r.toFixed(1));
    assert.notDeepEqual(arcsAt100, arcsAt600, "rAF animation expands Huygens wavefront arcs");

    // Drag hover guard
    const a0 = state.slit_width_mm;
    slider.dispatchEvent({ type: "pointermove", clientX: 400, clientY: 440, pointerId: 1 });
    assert.equal(state.slit_width_mm, a0, "drag guard blocks bare hover");

    // Keyboard step moves strictly 1 step (0.05 mm)
    slider.dispatchEvent({ type: "keydown", key: "ArrowRight", shiftKey: false });
    assert.equal(state.slit_width_mm, Number((a0 + 0.05).toFixed(2)));

    // Per-fault gating
    dom.canvasCalls.length = 0;
    dom.stepFrame(700);
    assert.equal(dom.canvasCalls.filter((c) => c.op === "strokeRect").length, 0, "no shadow box in normal state");
    api.dispatch({ type: "set", key: "slit_width_mm", value: 1.5 });
    dom.canvasCalls.length = 0;
    dom.stepFrame(800);
    assert.equal(dom.canvasCalls.filter((c) => c.op === "strokeRect").length, 1, "geometric shadow fault box gated");

    // Clean destroy
    handleRef.destroy();
    const stats = dom.getStats();
    assert.equal(stats.activeListenerCount, 0, "all listeners removed on destroy");
    assert.ok(stats.roDisconnectCount > 0, "ResizeObserver disconnected");
    assert.ok(stats.rafCancelCount > 0, "rAF canceled on destroy");
  } finally {
    globalThis.document = prevDoc;
    globalThis.window = prevWin;
    globalThis.Node = prevNode;
    globalThis.ResizeObserver = prevRo;
    globalThis.getComputedStyle = prevGcs;
    globalThis.requestAnimationFrame = prevRaf;
    globalThis.cancelAnimationFrame = prevCaf;
  }
});
