import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-12-convex-mirror-via-lens");
const CSS_TOKENS = { "--accent-primary": "#2DD4BF", "--accent-amber": "#F59E0B", "--accent-fault": "#F43F5E", "--accent-success": "#22C55E", "--inst-face": "#F4F1EA", "--inst-ink": "#1A1E24", "--inst-brass": "#C99A45" };
let activeListenerCount = 0; let roDisconnectCount = 0; let rafCancelCount = 0; let nextRafId = 1;
const rafQueue = new Map();

function selectorMatch(node, sel) {
  if (!node || !sel) return false;
  const t = sel.trim();
  const m = t.match(/^([a-zA-Z0-9_-]+)?\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]$/);
  if (m) { if (m[1] && String(node.tagName || "").toLowerCase() !== m[1].toLowerCase()) return false; const v = node.getAttribute(m[2]); return v !== null && (m[3] === undefined || v === m[3]); }
  if (t.startsWith(".")) return String(node.className || "").split(/\s+/).includes(t.slice(1));
  return String(node.tagName || "").toLowerCase() === t.toLowerCase();
}
globalThis.Node = class MockNode {};
function makeEl(tag, ns = null) {
  const attrs = {}; const children = []; const listeners = new Map();
  const el = {
    tagName: String(tag).toUpperCase(), namespaceURI: ns, className: "", style: { cssText: "" }, dataset: {}, clientWidth: 960, clientHeight: 560, width: 0, height: 0, parentNode: null, _children: children,
    getAttribute: (n) => (Object.prototype.hasOwnProperty.call(attrs, n) ? attrs[n] : null),
    setAttribute: (n, v) => { attrs[n] = String(v); if (n === "class") el.className = String(v); },
    removeAttribute: (n) => { delete attrs[n]; },
    appendChild: (c) => { if (c && typeof c === "object") c.parentNode = el; children.push(c); return c; },
    append(...xs) { for (const x of xs.flat(Infinity)) { if (x === null || x === undefined) continue; if (typeof x === "string" || typeof x === "number") children.push({ nodeType: 3, textContent: String(x), parentNode: el }); else this.appendChild(x); } },
    replaceChildren(...xs) { children.length = 0; this.append(...xs); },
    remove() { if (this.parentNode && Array.isArray(this.parentNode._children)) { const i = this.parentNode._children.indexOf(this); if (i >= 0) this.parentNode._children.splice(i, 1); } this.parentNode = null; },
    setPointerCapture() {}, releasePointerCapture() {}, focus() {},
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); activeListenerCount += 1; },
    removeEventListener(type, fn) { const a = listeners.get(type); if (!a) return; const i = a.indexOf(fn); if (i >= 0) { a.splice(i, 1); activeListenerCount -= 1; } },
    dispatchEvent(evt) { for (const fn of [...(listeners.get(evt.type) || [])]) fn(evt); },
    getBoundingClientRect() { const tag = String(this.tagName || "").toLowerCase(); return tag === "svg" ? { left: 0, top: 0, right: 960, bottom: 560, width: 960, height: 560 } : { left: 0, top: 0, right: this.clientWidth || 960, bottom: this.clientHeight || 560, width: this.clientWidth || 960, height: this.clientHeight || 560 }; },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) { const out = []; const walk = (n) => { for (const c of n._children || []) { if (c.nodeType === 3) continue; if (selectorMatch(c, sel)) out.push(c); walk(c); } }; walk(el); return out; },
    getContext(k) {
      if (k !== "2d") return null;
      if (!el._ctx) el._ctx = { _scaleCalls: [], _arcs: [], _strokeRects: [], _fills: [], _strokes: [], _clipCalls: 0, _fillTextCalls: 0, globalAlpha: 1, lineWidth: 1, _fs: "", _ss: "", set fillStyle(v) { this._fs = v; this._fills.push(String(v)); }, get fillStyle() { return this._fs; }, set strokeStyle(v) { this._ss = v; this._strokes.push(String(v)); }, get strokeStyle() { return this._ss; }, save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, bezierCurveTo() {}, closePath() {}, rect() {}, setLineDash() {}, translate() {}, scale(sx, sy) { this._scaleCalls.push([sx, sy]); }, clip() { this._clipCalls += 1; }, setTransform() {}, clearRect() {}, fillRect() {}, strokeRect(x, y, w, h) { this._strokeRects.push([x, y, w, h, this._ss]); }, arc(x, y, r) { this._arcs.push([x, y, r, this._ss || this._fs]); }, fill() {}, stroke() {}, fillText() { this._fillTextCalls += 1; } };
      return el._ctx;
    }
  };
  Object.setPrototypeOf(el, globalThis.Node.prototype); return el;
}
globalThis.document = { documentElement: {}, head: makeEl("head"), body: makeEl("body"), visibilityState: "visible", hidden: false, createElement: (t) => makeEl(t, null), createElementNS: (ns, t) => makeEl(t, ns), createTextNode: (t) => ({ nodeType: 3, textContent: String(t), parentNode: null }), addEventListener() {}, removeEventListener() {} };
globalThis.window = { devicePixelRatio: 2 };
globalThis.getComputedStyle = () => ({ getPropertyValue: (n) => CSS_TOKENS[n] || "" });
globalThis.requestAnimationFrame = (cb) => { const id = nextRafId++; rafQueue.set(id, cb); return id; };
globalThis.cancelAnimationFrame = (id) => { if (rafQueue.delete(id)) rafCancelCount += 1; };
globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe() {} disconnect() { roDisconnectCount += 1; } };
function stepFrame(ts) { const b = [...rafQueue.entries()]; if (!b.length) return false; for (const [id, cb] of b) if (rafQueue.delete(id)) cb(ts); return true; }

