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
