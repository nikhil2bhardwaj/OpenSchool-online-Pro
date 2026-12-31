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

const closeTo = (actual, expected, tolerance = 1e-4, message = "") => {
  assert.ok(Number.isFinite(actual), `${message} expected finite value, received ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tolerance, `${message} ${actual} != ${expected}`);
};

function attrNum(node, name) {
  return Number(node.getAttribute(name));
}

function linesWithStroke(root, stroke) {
  return root.querySelectorAll("line").filter((node) => node.getAttribute("stroke") === stroke);
}

function dashedLines(root) {
  return root.querySelectorAll("line").filter((node) => node.getAttribute("stroke-dasharray") === "5 4");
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

// S3-06a: new optics instruments
test("S3-06a all new optics instruments mount 960x560 SVGs, focusable handles, and clean destroy()", async () => {
  const { makeNode, totalListeners } = createFakeDom();
  const mod = await import("../instruments/optics/instruments.js");
  const cases = [
    ["mountConcaveLens", "concave-lens-object", { focalLength: -15, objectDistance: 30 }],
    ["mountConcaveMirror", "concave-mirror-object", { focalLength: -15, objectDistance: 30 }],
    ["mountConvexMirror", "convex-mirror-object", { focalLength: 15, objectDistance: 30 }],
    ["mountOpticalPin", "optical-pin-position", { positionCm: -25 }],
    ["mountScreen", "screen-position", { positionCm: 30 }]
  ];
  for (const [name, handleId, init] of cases) {
    const container = makeNode("div");
    const inst = mod[name](container, init);
    const svg = inst.element.querySelector("svg");
    assert.ok(svg, `${name} must mount an SVG`);
    assert.equal(svg.getAttribute("viewBox"), "0 0 960 560", `${name} must use 960x560 viewBox`);
    const handles = svg.querySelectorAll("[data-interactive-handle]");
    assert.equal(handles.length, 1, `${name} must expose exactly one interactive handle`);
    assert.equal(handles[0].getAttribute("data-interactive-handle"), handleId, `${name} handle id`);
    assert.equal(handles[0].getAttribute("tabindex"), "0", `${name} handle must be keyboard focusable`);
    assert.equal(handles[0].getAttribute("role"), "slider", `${name} handle must expose slider role`);
    const preDestroy = totalListeners(inst.element) + document.listenerCount();
    assert.ok(preDestroy > 0, `${name} handle must register listeners`);
    inst.destroy();
    assert.equal(container.children.length, 0, `${name} destroy() must detach element`);
    assert.equal(totalListeners(inst.element), 0, `${name} destroy() must clear all listeners`);
    assert.equal(document.listenerCount(), 0, `${name} destroy() must leave no document listeners`);
  }
});

test("S3-06a concave lens physics, sign enforcement, rays, and virtual image geometry", async () => {
  const { makeNode, allText } = createFakeDom();
  const { mountConcaveLens } = await import("../instruments/optics/instruments.js");
  const container = makeNode("div");
  const lens = mountConcaveLens(container, { focalLength: -15, objectDistance: 30, objectHeight: 4, showRays: true });
  const txt = allText(lens.element);
  const state = lens.getState();
  assert.equal(state.focalLength, -15);
  assert.equal(state.u, -30);
  closeTo(state.v, -10);
  closeTo(state.m, 1 / 3);
  assert.equal(state.atFocus, false);
  assert.match(txt, /u = -30 cm/);
  assert.match(txt, /v = -10\.00 cm/);
  assert.match(txt, /f = -15 cm/);
  assert.match(txt, /m = 0\.33/);
  assert.match(txt, /virtual, erect, diminished/);
  assert.match(txt, /IMAGE \(virtual, erect\)/);

  // Virtual image arrow: dashed, behind the lens on the left, erect (above axis) and diminished.
  const imageArrow = lens.element.querySelector(".optics-image-arrow");
  assert.ok(imageArrow, "concave lens must draw the virtual image arrow");
  const imageLine = imageArrow.querySelector("line");
  assert.equal(attrNum(imageLine, "x1"), 420, "v = -10 cm maps to 480 - 10*6 = 420");
  closeTo(attrNum(imageLine, "y2"), 264 - 40 / 3, 0.05);
  assert.equal(imageLine.getAttribute("stroke-dasharray"), "5 4", "virtual image arrow must be dashed");

  // Parallel ray: horizontal amber incident ray at object tip height, then diverging up-right.
  const amberLines = linesWithStroke(lens.element, "var(--accent-amber)");
  const parallelIncoming = amberLines.find((node) =>
    attrNum(node, "x1") === 300 && attrNum(node, "x2") === 480 &&
    attrNum(node, "y1") === 224 && attrNum(node, "y2") === 224
  );
  assert.ok(parallelIncoming, "parallel ray must travel horizontally from object tip to lens plane");
  const diverging = amberLines.find((node) =>
    attrNum(node, "y1") === 224 && attrNum(node, "x1") === 480 &&
    node.getAttribute("stroke-dasharray") === null
  );
  assert.ok(diverging, "parallel ray must diverge from the lens plane");
  assert.ok(attrNum(diverging, "y2") < 224 && attrNum(diverging, "x2") > 480, "diverging ray goes up-right");
  const dashedExtension = amberLines.find((node) => node.getAttribute("stroke-dasharray") === "5 4");
  assert.ok(dashedExtension, "concave lens must show a dashed backward extension to the virtual image tip");
  closeTo(attrNum(dashedExtension, "x2"), 420, 1e-6, "virtual image lies at v = -10 cm -> x = 420");
  closeTo(attrNum(dashedExtension, "y2"), 264 - 40 / 3, 0.05);
  closeTo(
    (attrNum(dashedExtension, "y2") - 224) / (attrNum(dashedExtension, "x2") - 480),
    (264 - 224) / (390 - 480),
    1e-6,
    "backward extension must align with left focus F at (390, 264)"
  );

  // Ray through optical centre O: straight line via (480, 264).
  const primaryLines = linesWithStroke(lens.element, "var(--accent-primary)");
  const centreIncoming = primaryLines.find((node) =>
    attrNum(node, "x1") === 300 && attrNum(node, "y1") === 224 &&
    attrNum(node, "x2") === 480 && attrNum(node, "y2") === 264
  );
  const centreOutgoing = primaryLines.find((node) =>
    attrNum(node, "x1") === 480 && attrNum(node, "y1") === 264 && attrNum(node, "x2") > 480
  );
  assert.ok(centreIncoming && centreOutgoing, "optical-centre ray must pass straight through O");

  // Focal markers 2F, F, F', 2F' around pole O at 480.
  const markerTexts = lens.element.querySelectorAll(".optics-focal-marker").map((g) => allText(g).trim());
  assert.deepEqual(markerTexts.sort(), ["2F", "2F′", "F", "F′"].sort());
  const oLabel = lens.element.querySelectorAll("text").find((node) => node.textContent === "O");
  assert.ok(oLabel, "pole O label must exist");
  assert.equal(attrNum(oLabel, "x"), 480);

  // Force negative focal length and clamp to -40..-1.
  lens.render({ focalLength: 20 });
  assert.equal(lens.getState().focalLength, -20);
  lens.render({ focalLength: 99 });
  assert.equal(lens.getState().focalLength, -40);
  lens.render({ focalLength: 0.1 });
  assert.equal(lens.getState().focalLength, -1);
  lens.destroy();
});

test("S3-06a concave lens drag/keyboard controls and hover guard", async () => {
  const { makeNode, totalListeners } = createFakeDom();
  const { mountConcaveLens } = await import("../instruments/optics/instruments.js");
  const container = makeNode("div");
  const lens = mountConcaveLens(container, { focalLength: -15, objectDistance: 30 });
  assert.equal(lens.getState().objectDistance, 30);

  // Hover pointermove before pointerdown must not change the object distance.
  document.dispatch("pointermove", { clientX: 420, clientY: 200, pointerId: 1 });
  assert.equal(lens.getState().objectDistance, 30);

  // Drag object from 30 cm (x=300) to 10 cm (x=420); y coordinate is irrelevant for lens drag.
  let handle = lens.element.querySelector("[data-interactive-handle]");
  handle.dispatch("pointerdown", { clientX: 300, clientY: 200, button: 0, pointerId: 1 });
  assert.ok(document.listenerCount() > 0, "active drag must attach document pointer listeners");
  document.dispatch("pointermove", { clientX: 420, clientY: 250, pointerId: 1 });
  assert.ok(Math.abs(lens.getState().objectDistance - 10) < 1e-9, `drag should set u to 10, got ${lens.getState().objectDistance}`);
  document.dispatch("pointerup", { pointerId: 1 });
  assert.equal(document.listenerCount(), 0, "pointerup must detach drag listeners");

  handle = lens.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "ArrowRight" });
  assert.equal(lens.getState().objectDistance, 10.5);
  handle = lens.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "ArrowLeft", shiftKey: true });
  assert.equal(lens.getState().objectDistance, 8);
  handle = lens.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "Home" });
  assert.equal(lens.getState().objectDistance, 5);
  handle = lens.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "End" });
  assert.equal(lens.getState().objectDistance, 45);

  lens.render({ objectDistance: 30 });
  lens.destroy();
  assert.equal(container.children.length, 0);
  assert.equal(totalListeners(lens.element), 0);
  assert.equal(document.listenerCount(), 0);
});

test("S3-06a concave mirror real, virtual, and focus states with ray geometry and ruler", async () => {
  const { makeNode, allText } = createFakeDom();
  const { mountConcaveMirror } = await import("../instruments/optics/instruments.js");

  const container = makeNode("div");
  const mirror = mountConcaveMirror(container, { focalLength: -15, objectDistance: 30, objectHeight: 4, showRays: true });
  let state = mirror.getState();
  let txt = allText(mirror.element);
  assert.equal(state.focalLength, -15);
  assert.equal(state.u, -30);
  closeTo(state.v, -30);
  closeTo(state.m, -1);
  assert.equal(state.atFocus, false);
  assert.match(txt, /u = -30 cm/);
  assert.match(txt, /v = -30\.00 cm/);
  assert.match(txt, /m = -1\.00/);
  assert.match(txt, /real, inverted/);
  assert.match(txt, /IMAGE \(real, inverted\)/);

  // Real inverted image below axis at x = 640 + (-30)*6 = 460, tip at 264 + 40 = 304.
  const realImageLine = mirror.element.querySelector(".optics-image-arrow").querySelector("line");
  assert.equal(attrNum(realImageLine, "x1"), 460);
  closeTo(attrNum(realImageLine, "y2"), 304);
  assert.equal(realImageLine.getAttribute("stroke-dasharray"), null, "real image arrow must be solid");

  // Pole P at 640, F at 550, C at 460, signed ruler -40..+40 centered at P.
  const pLabel = mirror.element.querySelectorAll("text").find((node) => node.textContent === "P");
  assert.ok(pLabel);
  assert.equal(attrNum(pLabel, "x"), 624, "P label sits clear left of the concave mirror surface");
  const markerGroups = mirror.element.querySelectorAll(".optics-focal-marker");
  const markerInfo = markerGroups.map((g) => ({
    label: g.querySelectorAll("text")[0]?.textContent,
    lineX: attrNum(g.querySelector("line"), "x1")
  }));
  assert.ok(markerInfo.some((m) => m.label === "F" && m.lineX === 550), "F marker at 640 - 15*6 = 550");
  assert.ok(markerInfo.some((m) => m.label === "C" && m.lineX === 460), "C marker at 640 - 30*6 = 460");
  const rulerTexts = mirror.element.querySelector(".optics-ruler").querySelectorAll("text");
  const zeroTick = rulerTexts.find((t) => t.textContent === "0");
  assert.ok(zeroTick, "ruler must show 0 at pole P");
  assert.equal(attrNum(zeroTick, "x"), 640);
  assert.ok(rulerTexts.some((t) => t.textContent === "-40" && attrNum(t, "x") === 400));
  assert.ok(rulerTexts.some((t) => t.textContent === "40" && attrNum(t, "x") === 880));

  // Two real reflected rays pass through the image tip (460, 304).
  const amberLines = linesWithStroke(mirror.element, "var(--accent-amber)");
  const parallelIncident = amberLines.find((l) => attrNum(l, "y1") === 224 && attrNum(l, "y2") === 224 && attrNum(l, "x2") === 640);
  assert.ok(parallelIncident, "parallel ray must reach the mirror plane");
  const reflectedThroughFocus = amberLines.find((l) => attrNum(l, "x1") === 640 && attrNum(l, "y1") === 224 && attrNum(l, "x2") < 460 && attrNum(l, "y2") > 304);
  assert.ok(reflectedThroughFocus, "parallel ray must reflect down-left through F toward the real image tip (460, 304)");
  closeTo((attrNum(reflectedThroughFocus, "y2") - 224) / (attrNum(reflectedThroughFocus, "x2") - 640), -4 / 9, 1e-6, "reflected ray slope must aim at F (550, 264)");
  const primaryLines = linesWithStroke(mirror.element, "var(--accent-primary)");
  const poleRayIncoming = primaryLines.find((l) => attrNum(l, "x1") === 460 && attrNum(l, "y1") === 224 && attrNum(l, "x2") === 640 && attrNum(l, "y2") === 264);
  const poleRayReflected = primaryLines.find((l) => attrNum(l, "x1") === 640 && attrNum(l, "y1") === 264 && attrNum(l, "x2") < 640);
  assert.ok(poleRayIncoming && poleRayReflected, "ray hitting pole P must reflect symmetrically about axis");
  assert.equal(mirror.element.querySelectorAll(".optics-image-arrow").length, 1);
  assert.equal(dashedLines(mirror.element).filter((l) => l.getAttribute("stroke") === "var(--accent-amber)").length, 0, "real image has no dashed virtual extensions");

  // Virtual magnified case: u = -10, f = -15 -> v = +30, m = +3.
  mirror.render({ objectDistance: 10 });
  state = mirror.getState();
  txt = allText(mirror.element);
  assert.equal(state.u, -10);
  closeTo(state.v, 30);
  closeTo(state.m, 3);
  assert.match(txt, /v = 30\.00 cm/);
  assert.match(txt, /m = 3\.00/);
  assert.match(txt, /virtual, erect, magnified/);
  assert.match(txt, /IMAGE \(virtual, erect\)/);
  const virtualArrow = mirror.element.querySelector(".optics-image-arrow").querySelector("line");
  assert.equal(attrNum(virtualArrow, "x1"), 820, "virtual image behind mirror at 640 + 30*6 = 820");
  closeTo(attrNum(virtualArrow, "y2"), 264 - 3 * 40, 0.05);
  assert.equal(virtualArrow.getAttribute("stroke-dasharray"), "5 4", "virtual image arrow must be dashed");

  // Two dashed virtual extensions converge on the virtual tip (820, 144).
  const amberExt = dashedLines(mirror.element).find((l) => l.getAttribute("stroke") === "var(--accent-amber)");
  const primaryExt = dashedLines(mirror.element).find((l) => l.getAttribute("stroke") === "var(--accent-primary)");
  assert.ok(amberExt && primaryExt, "virtual concave mirror image needs two dashed ray extensions");
  closeTo(attrNum(amberExt, "x2"), 820);
  closeTo(attrNum(amberExt, "y2"), 144);
  closeTo(attrNum(primaryExt, "x2"), 820);
  closeTo(attrNum(primaryExt, "y2"), 144);

  // Object at focus: v -> infinity, no image arrow, explicit banner.
  mirror.render({ objectDistance: 15 });
  state = mirror.getState();
  txt = allText(mirror.element);
  assert.equal(state.u, -15);
  assert.equal(state.v, null);
  assert.equal(state.atFocus, true);
  assert.match(txt, /v = ∞/);
  assert.match(txt, /object at focus/);
  assert.doesNotMatch(txt, /IMAGE \(/);
  assert.equal(mirror.element.querySelectorAll(".optics-image-arrow").length, 0, "no image arrow at focus");

  // Focal length is forced negative and clamped to -40..-1; object distance clamps 5..55.
  mirror.render({ focalLength: 25 });
  assert.equal(mirror.getState().focalLength, -25);
  mirror.render({ focalLength: 100 });
  assert.equal(mirror.getState().focalLength, -40);
  mirror.render({ objectDistance: 999 });
  assert.equal(mirror.getState().objectDistance, 55);
  mirror.render({ objectDistance: -5 });
  assert.equal(mirror.getState().objectDistance, 5);
  mirror.destroy();
});

test("S3-06a concave mirror drag/keyboard controls", async () => {
  const { makeNode, totalListeners } = createFakeDom();
  const { mountConcaveMirror } = await import("../instruments/optics/instruments.js");
  const container = makeNode("div");
  const mirror = mountConcaveMirror(container, { focalLength: -15, objectDistance: 30 });
  document.dispatch("pointermove", { clientX: 580, clientY: 200, pointerId: 1 });
  assert.equal(mirror.getState().objectDistance, 30, "hover must not move object");

  let handle = mirror.element.querySelector("[data-interactive-handle]");
  handle.dispatch("pointerdown", { clientX: 460, clientY: 200, button: 0, pointerId: 1 });
  document.dispatch("pointermove", { clientX: 580, clientY: 230, pointerId: 1 });
  assert.ok(Math.abs(mirror.getState().objectDistance - 10) < 1e-9);
  document.dispatch("pointerup", { pointerId: 1 });
  assert.equal(document.listenerCount(), 0);

  handle = mirror.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "ArrowRight" });
  assert.equal(mirror.getState().objectDistance, 10.5);
  handle = mirror.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "ArrowLeft", shiftKey: true });
  assert.equal(mirror.getState().objectDistance, 5.5);
  handle = mirror.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "End" });
  assert.equal(mirror.getState().objectDistance, 55);
  handle = mirror.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "Home" });
  assert.equal(mirror.getState().objectDistance, 5);

  mirror.destroy();
  assert.equal(container.children.length, 0);
  assert.equal(totalListeners(mirror.element), 0);
  assert.equal(document.listenerCount(), 0);
});

test("S3-06a convex mirror physics, diverging dashed extensions, and markers", async () => {
  const { makeNode, allText } = createFakeDom();
  const { mountConvexMirror } = await import("../instruments/optics/instruments.js");
  const container = makeNode("div");
  const mirror = mountConvexMirror(container, { focalLength: 15, objectDistance: 30, objectHeight: 4, showRays: true });
  const state = mirror.getState();
  const txt = allText(mirror.element);
  assert.equal(state.focalLength, 15);
  assert.equal(state.u, -30);
  closeTo(state.v, 10);
  closeTo(state.m, 1 / 3);
  assert.equal(state.atFocus, false);
  assert.match(txt, /u = -30 cm/);
  assert.match(txt, /v = 10\.00 cm/);
  assert.match(txt, /m = 0\.33/);
  assert.match(txt, /virtual, erect, diminished/);
  assert.match(txt, /IMAGE \(virtual, erect\)/);

  // Pole P at 480, virtual image behind mirror at x = 480 + 10*6 = 540.
  const pLabel = mirror.element.querySelectorAll("text").find((node) => node.textContent === "P");
  assert.ok(pLabel);
  assert.equal(attrNum(pLabel, "x"), 480);
  const imageArrow = mirror.element.querySelector(".optics-image-arrow").querySelector("line");
  assert.equal(attrNum(imageArrow, "x1"), 540);
  closeTo(attrNum(imageArrow, "y2"), 264 - 40 / 3, 0.05);
  assert.equal(imageArrow.getAttribute("stroke-dasharray"), "5 4");

  // F and C lie right of the pole: 570 and 660.
  const markers = mirror.element.querySelectorAll(".optics-focal-marker").map((g) => ({
    label: g.querySelectorAll("text")[0]?.textContent,
    lineX: attrNum(g.querySelector("line"), "x1")
  }));
  assert.ok(markers.some((m) => m.label === "F" && m.lineX === 570), "F marker right of pole at 480 + 15*6 = 570");
  assert.ok(markers.some((m) => m.label === "C" && m.lineX === 660), "C marker right of pole at 480 + 30*6 = 660");

  // Ruler centered at pole 480 with signed -40..+40 ticks.
  const rulerTexts = mirror.element.querySelector(".optics-ruler").querySelectorAll("text");
  assert.ok(rulerTexts.some((t) => t.textContent === "0" && attrNum(t, "x") === 480));
  assert.ok(rulerTexts.some((t) => t.textContent === "-40" && attrNum(t, "x") === 240));
  assert.ok(rulerTexts.some((t) => t.textContent === "40" && attrNum(t, "x") === 720));

  // Diverging rays: parallel incident reflects up-left as if from F (570, 264);
  // pole ray reflects left-down symmetric about the axis.
  const amberLines = linesWithStroke(mirror.element, "var(--accent-amber)");
  const parallelIncoming = amberLines.find((l) => attrNum(l, "x1") === 300 && attrNum(l, "y1") === 224 && attrNum(l, "x2") === 480 && attrNum(l, "y2") === 224);
  assert.ok(parallelIncoming);
  const diverging = amberLines.find((l) => attrNum(l, "x1") === 480 && attrNum(l, "y1") === 224 && l.getAttribute("stroke-dasharray") === null);
  assert.ok(diverging);
  assert.ok(attrNum(diverging, "x2") < 480 && attrNum(diverging, "y2") < 224, "reflected ray travels left and upward");
  const primaryLines = linesWithStroke(mirror.element, "var(--accent-primary)");
  assert.ok(primaryLines.find((l) => attrNum(l, "x1") === 300 && attrNum(l, "y1") === 224 && attrNum(l, "x2") === 480 && attrNum(l, "y2") === 264));
  const poleReflected = primaryLines.find((l) => attrNum(l, "x1") === 480 && attrNum(l, "y1") === 264 && l.getAttribute("stroke-dasharray") === null);
  assert.ok(poleReflected && attrNum(poleReflected, "x2") < 480 && attrNum(poleReflected, "y2") > 264, "pole reflection travels left and downward");

  // Dashed extensions from both rays converge on virtual image tip (540, 264 - 40/3).
  const amberExt = dashedLines(mirror.element).find((l) => l.getAttribute("stroke") === "var(--accent-amber)");
  const primaryExt = dashedLines(mirror.element).find((l) => l.getAttribute("stroke") === "var(--accent-primary)");
  assert.ok(amberExt && primaryExt, "convex mirror must draw two dashed virtual extensions");
  for (const ext of [amberExt, primaryExt]) {
    closeTo(attrNum(ext, "x2"), 540, 1e-3);
    closeTo(attrNum(ext, "y2"), 264 - 40 / 3, 0.05);
  }

  // Focal length forced positive and clamped 1..40; object distance clamps 5..45.
  mirror.render({ focalLength: -5 });
  assert.equal(mirror.getState().focalLength, 5);
  mirror.render({ focalLength: 999 });
  assert.equal(mirror.getState().focalLength, 40);
  mirror.render({ focalLength: 0 });
  assert.equal(mirror.getState().focalLength, 1);
  mirror.render({ objectDistance: 999 });
  assert.equal(mirror.getState().objectDistance, 45);
  mirror.render({ objectDistance: -3 });
  assert.equal(mirror.getState().objectDistance, 5);
  assert.equal(mirror.getState().atFocus, false);
  mirror.destroy();
});

test("S3-06a convex mirror drag/keyboard controls", async () => {
  const { makeNode, totalListeners } = createFakeDom();
  const { mountConvexMirror } = await import("../instruments/optics/instruments.js");
  const container = makeNode("div");
  const mirror = mountConvexMirror(container, { focalLength: 15, objectDistance: 30 });
  document.dispatch("pointermove", { clientX: 360, clientY: 200, pointerId: 1 });
  assert.equal(mirror.getState().objectDistance, 30, "hover must not move object");

  let handle = mirror.element.querySelector("[data-interactive-handle]");
  handle.dispatch("pointerdown", { clientX: 300, clientY: 200, button: 0, pointerId: 1 });
  document.dispatch("pointermove", { clientX: 360, clientY: 260, pointerId: 1 });
  assert.ok(Math.abs(mirror.getState().objectDistance - 20) < 1e-9);
  document.dispatch("pointerup", { pointerId: 1 });
  assert.equal(document.listenerCount(), 0);

  handle = mirror.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "ArrowLeft" });
  assert.equal(mirror.getState().objectDistance, 19.5);
  handle = mirror.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "ArrowRight", shiftKey: true });
  assert.equal(mirror.getState().objectDistance, 22);
  handle = mirror.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "End" });
  assert.equal(mirror.getState().objectDistance, 45);
  handle = mirror.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "Home" });
  assert.equal(mirror.getState().objectDistance, 5);

  mirror.destroy();
  assert.equal(container.children.length, 0);
  assert.equal(totalListeners(mirror.element), 0);
  assert.equal(document.listenerCount(), 0);
});

test("S3-06a optical pin parallax ghost, alignment badge, image pin, drag and keyboard", async () => {
  const { makeNode, allText, totalListeners } = createFakeDom();
  const { mountOpticalPin } = await import("../instruments/optics/instruments.js");
  const container = makeNode("div");
  const pin = mountOpticalPin(container, { positionCm: -25, heightCm: 8, isImagePin: false, parallaxOffsetPx: 0 });
  let state = pin.getState();
  let txt = allText(pin.element);
  assert.equal(state.positionCm, -25);
  assert.equal(state.heightCm, 8);
  assert.equal(state.isImagePin, false);
  assert.equal(state.parallaxOffsetPx, 0);
  assert.match(txt, /OBJECT PIN/);
  assert.match(txt, /NO PARALLAX/);
  assert.match(txt, /x = -25\.0 cm/);
  assert.equal(pin.element.querySelectorAll(".optics-pin-ghost").length, 0, "aligned pin must have no ghost needles");

  // Pin post sits at x = 480 + (-25)*6 = 330; ruler 0 at 480.
  const pinGroup = pin.element.querySelector("[data-interactive-handle]");
  const pinPost = pinGroup.querySelectorAll("line").find((l) => attrNum(l, "x1") === 330 && attrNum(l, "x2") === 330);
  assert.ok(pinPost, "pin needle/carriage must align at x = 330");
  const rulerTexts = pin.element.querySelector(".optics-ruler").querySelectorAll("text");
  assert.ok(rulerTexts.some((t) => t.textContent === "0" && attrNum(t, "x") === 480));
  assert.ok(rulerTexts.some((t) => t.textContent === "-40" && attrNum(t, "x") === 240));
  assert.ok(rulerTexts.some((t) => t.textContent === "40" && attrNum(t, "x") === 720));

  // Parallax ghost needles.
  pin.render({ parallaxOffsetPx: 8 });
  txt = allText(pin.element);
  assert.match(txt, /PARALLAX \+8\.0 px/);
  assert.doesNotMatch(txt, /NO PARALLAX/);
  let ghosts = pin.element.querySelectorAll(".optics-pin-ghost");
  assert.equal(ghosts.length, 2, "parallax must render dashed double ghost");
  const ghostXs = ghosts.map((g) => attrNum(g.querySelector("line"), "x1")).sort((a, b) => a - b);
  assert.equal(ghostXs[0], 330 - 16, "left ghost offset by clamp(4 + 8*1.5, 10, 44) = 16");
  assert.equal(ghostXs[1], 330 + 16);

  pin.render({ parallaxOffsetPx: -6 });
  txt = allText(pin.element);
  assert.match(txt, /PARALLAX -6\.0 px/);
  assert.equal(pin.element.querySelectorAll(".optics-pin-ghost").length, 2);

  // Image pin + height change + clearing parallax.
  pin.render({ parallaxOffsetPx: 0, isImagePin: true, heightCm: 12 });
  txt = allText(pin.element);
  assert.match(txt, /NO PARALLAX/);
  assert.match(txt, /IMAGE PIN/);
  assert.equal(pin.element.querySelectorAll(".optics-pin-ghost").length, 0);
  const imagePinLabel = pin.element.querySelectorAll("text").find((node) => node.textContent === "IMAGE PIN");
  assert.ok(imagePinLabel);
  // tipY = 446 - 12*12 = 302; label baseline = max(tipY - 12, 136) = 290.
  assert.equal(attrNum(imagePinLabel, "y"), 290);
  assert.ok(attrNum(imagePinLabel, "y") < 302, "taller pin raises the needle tip and its label");

  // Clamping and NaN guards.
  pin.render({ positionCm: 999 });
  assert.equal(pin.getState().positionCm, 40);
  pin.render({ positionCm: -999 });
  assert.equal(pin.getState().positionCm, -40);
  pin.render({ heightCm: 99 });
  assert.equal(pin.getState().heightCm, 20);
  pin.render({ parallaxOffsetPx: Number.NaN });
  assert.equal(pin.getState().parallaxOffsetPx, 0);

  // Return to default for interaction tests.
  pin.render({ positionCm: -25, heightCm: 8, isImagePin: false, parallaxOffsetPx: 0 });
  document.dispatch("pointermove", { clientX: 570, clientY: 200, pointerId: 1 });
  assert.equal(pin.getState().positionCm, -25, "hover must not drag the pin");

  let handle = pin.element.querySelector("[data-interactive-handle]");
  handle.dispatch("pointerdown", { clientX: 330, clientY: 460, button: 0, pointerId: 1 });
  document.dispatch("pointermove", { clientX: 570, clientY: 440, pointerId: 1 });
  assert.ok(Math.abs(pin.getState().positionCm - 15) < 1e-9, `drag should place pin at +15 cm, got ${pin.getState().positionCm}`);
  document.dispatch("pointerup", { pointerId: 1 });
  assert.equal(document.listenerCount(), 0);

  handle = pin.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "ArrowRight" });
  assert.equal(pin.getState().positionCm, 15.5);
  handle = pin.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "ArrowRight", shiftKey: true });
  assert.equal(pin.getState().positionCm, 20.5);
  handle = pin.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "Home" });
  assert.equal(pin.getState().positionCm, -40);
  handle = pin.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "End" });
  assert.equal(pin.getState().positionCm, 40);

  pin.render({ positionCm: -25 });
  pin.destroy();
  assert.equal(container.children.length, 0);
  assert.equal(totalListeners(pin.element), 0);
  assert.equal(document.listenerCount(), 0);
});

test("S3-06a screen focus sharp/blur, inversion, brightness, drag and keyboard", async () => {
  const { makeNode, allText, totalListeners } = createFakeDom();
  const { mountScreen } = await import("../instruments/optics/instruments.js");
  const container = makeNode("div");
  const screen = mountScreen(container, { positionCm: 30, focusSharpness: 1, imageHeightCm: 4, inverted: true, brightness: 0.9 });
  let state = screen.getState();
  let txt = allText(screen.element);
  assert.equal(state.positionCm, 30);
  assert.equal(state.focusSharpness, 1);
  assert.equal(state.imageHeightCm, 4);
  assert.equal(state.inverted, true);
  assert.equal(state.brightness, 0.9);
  assert.match(txt, /SHARP IMAGE/);
  assert.match(txt, /POSITION = 30\.0 cm/);
  assert.match(txt, /INVERTED/);
  assert.match(txt, /BRIGHTNESS = 0\.90/);
  assert.match(txt, /x = 30\.0 cm/);

  // Grounded carriage sits on the wood rail and the screen is centered at x = 480 + 30*6 = 660.
  const screenHandle = screen.element.querySelector("[data-interactive-handle]");
  const carriage = screenHandle.querySelectorAll("rect").find((r) => attrNum(r, "y") === 450);
  assert.ok(carriage, "screen carriage must sit on the wood rail at y = 446..490");
  const crispArrows = screen.element.querySelectorAll(".optics-projected-arrow");
  assert.equal(crispArrows.length, 1, "sharp image draws one crisp arrow");
  const crispLine = crispArrows[0].querySelector("line");
  assert.equal(attrNum(crispLine, "x1"), 660);
  assert.equal(attrNum(crispLine, "y1") < attrNum(crispLine, "y2"), true, "inverted image arrow points downward");
  const crispOpacity = Number(crispArrows[0].getAttribute("opacity"));
  closeTo(crispOpacity, 0.2 + 0.8 * 0.9, 1e-6);
  const crispHeight = Math.abs(attrNum(crispLine, "y2") - attrNum(crispLine, "y1"));
  closeTo(crispHeight, 4 * 14, 1e-6);
  closeTo((attrNum(crispLine, "y1") + attrNum(crispLine, "y2")) / 2, 264, 1e-6, "screen projection must stay centered on the principal axis");

  // Blurred state: multiple smeared ghost arrows, fault label, geometry differs from crisp.
  screen.render({ focusSharpness: 0.3 });
  txt = allText(screen.element);
  assert.match(txt, /BLURRED — ADJUST POSITION/);
  assert.doesNotMatch(txt, /SHARP IMAGE/);
  const blurArrows = screen.element.querySelectorAll(".optics-projected-arrow");
  assert.equal(blurArrows.length, 5, "blur renders five displaced ghost arrows");
  const blurXs = blurArrows.map((g) => attrNum(g.querySelector("line"), "x1"));
  assert.ok(new Set(blurXs).size > 1, "blurred copies must spread horizontally");
  assert.ok(Math.min(...blurXs) < 660 && Math.max(...blurXs) > 660);

  // Threshold at 0.9 exactly.
  screen.render({ focusSharpness: 0.9 });
  assert.match(allText(screen.element), /SHARP IMAGE/);
  screen.render({ focusSharpness: 0.89 });
  assert.match(allText(screen.element), /BLURRED — ADJUST POSITION/);

  // Erect image flips the projected arrow upward.
  screen.render({ focusSharpness: 1, inverted: false, imageHeightCm: 8, brightness: 0.2 });
  txt = allText(screen.element);
  assert.match(txt, /ERECT/);
  const erectLine = screen.element.querySelector(".optics-projected-arrow").querySelector("line");
  assert.ok(attrNum(erectLine, "y1") > attrNum(erectLine, "y2"), "erect image arrow points upward");
  closeTo(Math.abs(attrNum(erectLine, "y2") - attrNum(erectLine, "y1")), 8 * 14, 1e-6);
  const dimOpacity = Number(screen.element.querySelector(".optics-projected-arrow").getAttribute("opacity"));
  closeTo(dimOpacity, 0.2 + 0.8 * 0.2, 1e-6);
  assert.ok(dimOpacity < crispOpacity, "lower brightness dims the projected arrow");

  screen.render({ inverted: true, imageHeightCm: 4, brightness: 0.9 });
  const brightOpacity = Number(screen.element.querySelector(".optics-projected-arrow").getAttribute("opacity"));
  assert.ok(Math.abs(brightOpacity - crispOpacity) < 1e-9);

  // Clamping and finite guards.
  screen.render({ positionCm: 999, focusSharpness: 5, imageHeightCm: 99, brightness: 9 });
  state = screen.getState();
  assert.equal(state.positionCm, 40);
  assert.equal(state.focusSharpness, 1);
  assert.equal(state.imageHeightCm, 10);
  assert.equal(state.brightness, 1);
  screen.render({ positionCm: -999, focusSharpness: -2, imageHeightCm: -1, brightness: -2 });
  state = screen.getState();
  assert.equal(state.positionCm, -40);
  assert.equal(state.focusSharpness, 0);
  assert.equal(state.imageHeightCm, 1);
  assert.equal(state.brightness, 0);
  assert.match(allText(screen.element), /BLURRED — ADJUST POSITION/);

  // Interaction: hover guard, drag to -10 cm, keyboard steps.
  screen.render({ positionCm: 30, focusSharpness: 1, imageHeightCm: 4, brightness: 0.9 });
  document.dispatch("pointermove", { clientX: 420, clientY: 300, pointerId: 1 });
  assert.equal(screen.getState().positionCm, 30, "hover must not move screen");

  let handle = screen.element.querySelector("[data-interactive-handle]");
  handle.dispatch("pointerdown", { clientX: 660, clientY: 300, button: 0, pointerId: 1 });
  document.dispatch("pointermove", { clientX: 420, clientY: 260, pointerId: 1 });
  assert.ok(Math.abs(screen.getState().positionCm - (-10)) < 1e-9, `drag should place screen at -10 cm, got ${screen.getState().positionCm}`);
  document.dispatch("pointerup", { pointerId: 1 });
  assert.equal(document.listenerCount(), 0);

  handle = screen.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "ArrowRight" });
  assert.equal(screen.getState().positionCm, -9.5);
  handle = screen.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "ArrowLeft", shiftKey: true });
  assert.equal(screen.getState().positionCm, -14.5);
  handle = screen.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "End" });
  assert.equal(screen.getState().positionCm, 40);
  handle = screen.element.querySelector("[data-interactive-handle]");
  handle.dispatch("keydown", { key: "Home" });
  assert.equal(screen.getState().positionCm, -40);

  screen.render({ positionCm: 30 });
  screen.destroy();
  assert.equal(container.children.length, 0);
  assert.equal(totalListeners(screen.element), 0);
  assert.equal(document.listenerCount(), 0);
});

test("S3-06a rays toggle, partial render preservation, and defensive state copies", async () => {
  const { makeNode, allText } = createFakeDom();
  const mod = await import("../instruments/optics/instruments.js");
  for (const [name, init, amberCheck] of [
    ["mountConcaveLens", { focalLength: -15, objectDistance: 30, objectHeight: 4, showRays: true }, true],
    ["mountConcaveMirror", { focalLength: -15, objectDistance: 30, objectHeight: 4, showRays: true }, true],
    ["mountConvexMirror", { focalLength: 15, objectDistance: 30, objectHeight: 4, showRays: true }, true]
  ]) {
    const container = makeNode("div");
    const inst = mod[name](container, init);
    const initial = inst.getState();
    const before = linesWithStroke(inst.element, "var(--accent-amber)").length;
    if (amberCheck) assert.ok(before > 0, `${name} should draw amber ray segments by default`);

    inst.render({ showRays: false });
    const after = inst.getState();
    assert.equal(after.showRays, false);
    assert.equal(after.focalLength, initial.focalLength, `${name} partial render must preserve focalLength`);
    assert.equal(after.objectDistance, initial.objectDistance, `${name} partial render must preserve objectDistance`);
    assert.equal(after.objectHeight, initial.objectHeight, `${name} partial render must preserve objectHeight`);
    assert.equal(linesWithStroke(inst.element, "var(--accent-amber)").length, 0, `${name} should hide amber rays when showRays=false`);
    assert.match(allText(inst.element), /IMAGE \(/, `${name} must keep rendering the image when rays are hidden`);

    // getState() returns a defensive copy.
    const copy = inst.getState();
    copy.objectDistance = 999;
    copy.focalLength = 999;
    assert.notEqual(inst.getState().objectDistance, 999, `${name} getState() must not expose mutable state`);
    assert.notEqual(inst.getState().focalLength, 999);
    inst.destroy();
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

test("S3-06b GlassPrism, GlassSlab, and SlitDiffractionRig physics, handles, Canvas spy, and destroy()", async () => {
  const { makeNode, allText, totalListeners } = createFakeDom();
  let roDisconnects = 0;
  let rafCancels = 0;
  const badColors = [];
  let drawnOps = 0;

  globalThis.ResizeObserver = class {
    observe() {}
    disconnect() { roDisconnects += 1; }
  };
  globalThis.requestAnimationFrame = () => 77;
  globalThis.cancelAnimationFrame = () => { rafCancels += 1; };
  globalThis.window = { devicePixelRatio: 2 };

  const origCreateEl = globalThis.document.createElement;
  globalThis.document.createElement = (tag) => {
    const node = origCreateEl(tag);
    if (String(tag).toLowerCase() === "canvas") {
      node.clientWidth = 960;
      node.clientHeight = 560;
      const ctx = {
        lineWidth: 1,
        globalAlpha: 1,
        setTransform() {}, clearRect() {}, save() {}, restore() {},
        translate() {}, scale() {}, beginPath() {}, rect() {}, clip() {},
        moveTo() { drawnOps += 1; }, lineTo() { drawnOps += 1; },
        fillRect() { drawnOps += 1; }, stroke() { drawnOps += 1; }
      };
      let _fs = "", _ss = "";
      const isBadColor = (v) => {
        const s = String(v || "");
        return /var\(--/i.test(s) || /#[0-9a-f]{3,8}/i.test(s) || /rgba\(/i.test(s);
      };
      Object.defineProperty(ctx, "fillStyle", {
        get: () => _fs,
        set: (v) => { if (isBadColor(v)) badColors.push(`fill:${v}`); _fs = String(v); }
      });
      Object.defineProperty(ctx, "strokeStyle", {
        get: () => _ss,
        set: (v) => { if (isBadColor(v)) badColors.push(`stroke:${v}`); _ss = String(v); }
      });
      node.getContext = () => ctx;
    }
    return node;
  };

  try {
    const mod = await import("../instruments/optics/instruments.js");

    // 1. GlassPrism exact deviation, deltaMin, dispersion, TIR, handle
    const pMin = mod.computePrismAngles({ prismAngleDeg: 60, refractiveIndex: 1.5, angleIncidenceDeg: 45 });
    assert.ok(Math.abs(pMin.deltaMinDeg - 37.18) < 0.05, `deltaMinDeg=${pMin.deltaMinDeg}`);
    assert.ok(Math.abs(pMin.deviationDeg - (45 + pMin.emergentDeg - 60)) < 1e-9);
    const pTir = mod.computePrismAngles({ prismAngleDeg: 60, refractiveIndex: 1.5, angleIncidenceDeg: 15 });
    assert.equal(pTir.tir, true);

    const cp = makeNode("div");
    const prism = mod.mountGlassPrism(cp, { prismAngleDeg: 60, refractiveIndex: 1.5, angleIncidenceDeg: 45, dispersion: true });
    assert.equal(prism.element.querySelector("svg").getAttribute("viewBox"), "0 0 960 560");
    assert.equal(prism.element.querySelectorAll(".spectral-ray").length, 5);
    prism.element.querySelector("[data-interactive-handle]").dispatch("keydown", { key: "ArrowRight" });
    assert.equal(prism.getState().angleIncidenceDeg, 46);
    prism.render({ angleIncidenceDeg: 15, dispersion: false });
    assert.match(allText(prism.element), /TOTAL INTERNAL REFLECTION/);
    // Verify TIR ray reflects strictly across nRight (opposite side of normal, theta_r === theta_i, pointing downward)
    const tirGroup = prism.element.querySelector(".tir-ray");
    assert.ok(tirGroup, "TIR reflected ray group must exist");
    const tirLine = tirGroup.querySelector("line");
    assert.ok(tirLine, "TIR reflected ray line must exist");
    const rx1 = Number(tirLine.getAttribute("x1"));
    const ry1 = Number(tirLine.getAttribute("y1"));
    const rx2 = Number(tirLine.getAttribute("x2"));
    const ry2 = Number(tirLine.getAttribute("y2"));
    const rLen = Math.hypot(rx2 - rx1, ry2 - ry1) || 1;
    const refUnit = { x: (rx2 - rx1) / rLen, y: (ry2 - ry1) / rLen };
    // Right face outward normal for A=60 deg equilateral prism is (+cos30, -sin30); inward is (-cos30, +sin30)
    const inRight = { x: -Math.cos(Math.PI / 6), y: Math.sin(Math.PI / 6) };
    const cosThetaR = refUnit.x * inRight.x + refUnit.y * inRight.y;
    const thetaRDeg = (Math.acos(Math.max(-1, Math.min(1, cosThetaR))) * 180) / Math.PI;
    assert.ok(Math.abs(thetaRDeg - pTir.r2Deg) < 0.5, `TIR theta_r (${thetaRDeg.toFixed(2)}°) must equal r2 (${pTir.r2Deg.toFixed(2)}°)`);
    assert.ok(ry2 > ry1 + 20, `TIR reflected ray must point downward toward prism base (ry1=${ry1}, ry2=${ry2})`);
    // Check cross product sign with inward normal: reflected ray must lie on opposite side from incoming internal ray
    const inLeft = { x: Math.cos(Math.PI / 6), y: Math.sin(Math.PI / 6) };
    const r1r = (pTir.r1Deg * Math.PI) / 180;
    const incDir = { x: inLeft.x * Math.cos(-r1r) - inLeft.y * Math.sin(-r1r), y: inLeft.x * Math.sin(-r1r) + inLeft.y * Math.cos(-r1r) };
    const crossIn = (-incDir.x) * inRight.y - (-incDir.y) * inRight.x;
    const crossRef = refUnit.x * inRight.y - refUnit.y * inRight.x;
    assert.ok(crossIn * crossRef < 0, `TIR reflected ray must be on opposite side of normal (crossIn=${crossIn.toFixed(3)}, crossRef=${crossRef.toFixed(3)})`);
    prism.destroy();
    assert.equal(totalListeners(prism.element), 0);

    // 2. GlassSlab exact lateral shift & parallel emergent ray
    const slabM = mod.computeGlassSlabMetrics({ thicknessCm: 6, refractiveIndex: 1.5, angleIncidenceDeg: 40 });
    assert.equal(slabM.emergentDeg, 40);
    assert.ok(Math.abs(slabM.lateralShiftCm - 1.678) < 0.01, `d=${slabM.lateralShiftCm}`);

    const cs = makeNode("div");
    const slab = mod.mountGlassSlab(cs, { thicknessCm: 6, refractiveIndex: 1.5, angleIncidenceDeg: 40 });
    assert.equal(slab.element.querySelector("svg").getAttribute("viewBox"), "0 0 960 560");
    assert.ok(slab.element.querySelector(".incident-continuation"));
    assert.ok(slab.element.querySelector(".lateral-shift-bracket"));
    slab.element.querySelector("[data-interactive-handle]").dispatch("keydown", { key: "ArrowRight" });
    assert.equal(slab.getState().angleIncidenceDeg, 41);
    slab.destroy();
    assert.equal(totalListeners(slab.element), 0);

    // 3. SlitDiffractionRig exact central max width, HiDPI Canvas spy, destroy cleanup
    const slitM = mod.computeSingleSlitMetrics({ slitWidthMm: 0.2, wavelengthNm: 633, screenDistanceM: 1.0 });
    assert.ok(Math.abs(slitM.centralMaxWidthMm - 6.33) < 1e-6, `w=${slitM.centralMaxWidthMm}`);

    const cd = makeNode("div");
    const diff = mod.mountSlitDiffractionRig(cd, { slitWidthMm: 0.2, wavelengthNm: 633, screenDistanceM: 1.0 });
    assert.equal(diff.element.querySelector("svg").getAttribute("viewBox"), "0 0 960 560");
    assert.ok(drawnOps > 100, "diffraction canvas must draw fringe bands and intensity curve");
    assert.deepEqual(badColors, [], "Canvas must never receive raw var(--...) strings");
    diff.element.querySelector("[data-interactive-handle]").dispatch("keydown", { key: "ArrowUp" });
    assert.ok(Math.abs(diff.getState().slitWidthMm - 0.25) < 1e-9);
    diff.destroy();
    assert.equal(totalListeners(diff.element), 0);
    assert.ok(roDisconnects > 0, "SlitDiffractionRig destroy() must disconnect ResizeObserver");
    assert.ok(rafCancels > 0, "SlitDiffractionRig destroy() must cancel active rAF");
  } finally {
    globalThis.document.createElement = origCreateEl;
  }
});
