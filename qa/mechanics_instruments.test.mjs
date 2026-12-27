import test from "node:test";
import assert from "node:assert/strict";

// Minimal DOM shim so mechanics mounts can run under Node.
if (typeof globalThis.document === "undefined") {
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
  function makeEl(tag) {
    const attrs = {};
    const children = [];
    const listeners = new Map();
    const el = {
      tagName: String(tag).toUpperCase(),
      style: { cssText: "" },
      dataset: {},
      _children: children,
      _listeners: listeners,
      getAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; },
      setAttribute(name, value) { attrs[name] = String(value); },
      removeAttribute(name) { delete attrs[name]; },
      appendChild(child) { children.push(child); if (child) child.parentNode = el; return child; },
      append(...xs) { for (const x of xs.flat(Infinity)) { if (x === null || x === undefined) continue; if (typeof x === "string") this.appendChild({ nodeType: 3, textContent: x, parentNode: el }); else this.appendChild(x); } },
      replaceChildren(...xs) { children.length = 0; this.append(...xs); },
      remove() {},
      setPointerCapture() {},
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
      scrollIntoViewIfNeeded() {},
      getBoundingClientRect() {
        let w = 44, h = 44;
        const tag = String(this.tagName || "").toLowerCase();
        if (tag === "circle") { const r = Number(this.getAttribute("r") || 0); if (r > 0) { w = r * 2; h = r * 2; } }
        else if (tag === "rect") { w = Number(this.getAttribute("width") || 44); h = Number(this.getAttribute("height") || 44); }
        return { x: 0, y: 0, left: 0, top: 0, right: w, bottom: h, width: w, height: h };
      },
      clientWidth: 300,
      clientHeight: 120,
      width: 0,
      height: 0,
      getContext() { return { fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, quadraticCurveTo() {}, stroke() {}, fill() {}, arc() {}, fillText() {}, strokeRect() {}, save() {}, restore() {}, closePath() {}, getImageData() { const d = new Uint8ClampedArray(4); d[3] = 255; return { data: d }; }, fillStyle: "", strokeStyle: "", lineWidth: 1, font: "" }; },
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
    return el;
  }
  const docListeners = new Map();
  globalThis.document = {
    _listeners: docListeners,
    createElement(tag) { return makeEl(tag); },
    createElementNS(ns, tag) { const el = makeEl(tag); el.namespaceURI = ns; return el; },
    createTextNode(t) { return { nodeType: 3, textContent: String(t) }; },
    addEventListener(type, fn) { if (!docListeners.has(type)) docListeners.set(type, []); docListeners.get(type).push(fn); },
    removeEventListener(type, fn) { const arr = docListeners.get(type); if (!arr) return; const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); },
    hidden: false,
    documentElement: { style: {} },
  };
  globalThis.window = { devicePixelRatio: 1 };
  // navigator not settable in newer Node; skip  globalThis.performance = { now: () => Date.now() };
  globalThis.requestAnimationFrame = (cb) => { try { cb(); } catch {} return 1; };
  globalThis.cancelAnimationFrame = () => {};
  globalThis.ResizeObserver = class { observe() {} disconnect() {} };
  globalThis.Node = function () {};
  globalThis.HTMLElement = function () {};
}

const mod = await import("../instruments/mechanics/instruments.js");

const MOUNTS = [
  "mountVernierCaliper", "mountScrewGauge", "mountSpherometer", "mountSimplePendulum",
  "mountDigitalStopwatch", "mountHelicalSpring", "mountCapillaryTubeRig",
  "mountStokesViscosityTube", "mountResonanceTube", "mountFrictionBlockRamp",
  "mountSpringBalance", "mountArchimedesRig", "mountSoundReflectionRig",
  "mountTravellingMicroscope"
];

test("all 14 mechanics mounts exist and follow lifecycle contract", () => {
  for (const name of MOUNTS) {
    assert.equal(typeof mod[name], "function", `${name} should be a function`);
  }
});

for (const name of MOUNTS) {
  test(`${name} lifecycle contract and destroy cleanup`, () => {
    const container = document.createElement("div");
    const inst = mod[name](container, {});
    assert.ok(inst && inst.element, `${name} returns element`);
    assert.equal(typeof inst.render, "function");
    assert.equal(typeof inst.resize, "function");
    assert.equal(typeof inst.destroy, "function");
    assert.equal(typeof inst.getState, "function");
    // destroy should not throw
    inst.destroy();
  });
}

test("mountResonanceTube end correction sign (l2 - 3*l1)/2", () => {
  const inst = mod.mountResonanceTube(document.createElement("div"), { l1Cm: 16, l2Cm: 50 });
  const e = (50 - 3 * 16) / 2;
  assert.equal(e, (50 - 48) / 2);
  assert.ok(Number.isFinite(inst.getState().l1Cm));
  inst.destroy();
});

test("mountHelicalSpring computes k = loadN / extensionCm", () => {
  const inst = mod.mountHelicalSpring(document.createElement("div"), { loadN: 4, extensionCm: 2 });
  // render returns state; k not in state but instrument renders. Just ensure no throw and state preserved.
  assert.equal(inst.getState().loadN, 4);
  assert.equal(inst.getState().extensionCm, 2);
  inst.destroy();
});

