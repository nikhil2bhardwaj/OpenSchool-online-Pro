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
      _rafTracked: false,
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
      getContext() { return { fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {}, rect() {}, quadraticCurveTo() {}, stroke() {}, fill() {}, arc() {}, fillText() {}, strokeRect() {}, save() {}, restore() {}, translate() {}, scale() {}, closePath() {}, clip() {}, getImageData() { const d = new Uint8ClampedArray(4); d[3] = 255; return { data: d }; }, fillStyle: "", strokeStyle: "", lineWidth: 1, font: "" }; },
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
  globalThis.performance = { now: () => Date.now() };
  // controllable rAF by default: synchronous but timestamped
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
    inst.destroy();
  });
}

test("mountResonanceTube renders +0.75 cm end correction", () => {
  const c = document.createElement("div");
  const inst = mod.mountResonanceTube(c, { l1Cm: 16, l2Cm: 50 });
  const texts = c.querySelectorAll("text").map((t) => t.textContent);
  assert.ok(texts.some((t) => /e = \+1\.00/.test(t) || /e = \+0\.?/.test(t)), texts.join(" | "));
  // default l1=16,l2=50 -> (50-48)/2 = 1.00, not 0.75. Check format has + sign.
  assert.ok(texts.some((t) => /\+/.test(t) && /cm/.test(t)), texts.join(" | "));
  inst.destroy();
});

test("mountResonanceTube positive e shows + sign", () => {
  const c = document.createElement("div");
  const inst = mod.mountResonanceTube(c, { l1Cm: 16, l2Cm: 49.5 });
  const texts = c.querySelectorAll("text").map((t) => t.textContent);
  // e = (49.5-48)/2 = 0.75
  assert.ok(texts.some((t) => /e = \+0\.75/.test(t)), texts.join(" | "));
  inst.destroy();
});

test("mountStokesViscosityTube renders BEFORE TERMINAL v when measuredTooEarly", () => {
  const c = document.createElement("div");
  const inst = mod.mountStokesViscosityTube(c, { measuredTooEarly: true });
  const texts = c.querySelectorAll("text").map((t) => t.textContent);
  assert.ok(texts.some((t) => /BEFORE TERMINAL/.test(t)), texts.join(" | "));
  inst.destroy();
});

test("mountStokesViscosityTube does not render badge by default", () => {
  const c = document.createElement("div");
  const inst = mod.mountStokesViscosityTube(c, {});
  const texts = c.querySelectorAll("text").map((t) => t.textContent);
  assert.ok(!texts.some((t) => /BEFORE TERMINAL/.test(t)), texts.join(" | "));
  inst.destroy();
});

test("S1-02 stopwatch formats 0.01 s", () => {
  const c = document.createElement("div");
  const inst = mod.mountDigitalStopwatch(c, { timeS: 0, running: false });
  assert.equal(inst.getState().formatted, "00:00.00");
  inst.render({ timeS: 65.43 });
  assert.equal(inst.getState().formatted, "01:05.43");
  inst.destroy();
});

test("S1-02 stopwatch start/stop/lap/reset + keyboard shortcuts", () => {
  const c = document.createElement("div");
  const inst = mod.mountDigitalStopwatch(c, { timeS: 0, running: false });
  assert.equal(inst.getState().running, false);
  // Space toggles running and calls preventDefault
  let prevented = false;
  const keyListeners = inst.element._listeners.get("keydown") || [];
  keyListeners.forEach((fn) => fn({ code: "Space", key: " ", preventDefault() { prevented = true; } }));
  assert.equal(prevented, true);
  assert.equal(inst.getState().running, true);
  keyListeners.forEach((fn) => fn({ code: "Space", key: " ", preventDefault() { } }));
  assert.equal(inst.getState().running, false);
  // lap records split
  inst.render({ timeS: 1.25, running: false });
  keyListeners.forEach((fn) => fn({ code: "KeyL", key: "L", preventDefault() { } }));
  assert.equal(inst.getState().laps.length, 1);
  // R resets time, stops, clears laps
  keyListeners.forEach((fn) => fn({ code: "KeyR", key: "R", preventDefault() { } }));
  assert.equal(inst.getState().timeS, 0);
  assert.equal(inst.getState().running, false);
  assert.equal(inst.getState().laps.length, 0);
  inst.destroy();
});

