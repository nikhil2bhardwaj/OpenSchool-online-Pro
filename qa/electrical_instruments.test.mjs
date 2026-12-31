import test from "node:test";
import assert from "node:assert/strict";

function createFakeDom() {
  class FakeNode {}
  globalThis.Node = FakeNode;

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
      const recorded = {
        fills: [], strokes: [], moveTo: [], lineTo: [], scales: [], translates: [],
        fillText: 0, clip: 0, stroke: 0, fill: 0, arc: 0, quadratic: 0, beginPath: 0
      };
      const ctx = {
        lineWidth: 1, font: "", globalAlpha: 1, lineCap: "butt", lineJoin: "miter",
        fillRect() {}, clearRect() {}, setTransform() {}, rect() {},
        beginPath() { recorded.beginPath += 1; },
        moveTo(x, y) { recorded.moveTo.push([x, y]); },
        lineTo(x, y) { recorded.lineTo.push([x, y]); },
        quadraticCurveTo() { recorded.quadratic += 1; },
        stroke() { recorded.stroke += 1; },
        fill() { recorded.fill += 1; },
        arc() { recorded.arc += 1; },
        fillText() { recorded.fillText += 1; },
        strokeRect() {}, save() {}, restore() {},
        translate(x, y) { recorded.translates.push([x, y]); },
        scale(x, y) { recorded.scales.push([x, y]); },
        closePath() {},
        clip() { recorded.clip += 1; },
        ellipse() {}, setLineDash() {}
      };
      Object.defineProperty(ctx, "fillStyle", {
        configurable: true, enumerable: true,
        get() { return this._fill; },
        set(v) { this._fill = v; recorded.fills.push(String(v)); }
      });
      Object.defineProperty(ctx, "strokeStyle", {
        configurable: true, enumerable: true,
        get() { return this._stroke; },
        set(v) { this._stroke = v; recorded.strokes.push(String(v)); }
      });
      node.clientWidth = 960;
      node.clientHeight = 560;
      node.width = 0;
      node.height = 0;
      node._recorded = recorded;
      node._ctx = ctx;
      node.getContext = () => ctx;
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
    documentElement: { style: {} },
    hidden: false,
    head: { append() {}, appendChild() {} },
    createElement: (tag) => makeNode(tag),
    createElementNS: (_ns, tag) => makeNode(tag),
    createTextNode: (text) => Object.assign(new FakeNode(), { nodeType: 3, textContent: String(text), children: [] }),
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
  globalThis.performance = { now: () => 1000 };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => "rgb(45, 212, 191)" });
  globalThis.__rafQueue = [];
  globalThis.__rafCanceled = 0;
  globalThis.__roDisconnects = 0;
  const rafCallbacks = new Map();
  let rafId = 0;
  globalThis.requestAnimationFrame = (cb) => {
    const id = ++rafId;
    rafCallbacks.set(id, cb);
    globalThis.__rafQueue.push(id);
    return id;
  };
  globalThis.cancelAnimationFrame = (id) => {
    globalThis.__rafCanceled += 1;
    rafCallbacks.delete(id);
    const idx = globalThis.__rafQueue.indexOf(id);
    if (idx >= 0) globalThis.__rafQueue.splice(idx, 1);
  };
  globalThis.__runRafFrame = (timestamp) => {
    const ids = globalThis.__rafQueue.splice(0);
    const cbs = ids.map((id) => {
      const cb = rafCallbacks.get(id);
      rafCallbacks.delete(id);
      return cb;
    }).filter(Boolean);
    for (const cb of cbs) cb(timestamp);
    return cbs.length;
  };
  globalThis.ResizeObserver = class {
    constructor(cb) { this.cb = cb; }
    observe() {}
    disconnect() { globalThis.__roDisconnects += 1; }
  };
  return { makeNode, allText, totalListeners };
}

