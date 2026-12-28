// Experiment-specific SVG primer diagrams shared by the physics lab views.
import { circle, group, line, path, rect, svgRoot, text } from "../instrument_utils.js";

const MONO = "var(--font-mono)";
const SANS = "var(--font-sans)";

function label(value, x, y, attrs = {}) {
  return text(value, x, y, { fill: "var(--text-secondary)", "font-size": 14, "font-family": SANS, ...attrs });
}

function mono(value, x, y, attrs = {}) {
  return text(value, x, y, { fill: "var(--accent-primary)", "font-size": 15, "font-family": MONO, ...attrs });
}

function arrow(x1, y1, x2, y2, color = "var(--accent-amber)", dashed = false) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const size = 10;
  const p1 = { x: x2 - size * Math.cos(angle - Math.PI / 6), y: y2 - size * Math.sin(angle - Math.PI / 6) };
  const p2 = { x: x2 - size * Math.cos(angle + Math.PI / 6), y: y2 - size * Math.sin(angle + Math.PI / 6) };
  return group({}, [
    line(x1, y1, x2, y2, { stroke: color, "stroke-width": dashed ? 1.4 : 2, "stroke-dasharray": dashed ? "5 4" : null }),
    path(`M ${x2} ${y2} L ${p1.x} ${p1.y} L ${p2.x} ${p2.y} Z`, { fill: color })
  ]);
}

function diagramRoot(title, description) {
  const root = svgRoot("0 0 720 330", description, "instrument-svg primer-svg");
  root.style.cssText = "display:block;width:100%;height:auto;max-height:360px";
  root.append(
    text(title, 24, 30, { fill: "var(--text-primary)", "font-size": 18, "font-weight": 650, "font-family": SANS }),
    line(24, 44, 696, 44, { stroke: "var(--border-subtle)", "stroke-width": 1 })
  );
  return root;
}

function finish(root, formula, note) {
  root.append(
    mono(formula, 360, 294, { "text-anchor": "middle" }),
    label(note, 360, 318, { "text-anchor": "middle", "font-size": 12 })
  );
  return root;
}

function axes(x, y, w, h, xLabel, yLabel) {
  return group({}, [
    arrow(x, y + h, x + w, y + h, "var(--text-secondary)"),
    arrow(x, y + h, x, y, "var(--text-secondary)"),
    label(xLabel, x + w, y + h + 22, { "text-anchor": "end", "font-size": 12 }),
    label(yLabel, x - 8, y - 8, { "text-anchor": "end", "font-size": 12 })
  ]);
}