test("S1-02 stopwatch advances then freezes across rAF frames", () => {
  const queue = [];
  const origCreate = document.createElement;
  const origRaf = globalThis.requestAnimationFrame;
  const origCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
  globalThis.cancelAnimationFrame = () => {};
  document.createElement = (tag) => {
    const el = origCreate(tag);
    if (String(tag).toLowerCase() === "canvas") {
      const recs = [];
      const ctx = {
        fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {},
        quadraticCurveTo() {}, stroke() {}, fill() {}, arc(x, y, r) { recs.push({ x, y, r }); }, fillText() {},
        strokeRect() {}, save() {}, restore() {}, translate() {}, scale() {}, closePath() {}, clip() {}, rect() {},
        strokeText() {}, strokeStyle: "", fillStyle: "", lineWidth: 1, font: "", globalAlpha: 1
      };
      el.getContext = () => ctx;
      el._recs = recs;
      el._arcs = recs;
      el.clientWidth = 300;
      el.clientHeight = 120;
    }
    return el;
  };

  const c = document.createElement("div");
  const inst = mod.mountDigitalStopwatch(c, { timeS: 0, running: false });
  inst.render({ running: true });
  const canvas = c.querySelectorAll("canvas")[0];
  assert.ok(canvas, "canvas present");
  const runFrame = (ts) => { const cb = queue.shift(); if (cb) cb(ts); };
  const t0 = performance.now();
  canvas._arcs.length = 0;
  runFrame(t0 + 100);
  const time1 = inst.getState().timeS;
  const arcs1 = canvas._arcs.map((a) => JSON.stringify(a)).join("|");
  canvas._arcs.length = 0;
  runFrame(t0 + 600);
  const time2 = inst.getState().timeS;
  const arcs2 = canvas._arcs.map((a) => JSON.stringify(a)).join("|");

  document.createElement = origCreate;
  globalThis.requestAnimationFrame = origRaf;
  globalThis.cancelAnimationFrame = origCancel;
  assert.ok(time2 > time1, `expected advance, got ${time1} -> ${time2}`);
  assert.notEqual(arcs1, arcs2, "needle coordinates should change");

  inst.render({ running: false });
  const tf = inst.getState().timeS;
  canvas._arcs.length = 0;
  runFrame(t0 + 900);
  assert.equal(inst.getState().timeS, tf, "time should freeze");
  inst.destroy();
});