test("S3-01 electrical instruments all mount 960x560 SVGs, handles, and clean destroy()", async () => {
  const { makeNode, totalListeners } = createFakeDom();
  const mod = await import("../instruments/electrical/instruments.js");
  const cases = [
    ["mountAnalogAmmeter", { range: 2, value: 1.2 }],
    ["mountAnalogVoltmeter", { range: 10, value: 6.4 }],
    ["mountCenterZeroGalvanometer", { range: 10, value: 0 }],
    ["mountSlidingRheostat", { resistance: 12, maxResistance: 20 }],
    ["mountWireRouter", { sag: 35, polarity: true }],
    ["mountResistanceBox", { hundreds: 1, tens: 2, units: 3, tenths: 4 }],
    ["mountMeterBridge", { knownResistance: 10, unknownResistance: 15, balanceLength: 40 }],
    ["mountBatteryEliminator", { voltage: 6, on: true, reversed: false }],
    ["mountPlugKey", { closed: true }]
  ];

  for (const [name, init] of cases) {
    const container = makeNode("div");
    const inst = mod[name](container, init);
    const svg = inst.element.querySelector("svg");
    assert.ok(svg, `${name} must mount an SVG`);
    assert.equal(svg.getAttribute("viewBox"), "0 0 960 560", `${name} must use 960x560 viewBox`);
    const handles = svg.querySelectorAll("[data-interactive-handle]");
    assert.ok(handles.length >= 1, `${name} must expose at least one interactive handle`);
    assert.ok(handles[0].getAttribute("tabindex") === "0", `${name} handle must be keyboard focusable`);
    const preDestroy = totalListeners(inst.element);
    assert.ok(preDestroy > 0, `${name} handle must register listeners`);
    inst.destroy();
    assert.equal(container.children.length, 0, `${name} destroy() must detach element`);
    assert.equal(totalListeners(inst.element), 0, `${name} destroy() must clear all listeners`);
  }
});

test("S3-01 analog meters compute dynamic decimal precision and handle keyboard steps", async () => {
  const { makeNode, allText } = createFakeDom();
  const { mountAnalogAmmeter, mountAnalogVoltmeter, mountCenterZeroGalvanometer, getMeterDecimalPlaces } =
    await import("../instruments/electrical/instruments.js");

  assert.equal(getMeterDecimalPlaces(0.5), 3);
  assert.equal(getMeterDecimalPlaces(2), 2);
  assert.equal(getMeterDecimalPlaces(10), 1);
  assert.equal(getMeterDecimalPlaces(50), 0);

  const c1 = makeNode("div");
  const amm = mountAnalogAmmeter(c1, { range: 2, value: 1.25 });
  assert.match(allText(amm.element), /1\.25 A/);
  amm.render({ range: 0.5, value: 0.125 });
  assert.match(allText(amm.element), /0\.125 A/);
  amm.render({ range: 50, value: 25 });
  assert.match(allText(amm.element), /25 A/);
  amm.destroy();

  const c2 = makeNode("div");
  const volt = mountAnalogVoltmeter(c2, { range: 10, value: 6.4 });
  assert.match(allText(volt.element), /6\.4 V/);
  const vHandle = volt.element.querySelector("[data-interactive-handle]");
  vHandle.dispatch("keydown", { key: "ArrowRight" });
  assert.ok(Math.abs(volt.getState().value - 6.5) < 1e-9);
  volt.destroy();

  const c3 = makeNode("div");
  const galv = mountCenterZeroGalvanometer(c3, { range: 10, value: -2.5 });
  assert.match(allText(galv.element), /-2\.5 div/);
  galv.destroy();
});

