// Mechanics domain instrument mounts for OpenSchool-online physics labs.
// Pure vanilla ES6, lifecycle contract: { element, render, resize, destroy, getState }.

import { group, rect, circle, line, path, text, svgRoot, clamp, instrumentTitle } from "../instrument_utils.js";
import {
  calculateVernierReading, calculateScrewGaugeReading, calculateSpherometerRadius,
  VERNIER_CONSTANTS, SCREW_GAUGE_CONSTANTS
} from "../instrument_math.js";

const MONO = "var(--font-mono)";
const SANS = "var(--font-sans)";
const VIEWBOX = "0 0 960 560";

function mountFactory(defaults, renderFn, aria) {
  return (container, initialState = {}) => {
    let state = { ...defaults, ...initialState };
    const host = document.createElement("div");
    host.className = "instrument-svg-host";
    container.append(host);
    let raf = null;
    function render(patch = {}) {
      state = { ...state, ...patch };
      const root = svgRoot(VIEWBOX, aria || "Mechanics instrument");
      const node = renderFn(state);
      if (node) root.append(node);
      host.replaceChildren(root);
      return { ...state };
    }
    render();
    return {
      element: host,
      render,
      resize() {},
      destroy() {
        if (raf) cancelAnimationFrame(raf);
        host.remove();
      },
      getState: () => ({ ...state })
    };
  };
}

