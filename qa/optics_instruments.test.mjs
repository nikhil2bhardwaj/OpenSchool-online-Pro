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

test("S3-02 optics instruments all mount 960x560 SVGs, handles, and clean destroy()", async () => {
  const { makeNode, totalListeners } = createFakeDom();
  const mod = await import("../instruments/optics/instruments.js");
  const cases = [
    ["mountOpticalBench", { objectDistance: 30, focalLength: 15 }],
    ["mountRayTracer2D", { angle: 35, refractiveIndex: 1.5 }],
    ["mountConvexLens", { focalLength: 15, objectDistance: 30 }]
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
    const preDestroy = totalListeners(inst.element) + (typeof document !== "undefined" ? document.listenerCount() : 0);
    assert.ok(preDestroy > 0, `${name} handle must register listeners`);
    inst.destroy();
    assert.equal(container.children.length, 0, `${name} destroy() must detach element`);
    assert.equal(totalListeners(inst.element), 0, `${name} destroy() must clear all listeners`);
  }
});

test("S3-02 mountOpticalBench centered P=0 ruler, clamping, real/virtual images, drag/keyboard", async () => {
  const { makeNode, allText } = createFakeDom();
  const { mountOpticalBench } = await import("../instruments/optics/instruments.js");

  const c = makeNode("div");
  const bench = mountOpticalBench(c, { objectDistance: 30, focalLength: 15 });
  const txt = allText(bench.element);
  assert.match(txt, /-40/);
  assert.match(txt, /40/);
  assert.match(txt, /IMAGE \(real, inverted\)/);
  const st = bench.getState();
  assert.ok(st.imageDistance > 0);
  // real inverted image tip below axis not directly testable; state ok
  bench.destroy();

  // virtual
  const c2 = makeNode("div");
  const bench2 = mountOpticalBench(c2, { objectDistance: 10, focalLength: 15 });
  assert.match(allText(bench2.element), /IMAGE \(virtual, erect\)/);
  assert.ok(bench2.getState().imageDistance < 0);
  bench2.destroy();

  // clamping manualImageDistance=999
  const c3 = makeNode("div");
  const bench3 = mountOpticalBench(c3, { objectDistance: 30, focalLength: 15, imageDistance: 999 });
  assert.ok(bench3.getState().imageDistance <= 45);
  bench3.destroy();

  // drag ignores hover pointermove
  const c4 = makeNode("div");
  const bench4 = mountOpticalBench(c4, { objectDistance: 30, focalLength: 15 });
  const handle = bench4.element.querySelector("[data-interactive-handle]");
  globalThis.document.dispatch("pointermove", { clientX: 100, clientY: 200, pointerId: 1 });
  assert.equal(bench4.getState().objectDistance, 30);
  handle.dispatch("pointerdown", { clientX: 480 - 30 * 7, clientY: 200, button: 0, pointerId: 1 });
  globalThis.document.dispatch("pointermove", { clientX: 480 - 10 * 7, clientY: 200, pointerId: 1 });
  globalThis.document.dispatch("pointerup", { pointerId: 1 });
  assert.ok(Math.abs(bench4.getState().objectDistance - 10) < 1, "drag should move object");
  // keyboard
  const handle2 = bench4.element.querySelector("[data-interactive-handle]");
  const before = bench4.getState().objectDistance;
  handle2.dispatch("keydown", { key: "ArrowRight" });
  assert.ok(Math.abs(bench4.getState().objectDistance - (before + 0.5)) < 1e-9);
  bench4.destroy();
});