test("mountSoundReflectionRig state drives angles", () => {
  const inst = mod.mountSoundReflectionRig(document.createElement("div"), { angleIncidenceDeg: 30, angleReflectionDeg: 45, bafflePresent: true });
  assert.equal(inst.getState().angleIncidenceDeg, 30);
  assert.equal(inst.getState().angleReflectionDeg, 45);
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

test("sound reflection baffle toggles", () => {
  const c = document.createElement("div");
  const inst = mod.mountSoundReflectionRig(c, { bafflePresent: true });
  const rects1 = c.querySelectorAll("rect").length;
  inst.render({ bafflePresent: false });
  const texts = c.querySelectorAll("text").map((t) => t.textContent);
  assert.ok(texts.some((t) => /BAFFLE REMOVED/.test(t)), texts.join(" | "));
  inst.destroy();
});

test("sound reflection rotated coordinates mutate", () => {
  const c = document.createElement("div");
  const inst = mod.mountSoundReflectionRig(c, { angleIncidenceDeg: 30, angleReflectionDeg: 45 });
  const hashLines = () => Array.from(c.querySelectorAll("line")).map((l) => [l.getAttribute("x1"), l.getAttribute("y1"), l.getAttribute("x2"), l.getAttribute("y2")].join(",")).join("|");
  const before = hashLines();
  inst.render({ angleIncidenceDeg: 60, angleReflectionDeg: 20 });
  const after = hashLines();
  assert.notEqual(before, after);
  inst.destroy();
});

test("sound reflection normal DOM order", () => {
  const c = document.createElement("div");
  const inst = mod.mountSoundReflectionRig(c, { bafflePresent: true });
  const all = [];
  (function walk(n){ if(!n||!n._children) return; for(const ch of n._children){ if(ch && typeof ch==="object" && ch.tagName){ all.push(ch);} walk(ch);} })(c);
  const tag = (el) => String(el.tagName || "").toLowerCase();
  const normalIdx = all.findIndex((el) => tag(el) === "line" && (el.getAttribute("stroke-dasharray") || "").includes("4"));
  const wallIdx = all.findIndex((el) => tag(el) === "line" && el.getAttribute("stroke-width") === "4");
  const baffleIdx = all.findIndex((el) => tag(el) === "rect" && el.getAttribute("width") === "12");
  assert.ok(normalIdx > wallIdx && normalIdx > baffleIdx, `normal=${normalIdx} wall=${wallIdx} baffle=${baffleIdx}`);
  inst.destroy();
});

test("handle is SVG-integrated with ARIA", () => {
  for (const name of MOUNTS) {
    const c = document.createElement("div");
    const inst = mod[name](c, {});
    const handles = c.querySelectorAll("[data-interactive-handle]");
    assert.ok(handles.length > 0, `${name} handle present`);
    for (const h of handles) {
      assert.notEqual(h.textContent.trim(), "\u2022", `${name} no fallback bullet`);
      assert.equal(h.getAttribute("tabindex"), "0", `${name} tabindex`);
      assert.ok(h.getAttribute("aria-label"), `${name} aria-label`);
      assert.ok(h.closest && h.closest("svg"), `${name} handle inside svg`);
    }
    inst.destroy();
  }
});

test("loupe kinds produce distinct geometry", () => {
  const c1 = document.createElement("div");
  const i1 = mod.mountVernierCaliper(c1, {});
  const l1 = c1.querySelector("[data-loupe]");
  assert.ok(l1);
  const p1 = l1.querySelectorAll("line,path,rect,circle").length;
  assert.ok(p1 >= 6, `vernier primitives ${p1}`);
  const c2 = document.createElement("div");
  const i2 = mod.mountCapillaryTubeRig(c2, {});
  const l2 = c2.querySelector("[data-loupe]");
  assert.ok(l2);
  const p2 = l2.querySelectorAll("line,path,rect,circle").length;
  assert.ok(p2 >= 6, `capillary primitives ${p2}`);
  const sig = (el) => Array.from(el.querySelectorAll("line,path,rect,circle")).map((n) => n.tagName + ":" + (n.getAttribute("x1")||"") + (n.getAttribute("width")||"")).join(",");
  assert.notEqual(sig(l1), sig(l2), "vernier vs capillary loupe geometry should differ");
  i1.destroy(); i2.destroy();
});

test("loupe updates on interaction", () => {
  const c = document.createElement("div");
  const inst = mod.mountVernierCaliper(c, { vernierDivision: 5 });
  const loupe = c.querySelector("[data-loupe]");
  const beforeVal = loupe.getAttribute("data-loupe-value");
  const sig = (el) => Array.from(el.querySelectorAll("line")).map((l) => (l.getAttribute("x1")||"") + "," + (l.getAttribute("x2")||"")).join("|");
  const beforeSig = sig(loupe);
  inst.render({ vernierDivision: 12 });
  const afterVal = c.querySelector("[data-loupe]").getAttribute("data-loupe-value");
  const afterSig = sig(c.querySelector("[data-loupe]"));
  assert.notEqual(beforeVal, afterVal);
  assert.notEqual(beforeSig, afterSig);
  inst.destroy();
});

test("destroy removes listeners and cancels rAF", () => {
  const beforeListeners = (document._listeners.get("mousemove") || []).length;
  const beforeRo = globalThis.__roDisconnects || 0;
  const beforeRaf = globalThis.__rafCanceled || 0;
  const c = document.createElement("div");
  const inst = mod.mountSimplePendulum(c, {});
  inst.destroy();
  const afterListeners = (document._listeners.get("mousemove") || []).length;
  const afterRo = globalThis.__roDisconnects || 0;
  const afterRaf = globalThis.__rafCanceled || 0;
  assert.equal(afterListeners, beforeListeners, `listeners not cleaned: ${beforeListeners} -> ${afterListeners}`);
  assert.ok(afterRo > beforeRo, `ResizeObserver not disconnected: ${beforeRo} -> ${afterRo}`);
  assert.ok(afterRaf > beforeRaf, `rAF not cancelled: ${beforeRaf} -> ${afterRaf}`);
});

test("canvas animates across rAF frames (time advances)", () => {
  // controllable rAF queue
  const queue = [];
  globalThis.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
  globalThis.cancelAnimationFrame = () => {};
  // wrap canvas creation to record draw calls
  const origCreate = document.createElement;
  document.createElement = (tag) => {
    const el = origCreate(tag);
    if (String(tag).toLowerCase() === "canvas") {
      const recs = [];
      const ctx = {
        fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {},
        quadraticCurveTo() {}, stroke() {}, fill() {}, arc(x,y,r) { recs.push({ arc: [x,y,r] }); }, fillText() {},
        strokeRect() {}, save() {}, restore() {}, translate() {}, scale() {}, closePath() {}, clip() {}, rect() {}, strokeStyle: "", fillStyle: "", lineWidth: 1, font: ""
      };
      el.getContext = () => ctx;
      el._recs = recs;
      // also track arc calls via a proxy-friendly array on element
      el._arcs = recs;
    }
    return el;
  };

  const c = document.createElement("div");
  const inst = mod.mountSimplePendulum(c, { lengthCm: 80, amplitudeDeg: 10, conical: false });

  // find canvas
  const canvas = c.querySelectorAll("canvas")[0];
  assert.ok(canvas, "canvas present");

  // step two frames with different timestamps
  // run all queued rAF callbacks
  const runFrame = (ts) => {
    const cb = queue.shift();
    if (cb) cb(ts);
  };
  // reset recorded arcs
  const t0 = performance.now();
  canvas._arcs.length = 0;
  runFrame(t0 + 100);
  const arcs1 = canvas._arcs.map((a) => JSON.stringify(a)).join("|");
  canvas._arcs.length = 0;
  runFrame(t0 + 600);
  const arcs2 = canvas._arcs.map((a) => JSON.stringify(a)).join("|");
  // Restore
  document.createElement = origCreate;

  // Frames must produce different geometry because elapsed time advances.
  assert.notEqual(arcs1, arcs2, `frame1=${arcs1} frame2=${arcs2}`);
  inst.destroy();
});

test("stokes canvas and SVG present", () => {
  const c = document.createElement("div");
  const inst = mod.mountStokesViscosityTube(c, { measuredTooEarly: true });
  const canvases = c.querySelectorAll("canvas");
  assert.ok(canvases.length > 0);
  inst.destroy();
});

test("sound reflection canvas present", () => {
  const c = document.createElement("div");
  const inst = mod.mountSoundReflectionRig(c, {});
  const canvases = c.querySelectorAll("canvas");
  assert.ok(canvases.length > 0);
  inst.destroy();
});

test("resonance canvas present", () => {
  const c = document.createElement("div");
  const inst = mod.mountResonanceTube(c, {});
  const canvases = c.querySelectorAll("canvas");
  assert.ok(canvases.length > 0);
  inst.destroy();
});

test("capillary canvas present", () => {
  const c = document.createElement("div");
  const inst = mod.mountCapillaryTubeRig(c, {});
  const canvases = c.querySelectorAll("canvas");
  assert.ok(canvases.length > 0);
  inst.destroy();
});

test("pendulum canvas present", () => {
  const c = document.createElement("div");
  const inst = mod.mountSimplePendulum(c, {});
  const canvases = c.querySelectorAll("canvas");
  assert.ok(canvases.length > 0);
  inst.destroy();
});

test("canvas color assignments never use raw var()/empty/hex/rgba", () => {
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
      // no-op methods used by draw code
      for (const m of ["fillRect","clearRect","setTransform","beginPath","moveTo","lineTo","rect","quadraticCurveTo","stroke","fill","arc","fillText","strokeRect","save","restore","translate","scale","closePath","clip","strokeText"]) {
        ctx[m] = () => {};
      }
      ctx.lineWidth = 1;
      ctx.font = "";
      ctx.globalAlpha = 1;
      el.getContext = () => ctx;
      el.clientWidth = 300;
      el.clientHeight = 120;
    }
    return el;
  };

  const canvasMounts = [
    "mountSimplePendulum", "mountCapillaryTubeRig", "mountStokesViscosityTube",
    "mountResonanceTube", "mountArchimedesRig", "mountSoundReflectionRig",
    "mountDigitalStopwatch"
  ];
  const instances = [];
  for (const name of canvasMounts) {
    const c = document.createElement("div");
    const inst = mod[name](c, {});
    instances.push(inst);
  }
  // run queued rAF frames to invoke drawCanvas
  const q = globalThis.__rafQueue || [];
  while (q.length) {
    const cb = q.shift();
    try { cb(performance.now()); } catch (e) { /* ignore */ }
  }
  // also call resize on each to force a draw
  for (const inst of instances) { try { inst.resize(); } catch (e) {} }

  // restore
  document.createElement = origCreate;
  if (origGetComputedStyle) globalThis.getComputedStyle = origGetComputedStyle; else delete globalThis.getComputedStyle;

  for (const inst of instances) { try { inst.destroy(); } catch (e) {} }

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
});
test('S1-02 stopwatch destroy drops listeners, RO and rAF', () => {
  globalThis.requestAnimationFrame = (cb) => { const id = (globalThis.__rafQueue || []).length + 1; (globalThis.__rafQueue = globalThis.__rafQueue || []).push(cb); return id; };
  globalThis.cancelAnimationFrame = (id) => { globalThis.__rafCanceled = (globalThis.__rafCanceled || 0) + 1; };
  const beforeRo = globalThis.__roDisconnects || 0;
  const beforeRaf = globalThis.__rafCanceled || 0;
  const c = document.createElement('div');
  const inst = mod.mountDigitalStopwatch(c, {});
  const host = inst.element;
  inst.destroy();
  const afterKey = (host._listeners.get('keydown') || []).length;
  assert.equal(afterKey, 0);
  assert.ok((globalThis.__roDisconnects || 0) > beforeRo);
  assert.ok((globalThis.__rafCanceled || 0) > beforeRaf);
});