test("S3-01 rheostat scales labels dynamically and WireRouter flips labels with polarity", async () => {
  const { makeNode, allText } = createFakeDom();
  const { mountSlidingRheostat, mountWireRouter } = await import("../instruments/electrical/instruments.js");

  const c1 = makeNode("div");
  const rheo = mountSlidingRheostat(c1, { resistance: 50, maxResistance: 100 });
  const scaleTexts = rheo.element.querySelectorAll(".scale-number").map((n) => allText(n).trim());
  assert.deepEqual(scaleTexts, ["0", "25", "50", "75", "100"]);
  const rHandle = rheo.element.querySelector("[data-interactive-handle]");
  globalThis.document.dispatch("pointermove", { clientX: 780, clientY: 150, pointerId: 1 });
  assert.equal(rheo.getState().resistance, 50, "stray hover pointermove must be ignored");
  rHandle.dispatch("pointerdown", { clientX: 600, clientY: 150, button: 0, pointerId: 1 });
  globalThis.document.dispatch("pointermove", { clientX: 780, clientY: 150, pointerId: 1 });
  globalThis.document.dispatch("pointerup", { pointerId: 1 });
  assert.equal(rheo.getState().resistance, 100);
  assert.equal(globalThis.document.listenerCount(), 0, "drag cleanup must detach document listeners");
  rheo.destroy();

  const c2 = makeNode("div");
  const wire = mountWireRouter(c2, { sag: 35, polarity: true });
  assert.match(allText(wire.element), /Positive lead \(\+\)/);
  assert.match(allText(wire.element), /Return lead \(−\)/);
  wire.render({ polarity: false });
  assert.match(allText(wire.element), /Reversed lead \(−\)/);
  assert.match(allText(wire.element), /Reversed return \(\+\)/);
  const wHandle = wire.element.querySelector("[data-interactive-handle]");
  wHandle.dispatch("keydown", { key: "ArrowUp" });
  assert.equal(wire.getState().sag, 36);
  wire.destroy();
});

test("S3-01 ResistanceBox subtitle, MeterBridge Bezier leads & balanced status, BatteryEliminator readout, PlugKey toggle", async () => {
  const { makeNode, allText } = createFakeDom();
  const { mountResistanceBox, mountMeterBridge, mountBatteryEliminator, mountPlugKey } =
    await import("../instruments/electrical/instruments.js");

  const cb = makeNode("div");
  const box = mountResistanceBox(cb, { hundreds: 2, tens: 0, units: 5, tenths: 5 });
  assert.match(allText(box.element), /0–999\.9 Ω/);
  assert.doesNotMatch(allText(box.element), /0–9999/);
  const dial0 = box.element.querySelector('[data-interactive-handle="decade-dial-hundreds"]');
  dial0.dispatch("keydown", { key: "ArrowUp" });
  assert.equal(box.getState().hundreds, 3);
  assert.equal(box.getState().resistance, 305.5);
  box.destroy();

  const cm = makeNode("div");
  const bridge = mountMeterBridge(cm, { knownResistance: 10, unknownResistance: 15, balanceLength: 40 });
  const beziers = bridge.element.querySelectorAll(".bezier-lead");
  assert.ok(beziers.length >= 3, "MeterBridge must render smooth Bezier leads");
  assert.ok(beziers[0].getAttribute("d").includes("C "), "MeterBridge lead must be cubic Bezier");
  const statusNode = bridge.element.querySelector(".bridge-status");
  assert.equal(statusNode.getAttribute("fill"), "var(--accent-success)");
  bridge.render({ balanceLength: 55 });
  assert.equal(bridge.element.querySelector(".bridge-status").getAttribute("fill"), "var(--accent-amber)");
  bridge.render({ balanceLength: 40.08 });
  assert.equal(bridge.element.querySelector(".bridge-status").getAttribute("fill"), "var(--accent-success)");
  bridge.destroy();

  const ce = makeNode("div");
  const batt = mountBatteryEliminator(ce, { voltage: 6, currentLimitA: 2, on: true, reversed: false });
  assert.match(allText(batt.element), /6\.0 V \/ 2\.0 A/);
  batt.render({ voltage: 9.5, currentA: 0.42, reversed: true });
  assert.match(allText(batt.element), /POLARITY REVERSED • 9\.5 V \/ 0\.42 A/);
  batt.destroy();

  const cp = makeNode("div");
  const key = mountPlugKey(cp, { closed: true });
  const kHandle = key.element.querySelector("[data-interactive-handle]");
  kHandle.dispatch("click");
  assert.equal(key.getState().closed, false);
  key.element.querySelector("[data-interactive-handle]").dispatch("keydown", { key: " " });
  assert.equal(key.getState().closed, true);
  key.destroy();
});

