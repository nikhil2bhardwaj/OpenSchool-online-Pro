import { group, rect, circle, line, path, text, svgRoot, clamp, lerp, instrumentTitle, formatNumber } from "../instrument_utils.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../core/canvas_utils.js";
import { calculateLensImageDistance, calculateMirrorImageDistance, calculateRefraction, finiteNumber, clampNumber } from "../instrument_math.js";

function getCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  } catch {
    return fallback;
  }
}

function wavelengthToRgb(nm) {
  const w = clampNumber(nm, 380, 750, 633);
  let r = 0, g = 0, b = 0;
  if (w < 440) { r = -(w - 440) / 60; b = 1; }
  else if (w < 490) { g = (w - 440) / 50; b = 1; }
  else if (w < 510) { g = 1; b = -(w - 510) / 20; }
  else if (w < 580) { r = (w - 510) / 70; g = 1; }
  else if (w < 645) { r = 1; g = -(w - 645) / 65; }
  else { r = 1; }
  const edge = w < 420 ? 0.35 + 0.65 * (w - 380) / 40 : (w > 700 ? 0.35 + 0.65 * (750 - w) / 50 : 1);
  return [Math.round(r * edge * 255), Math.round(g * edge * 255), Math.round(b * edge * 255)];
}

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

// =============================================================================
// NEW OPTICS INSTRUMENTS (S3-06a)
// =============================================================================

const OPTICS_AXIS_Y = 264;
const OPTICS_RULER_Y = 418;
const OPTICS_BENCH_Y = 446;
const OPTICS_RAY_BOUNDS = { minX: 104, maxX: 856, minY: 136, maxY: 406 };

function normalizeVec(dx, dy) {
  const length = Math.hypot(dx, dy);
  if (!length) return { x: 0, y: 0 };
  return { x: dx / length, y: dy / length };
}

function rayBoundaryEnd(start, dir, bounds = OPTICS_RAY_BOUNDS) {
  let t = Infinity;
  if (dir.x > 1e-9) t = Math.min(t, (bounds.maxX - start.x) / dir.x);
  else if (dir.x < -1e-9) t = Math.min(t, (bounds.minX - start.x) / dir.x);
  if (dir.y > 1e-9) t = Math.min(t, (bounds.maxY - start.y) / dir.y);
  else if (dir.y < -1e-9) t = Math.min(t, (bounds.minY - start.y) / dir.y);
  if (!Number.isFinite(t) || t < 0) return { x: start.x, y: start.y };
  return { x: start.x + dir.x * t, y: start.y + dir.y * t };
}

function clipSegmentWithin(x1, y1, x2, y2, bounds = OPTICS_RAY_BOUNDS) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  let tMax = 1;
  if (dx > 1e-9) tMax = Math.min(tMax, (bounds.maxX - x1) / dx);
  else if (dx < -1e-9) tMax = Math.min(tMax, (bounds.minX - x1) / dx);
  if (dy > 1e-9) tMax = Math.min(tMax, (bounds.maxY - y1) / dy);
  else if (dy < -1e-9) tMax = Math.min(tMax, (bounds.minY - y1) / dy);
  const clampedT = clamp(tMax, 0, 1);
  return { x: x1 + dx * clampedT, y: y1 + dy * clampedT };
}

function opticalBenchRail() {
  return group({ class: "optics-bench-rail" }, [
    rect(55, OPTICS_BENCH_Y, 850, 44, { rx: 10, fill: "var(--inst-wood)", stroke: "var(--inst-brass)", "stroke-width": 1.5, "stroke-opacity": 0.55 }),
    line(78, OPTICS_BENCH_Y + 8, 882, OPTICS_BENCH_Y + 8, { stroke: "var(--inst-brass)", "stroke-width": 1.2, opacity: 0.3 })
  ]);
}

function signedRuler(poleX, scale, lineStart = 90, lineEnd = 870) {
  const ticks = [];
  for (let cm = -40; cm <= 40; cm += 5) {
    const major = cm % 10 === 0;
    const x = poleX + cm * scale;
    ticks.push(line(x, OPTICS_RULER_Y - (major ? 7 : 4), x, OPTICS_RULER_Y + (major ? 7 : 4), {
      stroke: "var(--inst-face)",
      "stroke-width": cm === 0 ? 2.5 : (major ? 1.5 : 0.9),
      opacity: major ? 1 : 0.7
    }));
    if (major) {
      ticks.push(text(String(cm), x, OPTICS_RULER_Y + 21, {
        fill: "var(--inst-face)",
        "font-size": 11,
        "font-family": MONO,
        "text-anchor": "middle"
      }));
    }
  }
  return group({ class: "optics-ruler" }, [
    line(lineStart, OPTICS_RULER_Y, lineEnd, OPTICS_RULER_Y, { stroke: "var(--inst-face)", "stroke-width": 2 }),
    ...ticks,
    text("cm", lineEnd + 4, OPTICS_RULER_Y + 4, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO })
  ]);
}

function axisGuide() {
  return group({ class: "optics-axis" }, [
    line(70, OPTICS_AXIS_Y, 890, OPTICS_AXIS_Y, { stroke: "var(--text-secondary)", "stroke-width": 1, "stroke-dasharray": "8 4 2 4" }),
    text("PRINCIPAL AXIS", 886, OPTICS_AXIS_Y - 9, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "end" })
  ]);
}

function telemetryBar(content) {
  return group({ class: "optics-telemetry" }, [
    rect(65, 66, 830, 52, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
    text(content, 480, 98, { fill: "var(--accent-amber)", "font-size": 14, "font-family": MONO, "text-anchor": "middle" })
  ]);
}

function objectArrowHandle({ handleId, ariaLabel, min, max, objectX, axisY, objTipY, now }) {
  return group({
    "data-interactive-handle": handleId,
    tabindex: "0",
    role: "slider",
    "aria-label": ariaLabel,
    "aria-valuemin": String(min),
    "aria-valuemax": String(max),
    "aria-valuenow": Number(now).toFixed(1),
    style: "cursor: ew-resize;"
  }, [
    line(objectX, objTipY, objectX, axisY, { stroke: "var(--accent-positive)", "stroke-width": 4 }),
    path(`M ${objectX - 7} ${objTipY + 8} L ${objectX} ${objTipY} L ${objectX + 7} ${objTipY + 8} Z`, { fill: "var(--accent-positive)" }),
    circle(objectX, objTipY, 6, { fill: "var(--accent-positive)" })
  ]);
}

function verticalImageArrow(x, axisY, tipY, dashed = false) {
  const height = Math.abs(axisY - tipY);
  const head = clamp(height * 0.35, 4, 8);
  const above = tipY < axisY;
  const baseY = above ? tipY + head : tipY - head;
  return group({ class: "optics-image-arrow" }, [
    line(x, axisY, x, tipY, {
      stroke: "var(--accent-success)",
      "stroke-width": 3,
      "stroke-dasharray": dashed ? "5 4" : null,
      opacity: dashed ? 0.9 : 1
    }),
    path(
      `M ${x - head * 0.85} ${baseY} L ${x} ${tipY} L ${x + head * 0.85} ${baseY} Z`,
      { fill: "var(--accent-success)", opacity: dashed ? 0.85 : 1 }
    )
  ]);
}

function curvedMirrorPoints(vertexX, axisY, radius, halfH, bulgeRight, steps = 26) {
  const ratio = clamp(halfH / radius, 0, 0.94);
  const alpha = Math.asin(ratio);
  const centerX = bulgeRight ? vertexX - radius : vertexX + radius;
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const phi = -alpha + (2 * alpha * i) / steps;
    const x = centerX + (bulgeRight ? 1 : -1) * radius * Math.cos(phi);
    const y = axisY + radius * Math.sin(phi);
    pts.push([x, y]);
  }
  return pts;
}

function polylinePath(points) {
  return points.map(([x, y], index) => `${index === 0 ? "M" : "L"} ${x.toFixed(2)} ${y.toFixed(2)}`).join(" ");
}