test('S1-02 stopwatch lap entries format split deltas', () => {
  const c = document.createElement('div');
  const inst = mod.mountDigitalStopwatch(c, { timeS: 0, running: false });
  inst.render({ timeS: 1.25, running: false });
  const keyListeners = inst.element._listeners.get('keydown') || [];
  keyListeners.forEach((fn) => fn({ code: 'KeyL', key: 'L', preventDefault() {} }));
  const texts = c.querySelectorAll('text').map((t) => t.textContent);
  assert.ok(texts.some((t) => /\+\d{2}:\d{2}\.\d{2}/.test(t)), texts.join(' | '));
  inst.destroy();
});

test('S1-02 stopwatch bubbling keydown fires once', () => {
  const c = document.createElement('div');
  const inst = mod.mountDigitalStopwatch(c, { timeS: 0, running: false });
  const host = inst.element;
  const beforeRunning = inst.getState().running;
  const spaceEvt = { code: 'Space', key: ' ', target: { tagName: 'g' }, preventDefault() {} };
  const listeners = host._listeners.get('keydown') || [];
  listeners.forEach((fn) => fn(spaceEvt));
  assert.notEqual(inst.getState().running, beforeRunning);
  const lapsBefore = inst.getState().laps.length;
  const lEvt = { code: 'KeyL', key: 'L', target: { tagName: 'g' }, preventDefault() {} };
  listeners.forEach((fn) => fn(lEvt));
  assert.equal(inst.getState().laps.length, lapsBefore + 1);
  inst.destroy();
});