function vernier() {
  const root = diagramRoot("VERNIER CALIPER • ZERO ERROR", "Caliper jaws measure a cylinder; main scale, vernier coincidence and signed zero error are shown.");
  const zeroX = 330;
  root.append(
    rect(110, 102, 160, 88, { rx: 10, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    path("M 110 102 L 110 82 L 142 82 L 142 102 M 270 102 L 270 82 L 302 82 L 302 102", { fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
    line(142, 112, 270, 112, { stroke: "var(--accent-positive)", "stroke-width": 2, "stroke-dasharray": "5 4" }),
    label("cylinder / beaker", 190, 154, { "text-anchor": "middle", "font-size": 12 }),
    rect(100, 202, 520, 48, { rx: 8, fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    rect(330, 202, 250, 48, { rx: 5, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 2 })
  );
  for (let i = 0; i <= 12; i += 1) {
    const x = 120 + i * 38;
    root.append(line(x, 202, x, i % 5 === 0 ? 226 : 216, { stroke: "var(--inst-ink)", "stroke-width": i % 5 === 0 ? 1.5 : 0.8 }));
    if (i % 5 === 0) root.append(label(String(i), x, 194, { fill: "var(--text-secondary)", "font-family": MONO, "font-size": 11, "text-anchor": "middle" }));
  }
  for (let i = 0; i <= 10; i += 1) {
    const x = zeroX + i * 37.24;
    root.append(line(x, 250, x, i % 5 === 0 ? 270 : 264, { stroke: "var(--text-secondary)", "stroke-width": i % 5 === 0 ? 1.2 : 0.8 }));
  }
  root.append(
    line(zeroX, 184, zeroX, 262, { stroke: "var(--accent-positive)", "stroke-width": 2 }),
    label("vernier zero", zeroX + 8, 260, { fill: "var(--accent-positive)", "font-size": 12 }),
    arrow(120, 260, 120, 254, "var(--accent-fault)"),
    label("ZE: subtract signed zero error", 132, 260, { fill: "var(--accent-fault)", "font-size": 12 }),
    label("MSR", 540, 174, { fill: "var(--text-secondary)", "font-family": MONO, "font-size": 12 }),
    label("VSR × LC", 510, 260, { fill: "var(--text-secondary)", "font-family": MONO, "font-size": 12 })
  );
  return finish(root, "d = MSR + VSR × LC − ZE", "50 VSD = 49 MSD • LC = 0.002 cm");
}

function screwGauge() {
  const root = diagramRoot("SCREW GAUGE • PITCH + CIRCULAR SCALE", "Screw gauge barrel, thimble, anvil, sample and ratchet with zero-error correction.");
  root.append(
    rect(190, 92, 70, 150, { rx: 12, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    rect(205, 104, 40, 126, { rx: 8, fill: "var(--inst-face)", stroke: "var(--inst-ink)", "stroke-width": 1.5 }),
    rect(260, 82, 112, 170, { rx: 14, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
    rect(372, 112, 70, 110, { rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    line(150, 166, 190, 166, { stroke: "var(--inst-bezel-light)", "stroke-width": 8 }),
    rect(104, 148, 46, 36, { rx: 5, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    label("sample wire", 126, 132, { "text-anchor": "middle", "font-size": 12 }),
    label("ratchet", 408, 102, { "text-anchor": "middle", "font-size": 12 }),
    arrow(408, 116, 408, 142, "var(--accent-primary)")
  );
  for (let i = 0; i < 6; i += 1) {
    const y = 112 + i * 20;
    root.append(line(205, y, 245, y, { stroke: "var(--inst-ink)", "stroke-width": i % 2 ? 0.8 : 1.5 }));
    if (i % 2 === 0) root.append(label((i * 0.5).toFixed(1), 198, y + 4, { fill: "var(--inst-ink)", "font-family": MONO, "font-size": 10, "text-anchor": "end" }));
  }
  for (let i = 0; i < 10; i += 1) {
    const y = 92 + i * 16;
    root.append(line(330, y, i % 5 === 0 ? 354 : 344, y, { stroke: "var(--inst-ink)", "stroke-width": i % 5 === 0 ? 1.2 : 0.8 }));
  }
  root.append(
    line(260, 166, 372, 166, { stroke: "var(--accent-amber)", "stroke-width": 2 }),
    label("circular scale", 318, 278, { "text-anchor": "middle", "font-size": 12 }),
    arrow(520, 110, 520, 230, "var(--accent-fault)"),
    label("ZE correction", 534, 170, { fill: "var(--accent-fault)", "font-size": 12 }),
    label("LC = 0.01 mm", 610, 220, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 14 })
  );
  return finish(root, "TR = (PSR × p) + (CSR × LC) − ZE", "Rotate in one direction; use the ratchet");
}

function spherometer() {
  const root = diagramRoot("SPHEROMETER • SAGITTA GEOMETRY", "Three legs on a spherical cap with central screw, leg spacing and sagitta construction.");
  const cx = 330;
  const baseY = 240;
  root.append(
    path(`M 110 ${baseY} Q ${cx} ${baseY - 150} 550 ${baseY}`, { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
    line(100, baseY, 560, baseY, { stroke: "var(--text-secondary)", "stroke-width": 1.5, "stroke-dasharray": "6 5" }),
    line(cx, 92, cx, baseY + 28, { stroke: "var(--inst-bezel-light)", "stroke-width": 8 }),
    rect(cx - 28, 82, 56, 28, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    circle(220, baseY, 9, { fill: "var(--inst-brass)" }), circle(440, baseY, 9, { fill: "var(--inst-brass)" }),
    circle(cx, baseY - 75, 9, { fill: "var(--inst-brass)" }),
    line(220, baseY, 440, baseY, { stroke: "var(--accent-amber)", "stroke-width": 2 }),
    line(220, baseY, cx, baseY - 75, { stroke: "var(--accent-amber)", "stroke-width": 1.5, "stroke-dasharray": "5 4" }),
    line(440, baseY, cx, baseY - 75, { stroke: "var(--accent-amber)", "stroke-width": 1.5, "stroke-dasharray": "5 4" }),
    arrow(580, baseY, 580, baseY - 75, "var(--accent-primary)"),
    label("h", 594, 196, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 16 }),
    label("l", 330, 266, { fill: "var(--accent-amber)", "font-family": MONO, "font-size": 16, "text-anchor": "middle" }),
    label("R", 580, 112, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 16 }),
    path("M 580 112 A 190 190 0 0 0 474 122", { fill: "none", stroke: "var(--accent-primary)", "stroke-width": 1.5, "stroke-dasharray": "5 4" })
  );
  return finish(root, "R = l²/(6h) + h/2", "Level all three legs and compensate screw backlash");
}

function pendulum() {
  const root = diagramRoot("SIMPLE PENDULUM • EFFECTIVE LENGTH", "Pendulum pivot, string, bob centre, vertical reference and amplitude arc.");
  const px = 300; const py = 82; const bx = 390; const by = 232;
  root.append(
    line(190, 70, 410, 70, { stroke: "var(--inst-wood)", "stroke-width": 12, "stroke-linecap": "round" }),
    circle(px, py, 8, { fill: "var(--inst-brass)" }),
    line(px, py, px, 258, { stroke: "var(--text-secondary)", "stroke-width": 1.2, "stroke-dasharray": "7 5" }),
    line(px, py, bx, by, { stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    circle(bx, by, 18, { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    circle(bx, by, 3, { fill: "var(--accent-positive)" }),
    path("M 300 152 A 70 70 0 0 1 337 158", { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2 }),
    label("θ", 326, 146, { fill: "var(--accent-amber)", "font-family": MONO, "font-size": 16 }),
    arrow(450, 82, 450, 232, "var(--accent-primary)"),
    label("L to bob centre", 464, 164, { fill: "var(--accent-primary)", "font-size": 12 }),
    label("equilibrium", 310, 278, { "font-size": 12 }),
    axes(520, 100, 150, 120, "L", "T²"),
    line(530, 210, 660, 112, { stroke: "var(--accent-primary)", "stroke-width": 2.5 }),
    circle(570, 184, 4, { fill: "var(--accent-amber)" }), circle(630, 140, 4, { fill: "var(--accent-amber)" }),
    label("T² ∝ L", 600, 250, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 13, "text-anchor": "middle" })
  );
  return finish(root, "T = 2π√(L/g)  •  g = 4π²L/T²", "L = string length + bob radius when measured to centre");
}

function spring() {
  const root = diagramRoot("HELICAL SPRING • LOAD–EXTENSION", "Spring with load pan, unloaded reference, extension scale and linear force-extension graph.");
  const points = [];
  for (let i = 0; i <= 16; i += 1) points.push(`${i ? "L" : "M"} ${300 + (i % 2 ? 42 : -42)} ${82 + i * 9}`);
  root.append(
    line(210, 70, 390, 70, { stroke: "var(--inst-wood)", "stroke-width": 12, "stroke-linecap": "round" }),
    path(points.join(" "), { fill: "none", stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
    line(300, 226, 300, 254, { stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    path("M 250 254 L 350 254 L 338 278 L 262 278 Z", { fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    circle(300, 278, 12, { fill: "var(--inst-brass)" }),
    line(190, 226, 410, 226, { stroke: "var(--accent-amber)", "stroke-width": 1.5, "stroke-dasharray": "5 4" }),
    label("unloaded", 420, 230, { "font-size": 12 }),
    arrow(440, 226, 440, 278, "var(--accent-primary)"), label("x", 454, 258, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 16 }),
    axes(520, 90, 150, 140, "x", "F"),
    line(530, 220, 660, 102, { stroke: "var(--accent-primary)", "stroke-width": 2.5 }),
    circle(590, 164, 4, { fill: "var(--accent-amber)" }), circle(640, 122, 4, { fill: "var(--accent-amber)" }),
    label("elastic limit", 650, 82, { fill: "var(--accent-fault)", "font-size": 12, "text-anchor": "end" })
  );
  return finish(root, "F = kx  •  k = slope(F vs x)", "Read the scale without parallax; stay below the elastic limit");
}

function capillary() {
  const root = diagramRoot("CAPILLARY RISE • CONCAVE MENISCUS", "Water in a glass capillary with edges higher than the centre, reservoir level and rise measurement.");
  const edgeY = 142; const centerY = 154;
  // Quadratic controls below the edge endpoints make the water surface
  // concave upward: the centre is the lower (readable) meniscus.
  const controlY = edgeY + 2 * (centerY - edgeY);
  const curve = `M 280 ${edgeY} Q 330 ${controlY} 380 ${edgeY}`;
  root.append(
    path("M 220 220 L 220 270 Q 220 286 236 286 L 424 286 Q 440 286 440 270 L 440 220", { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
    path("M 220 246 L 440 246 L 440 270 Q 440 286 424 286 L 236 286 Q 220 286 220 270 Z", { fill: "rgba(170,220,255,.32)" }),
    line(200, 246, 460, 246, { stroke: "var(--accent-amber)", "stroke-width": 1.5, "stroke-dasharray": "5 4" }),
    rect(280, 72, 100, 214, { rx: 12, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
    path(`${curve} L 380 286 L 280 286 Z`, { fill: "rgba(170,220,255,.42)" }),
    path(curve, { fill: "none", stroke: "#EAF8FF", "stroke-width": 3 }),
    line(280, edgeY, 280, 82, { stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
    line(380, edgeY, 380, 82, { stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
    arrow(490, 246, 490, centerY, "var(--accent-primary)"),
    label("h", 506, 204, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 18 }),
    label("reservoir level", 466, 270, { "font-size": 12 }),
    label("edges higher", 330, 124, { fill: "var(--accent-primary)", "font-size": 12, "text-anchor": "middle" }),
    label("lower centre", 330, 176, { fill: "var(--text-secondary)", "font-size": 12, "text-anchor": "middle" }),
    path("M 380 142 A 34 34 0 0 0 366 116", { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2 }),
    label("θ", 402, 120, { fill: "var(--accent-amber)", "font-family": MONO, "font-size": 16 })
  );
  return finish(root, "T = r(h + r/3)ρg / (2 cos θ)", "Water in clean glass: concave upward; read the lower meniscus");
}

function stokes() {
  const root = diagramRoot("STOKES LAW • TERMINAL VELOCITY", "Falling sphere in a tall liquid tube with steady measurement marks and force vectors.");
  root.append(
    rect(220, 66, 150, 196, { rx: 18, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
    path("M 224 102 L 366 102 L 366 262 Q 366 264 360 264 L 230 264 Q 224 264 224 258 Z", { fill: "rgba(170,220,255,.25)" }),
    line(224, 102, 366, 102, { stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
    circle(295, 176, 18, { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    arrow(330, 198, 330, 250, "var(--accent-amber)"), label("vₜ", 348, 232, { fill: "var(--accent-amber)", "font-family": MONO, "font-size": 16 }),
    arrow(250, 176, 250, 152, "var(--accent-primary)"), label("F_b", 214, 164, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 14, "text-anchor": "end" }),
    arrow(295, 176, 295, 248, "var(--accent-positive)"), label("W = mg", 312, 198, { fill: "var(--accent-positive)", "font-family": MONO, "font-size": 14 }),
    arrow(295, 176, 295, 128, "var(--accent-amber)"), label("F_v", 278, 152, { fill: "var(--accent-amber)", "font-family": MONO, "font-size": 14, "text-anchor": "end" }),
    line(190, 212, 400, 212, { stroke: "var(--accent-success)", "stroke-width": 1.5, "stroke-dasharray": "5 4" }),
    line(190, 250, 400, 250, { stroke: "var(--accent-success)", "stroke-width": 1.5, "stroke-dasharray": "5 4" }),
    label("steady region", 410, 232, { fill: "var(--accent-success)", "font-size": 12 }),
    label("r", 180, 176, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 16 }),
    arrow(180, 176, 277, 176, "var(--accent-primary)"),
    label("wall clearance", 410, 112, { "font-size": 12 })
  );
  return finish(root, "η = 2r²(ρ − σ)g / (9vₜ)", "Measure only after terminal velocity is reached");
}

function resonance() {
  const root = diagramRoot("RESONANCE TUBE • TWO LENGTHS", "Tuning fork above a resonance tube with two water levels, standing-wave patterns and end correction.");
  root.append(
    rect(250, 82, 100, 200, { rx: 12, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
    path("M 254 190 L 346 190 L 346 280 L 254 280 Z", { fill: "rgba(170,220,255,.3)" }),
    line(230, 190, 370, 190, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
    line(230, 138, 370, 138, { stroke: "var(--accent-amber)", "stroke-width": 2, "stroke-dasharray": "5 4" }),
    label("l₂", 382, 194, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 15 }),
    label("l₁", 382, 142, { fill: "var(--accent-amber)", "font-family": MONO, "font-size": 15 }),
    path("M 270 52 L 270 82 M 330 52 L 330 82 M 270 52 Q 300 32 330 52", { fill: "none", stroke: "var(--inst-brass)", "stroke-width": 6, "stroke-linecap": "round" }),
    label("tuning fork", 300, 44, { "text-anchor": "middle", "font-size": 12 }),
    path("M 270 100 Q 240 120 270 140 M 330 100 Q 360 120 330 140", { fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2 }),
    path("M 270 152 Q 240 172 270 190 M 330 152 Q 360 172 330 190", { fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2 }),
    // End correction e is the small distance above the open mouth to the displacement antinode.
    // Show a short marker just above the tube mouth (y ≈ 82).
    arrow(410, 82, 410, 65, "var(--accent-amber)"), label("e", 424, 72, { fill: "var(--accent-amber)", "font-family": MONO, "font-size": 16 }),
    // Both l1 and l2 are displacement nodes (water surfaces).
    label("node", 180, 138, { "font-size": 12 }), label("node", 180, 190, { "font-size": 12 }),
    // Displacement antinode is near the open mouth.
    label("antinode", 180, 82, { "font-size": 12 })
  );
  return finish(root, "v = 2ν(l₂ − l₁)  •  e = (l₂ − 3l₁)/2", "Keep the fork just above the rim; lower water slowly");
}

function friction() {
  const root = diagramRoot("INCLINED PLANE • FREE-BODY DIAGRAM", "Rotated block on a ramp with applied force along the plane and weight, normal and friction vectors.");
  const px = 100; const py = 238; const angle = 28 * Math.PI / 180; const length = 280;
  const ex = px + length * Math.cos(angle); const ey = py - length * Math.sin(angle);
  const bx = px + 150 * Math.cos(angle) - 24 * Math.sin(angle); const by = py - 150 * Math.sin(angle) - 24 * Math.cos(angle);
  const sin = Math.sin(angle); const cos = Math.cos(angle);
  root.append(
    line(px, py, ex, ey, { stroke: "var(--inst-wood)", "stroke-width": 16, "stroke-linecap": "round" }),
    path(`M ${px} ${py} L ${ex} ${ey} L ${ex} ${py} Z`, { fill: "var(--inst-glass-fill)", stroke: "var(--border-strong)", "stroke-width": 1 }),
    group({ transform: `translate(${bx} ${by}) rotate(-28)` }, [
      rect(-32, -21, 64, 42, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      line(-24, 21, 24, 21, { stroke: "var(--inst-brass)", "stroke-width": 3 })
    ]),
    path(`M ${px + 70} ${py} A 70 70 0 0 0 ${px + 70 * cos} ${py - 70 * sin}`, { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2 }),
    label("θ", px + 82, py - 12, { fill: "var(--accent-amber)", "font-family": MONO, "font-size": 16 }),
    arrow(bx, by, bx, by + 86, "var(--accent-positive)"), label("mg", bx - 16, by + 48, { fill: "var(--accent-positive)", "font-family": MONO, "font-size": 14, "text-anchor": "end" }),
    arrow(bx, by, bx - 74 * sin, by - 74 * cos, "var(--accent-primary)"), label("N", bx - 86 * sin, by - 86 * cos, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 14 }),
    arrow(bx, by, bx + 62 * cos, by - 62 * sin, "var(--accent-amber)"), label("f", bx + 74 * cos, by - 74 * sin, { fill: "var(--accent-amber)", "font-family": MONO, "font-size": 14 }),
    arrow(bx, by, bx + 52 * sin, by + 52 * cos, "var(--accent-primary)", true), label("mg cos θ", bx + 64 * sin, by + 64 * cos, { fill: "var(--accent-primary)", "font-size": 11 }),
    arrow(bx, by, bx - 52 * cos, by + 52 * sin, "var(--accent-amber)", true), label("mg sin θ", bx - 76 * cos, by + 76 * sin, { fill: "var(--accent-amber)", "font-size": 11 })
  );
  return finish(root, "N = mg cos θ  •  fₘₐₓ = μₛN", "Pull steadily along the plane; align the spring balance");
}

function buoyancy() {
  const root = diagramRoot("ARCHIMEDES • BUOYANT FORCE", "Suspended solid in liquid with spring balance, weight, buoyancy and displaced-volume arrows.");
  const stringX = 390;
  root.append(
    line(stringX, 50, stringX, 92, { stroke: "var(--inst-bezel-light)", "stroke-width": 4 }),
    rect(stringX - 38, 92, 76, 50, { rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    label("spring balance", stringX, 84, { "text-anchor": "middle", "font-size": 12 }),
    line(stringX, 142, stringX, 208, { stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    path("M 300 160 L 300 260 Q 300 264 316 264 L 464 264 Q 480 264 480 260 L 480 160", { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
    path("M 304 200 L 476 200 L 476 260 Q 476 264 460 264 L 320 264 Q 304 264 304 260 Z", { fill: "rgba(170,220,255,.3)" }),
    circle(stringX, 232, 24, { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    arrow(stringX, 208, stringX, 174, "var(--accent-primary)"), label("T", stringX + 14, 192, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 14 }),
    arrow(stringX, 232, stringX, 208, "var(--accent-primary)"), label("F_b", stringX + 14, 214, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 14 }),
    arrow(stringX, 232, stringX, 264, "var(--accent-positive)"), label("W", stringX + 14, 260, { fill: "var(--accent-positive)", "font-family": MONO, "font-size": 14 }),
    line(290, 200, 490, 200, { stroke: "var(--accent-amber)", "stroke-width": 1.5, "stroke-dasharray": "5 4" }),
    label("liquid surface", 500, 224, { "font-size": 12 }),
    arrow(540, 200, 620, 200, "var(--accent-amber)"), label("displaced liquid", 580, 164, { "text-anchor": "middle", "font-size": 12 })
  );
  return finish(root, "F_b = W_air − W_water  •  RD = W_air/F_b", "Suspend the solid freely; prime the overflow spout");
}

function soundReflection() {
  const root = diagramRoot("REFLECTION OF SOUND • BAFFLE", "Sound source, reflecting board, detector, normal and baffle blocking direct sound.");
  const point = { x: 360, y: 238 };
  const source = { x: 180, y: 100 }; const detector = { x: 540, y: 100 };
  root.append(
    line(100, 238, 620, 238, { stroke: "var(--inst-wood)", "stroke-width": 14, "stroke-linecap": "round" }),
    line(360, 70, 360, 260, { stroke: "var(--text-secondary)", "stroke-width": 1.2, "stroke-dasharray": "8 4 2 4" }),
    label("normal", 372, 82, { "font-size": 12 }),
    arrow(source.x, source.y, point.x, point.y, "var(--accent-primary)"),
    arrow(point.x, point.y, detector.x, detector.y, "var(--accent-amber)"),
    circle(source.x, source.y, 14, { fill: "var(--inst-brass)" }), label("source", source.x, source.y - 24, { "text-anchor": "middle", "font-size": 12 }),
    circle(detector.x, detector.y, 14, { fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }), label("detector", detector.x, detector.y - 24, { "text-anchor": "middle", "font-size": 12 }),
    rect(348, 92, 24, 82, { rx: 4, fill: "var(--inst-bezel)", stroke: "var(--accent-fault)", "stroke-width": 2 }),
    label("baffle", 360, 190, { fill: "var(--accent-fault)", "font-size": 12, "text-anchor": "middle" }),
    line(220, 100, 500, 100, { stroke: "var(--accent-fault)", "stroke-width": 1.5, "stroke-dasharray": "5 4" }),
    label("direct path blocked", 360, 82, { fill: "var(--accent-fault)", "font-size": 12, "text-anchor": "middle" }),
    path("M 360 188 A 50 50 0 0 0 325 202", { fill: "none", stroke: "var(--accent-primary)", "stroke-width": 2 }),
    path("M 360 188 A 50 50 0 0 1 395 202", { fill: "none", stroke: "var(--accent-amber)", "stroke-width": 2 }),
    label("i", 326, 180, { fill: "var(--accent-primary)", "font-family": MONO, "font-size": 16 }), label("r", 394, 180, { fill: "var(--accent-amber)", "font-family": MONO, "font-size": 16 })
  );
  return finish(root, "angle of incidence = angle of reflection", "Use a baffle to prevent direct sound reaching the detector");
}

const BUILDERS = { vernier, screwGauge, spherometer, pendulum, spring, capillary, stokes, resonance, friction, buoyancy, soundReflection };

export function physicsPrimerDiagram(kind) {
  const builder = BUILDERS[kind];
  if (!builder) throw new Error(`Unknown physics primer diagram: ${kind}`);
  return builder();
}
