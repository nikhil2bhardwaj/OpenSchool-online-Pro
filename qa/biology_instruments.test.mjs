import test from "node:test";
import assert from "node:assert/strict";

function createFakeDom() {
  class FakeNode {}
  globalThis.Node = FakeNode;

  const fillTextCalls = [];
  const makeNode = (tag) => {
    const attrs = new Map();
    const listeners = new Map();
    const children = [];
    const node = Object.assign(new FakeNode(), {
      nodeType: 1,
      tagName: String(tag).toUpperCase(),
      className: "",
      style: {},
      textContent: "",
      children,
      parentNode: null,
      clientWidth: 960,
      clientHeight: 560,
      getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
      setAttribute(name, value) { attrs.set(name, String(value)); },
      removeAttribute(name) { attrs.delete(name); },
      append(...items) {
        for (const item of items.flat(Infinity)) {
          if (item === null || item === undefined) continue;
          const child = typeof item === "object" ? item : Object.assign(new FakeNode(), { nodeType: 3, textContent: String(item), children: [] });
          child.parentNode = node;
          children.push(child);
        }
      },
      replaceChildren(...items) {
        children.length = 0;
        node.append(...items);
      },
      remove() {
        if (!node.parentNode) return;
        const idx = node.parentNode.children.indexOf(node);
        if (idx >= 0) node.parentNode.children.splice(idx, 1);
        node.parentNode = null;
      },
      addEventListener(type, fn) {
        if (!listeners.has(type)) listeners.set(type, []);
        listeners.get(type).push(fn);
      },
      removeEventListener(type, fn) {
        const list = listeners.get(type);
        if (!list) return;
        const idx = list.indexOf(fn);
        if (idx >= 0) list.splice(idx, 1);
      },
      dispatch(type, event = {}) {
        const list = [...(listeners.get(type) || [])];
        for (const fn of list) fn({ currentTarget: node, preventDefault() {}, ...event });
      },
      listenerCount() {
        let total = 0;
        for (const list of listeners.values()) total += list.length;
        return total;
      },
      getBoundingClientRect() {
        return { left: 0, top: 0, right: 960, bottom: 560, width: 960, height: 560 };
      },
      setPointerCapture() {},
      releasePointerCapture() {},
      querySelector(sel) { return node.querySelectorAll(sel)[0] || null; },
      querySelectorAll(sel) {
        const out = [];
        const walk = (cur) => {
          if (!cur || !cur.children) return;
          for (const c of cur.children) {
            if (matches(c, sel)) out.push(c);
            walk(c);
          }
        };
        walk(node);
        return out;
      }
    });
    if (String(tag).toLowerCase() === "canvas") {
      const ctx = {
        fillStyle: "", strokeStyle: "", lineWidth: 1, font: "", globalAlpha: 1,
        fillRect() {}, clearRect() {}, setTransform() {}, beginPath() {}, moveTo() {},
        lineTo() {}, rect() {}, roundRect() {}, quadraticCurveTo() {}, stroke() {}, fill() {},
        arc() {}, fillText(text) { fillTextCalls.push(String(text)); }, strokeRect() {}, save() {}, restore() {},
        translate() {}, scale() {}, closePath() {}, clip() {}, ellipse() {},
      };
      node.getContext = () => ctx;
      node.clientWidth = 300;
      node.clientHeight = 200;
      node.width = 0;
      node.height = 0;
    }
    return node;
  };

  function matches(node, sel) {
    if (!node || node.nodeType !== 1) return false;
    if (sel.startsWith("[") && sel.endsWith("]")) {
      const inner = sel.slice(1, -1);
      const eq = inner.indexOf("=");
      if (eq < 0) return node.getAttribute(inner) !== null;
      const k = inner.slice(0, eq);
      const v = inner.slice(eq + 1).replace(/^"|"$/g, "");
      return node.getAttribute(k) === v;
    }
    if (sel.startsWith(".")) {
      const cls = node.getAttribute("class") || "";
      return cls.split(/\s+/).includes(sel.slice(1));
    }
    return node.tagName === sel.toUpperCase();
  }

  function allText(node) {
    if (!node) return "";
    if (node.nodeType === 3) return node.textContent || "";
    return (node.textContent || "") + (node.children || []).map(allText).join(" ");
  }

  function totalListeners(root) {
    let total = root.listenerCount ? root.listenerCount() : 0;
    for (const c of root.children || []) total += totalListeners(c);
    return total;
  }

  const docListeners = new Map();
  globalThis.document = {
    createElement: (tag) => makeNode(tag),
    createElementNS: (_ns, tag) => makeNode(tag),
    createTextNode: (text) => Object.assign(new FakeNode(), { nodeType: 3, textContent: String(text), children: [] }),
    head: { append() {}, appendChild() {} },
    addEventListener(type, fn) {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    removeEventListener(type, fn) {
      const list = docListeners.get(type);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx >= 0) list.splice(idx, 1);
    },
    dispatch(type, event = {}) {
      for (const fn of [...(docListeners.get(type) || [])]) fn({ preventDefault() {}, ...event });
    },
    listenerCount() {
      let total = 0;
      for (const list of docListeners.values()) total += list.length;
      return total;
    }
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
  globalThis.getComputedStyle = () => ({ getPropertyValue: (name) => "token" });
  return { makeNode, allText, totalListeners, fillTextCalls };
}

test("S3-04 biology instruments all mount 960x560 SVGs, handles, and clean destroy()", async () => {
  const { makeNode, totalListeners } = createFakeDom();
  const mod = await import("../instruments/biology/instruments.js");
  const cases = [
    ["mountCompoundMicroscope", { eyepiece: 10, objective: 40 }],
    ["mountSlidePrepTray", { stain: "acetocarmine" }],
    ["mountPotatoOsmometer", { solutionConcentration: 0.4, time: 0 }]
  ];
  for (const [name, init] of cases) {
    const container = makeNode("div");
    const inst = mod[name](container, init);
    const svg = inst.element.querySelector("svg");
    assert.ok(svg, `${name} must mount an SVG`);
    assert.equal(svg.getAttribute("viewBox"), "0 0 960 560", `${name} must use 960x560 viewBox`);
    const handles = inst.element.querySelectorAll("[data-interactive-handle]");
    assert.ok(handles.length >= 1, `${name} must expose at least one interactive handle`);
    const first = handles[0];
    assert.equal(first.getAttribute("tabindex"), "0", `${name} handle must be keyboard focusable`);
    const preDestroy = totalListeners(inst.element) + document.listenerCount();
    assert.ok(preDestroy > 0, `${name} handle must register listeners`);
    inst.destroy();
    assert.equal(container.children.length, 0, `${name} destroy() must detach element`);
    assert.equal(totalListeners(inst.element), 0, `${name} destroy() must clear all listeners`);
  }
});

test("S3-04 mountCompoundMicroscope UTF-8 units, scale bar clearance, explicit flags, canvas identity, pan", async () => {
  const { makeNode, allText, fillTextCalls } = createFakeDom();
  const { mountCompoundMicroscope } = await import("../instruments/biology/instruments.js");

  // Verify zero ctx.fillText calls and crisp SVG scale bar / status readouts instead
  const c1 = makeNode("div");
  const m1 = mountCompoundMicroscope(c1, { eyepiece: 10, objective: 40, fieldRadiusUm: 45 });
  m1.resize();
  assert.equal(fillTextCalls.length, 0, `CompoundMicroscope must not call ctx.fillText, got: ${fillTextCalls.join(", ")}`);
  assert.match(allText(m1.element), /20 µm/);
  assert.match(allText(m1.element), /400×/);
  m1.destroy();

  // explicit flags preservation
  const c2 = makeNode("div");
  const m2 = mountCompoundMicroscope(c2, { eyepiece: 10, objective: 40, overstained: true, bubble: true });
  assert.equal(m2.getState().overstained, true);
  assert.equal(m2.getState().bubble, true);
  const beforeCanvas = c2.querySelector("canvas");
  m2.render({ focus: 0.4 });
  assert.equal(m2.getState().overstained, true, "explicit overstained must be preserved");
  assert.equal(m2.getState().bubble, true, "explicit bubble must be preserved");
  const afterCanvas = c2.querySelector("canvas");
  assert.equal(beforeCanvas, afterCanvas, "canvas identity must stay identical across render()");
  m2.destroy();

  // pan drag + keyboard (handle must live inside 960x560 SVG, never on detached canvas)
  const c3 = makeNode("div");
  const m3 = mountCompoundMicroscope(c3, { eyepiece: 10, objective: 40, stageX: 0, stageY: 0 });
  assert.equal(m3.element.querySelector("canvas").getAttribute("data-interactive-handle"), null, "canvas must not hold data-interactive-handle");
  const handle = m3.element.querySelector('[data-interactive-handle="microscope-stage-knob"]');
  assert.ok(handle, "SVG stage knob pan handle must exist");
  // stray hover pointermove ignored
  document.dispatch("pointermove", { clientX: 100, clientY: 200, pointerId: 1 });
  assert.equal(m3.getState().stageX, 0);
  assert.equal(m3.getState().stageY, 0);
  // drag
  handle.dispatch("pointerdown", { clientX: 0, clientY: 0, button: 0, pointerId: 1 });
  document.dispatch("pointermove", { clientX: 60, clientY: -60, pointerId: 1 });
  document.dispatch("pointerup", { pointerId: 1 });
  assert.ok(Math.abs(m3.getState().stageX - 1) < 1e-9 || Math.abs(m3.getState().stageX - 2) < 1e-9, "drag should update stageX");
  // keyboard
  const before = m3.getState().stageX;
  const activeHandle = m3.element.querySelector('[data-interactive-handle="microscope-stage-knob"]');
  activeHandle.dispatch("keydown", { key: "ArrowRight" });
  assert.ok(Math.abs(m3.getState().stageX - (before + 0.5)) < 1e-9 || Math.abs(m3.getState().stageX - (before + 2)) < 1e-9);
  activeHandle.dispatch("keydown", { key: "ArrowDown" });
  // clamp test
  m3.render({ stageX: 10, stageY: 10 });
  m3.element.querySelector('[data-interactive-handle="microscope-stage-knob"]').dispatch("keydown", { key: "ArrowRight" });
  assert.ok(m3.getState().stageX <= 10);
  m3.destroy();
});

test("S3-04 mountSlidePrepTray subtitle smaller than title and coverslip toggle", async () => {
  const { makeNode, allText } = createFakeDom();
  const { mountSlidePrepTray } = await import("../instruments/biology/instruments.js");
  const c = makeNode("div");
  const t = mountSlidePrepTray(c, { stain: "acetocarmine", coverslip: true });
  const svg = t.element.querySelector("svg");
  const texts = svg.querySelectorAll("text");
  let titleSize = 0, subtitleSize = 0;
  for (const tn of texts) {
    const fs = tn.getAttribute("font-size");
    const content = tn.textContent || "";
    if (content.includes("SLIDE PREP TRAY")) titleSize = Number(fs);
    if (content.includes("CLEAN GLASS")) subtitleSize = Number(fs);
  }
  assert.ok(titleSize >= 18, "title should be >=18px");
  assert.ok(subtitleSize < 18, "subtitle should be strictly smaller than title");
  assert.ok(subtitleSize > 0);
  const handle = t.element.querySelector('[data-interactive-handle="slide-tray-coverslip"]');
  assert.ok(handle);
  assert.equal(handle.getAttribute("role"), "switch");
  assert.equal(t.getState().coverslip, true);
  handle.dispatch("click", {});
  // render toggles coverslip; state updated via render
  assert.equal(t.getState().coverslip, false);
  // keyboard
  t.render({ coverslip: true });
  t.element.querySelector('[data-interactive-handle="slide-tray-coverslip"]').dispatch("keydown", { key: " " });
  assert.equal(t.getState().coverslip, false);
  t.destroy();
});

test("S3-04 mountPotatoOsmometer liquid clamped and time handle responds", async () => {
  const { makeNode } = createFakeDom();
  const { mountPotatoOsmometer } = await import("../instruments/biology/instruments.js");
  const c = makeNode("div");
  const o = mountPotatoOsmometer(c, { solutionConcentration: 2, time: 10000 });
  const svg = o.element.querySelector("svg");
  // find rect with fill rgba(96,165,250,.55) -> liquid
  const rects = svg.querySelectorAll("rect");
  let liquidTopY = null;
  for (const r of rects) {
    if ((r.getAttribute("fill") || "").includes("96,165,250")) {
      liquidTopY = Number(r.getAttribute("y"));
    }
  }
  assert.ok(liquidTopY !== null);
  assert.ok(liquidTopY >= 115, `liquid top ${liquidTopY} must be >= 115`);
  const handle = o.element.querySelector('[data-interactive-handle="osmometer-time"]');
  assert.ok(handle);
  assert.equal(handle.getAttribute("role"), "slider");
  assert.equal(handle.getAttribute("aria-valuemin"), "0");
  assert.equal(handle.getAttribute("aria-valuemax"), "120");
  // time handle responds to ArrowRight
  o.render({ time: 0 });
  const h2 = o.element.querySelector('[data-interactive-handle="osmometer-time"]');
  const before = o.getState().time;
  h2.dispatch("keydown", { key: "ArrowRight" });
  assert.equal(o.getState().time, before + 1);
  o.destroy();
});

test("S3-08 all 5 new biology instruments mount 960x560 SVGs, handles, Canvas color hygiene, clip, rAF, and clean destroy()", async () => {
  const { makeNode, totalListeners, fillTextCalls } = createFakeDom();
  // Spy on Canvas fillStyle/strokeStyle, clip(), and draw ops to enforce strict token hygiene
  const origCreate = globalThis.document.createElement;
  const badColorHits = [];
  let clipCalls = 0;
  let drawOps = 0;
  const isBadColor = (v) => {
    const s = String(v || "");
    return /var\(/i.test(s) || /#[0-9a-f]{3,8}/i.test(s) || /rgba\(/i.test(s);
  };
  globalThis.document.createElement = (tag) => {
    const node = origCreate(tag);
    if (String(tag).toLowerCase() === "canvas") {
      const ctx = node.getContext();
      ctx.clip = () => { clipCalls += 1; };
      ctx.fillRect = () => { drawOps += 1; };
      ctx.fill = () => { drawOps += 1; };
      ctx.stroke = () => { drawOps += 1; };
      ctx.ellipse = () => {};
      let _fill = "", _stroke = "";
      Object.defineProperty(ctx, "fillStyle", {
        get: () => _fill,
        set: (v) => { if (isBadColor(v)) badColorHits.push(`fill:${v}`); _fill = v; }
      });
      Object.defineProperty(ctx, "strokeStyle", {
        get: () => _stroke,
        set: (v) => { if (isBadColor(v)) badColorHits.push(`stroke:${v}`); _stroke = v; }
      });
    }
    return node;
  };
  globalThis.__roDisconnects = 0;
  globalThis.__rafCanceled = 0;

  const mod = await import("../instruments/biology/instruments.js");
  // Also verify CompoundMicroscope uses zero raw colors and zero fillText
  const mScope = mod.mountCompoundMicroscope(makeNode("div"), { eyepiece: 10, objective: 40 });
  mScope.resize();
  assert.equal(fillTextCalls.length, 0, "CompoundMicroscope must emit zero ctx.fillText calls");
  mScope.destroy();

  const cases = [
    ["mountGanongPotometer", { lightIntensity: 0.6, humidityPct: 40, timeMin: 10 }, true],
    ["mountRespirometer", { timeMin: 20, kohPresent: true, germinating: true }, true],
    ["mountPetriDish", { mode: "pollen", elapsedMin: 30, count: 8 }, false],
    ["mountTestTubeBioAssay", { starchPositive: true, sugarPositive: false }, false],
    ["mountPunnettSimCanvas", { mode: "dihybrid" }, true]
  ];

  for (const [name, init, hasCanvas] of cases) {
    assert.equal(typeof mod[name], "function", `${name} must be exported`);
    const container = makeNode("div");
    const docBefore = document.listenerCount();
    const roBefore = globalThis.__roDisconnects;
    const rafBefore = globalThis.__rafCanceled;
    const clipsBefore = clipCalls;
    const opsBefore = drawOps;
    const inst = mod[name](container, init);
    const svg = inst.element.querySelector("svg");
    assert.ok(svg, `${name} must mount an SVG`);
    assert.equal(svg.getAttribute("viewBox"), "0 0 960 560", `${name} must use 960x560 viewBox`);
    const handles = inst.element.querySelectorAll("[data-interactive-handle]");
    assert.ok(handles.length >= 1, `${name} must expose at least one interactive handle`);
    assert.equal(handles[0].getAttribute("tabindex"), "0", `${name} handle must be keyboard focusable`);
    inst.resize();
    if (hasCanvas) {
      assert.ok(drawOps > opsBefore, `${name} must execute Canvas draw operations`);
      assert.ok(clipCalls > clipsBefore, `${name} must call ctx.clip()`);
    }
    inst.destroy();
    assert.equal(container.children.length, 0, `${name} destroy() must detach element`);
    assert.equal(totalListeners(inst.element), 0, `${name} destroy() must clear element listeners`);
    assert.equal(document.listenerCount(), docBefore, `${name} destroy() must clear document listeners`);
    if (hasCanvas) {
      assert.ok(globalThis.__roDisconnects > roBefore, `${name} destroy() must disconnect ResizeObserver`);
      assert.ok(globalThis.__rafCanceled > rafBefore, `${name} destroy() must cancel active rAF`);
    }
  }
  assert.deepEqual(badColorHits, [], `Canvas must never receive raw #hex/rgba()/var(--...): ${badColorHits.join(", ")}`);
  globalThis.document.createElement = origCreate;
});

test("S3-08 behavioral checks: potometer, respirometer, petri, bioassay, punnett", async () => {
  const { makeNode, allText } = createFakeDom();
  const {
    mountGanongPotometer,
    mountRespirometer,
    mountPetriDish,
    mountTestTubeBioAssay,
    mountPunnettSimCanvas
  } = await import("../instruments/biology/instruments.js");

  // 1. Potometer rate increases with light and responds to keyboard
  const c1 = makeNode("div");
  const pot = mountGanongPotometer(c1, { lightIntensity: 0.2, humidityPct: 50, timeMin: 10 });
  const lowRate = pot.getState().rateMmMin;
  pot.render({ lightIntensity: 0.9 });
  assert.ok(pot.getState().rateMmMin > lowRate, "higher light must increase transpiration rate");
  const potHandle = pot.element.querySelector('[data-interactive-handle="potometer-light"]');
  potHandle.dispatch("keydown", { key: "ArrowLeft" });
  assert.ok(pot.getState().lightIntensity < 0.9, "ArrowLeft must decrease light intensity");
  pot.destroy();

  // 2. Respirometer water rise only occurs with KOH and germinating seeds
  const c2 = makeNode("div");
  const resp = mountRespirometer(c2, { timeMin: 30, kohPresent: true, germinating: true });
  assert.ok(resp.getState().waterRiseMm > 0, "water must rise with KOH and germinating seeds");
  resp.render({ kohPresent: false });
  assert.equal(resp.getState().waterRiseMm, 0, "no KOH must produce zero CO2-absorption rise");
  resp.render({ kohPresent: true, germinating: false });
  assert.equal(resp.getState().waterRiseMm, 0, "dead/non-germinating seeds must produce zero rise");
  resp.render({ germinating: true, timeMin: 10 });
  const rHandle = resp.element.querySelector('[data-interactive-handle="respirometer-time"]');
  rHandle.dispatch("keydown", { key: "ArrowRight" });
  assert.equal(resp.getState().timeMin, 11);
  resp.destroy();

  // 3. Petri dish pollen & colonies modes + time slider
  const c3 = makeNode("div");
  const petri = mountPetriDish(c3, { mode: "pollen", elapsedMin: 30, count: 6 });
  assert.ok(allText(petri.element).includes("POLLEN"), "pollen mode label expected");
  petri.render({ mode: "colonies", elapsedMin: 60 });
  assert.ok(allText(petri.element).includes("COLONIES"), "colonies mode label expected");
  const pHandle = petri.element.querySelector('[data-interactive-handle="petri-time"]');
  pHandle.dispatch("keydown", { key: "ArrowRight" });
  assert.equal(petri.getState().elapsedMin, 65);
  petri.destroy();

  // 4. Test tube bioassay toggle via click & keyboard
  const c4 = makeNode("div");
  const assay = mountTestTubeBioAssay(c4, { starchPositive: true, sugarPositive: false });
  const aHandle = assay.element.querySelector('[data-interactive-handle="bioassay-positive"]');
  aHandle.dispatch("click", {});
  assert.equal(assay.getState().starchPositive, false);
  const aHandle2 = assay.element.querySelector('[data-interactive-handle="bioassay-positive"]');
  aHandle2.dispatch("keydown", { key: " " });
  assert.equal(assay.getState().starchPositive, true);
  assay.destroy();

  // 5. Punnett square monohybrid (3:1) and dihybrid (9:3:3:1)
  const c5 = makeNode("div");
  const pun = mountPunnettSimCanvas(c5, { mode: "dihybrid" });
  assert.ok(allText(pun.element).includes("9 : 3 : 3 : 1"));
  assert.ok(allText(pun.element).includes("AaBb"));
  const punBtn = pun.element.querySelector('[data-interactive-handle="punnett-mode"]');
  punBtn.dispatch("click", {});
  assert.equal(pun.getState().mode, "monohybrid");
  assert.ok(allText(pun.element).includes("3 : 1"));
  pun.destroy();
});