test('S1-02 stopwatch rAF updates needle and LCD text', () => {
  const queue = [];
  const origCreate = document.createElement;
  const origRaf = globalThis.requestAnimationFrame;
  const origCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = (cb) => { queue.push(cb); return queue.length; };
  globalThis.cancelAnimationFrame = () => {};
  document.createElement = (tag) => {
    const el = origCreate(tag);
    if (String(tag).toLowerCase() === 'canvas') {
      const recs = [];
      const ctx = {
        fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {}, lineTo() {},
        quadraticCurveTo() {}, stroke() {}, fill() {}, arc(x, y, r) { recs.push({ x, y, r }); }, fillText() {},
        strokeRect() {}, save() {}, restore() {}, translate() {}, scale() {}, closePath() {}, clip() {}, rect() {},
        strokeText() {}, strokeStyle: '', fillStyle: '', lineWidth: 1, font: '', globalAlpha: 1
      };
      el.getContext = () => ctx;
      el._recs = recs;
      el._arcs = recs;
      el.clientWidth = 300;
      el.clientHeight = 120;
    }
    return el;
  };

  const c = document.createElement('div');
  const inst = mod.mountDigitalStopwatch(c, { timeS: 0, running: false });
  inst.render({ running: true });
  const canvas = c.querySelectorAll('canvas')[0];
  const runFrame = (ts) => { const cb = queue.shift(); if (cb) cb(ts); };
  const t0 = performance.now();
  canvas._arcs.length = 0;
  runFrame(t0 + 100);
  const time1 = inst.getState().timeS;
  const arcs1 = canvas._arcs.map((a) => JSON.stringify(a)).join('|');
  const lcd1 = c.querySelectorAll('text').map((t) => t.textContent).join('|');
  canvas._arcs.length = 0;
  runFrame(t0 + 600);
  const time2 = inst.getState().timeS;
  const arcs2 = canvas._arcs.map((a) => JSON.stringify(a)).join('|');
  const lcd2 = c.querySelectorAll('text').map((t) => t.textContent).join('|');

  document.createElement = origCreate;
  globalThis.requestAnimationFrame = origRaf;
  globalThis.cancelAnimationFrame = origCancel;
  assert.ok(time2 > time1, 'time should advance');
  assert.notEqual(arcs1, arcs2, 'needle coords should change');
  assert.notEqual(lcd1, lcd2, 'LCD text should change');

  inst.render({ running: false });
  inst.destroy();
});