test("S3-05 DiodeTestRig & ACSonometer mount 960x560, expose focusable handles, and destroy cleanly", async () => {
  const { makeNode, totalListeners } = createFakeDom();
  const mod = await import("../instruments/electrical/instruments.js");

  const c1 = makeNode("div");
  const diode = mod.mountDiodeTestRig(c1, {});
  const dSvg = diode.element.querySelector("svg");
  assert.ok(dSvg, "mountDiodeTestRig must mount an SVG");
  assert.equal(dSvg.getAttribute("viewBox"), "0 0 960 560");
  const dVoltage = diode.element.querySelector('[data-interactive-handle="diode-voltage"]');
  const dBias = diode.element.querySelector('[data-interactive-handle="diode-bias-switch"]');
  assert.ok(dVoltage, "diode voltage slider handle must exist");
  assert.ok(dBias, "diode bias switch handle must exist");
  assert.equal(dVoltage.getAttribute("tabindex"), "0");
  assert.equal(dVoltage.getAttribute("role"), "slider");
  assert.equal(dBias.getAttribute("tabindex"), "0");
  assert.equal(dBias.getAttribute("role"), "switch");
  assert.equal(dBias.getAttribute("aria-checked"), "true");
  assert.ok(totalListeners(diode.element) > 0, "diode handles must register listeners");
  diode.destroy();
  assert.equal(c1.children.length, 0, "diode destroy() must detach element");
  assert.equal(totalListeners(diode.element), 0, "diode destroy() must clear all listeners");
  assert.equal(document.listenerCount(), 0, "diode destroy() must leave zero document listeners");

  const c2 = makeNode("div");
  const sono = mod.mountACSonometer(c2, {});
  const sSvg = sono.element.querySelector("svg");
  assert.ok(sSvg, "mountACSonometer must mount an SVG");
  assert.equal(sSvg.getAttribute("viewBox"), "0 0 960 560");
  assert.ok(sono.element.querySelector("canvas"), "mountACSonometer must mount a HiDPI canvas overlay");
  const sBridge = sono.element.querySelector('[data-interactive-handle="sonometer-bridge"]');
  assert.ok(sBridge, "sonometer bridge handle must exist");
  assert.equal(sBridge.getAttribute("tabindex"), "0");
  assert.equal(sBridge.getAttribute("role"), "slider");
  assert.equal(sBridge.getAttribute("aria-label"), "Movable bridge distance");
  assert.equal(sBridge.getAttribute("aria-valuemin"), "10");
  assert.equal(sBridge.getAttribute("aria-valuemax"), "90");
  assert.ok(totalListeners(sono.element) > 0, "sonometer handle must register listeners");
  const roBefore = globalThis.__roDisconnects;
  const rafBefore = globalThis.__rafCanceled;
  sono.destroy();
  assert.equal(c2.children.length, 0, "sonometer destroy() must detach element");
  assert.equal(totalListeners(sono.element), 0, "sonometer destroy() must clear all listeners");
  assert.equal(document.listenerCount(), 0, "sonometer destroy() must leave zero document listeners");
  assert.ok(globalThis.__roDisconnects > roBefore, "sonometer destroy() must disconnect ResizeObserver");
  assert.ok(globalThis.__rafCanceled > rafBefore, "sonometer destroy() must cancel rAF loop");
});

