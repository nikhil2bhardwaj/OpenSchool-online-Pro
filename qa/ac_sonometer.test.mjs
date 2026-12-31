import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-12-ac-sonometer");

const CSS_TOKENS = {
  "--accent-primary": "#2DD4BF", "--accent-amber": "#F59E0B", "--accent-fault": "#F43F5E",
  "--accent-success": "#22C55E", "--inst-face": "#F4F1EA", "--inst-ink": "#1A1E24",
  "--inst-brass": "#C99A45", "--inst-copper": "#D47448"
};
let activeListenerCount = 0; let roDisconnectCount = 0; let rafCancelCount = 0; let nextRafId = 1;
const rafQueue = new Map();

function selectorMatch(node, sel) {
  if (!node || !sel) return false;
  const trimmed = sel.trim();
  const m = trimmed.match(/^([a-zA-Z0-9_-]+)?\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]$/);
  if (m) {
    if (m[1] && String(node.tagName || "").toLowerCase() !== m[1].toLowerCase()) return false;
    const val = node.getAttribute(m[2]);
    return val !== null && (m[3] === undefined || val === m[3]);
  }
  if (trimmed.startsWith(".")) return String(node.className || "").split(/\s+/).includes(trimmed.slice(1));
  return String(node.tagName || "").toLowerCase() === trimmed.toLowerCase();
}

globalThis.Node = class MockNode {};
function makeEl(tag, ns = null) {
  const attrs = {}; const children = []; const listeners = new Map();
  const el = {
    tagName: String(tag).toUpperCase(), namespaceURI: ns, className: "", style: { cssText: "" },
    dataset: {}, clientWidth: 960, clientHeight: 560, width: 0, height: 0, parentNode: null, _children: children,
    getAttribute: (n) => (Object.prototype.hasOwnProperty.call(attrs, n) ? attrs[n] : null),
    setAttribute: (n, v) => { attrs[n] = String(v); if (n === "class") el.className = String(v); },
    removeAttribute: (n) => { delete attrs[n]; },
    appendChild: (c) => { if (c && typeof c === "object") c.parentNode = el; children.push(c); return c; },
    append(...xs) {
      for (const x of xs.flat(Infinity)) {
        if (x === null || x === undefined) continue;
        if (typeof x === "string" || typeof x === "number") children.push({ nodeType: 3, textContent: String(x), parentNode: el });
        else this.appendChild(x);
      }
    },
    replaceChildren(...xs) { children.length = 0; this.append(...xs); },
    remove() {
      if (this.parentNode && Array.isArray(this.parentNode._children)) {
        const i = this.parentNode._children.indexOf(this);
        if (i >= 0) this.parentNode._children.splice(i, 1);
      }
      this.parentNode = null;
    },
    setPointerCapture() {}, releasePointerCapture() {}, focus() {},
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); activeListenerCount += 1; },
    removeEventListener(type, fn) { const a = listeners.get(type); if (!a) return; const i = a.indexOf(fn); if (i >= 0) { a.splice(i, 1); activeListenerCount -= 1; } },
    dispatchEvent(evt) { for (const fn of [...(listeners.get(evt.type) || [])]) fn(evt); },
    getBoundingClientRect() {
      const t = String(this.tagName || "").toLowerCase();
      if (t === "svg") return { left: 0, top: 0, right: 960, bottom: 560, width: 960, height: 560 };
      if (t === "canvas") return { left: 0, top: 0, right: this.clientWidth || 960, bottom: this.clientHeight || 560, width: this.clientWidth || 960, height: this.clientHeight || 560 };
      return { left: 0, top: 0, right: 200, bottom: 200, width: 200, height: 200 };
    },
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; },
    querySelectorAll(sel) {
      const out = [];
      const walk = (n) => { for (const c of n._children || []) { if (c.nodeType === 3) continue; if (selectorMatch(c, sel)) out.push(c); walk(c); } };
      walk(el); return out;
    },
    getContext(k) {
      if (k !== "2d") return null;
      if (!el._ctx) {
        el._ctx = {
          _scaleCalls: [], _moves: [], _arcs: [], _strokeRects: [], _fills: [], _strokes: [], _clipCalls: 0, _fillTextCalls: 0,
          globalAlpha: 1, lineWidth: 1, _fs: "", _ss: "",
          set fillStyle(v) { this._fs = v; this._fills.push(String(v)); }, get fillStyle() { return this._fs; },
          set strokeStyle(v) { this._ss = v; this._strokes.push(String(v)); }, get strokeStyle() { return this._ss; },
          save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo(x, y) { this._moves.push([x, y]); },
          quadraticCurveTo(cx, cy, x, y) { this._moves.push([x, y]); }, bezierCurveTo(c1x, c1y, c2x, c2y, x, y) { this._moves.push([x, y]); },
          closePath() {}, rect() {}, setLineDash() {},
          translate() {}, scale(sx, sy) { this._scaleCalls.push([sx, sy]); }, clip() { this._clipCalls += 1; },
          setTransform() {}, clearRect() {}, fillRect() {},
          strokeRect(x, y, w, h) { this._strokeRects.push([x, y, w, h, this._ss]); },
          arc(x, y, r) { this._arcs.push([x, y, r, this._ss || this._fs]); },
          fill() {}, stroke() {}, fillText() { this._fillTextCalls += 1; }
        };
      }
      return el._ctx;
    }
  };
  Object.setPrototypeOf(el, globalThis.Node.prototype);
  return el;
}