const simMod = await import("../labs/physics/phy-12-convex-mirror-via-lens/sim.js");
const viewMod = await import("../labs/physics/phy-12-convex-mirror-via-lens/view.js");
function makeHarness() {
  const container = makeEl("div"); let state = simMod.createInitialState(); let mounted = null;
  const api = { getState: () => state, dispatch(a) { state = simMod.step(state, a); if (mounted) mounted.render(state, simMod.evaluate(state)); }, playSound() {}, showToast() {} };
  mounted = viewMod.mount(container, api); return { container, api, mounted, getState: () => state };
}

test("manifest, spec, fault parity, worked examples, and viva placeholders", () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "docs", "SYLLABUS_MANIFEST.json"), "utf8"));
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const entry = manifest.labs.find((l) => l.id === spec.id);
  assert.ok(entry && entry.status === "implemented");
  assert.deepEqual([...spec.faults.map((f) => f.code)].sort(), [...entry.fault_modes].sort());
  assert.ok(spec.worked_examples.length >= 2);
  for (const ex of spec.worked_examples) assert.ok(!JSON.stringify(ex).includes("?"));
  const sample = simMod.captureReading(simMod.createInitialState()); const sum = simMod.summarize([sample]);
  const pools = { latest: sample, result: sum.values, mean: sample };
  for (const v of content.viva_bank.filter((x) => x.uses_student_readings)) {
    const ms = [...`${v.question} ${v.model_answer}`.matchAll(/\{\{(latest|result|mean)\.([A-Za-z0-9_]+)\}\}/g)];
    assert.ok(ms.length >= 2); for (const [, sc, k] of ms) assert.ok(Object.prototype.hasOwnProperty.call(pools[sc], k));
  }
});

