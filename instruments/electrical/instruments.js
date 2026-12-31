import {
  group, rect, circle, line, path, text, svgRoot, clamp, lerp,
  linearTicks, brassTerminal, instrumentTitle, formatNumber
} from "../instrument_utils.js";
import { calculateMeterBridge, clampNumber, finiteNumber } from "../instrument_math.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../core/canvas_utils.js";

const INK = "var(--inst-ink)";
const MONO = "var(--font-mono)";
const BENCH_VB = "0 0 960 560";

function getCssVar(name, fallback = "") {
  try {
    if (typeof document !== "undefined" && document.documentElement && typeof getComputedStyle === "function") {
      const raw = getComputedStyle(document.documentElement).getPropertyValue(name);
      const trimmed = typeof raw === "string" ? raw.trim() : "";
      if (trimmed) return trimmed;
    }
  } catch { /* ignore */ }
  return fallback;
}

function polar(cx, cy, radius, degrees) {
  const radians = degrees * Math.PI / 180;
  return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
}

function arcPath(cx, cy, radius, start, end) {
  const a = polar(cx, cy, radius, start);
  const b = polar(cx, cy, radius, end);
  return `M ${a.x} ${a.y} A ${radius} ${radius} 0 ${end - start > 180 ? 1 : 0} 1 ${b.x} ${b.y}`;
}