test("S3-02 mountRayTracer2D UTF-8 subscripts, reflected ray, TIR, drag/keyboard", async () => {
  const { makeNode, allText } = createFakeDom();
  const { mountRayTracer2D } = await import("../instruments/optics/instruments.js");

  const c = makeNode("div");
  const rt = mountRayTracer2D(c, { angle: 35, refractiveIndex: 1.5 });
  const txt = allText(rt.element);
  assert.match(txt, /n₁/);
  assert.match(txt, /n₂/);
  assert.doesNotMatch(txt, /n1 sin|n2 sin/);
  assert.match(txt, /Reflected ray/);
  const reflectedLine = rt.element.querySelector(".reflected-ray")?.querySelector("line");
  assert.ok(reflectedLine, "must render .reflected-ray line");
  assert.equal(Number(reflectedLine.getAttribute("x1")), 480);
  assert.equal(Number(reflectedLine.getAttribute("y1")), 280);
  assert.ok(Number(reflectedLine.getAttribute("x2")) > 480, "reflected ray must go to upper-right quadrant (x2 > cx)");
  assert.ok(Number(reflectedLine.getAttribute("y2")) < 280, "reflected ray must go upward (y2 < cy)");
  rt.destroy();

  // TIR
  const c2 = makeNode("div");
  const rt2 = mountRayTracer2D(c2, { angle: 50, n1: 1.5, n2: 1.0 });
  const txt2 = allText(rt2.element);
  assert.match(txt2, /TOTAL INTERNAL REFLECTION/);
  assert.ok(Math.abs(rt2.getState().criticalAngleDeg - 41.81) < 0.1);
  assert.doesNotMatch(txt2, /Refracted ray/);
  rt2.destroy();

  // drag/keyboard
  const c3 = makeNode("div");
  const rt3 = mountRayTracer2D(c3, { angle: 35, refractiveIndex: 1.5 });
  const handle = rt3.element.querySelector("[data-interactive-handle]");
  const before = rt3.getState().angle;
  handle.dispatch("keydown", { key: "ArrowRight" });
  assert.equal(rt3.getState().angle, before + 1);
  const handle2 = rt3.element.querySelector("[data-interactive-handle]");
  handle2.dispatch("pointerdown", { clientX: 480, clientY: 100, button: 0, pointerId: 1 });
  globalThis.document.dispatch("pointermove", { clientX: 400, clientY: 200, pointerId: 1 });
  globalThis.document.dispatch("pointerup", { pointerId: 1 });
  assert.equal(rt3.getState().angle, 45, "drag to (400, 200) must set angle = atan2(80,80) = 45°");
  rt3.destroy();
});

test("S3-02 mountConvexLens exports, lens equation, rays toggle, focalLength preserved", async () => {
  const { makeNode, allText } = createFakeDom();
  const mod = await import("../instruments/optics/instruments.js");
  assert.equal(typeof mod.mountConvexLens, "function");

  // u=-30, f=15 -> v=+30, m=-1
  const c2 = makeNode("div");
  const lens2 = mod.mountConvexLens(c2, { focalLength: 15, objectDistance: 30 });
  assert.match(allText(lens2.element), /v = 30\.00 cm/);
  assert.match(allText(lens2.element), /m = -1\.00/);
  assert.match(allText(lens2.element), /real, inverted/);
  lens2.destroy();

  const c3 = makeNode("div");
  const lens3 = mod.mountConvexLens(c3, { focalLength: 15, objectDistance: 10 });
  assert.match(allText(lens3.element), /m = 3\.00/);
  assert.match(allText(lens3.element), /virtual, erect/);
  lens3.destroy();

  const c4 = makeNode("div");
  const lens4 = mod.mountConvexLens(c4, { focalLength: 15, objectDistance: 15 });
  assert.match(allText(lens4.element), /v = ∞/);
  lens4.destroy();

  // rays toggle without clobbering focalLength
  const c5 = makeNode("div");
  const lens5 = mod.mountConvexLens(c5, { focalLength: 15, objectDistance: 30, showRays: true });
  lens5.render({ showRays: false });
  assert.equal(lens5.getState().focalLength, 15);
  assert.equal(lens5.getState().showRays, false);
  lens5.destroy();
});