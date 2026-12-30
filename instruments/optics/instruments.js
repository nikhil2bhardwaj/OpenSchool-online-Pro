import { group, rect, circle, line, path, text, svgRoot, clamp, lerp, instrumentTitle, formatNumber } from "../instrument_utils.js";
import { calculateLensImageDistance, calculateRefraction, finiteNumber, clampNumber } from "../instrument_math.js";

const MONO = "var(--font-mono)";

function arrowLine(x1, y1, x2, y2, color = "var(--accent-amber)", dashed = false, width = 1.8) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const size = 10;
  const p1 = { x: x2 - size * Math.cos(angle - Math.PI / 6), y: y2 - size * Math.sin(angle - Math.PI / 6) };
  const p2 = { x: x2 - size * Math.cos(angle + Math.PI / 6), y: y2 - size * Math.sin(angle + Math.PI / 6) };
  return group([
    line(x1, y1, x2, y2, { stroke: color, "stroke-width": dashed ? 1.4 : width, "stroke-dasharray": dashed ? "5 4" : null, opacity: dashed ? 0.75 : 1 }),
    path(`M ${x2} ${y2} L ${p1.x} ${p1.y} L ${p2.x} ${p2.y} Z`, { fill: color, opacity: dashed ? 0.75 : 1 })
  ]);
}

function svgPoint(svg, clientX, clientY) {
  if (!svg || typeof svg.getBoundingClientRect !== "function") return null;
  const bounds = svg.getBoundingClientRect();
  if (!bounds || !bounds.width || !bounds.height) return null;
  return {
    x: ((clientX - bounds.left) / bounds.width) * 960,
    y: ((clientY - bounds.top) / bounds.height) * 560
  };
}

function createListenerBag() {
  const entries = [];
  return {
    on(target, type, handler, options) {
      if (!target || typeof target.addEventListener !== "function") return;
      target.addEventListener(type, handler, options);
      entries.push([target, type, handler, options]);
    },
    clear() {
      while (entries.length) {
        const [target, type, handler, options] = entries.pop();
        if (target && typeof target.removeEventListener === "function") {
          target.removeEventListener(type, handler, options);
        }
      }
    }
  };
}

function createDragController() {
  let active = null;
  const doc = typeof document !== "undefined" ? document : null;

  const stop = (e) => {
    if (!active) return;
    const { target, onMove, onEnd, captureEl } = active;
    active = null;
    if (target && typeof target.removeEventListener === "function") {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onEnd);
      target.removeEventListener("pointercancel", onEnd);
    }
    try {
      captureEl?.releasePointerCapture?.(e?.pointerId);
    } catch { /* ignore */ }
  };

  return {
    start({ handle, getSvg, onDrag, event }) {
      stop();
      const startPt = svgPoint(getSvg(), event.clientX, event.clientY);
      const target = doc && typeof doc.addEventListener === "function" ? doc : handle;
      const onMove = (e) => {
        if (!active) return;
        const pt = svgPoint(getSvg(), e.clientX, e.clientY);
        if (!pt || !active.onDrag) return;
        active.onDrag(pt, {
          start: active.startPt || pt,
          deltaX: active.startPt ? pt.x - active.startPt.x : 0,
          deltaY: active.startPt ? pt.y - active.startPt.y : 0,
          event: e
        });
      };
      const onEnd = (e) => stop(e);
      active = { target, onMove, onEnd, onDrag, startPt, captureEl: event.currentTarget || handle };
      if (target && typeof target.addEventListener === "function") {
        target.addEventListener("pointermove", onMove);
        target.addEventListener("pointerup", onEnd);
        target.addEventListener("pointercancel", onEnd);
      }
      try {
        active.captureEl?.setPointerCapture?.(event.pointerId);
      } catch { /* ignore */ }
      if (startPt && onDrag) {
        onDrag(startPt, { start: startPt, deltaX: 0, deltaY: 0, event });
      }
    },
    destroy: stop
  };
}

