import { group, rect, circle, line, path, text, svgRoot, clamp, instrumentTitle, formatNumber } from "../instrument_utils.js";
import {
  calculateLensImageDistance, calculateRefraction, calculateVernierReading, calculateScrewGaugeReading,
  finiteNumber, clampNumber, VERNIER_CONSTANTS, SCREW_GAUGE_CONSTANTS
} from "../instrument_math.js";

const MONO = "var(--font-mono)";

function arrowLine(x1, y1, x2, y2, color = "var(--accent-amber)", dashed = false) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const size = 10;
  const p1 = { x: x2 - size * Math.cos(angle - Math.PI / 6), y: y2 - size * Math.sin(angle - Math.PI / 6) };
  const p2 = { x: x2 - size * Math.cos(angle + Math.PI / 6), y: y2 - size * Math.sin(angle + Math.PI / 6) };
  return group([
    line(x1, y1, x2, y2, { stroke: color, "stroke-width": dashed ? 1.4 : 1.8, "stroke-dasharray": dashed ? "5 4" : null, opacity: dashed ? 0.75 : 1 }),
    path(`M ${x2} ${y2} L ${p1.x} ${p1.y} L ${p2.x} ${p2.y} Z`, { fill: color, opacity: dashed ? 0.75 : 1 })
  ]);
}