test("S3-05 DiodeTestRig forward/reverse physics, bias switch, voltage drag + keyboard", async () => {
  const { makeNode, allText } = createFakeDom();
  const { mountDiodeTestRig, computeDiodeCurrentMa } = await import("../instruments/electrical/instruments.js");

  // Forward bias: tiny leakage below knee, steep mA conduction past knee
  const low = computeDiodeCurrentMa({ biasMode: "forward", voltageV: 0.1, kneeVoltageV: 0.7, seriesResistorOhm: 100 });
  assert.ok(low >= 0.01 && low <= 0.1, `forward leakage below knee must be ~0.01-0.1 mA, got ${low}`);
  const subKnee = computeDiodeCurrentMa({ biasMode: "forward", voltageV: 0.5, kneeVoltageV: 0.7, seriesResistorOhm: 100 });
  assert.ok(subKnee < 0.1, `silicon diode must remain off at 0.50 V (got ${subKnee} mA)`);
  const knee = computeDiodeCurrentMa({ biasMode: "forward", voltageV: 0.7, kneeVoltageV: 0.7, seriesResistorOhm: 100 });
  const high = computeDiodeCurrentMa({ biasMode: "forward", voltageV: 1.2, kneeVoltageV: 0.7, seriesResistorOhm: 100 });
  const maxFwd = computeDiodeCurrentMa({ biasMode: "forward", voltageV: 1.5, kneeVoltageV: 0.7, seriesResistorOhm: 100 });
  assert.ok(knee > 0.5 && high > knee && maxFwd >= high, "forward current must rise steeply past knee");
  assert.ok(maxFwd <= 50, "forward current must be capped at 50 mA");
  assert.equal(computeDiodeCurrentMa({ biasMode: "forward", voltageV: 0.7, currentMa: 12.34 }), 12.34, "explicit currentMa must be honored");

  // Reverse bias: µA leakage, avalanche breakdown
  const revLow = computeDiodeCurrentMa({ biasMode: "reverse", voltageV: 20, reverseBreakdownV: 50 });
  assert.ok(revLow < 0 && revLow >= -0.01 && revLow <= -0.002, `reverse leakage must be -2..-10 µA, got ${revLow} mA`);
  const revBreak = computeDiodeCurrentMa({ biasMode: "reverse", voltageV: 55, reverseBreakdownV: 50, seriesResistorOhm: 100 });
  assert.ok(revBreak < -1, `reverse avalanche past breakdown must be multiple mA, got ${revBreak} mA`);
  const revBreakZero = computeDiodeCurrentMa({ biasMode: "reverse", voltageV: 50, reverseBreakdownV: 50 });
  assert.ok(revBreakZero <= -0.05, "breakdown threshold must conduct");

  const c = makeNode("div");
  const diode = mountDiodeTestRig(c, {});
  assert.match(allText(diode.element), /V_f = 0\.70 V/);
  assert.match(allText(diode.element), /I_f = 1\.30 mA/);

  const dotBefore = diode.element.querySelector(".diode-op-dot");
  const x0 = Number(dotBefore.getAttribute("cx"));
  const y0 = Number(dotBefore.getAttribute("cy"));
  diode.render({ voltageV: 1.2 });
  const dotAfter = diode.element.querySelector(".diode-op-dot");
  assert.ok(Number(dotAfter.getAttribute("cx")) > x0, "forward operating point must move right with voltage");
  assert.ok(Number(dotAfter.getAttribute("cy")) < y0, "forward operating point must move up with current");

  // Bias switch toggles forward -> reverse
  const sw = diode.element.querySelector('[data-interactive-handle="diode-bias-switch"]');
  sw.dispatch("keydown", { key: " " });
  assert.equal(diode.getState().biasMode, "reverse");
  assert.equal(diode.element.querySelector('[data-interactive-handle="diode-bias-switch"]').getAttribute("aria-checked"), "false");
  assert.match(allText(diode.element), /V_r = /);
  assert.match(allText(diode.element), /µA/);
  diode.render({ biasMode: "reverse", voltageV: 55 });
  assert.match(allText(diode.element), /V_r = 55\.0 V/);
  assert.match(allText(diode.element), /I_r = -50\.00 mA/);
  assert.match(allText(diode.element), /REVERSE/);

  // Click on bias switch flips back
  diode.element.querySelector('[data-interactive-handle="diode-bias-switch"]').dispatch("click");
  assert.equal(diode.getState().biasMode, "forward");
  assert.ok(diode.getState().voltageV <= 1.5, "switching to forward must clamp voltage to 0..1.5 V");

  // Hover guard + drag on voltage slider
  diode.render({ biasMode: "forward", voltageV: 0.7 });
  document.dispatch("pointermove", { clientX: 470, clientY: 466, pointerId: 1 });
  assert.equal(diode.getState().voltageV, 0.7, "stray hover pointermove must be ignored");
  const vHandle = diode.element.querySelector('[data-interactive-handle="diode-voltage"]');
  vHandle.dispatch("pointerdown", { clientX: 110, clientY: 466, button: 0, pointerId: 1 });
  document.dispatch("pointermove", { clientX: 470, clientY: 466, pointerId: 1 });
  document.dispatch("pointerup", { pointerId: 1 });
  assert.equal(diode.getState().voltageV, 1.5, "dragging voltage slider to right end must reach 1.5 V");
  assert.equal(document.listenerCount(), 0, "drag cleanup must detach document listeners");

  const vHandle2 = diode.element.querySelector('[data-interactive-handle="diode-voltage"]');
  vHandle2.dispatch("keydown", { key: "ArrowLeft" });
  assert.ok(Math.abs(diode.getState().voltageV - 1.45) < 1e-9, "ArrowLeft must step forward voltage down by 0.05 V");
  diode.element.querySelector('[data-interactive-handle="diode-voltage"]').dispatch("keydown", { key: "ArrowRight", shiftKey: true });
  assert.ok(Math.abs(diode.getState().voltageV - 1.5) < 1e-9, "Shift+ArrowRight must coarse-step and clamp at 1.5 V");

  diode.render({ biasMode: "reverse", voltageV: 20 });
  diode.element.querySelector('[data-interactive-handle="diode-voltage"]').dispatch("keydown", { key: "ArrowRight" });
  assert.equal(diode.getState().voltageV, 21, "ArrowRight must step reverse voltage by 1 V");
  diode.element.querySelector('[data-interactive-handle="diode-voltage"]').dispatch("keydown", { key: "ArrowLeft", shiftKey: true });
  assert.equal(diode.getState().voltageV, 16, "Shift+ArrowLeft must coarse-step reverse voltage by 5 V");
  diode.element.querySelector('[data-interactive-handle="diode-voltage"]').dispatch("keydown", { key: "End" });
  assert.equal(diode.getState().voltageV, 60);
  diode.element.querySelector('[data-interactive-handle="diode-voltage"]').dispatch("keydown", { key: "Home" });
  assert.equal(diode.getState().voltageV, 0);

  diode.destroy();
});