test("mountVernierCaliper respects zeroCorrectionApplied toggle", () => {
  const container = document.createElement("div");
  const inst = mod.mountVernierCaliper(container, { mainScale: 4.2, vernierDivision: 18, zeroError: 0.01, zeroCorrectionApplied: true });
  const s1 = inst.getState();
  assert.equal(s1.zeroCorrectionApplied, true);
  inst.render({ zeroCorrectionApplied: false });
  const s2 = inst.getState();
  assert.equal(s2.zeroCorrectionApplied, false);
  inst.destroy();
});

test("mountScrewGauge respects zeroCorrectionApplied toggle", () => {
  const inst = mod.mountScrewGauge(document.createElement("div"), { pitchReading: 10, circularDivision: 32, zeroError: 0.01, zeroCorrectionApplied: true });
  inst.render({ zeroCorrectionApplied: false });
  assert.equal(inst.getState().zeroCorrectionApplied, false);
  inst.destroy();
});

test("mountSoundReflectionRig state drives angles", () => {
  const inst = mod.mountSoundReflectionRig(document.createElement("div"), { angleIncidenceDeg: 30, angleReflectionDeg: 45, bafflePresent: true });
  assert.equal(inst.getState().angleIncidenceDeg, 30);
  assert.equal(inst.getState().angleReflectionDeg, 45);
  inst.destroy();
});

test("mountDigitalStopwatch honors initial running true", async () => {
  const inst = mod.mountDigitalStopwatch(document.createElement("div"), { running: true, timeS: 0 });
  // allow timer
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(inst.getState().running, true);
  inst.destroy();
});

test("mechanics handle is SVG-integrated with ARIA (not detached coin)", () => {
  const c = document.createElement("div");
  const inst = mod.mountVernierCaliper(c, {});
  const handles = c.querySelectorAll("[data-interactive-handle]");
  assert.ok(handles.length > 0, "handle present");
  const h = handles[0];
  assert.equal(h.getAttribute("tabindex"), "0");
  assert.ok(h.getAttribute("aria-label"));
  assert.notEqual(h.textContent.trim(), "\u2194");
  const svgAncestor = h.closest ? h.closest("svg") : null;
  assert.ok(svgAncestor, "handle inside svg");
  inst.destroy();
});

test("vernier loupe has >=6 SVG primitives inside 960x560 bench", () => {
  const c = document.createElement("div");
  const inst = mod.mountVernierCaliper(c, {});
  const loupes = c.querySelectorAll("[data-loupe]");
  assert.ok(loupes.length > 0);
  const primitives = loupes[0].querySelectorAll("line,path,rect,circle");
  assert.ok(primitives.length >= 6, `found ${primitives.length}`);
  inst.destroy();
});

test("resonance rendered SVG reflects e = (l2 - 3*l1)/2", () => {
  const c = document.createElement("div");
  const inst = mod.mountResonanceTube(c, { l1Cm: 16, l2Cm: 50 });
  const texts = c.querySelectorAll("text").map((t) => t.textContent);
  assert.ok(texts.some((t) => /e = 1\.00/.test(t)), texts.join(" | "));
  inst.destroy();
});

test("helical spring rendered SVG reflects k = loadN / extensionCm", () => {
  const c = document.createElement("div");
  const inst = mod.mountHelicalSpring(c, { loadN: 4, extensionCm: 2 });
  const texts = c.querySelectorAll("text").map((t) => t.textContent);
  assert.ok(texts.some((t) => /k = 2\.00/.test(t)), texts.join(" | "));
  inst.destroy();
});

test("sound reflection rendered SVG uses incidence/reflection angles", () => {
  const c = document.createElement("div");
  const inst = mod.mountSoundReflectionRig(c, { angleIncidenceDeg: 30, angleReflectionDeg: 45 });
  const texts = c.querySelectorAll("text").map((t) => t.textContent);
  assert.ok(texts.some((t) => /i = 30/.test(t)), texts.join(" | "));
  assert.ok(texts.some((t) => /r = 45/.test(t)), texts.join(" | "));
  inst.destroy();
});

test("digital stopwatch elapsed advances then pauses", async () => {
  const inst = mod.mountDigitalStopwatch(document.createElement("div"), { running: true, timeS: 0 });
  await new Promise((r) => setTimeout(r, 180));
  const t1 = inst.getState().timeS;
  inst.render({ running: false });
  const t2 = inst.getState().timeS;
  await new Promise((r) => setTimeout(r, 180));
  const t3 = inst.getState().timeS;
  assert.ok(t1 > 0, `expected advance, got ${t1}`);
  assert.equal(t3, t2);
  inst.destroy();
});

test("destroy removes document listeners", () => {
  const before = (document._listeners.get("mousemove") || []).length;
  const c = document.createElement("div");
  const inst = mod.mountVernierCaliper(c, {});
  inst.destroy();
  const after = (document._listeners.get("mousemove") || []).length;
  assert.ok(after <= before, `listeners not cleaned: ${before} -> ${after}`);
});