const docListeners = new Map();
globalThis.document = {
  documentElement: {}, head: makeEl("head"), body: makeEl("body"), visibilityState: "visible", hidden: false,
  createElement: (t) => makeEl(t, null), createElementNS: (ns, t) => makeEl(t, ns),
  createTextNode: (t) => ({ nodeType: 3, textContent: String(t), parentNode: null }),
  addEventListener(type, fn) { if (!docListeners.has(type)) docListeners.set(type, []); docListeners.get(type).push(fn); },
  removeEventListener(type, fn) { const a = docListeners.get(type); if (!a) return; const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1); }
};
globalThis.window = { devicePixelRatio: 2 };
globalThis.getComputedStyle = () => ({ getPropertyValue: (n) => CSS_TOKENS[n] || "" });
globalThis.requestAnimationFrame = (cb) => { const id = nextRafId++; rafQueue.set(id, cb); return id; };
globalThis.cancelAnimationFrame = (id) => { if (rafQueue.delete(id)) rafCancelCount += 1; };
globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe() {} disconnect() { roDisconnectCount += 1; } };
function stepFrame(ts) {
  const batch = [...rafQueue.entries()];
  if (!batch.length) return false;
  for (const [id, cb] of batch) {
    if (rafQueue.delete(id)) cb(ts);
  }
  return true;
}

const simMod = await import("../labs/physics/phy-12-ac-sonometer/sim.js");
const viewMod = await import("../labs/physics/phy-12-ac-sonometer/view.js");

function makeHarness(overrides = {}) {
  const container = makeEl("div");
  let state = simMod.createInitialState(overrides);
  let mounted = null;
  const api = { getState: () => state, dispatch(a) { state = simMod.step(state, a); if (mounted) mounted.render(state, simMod.evaluate(state)); }, playSound() {}, showToast() {} };
  mounted = viewMod.mount(container, api);
  return { container, api, mounted, getState: () => state };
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
  const sample = simMod.captureReading(simMod.createInitialState());
  const sum = simMod.summarize([sample]);
  const pools = { latest: sample, result: sum.values, mean: sample };
  for (const v of content.viva_bank.filter((x) => x.uses_student_readings)) {
    const matches = [...`${v.question} ${v.model_answer}`.matchAll(/\{\{(latest|result|mean)\.([A-Za-z0-9_]+)\}\}/g)];
    assert.ok(matches.length >= 2);
    for (const [, scope, key] of matches) assert.ok(Object.prototype.hasOwnProperty.call(pools[scope], key));
  }
});