test("S3-05 ACSonometer resonance at 2f, rider throw/clear, bridge drag + keyboard, Canvas rAF/color guard", async () => {
  const { makeNode, allText } = createFakeDom();
  const { mountACSonometer, computeSonometerDerived } = await import("../instruments/electrical/instruments.js");

  // Pure physics: L_res = 100 * sqrt(T / µ) / (4 f)
  const d0 = computeSonometerDerived({ frequencyHz: 50, bridgeDistanceCm: 30, linearMassKgM: 0.002, tensionN: 18, magnetPresent: true });
  const speed = Math.sqrt(18 / 0.002);
  assert.ok(Math.abs(d0.waveSpeedMs - speed) < 1e-9);
  assert.equal(d0.twiceAcHz, 100);
  assert.ok(Math.abs(d0.wireFrequencyHz - speed / (2 * 0.30)) < 1e-6, "f_wire = v / (2L)");
  assert.ok(Math.abs(d0.resonantLengthCm - 100 * speed / (4 * 50)) < 1e-6, "L_res = 100*sqrt(T/µ)/(4f)");
  assert.ok(Math.abs(d0.resonantLengthCm - 47.4341649) < 1e-3);
  assert.equal(d0.atResonance, false);
  const dRes = computeSonometerDerived({ frequencyHz: 50, bridgeDistanceCm: 47.5, linearMassKgM: 0.002, tensionN: 18, magnetPresent: true });
  assert.equal(dRes.atResonance, true, "47.5 cm must be within 4 Hz of 100 Hz");
  const dNoMag = computeSonometerDerived({ frequencyHz: 50, bridgeDistanceCm: 47.5, linearMassKgM: 0.002, tensionN: 18, magnetPresent: false });
  assert.equal(dNoMag.atResonance, false, "resonance requires magnetPresent");

  const c = makeNode("div");
  const sono = mountACSonometer(c, {});
  assert.match(allText(sono.element), /L = 30\.0 cm/);
  assert.match(allText(sono.element), /f_wire = 158\.1 Hz/);
  assert.match(allText(sono.element), /2f_AC = 100 Hz/);
  assert.match(allText(sono.element), /OFF RESONANCE/);
  assert.equal(sono.getState().paperRiderThrown, false);
  assert.ok(sono.element.querySelector(".sonometer-rider"), "rider must perch on wire when off resonance");
  assert.equal(sono.element.querySelector(".telemetry").getAttribute("fill"), "var(--accent-amber)");

  // Resonance -> rider thrown, telemetry switches to RESONANCE
  sono.render({ bridgeDistanceCm: 47.5 });
  assert.equal(sono.getState().paperRiderThrown, true, "rider must fly off at resonance");
  assert.equal(sono.getState().atResonance, true);
  assert.match(allText(sono.element), /RESONANCE/);
  assert.doesNotMatch(allText(sono.element), /OFF RESONANCE/);
  assert.ok(sono.element.querySelector(".sonometer-rider-thrown"), "thrown rider must render visibly");
  assert.equal(sono.element.querySelector(".telemetry").getAttribute("fill"), "var(--accent-success)");

  // Off resonance clears, magnet removed clears
  sono.render({ bridgeDistanceCm: 30 });
  assert.equal(sono.getState().paperRiderThrown, false, "rider must reset off resonance");
  sono.render({ bridgeDistanceCm: 47.5, magnetPresent: false });
  assert.equal(sono.getState().paperRiderThrown, false, "magnetPresent=false must clear rider even at resonant length");
  assert.match(allText(sono.element), /MAGNET OFF/);
  assert.match(allText(sono.element), /OFF RESONANCE/);
  // Explicit patch override honored
  sono.render({ bridgeDistanceCm: 30, magnetPresent: true, paperRiderThrown: true });
  assert.equal(sono.getState().paperRiderThrown, true, "explicit paperRiderThrown patch must override");

  // Bridge hover guard + drag + keyboard
  sono.render({ bridgeDistanceCm: 30, paperRiderThrown: undefined, magnetPresent: true });
  document.dispatch("pointermove", { clientX: 512, clientY: 250, pointerId: 1 });
  assert.equal(sono.getState().bridgeDistanceCm, 30, "stray hover pointermove must be ignored");
  const handle = sono.element.querySelector('[data-interactive-handle="sonometer-bridge"]');
  handle.dispatch("pointerdown", { clientX: 140 + 0.3 * 620, clientY: 250, button: 0, pointerId: 1 });
  document.dispatch("pointermove", { clientX: 140 + 0.6 * 620, clientY: 250, pointerId: 1 });
  document.dispatch("pointerup", { pointerId: 1 });
  assert.equal(sono.getState().bridgeDistanceCm, 60, "dragging bridge B must update bridgeDistanceCm");
  // Lifecycle keeps only its visibilitychange listener on document while mounted.
  assert.equal(document.listenerCount(), 1, "drag cleanup must detach document pointer listeners");

  sono.element.querySelector('[data-interactive-handle="sonometer-bridge"]').dispatch("keydown", { key: "ArrowRight" });
  assert.equal(sono.getState().bridgeDistanceCm, 60.5, "ArrowRight must step bridge distance by 0.5 cm");
  sono.element.querySelector('[data-interactive-handle="sonometer-bridge"]').dispatch("keydown", { key: "ArrowRight", shiftKey: true });
  assert.equal(sono.getState().bridgeDistanceCm, 62.5, "Shift+ArrowRight must coarse-step by 2 cm");
  sono.element.querySelector('[data-interactive-handle="sonometer-bridge"]').dispatch("keydown", { key: "Home" });
  assert.equal(sono.getState().bridgeDistanceCm, 10);
  sono.element.querySelector('[data-interactive-handle="sonometer-bridge"]').dispatch("keydown", { key: "End" });
  assert.equal(sono.getState().bridgeDistanceCm, 90);
  sono.render({ bridgeDistanceCm: 5 });
  assert.equal(sono.getState().bridgeDistanceCm, 10, "bridge distance must clamp to 10..90 cm");
  sono.render({ bridgeDistanceCm: 95 });
  assert.equal(sono.getState().bridgeDistanceCm, 90);
  sono.render({ bridgeDistanceCm: 47.26 });
  assert.equal(sono.getState().bridgeDistanceCm, 47.5, "bridge distance must snap to 0.5 cm steps");

  // HiDPI Canvas rAF frames differ, zero fillText, colors resolved from tokens
  const canvas = sono.element.querySelector("canvas");
  assert.ok(canvas, "sonometer canvas must exist");
  const recorded = canvas._recorded;
  assert.ok(globalThis.__runRafFrame(1100) >= 1, "initial rAF frame must be scheduled");
  const move1 = JSON.stringify(recorded.moveTo);
  const line1 = JSON.stringify(recorded.lineTo);
  const fillsBefore = recorded.fills.length;
  const strokesBefore = recorded.strokes.length;
  assert.ok(globalThis.__runRafFrame(1600) >= 1, "animated rAF loop must schedule next frame");
  const move2 = JSON.stringify(recorded.moveTo);
  const line2 = JSON.stringify(recorded.lineTo);
  assert.ok(move1 !== move2 || line1 !== line2, "rAF frames must animate wire/field geometry (frame 1 vs frame 2 differ)");
  assert.ok(recorded.clip > 0, "Canvas drawing must be clipped");
  assert.equal(recorded.fillText, 0, "zero ctx.fillText calls allowed");
  const allColors = [...recorded.fills.slice(fillsBefore), ...recorded.strokes.slice(strokesBefore)];
  assert.ok(allColors.length > 0, "Canvas must assign resolved fill/stroke colors");
  const badColors = allColors.filter((v) => {
    const s = String(v).trim();
    return s === "" || s.startsWith("var(") || /^#([0-9a-fA-F]{3,8})$/.test(s) || /rgba\(/i.test(s);
  });
  assert.equal(badColors.length, 0, `Canvas colors must be resolved tokens, got: ${badColors.join(", ")}`);

  // Runtime non-16:9 scaling
  canvas.clientWidth = 1000;
  canvas.clientHeight = 400;
  sono.resize();
  const lastScale = recorded.scales[recorded.scales.length - 1];
  const lastTranslate = recorded.translates[recorded.translates.length - 1];
  const expectedScale = Math.min(1000 / 960, 400 / 560);
  assert.ok(Math.abs(lastScale[0] - expectedScale) < 1e-6 && Math.abs(lastScale[1] - expectedScale) < 1e-6,
    `Canvas must scale uniformly to 1000x400, got ${lastScale}`);
  assert.ok(Math.abs(lastTranslate[0] - (1000 - 960 * expectedScale) / 2) < 1e-6 && Math.abs(lastTranslate[1]) < 1e-6,
    `Canvas must center via translate, got ${lastTranslate}`);

  // Clean destroy
  const roBefore = globalThis.__roDisconnects;
  const rafBefore = globalThis.__rafCanceled;
  sono.destroy();
  assert.equal(c.children.length, 0);
  assert.equal(document.listenerCount(), 0);
  assert.ok(globalThis.__roDisconnects > roBefore);
  assert.ok(globalThis.__rafCanceled > rafBefore);
});
