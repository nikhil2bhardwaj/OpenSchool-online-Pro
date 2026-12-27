// Mechanics domain instrument mounts for OpenSchool-online physics labs.
// Pure vanilla ES6, lifecycle contract: { element, render, resize, destroy, getState }.

import { group, rect, circle, line, path, text, svgRoot, clamp, instrumentTitle } from "../instrument_utils.js";
import {
  calculateVernierReading, calculateScrewGaugeReading, calculateSpherometerRadius,
  VERNIER_CONSTANTS, SCREW_GAUGE_CONSTANTS
} from "../instrument_math.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../core/canvas_utils.js";

const MONO = "var(--font-mono)";
const VIEWBOX = "0 0 960 560";
const SVG_NS = "http://www.w3.org/2000/svg";

function makeMount(defaults, renderSvg, options = {}) {
  return (container, initialState = {}) => {
    let state = { ...defaults, ...initialState };
    const host = document.createElement("div");
    host.className = "instrument-svg-host";
    host.style.position = "relative";
    host.style.width = "100%";
    host.style.maxWidth = "960px";
    host.style.margin = "0 auto";
    container.append(host);

    const min = options.min ?? 0;
    const max = options.max ?? 100;
    const step = options.step ?? 1;
    const valueKey = options.valueKey;
    const loupeEnabled = !!options.loupe;

    // Canvas layer (overlays the SVG bench)
    let canvas = null;
    let canvasLifecycle = null;
    let canvasResizeDisconnect = null;
    if (options.canvas) {
      canvas = document.createElement("canvas");
      canvas.className = "mech-canvas";
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", options.canvasLabel || "Instrument canvas");
      canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;";
      host.append(canvas);
      const draw = (c, w, h) => {
        const { ctx, width, height } = prepareCanvasFrame(c, w, h);
        ctx.fillStyle = "rgba(11,15,20,0.25)";
        ctx.fillRect(0, 0, width, height);
        if (typeof options.drawCanvas === "function") options.drawCanvas(ctx, width, height, state);
      };
      canvasLifecycle = withCanvasLifecycle(canvas, draw, { animate: true });
      canvasResizeDisconnect = observeCanvasResize(canvas, () => { if (canvasLifecycle) canvasLifecycle.resize(); });
      canvasLifecycle.resize();
      canvasLifecycle.start();
    }

    const svgHost = document.createElement("div");
    svgHost.style.position = "relative";
    svgHost.style.zIndex = "2";
    host.append(svgHost);

    // Drag state
    let dragging = false;
    let startX = 0;
    let startY = 0;
    let startVal = 0;
    let handleCleanups = [];

    function adjust(delta) {
      const cur = Number(state[valueKey] ?? defaults[valueKey] ?? 0);
      const next = clamp(cur + delta, min, max);
      if (next === cur) return;
      state = { ...state, [valueKey]: next };
      render();
    }

    const onPointerDown = (e) => {
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      startVal = Number(state[valueKey]);
      try { (e.currentTarget || e.target).setPointerCapture?.(e.pointerId); } catch {}
      e.preventDefault?.();
    };
    const onPointerMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const steps = Math.round(dx / 8) + Math.round(dy / 8);
      const next = clamp(startVal + steps * step, min, max);
      if (next !== state[valueKey]) {
        state = { ...state, [valueKey]: next };
        render();
      }
    };
    const onPointerUp = () => { dragging = false; };
    const onPointerCancel = () => { dragging = false; };
    const onKeyDown = (e) => {
      if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); adjust(step); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); adjust(-step); }
    };

    document.addEventListener("mousemove", onPointerMove);
    document.addEventListener("mouseup", onPointerUp);

    const handleX = 880;
    const handleY = 120;

    function buildHandle() {
      const g = document.createElementNS(SVG_NS, "g");
      g.setAttribute("data-interactive-handle", "");
      g.setAttribute("tabindex", "0");
      g.setAttribute("role", "slider");
      g.setAttribute("aria-label", options.handleLabel || "Adjust instrument");
      g.setAttribute("aria-valuemin", String(min));
      g.setAttribute("aria-valuemax", String(max));
      g.setAttribute("aria-valuenow", String(state[valueKey]));
      g.setAttribute("transform", `translate(${handleX},${handleY})`);
      const circ = document.createElementNS(SVG_NS, "circle");
      circ.setAttribute("cx", "0");
      circ.setAttribute("cy", "0");
      circ.setAttribute("r", "16");
      circ.setAttribute("fill", "var(--inst-brass)");
      circ.setAttribute("stroke", "var(--inst-bezel)");
      circ.setAttribute("stroke-width", "2");
      g.append(circ);
      const t = document.createElementNS(SVG_NS, "text");
      t.setAttribute("x", "0");
      t.setAttribute("y", "5");
      t.setAttribute("text-anchor", "middle");
      t.setAttribute("fill", "var(--inst-ink)");
      t.setAttribute("font-size", "11");
      t.setAttribute("font-family", MONO);
      t.textContent = "H";
      g.append(t);
      handleCleanups = [];
      const track = (target, type, fn) => { target.addEventListener(type, fn); handleCleanups.push(() => target.removeEventListener(type, fn)); };
      track(g, "pointerdown", onPointerDown);
      track(g, "pointermove", onPointerMove);
      track(g, "pointerup", onPointerUp);
      track(g, "pointercancel", onPointerCancel);
      track(g, "keydown", onKeyDown);
      return g;
    }

    function buildLoupe() {
      if (!loupeEnabled) return null;
      const g = document.createElementNS(SVG_NS, "g");
      g.setAttribute("data-loupe", "");
      g.setAttribute("data-loupe-value", String(state[valueKey]));
      g.setAttribute("transform", "translate(820,440)");
      const circleOuter = document.createElementNS(SVG_NS, "circle");
      circleOuter.setAttribute("cx", "0");
      circleOuter.setAttribute("cy", "0");
      circleOuter.setAttribute("r", "100");
      circleOuter.setAttribute("fill", "var(--inst-face)");
      circleOuter.setAttribute("stroke", "var(--inst-bezel)");
      circleOuter.setAttribute("stroke-width", "3");
      g.append(circleOuter);
      // crosshair
      const hline = document.createElementNS(SVG_NS, "line");
      hline.setAttribute("x1", "-90"); hline.setAttribute("y1", "0"); hline.setAttribute("x2", "90"); hline.setAttribute("y2", "0");
      hline.setAttribute("stroke", "var(--accent-fault)"); hline.setAttribute("stroke-width", "1");
      g.append(hline);
      const vline = document.createElementNS(SVG_NS, "line");
      vline.setAttribute("x1", "0"); vline.setAttribute("y1", "-90"); vline.setAttribute("x2", "0"); vline.setAttribute("y2", "90");
      vline.setAttribute("stroke", "var(--accent-fault)"); vline.setAttribute("stroke-width", "1");
      g.append(vline);
      // magnified scale ticks
      for (let i = 0; i < 8; i++) {
        const x = -80 + i * 20;
        const tick = document.createElementNS(SVG_NS, "line");
        tick.setAttribute("x1", String(x)); tick.setAttribute("y1", "-70");
        tick.setAttribute("x2", String(x)); tick.setAttribute("y2", "-60");
        tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", "1");
        g.append(tick);
      }
      for (let i = 0; i < 6; i++) {
        const y = -80 + i * 24;
        const tick = document.createElementNS(SVG_NS, "line");
        tick.setAttribute("x1", "-70"); tick.setAttribute("y1", String(y));
        tick.setAttribute("x2", "-60"); tick.setAttribute("y2", String(y));
        tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", "1");
        g.append(tick);
      }
      const readout = document.createElementNS(SVG_NS, "text");
      readout.setAttribute("x", "0");
      readout.setAttribute("y", "40");
      readout.setAttribute("text-anchor", "middle");
      readout.setAttribute("fill", "var(--inst-ink)");
      readout.setAttribute("font-size", "11");
      readout.setAttribute("font-family", MONO);
      readout.textContent = Number.isFinite(Number(state[valueKey])) ? Number(state[valueKey]).toFixed(2) : String(state[valueKey]);
      g.append(readout);
      return g;
    }

    function render(patch = {}) {
      if (patch && typeof patch === "object") state = { ...state, ...patch };
      const baseSvg = renderSvg(state);
      // inject handle
      const handleG = buildHandle();
      baseSvg.append(handleG);
      // inject loupe
      const loupeG = buildLoupe();
      if (loupeG) baseSvg.append(loupeG);
      svgHost.replaceChildren(baseSvg);
      if (canvasLifecycle) canvasLifecycle.resize();
      return { ...state };
    }

    render();

    return {
      element: host,
      render,
      resize() { if (canvasLifecycle) canvasLifecycle.resize(); },
      destroy() {
        for (const c of handleCleanups) { try { c(); } catch {} }
        handleCleanups = [];
        document.removeEventListener("mousemove", onPointerMove);
        document.removeEventListener("mouseup", onPointerUp);
        if (canvasResizeDisconnect) canvasResizeDisconnect();
        if (canvasLifecycle) canvasLifecycle.destroy();
        host.remove();
      },
      getState: () => ({ ...state })
    };
  };
}