export function mountOpticalBench(container, initialState = {}) {
  let state = { objectDistance: 30, focalLength: 15, ...initialState };
  let manualImageDistance = initialState.imageDistance;
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    if (Object.hasOwn(patch, "imageDistance")) manualImageDistance = patch.imageDistance;
    state = { ...state, ...patch };
    state.objectDistance = clampNumber(state.objectDistance, 1, 45, 30);
    state.focalLength = clampNumber(state.focalLength, 1, 40, 15);
    const lens = calculateLensImageDistance(state.objectDistance, state.focalLength);
    const u = lens.u;
    const calculatedV = lens.v;
    // By default the image follows the lens equation. An explicitly supplied
    // imageDistance acts as a manual override until objectDistance or focalLength changes.
    if (Object.hasOwn(patch, "objectDistance") || Object.hasOwn(patch, "focalLength") || manualImageDistance === undefined) {
      manualImageDistance = undefined;
    }
    const imageDistance = manualImageDistance === undefined
      ? (calculatedV === null ? 0 : calculatedV)
      : clampNumber(manualImageDistance, -45, 45, 0);
    state = { ...state, u, calculatedV, imageDistance };
    const root = svgRoot("0 0 960 520", `Optical bench with object distance ${state.objectDistance} centimetres and focal length ${state.focalLength} centimetres`);
    const poleX = 480;
    const axisY = 270;
    const scale = 7;
    const objectX = poleX + u * scale;
    const imageX = poleX + state.imageDistance * scale;
    const lensHeight = 150;
    root.append(
      instrumentTitle("OPTICAL BENCH", "CONVEX LENS • LIGHT TRAVELS LEFT → RIGHT"),
      rect(55, 355, 850, 58, { rx: 10, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      rect(70, 365, 820, 10, { rx: 5, fill: "#a77c58", opacity: 0.45 }),
      ...Array.from({ length: 19 }, (_, index) => {
        const x = 90 + index * 43;
        return group([
          line(x, 411, x, 425, { stroke: "#d8b58e", "stroke-width": index % 5 === 0 ? 2 : 1 }),
          index % 5 === 0 ? text(String(index * 5), x, 443, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "middle" }) : null
        ]);
      }),
      line(70, axisY, 890, axisY, { stroke: "var(--text-secondary)", "stroke-width": 1, "stroke-dasharray": "8 4 2 4" }),
      text("PRINCIPAL AXIS", 805, axisY - 12, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO }),
      path(`M ${poleX} ${axisY - lensHeight / 2} Q ${poleX - 30} ${axisY} ${poleX} ${axisY + lensHeight / 2} Q ${poleX + 30} ${axisY} ${poleX} ${axisY - lensHeight / 2} Z`, { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      line(poleX, axisY - lensHeight / 2 - 12, poleX, axisY + lensHeight / 2 + 12, { stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(poleX - 45, 354, 90, 18, { rx: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)" }),
      text("CONVEX LENS", poleX, 335, { fill: "var(--text-primary)", "font-size": 12, "font-weight": 600, "text-anchor": "middle" }),
      ...[-state.focalLength, state.focalLength].map((f, index) => group([
        line(poleX + f * scale, axisY - 12, poleX + f * scale, axisY + 12, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
        text(index ? "F′" : "F", poleX + f * scale, axisY + 32, { fill: "var(--accent-primary)", "font-size": 13, "font-weight": 700, "text-anchor": "middle" })
      ])),
      circle(poleX, axisY, 4, { fill: "var(--inst-brass)" }),
      text("P", poleX, axisY + 20, { fill: "var(--inst-brass)", "font-size": 12, "text-anchor": "middle" }),
      arrowLine(80, 150, objectX, 150),
      line(objectX, 150, objectX, axisY, { stroke: "var(--accent-positive)", "stroke-width": 4 }),
      path(`M ${objectX - 7} 158 L ${objectX} 145 L ${objectX + 7} 158 Z`, { fill: "var(--accent-positive)" }),
      text("OBJECT", objectX, 135, { fill: "var(--accent-positive)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
      text(`u = ${u} cm`, objectX, axisY + 52, { fill: "var(--text-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      arrowLine(poleX, 185, clamp(imageX, 90, 870), 185, "var(--accent-success)", state.imageDistance < 0),
      line(imageX, 185, imageX, axisY, { stroke: "var(--accent-success)", "stroke-width": 3, "stroke-dasharray": state.imageDistance < 0 ? "5 4" : null }),
      text("IMAGE", clamp(imageX, 120, 840), 170, { fill: "var(--accent-success)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
      text(`v = ${formatNumber(state.imageDistance)} cm`, clamp(imageX, 120, 840), axisY + 52, { fill: "var(--text-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      rect(65, 66, 830, 58, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(`1/v − 1/u = 1/f     •     calculated v = ${calculatedV === null ? "∞ (object at focus)" : `${formatNumber(calculatedV)} cm`}`, 480, 102, { fill: "var(--accent-amber)", "font-size": 15, "font-family": MONO, "text-anchor": "middle" })
    );
    host.replaceChildren(root);
    return { ...state, u, calculatedV };
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}

export function mountRayTracer2D(container, initialState = {}) {
  let state = { angle: 35, refractiveIndex: 1.5, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    const refraction = calculateRefraction(state.angle, state.refractiveIndex);
    state = { ...state, ...refraction };
    const root = svgRoot("0 0 960 520", `Refraction at ${state.angle.toFixed(1)} degrees into a medium of refractive index ${state.refractiveIndex.toFixed(2)}`);
    const cx = 480;
    const cy = 260;
    // Keep both rays inside the optical field at every supported angle.
    const incidentLength = Math.min(330, (cy - 96) / Math.max(0.08, Math.cos(state.incidentRadians)));
    const refractedLength = Math.min(330, (432 - cy) / Math.max(0.08, Math.cos(state.refractedRadians)));
    const incidentStart = {
      x: cx - incidentLength * Math.sin(state.incidentRadians),
      y: cy - incidentLength * Math.cos(state.incidentRadians)
    };
    const refractedEnd = {
      x: cx + refractedLength * Math.sin(state.refractedRadians),
      y: cy + refractedLength * Math.cos(state.refractedRadians)
    };
    root.append(
      instrumentTitle("RAY TRACER 2D", "SNELL’S LAW • n₁ sin i = n₂ sin r"),
      rect(80, 80, 800, 360, { rx: 12, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      path("M 80 260 L 880 260 L 880 440 L 80 440 Z", { fill: "var(--inst-glass-fill)" }),
      line(80, 260, 880, 260, { stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      line(cx, 95, cx, 425, { stroke: "var(--text-secondary)", "stroke-width": 1, "stroke-dasharray": "8 4 2 4" }),
      text("NORMAL", cx + 10, 110, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO }),
      arrowLine(incidentStart.x, incidentStart.y, cx, cy),
      arrowLine(cx, cy, refractedEnd.x, refractedEnd.y, "var(--accent-primary)"),
      text("Incident ray", clamp(incidentStart.x + 20, 96, 680), clamp(incidentStart.y - 12, 112, 246), {
        fill: "var(--accent-amber)", "font-size": 12
      }),
      text("Refracted ray", clamp(refractedEnd.x - 20, 260, 850), clamp(refractedEnd.y + 25, 288, 420), {
        fill: "var(--accent-primary)", "font-size": 12, "text-anchor": "end"
      }),
      text(`i = ${state.angle.toFixed(1)}°`, cx - 120, cy - 70, { fill: "var(--accent-amber)", "font-size": 14, "font-family": MONO }),
      text(`r = ${state.refractedAngle.toFixed(1)}°`, cx + 55, cy + 100, { fill: "var(--accent-primary)", "font-size": 14, "font-family": MONO }),
      text("n₁ = 1.00  →  n₂ = " + state.refractiveIndex.toFixed(2), 480, 485, {
        fill: "var(--text-primary)", "font-size": 15, "font-family": MONO, "text-anchor": "middle"
      })
    );
    host.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}

function makeLengthInstrument(type) {
  const isVernier = type === "vernier";
  const title = isVernier ? "VERNIER CALIPER" : "SCREW GAUGE";
  const subtitle = isVernier ? "0.002 cm LEAST COUNT • 50 VSD = 49 MSD" : "0.01 mm LEAST COUNT • 0.5 mm PITCH";
  return function mountLengthInstrument(container, initialState = {}) {
    let state = isVernier
      ? { mainScale: 4.2, vernierDivision: 18, zeroError: 0, ...initialState }
      : { pitchReading: 10, circularDivision: 32, zeroError: 0, ...initialState };
    const host = document.createElement("div");
    container.append(host);
    function render(patch = {}) {
      state = { ...state, ...patch };
      const root = svgRoot("0 0 960 520", `${title} precision scale reading`);
      if (isVernier) {
        const reading = calculateVernierReading(state);
        state = { ...state, ...reading };
        const zeroX = 400;
        const mainTickPx = 7.2; // 0.1 cm; the vernier uses 0.98 of this spacing.
        const vernierTickPx = mainTickPx * reading.vsdCm / reading.msdCm;
        const scaleLeft = 330;
        const scaleRight = 750;
        const mainTicks = [];
        // mainScale is the last main-scale tick before the vernier zero. Place
        // absolute main-scale ticks relative to that zero, so coincidence and
        // the numerical reading use exactly the same geometry.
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
        root.append(
          instrumentTitle(title, subtitle),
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
      } else {
        // pitchReading is the integer number of 0.5 mm main-scale divisions.
        const reading = calculateScrewGaugeReading(state);
        state = { ...state, ...reading };
        const pitchTickPx = 19;
        const circularTickPx = 2.35;
        const pitchX = 175 + reading.pitchReading * pitchTickPx;
        const circularY = 184 + reading.circularDivision * circularTickPx;
        root.append(
          instrumentTitle(title, subtitle),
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
          text("PITCH SCALE • 0.5 mm DIVISIONS", 370, 330, { fill: "var(--inst-ink)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }),
          text("CIRCULAR SCALE", 670, 340, { fill: "var(--inst-ink)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }),
          text(`TR = ${reading.pitchScaleMm.toFixed(2)} + ${reading.circularScaleMm.toFixed(2)} − ZE (${reading.zeroError.toFixed(2)}) = ${reading.correctedReading.toFixed(2)} mm`, 480, 465, { fill: "var(--accent-primary)", "font-size": 20, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
          text("LC = pitch / circular divisions = 0.5 mm / 50 = 0.01 mm", 480, 495, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
        );
      }
      host.replaceChildren(root);
      return state;
    }
    render();
    return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
  };
}

export const mountVernierCaliper = makeLengthInstrument("vernier");
export const mountScrewGauge = makeLengthInstrument("screw");