function buildMirrorGroup({ poleX, axisY, radius, halfH, bulgeRight }) {
  const safeRadius = Math.max(radius, 8);
  const effectiveHalfH = Math.min(halfH, safeRadius * 0.82);
  const thickness = clamp(safeRadius * 0.045, 3, 9);
  const frontPts = curvedMirrorPoints(poleX, axisY, safeRadius, effectiveHalfH, bulgeRight);
  // The silvered back shell is concentric with the reflecting face but offset
  // to the right by `thickness`, so the mirror body has uniform physical depth.
  const backRadius = bulgeRight ? safeRadius + thickness : Math.max(safeRadius * 0.45, safeRadius - thickness);
  const backHalfH = effectiveHalfH * (backRadius / safeRadius);
  const backPts = curvedMirrorPoints(poleX + thickness, axisY, backRadius, backHalfH, bulgeRight);
  const reversedBack = [...backPts].reverse();
  const bodyPath = `${polylinePath(frontPts)} L ${reversedBack[0][0].toFixed(2)} ${reversedBack[0][1].toFixed(2)} ${polylinePath(reversedBack).replace(/^M/, "L")} Z`;
  const hatch = [];
  for (let i = 2; i < backPts.length - 2; i += 4) {
    const [x, y] = backPts[i];
    hatch.push(line(x, y, x + 9, y - 6, { stroke: "var(--inst-bezel-light)", "stroke-width": 1.2, opacity: 0.8 }));
  }
  const bottom = frontPts[frontPts.length - 1];
  const top = frontPts[0];
  const stand = group({ class: "optics-mirror-stand" }, [
    line(bottom[0], bottom[1], bottom[0], OPTICS_BENCH_Y + 4, { stroke: "var(--inst-bezel-light)", "stroke-width": 4, opacity: 0.55 }),
    rect(bottom[0] - 44, OPTICS_BENCH_Y - 2, 88, 22, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.5 }),
    circle(bottom[0] - 30, OPTICS_BENCH_Y + 9, 3, { fill: "var(--inst-brass)" }),
    circle(bottom[0] + 30, OPTICS_BENCH_Y + 9, 3, { fill: "var(--inst-brass)" })
  ]);
  const mirror = group({ class: "optics-mirror" }, [
    path(bodyPath, { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }),
    path(polylinePath(frontPts), { fill: "none", stroke: "var(--inst-face)", "stroke-width": 2.4, "stroke-linecap": "round" }),
    path(polylinePath(frontPts), { fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": 1, "stroke-linecap": "round", opacity: 0.85 }),
    ...hatch
  ]);
  return { group: group({ class: "optics-mirror-assembly" }, [stand, mirror]), topY: Math.min(top[1], bottom[1]) };
}

function lensFocalMarkers(poleX, axisY, fMagPx, scale) {
  const spacing = fMagPx * scale;
  const clustered = spacing < 26;
  return [-2, -1, 1, 2].map((k) => {
    const x = poleX + k * spacing;
    if (x < 112 || x > 848) return null;
    const isPrincipal = Math.abs(k) === 1;
    const label = k === -2 ? "2F" : (k === -1 ? "F" : (k === 1 ? "F′" : "2F′"));
    const showLabel = isPrincipal || !clustered;
    const labelY = k > 0 ? axisY - 16 : axisY + 24;
    return group({ class: "optics-focal-marker" }, [
      line(x, axisY - 8, x, axisY + 8, { stroke: isPrincipal ? "var(--accent-primary)" : "var(--text-secondary)", "stroke-width": 1.6 }),
      showLabel ? text(label, x, labelY, {
        fill: isPrincipal ? "var(--accent-primary)" : "var(--text-secondary)",
        "font-size": 11,
        "font-weight": 600,
        "text-anchor": "middle"
      }) : null
    ]);
  }).filter(Boolean);
}

function mirrorFocalMarkers(poleX, axisY, fMagPx, side, scale) {
  const fPx = fMagPx * scale;
  const near = fPx < 26;
  const anchor = side < 0 ? "end" : "start";
  const dx = side < 0 ? -14 : 14;
  const baseY = axisY + (near ? 36 : 40);
  const items = [
    { x: poleX + side * fPx, label: "F", y: baseY },
    { x: poleX + side * 2 * fPx, label: "C", y: baseY + (near ? 16 : 0) }
  ];
  return items.map(({ x, label, y }) => {
    if (x < 56 || x > 904) return null;
    return group({ class: "optics-focal-marker" }, [
      line(x, axisY - 8, x, axisY + 8, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      text(label, x + dx, y, {
        fill: "var(--accent-primary)",
        "font-size": 12,
        "font-weight": 700,
        "text-anchor": anchor
      })
    ]);
  }).filter(Boolean);
}

export function mountConcaveLens(container, initialState = {}) {
  let state = { focalLength: -15, objectDistance: 30, objectHeight: 4, showRays: true, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  const poleX = 480;
  const axisY = OPTICS_AXIS_Y;
  const scale = 6;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.focalLength = -Math.max(1, Math.min(40, Math.abs(finiteNumber(state.focalLength, 15))));
    state.objectDistance = clampNumber(state.objectDistance, 5, 45, 30);
    state.objectHeight = clampNumber(state.objectHeight, 1, 10, 4);
    state.showRays = state.showRays !== false;

    const lens = calculateLensImageDistance(state.objectDistance, state.focalLength);
    const u = lens.u;
    const v = lens.v;
    const atFocus = lens.atFocus;
    const m = v !== null && u !== 0 ? v / u : 0;
    state = { ...state, u, v, m, atFocus };

    const root = svgRoot("0 0 960 560", `Concave lens object distance ${Math.abs(u)} centimetres, focal length ${state.focalLength} centimetres`);
    currentSvg = root;

    const fMag = Math.abs(state.focalLength);
    const objectX = poleX + u * scale;
    const objH = clamp(state.objectHeight * 10, 22, 58);
    const objTipY = axisY - objH;
    const imageX = v !== null ? poleX + v * scale : poleX;
    const imageTipY = v !== null ? axisY - m * objH : axisY;
    const drawImageX = clamp(imageX, 112, 848);
    const drawImageTipY = clamp(imageTipY, 136, 408);
    const lensTopY = axisY - 84;
    const lensBottomY = axisY + 84;

    const handleG = objectArrowHandle({
      handleId: "concave-lens-object",
      ariaLabel: "Concave lens object distance",
      min: 5,
      max: 45,
      objectX,
      axisY,
      objTipY,
      now: state.objectDistance
    });

    const setDistance = (next) => {
      const clamped = clampNumber(roundToStep(next, 0.5), 5, 45, 30);
      if (Math.abs(clamped - state.objectDistance) < 1e-9) return;
      render({ objectDistance: clamped });
    };

    bindSliderHandle(bag, drag, handleG, () => currentSvg, {
      step: 0.5,
      coarseStep: 2.5,
      onDrag(pt) {
        setDistance((poleX - pt.x) / scale);
      },
      onKeyStep(delta) {
        if (delta === "min") setDistance(5);
        else if (delta === "max") setDistance(45);
        else setDistance(state.objectDistance + delta);
      }
    });

    const biconcavePath = `M ${poleX - 26} ${lensTopY} Q ${poleX + 12} ${axisY} ${poleX - 26} ${lensBottomY} L ${poleX + 26} ${lensBottomY} Q ${poleX - 12} ${axisY} ${poleX + 26} ${lensTopY} Z`;
    const glass = group({ class: "optics-concave-lens" }, [
      path(biconcavePath, { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      path(`M ${poleX - 16} ${lensTopY + 18} Q ${poleX - 4} ${axisY} ${poleX - 16} ${lensBottomY - 18}`, { fill: "none", stroke: "var(--inst-brass)", "stroke-width": 1.4, opacity: 0.45 })
    ]);

    const stand = group({ class: "optics-lens-stand" }, [
      line(poleX, lensBottomY, poleX, OPTICS_BENCH_Y + 4, { stroke: "var(--inst-bezel-light)", "stroke-width": 3.5, opacity: 0.5 }),
      rect(poleX - 42, OPTICS_BENCH_Y - 2, 84, 22, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.5 }),
      circle(poleX - 29, OPTICS_BENCH_Y + 9, 3, { fill: "var(--inst-brass)" }),
      circle(poleX + 29, OPTICS_BENCH_Y + 9, 3, { fill: "var(--inst-brass)" })
    ]);

    const focalMarkers = lensFocalMarkers(poleX, axisY, fMag, scale);

    const rays = [];
    if (state.showRays && v !== null) {
      const leftFx = poleX - fMag * scale;
      const hit1 = { x: poleX, y: objTipY };
      const dir1 = normalizeVec(poleX - leftFx, objTipY - axisY);
      const end1 = rayBoundaryEnd(hit1, dir1);
      rays.push(arrowLine(objectX, objTipY, hit1.x, hit1.y, "var(--accent-amber)", false, 1.6));
      rays.push(arrowLine(hit1.x, hit1.y, end1.x, end1.y, "var(--accent-amber)", false, 1.6));
      // Dashed backward extension ends on the virtual image tip; the line
      // passes through the left focus F (which lies beyond the virtual tip).
      rays.push(arrowLine(hit1.x, hit1.y, drawImageX, drawImageTipY, "var(--accent-amber)", true, 1.4));

      const dir2 = normalizeVec(poleX - objectX, axisY - objTipY);
      const end2 = rayBoundaryEnd({ x: poleX, y: axisY }, dir2);
      rays.push(arrowLine(objectX, objTipY, poleX, axisY, "var(--accent-primary)", false, 1.6));
      rays.push(arrowLine(poleX, axisY, end2.x, end2.y, "var(--accent-primary)", false, 1.6));
    }

    const imageNodes = v !== null ? [
      verticalImageArrow(drawImageX, axisY, drawImageTipY, true),
      text("IMAGE (virtual, erect)", clamp(drawImageX - 8, 170, 840), axisY + 44, {
        fill: "var(--accent-success)",
        "font-size": 11,
        "font-weight": 700,
        "text-anchor": "end"
      })
    ] : [];

    const nature = "virtual, erect, diminished";
    const vText = v === null ? "∞" : formatNumber(v);

    root.append(
      instrumentTitle("CONCAVE LENS", "NEW CARTESIAN • DIVERGING LENS • LIGHT TRAVELS LEFT → RIGHT"),
      telemetryBar(`u = ${u} cm   v = ${vText} cm   f = ${state.focalLength} cm   m = ${v === null ? "—" : formatNumber(m, 2)}   ${nature}`),
      opticalBenchRail(),
      axisGuide(),
      signedRuler(poleX, scale),
      ...focalMarkers,
      glass,
      stand,
      ...rays,
      ...imageNodes,
      handleG,
      text("OBJECT", clamp(objectX, 70, 890), objTipY - 14, { fill: "var(--accent-positive)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
      circle(poleX, axisY, 4, { fill: "var(--inst-brass)" }),
      text("O", poleX, axisY + 24, { fill: "var(--inst-brass)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }),
      text("CONCAVE LENS", poleX, axisY - 102, { fill: "var(--text-primary)", "font-size": 12, "font-weight": 600, "text-anchor": "middle" }),
      text(`u = ${u} cm`, clamp(objectX - 10, 100, 890), 516, { fill: "var(--text-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "end" }),
      text(`v = ${vText} cm`, clamp(drawImageX + 10, 60, 850), 516, { fill: "var(--accent-success)", "font-size": 12, "font-family": MONO, "text-anchor": "start" })
    );

    host.replaceChildren(root);
    return { ...state };
  }

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() {
      drag.destroy();
      bag.clear();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

export function mountConcaveMirror(container, initialState = {}) {
  let state = { focalLength: -15, objectDistance: 30, objectHeight: 4, showRays: true, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  const poleX = 640;
  const axisY = OPTICS_AXIS_Y;
  const scale = 6;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.focalLength = -Math.max(1, Math.min(40, Math.abs(finiteNumber(state.focalLength, 15))));
    state.objectDistance = clampNumber(state.objectDistance, 5, 55, 30);
    state.objectHeight = clampNumber(state.objectHeight, 1, 10, 4);
    state.showRays = state.showRays !== false;

    const mirror = calculateMirrorImageDistance(state.objectDistance, state.focalLength);
    const u = mirror.u;
    const v = mirror.v;
    const atFocus = mirror.atFocus;
    const m = v !== null && u !== 0 ? -v / u : 0;
    state = { ...state, u, v, m, atFocus };

    const root = svgRoot("0 0 960 560", `Concave mirror object distance ${Math.abs(u)} centimetres, focal length ${state.focalLength} centimetres`);
    currentSvg = root;

    const fMag = Math.abs(state.focalLength);
    const objectX = poleX + u * scale;
    const objH = clamp(state.objectHeight * 10, 22, 58);
    const objTipY = axisY - objH;
    const radius = 2 * fMag * scale;
    const halfH = 92;
    const rawImageX = v !== null ? poleX + v * scale : poleX;
    const rawImageTipY = v === null ? axisY : (v < 0 ? axisY + Math.abs(m) * objH : axisY - m * objH);
    const drawImageX = clamp(rawImageX, 112, 848);
    const drawImageTipY = clamp(rawImageTipY, 136, 408);
    const realImage = v !== null && v < 0;
    const virtualImage = v !== null && v > 0;

    const handleG = objectArrowHandle({
      handleId: "concave-mirror-object",
      ariaLabel: "Concave mirror object distance",
      min: 5,
      max: 55,
      objectX,
      axisY,
      objTipY,
      now: state.objectDistance
    });

    const setDistance = (next) => {
      const clamped = clampNumber(roundToStep(next, 0.5), 5, 55, 30);
      if (Math.abs(clamped - state.objectDistance) < 1e-9) return;
      render({ objectDistance: clamped });
    };

    bindSliderHandle(bag, drag, handleG, () => currentSvg, {
      step: 0.5,
      coarseStep: 5,
      onDrag(pt) {
        setDistance((poleX - pt.x) / scale);
      },
      onKeyStep(delta) {
        if (delta === "min") setDistance(5);
        else if (delta === "max") setDistance(55);
        else setDistance(state.objectDistance + delta);
      }
    });

    const Fx = poleX - fMag * scale;
    const focalMarkers = mirrorFocalMarkers(poleX, axisY, fMag, -1, scale);
    const mirrorAssembly = buildMirrorGroup({ poleX, axisY, radius, halfH, bulgeRight: true });

    const rays = [];
    if (state.showRays && !atFocus && v !== null) {
      const hit1 = { x: poleX, y: objTipY };
      const dir1 = normalizeVec(Fx - hit1.x, axisY - hit1.y);
      const end1 = rayBoundaryEnd(hit1, dir1);
      rays.push(arrowLine(objectX, objTipY, hit1.x, hit1.y, "var(--accent-amber)", false, 1.6));
      rays.push(arrowLine(hit1.x, hit1.y, end1.x, end1.y, "var(--accent-amber)", false, 1.6));
      if (virtualImage) {
        const ext1 = clipSegmentWithin(hit1.x, hit1.y, rawImageX, rawImageTipY);
        rays.push(arrowLine(hit1.x, hit1.y, ext1.x, ext1.y, "var(--accent-amber)", true, 1.4));
      }

      const dxIn = poleX - objectX;
      const dyIn = axisY - objTipY;
      const dir2 = normalizeVec(-dxIn, dyIn);
      const end2 = rayBoundaryEnd({ x: poleX, y: axisY }, dir2);
      rays.push(arrowLine(objectX, objTipY, poleX, axisY, "var(--accent-primary)", false, 1.6));
      rays.push(arrowLine(poleX, axisY, end2.x, end2.y, "var(--accent-primary)", false, 1.6));
      if (virtualImage) {
        const ext2 = clipSegmentWithin(poleX, axisY, rawImageX, rawImageTipY);
        rays.push(arrowLine(poleX, axisY, ext2.x, ext2.y, "var(--accent-primary)", true, 1.4));
      }
    }

    const imageNodes = [];
    if (v !== null) {
      if (realImage) {
        imageNodes.push(verticalImageArrow(drawImageX, axisY, drawImageTipY, false));
        imageNodes.push(text("IMAGE (real, inverted)", clamp(drawImageX, 140, 820), clamp(drawImageTipY + 22, 160, 408), {
          fill: "var(--accent-success)",
          "font-size": 11,
          "font-weight": 700,
          "text-anchor": "middle"
        }));
      } else if (virtualImage) {
        imageNodes.push(verticalImageArrow(drawImageX, axisY, drawImageTipY, true));
        const labelOnRight = drawImageX <= 780;
        const labelX = labelOnRight ? clamp(drawImageX + 12, 130, 800) : clamp(drawImageX - 12, 150, 840);
        const labelY = clamp(drawImageTipY - 12, 142, 380);
        imageNodes.push(text("IMAGE (virtual, erect)", labelX, labelY, {
          fill: "var(--accent-success)",
          "font-size": 11,
          "font-weight": 700,
          "text-anchor": labelOnRight ? "start" : "end"
        }));
      }
    }

    const nature = atFocus
      ? "object at focus"
      : (realImage ? "real, inverted" : "virtual, erect, magnified");
    const vText = v === null ? "∞" : formatNumber(v);
    const vWithUnit = atFocus ? "∞" : `${vText} cm`;
    const mText = v === null ? "—" : formatNumber(m, 2);

    root.append(
      instrumentTitle("CONCAVE MIRROR", "NEW CARTESIAN • CONVERGING MIRROR • LIGHT TRAVELS LEFT → RIGHT"),
      telemetryBar(`u = ${u} cm   v = ${vWithUnit}   f = ${state.focalLength} cm   m = ${mText}   ${nature}`),
      opticalBenchRail(),
      axisGuide(),
      signedRuler(poleX, scale, 380, 900),
      mirrorAssembly.group,
      ...focalMarkers,
      ...rays,
      ...imageNodes,
      handleG,
      text("OBJECT", clamp(objectX, 70, 890), objTipY - 14, { fill: "var(--accent-positive)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
      circle(poleX, axisY, 4, { fill: "var(--inst-brass)" }),
      text("P", poleX - 16, axisY + 24, { fill: "var(--inst-brass)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }),
      text("CONCAVE MIRROR", poleX - 24, Math.min(axisY - 112, mirrorAssembly.topY - 14), { fill: "var(--text-primary)", "font-size": 12, "font-weight": 600, "text-anchor": "middle" }),
      atFocus ? text("v = ∞ (object at focus)", 320, 154, { fill: "var(--accent-amber)", "font-size": 13, "font-family": MONO, "text-anchor": "middle" }) : null,
      text(`u = ${u} cm`, clamp(objectX - 10, 100, 890), 516, { fill: "var(--text-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "end" }),
      text(`v = ${vWithUnit}`, clamp(drawImageX + 10, 60, 850), 516, { fill: "var(--accent-success)", "font-size": 12, "font-family": MONO, "text-anchor": "start" })
    );

    host.replaceChildren(root);
    return { ...state };
  }

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() {
      drag.destroy();
      bag.clear();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

export function mountConvexMirror(container, initialState = {}) {
  let state = { focalLength: 15, objectDistance: 30, objectHeight: 4, showRays: true, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  const poleX = 480;
  const axisY = OPTICS_AXIS_Y;
  const scale = 6;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.focalLength = Math.max(1, Math.min(40, Math.abs(finiteNumber(state.focalLength, 15))));
    state.objectDistance = clampNumber(state.objectDistance, 5, 45, 30);
    state.objectHeight = clampNumber(state.objectHeight, 1, 10, 4);
    state.showRays = state.showRays !== false;

    const mirror = calculateMirrorImageDistance(state.objectDistance, state.focalLength);
    const u = mirror.u;
    const v = mirror.v;
    const atFocus = mirror.atFocus;
    const m = v !== null && u !== 0 ? -v / u : 0;
    state = { ...state, u, v, m, atFocus };

    const root = svgRoot("0 0 960 560", `Convex mirror object distance ${Math.abs(u)} centimetres, focal length ${state.focalLength} centimetres`);
    currentSvg = root;

    const fMag = state.focalLength;
    const objectX = poleX + u * scale;
    const objH = clamp(state.objectHeight * 10, 22, 58);
    const objTipY = axisY - objH;
    const radius = 2 * fMag * scale;
    const halfH = 92;
    const rawImageX = v !== null ? poleX + v * scale : poleX;
    const rawImageTipY = v !== null ? axisY - Math.abs(m) * objH : axisY;
    const drawImageX = clamp(rawImageX, 112, 848);
    const drawImageTipY = clamp(rawImageTipY, 136, 408);

    const handleG = objectArrowHandle({
      handleId: "convex-mirror-object",
      ariaLabel: "Convex mirror object distance",
      min: 5,
      max: 45,
      objectX,
      axisY,
      objTipY,
      now: state.objectDistance
    });

    const setDistance = (next) => {
      const clamped = clampNumber(roundToStep(next, 0.5), 5, 45, 30);
      if (Math.abs(clamped - state.objectDistance) < 1e-9) return;
      render({ objectDistance: clamped });
    };

    bindSliderHandle(bag, drag, handleG, () => currentSvg, {
      step: 0.5,
      coarseStep: 2.5,
      onDrag(pt) {
        setDistance((poleX - pt.x) / scale);
      },
      onKeyStep(delta) {
        if (delta === "min") setDistance(5);
        else if (delta === "max") setDistance(45);
        else setDistance(state.objectDistance + delta);
      }
    });

    const Fx = poleX + fMag * scale;
    const focalMarkers = mirrorFocalMarkers(poleX, axisY, fMag, 1, scale);
    const mirrorAssembly = buildMirrorGroup({ poleX, axisY, radius, halfH, bulgeRight: false });

    const rays = [];
    if (state.showRays && v !== null) {
      const hit1 = { x: poleX, y: objTipY };
      const dir1 = normalizeVec(hit1.x - Fx, hit1.y - axisY);
      const end1 = rayBoundaryEnd(hit1, dir1);
      rays.push(arrowLine(objectX, objTipY, hit1.x, hit1.y, "var(--accent-amber)", false, 1.6));
      rays.push(arrowLine(hit1.x, hit1.y, end1.x, end1.y, "var(--accent-amber)", false, 1.6));
      const ext1 = clipSegmentWithin(hit1.x, hit1.y, rawImageX, rawImageTipY);
      rays.push(arrowLine(hit1.x, hit1.y, ext1.x, ext1.y, "var(--accent-amber)", true, 1.4));

      const dxIn = poleX - objectX;
      const dyIn = axisY - objTipY;
      const dir2 = normalizeVec(-dxIn, dyIn);
      const end2 = rayBoundaryEnd({ x: poleX, y: axisY }, dir2);
      rays.push(arrowLine(objectX, objTipY, poleX, axisY, "var(--accent-primary)", false, 1.6));
      rays.push(arrowLine(poleX, axisY, end2.x, end2.y, "var(--accent-primary)", false, 1.6));
      const ext2 = clipSegmentWithin(poleX, axisY, rawImageX, rawImageTipY);
      rays.push(arrowLine(poleX, axisY, ext2.x, ext2.y, "var(--accent-primary)", true, 1.4));
    }

    const imageNodes = [];
    if (v !== null) {
      imageNodes.push(verticalImageArrow(drawImageX, axisY, drawImageTipY, true));
      const labelOnRight = drawImageX <= 780;
      const labelX = labelOnRight ? clamp(drawImageX + 12, 130, 800) : clamp(drawImageX - 12, 150, 840);
      const labelY = clamp(drawImageTipY - 12, 142, 380);
      imageNodes.push(text("IMAGE (virtual, erect)", labelX, labelY, {
        fill: "var(--accent-success)",
        "font-size": 11,
        "font-weight": 700,
        "text-anchor": labelOnRight ? "start" : "end"
      }));
    }

    const nature = "virtual, erect, diminished";
    const vText = v === null ? "∞" : formatNumber(v);

    root.append(
      instrumentTitle("CONVEX MIRROR", "NEW CARTESIAN • DIVERGING MIRROR • LIGHT TRAVELS LEFT → RIGHT"),
      telemetryBar(`u = ${u} cm   v = ${vText} cm   f = ${state.focalLength} cm   m = ${v === null ? "—" : formatNumber(m, 2)}   ${nature}`),
      opticalBenchRail(),
      axisGuide(),
      signedRuler(poleX, scale),
      mirrorAssembly.group,
      ...focalMarkers,
      ...rays,
      ...imageNodes,
      handleG,
      text("OBJECT", clamp(objectX, 70, 890), objTipY - 14, { fill: "var(--accent-positive)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
      circle(poleX, axisY, 4, { fill: "var(--inst-brass)" }),
      text("P", poleX, axisY + 24, { fill: "var(--inst-brass)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }),
      text("CONVEX MIRROR", poleX + 24, Math.min(axisY - 112, mirrorAssembly.topY - 14), { fill: "var(--text-primary)", "font-size": 12, "font-weight": 600, "text-anchor": "middle" }),
      text(`u = ${u} cm`, clamp(objectX - 10, 100, 890), 516, { fill: "var(--text-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "end" }),
      text(`v = ${vText} cm`, clamp(drawImageX + 10, 60, 850), 516, { fill: "var(--accent-success)", "font-size": 12, "font-family": MONO, "text-anchor": "start" })
    );

    host.replaceChildren(root);
    return { ...state };
  }

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() {
      drag.destroy();
      bag.clear();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

export function mountOpticalPin(container, initialState = {}) {
  let state = { positionCm: -25, heightCm: 8, isImagePin: false, parallaxOffsetPx: 0, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  const poleX = 480;
  const scale = 6;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.positionCm = clampNumber(state.positionCm, -40, 40, -25);
    state.heightCm = clampNumber(state.heightCm, 1, 20, 8);
    state.isImagePin = Boolean(state.isImagePin);
    state.parallaxOffsetPx = finiteNumber(state.parallaxOffsetPx, 0);

    const root = svgRoot("0 0 960 560", `Optical pin at ${state.positionCm} centimetres`);
    currentSvg = root;

    const posX = poleX + state.positionCm * scale;
    const pinPx = clamp(state.heightCm * 12, 24, 240);
    const tipY = OPTICS_BENCH_Y - pinPx;
    const needleTopY = tipY + 28;
    const hasParallax = Math.abs(state.parallaxOffsetPx) > 1e-9;
    const ghostDelta = clamp(4 + Math.abs(state.parallaxOffsetPx) * 1.5, 10, 44);
    const pinColor = state.isImagePin ? "var(--inst-copper)" : "var(--inst-brass)";
    const tipColor = state.isImagePin ? "var(--accent-amber)" : "var(--accent-primary)";

    const ghostPins = hasParallax ? [-1, 1].map((side) => {
      const gx = posX + side * ghostDelta;
      return group({ class: "optics-pin-ghost", opacity: 0.55 }, [
        line(gx, OPTICS_BENCH_Y, gx, tipY, { stroke: "var(--accent-amber)", "stroke-width": 2, "stroke-dasharray": "4 3" }),
        path(`M ${gx - 4} ${tipY + 9} L ${gx} ${tipY} L ${gx + 4} ${tipY + 9} Z`, { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 1.4, "stroke-dasharray": "2 2" })
      ]);
    }) : [];

    const handleG = group({
      "data-interactive-handle": "optical-pin-position",
      tabindex: "0",
      role: "slider",
      "aria-label": "Optical pin position",
      "aria-valuemin": "-40",
      "aria-valuemax": "40",
      "aria-valuenow": state.positionCm.toFixed(1),
      style: "cursor: ew-resize;"
    }, [
      ...ghostPins,
      rect(posX - 32, OPTICS_BENCH_Y + 4, 64, 24, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.6 }),
      circle(posX - 21, OPTICS_BENCH_Y + 16, 3.2, { fill: "var(--inst-brass)" }),
      circle(posX + 21, OPTICS_BENCH_Y + 16, 3.2, { fill: "var(--inst-brass)" }),
      line(posX, OPTICS_BENCH_Y + 4, posX, needleTopY + 4, { stroke: pinColor, "stroke-width": 4.5, "stroke-linecap": "round" }),
      rect(posX - 7, needleTopY, 14, 10, { rx: 2.5, fill: "var(--inst-bezel-light)", stroke: "var(--inst-brass)", "stroke-width": 1 }),
      line(posX, needleTopY, posX, tipY + 8, { stroke: "var(--text-primary)", "stroke-width": 1.8, "stroke-linecap": "round" }),
      path(`M ${posX - 2.4} ${tipY + 8} L ${posX} ${tipY} L ${posX + 2.4} ${tipY + 8} Z`, { fill: "var(--text-primary)" }),
      circle(posX, tipY, 2.2, { fill: tipColor }),
      text(state.isImagePin ? "IMAGE PIN" : "OBJECT PIN", clamp(posX, 70, 890), Math.max(tipY - 12, 136), {
        fill: tipColor,
        "font-size": 11,
        "font-weight": 700,
        "text-anchor": "middle"
      })
    ]);

    const setPosition = (next) => {
      const clamped = clampNumber(roundToStep(next, 0.5), -40, 40, -25);
      if (Math.abs(clamped - state.positionCm) < 1e-9) return;
      render({ positionCm: clamped });
    };

    bindSliderHandle(bag, drag, handleG, () => currentSvg, {
      step: 0.5,
      coarseStep: 5,
      onDrag(pt) {
        setPosition((pt.x - poleX) / scale);
      },
      onKeyStep(delta) {
        if (delta === "min") setPosition(-40);
        else if (delta === "max") setPosition(40);
        else setPosition(state.positionCm + delta);
      }
    });

    const signedOffset = `${state.parallaxOffsetPx > 0 ? "+" : ""}${formatNumber(state.parallaxOffsetPx, 1)}`;
    const badgeText = hasParallax ? `PARALLAX ${signedOffset} px` : "NO PARALLAX";
    const badgeColor = hasParallax ? "var(--accent-amber)" : "var(--accent-success)";
    const badge = group({ class: "optics-parallax-badge" }, [
      rect(350, 136, 260, 34, { rx: 17, fill: "var(--bg-panel-elevated)", stroke: badgeColor, "stroke-width": 1.5 }),
      text(badgeText, 480, 158, { fill: badgeColor, "font-size": 13, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" })
    ]);

    const telemetry = `POSITION = ${state.positionCm.toFixed(1)} cm   HEIGHT = ${state.heightCm.toFixed(1)} cm   PIN: ${state.isImagePin ? "IMAGE" : "OBJECT"}   PARALLAX = ${signedOffset} px`;

    root.append(
      instrumentTitle("OPTICAL PIN", "OPTICAL BENCH RIDER • PARALLAX ALIGNMENT"),
      telemetryBar(telemetry),
      opticalBenchRail(),
      signedRuler(poleX, scale),
      badge,
      handleG,
      text(`x = ${state.positionCm.toFixed(1)} cm`, clamp(posX, 100, 860), 516, {
        fill: "var(--text-primary)",
        "font-size": 12,
        "font-family": MONO,
        "text-anchor": "middle"
      })
    );

    host.replaceChildren(root);
    return { ...state };
  }

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() {
      drag.destroy();
      bag.clear();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

function projectedImageArrow(centerX, centerY, imgPx, inverted, color, opacity, spread = 0, offsets = [[0, 0]]) {
  const baseY = inverted ? centerY - imgPx / 2 : centerY + imgPx / 2;
  const tipY = inverted ? centerY + imgPx / 2 : centerY - imgPx / 2;
  const head = clamp(imgPx * 0.28, 8, 15);
  const up = tipY < baseY;
  const nodes = [];
  for (const [dx, dy] of offsets) {
    const x = centerX + dx;
    const bY = baseY + dy;
    const tY = tipY + dy;
    const baseEdgeY = up ? tY + head : tY - head;
    nodes.push(group({ class: "optics-projected-arrow", opacity }, [
      line(x, bY, x, tY, { stroke: color, "stroke-width": 5 + spread * 0.35, "stroke-linecap": "round" }),
      path(`M ${x - 10 - spread * 0.3} ${baseEdgeY} L ${x} ${tY} L ${x + 10 + spread * 0.3} ${baseEdgeY} Z`, { fill: color }),
      spread > 0 ? circle(x, tY, spread * 0.55, { fill: color, opacity: 0.25 }) : null
    ]));
  }
  return nodes;
}

export function mountScreen(container, initialState = {}) {
  let state = { positionCm: 30, focusSharpness: 1, imageHeightCm: 4, inverted: true, brightness: 0.9, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  const poleX = 480;
  const scale = 6;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.positionCm = clampNumber(state.positionCm, -40, 40, 30);
    state.focusSharpness = clampNumber(state.focusSharpness, 0, 1, 1);
    state.imageHeightCm = clampNumber(state.imageHeightCm, 1, 10, 4);
    state.inverted = Boolean(state.inverted);
    state.brightness = clampNumber(state.brightness, 0, 1, 0.9);

    const root = svgRoot("0 0 960 560", `Observation screen at ${state.positionCm} centimetres`);
    currentSvg = root;

    const posX = poleX + state.positionCm * scale;
    const frame = { x: posX - 72, y: 180, w: 144, h: 168 };
    const glass = { x: posX - 62, y: 190, w: 124, h: 148 };
    const centerY = glass.y + glass.h / 2;
    const imgPx = clamp(state.imageHeightCm * 14, 20, 140);
    const isSharpLabel = state.focusSharpness >= 0.9;
    const blurAmount = clamp(1 - state.focusSharpness, 0, 1);
    const arrowOpacity = clamp(0.2 + 0.8 * state.brightness, 0.15, 1);
    const arrowColor = "var(--accent-positive)";

    let projected;
    if (blurAmount < 0.01) {
      projected = projectedImageArrow(posX, centerY, imgPx, state.inverted, arrowColor, arrowOpacity);
    } else {
      const spread = blurAmount * 16;
      const offsets = [];
      for (let i = -2; i <= 2; i += 1) {
        offsets.push([i * spread * 0.5, i * spread * 0.2]);
      }
      projected = projectedImageArrow(
        posX,
        centerY,
        imgPx,
        state.inverted,
        arrowColor,
        clamp(0.2 + 0.42 * state.brightness, 0.12, 0.62),
        spread,
        offsets
      );
    }

    const statusText = isSharpLabel ? "SHARP IMAGE" : "BLURRED — ADJUST POSITION";
    const statusColor = isSharpLabel ? "var(--accent-success)" : "var(--accent-fault)";
    const badgeW = isSharpLabel ? 152 : 244;
    const badgeCx = clamp(posX, 60 + badgeW / 2, 900 - badgeW / 2);

    const handleG = group({
      "data-interactive-handle": "screen-position",
      tabindex: "0",
      role: "slider",
      "aria-label": "Screen position",
      "aria-valuemin": "-40",
      "aria-valuemax": "40",
      "aria-valuenow": state.positionCm.toFixed(1),
      style: "cursor: ew-resize;"
    }, [
      line(posX, frame.y + frame.h, posX, OPTICS_BENCH_Y + 6, { stroke: "var(--inst-bezel-light)", "stroke-width": 5, opacity: 0.7 }),
      rect(posX - 56, OPTICS_BENCH_Y + 4, 112, 24, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.6 }),
      circle(posX - 40, OPTICS_BENCH_Y + 16, 3.2, { fill: "var(--inst-brass)" }),
      circle(posX + 40, OPTICS_BENCH_Y + 16, 3.2, { fill: "var(--inst-brass)" }),
      rect(frame.x, frame.y, frame.w, frame.h, { rx: 7, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.8 }),
      rect(glass.x, glass.y, glass.w, glass.h, { rx: 3, fill: "var(--inst-face)", stroke: "var(--inst-glass-stroke)", "stroke-width": 1.5 }),
      line(glass.x + 11, glass.y + 12, glass.x + 11, glass.y + glass.h - 12, { stroke: "var(--text-muted)", "stroke-width": 1, opacity: 0.3 }),
      line(glass.x + glass.w - 11, glass.y + 12, glass.x + glass.w - 11, glass.y + glass.h - 12, { stroke: "var(--text-muted)", "stroke-width": 1, opacity: 0.2 }),
      group({ class: "optics-projection" }, projected),
      group({ class: "optics-focus-badge" }, [
        rect(badgeCx - badgeW / 2, 138, badgeW, 30, { rx: 15, fill: "var(--bg-panel-elevated)", stroke: statusColor, "stroke-width": 1.5 }),
        text(statusText, badgeCx, 158, { fill: statusColor, "font-size": 12, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" })
      ])
    ]);

    const setPosition = (next) => {
      const clamped = clampNumber(roundToStep(next, 0.5), -40, 40, 30);
      if (Math.abs(clamped - state.positionCm) < 1e-9) return;
      render({ positionCm: clamped });
    };

    bindSliderHandle(bag, drag, handleG, () => currentSvg, {
      step: 0.5,
      coarseStep: 5,
      onDrag(pt) {
        setPosition((pt.x - poleX) / scale);
      },
      onKeyStep(delta) {
        if (delta === "min") setPosition(-40);
        else if (delta === "max") setPosition(40);
        else setPosition(state.positionCm + delta);
      }
    });

    const telemetry = `POSITION = ${state.positionCm.toFixed(1)} cm   IMAGE HEIGHT = ${state.imageHeightCm.toFixed(1)} cm   ${state.inverted ? "INVERTED" : "ERECT"}   BRIGHTNESS = ${formatNumber(state.brightness, 2)}`;

    root.append(
      instrumentTitle("SCREEN", "OPTICAL BENCH • IMAGE FOCUS"),
      telemetryBar(telemetry),
      opticalBenchRail(),
      signedRuler(poleX, scale),
      handleG,
      text(`x = ${state.positionCm.toFixed(1)} cm`, clamp(posX, 80, 880), 516, {
        fill: "var(--text-primary)",
        "font-size": 12,
        "font-family": MONO,
        "text-anchor": "middle"
      })
    );

    host.replaceChildren(root);
    return { ...state };
  }

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() {
      drag.destroy();
      bag.clear();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

export function computePrismAngles({ prismAngleDeg = 60, refractiveIndex = 1.5, angleIncidenceDeg = 45 } = {}) {
  const A = clampNumber(prismAngleDeg, 30, 75, 60);
  const n = clampNumber(refractiveIndex, 1.2, 2.2, 1.5);
  const i1 = clampNumber(angleIncidenceDeg, 0, 85, 45);
  const Ar = (A * Math.PI) / 180;
  const i1r = (i1 * Math.PI) / 180;
  const sinR1 = clamp(Math.sin(i1r) / n, -1, 1);
  const r1r = Math.asin(sinR1);
  const r1 = (r1r * 180) / Math.PI;
  const r2 = A - r1;
  const r2r = (r2 * Math.PI) / 180;
  const sinE = n * Math.sin(r2r);
  const sinHalfMin = n * Math.sin(Ar / 2);
  const deltaMinDeg = Math.abs(sinHalfMin) <= 1 ? (2 * Math.asin(sinHalfMin) - Ar) * (180 / Math.PI) : null;
  if (Math.abs(sinE) > 1) {
    return { prismAngleDeg: A, refractiveIndex: n, angleIncidenceDeg: i1, r1Deg: r1, r2Deg: r2, tir: true, emergentDeg: null, deviationDeg: null, deltaMinDeg };
  }
  const er = Math.asin(sinE);
  const emergentDeg = (er * 180) / Math.PI;
  const deviationDeg = i1 + emergentDeg - A;
  return { prismAngleDeg: A, refractiveIndex: n, angleIncidenceDeg: i1, r1Deg: r1, r2Deg: r2, tir: false, emergentDeg, deviationDeg, deltaMinDeg };
}

export function mountGlassPrism(container, initialState = {}) {
  let state = { prismAngleDeg: 60, refractiveIndex: 1.5, angleIncidenceDeg: 45, dispersion: false, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.prismAngleDeg = clampNumber(state.prismAngleDeg, 30, 75, 60);
    state.refractiveIndex = clampNumber(state.refractiveIndex, 1.2, 2.2, 1.5);
    state.angleIncidenceDeg = clampNumber(state.angleIncidenceDeg, 15, 80, 45);
    state.dispersion = state.dispersion === true;

    const angles = computePrismAngles(state);
    state = { ...state, ...angles };

    const cx = 480;
    const apexY = 174;
    const baseY = 432;
    const height = baseY - apexY;
    const halfAngleRad = ((state.prismAngleDeg / 2) * Math.PI) / 180;
    const halfBase = Math.min(200, height * Math.tan(halfAngleRad));
    const leftBase = { x: cx - halfBase, y: baseY };
    const rightBase = { x: cx + halfBase, y: baseY };
    const apex = { x: cx, y: apexY };

    // Outward unit normals for left and right faces
    const leftDir = { x: leftBase.x - apex.x, y: leftBase.y - apex.y };
    const leftLen = Math.hypot(leftDir.x, leftDir.y) || 1;
    const nLeft = { x: -leftDir.y / leftLen, y: leftDir.x / leftLen }; // points upper-left
    if (nLeft.x > 0) { nLeft.x = -nLeft.x; nLeft.y = -nLeft.y; }
    const rightDir = { x: rightBase.x - apex.x, y: rightBase.y - apex.y };
    const rightLen = Math.hypot(rightDir.x, rightDir.y) || 1;
    const nRight = { x: rightDir.y / rightLen, y: -rightDir.x / rightLen }; // points upper-right
    if (nRight.x < 0) { nRight.x = -nRight.x; nRight.y = -nRight.y; }

    // Entry point at 52% down left face
    const entry = { x: lerp(apex.x, leftBase.x, 0.52), y: lerp(apex.y, leftBase.y, 0.52) };
    const rot = (v, rad) => ({ x: v.x * Math.cos(rad) - v.y * Math.sin(rad), y: v.x * Math.sin(rad) + v.y * Math.cos(rad) });

    // Incident ray comes from upper-left relative to inward normal (-nLeft)
    const i1r = (state.angleIncidenceDeg * Math.PI) / 180;
    const incidentDir = rot(nLeft, -i1r); // outward toward source
    const incLen = 190;
    const srcPt = {
      x: clamp(entry.x + incidentDir.x * incLen, 90, cx - 24),
      y: clamp(entry.y + incidentDir.y * incLen, 134, 490)
    };

    // Helper to trace internal ray from entry -> right face for a given n
    const traceForN = (nVal) => {
      const a = computePrismAngles({ prismAngleDeg: state.prismAngleDeg, refractiveIndex: nVal, angleIncidenceDeg: state.angleIncidenceDeg });
      const r1r = (a.r1Deg * Math.PI) / 180;
      const inLeft = { x: -nLeft.x, y: -nLeft.y };
      const internalDir = rot(inLeft, -r1r); // bends toward base (downward)
      // Intersect entry + t * internalDir with right face apex + s * (rightBase - apex)
      const denom = internalDir.x * rightDir.y - internalDir.y * rightDir.x;
      const tRaw = Math.abs(denom) > 1e-6 ? ((apex.x - entry.x) * rightDir.y - (apex.y - entry.y) * rightDir.x) / denom : 120;
      const sRaw = Math.abs(denom) > 1e-6 ? ((apex.x - entry.x) * internalDir.y - (apex.y - entry.y) * internalDir.x) / denom : 0.6;
      const clampedS = clamp(sRaw, 0.12, 0.96);
      const exitPt = tRaw > 0 ? { x: lerp(apex.x, rightBase.x, clampedS), y: lerp(apex.y, rightBase.y, clampedS) } : { x: lerp(apex.x, rightBase.x, 0.6), y: lerp(apex.y, rightBase.y, 0.6) };
      if (a.tir) {
        const dot = internalDir.x * nRight.x + internalDir.y * nRight.y;
        const refDir = {
          x: internalDir.x - 2 * dot * nRight.x,
          y: internalDir.y - 2 * dot * nRight.y
        };
        let tLim = 130;
        if (refDir.x < -1e-6) tLim = Math.min(tLim, (leftBase.x + 12 - exitPt.x) / refDir.x);
        if (refDir.x > 1e-6) tLim = Math.min(tLim, (rightBase.x - 12 - exitPt.x) / refDir.x);
        if (refDir.y < -1e-6) tLim = Math.min(tLim, (apexY + 20 - exitPt.y) / refDir.y);
        if (refDir.y > 1e-6) tLim = Math.min(tLim, (baseY - 6 - exitPt.y) / refDir.y);
        tLim = Math.max(24, tLim);
        return {
          ...a,
          exitPt,
          refDir,
          endPt: { x: exitPt.x + refDir.x * tLim, y: exitPt.y + refDir.y * tLim }
        };
      }
      const er = (a.emergentDeg * Math.PI) / 180;
      const outDir = rot(nRight, er);
      return { ...a, exitPt, endPt: { x: clamp(exitPt.x + outDir.x * 220, exitPt.x + 30, 886), y: clamp(exitPt.y + outDir.y * 220, 134, 492) } };
    };

    const mainTrace = traceForN(state.refractiveIndex);
    const spectralBands = state.dispersion && !mainTrace.tir
      ? [
          { label: "R", dn: -0.02, color: "#ef4444" },
          { label: "O", dn: -0.01, color: "#f97316" },
          { label: "G", dn: 0, color: "#22c55e" },
          { label: "B", dn: 0.015, color: "#38bdf8" },
          { label: "V", dn: 0.03, color: "#a855f7" }
        ].map((band) => ({ ...band, trace: traceForN(clampNumber(state.refractiveIndex + band.dn, 1.2, 2.2, 1.5)) }))
      : [];

    const sourceHandle = group({
      "data-interactive-handle": "prism-incidence",
      tabindex: "0",
      role: "slider",
      "aria-label": "Prism angle of incidence",
      "aria-valuemin": "15",
      "aria-valuemax": "80",
      "aria-valuenow": state.angleIncidenceDeg.toFixed(0),
      style: "cursor: grab;"
    }, [
      circle(srcPt.x, srcPt.y, 12, { fill: "var(--accent-amber)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      circle(srcPt.x, srcPt.y, 4, { fill: "var(--inst-ink)" })
    ]);

    const setIncidence = (next) => {
      const clamped = clampNumber(roundToStep(next, 1), 15, 80, 45);
      if (clamped === state.angleIncidenceDeg) return;
      render({ angleIncidenceDeg: clamped });
    };

    bindSliderHandle(bag, drag, sourceHandle, () => currentSvg, {
      step: 1,
      coarseStep: 5,
      onDrag(pt) {
        const vx = pt.x - entry.x;
        const vy = pt.y - entry.y;
        const len = Math.hypot(vx, vy) || 1;
        const dot = clamp((vx / len) * nLeft.x + (vy / len) * nLeft.y, -1, 1);
        setIncidence((Math.acos(dot) * 180) / Math.PI);
      },
      onKeyStep(delta) {
        if (delta === "min") setIncidence(15);
        else if (delta === "max") setIncidence(80);
        else setIncidence(state.angleIncidenceDeg + delta);
      }
    });

    const telemetryText = mainTrace.tir
      ? `i = ${state.angleIncidenceDeg.toFixed(0)}°   •   r₁ = ${mainTrace.r1Deg.toFixed(1)}°   •   r₂ = ${mainTrace.r2Deg.toFixed(1)}°   •   TIR (n = ${state.refractiveIndex.toFixed(2)})   •   δₘ = ${mainTrace.deltaMinDeg === null ? "—" : `${mainTrace.deltaMinDeg.toFixed(2)}°`}`
      : `i = ${state.angleIncidenceDeg.toFixed(0)}°   •   r₁ = ${mainTrace.r1Deg.toFixed(1)}°   •   r₂ = ${mainTrace.r2Deg.toFixed(1)}°   •   e = ${mainTrace.emergentDeg.toFixed(1)}°   •   δ = ${mainTrace.deviationDeg.toFixed(2)}°   •   δₘ = ${mainTrace.deltaMinDeg === null ? "—" : `${mainTrace.deltaMinDeg.toFixed(2)}°`}`;

    const root = svgRoot("0 0 960 560", `Glass prism A=${state.prismAngleDeg}°, n=${state.refractiveIndex.toFixed(2)}, i=${state.angleIncidenceDeg}°`);
    currentSvg = root;

    root.append(
      instrumentTitle("GLASS PRISM", `DEVIATION & DISPERSION • A = ${state.prismAngleDeg}° • n = ${state.refractiveIndex.toFixed(2)}`),
      rect(65, 66, 830, 50, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(telemetryText, 480, 96, {
        fill: mainTrace.tir ? "var(--accent-fault)" : "var(--accent-amber)",
        "font-size": 13, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      // Optical base pad
      rect(140, 444, 680, 34, { rx: 10, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      // Prism glass body
      path(`M ${apex.x} ${apex.y} L ${rightBase.x} ${rightBase.y} L ${leftBase.x} ${leftBase.y} Z`, {
        fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2.6, "data-prism-body": "true"
      }),
      text(`A = ${state.prismAngleDeg}°`, apex.x, apex.y - 14, { fill: "var(--text-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      // Dashed normals at entry and exit faces
      line(entry.x + nLeft.x * 76, entry.y + nLeft.y * 76, entry.x - nLeft.x * 62, entry.y - nLeft.y * 62, {
        stroke: "var(--text-secondary)", "stroke-width": 1.2, "stroke-dasharray": "6 4 2 4"
      }),
      line(mainTrace.exitPt.x + nRight.x * 76, mainTrace.exitPt.y + nRight.y * 76, mainTrace.exitPt.x - nRight.x * 62, mainTrace.exitPt.y - nRight.y * 62, {
        stroke: "var(--text-secondary)", "stroke-width": 1.2, "stroke-dasharray": "6 4 2 4"
      }),
      // Incident ray
      arrowLine(srcPt.x, srcPt.y, entry.x, entry.y, "var(--accent-amber)", false, 2.2),
      text("Incident ray", clamp(srcPt.x - 10, 100, entry.x - 20), clamp(srcPt.y - 16, 140, 410), { fill: "var(--accent-amber)", "font-size": 12, "text-anchor": "middle" }),
      // Internal & emergent / spectral / TIR rays
      ...(spectralBands.length
        ? spectralBands.flatMap((b) => [
            line(entry.x, entry.y, b.trace.exitPt.x, b.trace.exitPt.y, { stroke: b.color, "stroke-width": 1.6, opacity: 0.8 }),
            group({ class: "spectral-ray", "data-band": b.label }, [arrowLine(b.trace.exitPt.x, b.trace.exitPt.y, b.trace.endPt.x, b.trace.endPt.y, b.color, false, 1.9)])
          ])
        : [
            line(entry.x, entry.y, mainTrace.exitPt.x, mainTrace.exitPt.y, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
            group({ class: mainTrace.tir ? "tir-ray" : "emergent-ray" }, [
              arrowLine(mainTrace.exitPt.x, mainTrace.exitPt.y, mainTrace.endPt.x, mainTrace.endPt.y, mainTrace.tir ? "var(--accent-fault)" : "var(--accent-primary)", false, 2.2)
            ])
          ]),
      ...(mainTrace.tir
        ? [
            rect(590, 210, 250, 56, { rx: 10, fill: "var(--bg-app)", stroke: "var(--accent-fault)", "stroke-width": 1.6 }),
            text("TOTAL INTERNAL REFLECTION", 715, 236, { fill: "var(--accent-fault)", "font-size": 13, "font-weight": 700, "text-anchor": "middle" }),
            text(`r₂ = ${mainTrace.r2Deg.toFixed(1)}° > i_c`, 715, 254, { fill: "var(--accent-fault)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" })
          ]
        : [
            text(state.dispersion ? "Spectrum (ROYGBV)" : "Emergent ray", clamp(mainTrace.endPt.x - 10, 620, 860), state.dispersion ? clamp((spectralBands[0]?.trace.endPt.y ?? mainTrace.endPt.y) - 28, 144, 380) : clamp(mainTrace.endPt.y - 44, 146, 400), {
              fill: state.dispersion ? "var(--text-primary)" : "var(--accent-primary)", "font-size": 12, "text-anchor": "end"
            })
          ]),
      sourceHandle,
      text("Drag source dot or use ←/→ to vary incidence i", 480, 514, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );

    host.replaceChildren(root);
    return { ...state };
  }

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() { drag.destroy(); bag.clear(); host.remove(); },
    getState: () => ({ ...state })
  };
}

export function computeGlassSlabMetrics({ thicknessCm = 6, refractiveIndex = 1.5, angleIncidenceDeg = 40 } = {}) {
  const t = clampNumber(thicknessCm, 2, 12, 6);
  const n = clampNumber(refractiveIndex, 1.2, 2.2, 1.5);
  const iDeg = clampNumber(angleIncidenceDeg, 0, 80, 40);
  const ir = (iDeg * Math.PI) / 180;
  const sinR = clamp(Math.sin(ir) / n, -1, 1);
  const rr = Math.asin(sinR);
  const rDeg = (rr * 180) / Math.PI;
  const lateralShiftCm = Math.abs(Math.cos(rr)) > 1e-6 ? t * Math.sin(ir - rr) / Math.cos(rr) : 0;
  return { thicknessCm: t, refractiveIndex: n, angleIncidenceDeg: iDeg, refractedDeg: rDeg, emergentDeg: iDeg, lateralShiftCm };
}

export function mountGlassSlab(container, initialState = {}) {
  let state = { thicknessCm: 6, refractiveIndex: 1.5, angleIncidenceDeg: 40, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    const m = computeGlassSlabMetrics(state);
    state = { ...state, ...m };

    const pxPerCm = 20;
    const slabH = clamp(m.thicknessCm * pxPerCm, 64, 210);
    const slabTop = 292 - slabH / 2;
    const slabBot = 292 + slabH / 2;
    const slabLeft = 220;
    const slabRight = 740;

    const ir = (m.angleIncidenceDeg * Math.PI) / 180;
    const rr = (m.refractedDeg * Math.PI) / 180;
    const entryX = 390;
    const entryY = slabTop;
    const incLen = 128;
    const srcX = entryX - incLen * Math.sin(ir);
    const srcY = entryY - incLen * Math.cos(ir);

    const exitX = entryX + slabH * Math.tan(rr);
    const exitY = slabBot;
    const emLen = 122;
    const emX = exitX + emLen * Math.sin(ir);
    const emY = exitY + emLen * Math.cos(ir);

    // Straight continuation of incident ray proving emergent ray is parallel
    const contEndX = entryX + (slabH + emLen * Math.cos(ir)) * Math.tan(ir);
    const contEndY = exitY + emLen * Math.cos(ir);

    // Perpendicular lateral-shift segment from emergent ray to straight continuation
    const shiftPx = m.lateralShiftCm * pxPerCm;
    const p1x = exitX + 46 * Math.sin(ir);
    const p1y = exitY + 46 * Math.cos(ir);
    const p2x = p1x + shiftPx * Math.cos(ir);
    const p2y = p1y - shiftPx * Math.sin(ir);

    const sourceHandle = group({
      "data-interactive-handle": "slab-incidence",
      tabindex: "0",
      role: "slider",
      "aria-label": "Glass slab angle of incidence",
      "aria-valuemin": "0",
      "aria-valuemax": "80",
      "aria-valuenow": m.angleIncidenceDeg.toFixed(0),
      style: "cursor: grab;"
    }, [
      circle(srcX, srcY, 12, { fill: "var(--accent-amber)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      circle(srcX, srcY, 4, { fill: "var(--inst-ink)" })
    ]);

    const setIncidence = (next) => {
      const clamped = clampNumber(roundToStep(next, 1), 0, 80, 40);
      if (clamped === m.angleIncidenceDeg) return;
      render({ angleIncidenceDeg: clamped });
    };

    bindSliderHandle(bag, drag, sourceHandle, () => currentSvg, {
      step: 1,
      coarseStep: 5,
      onDrag(pt) {
        const ang = (Math.atan2(Math.max(0, entryX - pt.x), Math.max(1, entryY - pt.y)) * 180) / Math.PI;
        setIncidence(ang);
      },
      onKeyStep(delta) {
        if (delta === "min") setIncidence(0);
        else if (delta === "max") setIncidence(80);
        else setIncidence(m.angleIncidenceDeg + delta);
      }
    });

    const root = svgRoot("0 0 960 560", `Glass slab t=${m.thicknessCm} cm, n=${m.refractiveIndex.toFixed(2)}, lateral shift d=${m.lateralShiftCm.toFixed(3)} cm`);
    currentSvg = root;

    root.append(
      instrumentTitle("RECTANGULAR GLASS SLAB", `LATERAL DISPLACEMENT • n = ${m.refractiveIndex.toFixed(2)} • e = i`),
      rect(65, 66, 830, 50, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(`i = ${m.angleIncidenceDeg.toFixed(0)}°   •   r = ${m.refractedDeg.toFixed(2)}°   •   e = ${m.emergentDeg.toFixed(0)}°   •   t = ${m.thicknessCm.toFixed(1)} cm   •   d = ${m.lateralShiftCm.toFixed(3)} cm`, 480, 96, {
        fill: "var(--accent-amber)", "font-size": 13, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      // Glass slab
      rect(slabLeft, slabTop, slabRight - slabLeft, slabH, { rx: 4, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2.6, "data-slab-body": "true" }),
      text(`GLASS (n = ${m.refractiveIndex.toFixed(2)})`, 650, slabTop + 26, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      // Thickness bracket on left side of slab
      line(slabLeft - 24, slabTop, slabLeft - 24, slabBot, { stroke: "var(--text-secondary)", "stroke-width": 1.4 }),
      line(slabLeft - 30, slabTop, slabLeft - 18, slabTop, { stroke: "var(--text-secondary)", "stroke-width": 1.4 }),
      line(slabLeft - 30, slabBot, slabLeft - 18, slabBot, { stroke: "var(--text-secondary)", "stroke-width": 1.4 }),
      text(`t = ${m.thicknessCm.toFixed(1)} cm`, slabLeft - 36, 296, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "end" }),
      // Dashed normals at entry and exit
      line(entryX, slabTop - 56, entryX, slabTop + 62, { stroke: "var(--text-secondary)", "stroke-width": 1.2, "stroke-dasharray": "6 4 2 4" }),
      line(exitX, slabBot - 62, exitX, slabBot + 56, { stroke: "var(--text-secondary)", "stroke-width": 1.2, "stroke-dasharray": "6 4 2 4" }),
      // Straight continuation of incident ray (dashed)
      line(entryX, entryY, clamp(contEndX, 120, 880), clamp(contEndY, slabBot, 492), {
        stroke: "var(--accent-amber)", "stroke-width": 1.4, "stroke-dasharray": "6 5", opacity: 0.65, class: "incident-continuation"
      }),
      // Incident, internal refracted, and parallel emergent rays
      arrowLine(srcX, srcY, entryX, entryY, "var(--accent-amber)", false, 2.2),
      arrowLine(entryX, entryY, exitX, exitY, "var(--accent-primary)", false, 2.2),
      group({ class: "emergent-ray" }, [arrowLine(exitX, exitY, clamp(emX, 120, 880), clamp(emY, slabBot, 492), "var(--accent-success)", false, 2.2)]),
      // Lateral displacement bracket d
      m.lateralShiftCm > 0.05 ? group({ class: "lateral-shift-bracket" }, [
        line(p1x, p1y, p2x, p2y, { stroke: "var(--accent-fault)", "stroke-width": 2.2 }),
        circle(p1x, p1y, 3, { fill: "var(--accent-fault)" }),
        circle(p2x, p2y, 3, { fill: "var(--accent-fault)" }),
        text(`d = ${m.lateralShiftCm.toFixed(2)} cm`, Math.max(p1x, p2x) + 12, (p1y + p2y) / 2 + 4, { fill: "var(--accent-fault)", "font-size": 12, "font-family": MONO })
      ]) : null,
      text("Incident ray", srcX - 14, srcY + 6, { fill: "var(--accent-amber)", "font-size": 12, "text-anchor": "end" }),
      text("Emergent ray (e = i)", clamp(emX + 16, exitX + 30, 860), clamp(emY, slabBot + 24, 488), { fill: "var(--accent-success)", "font-size": 12 }),
      sourceHandle,
      text("Drag source dot or use ←/→ to vary incidence i", 480, 524, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );

    host.replaceChildren(root);
    return { ...state };
  }

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() { drag.destroy(); bag.clear(); host.remove(); },
    getState: () => ({ ...state })
  };
}

export function computeSingleSlitMetrics({ slitWidthMm = 0.2, wavelengthNm = 633, screenDistanceM = 1.0 } = {}) {
  const aMm = clampNumber(slitWidthMm, 0.05, 1.0, 0.2);
  const lambdaNm = clampNumber(wavelengthNm, 400, 700, 633);
  const dM = clampNumber(screenDistanceM, 0.3, 3.0, 1.0);
  const aM = aMm * 1e-3;
  const lambdaM = lambdaNm * 1e-9;
  const centralMaxWidthMm = (2 * lambdaM * dM / aM) * 1e3;
  const halfAngleRad = lambdaM / aM;
  return { slitWidthMm: aMm, wavelengthNm: lambdaNm, screenDistanceM: dM, centralMaxWidthMm, halfAngleRad };
}

export function mountSlitDiffractionRig(container, initialState = {}) {
  let state = { slitWidthMm: 0.2, wavelengthNm: 633, screenDistanceM: 1.0, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  host.style.cssText = "position:relative;width:100%;max-width:960px;margin:0 auto;";
  const svgLayer = document.createElement("div");
  svgLayer.style.cssText = "position:relative;z-index:1;";
  const canvas = document.createElement("canvas");
  canvas.className = "instrument-canvas diffraction-canvas";
  canvas.setAttribute("aria-label", "Single-slit Fraunhofer diffraction fringe pattern and intensity curve");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  host.append(svgLayer, canvas);
  container.append(host);

  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  let disposed = false;

  const drawCanvas = (targetCanvas = canvas, rawW, rawH) => {
    if (disposed) return;
    const cssW = Math.max(120, rawW || targetCanvas.clientWidth || 960);
    const cssH = Math.max(70, rawH || targetCanvas.clientHeight || 560);
    const { ctx } = prepareCanvasFrame(targetCanvas, cssW, cssH);
    ctx.clearRect(0, 0, cssW, cssH);

    // Uniform xMidYMid meet mapping into 960x560 coordinate frame
    const scale = Math.min(cssW / 960, cssH / 560);
    const offX = (cssW - 960 * scale) / 2;
    const offY = (cssH - 560 * scale) / 2;
    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    const m = computeSingleSlitMetrics(state);
    const [cr, cg, cb] = wavelengthToRgb(m.wavelengthNm);
    const axisY = 300;
    const topY = 152;
    const botY = 448;
    const spanY = botY - topY;
    // Physical viewing window ±12 mm across screen height
    const halfWindowMm = 12;

    // 1. Diffraction fringe band inside screen frame (x = 594..656)
    ctx.save();
    ctx.beginPath();
    ctx.rect(594, topY, 62, spanY);
    ctx.clip();
    const step = 2;
    for (let y = topY; y < botY; y += step) {
      const yMm = ((y - axisY) / (spanY / 2)) * halfWindowMm;
      const beta = (Math.PI * (m.slitWidthMm * 1e-3) * (yMm * 1e-3)) / ((m.wavelengthNm * 1e-9) * m.screenDistanceM);
      const sinc = Math.abs(beta) < 1e-4 ? 1 : Math.sin(beta) / beta;
      const intensity = sinc * sinc;
      ctx.fillStyle = `rgb(${Math.round(cr * intensity)}, ${Math.round(cg * intensity)}, ${Math.round(cb * intensity)})`;
      ctx.fillRect(594, y, 62, step + 0.5);
    }
    ctx.restore();

    // 2. Intensity curve I(y) = I0 (sin(β)/β)^2 inside plot box (x = 698..892)
    ctx.save();
    ctx.beginPath();
    ctx.rect(698, topY, 194, spanY);
    ctx.clip();
    const gridCol = getCssVar("--border-subtle", "");
    ctx.strokeStyle = gridCol;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(704, topY);
    ctx.lineTo(704, botY);
    ctx.moveTo(704, axisY);
    ctx.lineTo(886, axisY);
    ctx.stroke();

    ctx.strokeStyle = `rgb(${cr}, ${cg}, ${cb})`;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    for (let y = topY; y <= botY; y += 2) {
      const yMm = ((y - axisY) / (spanY / 2)) * halfWindowMm;
      const beta = (Math.PI * (m.slitWidthMm * 1e-3) * (yMm * 1e-3)) / ((m.wavelengthNm * 1e-9) * m.screenDistanceM);
      const sinc = Math.abs(beta) < 1e-4 ? 1 : Math.sin(beta) / beta;
      const intensity = sinc * sinc;
      const px = 704 + intensity * 172;
      if (y === topY) ctx.moveTo(px, y);
      else ctx.lineTo(px, y);
    }
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  };

  const lifecycle = withCanvasLifecycle(canvas, (target, w, h) => drawCanvas(target, w, h), { animate: false });
  const stopResizeObserver = observeCanvasResize(canvas, () => {
    if (!disposed) lifecycle.resize();
  });

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    const m = computeSingleSlitMetrics(state);
    state = { ...state, ...m };

    const [cr, cg, cb] = wavelengthToRgb(m.wavelengthNm);
    const beamColor = `rgb(${cr}, ${cg}, ${cb})`;
    const axisY = 300;
    const slitX = 320;
    const gapPx = clamp(m.slitWidthMm * 44, 6, 46);

    const jawHandle = group({
      "data-interactive-handle": "slit-width",
      tabindex: "0",
      role: "slider",
      "aria-label": "Single slit width",
      "aria-valuemin": "0.05",
      "aria-valuemax": "1.0",
      "aria-valuenow": m.slitWidthMm.toFixed(2),
      style: "cursor: ns-resize;"
    }, [
      rect(slitX - 10, axisY - gapPx / 2 - 18, 20, 18, { rx: 3, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.6 }),
      rect(slitX - 10, axisY + gapPx / 2, 20, 18, { rx: 3, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.6 })
    ]);

    const setWidth = (next) => {
      const clamped = clampNumber(roundToStep(next, 0.05), 0.05, 1.0, 0.2);
      if (Math.abs(clamped - m.slitWidthMm) < 1e-9) return;
      render({ slitWidthMm: clamped });
    };

    bindSliderHandle(bag, drag, jawHandle, () => currentSvg, {
      step: 0.05,
      coarseStep: 0.1,
      onDrag(pt) {
        const halfGap = Math.abs(pt.y - axisY);
        setWidth((halfGap * 2) / 44);
      },
      onKeyStep(delta) {
        if (delta === "min") setWidth(0.05);
        else if (delta === "max") setWidth(1.0);
        else setWidth(m.slitWidthMm + delta);
      }
    });

    const root = svgRoot("0 0 960 560", `Single-slit diffraction a=${m.slitWidthMm.toFixed(2)} mm, λ=${m.wavelengthNm} nm, central max w=${m.centralMaxWidthMm.toFixed(2)} mm`);
    currentSvg = root;

    root.append(
      instrumentTitle("SINGLE-SLIT DIFFRACTION RIG", `FRAUNHOFER PATTERN • I(β) = I₀ (sin β / β)²`),
      rect(65, 66, 830, 50, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(`λ = ${m.wavelengthNm.toFixed(0)} nm   •   a = ${m.slitWidthMm.toFixed(2)} mm   •   D = ${m.screenDistanceM.toFixed(2)} m   •   Central max w = ${m.centralMaxWidthMm.toFixed(2)} mm`, 480, 96, {
        fill: "var(--accent-primary)", "font-size": 13, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      // Optical bench base
      rect(64, 466, 832, 30, { rx: 8, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      // Optical axis
      line(100, axisY, 590, axisY, { stroke: "var(--text-secondary)", "stroke-width": 1, "stroke-dasharray": "8 4 2 4" }),
      // Laser source
      rect(84, axisY - 22, 108, 44, { rx: 8, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      circle(192, axisY, 6, { fill: beamColor }),
      text("LASER", 138, axisY + 5, { fill: "var(--text-primary)", "font-size": 12, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      // Collimated beam into slit & diverging cone to screen
      rect(194, axisY - Math.max(4, gapPx / 2), slitX - 194, Math.max(8, gapPx), { fill: beamColor, opacity: 0.24 }),
      path(`M ${slitX} ${axisY - gapPx / 2} L 592 ${180} L 592 ${420} L ${slitX} ${axisY + gapPx / 2} Z`, { fill: beamColor, opacity: 0.14 }),
      // Barrier plate with slit aperture
      rect(slitX - 6, 152, 12, Math.max(8, axisY - gapPx / 2 - 152), { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
      rect(slitX - 6, axisY + gapPx / 2, 12, Math.max(8, 448 - (axisY + gapPx / 2)), { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.6 }),
      jawHandle,
      text(`a = ${m.slitWidthMm.toFixed(2)} mm`, slitX, 140, { fill: "var(--inst-brass)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`D = ${m.screenDistanceM.toFixed(2)} m`, 456, 454, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      // Viewing screen frame (Canvas paints diffraction fringe inside 594..656, 152..448)
      rect(590, 148, 70, 304, { rx: 6, fill: "var(--bg-app)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      text("FRINGES", 625, 140, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      // Intensity plot frame (Canvas paints curve inside 698..892, 152..448)
      rect(694, 148, 202, 304, { rx: 6, fill: "var(--bg-app)", stroke: "var(--border-subtle)", "stroke-width": 1.6 }),
      text("I(y) / I₀", 795, 140, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      text("Drag brass slit jaws or use ↑/↓ to adjust slit width a", 480, 524, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );

    svgLayer.replaceChildren(root);
    lifecycle.resize();
    drawCanvas(canvas);
    return { ...state };
  }

  render();
  lifecycle.start();
  return {
    element: host,
    render,
    resize: () => lifecycle.resize(),
    destroy() {
      disposed = true;
      drag.destroy();
      bag.clear();
      stopResizeObserver();
      lifecycle.destroy();
      host.remove();
    },
    getState: () => ({ ...state })
  };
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