// --- Vernier Caliper ---
export const mountVernierCaliper = makeMount(
  { mainScale: 4.2, vernierDivision: 18, zeroError: 0, zeroCorrectionApplied: true, parallaxView: false, eyeAligned: true },
  (state) => {
    const reading = calculateVernierReading(state);
    const zeroCorrectionApplied = Boolean(state.zeroCorrectionApplied);
    const correctedReading = zeroCorrectionApplied ? reading.correctedReading : reading.observedReading;
    const zeroX = 480;
    const mainTickPx = 7.2;
    const vernierTickPx = mainTickPx * (reading.vsdCm / reading.msdCm);
    const scaleLeft = 330;
    const scaleRight = 750;
    const mainTicks = [];
    for (let index = -12; index <= 60; index += 1) {
      const value = reading.mainScale + index * reading.msdCm;
      const x = zeroX + (value - reading.observedReading) / reading.msdCm * mainTickPx;
      if (value < 0 || x < scaleLeft || x > scaleRight) continue;
      const major = ((index % 5) + 5) % 5 === 0;
      mainTicks.push(
        line(x, 170, x, major ? 194 : 184, { stroke: "var(--inst-ink)", "stroke-width": major ? 1.5 : 0.8 }),
        major && x > scaleLeft + 12 && x < scaleRight - 12
          ? text(value.toFixed(1), x, 160, { fill: "var(--inst-face)", "font-size": 10, "font-family": MONO, "text-anchor": "middle" })
          : null
      );
    }
    const vernierTicks = [];
    for (let index = 0; index < VERNIER_CONSTANTS.DIVISIONS; index += 1) {
      const x = zeroX + index * vernierTickPx;
      if (x < scaleLeft || x > scaleRight) continue;
      vernierTicks.push(line(x, 212, x, index % 5 === 0 ? 237 : 227, { stroke: "var(--inst-ink)", "stroke-width": index % 5 === 0 ? 1.2 : 0.8 }));
    }
    const coincidenceX = zeroX + reading.vernierDivision * vernierTickPx;
    const root = svgRoot(VIEWBOX, "Vernier caliper precision scale");
    root.append(
      instrumentTitle("VERNIER CALIPER", "0.002 cm LEAST COUNT \u2022 50 VSD = 49 MSD"),
      rect(85, 100, 790, 300, { rx: 20, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(110, 190, 250, 72, { rx: 8, fill: "var(--inst-face)", stroke: "#999184", "stroke-width": 2 }),
      path("M 115 190 L 115 135 L 145 135 L 145 190 Z", { fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
      path(`M 330 262 L ${zeroX} 262 L ${zeroX} 218 L 330 218 Z`, { fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
      rect(scaleLeft, 170, scaleRight - scaleLeft, 42, { rx: 5, fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      rect(scaleLeft, 212, scaleRight - scaleLeft, 65, { rx: 5, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      ...mainTicks,
      ...vernierTicks,
      line(coincidenceX, 165, coincidenceX, 279, { stroke: "var(--accent-positive)", "stroke-width": 1.5 }),
      text("VERNIER 0", zeroX, 306, { fill: "var(--inst-face)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      text(`TR = ${correctedReading.toFixed(3)} cm`, 480, 465, { fill: "var(--accent-primary)", "font-size": 25, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text(`Observed ${reading.observedReading.toFixed(3)} \u2212 ZE (${reading.zeroError.toFixed(3)}) when corrected`, 480, 495, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    return root;
  },
  {
    valueKey: "vernierDivision",
    min: 0,
    max: 49,
    step: 1,
    handleLabel: "Adjust vernier coincidence",
    loupe: true
  }
);

// --- Screw Gauge ---
export const mountScrewGauge = makeMount(
  { pitchReading: 10, circularDivision: 32, zeroError: 0, ratchetUsed: true, overtightened: false, backlashCompensated: true, zeroErrorSignFlipped: false, zeroCorrectionApplied: true },
  (state) => {
    const reading = calculateScrewGaugeReading(state);
    const zeroCorrectionApplied = state.zeroCorrectionApplied !== false;
    const effectiveZE = state.zeroErrorSignFlipped ? -reading.zeroError : reading.zeroError;
    const correctedReading = zeroCorrectionApplied ? reading.observedReading - effectiveZE : reading.observedReading;
    const pitchTickPx = 19;
    const circularTickPx = 2.35;
    const pitchX = 175 + reading.pitchReading * pitchTickPx;
    const circularY = 184 + reading.circularDivision * circularTickPx;
    const root = svgRoot(VIEWBOX, "Screw gauge precision scale");
    root.append(
      instrumentTitle("SCREW GAUGE", "0.01 mm LEAST COUNT \u2022 0.5 mm PITCH"),
      rect(95, 100, 770, 300, { rx: 20, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(155, 190, 440, 105, { rx: 10, fill: "var(--inst-face)", stroke: "#999184", "stroke-width": 2 }),
      rect(595, 175, 150, 135, { rx: 12, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
      ...Array.from({ length: 21 }, (_, index) => {
        const x = 175 + index * pitchTickPx;
        const major = index % 2 === 0;
        return group([
          line(x, 190, x, major ? 225 : 214, { stroke: "var(--inst-ink)", "stroke-width": major ? 1.5 : 0.8 }),
          line(x, 272, x, major ? 258 : 265, { stroke: "var(--inst-ink)", "stroke-width": 1 }),
          major ? text((index * SCREW_GAUGE_CONSTANTS.PITCH_MM).toFixed(1), x, 246, { fill: "var(--inst-ink)", "font-size": 10, "font-family": MONO, "text-anchor": "middle" }) : null
        ]);
      }),
      line(175, 272, 555, 272, { stroke: "var(--inst-ink)", "stroke-width": 1 }),
      ...Array.from({ length: 50 }, (_, index) => {
        const y = 184 + index * circularTickPx;
        return line(675, y, index % 5 === 0 ? 704 : 692, y, { stroke: "var(--inst-ink)", "stroke-width": index % 5 === 0 ? 1.2 : 0.7 });
      }),
      line(pitchX, 180, pitchX, 290, { stroke: "var(--accent-positive)", "stroke-width": 1.5 }),
      line(590, circularY, 760, circularY, { stroke: "var(--accent-amber)", "stroke-width": 1.5 }),
      (!state.ratchetUsed || state.overtightened) ? path(`M 720 150 L 760 150 L 740 120 Z`, { fill: "var(--accent-fault)", opacity: 0.5 }) : null,
      state.zeroErrorSignFlipped ? text("\u2212ZE", 760, 300, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO }) : null,
      text("PITCH SCALE \u2022 0.5 mm DIVISIONS", 370, 330, { fill: "var(--inst-ink)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }),
      text("CIRCULAR SCALE", 670, 340, { fill: "var(--inst-ink)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
      text(`TR = ${correctedReading.toFixed(2)} mm`, 480, 465, { fill: "var(--accent-primary)", "font-size": 20, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text("LC = pitch / circular divisions = 0.5 mm / 50 = 0.01 mm", 480, 495, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    return root;
  },
  {
    valueKey: "circularDivision",
    min: 0,
    max: 49,
    step: 1,
    handleLabel: "Adjust circular scale",
    loupe: true
  }
);

// --- Spherometer ---
export const mountSpherometer = makeMount(
  { legSpacing: 50, height: 5, unevenBase: false },
  (state) => {
    const pitch = 0.5, nDiv = 50;
    const cx = 480, cy = 280;
    const outerRadius = 170, innerRadius = 130;
    const majorTicks = [], minorTicks = [];
    for (let i = 0; i <= nDiv; i++) {
      const angle = (i * 360) / nDiv;
      const rad = angle * Math.PI / 180;
      const majorX = cx + outerRadius * Math.cos(rad);
      const majorY = cy - outerRadius * Math.sin(rad);
      const minorX = cx + (outerRadius - 10) * Math.cos(rad);
      const minorY = cy - (outerRadius - 10) * Math.sin(rad);
      majorTicks.push(line(majorX, majorY, majorX + 8 * Math.cos(rad), majorY - 8 * Math.sin(rad), { stroke: "var(--inst-ink)", "stroke-width": 1.5 }));
      minorTicks.push(line(minorX, minorY, minorX + 4 * Math.cos(rad), minorY - 4 * Math.sin(rad), { stroke: "var(--inst-ink)", "stroke-width": 0.8 }));
    }
    const reading = calculateSpherometerRadius({ legSpacing: state.legSpacing, height: state.height, unevenBase: state.unevenBase });
    const root = svgRoot(VIEWBOX, "Spherometer precision scale");
    root.append(
      instrumentTitle("SPHEROMETER", "0.01 mm LEAST COUNT \u2022 0.5 mm PITCH"),
      circle(cx, cy, outerRadius, { fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      circle(cx, cy, innerRadius, { fill: "var(--inst-face-dim)", stroke: "none" }),
      ...majorTicks, ...minorTicks,
      text(`R = ${reading.radius.toFixed(2)} mm`, cx, cy + outerRadius + 30, { fill: "var(--accent-primary)", "font-size": 18, "font-family": MONO, "text-anchor": "middle" }),
      text(`h = ${state.height} mm \u2022 l = ${state.legSpacing} mm`, cx, cy + outerRadius + 50, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      state.unevenBase ? text("LEVEL BASE FIRST", cx, cy - outerRadius - 12, { fill: "var(--accent-fault)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }) : null
    );
    return root;
  },
  {
    valueKey: "height",
    min: 0.1,
    max: 10,
    step: 0.1,
    handleLabel: "Adjust sagitta height",
    loupe: true
  }
);

// --- Simple Pendulum ---
export const mountSimplePendulum = makeMount(
  { lengthCm: 80, amplitudeDeg: 10, conical: false, bobRadiusCm: 1.2 },
  (state) => {
    const Lcm = state.lengthCm || state.length || 80;
    const Lm = Lcm / 100;
    const g = 9.8;
    const period = 2 * Math.PI * Math.sqrt(Lm / g);
    const amp = (state.amplitudeDeg || 0) * Math.PI / 180;
    const cx = 480, topY = 80;
    const bobX = cx + (Lcm * 2.5) * Math.sin(amp);
    const bobY = topY + (Lcm * 2.5) * Math.cos(amp);
    const root = svgRoot(VIEWBOX, "Simple pendulum");
    root.append(
      instrumentTitle("SIMPLE PENDULUM", "T = 2\u03c0\u221a(L/g)"),
      line(cx, topY, bobX, bobY, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      circle(bobX, bobY, (state.bobRadiusCm || 1.2) * 8, { fill: "var(--accent-primary)", stroke: "var(--inst-bezel)", "stroke-width": 1 }),
      circle(cx, topY, 6, { fill: "var(--inst-brass)" }),
      text(`L = ${Lcm} cm`, cx, 520, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`T = ${period.toFixed(3)} s`, cx, 500, { fill: "var(--accent-primary)", "font-size": 16, "font-family": MONO, "text-anchor": "middle" }),
      state.conical ? text("CONICAL SWING FAULT", cx, 60, { fill: "var(--accent-fault)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }) : null
    );
    return root;
  },
  {
    valueKey: "lengthCm",
    min: 20,
    max: 120,
    step: 1,
    handleLabel: "Adjust pendulum length",
    loupe: true,
    canvas: true,
    canvasLabel: "Pendulum oscillation canvas",
    animate: true,
    drawCanvas: (ctx, w, h, state) => {
      const Lcm = state.lengthCm || 80;
      const cx = w / 2;
      const topY = 20;
      const scale = 2.5;
      const amp = (state.amplitudeDeg || 0) * Math.PI / 180;
      const bobX = cx + (Lcm * scale) * Math.sin(amp) * 0.3;
      const bobY = topY + (Lcm * scale) * Math.cos(amp) * 0.3;
      ctx.strokeStyle = "#2DD4BF";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, topY);
      ctx.lineTo(bobX, bobY);
      ctx.stroke();
      ctx.fillStyle = "#2DD4BF";
      ctx.beginPath();
      ctx.arc(bobX, bobY, (state.bobRadiusCm || 1.2) * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
);

// --- Digital Stopwatch ---
export function mountDigitalStopwatch(container, initialState = {}) {
  let state = { timeS: 0, running: false, laps: [], ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-svg-host";
  host.style.position = "relative";
  host.style.width = "100%";
  host.style.maxWidth = "960px";
  host.style.margin = "0 auto";
  container.append(host);

  let timer = null;
  function start() {
    if (timer) return;
    state.running = true;
    const startTs = performance.now() - state.timeS * 1000;
    timer = setInterval(() => {
      state.timeS = (performance.now() - startTs) / 1000;
      render();
    }, 100);
  }
  function stop() { if (timer) { clearInterval(timer); timer = null; } state.running = false; }
  function reset() { stop(); state.timeS = 0; state.laps = []; render(); }
  function lap() { state.laps = [...state.laps, state.timeS]; render(); }

  let dragging = false;
  let startX = 0;
  let startY = 0;
  let startVal = 0;
  const min = 0, max = 120, step = 0.01, valueKey = "timeS";
  function adjust(delta) {
    const cur = Number(state.timeS || 0);
    const next = clamp(cur + delta, min, max);
    if (next === cur) return;
    state.timeS = next;
    render();
  }
  const onPointerDown = (e) => {
    dragging = true;
    startX = e.clientX;
    startY = e.clientY;
    startVal = Number(state.timeS);
    e.preventDefault?.();
  };
  const onPointerMove = (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    const steps = Math.round(dx / 8) + Math.round(dy / 8);
    const next = clamp(startVal + steps * step, min, max);
    if (next !== state.timeS) { state.timeS = next; render(); }
  };
  const onPointerUp = () => { dragging = false; };
  const onPointerCancel = () => { dragging = false; };
  const onKeyDown = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); adjust(step); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); adjust(-step); }
  };
  document.addEventListener("mousemove", onPointerMove);
  document.addEventListener("mouseup", onPointerUp);

  const handleX = 880, handleY = 120;
  function buildHandle(rootState) {
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("data-interactive-handle", "");
    g.setAttribute("tabindex", "0");
    g.setAttribute("role", "slider");
    g.setAttribute("aria-label", "Adjust elapsed time");
    g.setAttribute("aria-valuemin", "0");
    g.setAttribute("aria-valuemax", "120");
    g.setAttribute("aria-valuenow", String(state.timeS));
    g.setAttribute("transform", `translate(${handleX},${handleY})`);
    const circ = document.createElementNS(SVG_NS, "circle");
    circ.setAttribute("cx", "0"); circ.setAttribute("cy", "0"); circ.setAttribute("r", "16");
    circ.setAttribute("fill", "var(--inst-brass)"); circ.setAttribute("stroke", "var(--inst-bezel)"); circ.setAttribute("stroke-width", "2");
    g.append(circ);
    const t = document.createElementNS(SVG_NS, "text");
    t.setAttribute("x", "0"); t.setAttribute("y", "5"); t.setAttribute("text-anchor", "middle");
    t.setAttribute("fill", "var(--inst-ink)"); t.setAttribute("font-size", "11"); t.setAttribute("font-family", MONO);
    t.textContent = "H";
    g.append(t);
    g.addEventListener("pointerdown", onPointerDown);
    g.addEventListener("pointermove", onPointerMove);
    g.addEventListener("pointerup", onPointerUp);
    g.addEventListener("pointercancel", onPointerCancel);
    g.addEventListener("keydown", onKeyDown);
    return g;
  }

  const btn = (label, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("tabindex", "0");
    b.setAttribute("role", "button");
    b.setAttribute("aria-label", label);
    b.style.cssText = "padding:6px 14px;margin:4px;border-radius:6px;border:1px solid var(--inst-bezel-light);background:var(--inst-bezel);color:var(--text-primary);font:600 12px var(--font-mono);cursor:pointer;";
    b.textContent = label;
    b.addEventListener("click", onClick);
    b.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } });
    return b;
  };

  const btnRow = document.createElement("div");
  btnRow.style.cssText = "display:flex;justify-content:center;gap:8px;margin:8px;flex-wrap:wrap;";
  const startBtn = btn(state.running ? "STOP" : "START", () => { state.running ? stop() : start(); render(); });
  const resetBtn = btn("RESET", () => reset());
  const lapBtn = btn("LAP", () => lap());
  btnRow.append(startBtn, resetBtn, lapBtn);
  host.append(btnRow);

  function render(patch = {}) {
    const prevRunning = state.running;
    if (patch && typeof patch === "object") state = { ...state, ...patch };
    if (patch && patch.running === true && !prevRunning) start();
    if (patch && patch.running === false && prevRunning) stop();

    const mm = Math.floor(state.timeS / 60);
    const ss = (state.timeS % 60).toFixed(2);
    const root = svgRoot(VIEWBOX, "Digital stopwatch");
    root.append(
      instrumentTitle("DIGITAL STOPWATCH", "0.01 s RESOLUTION"),
      rect(300, 150, 360, 120, { rx: 16, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(320, 170, 320, 80, { rx: 8, fill: "#0B0F14", stroke: "var(--accent-primary)", "stroke-width": 2 }),
      text(`${String(mm).padStart(2, "0")}:${ss.padStart(5, "0")}`, 480, 225, { fill: "var(--accent-primary)", "font-size": 44, "font-family": MONO, "text-anchor": "middle", "font-weight": 700 }),
      text(`Laps: ${state.laps.map(l => l.toFixed(2)).join(", ")}`, 480, 380, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" })
    );
    const handleG = buildHandle(state);
    root.append(handleG);
    host.replaceChildren(root);
    host.append(btnRow);
    startBtn.textContent = state.running ? "STOP" : "START";
    return { ...state };
  }

  if (state.running) start();
  const keyHandler = (e) => { if (e.code === "Space") { e.preventDefault(); state.running ? stop() : start(); render(); } };
  host.tabIndex = 0;
  host.addEventListener("keydown", keyHandler);

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() { if (timer) clearInterval(timer); host.removeEventListener("keydown", keyHandler); document.removeEventListener("mousemove", onPointerMove); document.removeEventListener("mouseup", onPointerUp); host.remove(); },
    getState: () => ({ ...state })
  };
}

// --- Helical Spring ---
export const mountHelicalSpring = makeMount(
  { loadN: 2, extensionCm: 4, elasticLimitN: 8, exceeded: false },
  (state) => {
    const F = state.loadN || 0;
    const x = state.extensionCm || 0;
    const k = x > 0 ? F / x : 0;
    const cx = 480, cy = 200;
    const points = [];
    const turns = 10;
    const extension = x;
    for (let i = 0; i <= turns * 10; i++) {
      const theta = (i / 10) * (2 * Math.PI / turns);
      const r = 30 + (extension / turns) * (i / (turns * 10));
      points.push(`${cx + r * Math.cos(theta)} ${cy + r * Math.sin(theta)}`);
    }
    const d = points.map((p, i) => (i === 0 ? `M ${p}` : `L ${p}`)).join(" ");
    const root = svgRoot(VIEWBOX, "Helical spring");
    root.append(
      instrumentTitle("HELICAL SPRING", "F = kx"),
      path(d, { fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2 }),
      circle(cx, cy, 6, { fill: "var(--inst-brass)" }),
      text(`k = ${k.toFixed(2)} N/cm`, cx, cy + 120, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`F = ${F.toFixed(1)} N`, cx, cy + 140, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      state.exceeded || F > (state.elasticLimitN || 8) ? text("ELASTIC LIMIT EXCEEDED", cx, 80, { fill: "var(--accent-fault)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }) : null
    );
    return root;
  },
  { valueKey: "loadN", min: 0, max: 20, step: 0.1, handleLabel: "Adjust applied load" }
);

// --- Capillary Tube Rig ---
export const mountCapillaryTubeRig = makeMount(
  { radiusMm: 1, riseCm: 5, contactAngleDeg: 0, greasy: false, airBubble: false },
  (state) => {
    const cx = 480, cy = 120;
    const height = (state.riseCm || 5) * 12;
    const root = svgRoot(VIEWBOX, "Capillary tube rig");
    root.append(
      instrumentTitle("CAPILLARY TUBE", "CONCAVE MENISCUS"),
      line(cx - 20, cy, cx - 20, cy + height, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      line(cx + 20, cy, cx + 20, cy + height, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      line(cx - 20, cy, cx + 20, cy, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      path(`M ${cx - 20} ${cy + height} Q ${cx} ${cy + height - 8} ${cx + 20} ${cy + height}`, { fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2 }),
      text(`h = ${state.riseCm} cm`, cx, cy + height + 25, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      state.greasy ? text("GREASY TUBE", cx, cy - 15, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null,
      state.airBubble ? text("AIR BUBBLE", cx + 60, cy + height / 2, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700 }) : null
    );
    return root;
  },
  {
    valueKey: "riseCm",
    min: 0,
    max: 15,
    step: 0.1,
    handleLabel: "Adjust capillary rise",
    loupe: true,
    canvas: true,
    canvasLabel: "Capillary meniscus canvas",
    drawCanvas: (ctx, w, h, state) => {
      const cx = w / 2;
      const tubeH = (state.riseCm || 5) * 8;
      ctx.strokeStyle = "#2DD4BF";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 20, 10);
      ctx.lineTo(cx - 20, 10 + tubeH);
      ctx.moveTo(cx + 20, 10);
      ctx.lineTo(cx + 20, 10 + tubeH);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 20, 10 + tubeH);
      ctx.quadraticCurveTo(cx, 10 + tubeH - 8, cx + 20, 10 + tubeH);
      ctx.stroke();
    }
  }
);

// --- Stokes Viscosity Tube ---
export const mountStokesViscosityTube = makeMount(
  { ballRadiusMm: 2, terminalVelocityCmS: 5, wallEffect: false, tooEarly: false },
  (state) => {
    const cx = 480, cy = 120;
    const tubeR = 40, travel = 260;
    const root = svgRoot(VIEWBOX, "Stokes viscosity tube");
    root.append(
      instrumentTitle("STOKES VISCOSITY TUBE", "v_t = 2r\u00b2(\u03c1_s\u2212\u03c1_l)g / 9\u03b7"),
      circle(cx, cy, tubeR, { fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      line(cx - tubeR, cy, cx - tubeR, cy + travel, { stroke: "var(--accent-primary)", "stroke-width": 1 }),
      line(cx + tubeR, cy, cx + tubeR, cy + travel, { stroke: "var(--accent-primary)", "stroke-width": 1 }),
      circle(cx, cy + 8, state.ballRadiusMm * 4, { fill: "var(--accent-primary)" }),
      circle(cx, cy + travel - 8, state.ballRadiusMm * 4, { fill: "var(--accent-primary)" }),
      text(`v_t = ${state.terminalVelocityCmS} cm/s`, cx, cy + travel + 25, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      state.wallEffect ? text("WALL EFFECT", cx, cy + 12, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null,
      state.tooEarly ? text("BEFORE TERMINAL v", cx, 60, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null
    );
    return root;
  },
  {
    valueKey: "terminalVelocityCmS",
    min: 0.1,
    max: 20,
    step: 0.1,
    handleLabel: "Adjust terminal velocity",
    canvas: true,
    canvasLabel: "Stokes falling sphere canvas",
    drawCanvas: (ctx, w, h, state) => {
      const cx = w / 2;
      const tubeR = 30;
      const travel = h - 40;
      ctx.strokeStyle = "#2DD4BF";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - tubeR, 20);
      ctx.lineTo(cx - tubeR, 20 + travel);
      ctx.moveTo(cx + tubeR, 20);
      ctx.lineTo(cx + tubeR, 20 + travel);
      ctx.stroke();
      const ballR = (state.ballRadiusMm || 2) * 3;
      const y = 20 + travel * 0.3;
      ctx.fillStyle = "#2DD4BF";
      ctx.beginPath();
      ctx.arc(cx, y, ballR, 0, Math.PI * 2);
      ctx.fill();
    }
  }
);

// --- Resonance Tube ---
export const mountResonanceTube = makeMount(
  { frequencyHz: 512, l1Cm: 16, l2Cm: 50 },
  (state) => {
    const cx = 480, cy = 80;
    const tubeLen = 320;
    const openEndY = cy + tubeLen;
    const l1 = (state.l1Cm || 0) * 2;
    const l2 = (state.l2Cm || 0) * 2;
    const e = ((state.l2Cm || 0) - 3 * (state.l1Cm || 0)) / 2;
    const root = svgRoot(VIEWBOX, "Resonance tube");
    root.append(
      instrumentTitle("RESONANCE TUBE", "v = 2f(l\u2082 \u2212 l\u2081)"),
      line(cx - 20, cy, cx + 20, cy, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      line(cx - 20, cy + tubeLen, cx + 20, cy + tubeLen, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      line(cx - 15, cy, cx - 15, cy + tubeLen, { stroke: "var(--accent-primary)", "stroke-width": 1 }),
      line(cx + 15, cy, cx + 15, cy + tubeLen, { stroke: "var(--accent-primary)", "stroke-width": 1 }),
      path(`M ${cx - 25} ${openEndY} A 25 12 0 0 0 ${cx + 25} ${openEndY}`, { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2 }),
      text(`f = ${state.frequencyHz} Hz`, cx, cy - 12, { fill: "var(--accent-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`l\u2081 = ${state.l1Cm} cm`, cx - 90, cy + l1, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO }),
      text(`l\u2082 = ${state.l2Cm} cm`, cx + 60, cy + l2, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO }),
      text(`e = ${e.toFixed(2)} cm`, cx, openEndY + 22, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      text("Node: closed end \u2022 Antinode: open mouth", cx, openEndY + 40, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "middle" }),
      (state.l2Cm || 0) < 3 * (state.l1Cm || 0) ? text("NEGATIVE END CORRECTION", cx, openEndY + 58, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null
    );
    return root;
  },
  {
    valueKey: "l1Cm",
    min: 1,
    max: 80,
    step: 0.1,
    handleLabel: "Adjust first resonance length",
    canvas: true,
    canvasLabel: "Resonance air column canvas",
    drawCanvas: (ctx, w, h, state) => {
      const cx = w / 2;
      ctx.strokeStyle = "#2DD4BF";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 15, 10);
      ctx.lineTo(cx - 15, h - 10);
      ctx.moveTo(cx + 15, 10);
      ctx.lineTo(cx + 15, h - 10);
      ctx.stroke();
      ctx.strokeStyle = "#F59E0B";
      ctx.beginPath();
      for (let y = 10; y <= h - 10; y += 2) {
        const x = cx + Math.sin(y * 0.1) * 8;
        if (y === 10) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  }
);

// --- Friction Block Ramp ---
export const mountFrictionBlockRamp = makeMount(
  { massKg: 2, angleDeg: 30, appliedForceN: 5, coefficient: 0.4 },
  (state) => {
    const theta = (state.angleDeg || 0) * Math.PI / 180;
    const cx = 480, cy = 300;
    const planeLen = 260;
    const x1 = cx - planeLen / 2, y1 = cy + (planeLen / 2) * Math.tan(theta);
    const x2 = cx + planeLen / 2, y2 = cy - (planeLen / 2) * Math.tan(theta);
    const root = svgRoot(VIEWBOX, "Friction block ramp");
    root.append(
      instrumentTitle("FRICTION BLOCK ON INCLINED PLANE", "APPLIED FORCE PARALLEL TO PLANE"),
      line(x1, y1, x2, y2, { stroke: "var(--inst-wood)", "stroke-width": 4 }),
      rect(cx - 30, cy - 20, 60, 40, { rx: 4, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 2, transform: `rotate(${-state.angleDeg || 0} ${cx} ${cy})` }),
      text(`\u03b8 = ${(state.angleDeg || 0).toFixed(1)}\u00b0`, cx, y2 - 20, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`\u03bc = ${(state.coefficient || 0).toFixed(2)}`, cx, y2 - 5, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`F_applied = ${(state.appliedForceN || 0).toFixed(1)} N (parallel)`, cx, y1 + 30, { fill: "var(--accent-amber)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    return root;
  },
  { valueKey: "angleDeg", min: 0, max: 60, step: 1, handleLabel: "Adjust incline angle" }
);

// --- Spring Balance ---
export const mountSpringBalance = makeMount(
  { loadN: 5, rangeN: 10 },
  (state) => {
    const maxForce = state.rangeN || 10;
    const current = state.loadN || 0;
    const cx = 480, cy = 260;
    const scaleLen = 260;
    const zeroX = cx - scaleLen / 2;
    const pxPerN = scaleLen / maxForce;
    const needleX = zeroX + current * pxPerN;
    const root = svgRoot(VIEWBOX, "Spring balance");
    root.append(
      instrumentTitle("SPRING BALANCE", "F = kx"),
      rect(zeroX - 20, cy - 40, scaleLen + 40, 80, { rx: 8, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      line(zeroX, cy, zeroX + scaleLen, cy, { stroke: "var(--inst-ink)", "stroke-width": 2 }),
      ...Array.from({ length: maxForce + 1 }, (_, i) => line(zeroX + i * pxPerN, cy - 8, zeroX + i * pxPerN, cy + 8, { stroke: "var(--inst-ink)", "stroke-width": 1.2 })),
      line(needleX, cy - 25, needleX, cy + 25, { stroke: "var(--accent-fault)", "stroke-width": 2.5 }),
      text(`${current.toFixed(1)} N`, cx, cy + 60, { fill: "var(--accent-primary)", "font-size": 18, "font-family": MONO, "text-anchor": "middle" })
    );
    return root;
  },
  { valueKey: "loadN", min: 0, max: 20, step: 0.1, handleLabel: "Adjust load" }
);

// --- Archimedes Rig ---
export const mountArchimedesRig = makeMount(
  { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: false, spoutNotPrimed: false },
  (state) => {
    const cx = 480, cy = 200;
    const buoyant = (state.weightAirN || 0) - (state.weightWaterN || 0);
    const root = svgRoot(VIEWBOX, "Archimedes buoyancy rig");
    root.append(
      instrumentTitle("ARCHIMEDES BUOYANCY RIG", "F_b = W_air \u2212 W_liquid"),
      rect(cx - 120, cy - 60, 240, 160, { rx: 12, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      line(cx - 100, cy, cx + 100, cy, { stroke: "var(--accent-negative)", "stroke-width": 1, "stroke-dasharray": "4 3" }),
      circle(cx, cy + 40, 18, { fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
      text(`W_air = ${(state.weightAirN || 0).toFixed(1)} N`, cx, cy - 90, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`W_liq = ${(state.weightWaterN || 0).toFixed(1)} N`, cx, cy - 70, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`F_b = ${buoyant.toFixed(2)} N`, cx, cy + 100, { fill: "var(--accent-primary)", "font-size": 16, "font-family": MONO, "text-anchor": "middle" }),
      state.touchingBottom ? text("TOUCHING BOTTOM (FAULT)", cx, cy + 130, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null,
      state.spoutNotPrimed ? text("SPOUT NOT PRIMED", cx, cy + 148, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null
    );
    return root;
  },
  {
    valueKey: "weightWaterN",
    min: 0,
    max: 20,
    step: 0.1,
    handleLabel: "Adjust weight in liquid",
    canvas: true,
    canvasLabel: "Archimedes buoyancy canvas",
    drawCanvas: (ctx, w, h, state) => {
      const cx = w / 2;
      ctx.fillStyle = "rgba(190,224,255,0.15)";
      ctx.fillRect(cx - 60, h * 0.35, 120, h * 0.5);
      ctx.strokeStyle = "rgba(210,232,255,0.55)";
      ctx.strokeRect(cx - 60, h * 0.35, 120, h * 0.5);
      ctx.fillStyle = "#C99A45";
      ctx.beginPath();
      ctx.arc(cx, h * 0.5, 12, 0, Math.PI * 2);
      ctx.fill();
    }
  }
);

// --- Sound Reflection Rig ---
export const mountSoundReflectionRig = makeMount(
  { angleIncidenceDeg: 45, angleReflectionDeg: 45, bafflePresent: true, directLeakage: false },
  (state) => {
    const cx = 480, cy = 280;
    const i = state.angleIncidenceDeg || 0;
    const r = state.angleReflectionDeg || 0;
    const radI = i * Math.PI / 180;
    const radR = r * Math.PI / 180;
    const L = 180;
    const srcX = cx - L * Math.cos(radI);
    const srcY = cy - L * Math.sin(radI);
    const detX = cx + L * Math.cos(radR);
    const detY = cy - L * Math.sin(radR);
    const root = svgRoot(VIEWBOX, "Sound reflection rig");
    root.append(
      instrumentTitle("SOUND REFLECTION", "i = r"),
      // normal line
      line(cx, cy - 140, cx, cy + 140, { stroke: "var(--text-muted)", "stroke-width": 1, "stroke-dasharray": "6 4" }),
      text("Normal", cx + 8, cy - 148, { fill: "var(--text-muted)", "font-size": 10, "font-family": MONO }),
      // reflector wall
      line(cx, cy - 160, cx, cy + 160, { stroke: "var(--inst-bezel)", "stroke-width": 4 }),
      // source
      circle(srcX, srcY, 18, { fill: "var(--accent-primary)" }),
      text("Source", srcX, srcY + 40, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      // detector
      circle(detX, detY, 18, { fill: "var(--accent-amber)" }),
      text("Detector", detX, detY + 40, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      // incident ray
      line(srcX, srcY, cx, cy, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      // reflected ray
      line(cx, cy, detX, detY, { stroke: "var(--accent-amber)", "stroke-width": 2 }),
      text(`i = ${i}\u00b0`, srcX + 20, srcY - 10, { fill: "var(--accent-primary)", "font-size": 12, "font-family": MONO }),
      text(`r = ${r}\u00b0`, detX - 20, detY - 10, { fill: "var(--accent-amber)", "font-size": 12, "font-family": MONO }),
      state.bafflePresent ? rect(cx - 6, cy - 180, 12, 40, { fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }) : null,
      !state.bafflePresent ? text("BAFFLE REMOVED", cx, cy - 100, { fill: "var(--accent-fault)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }) : null,
      state.directLeakage ? text("DIRECT LEAKAGE", cx, cy - 80, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null
    );
    return root;
  },
  {
    valueKey: "angleIncidenceDeg",
    min: 0,
    max: 90,
    step: 1,
    handleLabel: "Adjust angle of incidence",
    canvas: true,
    canvasLabel: "Sound reflection wave canvas",
    drawCanvas: (ctx, w, h, state) => {
      const cx = w / 2;
      const cy = h / 2;
      const i = (state.angleIncidenceDeg || 0) * Math.PI / 180;
      const r = (state.angleReflectionDeg || 0) * Math.PI / 180;
      const L = 80;
      ctx.strokeStyle = "#2DD4BF";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - L * Math.cos(i), cy - L * Math.sin(i));
      ctx.lineTo(cx, cy);
      ctx.stroke();
      ctx.strokeStyle = "#F59E0B";
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + L * Math.cos(r), cy - L * Math.sin(r));
      ctx.stroke();
    }
  }
);

// --- Travelling Microscope ---
export const mountTravellingMicroscope = makeMount(
  { magnification: 40, focus: 0 },
  (state) => {
    const cx = 480, cy = 200;
    const root = svgRoot(VIEWBOX, "Travelling microscope");
    root.append(
      instrumentTitle("TRAVELLING MICROSCOPE", "FINE FOCUS"),
      rect(cx - 120, cy - 80, 240, 160, { rx: 8, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      circle(cx, cy - 40, 18, { fill: "var(--accent-primary)" }),
      text(`Mag: ${state.magnification}\u00d7`, cx, cy - 10, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      line(cx, cy + 60, cx, cy + 160, { stroke: "var(--accent-primary)", "stroke-width": 1 }),
      text(`Focus: ${(state.focus || 0).toFixed(2)} mm`, cx, cy + 180, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    return root;
  },
  {
    valueKey: "focus",
    min: -10,
    max: 10,
    step: 0.1,
    handleLabel: "Adjust fine focus",
    loupe: true
  }
);
