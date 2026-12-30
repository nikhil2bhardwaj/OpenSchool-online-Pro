import {
  group, rect, circle, line, path, text, svgRoot, clamp, lerp,
  linearTicks, brassTerminal, instrumentTitle, formatNumber
} from "../instrument_utils.js";
import { calculateMeterBridge, clampNumber, finiteNumber } from "../instrument_math.js";

const INK = "var(--inst-ink)";
const MONO = "var(--font-mono)";
const BENCH_VB = "0 0 960 560";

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
