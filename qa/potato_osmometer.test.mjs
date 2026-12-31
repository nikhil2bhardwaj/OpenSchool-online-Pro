import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createInitialState, evaluate, step } from "../labs/biology/bio-11-potato-osmometer/sim.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function createFakeDom(boardId) {
  const listeners = []; let roD = 0; let rafC = 0; let nId = 1;
  const q = new Map(); const calls = []; const hits = [];
  const chk = (v, op) => { if (typeof v === "string" && (/#[0-9a-f]{3,8}/i.test(v) || /rgba?\(/i.test(v) || /var\(/i.test(v))) hits.push({ op, v }); };
  class N {
    constructor(t = "div") { this.tagName = t; this.attrs = new Map(); this.children = []; this.parentNode = null; this.style = { cssText: "" }; this.width = 0; this.height = 0; this.value = ""; this.checked = false; this.textContent = ""; }
    setAttribute(k, v) { this.attrs.set(k, String(v)); } getAttribute(k) { return this.attrs.get(k) ?? null; } hasAttribute(k) { return this.attrs.has(k); }
    append(...ns) { for (const x of ns) { if (!x) continue; if (typeof x === "string") this.textContent += x; else { x.parentNode = this; this.children.push(x); } } }
    appendChild(x) { this.append(x); return x; }
    removeChild(x) { const i = this.children.indexOf(x); if (i >= 0) { this.children.splice(i, 1); x.parentNode = null; } return x; }
    remove() { if (this.parentNode) this.parentNode.removeChild(this); }
    replaceChildren(...ns) { for (const c of this.children) c.parentNode = null; this.children = []; this.append(...ns); }
    get firstChild() { return this.children[0] || null; }
    getBoundingClientRect() { return { left: 0, top: 0, width: 1000, height: 400 }; }
    setPointerCapture() {} releasePointerCapture() {}
    addEventListener(t, fn, o) { listeners.push({ el: this, type: t, fn, o }); }
    removeEventListener(t, fn) { const i = listeners.findIndex((l) => l.el === this && l.type === t && l.fn === fn); if (i >= 0) listeners.splice(i, 1); }
    dispatchEvent(e) { e.currentTarget = this; if (!e.preventDefault) e.preventDefault = () => {}; for (const l of [...listeners]) if (l.el === this && l.type === e.type) l.fn(e); }
    getContext() {
      const own = this; const s = { strokeStyle: "", fillStyle: "" };
      const spy = () => own.parentNode && own.parentNode.attrs && own.parentNode.attrs.get("data-bench-board") === boardId;
      return {
        set strokeStyle(v) { if (spy()) chk(v, "stroke"); s.strokeStyle = v; }, get strokeStyle() { return s.strokeStyle; },
        set fillStyle(v) { if (spy()) chk(v, "fill"); s.fillStyle = v; }, get fillStyle() { return s.fillStyle; },
        setTransform() {}, clearRect() {}, save() {}, restore() {}, translate() {}, rotate() {},
        scale(sx, sy) { calls.push({ op: "scale", sx, sy }); },
        beginPath() {}, closePath() {}, arc(x, y, r) { calls.push({ op: "arc", x, y, r }); }, ellipse() {}, rect() {}, roundRect() {}, clip() {},
        moveTo() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {}, stroke() {}, strokeRect() { calls.push({ op: "strokeRect" }); },
        fill() {}, fillRect() {}, setLineDash() {}, fillText() {}, strokeText() {}, measureText: () => ({ width: 20 }),
        createLinearGradient: () => ({ addColorStop() {} }),
        createRadialGradient: () => ({ addColorStop() {} })
      };
    }
    querySelectorAll(sel) {
      const out = [];
      const w = (n) => {
        if (sel.startsWith("[") && sel.endsWith("]")) { const [k, v] = sel.slice(1, -1).split("="); const cv = v ? v.replace(/^"|"$/g, "") : null; if (n.attrs && (cv === null ? n.attrs.has(k) : n.attrs.get(k) === cv)) out.push(n); }
        for (const c of n.children || []) w(c);
      }; w(this); return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
  }
  const doc = {
    head: new N("head"), documentElement: new N("html"),
    addEventListener: (t, fn, o) => listeners.push({ el: doc, type: t, fn, o }),
    removeEventListener: (t, fn) => { const i = listeners.findIndex((l) => l.el === doc && l.type === t && l.fn === fn); if (i >= 0) listeners.splice(i, 1); },
    createElement: (t) => new N(t), createElementNS: (_, t) => new N(t), createTextNode: (t) => { const n = new N("#text"); n.textContent = String(t); return n; }
  };
  const win = {
    devicePixelRatio: 2, getComputedStyle: () => ({ getPropertyValue: () => "aqua" }),
    requestAnimationFrame: (fn) => { const id = nId++; q.set(id, fn); return id; },
    cancelAnimationFrame: (id) => { if (q.has(id)) rafC += 1; q.delete(id); },
    ResizeObserver: class { observe() {} disconnect() { roD += 1; } },
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} })
  };
  return { doc, win, N, container: doc.createElement("div"), calls, hits, stepFrame: (ts) => { const p = [...q.entries()]; q.clear(); for (const [, fn] of p) fn(ts); }, stats: () => ({ listeners: listeners.length, roD, rafC, left: listeners.map((l) => `${l.el.tagName}:${l.type}`) }) };
}

