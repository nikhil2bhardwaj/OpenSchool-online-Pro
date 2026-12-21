import {
  el, group, rect, circle, line, path, text, svgRoot, clamp, lerp,
  linearTicks, brassTerminal, instrumentTitle, formatNumber
} from "../instrument_utils.js";
import { calculateMeterBridge, clampNumber, finiteNumber } from "../instrument_math.js";

const INK = "var(--inst-ink)";
const MONO = "var(--font-mono)";

function polar(cx, cy, radius, degrees) {
  const radians = degrees * Math.PI / 180;
  return { x: cx + radius * Math.cos(radians), y: cy + radius * Math.sin(radians) };
}

function arcPath(cx, cy, radius, start, end) {
  const a = polar(cx, cy, radius, start);
  const b = polar(cx, cy, radius, end);
  return `M ${a.x} ${a.y} A ${radius} ${radius} 0 ${end - start > 180 ? 1 : 0} 1 ${b.x} ${b.y}`;
}

function analogMeterSvg({ title, subtitle, unit, range = 2, centerZero = false, value = 0, overload = false }) {
  const root = svgRoot("0 0 720 400", `${title}: ${formatNumber(value)} ${unit}`);
  const cx = 360;
  const cy = 282;
  const startAngle = 200;
  const endAngle = 340;
  const safeRange = Math.max(0.001, finiteNumber(range, 2));
  const safeValue = finiteNumber(value, 0);
  const normalized = centerZero ? (safeValue + safeRange) / (2 * safeRange) : safeValue / safeRange;
  const t = clamp(normalized, 0, 1);
  const needleAngle = lerp(startAngle, endAngle, t);
  // The needle tip ends inside the tick ring; numerals sit outside the arc,
  // so a reading never draws the pointer across the matching scale number.
  const tip = polar(cx, cy, 150, needleAngle);
  const scale = group({ class: "analog-scale" });
  scale.append(path(arcPath(cx, cy, 166, startAngle, endAngle), { fill: "none", stroke: INK, "stroke-width": 2 }));
  scale.append(path(arcPath(cx, cy, 152, startAngle, endAngle), { fill: "none", stroke: INK, "stroke-width": 0.8, opacity: 0.65 }));
  const intervals = 20;
  const digits = Number.isInteger(safeRange) ? (safeRange <= 2 ? 1 : 0) : 2;
  for (let index = 0; index <= intervals; index += 1) {
    const angle = lerp(startAngle, endAngle, index / intervals);
    const major = index % 2 === 0;
    const outer = polar(cx, cy, 166, angle);
    const inner = polar(cx, cy, major ? 144 : 156, angle);
    scale.append(line(outer.x, outer.y, inner.x, inner.y, { stroke: INK, "stroke-width": major ? 1.6 : 0.9 }));
    if (major) {
      const slot = index / 2;
      const raw = centerZero ? -safeRange + (2 * safeRange * slot / 10) : safeRange * slot / 10;
      const label = polar(cx, cy, 174, angle);
      scale.append(text(raw.toFixed(digits), label.x, label.y + 5, {
        fill: INK, "font-size": 14, "font-family": MONO, "text-anchor": "middle", class: "scale-number"
      }));
    }
  }
  // Unit letter sits below-right of the hub, outside the needle sweep.
  scale.append(text(unit, 468, 274, { fill: INK, "font-size": 16, "font-weight": 700, "text-anchor": "middle" }));
  const needleColor = overload ? "var(--accent-fault)" : INK;
  const rangeDigits = Number.isInteger(safeRange) ? 0 : 1;
  root.append(
    instrumentTitle(title, subtitle),
    rect(74, 64, 572, 306, { rx: 24, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    rect(82, 70, 556, 290, { rx: 19, fill: "none", stroke: "#77869a", "stroke-width": 1, opacity: 0.45 }),
    rect(104, 91, 512, 207, { rx: 90, fill: "var(--inst-face)", stroke: "#b9b2a5", "stroke-width": 2 }),
    path("M 142 221 Q 360 54 578 221", { fill: "none", stroke: "#fff", "stroke-width": 5, opacity: 0.22 }),
    path(arcPath(cx, cy, 139, startAngle + 4, endAngle - 4), { fill: "none", stroke: "#8d8679", "stroke-width": 1, "stroke-dasharray": "2 5", opacity: 0.65 }),
    scale,
    line(cx, cy, tip.x, tip.y, { stroke: needleColor, "stroke-width": 2.2, "stroke-linecap": "round" }),
    path(`M ${cx - 5} ${cy + 4} L ${tip.x} ${tip.y} L ${cx + 5} ${cy + 4} Z`, { fill: needleColor, opacity: 0.9 }),
    circle(cx, cy, 12, { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    circle(cx, cy, 5, { fill: "var(--inst-brass)" }),
    rect(240, 302, 240, 28, { rx: 7, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 1 }),
    text(overload ? "OVERLOAD - REDUCE INPUT" : `${formatNumber(safeValue, 1)} ${unit}`, 360, 321, {
      fill: overload ? "var(--accent-fault)" : "var(--accent-primary)",
      "font-size": 14,
      "font-weight": 700,
      "font-family": MONO,
      "text-anchor": "middle",
      class: "telemetry"
    }),
    brassTerminal(114, 342, centerZero ? "−" : "", centerZero ? "" : "−"),
    brassTerminal(606, 342, centerZero ? "+" : "", centerZero ? "" : "+"),
    text(`RANGE ${centerZero ? "±" : "0–"}${formatNumber(safeRange, rangeDigits)} ${unit}`, 360, 390, {
      fill: "var(--text-secondary)", "font-size": 13, "font-family": MONO, "text-anchor": "middle"
    })
  );
  return root;
}

function makeAnalogInstrument({ title, subtitle, unit, defaultRange, centerZero = false }) {
  return function mountAnalogMeter(container, initialState = {}) {
    let state = { range: defaultRange, value: 0, ...initialState };
    const host = document.createElement("div");
    host.className = "instrument-mount";
    container.append(host);
    function render(patch = {}) {
      state = { ...state, ...patch };
      state.range = clampNumber(state.range, 0.001, 1000, defaultRange);
      state.value = clampNumber(state.value, -1000, 1000, 0);
      state.overload = Math.abs(state.value) > state.range + 1e-9;
      host.replaceChildren(analogMeterSvg({ title, subtitle, unit, ...state, centerZero }));
      return state;
    }
    render();
    return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
  };
}

export const mountAnalogAmmeter = makeAnalogInstrument({ title: "ANALOG AMMETER", subtitle: "MOVING-COIL • DC AMMETER", unit: "A", defaultRange: 2 });
export const mountAnalogVoltmeter = makeAnalogInstrument({ title: "ANALOG VOLTMETER", subtitle: "MOVING-COIL • DC VOLTMETER", unit: "V", defaultRange: 10 });
export const mountCenterZeroGalvanometer = makeAnalogInstrument({ title: "CENTRE-ZERO GALVANOMETER", subtitle: "NULL DETECTOR • CENTRE ZERO", unit: "div", defaultRange: 10, centerZero: true });

export function mountSlidingRheostat(container, initialState = {}) {
  let state = { resistance: 12, maxResistance: 20, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    state.maxResistance = clampNumber(state.maxResistance, 1, 10000, 20);
    state.resistance = clampNumber(state.resistance, 0, state.maxResistance, 0);
    const root = svgRoot("0 0 720 360", `Sliding rheostat set to ${state.resistance} ohms`);
    const sliderX = lerp(150, 570, state.resistance / state.maxResistance);
    const coil = [];
    for (let index = 0; index <= 40; index += 1) {
      const x = lerp(150, 570, index / 40);
      coil.push(`${index ? "L" : "M"} ${x} ${157 + (index % 2 ? -9 : 9)}`);
    }
    root.append(
      instrumentTitle("SLIDING RHEOSTAT", "PORCELAIN CORE • WOUND RESISTANCE WIRE"),
      rect(105, 105, 510, 116, { rx: 52, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 5 }),
      rect(125, 116, 470, 18, { rx: 9, fill: "#fff", opacity: 0.35 }),
      path(coil.join(" "), { fill: "none", stroke: "var(--inst-copper)", "stroke-width": 3 }),
      linearTicks({ x1: 150, y1: 232, x2: 570, y2: 232, count: 20, majorEvery: 5, majorLength: 12, minorLength: 7 }),
      ...Array.from({ length: 5 }, (_, index) => text(String(index * 5), 150 + index * 105, 264, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" })),
      text("Ω", 590, 264, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO }),
      brassTerminal(130, 150, "A"), brassTerminal(590, 150, "B"),
      line(sliderX, 92, sliderX, 218, { stroke: "var(--inst-bezel-light)", "stroke-width": 7 }),
      rect(sliderX - 24, 77, 48, 30, { rx: 8, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
      circle(sliderX, 92, 6, { fill: "var(--inst-brass)" }),
      path(`M ${sliderX} 218 L ${sliderX} 246 L 360 246`, { fill: "none", stroke: "var(--accent-positive)", "stroke-width": 2 }),
      circle(sliderX, 218, 4, { fill: "var(--accent-positive)" }),
      text(`${formatNumber(state.resistance)} Ω`, 360, 310, { fill: "var(--accent-primary)", "font-size": 24, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text("Sliding contact", sliderX, 62, { fill: "var(--text-secondary)", "font-size": 12, "text-anchor": "middle" })
    );
    host.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}

export function mountWireRouter(container, initialState = {}) {
  let state = { sag: 35, polarity: true, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    state.sag = clampNumber(state.sag, 0, 70, 35);
    state.polarity = state.polarity !== false;
    const root = svgRoot("0 0 720 360", "Color-coded flexible electrical leads");
    const color = state.polarity ? "var(--accent-positive)" : "var(--accent-negative)";
    root.append(
      instrumentTitle("WIRE ROUTER", "FLEXIBLE LEADS • NATURAL GRAVITY SAG"),
      // The red positive lead joins the two "+" terminals and the blue return
      // lead joins the two "−" terminals. Top labels sit below the lead sweep
      // so the sagging red lead never crosses the typography.
      brassTerminal(105, 100, "SOURCE +", state.polarity ? "+" : "−", 44),
      brassTerminal(615, 100, "METER +", state.polarity ? "+" : "−", 44),
      path(`M 105 100 C 105 ${100 + state.sag * 2}, 260 ${100 + state.sag * 2}, 360 ${100 + state.sag} S 615 ${100 + state.sag * 2}, 615 100`, { fill: "none", stroke: "#080b0f", "stroke-width": 8, opacity: 0.5 }),
      path(`M 105 100 C 105 ${100 + state.sag * 2}, 260 ${100 + state.sag * 2}, 360 ${100 + state.sag} S 615 ${100 + state.sag * 2}, 615 100`, { fill: "none", stroke: color, "stroke-width": 4 }),
      brassTerminal(105, 260, "METER −", state.polarity ? "−" : "+"),
      brassTerminal(615, 260, "RETURN −", state.polarity ? "−" : "+"),
      path(`M 105 260 C 105 ${260 - state.sag}, 260 ${260 - state.sag}, 360 ${260 - state.sag * 0.5} S 615 ${260 - state.sag}, 615 260`, { fill: "none", stroke: "var(--accent-negative)", "stroke-width": 4 }),
      text("Positive lead", 360, 82, { fill: "var(--accent-positive)", "font-size": 12, "text-anchor": "middle" }),
      text("Return lead", 360, 326, { fill: "#60A5FA", "font-size": 12, "text-anchor": "middle" })
    );
    host.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}

export function mountResistanceBox(container, initialState = {}) {
  let state = { hundreds: 0, tens: 0, units: 0, tenths: 0, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    const digits = ["hundreds", "tens", "units", "tenths"].map((key) => clampNumber(Math.round(finiteNumber(state[key], 0)), 0, 9, 0));
    const resistance = digits[0] * 100 + digits[1] * 10 + digits[2] + digits[3] / 10;
    state = { ...state, ...Object.fromEntries(["hundreds", "tens", "units", "tenths"].map((key, index) => [key, digits[index]])), resistance };
    const root = svgRoot("0 0 720 360", `Decade resistance box: ${resistance} ohms`);
    root.append(instrumentTitle("DECADE RESISTANCE BOX", "0–9999 Ω • ROTARY DECADE DIALS"), rect(85, 72, 550, 230, { rx: 18, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }));
    digits.forEach((digit, index) => {
      const x = 155 + index * 120;
      root.append(
        circle(x, 158, 43, { fill: "var(--inst-face)", stroke: "#111820", "stroke-width": 4 }),
        circle(x, 158, 33, { fill: "var(--inst-face-dim)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
        line(x, 158, x + 25 * Math.cos((digit / 10) * Math.PI * 2 - Math.PI / 2), 158 + 25 * Math.sin((digit / 10) * Math.PI * 2 - Math.PI / 2), { stroke: INK, "stroke-width": 3 }),
        circle(x, 158, 5, { fill: "var(--inst-brass)" }),
        text(String(digit), x, 190, { fill: INK, "font-size": 22, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
        text(["100 Ω", "10 Ω", "1 Ω", "0.1 Ω"][index], x, 224, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" })
      );
    });
    root.append(text(`${resistance.toFixed(1)} Ω`, 360, 338, { fill: "var(--accent-primary)", "font-size": 23, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }));
    host.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}

export function mountMeterBridge(container, initialState = {}) {
  let state = { knownResistance: 10, unknownResistance: 15, balanceLength: 40, showSolution: true, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    state.knownResistance = clampNumber(state.knownResistance, 0.1, 1000, 10);
    state.unknownResistance = clampNumber(state.unknownResistance, 0.1, 1000, 15);
    state.balanceLength = clampNumber(state.balanceLength, 0, 100, 0);
    state.showSolution = state.showSolution !== false;
    const bridge = calculateMeterBridge(state);
    state = { ...state, ...bridge };
    const root = svgRoot("0 0 960 520", `Meter bridge at ${state.balanceLength.toFixed(1)} centimetres`);
    const wireX = (length) => lerp(150, 810, length / 100);
    const jockeyX = wireX(state.balanceLength);
    const { nullLength, calculatedUnknown } = bridge;
    const deflection = clamp((state.balanceLength - nullLength) / 10, -1, 1);
    const balanced = Math.abs(state.balanceLength - nullLength) <= 0.15;
    const statusLine = state.showSolution
      ? `l = ${state.balanceLength.toFixed(1)} cm   •   null ≈ ${nullLength.toFixed(1)} cm`
      : `l = ${state.balanceLength.toFixed(1)} cm   •   ${balanced ? "NULL POINT" : "READ GALVANOMETER"}`;
    const resultLine = state.showSolution
      ? `X = ${formatNumber(calculatedUnknown)} Ω`
      : `R = ${formatNumber(state.knownResistance, 1)} Ω   •   X = ?`;
    root.append(
      instrumentTitle("METER BRIDGE", "CONSTANTAN SLIDE WIRE • 0–100 cm SCALE (LEFT ZERO)"),
      rect(90, 95, 780, 330, { rx: 18, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 3 }),
      rect(110, 112, 740, 280, { rx: 10, fill: "#503829", stroke: "#342319", "stroke-width": 2 }),
      rect(140, 166, 680, 20, { rx: 4, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      line(150, 176, 810, 176, { stroke: "var(--inst-copper)", "stroke-width": 5 }),
      linearTicks({ x1: 150, y1: 190, x2: 810, y2: 190, count: 100, majorEvery: 10, majorLength: 14, minorLength: 7, attrs: { stroke: "var(--inst-face)" } }),
      ...Array.from({ length: 11 }, (_, index) => text(String(index * 10), wireX(index * 10), 224, { fill: "var(--inst-face)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" })),
      rect(jockeyX - 14, 132, 28, 70, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
      line(jockeyX, 132, jockeyX, 176, { stroke: "var(--accent-amber)", "stroke-width": 4 }),
      circle(jockeyX, 176, 5, { fill: "var(--accent-amber)" }),
      text("JOCKEY", jockeyX, 119, { fill: "var(--text-primary)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
      brassTerminal(150, 285), brassTerminal(810, 285),
      text("R GAP", 150, 260, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle", "letter-spacing": ".06em" }),
      text("X GAP", 810, 260, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle", "letter-spacing": ".06em" }),
      line(150, 285, 810, 285, { stroke: "var(--accent-positive)", "stroke-width": 4 }),
      text("R", 250, 313, { fill: "var(--text-primary)", "font-size": 18, "font-weight": 700 }),
      text("X", 710, 313, { fill: "var(--text-primary)", "font-size": 18, "font-weight": 700 }),
      rect(300, 354, 360, 48, { rx: 8, fill: "var(--bg-panel)", stroke: "var(--border-strong)" }),
      text(statusLine, 480, 384, { fill: deflection === 0 ? "var(--accent-success)" : "var(--accent-amber)", "font-size": 13, "font-family": MONO, "text-anchor": "middle" }),
      text(resultLine, 480, 470, { fill: state.showSolution ? "var(--accent-primary)" : "var(--text-secondary)", "font-size": state.showSolution ? 22 : 15, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" })
    );
    host.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}

export function mountBatteryEliminator(container, initialState = {}) {
  let state = { voltage: 2, on: true, reversed: false, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    state.voltage = clampNumber(state.voltage, 0.5, 12, 2);
    state.on = state.on !== false;
    state.reversed = state.reversed === true;
    const root = svgRoot("0 0 420 240", `Battery eliminator ${state.on ? "on" : "off"} at ${state.voltage.toFixed(1)} volts DC`);
    root.append(
      instrumentTitle("BATTERY ELIMINATOR", "REGULATED DC SUPPLY"),
      rect(20, 58, 380, 132, { rx: 16, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(36, 74, 180, 70, { rx: 8, fill: "#0B0F14", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
      text("OUTPUT", 52, 94, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO }),
      text(`${state.voltage.toFixed(1)} V DC`, 126, 128, {
        fill: state.on ? "var(--accent-primary)" : "var(--text-muted)",
        "font-size": 23, "font-weight": 700, "font-family": MONO, "text-anchor": "middle"
      }),
      circle(250, 98, 7, { fill: state.on ? "var(--accent-success)" : "var(--border-strong)" }),
      text(state.on ? "ON" : "OFF", 264, 103, { fill: state.on ? "var(--text-primary)" : "var(--text-secondary)", "font-size": 13, "font-family": MONO }),
      brassTerminal(304, 148, "RED", state.reversed ? "−" : "+"),
      brassTerminal(368, 148, "BLACK", state.reversed ? "+" : "−"),
      text(state.reversed ? "POLARITY REVERSED" : "NORMAL POLARITY • 2 V / 1 A", 210, 214, {
        fill: state.reversed ? "var(--accent-fault)" : "var(--text-secondary)",
        "font-size": 12, "font-family": MONO, "text-anchor": "middle"
      })
    );
    host.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}

export function mountPlugKey(container, initialState = {}) {
  let state = { closed: true, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    state.closed = state.closed !== false;
    const root = svgRoot("0 0 360 240", `Plug key ${state.closed ? "closed" : "open"}`);
    root.append(
      instrumentTitle("PLUG KEY", "ONE-WAY TAPPING KEY"),
      rect(24, 58, 312, 132, { rx: 16, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(58, 118, 244, 20, { rx: 6, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      rect(78, 108, 34, 26, { rx: 5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.5 }),
      rect(248, 108, 34, 26, { rx: 5, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.5 }),
      group({ transform: state.closed ? "" : "rotate(-34 95 121)" }, [
        rect(95, 114, 150, 14, { rx: 7, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1.5 }),
        rect(154, 92, 32, 24, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
        circle(170, 104, 4, { fill: "var(--inst-brass)" })
      ]),
      text(state.closed ? "CLOSED • CURRENT FLOWS" : "OPEN • NO CURRENT", 180, 178, {
        fill: state.closed ? "var(--accent-success)" : "var(--accent-fault)",
        "font-size": 13, "font-weight": 700, "font-family": MONO, "text-anchor": "middle"
      }),
      text(state.closed ? "Plug fully inserted" : "Plug lifted out of the key", 180, 214, {
        fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle"
      })
    );
    host.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}