test("bench mounts 960x560 SVG, r=115 loupe, ACSonometer companion, bridge drag guard, and clean destroy", () => {
  activeListenerCount = 0; roDisconnectCount = 0; rafCancelCount = 0; rafQueue.clear();
  const h = makeHarness();
  assert.equal(h.container.querySelector('svg[aria-label="AC sonometer 960 by 560 bench board"]').getAttribute("viewBox"), "0 0 960 560");
  assert.equal(Number(h.container.querySelector('[data-loupe="true"]')._children[0].getAttribute("r")), 115);
  assert.equal(h.container.querySelectorAll(".acs-companion").length, 1);

  const handle = h.container.querySelector('[data-interactive-handle="sonometer-bridge-slider"]');
  handle.dispatchEvent({ type: "pointermove", clientX: 600 });
  assert.equal(h.getState().bridgeDistanceCm, 49.5);
  handle.dispatchEvent({ type: "pointerdown", button: 0, pointerId: 1, clientX: 430, currentTarget: handle, preventDefault() {} });
  handle.dispatchEvent({ type: "pointermove", clientX: 520 });
  assert.notEqual(h.getState().bridgeDistanceCm, 49.5);
  handle.dispatchEvent({ type: "pointerup", pointerId: 1, currentTarget: handle });

  handle.dispatchEvent({ type: "keydown", key: "Home", preventDefault() {} });
  assert.equal(h.getState().bridgeDistanceCm, 10);
  handle.dispatchEvent({ type: "keydown", key: "ArrowRight", shiftKey: true, preventDefault() {} });
  assert.equal(h.getState().bridgeDistanceCm, 12);
  handle.dispatchEvent({ type: "keydown", key: "End", preventDefault() {} });
  assert.equal(h.getState().bridgeDistanceCm, 90);

  h.mounted.destroy();
  assert.equal(activeListenerCount, 0);
  assert.ok(roDisconnectCount > 0);
  assert.ok(rafCancelCount > 0);
});

test("Canvas strict color policy, 1000x400 scaling, rAF wave motion diff, and per-fault gating", () => {
  rafQueue.clear();
  const h = makeHarness();
  const canvas = h.container.querySelector("canvas");
  const ctx = canvas.getContext("2d");
  canvas.clientWidth = 1000; canvas.clientHeight = 400; h.mounted.resize();
  ctx._scaleCalls.length = 0; ctx._moves.length = 0; ctx._strokeRects.length = 0;
  stepFrame(100);
  const t1 = [...ctx._moves];
  assert.ok(ctx._scaleCalls.some(([sx, sy]) => Math.abs(sx - 400 / 560) < 1e-4 && Math.abs(sy - 400 / 560) < 1e-4));
  assert.ok(ctx._clipCalls > 0); assert.equal(ctx._fillTextCalls, 0); assert.equal(ctx._strokeRects.length, 0);
  ctx._moves.length = 0; stepFrame(600);
  assert.notEqual(t1[20][1], ctx._moves[20][1]);
  const allowedColors = new Set(Object.values(CSS_TOKENS));
  for (const c of [...ctx._fills, ...ctx._strokes]) {
    const s = String(c);
    assert.ok(!s.includes("var(--"), `raw CSS var passed to Canvas: ${s}`);
    assert.ok(s === "" || allowedColors.has(s), `unexpected raw Canvas color: ${s}`);
  }

  h.api.dispatch({ type: "set", key: "brassWireFault", value: 1 });
  ctx._strokeRects.length = 0; stepFrame(750);
  assert.ok(ctx._strokeRects.some((r) => r[4] === "#F43F5E"));

  h.api.dispatch({ type: "set", key: "brassWireFault", value: 0 });
  h.api.dispatch({ type: "set", key: "forgotFactorTwo", value: 1 });
  ctx._strokeRects.length = 0; ctx._arcs.length = 0; stepFrame(900);
  assert.equal(ctx._strokeRects.length, 0);
  assert.ok(ctx._arcs.some((a) => a[2] > 110 && a[3] === "#F59E0B"));
  h.mounted.destroy();
});