// --- Vernier Caliper (detailed) ---
export const mountVernierCaliper = (container, initialState = {}) => {
  let state = { mainScale: 4.2, vernierDivision: 18, zeroError: 0, zeroCorrectionApplied: true, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    const reading = calculateVernierReading(state);
    state = { ...state, ...reading };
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
          ? text(value.toFixed(1), x, 160, { fill: "var(--inst-ink)", "font-size": 10, "font-family": MONO, "text-anchor": "middle" })
          : null
      );
    }
    const vernierTicks = Array.from({ length: VERNIER_CONSTANTS.DIVISIONS }, (_, index) => {
      const x = zeroX + index * vernierTickPx;
      return line(x, 212, x, index % 5 === 0 ? 237 : 227, { stroke: "var(--inst-ink)", "stroke-width": index % 5 === 0 ? 1.2 : 0.8 });
    });
    const coincidenceX = zeroX + reading.vernierDivision * vernierTickPx;
    const correction = state.zeroCorrectionApplied ? reading.zeroError : 0;
    const root = svgRoot(VIEWBOX, "Vernier caliper precision scale");
    root.append(
      instrumentTitle("VERNIER CALIPER", "0.002 cm LEAST COUNT • 50 VSD = 49 MSD"),
      rect(85, 100, 790, 300, { rx: 20, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(110, 190, 250, 72, { rx: 8, fill: "var(--inst-face)", stroke: "#999184", "stroke-width": 2 }),
      path("M 115 190 L 115 135 L 145 135 L 145 190 Z", { fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
      path(`M 330 262 L ${zeroX} 262 L ${zeroX} 218 L 330 218 Z`, { fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
      rect(scaleLeft, 170, scaleRight - scaleLeft, 42, { rx: 5, fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      rect(scaleLeft, 212, scaleRight - scaleLeft, 65, { rx: 5, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      ...mainTicks,
      ...vernierTicks,
      line(coincidenceX, 165, coincidenceX, 279, { stroke: "var(--accent-positive)", "stroke-width": 1.5 }),
      text("VERNIER 0", zeroX, 306, { fill: "var(--inst-ink)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      text(`TR = ${reading.correctedReading.toFixed(3)} cm`, 480, 465, { fill: "var(--accent-primary)", "font-size": 25, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text(`Observed ${reading.mainScale.toFixed(2)} + ${(reading.vernierDivision * reading.leastCountCm).toFixed(3)} − ZE (${reading.zeroError.toFixed(3)}) cm`, 480, 495, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    host.replaceChildren(root);
    return { ...state, ...reading, correctedReading: reading.observedReading - (state.zeroCorrectionApplied ? reading.zeroError : 0) };
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
};

// --- Screw Gauge ---
export const mountScrewGauge = (container, initialState = {}) => {
  let state = { pitchReading: 10, circularDivision: 32, zeroError: 0, ratchetUsed: true, overtightened: false, backlashCompensated: true, zeroErrorSignFlipped: false, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    const reading = calculateScrewGaugeReading(state);
    state = { ...state, ...reading };
    const pitchTickPx = 19;
    const circularTickPx = 2.35;
    const pitchX = 175 + reading.pitchReading * pitchTickPx;
    const circularY = 184 + reading.circularDivision * circularTickPx;
    const root = svgRoot(VIEWBOX, "Screw gauge precision scale");
    root.append(
      instrumentTitle("SCREW GAUGE", "0.01 mm LEAST COUNT • 0.5 mm PITCH"),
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
      // ratchet fault indicator (fixed: fault when not ratchetUsed OR overtightened)
      (!state.ratchetUsed || state.overtightened) ? path(`M 720 150 L 760 150 L 740 120 Z`, { fill: "var(--accent-fault)", opacity: 0.5 }) : null,
      state.zeroErrorSignFlipped ? text("−ZE", 760, 300, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO }) : null,
      text("PITCH SCALE • 0.5 mm DIVISIONS", 370, 330, { fill: "var(--inst-ink)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }),
      text("CIRCULAR SCALE", 670, 340, { fill: "var(--inst-ink)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
      text(`TR = ${reading.pitchScaleMm.toFixed(2)} + ${reading.circularScaleMm.toFixed(2)} − ZE (${reading.zeroError.toFixed(2)}) = ${reading.correctedReading.toFixed(2)} mm`, 480, 465, { fill: "var(--accent-primary)", "font-size": 20, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text("LC = pitch / circular divisions = 0.5 mm / 50 = 0.01 mm", 480, 495, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    host.replaceChildren(root);
    return { ...state };
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
};

// --- Spherometer ---
export const mountSpherometer = mountFactory(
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
    return group({}, [
      instrumentTitle("SPHEROMETER", "0.01 mm LEAST COUNT • 0.5 mm PITCH"),
      circle(cx, cy, outerRadius, { fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      circle(cx, cy, innerRadius, { fill: "var(--inst-face-dim)", stroke: "none" }),
      ...majorTicks, ...minorTicks,
      text(`R = ${reading.radius.toFixed(2)} mm`, cx, cy + outerRadius + 30, { fill: "var(--accent-primary)", "font-size": 18, "font-family": MONO, "text-anchor": "middle" }),
      text(`h = ${state.height} mm • l = ${state.legSpacing} mm`, cx, cy + outerRadius + 50, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      state.unevenBase ? text("LEVEL BASE FIRST", cx, cy - outerRadius - 12, { fill: "var(--accent-fault)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }) : null
    ]);
  },
  "Spherometer precision scale"
);

// --- Simple Pendulum ---
export const mountSimplePendulum = mountFactory(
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
    return group({}, [
      instrumentTitle("SIMPLE PENDULUM", "T = 2π√(L/g)"),
      line(cx, topY, bobX, bobY, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      circle(bobX, bobY, (state.bobRadiusCm || 1.2) * 8, { fill: "var(--accent-primary)", stroke: "var(--inst-bezel)", "stroke-width": 1 }),
      circle(cx, topY, 6, { fill: "var(--inst-brass)" }),
      text(`L = ${Lcm} cm`, cx, 520, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`T = ${period.toFixed(3)} s`, cx, 500, { fill: "var(--accent-primary)", "font-size": 16, "font-family": MONO, "text-anchor": "middle" }),
      state.conical ? text("CONICAL SWING FAULT", cx, 60, { fill: "var(--accent-fault)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }) : null
    ]);
  },
  "Simple pendulum"
);

// --- Digital Stopwatch ---
export function mountDigitalStopwatch(container, initialState = {}) {
  let state = { timeS: 0, running: false, laps: [], ...initialState };
  const host = document.createElement("div");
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
  function render(patch = {}) {
    if (patch && typeof patch === "object") state = { ...state, ...patch };
    if (patch && patch.running === true) start();
    if (patch && patch.running === false) stop();
    const mm = Math.floor(state.timeS / 60);
    const ss = (state.timeS % 60).toFixed(2);
    const root = svgRoot(VIEWBOX, "Digital stopwatch");
    // buttons
    const btn = (label, x, y, onClick) => {
      const g = group({ class: "sw-btn" });
      const r = rect(x, y, 90, 34, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1 });
      const t = text(label, x + 45, y + 22, { fill: "var(--text-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" });
      r.addEventListener("click", onClick);
      g.append(r, t);
      return g;
    };
    root.append(
      instrumentTitle("DIGITAL STOPWATCH", "0.01 s RESOLUTION"),
      rect(300, 150, 360, 120, { rx: 16, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(320, 170, 320, 80, { rx: 8, fill: "#0B0F14", stroke: "var(--accent-primary)", "stroke-width": 2 }),
      text(`${String(mm).padStart(2, "0")}:${ss.padStart(5, "0")}`, 480, 225, { fill: "var(--accent-primary)", "font-size": 44, "font-family": MONO, "text-anchor": "middle", "font-weight": 700 }),
      btn(state.running ? "STOP" : "START", 300, 300, () => { state.running ? stop() : start(); render(); }),
      btn("RESET", 420, 300, () => reset()),
      btn("LAP", 540, 300, () => lap()),
      text(`Laps: ${state.laps.map(l=>l.toFixed(2)).join(", ")}`, 480, 380, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" })
    );
    host.replaceChildren(root);
    return { ...state };
  }
  const keyHandler = (e) => { if (e.code === "Space") { e.preventDefault(); state.running ? stop() : start(); render(); } };
  host.tabIndex = 0;
  host.addEventListener("keydown", keyHandler);
  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() { if (timer) clearInterval(timer); host.removeEventListener("keydown", keyHandler); host.remove(); },
    getState: () => ({ ...state })
  };
}

// --- Helical Spring ---
export const mountHelicalSpring = mountFactory(
  { loadN: 2, extensionCm: 4, elasticLimitN: 8, exceeded: false },
  (state) => {
    const F = state.loadN || 0;
    const k = 1.0;
    const extension = F / k;
    const cx = 480, cy = 200;
    const points = [];
    const turns = 10;
    for (let i = 0; i <= turns * 10; i++) {
      const theta = (i / 10) * (2 * Math.PI / turns);
      const r = 30 + (extension / turns) * (i / (turns * 10));
      points.push(`${cx + r * Math.cos(theta)} ${cy + r * Math.sin(theta)}`);
    }
    const d = points.map((p, i) => (i === 0 ? `M ${p}` : `L ${p}`)).join(" ");
    return group({}, [
      instrumentTitle("HELICAL SPRING", "F = kx"),
      path(d, { fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2 }),
      circle(cx, cy, 6, { fill: "var(--inst-brass)" }),
      text(`k = ${k.toFixed(2)} N/cm`, cx, cy + 120, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`F = ${F.toFixed(1)} N`, cx, cy + 140, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      state.exceeded || F > (state.elasticLimitN || 8) ? text("ELASTIC LIMIT EXCEEDED", cx, 80, { fill: "var(--accent-fault)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }) : null
    ]);
  },
  "Helical spring"
);

// --- Capillary Tube Rig ---
export const mountCapillaryTubeRig = mountFactory(
  { radiusMm: 1, riseCm: 5, contactAngleDeg: 0, greasy: false, airBubble: false },
  (state) => {
    const cx = 480, cy = 120;
    const height = (state.riseCm || 5) * 12;
    return group({}, [
      instrumentTitle("CAPILLARY TUBE", "CONCAVE MENISCUS"),
      line(cx - 20, cy, cx - 20, cy + height, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      line(cx + 20, cy, cx + 20, cy + height, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      line(cx - 20, cy, cx + 20, cy, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      path(`M ${cx - 20} ${cy + height} Q ${cx} ${cy + height - 8} ${cx + 20} ${cy + height}`, { fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2 }),
      text(`h = ${state.riseCm} cm`, cx, cy + height + 25, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      state.greasy ? text("GREASY TUBE", cx, cy - 15, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null,
      state.airBubble ? text("AIR BUBBLE", cx + 60, cy + height / 2, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700 }) : null
    ]);
  },
  "Capillary tube rig"
);

// --- Stokes Viscosity Tube ---
export const mountStokesViscosityTube = mountFactory(
  { ballRadiusMm: 2, terminalVelocityCmS: 5, wallEffect: false, tooEarly: false },
  (state) => {
    const cx = 480, cy = 120;
    const tubeR = 40, travel = 260;
    return group({}, [
      instrumentTitle("STOKES VISCOSITY TUBE", "v_t = 2r²(ρ_s−ρ_l)g / 9η"),
      circle(cx, cy, tubeR, { fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      line(cx - tubeR, cy, cx - tubeR, cy + travel, { stroke: "var(--accent-primary)", "stroke-width": 1 }),
      line(cx + tubeR, cy, cx + tubeR, cy + travel, { stroke: "var(--accent-primary)", "stroke-width": 1 }),
      circle(cx, cy + 8, state.ballRadiusMm * 4, { fill: "var(--accent-primary)" }),
      circle(cx, cy + travel - 8, state.ballRadiusMm * 4, { fill: "var(--accent-primary)" }),
      text(`v_t = ${state.terminalVelocityCmS} cm/s`, cx, cy + travel + 25, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      state.wallEffect ? text("WALL EFFECT", cx, cy - 20, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null,
      state.tooEarly ? text("BEFORE TERMINAL v", cx, cy + travel + 45, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null
    ]);
  },
  "Stokes viscosity tube"
);

// --- Resonance Tube ---
export const mountResonanceTube = mountFactory(
  { frequencyHz: 512, l1Cm: 16, l2Cm: 50 },
  (state) => {
    const cx = 480, cy = 80;
    const tubeLen = 320;
    const openEndY = cy + tubeLen;
    const l1 = (state.l1Cm || 0) * 2;
    const l2 = (state.l2Cm || 0) * 2;
    const e = (3 * (state.l1Cm || 0) - (state.l2Cm || 0)) / 2; // end correction (cm) approx
    return group({}, [
      instrumentTitle("RESONANCE TUBE", "v = 2f(l₂ − l₁)"),
      line(cx - 20, cy, cx + 20, cy, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      line(cx - 20, cy + tubeLen, cx + 20, cy + tubeLen, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      line(cx - 15, cy, cx - 15, cy + tubeLen, { stroke: "var(--accent-primary)", "stroke-width": 1 }),
      line(cx + 15, cy, cx + 15, cy + tubeLen, { stroke: "var(--accent-primary)", "stroke-width": 1 }),
      // open mouth marker
      path(`M ${cx - 25} ${openEndY} A 25 12 0 0 0 ${cx + 25} ${openEndY}`, { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2 }),
      text(`f = ${state.frequencyHz} Hz`, cx, cy - 12, { fill: "var(--accent-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`l₁ = ${state.l1Cm} cm`, cx - 90, cy + l1, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO }),
      text(`l₂ = ${state.l2Cm} cm`, cx + 60, cy + l2, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO }),
      text(`e = ${e.toFixed(2)} cm`, cx, openEndY + 22, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      text("Node: closed end • Antinode: open mouth", cx, openEndY + 40, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "middle" }),
      (state.l2Cm || 0) < 3 * (state.l1Cm || 0) ? text("NEGATIVE END CORRECTION", cx, openEndY + 58, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null
    ]);
  },
  "Resonance tube"
);

// --- Friction Block Ramp ---
export const mountFrictionBlockRamp = mountFactory(
  { massKg: 2, angleDeg: 30, appliedForceN: 5, coefficient: 0.4 },
  (state) => {
    const theta = (state.angleDeg || 0) * Math.PI / 180;
    const cx = 480, cy = 300;
    const planeLen = 260;
    const x1 = cx - planeLen / 2, y1 = cy + (planeLen / 2) * Math.tan(theta);
    const x2 = cx + planeLen / 2, y2 = cy - (planeLen / 2) * Math.tan(theta);
    return group({}, [
      instrumentTitle("FRICTION BLOCK ON INCLINED PLANE", "APPLIED FORCE PARALLEL TO PLANE"),
      line(x1, y1, x2, y2, { stroke: "var(--inst-wood)", "stroke-width": 4 }),
      rect(cx - 30, cy - 20, 60, 40, { rx: 4, fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 2, transform: `rotate(${-state.angleDeg || 0} ${cx} ${cy})` }),
      text(`θ = ${(state.angleDeg || 0).toFixed(1)}°`, cx, y2 - 20, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`μ = ${(state.coefficient || 0).toFixed(2)}`, cx, y2 - 5, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`F_applied = ${(state.appliedForceN || 0).toFixed(1)} N (parallel)`, cx, y1 + 30, { fill: "var(--accent-amber)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    ]);
  },
  "Friction block ramp"
);

// --- Spring Balance ---
export const mountSpringBalance = mountFactory(
  { loadN: 5, rangeN: 10 },
  (state) => {
    const maxForce = state.rangeN || 10;
    const current = state.loadN || 0;
    const cx = 480, cy = 260;
    const scaleLen = 260;
    const zeroX = cx - scaleLen / 2;
    const pxPerN = scaleLen / maxForce;
    const needleX = zeroX + current * pxPerN;
    return group({}, [
      instrumentTitle("SPRING BALANCE", "F = kx"),
      rect(zeroX - 20, cy - 40, scaleLen + 40, 80, { rx: 8, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      line(zeroX, cy, zeroX + scaleLen, cy, { stroke: "var(--inst-ink)", "stroke-width": 2 }),
      ...Array.from({ length: maxForce + 1 }, (_, i) => line(zeroX + i * pxPerN, cy - 8, zeroX + i * pxPerN, cy + 8, { stroke: "var(--inst-ink)", "stroke-width": 1.2 })),
      line(needleX, cy - 25, needleX, cy + 25, { stroke: "var(--accent-fault)", "stroke-width": 2.5 }),
      text(`${current.toFixed(1)} N`, cx, cy + 60, { fill: "var(--accent-primary)", "font-size": 18, "font-family": MONO, "text-anchor": "middle" })
    ]);
  },
  "Spring balance"
);

// --- Archimedes Rig ---
export const mountArchimedesRig = mountFactory(
  { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: false, spoutNotPrimed: false },
  (state) => {
    const cx = 480, cy = 200;
    const buoyant = (state.weightAirN || 0) - (state.weightWaterN || 0);
    return group({}, [
      instrumentTitle("ARCHIMEDES BUOYANCY RIG", "F_b = W_air − W_liquid"),
      // beaker glass (not wood)
      rect(cx - 120, cy - 60, 240, 160, { rx: 12, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      line(cx - 100, cy, cx + 100, cy, { stroke: "var(--accent-negative)", "stroke-width": 1, "stroke-dasharray": "4 3" }),
      circle(cx, cy + 40, 18, { fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
      text(`W_air = ${(state.weightAirN || 0).toFixed(1)} N`, cx, cy - 90, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`W_liq = ${(state.weightWaterN || 0).toFixed(1)} N`, cx, cy - 70, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`F_b = ${buoyant.toFixed(2)} N`, cx, cy + 100, { fill: "var(--accent-primary)", "font-size": 16, "font-family": MONO, "text-anchor": "middle" }),
      state.touchingBottom ? text("TOUCHING BOTTOM (FAULT)", cx, cy + 130, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null,
      state.spoutNotPrimed ? text("SPOUT NOT PRIMED", cx, cy + 148, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null
    ]);
  },
  "Archimedes buoyancy rig"
);

// --- Sound Reflection Rig ---
export const mountSoundReflectionRig = mountFactory(
  { angleIncidenceDeg: 45, angleReflectionDeg: 45, bafflePresent: true, directLeakage: false },
  (state) => {
    const cx = 480, cy = 280;
    const i = state.angleIncidenceDeg || 0;
    const r = state.angleReflectionDeg || 0;
    return group({}, [
      instrumentTitle("SOUND REFLECTION", "i = r"),
      circle(300, cy, 18, { fill: "var(--accent-primary)" }),
      text("Source", 300, cy + 40, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      circle(660, cy, 18, { fill: "var(--accent-amber)" }),
      text("Detector", 660, cy + 40, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      line(300, cy, 660, cy, { stroke: "var(--accent-primary)", "stroke-width": 1 }),
      text(`i = ${i}°`, 360, cy - 20, { fill: "var(--accent-primary)", "font-size": 12, "font-family": MONO }),
      text(`r = ${r}°`, 600, cy - 20, { fill: "var(--accent-amber)", "font-size": 12, "font-family": MONO }),
      state.directLeakage ? text("DIRECT LEAKAGE", cx, cy - 60, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null,
      !state.bafflePresent ? text("BAFFLE REMOVED", cx, cy - 80, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null
    ]);
  },
  "Sound reflection rig"
);

// --- Travelling Microscope ---
export const mountTravellingMicroscope = mountFactory(
  { magnification: 40, focus: 0 },
  (state) => {
    const cx = 480, cy = 200;
    return group({}, [
      instrumentTitle("TRAVELLING MICROSCOPE", "FINE FOCUS"),
      rect(cx - 120, cy - 80, 240, 160, { rx: 8, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      circle(cx, cy - 40, 18, { fill: "var(--accent-primary)" }),
      text(`Mag: ${state.magnification}×`, cx, cy - 10, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      line(cx, cy + 60, cx, cy + 160, { stroke: "var(--accent-primary)", "stroke-width": 1 }),
      text(`Focus: ${(state.focus || 0).toFixed(2)} mm`, cx, cy + 180, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    ]);
  },
  "Travelling microscope"
);

// --- Friction Block Ramp already exported above ---
// Export all (already exported inline)