test("bench mounts 960x560 SVG, r=115 loupe, 5 companions, drag guard, clean destroy, and Canvas invariants", () => {
  activeListenerCount = 0; roDisconnectCount = 0; rafCancelCount = 0; rafQueue.clear();
  const h = makeHarness();
  assert.equal(h.container.querySelector('svg[aria-label="Convex mirror via convex lens 960 by 560 bench board"]').getAttribute("viewBox"), "0 0 960 560");
  assert.equal(Number(h.container.querySelector('[data-loupe="true"]')._children[0].getAttribute("r")), 115);
  assert.equal(h.container.querySelectorAll(".cml-comp").length, 5);
  const handle = h.container.querySelector('[data-interactive-handle="convex-mirror-slider"]');
  handle.dispatchEvent({ type: "pointermove", clientX: 400 }); assert.equal(h.getState().lensMirrorGapCm, 10);
  handle.dispatchEvent({ type: "pointerdown", button: 0, pointerId: 1, clientX: 354, currentTarget: handle, preventDefault() {} });
  handle.dispatchEvent({ type: "pointermove", clientX: 420 }); assert.notEqual(h.getState().lensMirrorGapCm, 10);
  handle.dispatchEvent({ type: "pointerup", pointerId: 1, currentTarget: handle });
  handle.dispatchEvent({ type: "keydown", key: "Home", preventDefault() {} }); assert.equal(h.getState().lensMirrorGapCm, 4);
  handle.dispatchEvent({ type: "keydown", key: "ArrowRight", shiftKey: true, preventDefault() {} }); assert.equal(h.getState().lensMirrorGapCm, 9);
  handle.dispatchEvent({ type: "keydown", key: "End", preventDefault() {} }); assert.equal(h.getState().lensMirrorGapCm, 40);

  const canvas = h.container.querySelector("canvas"); const ctx = canvas.getContext("2d");
  canvas.clientWidth = 1000; canvas.clientHeight = 400; h.mounted.resize();
  ctx._scaleCalls.length = 0; ctx._arcs.length = 0; ctx._strokeRects.length = 0; stepFrame(100);
  const t1 = [...ctx._arcs];
  assert.ok(ctx._scaleCalls.some(([sx, sy]) => Math.abs(sx - 400 / 560) < 1e-4 && Math.abs(sy - 400 / 560) < 1e-4));
  assert.ok(ctx._clipCalls > 0); assert.equal(ctx._fillTextCalls, 0);
  ctx._arcs.length = 0; stepFrame(600); assert.notEqual(t1[0][0], ctx._arcs[0][0]);
  const allowed = new Set(Object.values(CSS_TOKENS));
  for (const c of [...ctx._fills, ...ctx._strokes]) assert.ok(!String(c).includes("var(--") && (c === "" || allowed.has(String(c))));
  h.api.dispatch({ type: "set", key: "lensMirrorGapCm", value: 34 }); ctx._strokeRects.length = 0; stepFrame(750);
  assert.ok(ctx._strokeRects.some((r) => r[4] === "#F43F5E"));
  // Regression: spec fault_state gap must exceed active_state u=25 image distance (x_i=37.5 cm)
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const faultGap = spec.qa_script_actions.fault_state.find((a) => a.selector === '[data-control="lensMirrorGapCm"]')?.value;
  const activeEval = simMod.evaluate({ objectDistCm: 25, lensMirrorGapCm: faultGap });
  assert.ok(activeEval.faults.some((f) => f.code === "lens_mirror_gap_exceeds_image_distance"));
  // Regression: I (lens) caption sits below the dashed marker (y > 290), clear of MIRROR (y=154)
  const imgLabel = h.container.querySelectorAll("text").find((n) => n.textContent === "I (lens)");
  assert.ok(imgLabel && Number(imgLabel.getAttribute("y")) > 290);
  // Regression: photon dot tracks rayTop segment 1 strictly (y === AXIS_Y - 64 = 186) at start of cycle
  h.api.dispatch({ type: "set", key: "lensMirrorGapCm", value: 10 });
  ctx._arcs.length = 0; stepFrame(100);
  const dotY = ctx._arcs[0][1];
  assert.ok(Math.abs(dotY - 186) < 0.5, `Expected photon on horizontal ray y=186, got ${dotY}`);
  h.mounted.destroy();
  assert.equal(activeListenerCount, 0); assert.ok(roDisconnectCount > 0); assert.ok(rafCancelCount > 0);
});