test("manifest, spec, fault parity, worked examples", () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, "docs/SYLLABUS_MANIFEST.json"), "utf8"));
  const e = m.labs.find((l) => l.id === "bio-11-potato-osmometer");
  assert.ok(e && e.status === "implemented");
  const s = JSON.parse(fs.readFileSync(path.join(ROOT, "labs/biology/bio-11-potato-osmometer/spec.json"), "utf8"));
  assert.deepEqual(s.faults.map((f) => f.code).sort(), [...e.fault_modes].sort());
  assert.ok(s.worked_examples.length >= 2);
});

test("bench mounts loupe, handle, drag guard, per-fault gating, rAF diff, color spy, clean destroy", async () => {
  const dom = createFakeDom("potato-osmometer");
  const sv = { d: globalThis.document, w: globalThis.window, n: globalThis.Node, r: globalThis.ResizeObserver, g: globalThis.getComputedStyle, raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame };
  Object.assign(globalThis, { document: dom.doc, window: dom.win, Node: dom.N, ResizeObserver: dom.win.ResizeObserver, getComputedStyle: dom.win.getComputedStyle, requestAnimationFrame: dom.win.requestAnimationFrame, cancelAnimationFrame: dom.win.cancelAnimationFrame });
  try {
    const { mount } = await import("../labs/biology/bio-11-potato-osmometer/view.js");
    let st = createInitialState(); let ref = null;
    const api = { getState: () => st, dispatch: (a) => { st = step(st, a); if (ref) ref.render(st, evaluate(st)); }, playSound() {}, showToast() {} };
    ref = mount(dom.container, api);
    assert.ok(dom.container.querySelector('[data-loupe="true"]'));
    const sl = dom.container.querySelector('[data-interactive-handle="sucrose-molarity-slider"]');
    assert.ok(sl);
    dom.calls.length = 0; dom.stepFrame(100);
    assert.ok(dom.calls.find((c) => c.op === "scale"));
    assert.equal(dom.hits.length, 0);
    const a1 = dom.calls.filter((c) => c.op === "arc").map((c) => c.x.toFixed(1));
    dom.calls.length = 0; dom.stepFrame(600);
    assert.notDeepEqual(a1, dom.calls.filter((c) => c.op === "arc").map((c) => c.x.toFixed(1)));
    const f0 = st.sucrose_molarity_m;
    sl.dispatchEvent({ type: "pointermove", clientX: 500, clientY: 440, pointerId: 1 });
    assert.equal(st.sucrose_molarity_m, f0);
    sl.dispatchEvent({ type: "keydown", key: "ArrowRight" });
    assert.equal(Number(st.sucrose_molarity_m.toFixed(1)), Number((f0 + 0.1).toFixed(1)));
    dom.calls.length = 0; dom.stepFrame(700);
    assert.equal(dom.calls.filter((c) => c.op === "strokeRect").length, 0);
    api.dispatch({ type: "toggle", key: "boiled_potato_fault" });
    dom.calls.length = 0; dom.stepFrame(800);
    assert.equal(dom.calls.filter((c) => c.op === "strokeRect").length, 1);
    ref.destroy();
    const t = dom.stats();
    assert.equal(t.listeners, 0, `leaked listeners: ${t.left.join(", ")}`);
    assert.ok(t.roD > 0 && t.rafC > 0);
  } finally {
    Object.assign(globalThis, { document: sv.d, window: sv.w, Node: sv.n, ResizeObserver: sv.r, getComputedStyle: sv.g, requestAnimationFrame: sv.raf, cancelAnimationFrame: sv.caf });
  }
});
