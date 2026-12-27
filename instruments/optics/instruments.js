import { group, rect, circle, line, path, text, svgRoot, clamp, instrumentTitle, formatNumber } from "../instrument_utils.js";
import { calculateLensImageDistance, calculateRefraction, finiteNumber, clampNumber } from "../instrument_math.js";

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

// The physics instruments share one implementation with the instrument gallery.
// Keep these public exports stable for lab views and the meter-bridge screw gauge.
export {
  mountVernierCaliper, mountScrewGauge, mountSpherometer, mountSimplePendulum,
  mountDigitalStopwatch, mountHelicalSpring, mountCapillaryTubeRig,
  mountStokesViscosityTube, mountResonanceTube, mountFrictionBlockRamp,
  mountSpringBalance, mountArchimedesRig, mountSoundReflectionRig,
  mountTravellingMicroscope
} from "../mechanics/instruments.js";