export function getMeterDecimalPlaces(range, explicitPrecision) {
  if (Number.isInteger(explicitPrecision) && explicitPrecision >= 0 && explicitPrecision <= 4) {
    return explicitPrecision;
  }
  const safeRange = Math.max(0.001, finiteNumber(range, 2));
  if (safeRange < 1) return 3;
  if (safeRange <= 2) return 2;
  if (safeRange <= 20) return 1;
  return 0;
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

function analogMeterSvg({
  title, subtitle, unit, range = 2, centerZero = false, value = 0, overload = false, precision
}) {
  const cx = 480;
  const cy = 374;
  const startAngle = 200;
  const endAngle = 340;
  const safeRange = Math.max(0.001, finiteNumber(range, 2));
  const safeValue = finiteNumber(value, 0);
  const valueDigits = getMeterDecimalPlaces(safeRange, precision);
  const scaleDigits = safeRange < 1 ? 2 : safeRange <= 2 ? 1 : (Number.isInteger(safeRange) ? 0 : 1);
  const rangeDigits = Number.isInteger(safeRange) ? 0 : (safeRange < 1 ? 2 : 1);
  const minVal = centerZero ? -safeRange : 0;
  const maxVal = safeRange;
  const normalized = centerZero ? (safeValue + safeRange) / (2 * safeRange) : safeValue / safeRange;
  const t = clamp(normalized, 0, 1);
  const needleAngle = lerp(startAngle, endAngle, t);
  const tip = polar(cx, cy, 204, needleAngle);
  const root = svgRoot(BENCH_VB, `${title}: ${formatNumber(safeValue, valueDigits)} ${unit}`);

  const scale = group({ class: "analog-scale" });
  scale.append(path(arcPath(cx, cy, 224, startAngle, endAngle), { fill: "none", stroke: INK, "stroke-width": 2.4 }));
  scale.append(path(arcPath(cx, cy, 206, startAngle, endAngle), { fill: "none", stroke: INK, "stroke-width": 1, opacity: 0.65 }));

  const intervals = 20;
  for (let index = 0; index <= intervals; index += 1) {
    const angle = lerp(startAngle, endAngle, index / intervals);
    const major = index % 2 === 0;
    const outer = polar(cx, cy, 224, angle);
    const inner = polar(cx, cy, major ? 194 : 210, angle);
    scale.append(line(outer.x, outer.y, inner.x, inner.y, { stroke: INK, "stroke-width": major ? 1.8 : 1 }));
    if (major) {
      const slot = index / 2;
      const raw = centerZero ? -safeRange + (2 * safeRange * slot / 10) : safeRange * slot / 10;
      const label = polar(cx, cy, 240, angle);
      scale.append(text(raw.toFixed(scaleDigits), label.x, label.y + 6, {
        fill: INK, "font-size": 16, "font-family": MONO, "text-anchor": "middle", class: "scale-number"
      }));
    }
  }
  scale.append(text(unit, 628, 362, { fill: INK, "font-size": 20, "font-weight": 700, "text-anchor": "middle" }));

  const needleColor = overload ? "var(--accent-fault)" : INK;
  const readoutText = overload ? "OVERLOAD - REDUCE INPUT" : `${formatNumber(safeValue, valueDigits)} ${unit}`;

  const needleHandle = group({
    "data-interactive-handle": "meter-needle",
    tabindex: "0",
    role: "slider",
    "aria-label": `${title} needle input`,
    "aria-valuemin": String(minVal),
    "aria-valuemax": String(maxVal),
    "aria-valuenow": formatNumber(safeValue, valueDigits),
    style: "cursor: grab;"
  }, [
    line(cx, cy, tip.x, tip.y, { stroke: needleColor, "stroke-width": 2.8, "stroke-linecap": "round" }),
    path(`M ${cx - 6} ${cy + 5} L ${tip.x} ${tip.y} L ${cx + 6} ${cy + 5} Z`, { fill: needleColor, opacity: 0.92 }),
    circle(tip.x, tip.y, 12, { fill: "transparent" }),
    circle(cx, cy, 16, { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    circle(cx, cy, 7, { fill: "var(--inst-brass)" })
  ]);

  root.append(
    instrumentTitle(title, subtitle),
    rect(100, 82, 760, 412, { rx: 28, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
    rect(112, 92, 736, 392, { rx: 22, fill: "none", stroke: "#77869a", "stroke-width": 1.2, opacity: 0.45 }),
    rect(142, 118, 676, 282, { rx: 120, fill: "var(--inst-face)", stroke: "#b9b2a5", "stroke-width": 2.5 }),
    path("M 190 292 Q 480 68 770 292", { fill: "none", stroke: "#fff", "stroke-width": 6, opacity: 0.22 }),
    path(arcPath(cx, cy, 188, startAngle + 4, endAngle - 4), { fill: "none", stroke: "#8d8679", "stroke-width": 1.2, "stroke-dasharray": "2 6", opacity: 0.65 }),
    scale,
    needleHandle,
    rect(318, 414, 324, 38, { rx: 8, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    text(readoutText, cx, 439, {
      fill: overload ? "var(--accent-fault)" : "var(--accent-primary)",
      "font-size": 18,
      "font-weight": 700,
      "font-family": MONO,
      "text-anchor": "middle",
      class: "telemetry"
    }),
    brassTerminal(162, 464, "", "−"),
    brassTerminal(798, 464, "", "+"),
    text(`RANGE ${centerZero ? "±" : "0–"}${formatNumber(safeRange, rangeDigits)} ${unit}`, cx, 530, {
      fill: "var(--text-secondary)", "font-size": 15, "font-family": MONO, "text-anchor": "middle"
    })
  );
  return { root, handle: needleHandle, cx, cy, startAngle, endAngle, minVal, maxVal, valueDigits };
}

function makeAnalogInstrument({ title, subtitle, unit, defaultRange, centerZero = false }) {
  return function mountAnalogMeter(container, initialState = {}) {
    let state = { range: defaultRange, value: 0, ...initialState };
    const host = document.createElement("div");
    host.className = "instrument-mount";
    container.append(host);
    const bag = createListenerBag();
    const drag = createDragController();
    let currentSvg = null;

    function render(patch = {}) {
      bag.clear();
      state = { ...state, ...patch };
      state.range = clampNumber(state.range, 0.001, 1000, defaultRange);
      state.value = clampNumber(state.value, -1000, 1000, 0);
      state.overload = Math.abs(state.value) > state.range + 1e-9;

      const built = analogMeterSvg({ title, subtitle, unit, ...state, centerZero });
      currentSvg = built.root;
      const step = Math.pow(10, -built.valueDigits);
      const setValue = (nextVal) => {
        const clamped = clampNumber(roundToStep(nextVal, step), built.minVal, built.maxVal, 0);
        if (Math.abs(clamped - state.value) < 1e-12) return;
        render({ value: clamped });
      };

      bindSliderHandle(bag, drag, built.handle, () => currentSvg, {
        step,
        coarseStep: step * 5,
        onDrag(pt) {
          const degRaw = (Math.atan2(pt.y - built.cy, pt.x - built.cx) * 180) / Math.PI;
          const deg = degRaw < 0 ? degRaw + 360 : degRaw;
          const clampedDeg = clamp(deg < 90 ? 360 : deg, built.startAngle, built.endAngle);
          const frac = (clampedDeg - built.startAngle) / (built.endAngle - built.startAngle);
          setValue(lerp(built.minVal, built.maxVal, frac));
        },
        onKeyStep(delta) {
          if (delta === "min") setValue(built.minVal);
          else if (delta === "max") setValue(built.maxVal);
          else setValue(state.value + delta);
        }
      });

      host.replaceChildren(built.root);
      return state;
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
  };
}

export const mountAnalogAmmeter = makeAnalogInstrument({ title: "ANALOG AMMETER", subtitle: "MOVING-COIL • DC AMMETER", unit: "A", defaultRange: 2 });
export const mountAnalogVoltmeter = makeAnalogInstrument({ title: "ANALOG VOLTMETER", subtitle: "MOVING-COIL • DC VOLTMETER", unit: "V", defaultRange: 10 });
export const mountCenterZeroGalvanometer = makeAnalogInstrument({ title: "CENTRE-ZERO GALVANOMETER", subtitle: "NULL DETECTOR • CENTRE ZERO", unit: "div", defaultRange: 10, centerZero: true });

export function mountSlidingRheostat(container, initialState = {}) {
  let state = { resistance: 12, maxResistance: 20, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.maxResistance = clampNumber(state.maxResistance, 1, 10000, 20);
    state.resistance = clampNumber(state.resistance, 0, state.maxResistance, 0);
    const digits = state.maxResistance <= 2 ? 2 : (state.maxResistance <= 50 ? 1 : 0);
    const root = svgRoot(BENCH_VB, `Sliding rheostat set to ${formatNumber(state.resistance, digits)} ohms`);
    currentSvg = root;
    const leftX = 180;
    const rightX = 780;
    const sliderX = lerp(leftX, rightX, state.resistance / state.maxResistance);

    const coil = [];
    for (let index = 0; index <= 52; index += 1) {
      const x = lerp(leftX, rightX, index / 52);
      coil.push(`${index ? "L" : "M"} ${x} ${248 + (index % 2 ? -18 : 18)}`);
    }

    const scaleLabels = Array.from({ length: 5 }, (_, index) => {
      const value = (state.maxResistance * index) / 4;
      const label = Number.isInteger(value) ? String(value) : value.toFixed(1);
      return text(label, lerp(leftX, rightX, index / 4), 400, {
        fill: "var(--text-secondary)", "font-size": 14, "font-family": MONO, "text-anchor": "middle", class: "scale-number"
      });
    });

    const handleG = group({
      "data-interactive-handle": "rheostat-slider",
      tabindex: "0",
      role: "slider",
      "aria-label": "Rheostat sliding contact",
      "aria-valuemin": "0",
      "aria-valuemax": String(state.maxResistance),
      "aria-valuenow": formatNumber(state.resistance, digits),
      style: "cursor: ew-resize;"
    }, [
      line(sliderX, 152, sliderX, 344, { stroke: "var(--inst-bezel-light)", "stroke-width": 8 }),
      rect(sliderX - 32, 128, 64, 42, { rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2.5 }),
      circle(sliderX, 149, 8, { fill: "var(--inst-brass)" }),
      circle(sliderX, 344, 6, { fill: "var(--accent-positive)" }),
      text("Sliding contact", clamp(sliderX, 160, 800), 112, { fill: "var(--text-secondary)", "font-size": 14, "text-anchor": "middle" })
    ]);

    root.append(
      instrumentTitle("SLIDING RHEOSTAT", `PORCELAIN CORE • 0–${Number.isInteger(state.maxResistance) ? state.maxResistance : state.maxResistance.toFixed(1)} Ω WOUND WIRE`),
      rect(112, 178, 736, 156, { rx: 64, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 6 }),
      rect(144, 194, 672, 22, { rx: 11, fill: "#fff", opacity: 0.35 }),
      rect(120, 326, 26, 112, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }),
      rect(814, 326, 26, 112, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }),
      rect(100, 434, 760, 26, { rx: 6, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      path(coil.join(" "), { fill: "none", stroke: "var(--inst-copper)", "stroke-width": 3.5 }),
      linearTicks({ x1: leftX, y1: 362, x2: rightX, y2: 362, count: 20, majorEvery: 5, majorLength: 16, minorLength: 9, attrs: { stroke: "var(--text-secondary)" } }),
      ...scaleLabels,
      text("Ω", rightX + 26, 400, { fill: "var(--text-secondary)", "font-size": 15, "font-family": MONO }),
      brassTerminal(146, 256, ""),
      brassTerminal(814, 256, ""),
      text("A", 146, 290, { fill: INK, "font-size": 14, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text("B", 814, 290, { fill: INK, "font-size": 14, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      path(`M ${sliderX} 344 L ${sliderX} 384 L 480 384`, { fill: "none", stroke: "var(--accent-positive)", "stroke-width": 2.5 }),
      handleG,
      text(`${formatNumber(state.resistance, digits)} Ω`, 480, 514, {
        fill: "var(--accent-primary)", "font-size": 28, "font-weight": 700, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      })
    );

    const step = state.maxResistance <= 2 ? 0.05 : 0.1;
    const setResistance = (nextVal) => {
      const clamped = clampNumber(roundToStep(nextVal, step), 0, state.maxResistance, 0);
      if (Math.abs(clamped - state.resistance) < 1e-12) return;
      render({ resistance: clamped });
    };

    bindSliderHandle(bag, drag, handleG, () => currentSvg, {
      step,
      coarseStep: step * 10,
      onDrag(pt) {
        const frac = clamp((pt.x - leftX) / (rightX - leftX), 0, 1);
        setResistance(frac * state.maxResistance);
      },
      onKeyStep(delta) {
        if (delta === "min") setResistance(0);
        else if (delta === "max") setResistance(state.maxResistance);
        else setResistance(state.resistance + delta);
      }
    });

    host.replaceChildren(root);
    return state;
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

export function mountWireRouter(container, initialState = {}) {
  let state = { sag: 35, polarity: true, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.sag = clampNumber(state.sag, 0, 70, 35);
    state.polarity = state.polarity !== false;
    const root = svgRoot(BENCH_VB, `Color-coded flexible electrical leads (${state.polarity ? "normal" : "reversed"} polarity)`);
    currentSvg = root;
    const topColor = state.polarity ? "var(--accent-positive)" : "var(--accent-negative)";
    const bottomColor = state.polarity ? "var(--accent-negative)" : "var(--accent-positive)";
    const topLabel = state.polarity ? "Positive lead (+)" : "Reversed lead (−)";
    const bottomLabel = state.polarity ? "Return lead (−)" : "Reversed return (+)";
    const midTopY = 160 + state.sag * 1.45;
    const midBottomY = 400 - state.sag * 0.72;

    const sagHandle = group({
      "data-interactive-handle": "wire-sag-grip",
      tabindex: "0",
      role: "slider",
      "aria-label": "Lead sag adjustment",
      "aria-valuemin": "0",
      "aria-valuemax": "70",
      "aria-valuenow": String(Math.round(state.sag)),
      style: "cursor: ns-resize;"
    }, [
      circle(480, midTopY, 13, { fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2.5 }),
      circle(480, midTopY, 4.5, { fill: topColor })
    ]);

    const topLeadD = `M 140 160 C 200 ${midTopY}, 340 ${midTopY}, 480 ${midTopY} C 620 ${midTopY}, 760 ${midTopY}, 820 160`;
    const bottomLeadD = `M 140 400 C 200 ${midBottomY}, 340 ${midBottomY}, 480 ${midBottomY} C 620 ${midBottomY}, 760 ${midBottomY}, 820 400`;

    root.append(
      instrumentTitle("WIRE ROUTER", "FLEXIBLE LEADS • NATURAL GRAVITY SAG"),
      rect(64, 86, 832, 396, { rx: 22, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
      brassTerminal(140, 160, "", state.polarity ? "+" : "−"),
      brassTerminal(820, 160, "", state.polarity ? "+" : "−"),
      text("SOURCE +", 140, 118, { fill: "var(--text-secondary)", "font-size": 13, "font-family": MONO, "text-anchor": "middle" }),
      text("METER +", 820, 118, { fill: "var(--text-secondary)", "font-size": 13, "font-family": MONO, "text-anchor": "middle" }),
      path(topLeadD, { fill: "none", stroke: "#080b0f", "stroke-width": 10, opacity: 0.5 }),
      path(topLeadD, { fill: "none", stroke: topColor, "stroke-width": 5 }),
      brassTerminal(140, 400, "METER −", state.polarity ? "−" : "+", 46),
      brassTerminal(820, 400, "RETURN −", state.polarity ? "−" : "+", 46),
      path(bottomLeadD, { fill: "none", stroke: bottomColor, "stroke-width": 5 }),
      sagHandle,
      text(topLabel, 480, 128, { fill: topColor, "font-size": 15, "font-weight": 600, "text-anchor": "middle", class: "lead-label-top" }),
      text(bottomLabel, 480, 458, { fill: bottomColor, "font-size": 15, "font-weight": 600, "text-anchor": "middle", class: "lead-label-bottom" }),
      text(`SAG ${Math.round(state.sag)} px • ${state.polarity ? "NORMAL" : "REVERSED"} POLARITY`, 480, 524, {
        fill: "var(--text-secondary)", "font-size": 14, "font-family": MONO, "text-anchor": "middle"
      })
    );

    const setSag = (nextSag) => {
      const clamped = clampNumber(Math.round(nextSag), 0, 70, 35);
      if (clamped === state.sag) return;
      render({ sag: clamped });
    };

    bindSliderHandle(bag, drag, sagHandle, () => currentSvg, {
      step: 1,
      coarseStep: 5,
      onDrag(pt) {
        setSag((pt.y - 160) / 1.45);
      },
      onKeyStep(delta) {
        if (delta === "min") setSag(0);
        else if (delta === "max") setSag(70);
        else setSag(state.sag + delta);
      }
    });

    host.replaceChildren(root);
    return state;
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

export function mountResistanceBox(container, initialState = {}) {
  let state = { hundreds: 0, tens: 0, units: 0, tenths: 0, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  const keys = ["hundreds", "tens", "units", "tenths"];
  const labels = ["100 Ω", "10 Ω", "1 Ω", "0.1 Ω"];

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    const digits = keys.map((key) => clampNumber(Math.round(finiteNumber(state[key], 0)), 0, 9, 0));
    const resistance = digits[0] * 100 + digits[1] * 10 + digits[2] + digits[3] / 10;
    state = { ...state, ...Object.fromEntries(keys.map((key, index) => [key, digits[index]])), resistance };
    const root = svgRoot(BENCH_VB, `Decade resistance box: ${resistance.toFixed(1)} ohms`);
    currentSvg = root;

    root.append(
      instrumentTitle("DECADE RESISTANCE BOX", "0–999.9 Ω • ROTARY DECADE DIALS"),
      rect(90, 96, 780, 354, { rx: 24, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
      rect(112, 118, 736, 310, { rx: 16, fill: "none", stroke: "#77869a", "stroke-width": 1, opacity: 0.35 })
    );

    digits.forEach((digit, index) => {
      const x = 210 + index * 180;
      const y = 258;
      const angle = (digit / 10) * Math.PI * 2 - Math.PI / 2;
      const dialG = group({
        "data-interactive-handle": `decade-dial-${keys[index]}`,
        tabindex: "0",
        role: "slider",
        "aria-label": `${labels[index]} decade dial`,
        "aria-valuemin": "0",
        "aria-valuemax": "9",
        "aria-valuenow": String(digit),
        style: "cursor: grab;"
      }, [
        circle(x, y, 64, { fill: "var(--inst-face)", stroke: "#111820", "stroke-width": 5 }),
        circle(x, y, 49, { fill: "var(--inst-face-dim)", stroke: "var(--inst-brass)", "stroke-width": 2.5 }),
        line(x, y, x + 36 * Math.cos(angle), y + 36 * Math.sin(angle), { stroke: INK, "stroke-width": 4, "stroke-linecap": "round" }),
        circle(x, y, 7, { fill: "var(--inst-brass)" }),
        text(String(digit), x, y + 106, { fill: "var(--text-primary)", "font-size": 28, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
        text(labels[index], x, y + 136, { fill: "var(--text-secondary)", "font-size": 14, "font-family": MONO, "text-anchor": "middle" })
      ]);

      const setDigit = (nextDigit) => {
        const clamped = clampNumber(Math.round(nextDigit), 0, 9, 0);
        if (clamped === digit) return;
        render({ [keys[index]]: clamped });
      };

      bindSliderHandle(bag, drag, dialG, () => currentSvg, {
        step: 1,
        coarseStep: 2,
        onDrag(pt, meta) {
          if (Math.hypot(pt.x - x, pt.y - y) >= 24) {
            let a = Math.atan2(pt.y - y, pt.x - x) + Math.PI / 2;
            if (a < 0) a += Math.PI * 2;
            setDigit(Math.round((a / (Math.PI * 2)) * 10) % 10);
          } else {
            setDigit(digit + Math.round(-meta.deltaY / 18));
          }
        },
        onKeyStep(delta) {
          if (delta === "min") setDigit(0);
          else if (delta === "max") setDigit(9);
          else setDigit(digit + delta);
        }
      });

      root.append(dialG);
    });

    root.append(
      brassTerminal(150, 148, "", ""),
      brassTerminal(810, 148, "", ""),
      rect(340, 474, 280, 48, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
      text(`${resistance.toFixed(1)} Ω`, 480, 507, {
        fill: "var(--accent-primary)", "font-size": 28, "font-weight": 700, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      })
    );

    host.replaceChildren(root);
    return state;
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

export function mountMeterBridge(container, initialState = {}) {
  let state = { knownResistance: 10, unknownResistance: 15, balanceLength: 40, showSolution: true, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.knownResistance = clampNumber(state.knownResistance, 0.1, 1000, 10);
    state.unknownResistance = clampNumber(state.unknownResistance, 0.1, 1000, 15);
    state.balanceLength = clampNumber(state.balanceLength, 0, 100, 0);
    state.showSolution = state.showSolution !== false;
    const bridge = calculateMeterBridge(state);
    state = { ...state, ...bridge };

    const root = svgRoot(BENCH_VB, `Meter bridge at ${state.balanceLength.toFixed(1)} centimetres`);
    currentSvg = root;
    const leftX = 140;
    const rightX = 820;
    const wireX = (length) => lerp(leftX, rightX, length / 100);
    const jockeyX = wireX(state.balanceLength);
    const { nullLength, calculatedUnknown } = bridge;
    const balanced = Math.abs(state.balanceLength - nullLength) <= 0.15;
    const statusColor = balanced ? "var(--accent-success)" : "var(--accent-amber)";
    const statusLine = state.showSolution
      ? `l = ${state.balanceLength.toFixed(1)} cm   •   null ≈ ${nullLength.toFixed(1)} cm`
      : `l = ${state.balanceLength.toFixed(1)} cm   •   ${balanced ? "NULL POINT" : "READ GALVANOMETER"}`;
    const resultLine = state.showSolution
      ? `X = ${formatNumber(calculatedUnknown)} Ω`
      : `R = ${formatNumber(state.knownResistance, 1)} Ω   •   X = ?`;

    const jockeyG = group({
      "data-interactive-handle": "meter-bridge-jockey",
      tabindex: "0",
      role: "slider",
      "aria-label": "Meter bridge jockey position",
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": state.balanceLength.toFixed(1),
      style: "cursor: ew-resize;"
    }, [
      rect(jockeyX - 18, 134, 36, 76, { rx: 8, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2.5 }),
      line(jockeyX, 136, jockeyX, 188, { stroke: "var(--accent-amber)", "stroke-width": 4.5 }),
      circle(jockeyX, 188, 6, { fill: statusColor }),
      text("JOCKEY", clamp(jockeyX, 120, 840), 120, { fill: "var(--text-primary)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" })
    ]);

    root.append(
      instrumentTitle("METER BRIDGE", "CONSTANTAN SLIDE WIRE • 0–100 cm SCALE (LEFT ZERO)"),
      rect(76, 94, 808, 354, { rx: 20, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 3 }),
      rect(96, 112, 768, 316, { rx: 12, fill: "#503829", stroke: "#342319", "stroke-width": 2 }),
      // Smooth cubic Bézier leads joining the R gap, central terminal, X gap, and jockey
      path("M 140 306 C 140 364, 210 364, 265 322 C 320 280, 405 280, 480 306", { fill: "none", stroke: "var(--accent-positive)", "stroke-width": 4, class: "bezier-lead" }),
      path("M 480 306 C 555 280, 640 280, 695 322 C 750 364, 820 364, 820 306", { fill: "none", stroke: "var(--accent-positive)", "stroke-width": 4, class: "bezier-lead" }),
      path(`M 480 306 C 480 264, ${lerp(480, jockeyX, 0.5)} 274, ${jockeyX} 210`, { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2.8, class: "bezier-lead" }),
      rect(130, 178, 700, 22, { rx: 4, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      line(leftX, 189, rightX, 189, { stroke: "var(--inst-copper)", "stroke-width": 5 }),
      linearTicks({ x1: leftX, y1: 204, x2: rightX, y2: 204, count: 100, majorEvery: 10, majorLength: 15, minorLength: 8, attrs: { stroke: "var(--inst-face)" } }),
      ...Array.from({ length: 11 }, (_, index) => text(String(index * 10), wireX(index * 10), 238, {
        fill: "var(--inst-face)", "font-size": 12, "font-family": MONO, "text-anchor": "middle"
      })),
      brassTerminal(140, 306),
      brassTerminal(480, 306),
      brassTerminal(820, 306),
      text("R GAP", 140, 280, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle", "letter-spacing": ".06em" }),
      text("G", 480, 344, { fill: "var(--text-secondary)", "font-size": 13, "font-family": MONO, "text-anchor": "middle" }),
      text("X GAP", 820, 280, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle", "letter-spacing": ".06em" }),
      rect(236, 300, 62, 34, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.8 }),
      text("R", 267, 323, { fill: "var(--text-primary)", "font-size": 18, "font-weight": 700, "text-anchor": "middle" }),
      rect(662, 300, 62, 34, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.8 }),
      text("X", 693, 323, { fill: "var(--text-primary)", "font-size": 18, "font-weight": 700, "text-anchor": "middle" }),
      rect(270, 368, 420, 48, { rx: 9, fill: "var(--bg-panel)", stroke: balanced ? "var(--accent-success)" : "var(--border-strong)", "stroke-width": 1.6 }),
      text(statusLine, 480, 398, { fill: statusColor, "font-size": 14, "font-family": MONO, "text-anchor": "middle", class: "bridge-status" }),
      jockeyG,
      text(resultLine, 480, 502, {
        fill: state.showSolution ? "var(--accent-primary)" : "var(--text-secondary)",
        "font-size": state.showSolution ? 24 : 17,
        "font-weight": 700,
        "font-family": MONO,
        "text-anchor": "middle",
        class: "telemetry"
      })
    );

    const setLength = (nextLength) => {
      const clamped = clampNumber(roundToStep(nextLength, 0.1), 0, 100, 0);
      if (Math.abs(clamped - state.balanceLength) < 1e-9) return;
      render({ balanceLength: clamped });
    };

    bindSliderHandle(bag, drag, jockeyG, () => currentSvg, {
      step: 0.1,
      coarseStep: 1,
      onDrag(pt) {
        const frac = clamp((pt.x - leftX) / (rightX - leftX), 0, 1);
        setLength(frac * 100);
      },
      onKeyStep(delta) {
        if (delta === "min") setLength(0);
        else if (delta === "max") setLength(100);
        else setLength(state.balanceLength + delta);
      }
    });

    host.replaceChildren(root);
    return state;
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

export function mountBatteryEliminator(container, initialState = {}) {
  let state = { voltage: 2, on: true, reversed: false, currentLimitA: 1, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.voltage = clampNumber(state.voltage, 0.5, 12, 2);
    state.currentLimitA = clampNumber(state.currentLimitA, 0.1, 10, 1);
    state.on = state.on !== false;
    state.reversed = state.reversed === true;
    const hasCurrent = state.currentA !== undefined && Number.isFinite(Number(state.currentA));
    const currentDisplay = hasCurrent ? `${Number(state.currentA).toFixed(2)} A` : `${state.currentLimitA.toFixed(1)} A`;
    const ratingText = `${state.voltage.toFixed(1)} V / ${currentDisplay}`;
    const footerText = state.reversed ? `POLARITY REVERSED • ${ratingText}` : `NORMAL POLARITY • ${ratingText}`;
    const knobAngle = lerp(-135, 135, (state.voltage - 0.5) / 11.5) * (Math.PI / 180) - Math.PI / 2;

    const root = svgRoot(BENCH_VB, `Battery eliminator ${state.on ? "on" : "off"} at ${state.voltage.toFixed(1)} volts DC`);
    currentSvg = root;
    const knobG = group({
      "data-interactive-handle": "battery-voltage-knob",
      tabindex: "0",
      role: "slider",
      "aria-label": "Battery eliminator voltage dial",
      "aria-valuemin": "0.5",
      "aria-valuemax": "12",
      "aria-valuenow": state.voltage.toFixed(1),
      style: "cursor: grab;"
    }, [
      circle(610, 214, 52, { fill: "var(--inst-face-dim)", stroke: "var(--inst-brass)", "stroke-width": 3 }),
      circle(610, 214, 38, { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      line(610, 214, 610 + 30 * Math.cos(knobAngle), 214 + 30 * Math.sin(knobAngle), { stroke: "var(--accent-primary)", "stroke-width": 4, "stroke-linecap": "round" }),
      circle(610, 214, 6, { fill: "var(--inst-brass)" }),
      text("VOLTAGE", 610, 290, { fill: "var(--text-secondary)", "font-size": 13, "font-family": MONO, "text-anchor": "middle" })
    ]);

    root.append(
      instrumentTitle("BATTERY ELIMINATOR", "REGULATED DC SUPPLY • 0.5–12.0 V"),
      rect(112, 104, 736, 336, { rx: 28, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
      rect(152, 146, 356, 154, { rx: 14, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 2 }),
      text("OUTPUT", 180, 184, { fill: "var(--text-secondary)", "font-size": 14, "font-family": MONO }),
      text(`${state.voltage.toFixed(1)} V DC`, 330, 246, {
        fill: state.on ? "var(--accent-primary)" : "var(--text-muted)",
        "font-size": 42, "font-weight": 700, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      text(hasCurrent ? `I = ${currentDisplay}` : `LIMIT ${currentDisplay}`, 330, 282, {
        fill: "var(--text-secondary)", "font-size": 14, "font-family": MONO, "text-anchor": "middle"
      }),
      circle(748, 174, 11, { fill: state.on ? "var(--accent-success)" : "var(--border-strong)" }),
      text(state.on ? "ON" : "OFF", 772, 180, { fill: state.on ? "var(--text-primary)" : "var(--text-secondary)", "font-size": 16, "font-family": MONO }),
      knobG,
      brassTerminal(256, 366, "RED", state.reversed ? "−" : "+", 36),
      brassTerminal(416, 366, "BLACK", state.reversed ? "+" : "−", 36),
      text(footerText, 480, 498, {
        fill: state.reversed ? "var(--accent-fault)" : "var(--text-secondary)",
        "font-size": 16, "font-family": MONO, "text-anchor": "middle", class: "supply-rating"
      })
    );

    const setVoltage = (nextV) => {
      const clamped = clampNumber(roundToStep(nextV, 0.5), 0.5, 12, 2);
      if (Math.abs(clamped - state.voltage) < 1e-9) return;
      render({ voltage: clamped });
    };

    bindSliderHandle(bag, drag, knobG, () => currentSvg, {
      step: 0.5,
      coarseStep: 1,
      onDrag(pt, meta) {
        if (Math.hypot(pt.x - 610, pt.y - 214) >= 18) {
          const deg = (Math.atan2(pt.y - 214, pt.x - 610) * 180) / Math.PI + 90;
          const norm = ((deg > 180 ? deg - 360 : deg) + 135) / 270;
          setVoltage(lerp(0.5, 12, clamp(norm, 0, 1)));
        } else {
          setVoltage(state.voltage - meta.deltaY * 0.08);
        }
      },
      onKeyStep(delta) {
        if (delta === "min") setVoltage(0.5);
        else if (delta === "max") setVoltage(12);
        else setVoltage(state.voltage + delta);
      }
    });

    host.replaceChildren(root);
    return state;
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

export function mountPlugKey(container, initialState = {}) {
  let state = { closed: true, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.closed = state.closed !== false;
    const root = svgRoot(BENCH_VB, `Plug key ${state.closed ? "closed" : "open"}`);

    const plugG = group({
      "data-interactive-handle": "plug-key-switch",
      tabindex: "0",
      role: "switch",
      "aria-label": "Toggle plug key",
      "aria-checked": String(state.closed),
      transform: state.closed ? "" : "rotate(-34 276 268)",
      style: "cursor: pointer;"
    }, [
      rect(276, 250, 384, 34, { rx: 14, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 2.5 }),
      rect(424, 198, 86, 56, { rx: 12, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2.5 }),
      circle(467, 226, 9, { fill: "var(--inst-brass)" })
    ]);

    const toggle = () => render({ closed: !state.closed });
    bag.on(plugG, "click", toggle);
    bag.on(plugG, "pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault?.();
    });
    bag.on(plugG, "keydown", (e) => {
      if (e.key === " " || e.key === "Enter" || e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault?.();
        toggle();
      }
    });

    root.append(
      instrumentTitle("PLUG KEY", "ONE-WAY TAPPING KEY"),
      rect(112, 108, 736, 336, { rx: 28, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
      rect(182, 260, 596, 48, { rx: 12, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2.5 }),
      rect(228, 236, 84, 62, { rx: 10, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 2 }),
      rect(648, 236, 84, 62, { rx: 10, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 2 }),
      brassTerminal(204, 284, "", ""),
      brassTerminal(756, 284, "", ""),
      plugG,
      text(state.closed ? "CLOSED • CURRENT FLOWS" : "OPEN • NO CURRENT", 480, 392, {
        fill: state.closed ? "var(--accent-success)" : "var(--accent-fault)",
        "font-size": 20, "font-weight": 700, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      text(state.closed ? "Plug fully inserted" : "Plug lifted out of the key", 480, 496, {
        fill: "var(--text-secondary)", "font-size": 15, "font-family": MONO, "text-anchor": "middle"
      })
    );

    host.replaceChildren(root);
    return state;
  }

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() {
      bag.clear();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

export function computeDiodeCurrentMa(state = {}) {
  const source = state && typeof state === "object" ? state : {};
  const explicit = source.currentMa;
  if (explicit !== undefined && explicit !== null && Number.isFinite(Number(explicit))) {
    return Number(explicit);
  }
  const mode = source.biasMode === "reverse" ? "reverse" : "forward";
  const knee = clampNumber(source.kneeVoltageV, 0.1, 1.2, 0.7);
  const breakdown = clampNumber(source.reverseBreakdownV, 5, 200, 50);
  const resistance = clampNumber(source.seriesResistorOhm, 1, 10000, 100);
  if (mode === "reverse") {
    const v = clampNumber(source.voltageV, 0, 60, 0.7);
    if (v >= breakdown) {
      const excess = v - breakdown;
      const avalanche = clamp(0.05 + (excess / resistance) * 1000 + excess * 0.5, 0.05, 50);
      return -avalanche;
    }
    const leakage = clamp(0.002 + 0.008 * (v / breakdown), 0.002, 0.01);
    return -Number(leakage.toFixed(4));
  }
  const v = clampNumber(source.voltageV, 0, 1.5, 0.7);
  // Smooth Shockley-style silicon knee turning on sharply near 0.65-0.70 V
  const vt = Math.max(0.025, knee * 0.075);
  const vTurn = knee * 0.94;
  if (v < vTurn) {
    const expSub = Math.exp((v - vTurn) / vt);
    return clamp(0.01 + 0.45 * expSub, 0.01, 0.6);
  }
  const excess = v - vTurn;
  const expBoost = 0.45 * (1 - Math.exp(-excess / vt));
  const seriesMa = (excess / resistance) * 1000;
  return clamp(0.46 + expBoost + seriesMa * 1.4, 0.46, 50);
}

export function mountDiodeTestRig(container, initialState = {}) {
  let explicitCurrentMa =
    initialState && initialState.currentMa !== undefined && initialState.currentMa !== null &&
    Number.isFinite(Number(initialState.currentMa))
      ? Number(initialState.currentMa)
      : undefined;
  let state = {
    biasMode: "forward",
    voltageV: 0.7,
    kneeVoltageV: 0.7,
    reverseBreakdownV: 50,
    seriesResistorOhm: 100,
    currentMa: undefined,
    ...initialState
  };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    if (patch && typeof patch === "object" && Object.prototype.hasOwnProperty.call(patch, "currentMa")) {
      explicitCurrentMa =
        patch.currentMa !== undefined && patch.currentMa !== null && Number.isFinite(Number(patch.currentMa))
          ? Number(patch.currentMa)
          : undefined;
    }
    state = { ...state, ...(patch && typeof patch === "object" ? patch : {}) };
    state.biasMode = state.biasMode === "reverse" ? "reverse" : "forward";
    state.kneeVoltageV = clampNumber(state.kneeVoltageV, 0.1, 1.2, 0.7);
    state.reverseBreakdownV = clampNumber(state.reverseBreakdownV, 5, 200, 50);
    state.seriesResistorOhm = clampNumber(state.seriesResistorOhm, 1, 10000, 100);
    const isForward = state.biasMode === "forward";
    const vMax = isForward ? 1.5 : 60;
    const vStep = isForward ? 0.05 : 1;
    state.voltageV = clampNumber(roundToStep(state.voltageV, vStep), 0, vMax, isForward ? 0.7 : 0);
    const currentMa = computeDiodeCurrentMa({ ...state, currentMa: explicitCurrentMa });
    state.currentMa = currentMa;

    const root = svgRoot(BENCH_VB, `P-N junction diode ${state.biasMode} bias at ${state.voltageV.toFixed(2)} volts`);
    currentSvg = root;

    const wireY = 166;
    const bottomY = 272;
    const sourceX = 108;
    const sourceCy = 219;
    const kneeEdge = state.kneeVoltageV * 0.65;
    let depletionWidth;
    if (isForward) {
      depletionWidth = clamp(42 - 34 * (state.voltageV / 1.5), 8, 42);
    } else {
      depletionWidth = clamp(42 + 56 * clamp(state.voltageV / state.reverseBreakdownV, 0, 1), 42, 98);
    }
    const sliderX = lerp(110, 470, state.voltageV / vMax);

    // ---- schematic (left card) ----
    const topPolarity = isForward ? "+" : "−";
    const bottomPolarity = isForward ? "−" : "+";
    const topColor = isForward ? "var(--accent-positive)" : "var(--accent-negative)";
    const bottomColor = isForward ? "var(--accent-negative)" : "var(--accent-positive)";
    const currentArrow = isForward
      ? path("M 314 158 L 328 166 L 314 174 Z", { fill: "var(--accent-amber)" })
      : path("M 326 158 L 312 166 L 326 174 Z", { fill: "var(--accent-amber)" });

    const voltageHandle = group({
      "data-interactive-handle": "diode-voltage",
      tabindex: "0",
      role: "slider",
      "aria-label": "Diode bias voltage",
      "aria-valuemin": "0",
      "aria-valuemax": String(vMax),
      "aria-valuenow": isForward ? state.voltageV.toFixed(2) : state.voltageV.toFixed(0),
      style: "cursor: ew-resize;"
    }, [
      circle(sliderX, 466, 16, { fill: "transparent" }),
      circle(sliderX, 466, 10, { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      circle(sliderX, 466, 3.5, { fill: "var(--bg-app)" })
    ]);

    const toggleBias = () => {
      const nextMode = state.biasMode === "forward" ? "reverse" : "forward";
      const nextMax = nextMode === "forward" ? 1.5 : 60;
      const nextStep = nextMode === "forward" ? 0.05 : 1;
      const nextVoltage = clampNumber(roundToStep(state.voltageV, nextStep), 0, nextMax, nextMode === "forward" ? 0.7 : 0);
      render({ biasMode: nextMode, voltageV: nextVoltage });
    };

    const biasSwitch = group({
      "data-interactive-handle": "diode-bias-switch",
      tabindex: "0",
      role: "switch",
      "aria-label": "Toggle forward or reverse bias",
      "aria-checked": String(isForward),
      style: "cursor: pointer;"
    }, [
      rect(610, 396, 200, 44, { rx: 22, fill: "var(--bg-app)", stroke: isForward ? "var(--accent-primary)" : "var(--accent-fault)", "stroke-width": 2.5 }),
      circle(isForward ? 634 : 786, 418, 16, { fill: isForward ? "var(--accent-primary)" : "var(--accent-fault)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      circle(isForward ? 634 : 786, 418, 5, { fill: "var(--bg-app)" }),
      text(isForward ? "FORWARD" : "REVERSE", isForward ? 730 : 690, 423, {
        fill: "var(--text-primary)", "font-size": 14, "font-weight": 700, "font-family": MONO, "text-anchor": "middle"
      })
    ]);

    // ---- I-V plot (right card) ----
    const plotX = 550;
    const plotY = 130;
    const plotW = 320;
    const plotH = 230;
    const gx1 = 590;
    const gx2 = 856;
    const gy1 = 146;
    const gy2 = 326;
    const grid = [];
    for (let i = 0; i <= 4; i += 1) {
      const gy = lerp(gy1, gy2, i / 4);
      grid.push(line(gx1, gy, gx2, gy, { stroke: "var(--border-subtle)", "stroke-width": 1 }));
      const gx = lerp(gx1, gx2, i / 4);
      grid.push(line(gx, gy1, gx, gy2, { stroke: "var(--border-subtle)", "stroke-width": 1, opacity: 0.55 }));
    }

    let curvePath;
    let opX;
    let opY;
    const tickTexts = [];
    let yAxisCaption;
    let xAxisCaption;
    let xTickValues;
    let yTickValues;

    if (isForward) {
      const maxI = computeDiodeCurrentMa({ ...state, biasMode: "forward", voltageV: 1.5, currentMa: undefined });
      const yMax = Math.max(5, Math.ceil((maxI * 1.15) / 5) * 5);
      const pts = [];
      for (let i = 0; i <= 60; i += 1) {
        const v = (1.5 * i) / 60;
        const cur = computeDiodeCurrentMa({ ...state, biasMode: "forward", voltageV: v, currentMa: undefined });
        const px = lerp(gx1, gx2, v / 1.5);
        const py = lerp(gy2, gy1, clamp(cur / yMax, 0, 1));
        pts.push(`${i === 0 ? "M" : "L"} ${px.toFixed(2)} ${py.toFixed(2)}`);
      }
      curvePath = pts.join(" ");
      opX = lerp(gx1, gx2, state.voltageV / 1.5);
      opY = lerp(gy2, gy1, clamp(currentMa / yMax, 0, 1));
      xTickValues = [0, 0.5, 1.0, 1.5];
      yTickValues = [0, yMax / 2, yMax];
      yAxisCaption = "I / mA";
      xAxisCaption = "V / V";
      tickTexts.push(
        ...xTickValues.map((v, i) => text(v.toFixed(1), lerp(gx1, gx2, i / 3), gy2 + 18, {
          fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "middle"
        })),
        ...yTickValues.map((val, i) => text(String(Number.isInteger(val) ? val : val.toFixed(1)), gx1 - 8, lerp(gy2, gy1, i / 2) + 4, {
          fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "end"
        }))
      );
    } else {
      const yMaxUa = 100;
      const pts = [];
      for (let i = 0; i <= 60; i += 1) {
        const v = (60 * i) / 60;
        const cur = computeDiodeCurrentMa({ ...state, biasMode: "reverse", voltageV: v, currentMa: undefined });
        const px = lerp(gx1, gx2, v / 60);
        const py = lerp(gy1, gy2, clamp((Math.abs(cur) * 1000) / yMaxUa, 0, 1));
        pts.push(`${i === 0 ? "M" : "L"} ${px.toFixed(2)} ${py.toFixed(2)}`);
      }
      curvePath = pts.join(" ");
      opX = lerp(gx1, gx2, state.voltageV / 60);
      opY = lerp(gy1, gy2, clamp((Math.abs(currentMa) * 1000) / yMaxUa, 0, 1));
      xTickValues = [0, 20, 40, 60];
      yTickValues = [0, -50, -100];
      yAxisCaption = "I / µA";
      xAxisCaption = "V / V";
      tickTexts.push(
        ...xTickValues.map((v, i) => text(String(v), lerp(gx1, gx2, i / 3), gy2 + 18, {
          fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "middle"
        })),
        ...yTickValues.map((val, i) => text(String(val), gx1 - 8, lerp(gy1, gy2, i / 2) + 4, {
          fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "end"
        }))
      );
    }

    let readoutLine;
    if (isForward) {
      readoutLine = `V_f = ${state.voltageV.toFixed(2)} V   •   I_f = ${currentMa.toFixed(2)} mA`;
    } else if (Math.abs(currentMa) >= 1) {
      readoutLine = `V_r = ${state.voltageV.toFixed(1)} V   •   I_r = ${currentMa.toFixed(2)} mA`;
    } else {
      readoutLine = `V_r = ${state.voltageV.toFixed(1)} V   •   I_r = ${(currentMa * 1000).toFixed(1)} µA`;
    }
    const voltageLabel = isForward ? `${state.voltageV.toFixed(2)} V` : `${state.voltageV.toFixed(1)} V`;
    const statusLine = isForward
      ? `FORWARD BIAS • KNEE ${state.kneeVoltageV.toFixed(2)} V • SERIES R = ${state.seriesResistorOhm.toFixed(0)} Ω`
      : `REVERSE BIAS • BREAKDOWN ${state.reverseBreakdownV.toFixed(0)} V • SERIES R = ${state.seriesResistorOhm.toFixed(0)} Ω`;

    root.append(
      instrumentTitle("P-N JUNCTION DIODE RIG", "FORWARD & REVERSE BIAS • I–V TEST BENCH"),
      rect(48, 76, 864, 420, { rx: 20, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
      rect(66, 92, 462, 388, { rx: 14, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(542, 92, 344, 388, { rx: 14, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      // schematic wires
      line(108, 166, 238, 166, { stroke: "var(--inst-face-dim)", "stroke-width": 3.5 }),
      line(280, 166, 356, 166, { stroke: "var(--inst-face-dim)", "stroke-width": 3.5 }),
      line(436, 166, 504, 166, { stroke: "var(--inst-face-dim)", "stroke-width": 3.5 }),
      line(504, 166, 504, 272, { stroke: "var(--inst-face-dim)", "stroke-width": 3.5 }),
      line(504, 272, 108, 272, { stroke: "var(--inst-face-dim)", "stroke-width": 3.5 }),
      line(108, 272, 108, 245, { stroke: "var(--inst-face-dim)", "stroke-width": 3.5 }),
      line(108, 166, 108, 193, { stroke: "var(--inst-face-dim)", "stroke-width": 3.5 }),
      // diode symbol
      path("M 238 142 L 238 190 L 280 166 Z", { fill: "var(--inst-face)", stroke: "var(--inst-ink)", "stroke-width": 2 }),
      line(280, 140, 280, 192, { stroke: "var(--inst-face)", "stroke-width": 4 }),
      text("P", 224, 136, { fill: "var(--accent-positive)", "font-size": 15, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text("N", 298, 136, { fill: "var(--accent-negative)", "font-size": 15, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text("DIODE", 259, 210, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      currentArrow,
      // series resistor
      rect(356, 148, 80, 36, { rx: 6, fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      text("R", 396, 174, { fill: "var(--inst-ink)", "font-size": 18, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text(`R = ${state.seriesResistorOhm.toFixed(0)} Ω`, 396, 204, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      // DC source
      circle(sourceX, sourceCy, 26, { fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
      text(topPolarity, sourceX, 213, { fill: topColor, "font-size": 18, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text(bottomPolarity, sourceX, 240, { fill: bottomColor, "font-size": 18, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text("DC SOURCE", sourceX, 140, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      text(isForward ? "FORWARD" : "REVERSE", sourceX, 304, {
        fill: isForward ? "var(--accent-success)" : "var(--accent-fault)", "font-size": 11, "font-weight": 700, "font-family": MONO, "text-anchor": "middle"
      }),
      // depletion layer graphic
      rect(190, 306, 120, 52, { rx: 4, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }),
      rect(310, 306, 120, 52, { rx: 4, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }),
      rect(310 - depletionWidth / 2, 306, depletionWidth, 52, { fill: "var(--accent-amber)", opacity: 0.55 }),
      text("P", 232, 340, { fill: "var(--inst-ink)", "font-size": 16, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text("N", 388, 340, { fill: "var(--inst-ink)", "font-size": 16, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text(`DEPLETION LAYER • ${isForward ? "NARROWING" : "WIDENING"}`, 310, 380, {
        fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle"
      }),
      // readout pill
      rect(84, 398, 426, 40, { rx: 8, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
      text(readoutLine, 297, 424, {
        fill: "var(--accent-primary)", "font-size": 15, "font-weight": 700, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      // voltage slider
      text("BIAS VOLTAGE", 84, 456, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO }),
      text(voltageLabel, 510, 456, { fill: "var(--accent-primary)", "font-size": 12, "font-weight": 700, "font-family": MONO, "text-anchor": "end" }),
      line(110, 466, 470, 466, { stroke: "var(--border-strong)", "stroke-width": 4, "stroke-linecap": "round" }),
      line(110, 466, sliderX, 466, { stroke: "var(--accent-primary)", "stroke-width": 4, "stroke-linecap": "round" }),
      voltageHandle,
      // plot card
      text("I–V CHARACTERISTIC", plotX, 118, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "letter-spacing": "0.04em" }),
      rect(plotX, plotY, plotW, plotH, { rx: 8, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
      ...grid,
      line(gx1, gy1, gx1, gy2, { stroke: "var(--text-secondary)", "stroke-width": 1.8 }),
      line(gx1, gy2, gx2, gy2, { stroke: "var(--text-secondary)", "stroke-width": 1.8 }),
      path(curvePath, { fill: "none", stroke: isForward ? "var(--accent-primary)" : "var(--accent-amber)", "stroke-width": 2.4 }),
      circle(opX, opY, 6, { fill: "var(--accent-fault)", stroke: "var(--bg-app)", "stroke-width": 2, class: "diode-op-dot" }),
      ...tickTexts,
      text(yAxisCaption, gx1 + 8, gy1 + 2, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO }),
      text(xAxisCaption, (gx1 + gx2) / 2, gy2 + 29, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      // bias switch
      text("BIAS POLARITY", 710, 384, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      biasSwitch,
      text(`knee ${state.kneeVoltageV.toFixed(2)} V  •  breakdown ${state.reverseBreakdownV.toFixed(0)} V`, 710, 464, {
        fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle"
      }),
      text(statusLine, 480, 524, {
        fill: isForward ? "var(--accent-primary)" : "var(--accent-amber)", "font-size": 14, "font-family": MONO, "text-anchor": "middle"
      })
    );

    bag.on(biasSwitch, "click", toggleBias);
    bag.on(biasSwitch, "pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault?.();
    });
    bag.on(biasSwitch, "keydown", (e) => {
      if (e.key === " " || e.key === "Enter" || e.key === "ArrowLeft" || e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault?.();
        toggleBias();
      }
    });

    const setVoltage = (nextV) => {
      const clamped = clampNumber(roundToStep(nextV, vStep), 0, vMax, 0);
      if (Math.abs(clamped - state.voltageV) < 1e-9) return;
      render({ voltageV: clamped });
    };

    bindSliderHandle(bag, drag, voltageHandle, () => currentSvg, {
      step: vStep,
      coarseStep: vStep * 5,
      onDrag(pt) {
        const frac = clamp((pt.x - 110) / (470 - 110), 0, 1);
        setVoltage(lerp(0, vMax, frac));
      },
      onKeyStep(delta) {
        if (delta === "min") setVoltage(0);
        else if (delta === "max") setVoltage(vMax);
        else setVoltage(state.voltageV + delta);
      }
    });

    host.replaceChildren(root);
    return state;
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

export function computeSonometerDerived(state = {}) {
  const source = state && typeof state === "object" ? state : {};
  const frequencyHz = clampNumber(source.frequencyHz, 10, 100, 50);
  const bridgeDistanceCm = clampNumber(source.bridgeDistanceCm, 10, 90, 30);
  const linearMassKgM = clampNumber(source.linearMassKgM, 0.0002, 0.05, 0.002);
  const tensionN = clampNumber(source.tensionN, 1, 100, 18);
  const bridgeLengthM = bridgeDistanceCm / 100;
  const waveSpeedMs = Math.sqrt(tensionN / linearMassKgM);
  const wireFrequencyHz = waveSpeedMs / (2 * bridgeLengthM);
  const twiceAcHz = 2 * frequencyHz;
  const resonantLengthCm = (100 * Math.sqrt(tensionN / linearMassKgM)) / (4 * frequencyHz);
  const detuningHz = Math.abs(wireFrequencyHz - twiceAcHz);
  const magnetPresent = source.magnetPresent !== false;
  const atResonance = magnetPresent && detuningHz <= 4;
  return {
    frequencyHz,
    bridgeDistanceCm,
    linearMassKgM,
    tensionN,
    bridgeLengthM,
    waveSpeedMs,
    wireFrequencyHz,
    twiceAcHz,
    resonantLengthCm,
    detuningHz,
    magnetPresent,
    atResonance
  };
}

function drawSonometerCanvas(ctx, state, derived, elapsedMs) {
  const xA = 140;
  const xEnd = 760;
  const wireY = 230;
  const xB = xA + (derived.bridgeDistanceCm / 100) * (xEnd - xA);
  const primary = getCssVar("--accent-primary", "");
  const amber = getCssVar("--accent-amber", "");
  const fault = getCssVar("--accent-fault", "");
  const t = elapsedMs / 1000;
  const resonance = derived.atResonance;
  const magnetOn = derived.magnetPresent;
  const amp = resonance ? 24 : (magnetOn ? 4 : 0.8);
  const phase = t * (resonance ? 30 : 12);

  // standing-wave envelope
  ctx.save();
  ctx.strokeStyle = resonance ? primary : amber;
  ctx.globalAlpha = resonance ? 0.28 : 0.2;
  ctx.lineWidth = 1.5;
  for (const sign of [-1, 1]) {
    ctx.beginPath();
    for (let i = 0; i <= 48; i += 1) {
      const u = i / 48;
      const x = lerp(xA, xB, u);
      const y = wireY + sign * amp * Math.sin(Math.PI * u);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();

  // vibrating wire curve
  ctx.save();
  ctx.strokeStyle = resonance ? primary : amber;
  if (resonance) {
    ctx.globalAlpha = 0.28;
    ctx.lineWidth = 9;
    ctx.beginPath();
    for (let i = 0; i <= 48; i += 1) {
      const u = i / 48;
      const x = lerp(xA, xB, u);
      const y = wireY - amp * Math.sin(Math.PI * u) * Math.sin(phase);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  ctx.lineWidth = resonance ? 3.2 : 2.4;
  ctx.beginPath();
  for (let i = 0; i <= 48; i += 1) {
    const u = i / 48;
    const x = lerp(xA, xB, u);
    const y = wireY - amp * Math.sin(Math.PI * u) * Math.sin(phase)
      - amp * 0.12 * Math.sin(2 * Math.PI * u) * Math.sin(phase * 0.63);
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();

  // electromagnet AC field pulses
  if (magnetOn) {
    const pulse = 0.25 + 0.6 * Math.abs(Math.sin(t * 9));
    const rad = 16 + 4 * Math.sin(t * 9);
    ctx.save();
    ctx.strokeStyle = amber;
    ctx.globalAlpha = pulse;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(480, wireY, rad, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(480, wireY, rad, Math.PI * 0.12, Math.PI * 0.88);
    ctx.stroke();
    ctx.restore();
  }

  // thrown paper rider trajectory
  if (state.paperRiderThrown) {
    const xMid = (xA + xB) / 2;
    const dir = xMid > 360 ? -1 : 1;
    const tx = xMid + dir * 48;
    const ty = wireY - 78;
    ctx.save();
    ctx.strokeStyle = amber;
    ctx.globalAlpha = 0.55 + 0.35 * Math.abs(Math.sin(t * 7));
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(xMid, wireY - 12);
    ctx.quadraticCurveTo(xMid + dir * 18, wireY - 84, tx, ty);
    ctx.stroke();
    ctx.fillStyle = fault;
    ctx.beginPath();
    ctx.arc(tx, ty, 3.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

export function mountACSonometer(container, initialState = {}) {
  let pendingInitialRider =
    initialState && typeof initialState.paperRiderThrown === "boolean"
      ? initialState.paperRiderThrown
      : undefined;
  let state = {
    frequencyHz: 50,
    bridgeDistanceCm: 30,
    linearMassKgM: 0.002,
    tensionN: 18,
    magnetPresent: true,
    paperRiderThrown: undefined,
    ...initialState
  };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  host.style.position = "relative";
  host.style.width = "100%";
  host.style.maxWidth = "960px";
  host.style.margin = "0 auto";
  container.append(host);

  const canvas = document.createElement("canvas");
  canvas.className = "instrument-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "AC sonometer vibrating string animation");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  host.append(canvas);

  const svgHost = document.createElement("div");
  svgHost.style.position = "relative";
  svgHost.style.zIndex = "1";
  host.append(svgHost);

  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  let latestState = { ...state };
  let latestDerived = computeSonometerDerived(state);

  const draw = (target, cssWidth, cssHeight, elapsedMs) => {
    const { ctx, width, height } = prepareCanvasFrame(target, cssWidth, cssHeight);
    const scale = Math.min(width / 960, height / 560);
    const ox = (width - 960 * scale) / 2;
    const oy = (height - 560 * scale) / 2;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, 960, 560);
    ctx.clip();
    drawSonometerCanvas(ctx, latestState, latestDerived, elapsedMs || 0);
    ctx.restore();
  };
  const canvasLifecycle = withCanvasLifecycle(canvas, draw, { animate: true });
  const canvasResizeDisconnect = observeCanvasResize(canvas, () => {
    if (canvasLifecycle) canvasLifecycle.resize();
  });
  canvasLifecycle.resize();
  canvasLifecycle.start();

  function render(patch = {}) {
    bag.clear();
    const hasExplicitRider =
      patch && typeof patch === "object" &&
      Object.prototype.hasOwnProperty.call(patch, "paperRiderThrown") &&
      typeof patch.paperRiderThrown === "boolean";
    const explicitRider = hasExplicitRider ? patch.paperRiderThrown : pendingInitialRider;
    pendingInitialRider = undefined;
    state = { ...state, ...(patch && typeof patch === "object" ? patch : {}) };
    state.frequencyHz = clampNumber(state.frequencyHz, 10, 100, 50);
    state.bridgeDistanceCm = clampNumber(roundToStep(state.bridgeDistanceCm, 0.5), 10, 90, 30);
    state.linearMassKgM = clampNumber(state.linearMassKgM, 0.0002, 0.05, 0.002);
    state.tensionN = clampNumber(state.tensionN, 1, 100, 18);
    state.magnetPresent = state.magnetPresent !== false;
    const derived = computeSonometerDerived(state);
    state.paperRiderThrown = explicitRider !== undefined ? explicitRider : derived.atResonance;
    latestState = { ...state };
    latestDerived = derived;

    const { frequencyHz, bridgeDistanceCm, linearMassKgM, tensionN, waveSpeedMs, wireFrequencyHz, twiceAcHz, resonantLengthCm, atResonance, magnetPresent } = derived;
    const root = svgRoot(BENCH_VB, `AC sonometer, wire frequency ${wireFrequencyHz.toFixed(1)} hertz at ${bridgeDistanceCm.toFixed(1)} centimetres`);
    root.style.display = "block";
    root.style.width = "100%";
    root.style.height = "auto";
    currentSvg = root;

    const xA = 140;
    const xEnd = 760;
    const xB = xA + (bridgeDistanceCm / 100) * (xEnd - xA);
    const wireY = 230;
    const xMid = (xA + xB) / 2;

    // metric ruler ticks & numerals
    const rulerTicks = [];
    for (let cm = 0; cm <= 100; cm += 1) {
      const x = lerp(xA, xEnd, cm / 100);
      const major = cm % 10 === 0;
      const half = cm % 5 === 0;
      const len = major ? 14 : (half ? 10 : 6);
      rulerTicks.push(line(x, 281, x, 281 + len, {
        stroke: "var(--inst-ink)", "stroke-width": major ? 1.5 : 0.8
      }));
    }
    const rulerLabels = [];
    for (let cm = 0; cm <= 100; cm += 10) {
      rulerLabels.push(text(String(cm), lerp(xA, xEnd, cm / 100), 314, {
        fill: "var(--inst-ink)", "font-size": 11, "font-family": MONO, "text-anchor": "middle"
      }));
    }

    const bridgePath = (x) => `M ${x - 13} 270 L ${x} ${wireY} L ${x + 13} 270 Z`;
    const bridgeA = group({ class: "sonometer-bridge-fixed" }, [
      path(bridgePath(xA), { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 }),
      text("A", xA - 18, 264, { fill: "var(--text-secondary)", "font-size": 13, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" })
    ]);
    const bridgeB = group({
      "data-interactive-handle": "sonometer-bridge",
      tabindex: "0",
      role: "slider",
      "aria-label": "Movable bridge distance",
      "aria-valuemin": "10",
      "aria-valuemax": "90",
      "aria-valuenow": bridgeDistanceCm.toFixed(1),
      style: "cursor: ew-resize;"
    }, [
      rect(xB - 22, wireY - 10, 44, 54, { fill: "transparent" }),
      path(bridgePath(xB), { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 }),
      circle(xB, wireY, 4.5, { fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.5 }),
      text("B", xB, 256, { fill: "var(--inst-ink)", "font-size": 12, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" })
    ]);

    // paper rider
    const riderParts = [];
    if (!state.paperRiderThrown) {
      riderParts.push(path(`M ${xMid - 9} ${wireY - 12} L ${xMid} ${wireY + 1} L ${xMid + 9} ${wireY - 12}`, {
        fill: "none", stroke: "var(--inst-face)", "stroke-width": 3.5, "stroke-linecap": "round", "stroke-linejoin": "round", class: "sonometer-rider"
      }));
    } else {
      const dir = xMid > 360 ? -1 : 1;
      const rx = xMid + dir * 48;
      const ry = wireY - 78;
      riderParts.push(
        path(`M ${xMid} ${wireY - 12} Q ${xMid + dir * 18} ${wireY - 84} ${rx} ${ry}`, {
          fill: "none", stroke: "var(--accent-amber)", "stroke-width": 1.5, "stroke-dasharray": "4 4"
        }),
        group({ transform: `translate(${rx}, ${ry}) rotate(${dir * 28})`, class: "sonometer-rider-thrown" }, [
          path("M -9 10 L 0 -2 L 9 10", { fill: "none", stroke: "var(--inst-face)", "stroke-width": 3.5, "stroke-linecap": "round", "stroke-linejoin": "round" })
        ])
      );
    }

    const magnetOpacity = magnetPresent ? 1 : 0.28;
    const electromagnet = group({ opacity: magnetOpacity, class: "sonometer-magnet" }, [
      rect(438, 104, 84, 78, { rx: 10, fill: "var(--inst-bezel)", stroke: magnetPresent ? "var(--accent-amber)" : "var(--border-strong)", "stroke-width": 2.5 }),
      ...Array.from({ length: 5 }, (_, i) => line(448, 120 + i * 13, 512, 120 + i * 13, { stroke: "var(--inst-copper)", "stroke-width": 3 })),
      rect(452, 182, 56, 36, { rx: 3, fill: magnetPresent ? "var(--inst-brass)" : "var(--inst-bezel-light)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 }),
      rect(452, 242, 56, 22, { rx: 3, fill: magnetPresent ? "var(--inst-brass)" : "var(--inst-bezel-light)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 })
    ]);

    const telemetryLine = `L = ${bridgeDistanceCm.toFixed(1)} cm   •   f_wire = ${wireFrequencyHz.toFixed(1)} Hz   •   2f_AC = ${twiceAcHz.toFixed(0)} Hz   •   ${atResonance ? "RESONANCE" : "OFF RESONANCE"}`;

    root.append(
      instrumentTitle("AC SONOMETER", "RESONANCE AT 2f MAINS • MAGNETIC WIRE EXCITATION"),
      // wooden sounding box and feet
      rect(130, 420, 30, 18, { rx: 3, fill: "var(--inst-bezel)" }),
      rect(736, 420, 30, 18, { rx: 3, fill: "var(--inst-bezel)" }),
      rect(96, 270, 704, 150, { rx: 10, fill: "var(--inst-wood)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
      path("M 120 356 Q 300 348 470 356 T 780 352", { fill: "none", stroke: "var(--inst-wood)", "stroke-width": 2, opacity: 0.55 }),
      path("M 120 396 Q 300 404 480 396 T 780 398", { fill: "none", stroke: "var(--inst-bezel)", "stroke-width": 2, opacity: 0.5 }),
      circle(180, 376, 15, { fill: "var(--bg-app)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      circle(716, 376, 15, { fill: "var(--bg-app)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      text("SOUNDING BOX", 448, 382, { fill: "var(--inst-face-dim)", "font-size": 13, "font-family": MONO, "text-anchor": "middle", opacity: 0.8 }),
      // metric ruler
      rect(128, 278, 676, 42, { rx: 4, fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 }),
      ...rulerTicks,
      ...rulerLabels,
      text("cm", 788, 314, { fill: "var(--inst-ink)", "font-size": 10, "font-family": MONO, "text-anchor": "end" }),
      // wire, clamp, pulley & hanging weight
      rect(104, 218, 18, 24, { rx: 4, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 }),
      line(112, wireY, 820, wireY, { stroke: "var(--inst-copper)", "stroke-width": 2.5 }),
      path("M 820 230 A 16 16 0 0 1 836 246", { fill: "none", stroke: "var(--inst-copper)", "stroke-width": 2.5 }),
      rect(814, 252, 12, 18, { rx: 2, fill: "var(--inst-bezel)" }),
      circle(820, 246, 16, { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
      circle(820, 246, 8, { fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 }),
      circle(820, 246, 3, { fill: "var(--inst-brass)" }),
      line(836, 246, 836, 352, { stroke: "var(--inst-face-dim)", "stroke-width": 2 }),
      rect(820, 336, 32, 16, { rx: 3, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }),
      rect(808, 352, 56, 10, { rx: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.5 }),
      text(`T = ${tensionN.toFixed(1)} N`, 836, 394, { fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      // bridges
      bridgeA,
      bridgeB,
      // electromagnet
      electromagnet,
      line(524, 146, 556, 146, { stroke: "var(--border-strong)", "stroke-width": 1.5 }),
      circle(524, 146, 2.5, { fill: "var(--border-strong)" }),
      text("ELECTROMAGNET", 562, 142, { fill: "var(--text-secondary)", "font-size": 13, "font-family": MONO }),
      text(magnetPresent ? `AC ${frequencyHz.toFixed(0)} Hz` : "MAGNET OFF", 562, 164, {
        fill: magnetPresent ? "var(--accent-amber)" : "var(--accent-fault)", "font-size": 14, "font-weight": 700, "font-family": MONO
      }),
      // paper rider
      ...riderParts,
      // telemetry pill
      rect(120, 452, 720, 44, { rx: 10, fill: "var(--bg-panel)", stroke: atResonance ? "var(--accent-success)" : "var(--border-strong)", "stroke-width": 1.6 }),
      text(telemetryLine, 480, 480, {
        fill: atResonance ? "var(--accent-success)" : "var(--accent-amber)", "font-size": 14, "font-weight": 700, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      text(`RESONANT LENGTH L_res = ${resonantLengthCm.toFixed(1)} cm   •   DRAG BRIDGE B OR USE ←/→`, 480, 524, {
        fill: "var(--text-secondary)", "font-size": 13, "font-family": MONO, "text-anchor": "middle"
      })
    );

    const setBridgeDistance = (nextCm) => {
      const clamped = clampNumber(roundToStep(nextCm, 0.5), 10, 90, 30);
      if (Math.abs(clamped - state.bridgeDistanceCm) < 1e-9) return;
      render({ bridgeDistanceCm: clamped });
    };

    bindSliderHandle(bag, drag, bridgeB, () => currentSvg, {
      step: 0.5,
      coarseStep: 2,
      onDrag(pt) {
        const frac = clamp((pt.x - xA) / (xEnd - xA), 0, 1);
        setBridgeDistance(frac * 100);
      },
      onKeyStep(delta) {
        if (delta === "min") setBridgeDistance(10);
        else if (delta === "max") setBridgeDistance(90);
        else setBridgeDistance(state.bridgeDistanceCm + delta);
      }
    });

    svgHost.replaceChildren(root);
    if (canvasLifecycle) canvasLifecycle.resize();
    return state;
  }

  render();

  return {
    element: host,
    render,
    resize() {
      if (canvasLifecycle) canvasLifecycle.resize();
    },
    destroy() {
      drag.destroy();
      bag.clear();
      if (canvasResizeDisconnect) canvasResizeDisconnect();
      if (canvasLifecycle) canvasLifecycle.destroy();
      host.remove();
    },
    getState: () => ({ ...state, ...latestDerived })
  };
}