function bindSliderHandle(bag, drag, handle, getSvg, { onDrag, onKeyStep, step = 1, coarseStep = step * 5 }) {
  if (!handle) return;

  bag.on(handle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault?.();
    drag.start({ handle, getSvg, onDrag, event: e });
  });

  bag.on(handle, "keydown", (e) => {
    if (!onKeyStep) return;
    const amount = e.shiftKey ? coarseStep : step;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault?.();
      onKeyStep(amount);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault?.();
      onKeyStep(-amount);
    } else if (e.key === "Home") {
      e.preventDefault?.();
      onKeyStep("min");
    } else if (e.key === "End") {
      e.preventDefault?.();
      onKeyStep("max");
    }
  });
}

function roundToStep(value, step) {
  if (!step || step <= 0) return value;
  const inv = 1 / step;
  return Math.round(value * inv) / inv;
}

export function mountOpticalBench(container, initialState = {}) {
  let state = { objectDistance: 30, focalLength: 15, ...initialState };
  let manualImageDistance = initialState.imageDistance;
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    if (Object.hasOwn(patch, "imageDistance")) manualImageDistance = patch.imageDistance;
    state = { ...state, ...patch };
    state.objectDistance = clampNumber(state.objectDistance, 5, 45, 30);
    state.focalLength = clampNumber(state.focalLength, 1, 40, 15);
    const lens = calculateLensImageDistance(state.objectDistance, state.focalLength);
    const u = lens.u;
    const calculatedV = lens.v;
    if (Object.hasOwn(patch, "objectDistance") || Object.hasOwn(patch, "focalLength")) {
      manualImageDistance = undefined;
    }
    const imageDistance = manualImageDistance === undefined
      ? (calculatedV === null ? 0 : calculatedV)
      : clampNumber(manualImageDistance, -45, 45, 0);
    const atFocus = calculatedV === null;
    state = { ...state, u, calculatedV, imageDistance, atFocus };

    const root = svgRoot("0 0 960 560", `Optical bench with object distance ${state.objectDistance} centimetres and focal length ${state.focalLength} centimetres`);
    currentSvg = root;
    const poleX = 480;
    const axisY = 250;
    const rulerY = 416;
    const scale = 7;
    const objectX = poleX + u * scale;
    const imageX = poleX + state.imageDistance * scale;
    const clampedImageX = clamp(imageX, 90, 870);
    const objH = 62;
    const objTipY = axisY - objH;
    const mag = state.objectDistance > 0 ? Math.abs(state.imageDistance / state.objectDistance) : 1;
    const imgH = clamp(objH * mag, 16, 98);
    const realImage = state.imageDistance > 0;
    const virtualImage = state.imageDistance < 0;
    const imageTipY = realImage ? axisY + imgH : (virtualImage ? axisY - imgH : axisY);

    const handleG = group({
      "data-interactive-handle": "optical-bench-object",
      tabindex: "0",
      role: "slider",
      "aria-label": "Optical bench object position",
      "aria-valuemin": "5",
      "aria-valuemax": "45",
      "aria-valuenow": state.objectDistance.toFixed(1),
      style: "cursor: ew-resize;"
    }, [
      line(objectX, objTipY, objectX, axisY, { stroke: "var(--accent-positive)", "stroke-width": 4 }),
      path(`M ${objectX - 7} ${objTipY + 8} L ${objectX} ${objTipY} L ${objectX + 7} ${objTipY + 8} Z`, { fill: "var(--accent-positive)" }),
      circle(objectX, objTipY, 6, { fill: "var(--accent-positive)" })
    ]);

    const setDistance = (next) => {
      const clamped = clampNumber(roundToStep(next, 0.5), 5, 45, 30);
      if (Math.abs(clamped - state.objectDistance) < 1e-9) return;
      render({ objectDistance: clamped });
    };

    bindSliderHandle(bag, drag, handleG, () => currentSvg, {
      step: 0.5,
      coarseStep: 2.5,
      onDrag(pt) {
        const d = (poleX - pt.x) / scale;
        setDistance(d);
      },
      onKeyStep(delta) {
        if (delta === "min") setDistance(5);
        else if (delta === "max") setDistance(45);
        else setDistance(state.objectDistance + delta);
      }
    });

    // Principal rays (always converge accurately to imageTipY on real & virtual branches)
    const rays = [];
    if (!atFocus) {
      rays.push(arrowLine(objectX, objTipY, poleX, objTipY, "var(--accent-amber)", false, 1.6));
      if (realImage) {
        rays.push(arrowLine(poleX, objTipY, poleX + state.focalLength * scale, axisY, "var(--accent-amber)", false, 1.6));
        rays.push(arrowLine(poleX + state.focalLength * scale, axisY, clampedImageX, imageTipY, "var(--accent-amber)", false, 1.6));
        rays.push(arrowLine(objectX, objTipY, poleX, axisY, "var(--accent-primary)", false, 1.6));
        rays.push(arrowLine(poleX, axisY, clampedImageX, imageTipY, "var(--accent-primary)", false, 1.6));
      } else if (virtualImage) {
        // Real refracted rays continue right past the lens; dashed extensions meet at virtual tip
        rays.push(arrowLine(poleX, objTipY, poleX + state.focalLength * scale, axisY, "var(--accent-amber)", false, 1.6));
        rays.push(arrowLine(poleX, objTipY, clampedImageX, imageTipY, "var(--accent-amber)", true, 1.5));
        rays.push(arrowLine(objectX, objTipY, poleX, axisY, "var(--accent-primary)", false, 1.6));
        rays.push(arrowLine(poleX, axisY, clampedImageX, imageTipY, "var(--accent-primary)", true, 1.5));
      }
    }

    root.append(
      instrumentTitle("OPTICAL BENCH", "CONVEX LENS • NEW CARTESIAN • LIGHT TRAVELS LEFT → RIGHT"),
      // wooden bench rail
      rect(55, 444, 850, 48, { rx: 10, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      rect(70, 452, 820, 8, { rx: 4, fill: "#a77c58", opacity: 0.45 }),
      // centered P=0 ruler
      line(90, rulerY, 870, rulerY, { stroke: "var(--inst-face)", "stroke-width": 2 }),
      ...Array.from({ length: 9 }, (_, i) => {
        const cm = -40 + i * 10;
        const x = poleX + cm * scale;
        return group([
          line(x, rulerY - 7, x, rulerY + 7, { stroke: "var(--inst-face)", "stroke-width": cm === 0 ? 2.5 : 1.5 }),
          text(String(cm), x, rulerY + 22, { fill: "var(--inst-face)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" })
        ]);
      }),
      // principal axis
      line(70, axisY, 890, axisY, { stroke: "var(--text-secondary)", "stroke-width": 1, "stroke-dasharray": "8 4 2 4" }),
      text("PRINCIPAL AXIS", 815, axisY - 12, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO }),
      // lens & stand
      rect(poleX - 42, 442, 84, 14, { rx: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)" }),
      line(poleX, axisY + 86, poleX, 442, { stroke: "var(--inst-bezel-light)", "stroke-width": 3, opacity: 0.35 }),
      path(`M ${poleX} ${axisY - 82} Q ${poleX - 28} ${axisY} ${poleX} ${axisY + 82} Q ${poleX + 28} ${axisY} ${poleX} ${axisY - 82} Z`, { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      line(poleX, axisY - 92, poleX, axisY + 92, { stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
      text("CONVEX LENS", poleX, axisY - 100, { fill: "var(--text-primary)", "font-size": 12, "font-weight": 600, "text-anchor": "middle" }),
      // focal markers
      ...[-state.focalLength, state.focalLength].map((f, index) => group([
        line(poleX + f * scale, axisY - 10, poleX + f * scale, axisY + 10, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
        text(index ? "F′" : "F", poleX + f * scale, axisY + 28, { fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "text-anchor": "middle" })
      ])),
      circle(poleX, axisY, 4, { fill: "var(--inst-brass)" }),
      text("P", poleX, axisY + 20, { fill: "var(--inst-brass)", "font-size": 12, "text-anchor": "middle" }),
      // object
      handleG,
      text("OBJECT", clamp(objectX, 70, 890), objTipY - 14, { fill: "var(--accent-positive)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
      text(`u = ${u} cm`, clamp(objectX, 90, 870), 516, { fill: "var(--text-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      // image
      ...(!atFocus ? [
        realImage ? line(clampedImageX, axisY, clampedImageX, imageTipY, { stroke: "var(--accent-success)", "stroke-width": 3 }) :
          line(clampedImageX, imageTipY, clampedImageX, axisY, { stroke: "var(--accent-success)", "stroke-width": 3, "stroke-dasharray": "5 4" }),
        realImage ? path(`M ${clampedImageX - 7} ${imageTipY - 8} L ${clampedImageX} ${imageTipY} L ${clampedImageX + 7} ${imageTipY - 8} Z`, { fill: "var(--accent-success)" }) :
          path(`M ${clampedImageX - 7} ${imageTipY + 8} L ${clampedImageX} ${imageTipY} L ${clampedImageX + 7} ${imageTipY + 8} Z`, { fill: "var(--accent-success)", opacity: 0.8 }),
        text(realImage ? "IMAGE (real, inverted)" : "IMAGE (virtual, erect)", clamp(clampedImageX, 130, 830), realImage ? imageTipY + 22 : imageTipY - 14, { fill: "var(--accent-success)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
        text(`v = ${formatNumber(state.imageDistance)} cm`, clamp(clampedImageX, 120, 840), 516, { fill: "var(--accent-success)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
      ] : [
        text("v = ∞ (object at focus)", poleX, axisY - 122, { fill: "var(--accent-amber)", "font-size": 13, "font-family": MONO, "text-anchor": "middle" })
      ]),
      ...rays,
      // formula bar
      rect(65, 66, 830, 52, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(`1/v − 1/u = 1/f   •   u = ${u} cm   v = ${atFocus ? "∞" : formatNumber(state.imageDistance) + " cm"}   f = ${state.focalLength} cm`, 480, 98, { fill: "var(--accent-amber)", "font-size": 14, "font-family": MONO, "text-anchor": "middle" })
    );

    host.replaceChildren(root);
    return { ...state, u, calculatedV };
  }

  render();
  return { element: host, render, resize() {}, destroy() { drag.destroy(); bag.clear(); host.remove(); }, getState: () => ({ ...state }) };
}

export function mountRayTracer2D(container, initialState = {}) {
  let state = { angle: 35, refractiveIndex: 1.5, n1: 1.0, ...initialState };
  if (state.n2 === undefined) state.n2 = state.refractiveIndex;
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    if (Object.hasOwn(patch, "refractiveIndex") && !Object.hasOwn(patch, "n2")) {
      state.n2 = state.refractiveIndex;
    }
    state.n1 = clampNumber(state.n1, 0.5, 3, 1.0);
    state.n2 = clampNumber(state.n2, 0.5, 3, state.refractiveIndex || 1.5);
    state.refractiveIndex = state.n2;
    state.angle = clampNumber(state.angle, 0, 89, 35);

    const incidence = state.angle;
    const incidentRadians = incidence * Math.PI / 180;
    const sinR = (state.n1 / state.n2) * Math.sin(incidentRadians);
    const tir = state.n1 > state.n2 && Math.abs(sinR) > 1;
    let refractedAngle = null;
    let refractedRadians = null;
    if (!tir && Math.abs(sinR) <= 1) {
      refractedRadians = Math.asin(sinR);
      refractedAngle = refractedRadians * 180 / Math.PI;
    }
    const criticalAngleDeg = state.n1 > state.n2 ? Math.asin(state.n2 / state.n1) * 180 / Math.PI : null;

    state = { ...state, incidentRadians, sinR, tir, refractedAngle, refractedRadians, criticalAngleDeg };

    const root = svgRoot("0 0 960 560", `Refraction at ${state.angle.toFixed(1)} degrees`);
    currentSvg = root;
    const cx = 480;
    const cy = 280;
    const incidentLength = Math.min(250, (cy - 102) / Math.max(0.08, Math.cos(incidentRadians)));
    const incidentStart = {
      x: cx - incidentLength * Math.sin(incidentRadians),
      y: cy - incidentLength * Math.cos(incidentRadians)
    };
    const reflectedEnd = {
      x: cx + incidentLength * Math.sin(incidentRadians),
      y: cy - incidentLength * Math.cos(incidentRadians)
    };
    let refractedEnd = null;
    if (!tir && refractedRadians !== null) {
      const refractedLength = Math.min(250, (466 - cy) / Math.max(0.08, Math.cos(refractedRadians)));
      refractedEnd = {
        x: cx + refractedLength * Math.sin(refractedRadians),
        y: cy + refractedLength * Math.cos(refractedRadians)
      };
    }

    const handleG = group({
      "data-interactive-handle": "ray-tracer-incident",
      tabindex: "0",
      role: "slider",
      "aria-label": "Incident ray angle",
      "aria-valuemin": "0",
      "aria-valuemax": "89",
      "aria-valuenow": state.angle.toFixed(0),
      style: "cursor: grab;"
    }, [
      circle(incidentStart.x, incidentStart.y, 11, { fill: "var(--accent-amber)", stroke: "var(--inst-bezel)", "stroke-width": 2 })
    ]);

    const setAngle = (next) => {
      const clamped = clampNumber(roundToStep(next, 1), 0, 89, 35);
      if (Math.abs(clamped - state.angle) < 1e-9) return;
      render({ angle: clamped });
    };

    bindSliderHandle(bag, drag, handleG, () => currentSvg, {
      step: 1,
      coarseStep: 5,
      onDrag(pt) {
        const dx = cx - pt.x;
        const dy = cy - pt.y;
        const ang = Math.atan2(Math.abs(dx), Math.max(0.001, dy)) * 180 / Math.PI;
        setAngle(ang);
      },
      onKeyStep(delta) {
        if (delta === "min") setAngle(0);
        else if (delta === "max") setAngle(89);
        else setAngle(state.angle + delta);
      }
    });

    const reflectedOpacity = tir ? 1 : 0.55;
    const reflectedRayG = group({ class: "reflected-ray", opacity: String(reflectedOpacity) }, [
      arrowLine(cx, cy, reflectedEnd.x, reflectedEnd.y, "var(--accent-amber)", !tir, tir ? 2.4 : 1.6)
    ]);

    const denserTop = state.n1 > state.n2;

    root.append(
      instrumentTitle("RAY TRACER 2D", "SNELL’S LAW • n₁ sin i = n₂ sin r"),
      rect(80, 80, 800, 400, { rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      path(denserTop ? "M 80 80 L 880 80 L 880 280 L 80 280 Z" : "M 80 280 L 880 280 L 880 480 L 80 480 Z", { fill: "var(--inst-glass-fill)" }),
      line(80, 280, 880, 280, { stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      line(cx, 96, cx, 464, { stroke: "var(--text-secondary)", "stroke-width": 1, "stroke-dasharray": "8 4 2 4" }),
      text("NORMAL", cx + 10, 108, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO }),
      text(`n₁ = ${state.n1.toFixed(2)}`, 104, 108, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO }),
      text(`n₂ = ${state.n2.toFixed(2)}`, 104, 462, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO }),
      // incident ray (upper-left -> origin)
      arrowLine(incidentStart.x, incidentStart.y, cx, cy, "var(--accent-amber)", false, 2),
      text("Incident ray", clamp(incidentStart.x - 16, 100, 430), clamp(incidentStart.y + 4, 118, 260), { fill: "var(--accent-amber)", "font-size": 12, "text-anchor": "end" }),
      // reflected ray (origin -> upper-right, symmetric across normal)
      reflectedRayG,
      text("Reflected ray", clamp(reflectedEnd.x + 16, 530, 855), clamp(reflectedEnd.y + 4, 118, 260), { fill: "var(--accent-amber)", "font-size": 12, opacity: reflectedOpacity }),
      // refracted ray or TIR banner in clear lower medium
      ...(tir ? [
        rect(280, 344, 400, 74, { rx: 10, fill: "var(--bg-app)", stroke: "var(--accent-fault)", "stroke-width": 1.6 }),
        text("TOTAL INTERNAL REFLECTION", 480, 376, { fill: "var(--accent-fault)", "font-size": 16, "font-weight": 700, "text-anchor": "middle" }),
        text(`Critical angle θc = ${criticalAngleDeg.toFixed(1)}°`, 480, 402, { fill: "var(--accent-fault)", "font-size": 13, "font-family": MONO, "text-anchor": "middle" })
      ] : (refractedEnd ? [
        arrowLine(cx, cy, refractedEnd.x, refractedEnd.y, "var(--accent-primary)", false, 2),
        text("Refracted ray", clamp(refractedEnd.x + 16, 530, 855), clamp(refractedEnd.y + 4, 304, 456), { fill: "var(--accent-primary)", "font-size": 12 }),
        text(`r = ${refractedAngle.toFixed(1)}°`, cx + 52, cy + 96, { fill: "var(--accent-primary)", "font-size": 14, "font-family": MONO })
      ] : [])),
      text(`i = ${state.angle.toFixed(1)}°`, cx - 108, cy - 58, { fill: "var(--accent-amber)", "font-size": 14, "font-family": MONO }),
      text(`r′ = ${state.angle.toFixed(1)}°`, cx + 52, cy - 58, { fill: "var(--accent-amber)", "font-size": 13, "font-family": MONO, opacity: reflectedOpacity }),
      text(`n₁ = ${state.n1.toFixed(2)}  →  n₂ = ${state.n2.toFixed(2)}`, 480, 514, { fill: "var(--text-primary)", "font-size": 15, "font-family": MONO, "text-anchor": "middle" }),
      handleG
    );

    host.replaceChildren(root);
    return state;
  }

  render();
  return { element: host, render, resize() {}, destroy() { drag.destroy(); bag.clear(); host.remove(); }, getState: () => ({ ...state }) };
}

export function mountConvexLens(container, initialState = {}) {
  let state = { focalLength: 15, objectDistance: 30, objectHeight: 4, showRays: true, showFocalMarkers: true, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.focalLength = clampNumber(state.focalLength, 1, 40, 15);
    state.objectDistance = clampNumber(state.objectDistance, 5, 45, 30);
    state.objectHeight = clampNumber(state.objectHeight, 1, 10, 4);
    state.showRays = state.showRays !== false;
    state.showFocalMarkers = state.showFocalMarkers !== false;

    const lens = calculateLensImageDistance(state.objectDistance, state.focalLength);
    const u = lens.u;
    const v = lens.v;
    const atFocus = lens.atFocus;
    const m = (v !== null && u !== 0) ? v / u : 0;

    const root = svgRoot("0 0 960 560", `Convex lens u=${u} cm`);
    currentSvg = root;
    const poleX = 480;
    const axisY = 264;
    const rulerY = 418;
    const scale = 7;
    const objectX = poleX + u * scale;
    const imageX = v === null ? poleX : poleX + v * scale;
    const clampedImageX = clamp(imageX, 90, 870);
    const objH = clamp(state.objectHeight * 12, 24, 72);
    const objTipY = axisY - objH;
    const mag = state.objectDistance > 0 && v !== null ? Math.abs(v / state.objectDistance) : 1;
    const imgH = clamp(objH * mag, 16, 102);
    const realImage = v !== null && v > 0;
    const virtualImage = v !== null && v < 0;
    const imageTipY = realImage ? axisY + imgH : (virtualImage ? axisY - imgH : axisY);

    const handleG = group({
      "data-interactive-handle": "convex-lens-object",
      tabindex: "0",
      role: "slider",
      "aria-label": "Convex lens object distance",
      "aria-valuemin": "5",
      "aria-valuemax": "45",
      "aria-valuenow": state.objectDistance.toFixed(1),
      style: "cursor: ew-resize;"
    }, [
      line(objectX, objTipY, objectX, axisY, { stroke: "var(--accent-positive)", "stroke-width": 4 }),
      path(`M ${objectX - 7} ${objTipY + 8} L ${objectX} ${objTipY} L ${objectX + 7} ${objTipY + 8} Z`, { fill: "var(--accent-positive)" }),
      circle(objectX, objTipY, 6, { fill: "var(--accent-positive)" })
    ]);

    const setDistance = (next) => {
      const clamped = clampNumber(roundToStep(next, 0.5), 5, 45, 30);
      if (Math.abs(clamped - state.objectDistance) < 1e-9) return;
      render({ objectDistance: clamped });
    };

    bindSliderHandle(bag, drag, handleG, () => currentSvg, {
      step: 0.5,
      coarseStep: 2.5,
      onDrag(pt) {
        const d = (poleX - pt.x) / scale;
        setDistance(d);
      },
      onKeyStep(delta) {
        if (delta === "min") setDistance(5);
        else if (delta === "max") setDistance(45);
        else setDistance(state.objectDistance + delta);
      }
    });

    const rays = [];
    if (state.showRays && !atFocus) {
      // Ray 1: parallel -> F' (real) or refracted through F' with dashed backward extension (virtual)
      rays.push(arrowLine(objectX, objTipY, poleX, objTipY, "var(--accent-amber)", false, 1.5));
      if (realImage) {
        rays.push(arrowLine(poleX, objTipY, poleX + state.focalLength * scale, axisY, "var(--accent-amber)", false, 1.5));
        rays.push(arrowLine(poleX + state.focalLength * scale, axisY, clampedImageX, imageTipY, "var(--accent-amber)", false, 1.5));
      } else {
        rays.push(arrowLine(poleX, objTipY, poleX + state.focalLength * scale, axisY, "var(--accent-amber)", false, 1.5));
        rays.push(arrowLine(poleX, objTipY, clampedImageX, imageTipY, "var(--accent-amber)", true, 1.5));
      }
      // Ray 2: optical centre O straight through
      rays.push(arrowLine(objectX, objTipY, poleX, axisY, "var(--accent-primary)", false, 1.5));
      rays.push(arrowLine(poleX, axisY, clampedImageX, imageTipY, "var(--accent-primary)", virtualImage, 1.5));
      // Ray 3 (real images only): through F -> lens plane -> parallel to imageTipY
      if (realImage) {
        const fLeftX = poleX - state.focalLength * scale;
        const slope = (axisY - objTipY) / (fLeftX - objectX);
        const hitY = clamp(objTipY + slope * (poleX - objectX), axisY - 82, axisY + 82);
        rays.push(arrowLine(objectX, objTipY, poleX, hitY, "var(--accent-success)", false, 1.4));
        rays.push(arrowLine(poleX, hitY, clampedImageX, hitY, "var(--accent-success)", false, 1.4));
      }
    }

    const nature = atFocus ? "at focus (∞)" : (realImage ? "real, inverted" : "virtual, erect");
    const size = atFocus ? "" : (Math.abs(m) > 1.05 ? ", magnified" : (Math.abs(m) < 0.95 ? ", diminished" : ", same size"));

    root.append(
      instrumentTitle("CONVEX LENS", "PARAMETRIC APPARATUS • NEW CARTESIAN"),
      rect(55, 446, 850, 44, { rx: 10, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      line(70, axisY, 890, axisY, { stroke: "var(--text-secondary)", "stroke-width": 1, "stroke-dasharray": "8 4 2 4" }),
      // lens & stand
      rect(poleX - 42, 444, 84, 14, { rx: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)" }),
      path(`M ${poleX} ${axisY - 84} Q ${poleX - 28} ${axisY} ${poleX} ${axisY + 84} Q ${poleX + 28} ${axisY} ${poleX} ${axisY - 84} Z`, { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      line(poleX, axisY - 94, poleX, axisY + 94, { stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
      // focal markers
      ...(state.showFocalMarkers ? [
        ...[-2, -1, 1, 2].map((k) => {
          const fx = poleX + k * state.focalLength * scale;
          const labelY = axisY + (k === -2 && realImage ? -14 : (k === 2 && realImage ? -14 : 24));
          return group([
            line(fx, axisY - 9, fx, axisY + 9, { stroke: Math.abs(k) === 1 ? "var(--accent-primary)" : "var(--text-secondary)", "stroke-width": 1.5 }),
            text(k === -2 ? "2F" : (k === -1 ? "F" : (k === 1 ? "F′" : "2F′")), fx, labelY, { fill: Math.abs(k) === 1 ? "var(--accent-primary)" : "var(--text-secondary)", "font-size": 11, "font-weight": 600, "text-anchor": "middle" })
          ]);
        }),
        circle(poleX, axisY, 4, { fill: "var(--inst-brass)" }),
        text("O", poleX, axisY + 20, { fill: "var(--inst-brass)", "font-size": 12, "text-anchor": "middle" })
      ] : []),
      // ruler (cleanly separated below image & above wood base)
      line(90, rulerY, 870, rulerY, { stroke: "var(--inst-face)", "stroke-width": 2 }),
      ...Array.from({ length: 9 }, (_, i) => {
        const cm = -40 + i * 10;
        const x = poleX + cm * scale;
        return group([
          line(x, rulerY - 7, x, rulerY + 7, { stroke: "var(--inst-face)", "stroke-width": cm === 0 ? 2.5 : 1.5 }),
          text(String(cm), x, rulerY + 21, { fill: "var(--inst-face)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" })
        ]);
      }),
      // object
      handleG,
      text("OBJECT", clamp(objectX, 70, 890), objTipY - 14, { fill: "var(--accent-positive)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
      text(`u = ${u} cm`, clamp(objectX, 90, 870), 516, { fill: "var(--text-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      // image
      ...(atFocus ? [
        text("v = ∞ (object at focus)", poleX, axisY - 118, { fill: "var(--accent-amber)", "font-size": 13, "font-family": MONO, "text-anchor": "middle" })
      ] : [
        realImage ? line(clampedImageX, axisY, clampedImageX, imageTipY, { stroke: "var(--accent-success)", "stroke-width": 3 }) :
          line(clampedImageX, imageTipY, clampedImageX, axisY, { stroke: "var(--accent-success)", "stroke-width": 3, "stroke-dasharray": "5 4" }),
        realImage ? path(`M ${clampedImageX - 7} ${imageTipY - 8} L ${clampedImageX} ${imageTipY} L ${clampedImageX + 7} ${imageTipY - 8} Z`, { fill: "var(--accent-success)" }) :
          path(`M ${clampedImageX - 7} ${imageTipY + 8} L ${clampedImageX} ${imageTipY} L ${clampedImageX + 7} ${imageTipY + 8} Z`, { fill: "var(--accent-success)", opacity: 0.8 }),
        text(realImage ? "IMAGE (real, inverted)" : "IMAGE (virtual, erect)", clamp(clampedImageX, 130, 830), realImage ? imageTipY + 22 : imageTipY - 14, { fill: "var(--accent-success)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
        text(`v = ${formatNumber(v)} cm`, clamp(clampedImageX, 120, 840), 516, { fill: "var(--accent-success)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
      ]),
      ...rays,
      // telemetry bar
      rect(65, 66, 830, 52, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(`u = ${u} cm   v = ${atFocus ? "∞" : formatNumber(v) + " cm"}   f = ${state.focalLength} cm   m = ${atFocus ? "—" : formatNumber(m, 2)}   ${nature}${size}`, 480, 98, { fill: "var(--accent-amber)", "font-size": 14, "font-family": MONO, "text-anchor": "middle" })
    );

    host.replaceChildren(root);
    return { ...state, u, v, m, atFocus };
  }

  render();
  return { element: host, render, resize() {}, destroy() { drag.destroy(); bag.clear(); host.remove(); }, getState: () => ({ ...state }) };
}

// The physics instruments share one implementation with the instrument gallery.
// Keep these public exports stable for lab views and the meter-bridge screw gauge.
export {
  mountVernierCaliper, mountScrewGauge, mountSpherometer, mountSimplePendulum,
  mountDigitalStopwatch, mountHelicalSpring, mountCapillaryTubeRig,
  mountStokesViscosityTube, mountResonanceTube, mountFrictionBlockRamp,
  mountSpringBalance, mountArchimedesRig, mountSoundReflectionRig,
  mountTravellingMicroscope
} from "../mechanics/instruments.js";