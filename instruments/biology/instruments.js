import { rect, circle, line, path, text, svgRoot, clamp, instrumentTitle } from "../instrument_utils.js";
import { prepareCanvasFrame } from "../../core/canvas_utils.js";
import { calculateMicroscopeReading, calculateOsmometerRise, clampNumber, finiteNumber } from "../instrument_math.js";

const MONO = "var(--font-mono)";
const MICROSCOPE_CANVAS_STYLE = "display:block;width:100%;max-width:420px;height:300px;margin:10px auto 0;border:1px solid var(--border-subtle);border-radius:12px;background:var(--bg-bench)";

function microscopeSvg(state) {
  const eyepiece = Math.round(clampNumber(state.eyepiece, 1, 20, 10));
  const objective = Math.round(clampNumber(state.objective, 1, 100, 40));
  const stageX = clampNumber(state.stageX, -10, 10, 0);
  const stageY = clampNumber(state.stageY, -10, 10, 0);
  // A tighter viewBox keeps the callouts legible inside compact bench cards.
  const root = svgRoot("0 0 720 520", `Compound microscope, total magnification ${eyepiece * objective} times`);
  root.append(
    instrumentTitle("COMPOUND MICROSCOPE", null),
    rect(150, 404, 300, 64, { rx: 16, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    rect(172, 452, 256, 14, { rx: 7, fill: "var(--inst-bezel-light)", opacity: 0.28 }),
    circle(188, 468, 13, { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    circle(412, 468, 13, { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    rect(255, 148, 74, 278, { rx: 13, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    path("M 292 205 C 342 158, 410 112, 472 88", { fill: "none", stroke: "var(--inst-bezel)", "stroke-width": 54, "stroke-linecap": "round" }),
    path("M 292 205 C 342 158, 410 112, 472 88", { fill: "none", stroke: "var(--inst-bezel-light)", "stroke-width": 17, "stroke-linecap": "round", opacity: 0.42 }),
    rect(378, 128, 18, 58, { rx: 6, fill: "#111820", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    rect(392, 64, 150, 42, { rx: 15, fill: "#111820", stroke: "var(--inst-brass)", "stroke-width": 2, transform: "rotate(-20 467 85)" }),
    circle(527, 68, 34, { fill: "var(--inst-bezel-light)", stroke: "var(--inst-brass)", "stroke-width": 3 }),
    circle(527, 68, 22, { fill: "#111820", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
    circle(520, 61, 7, { fill: "#ffffff", opacity: 0.18 }),
    circle(385, 188, 42, { fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 3 }),
    circle(385, 188, 26, { fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    rect(328, 205, 36, 92, { rx: 8, fill: "#111820", stroke: "var(--inst-brass)", "stroke-width": 2, transform: "rotate(16 346 251)" }),
    rect(369, 218, 32, 90, { rx: 8, fill: "#111820", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    rect(412, 206, 34, 92, { rx: 8, fill: "#111820", stroke: "var(--inst-brass)", "stroke-width": 2, transform: "rotate(-16 429 252)" }),
    rect(185, 318, 335, 34, { rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    rect(245, 302, 205, 16, { rx: 4, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
    rect(300, 300, 95, 10, { rx: 3, fill: "rgba(225,190,120,.35)", stroke: "#d8bd88", "stroke-width": 1 }),
    circle(355, 388, 40, { fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 3 }),
    circle(355, 388, 28, { fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    circle(355, 388, 16, { fill: "#F4F1EA", opacity: 0.86 }),
    path("M 342 378 Q 355 368 368 378", { fill: "none", stroke: "#ffffff", "stroke-width": 2, opacity: 0.35 }),
    circle(355, 438, 18, { fill: "#F4F1EA", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    circle(355, 438, 8, { fill: "var(--accent-amber)", opacity: 0.72 }),
    circle(235, 255, 15, { fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 2 }),
    circle(235, 305, 12, { fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 2 }),
    text("EYEPIECE", 604, 72, { fill: "var(--text-secondary)", "font-size": 16, "font-family": MONO }),
    line(561, 68, 590, 68, { stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    text("NOSEPIECE", 604, 188, { fill: "var(--text-secondary)", "font-size": 16, "font-family": MONO }),
    line(427, 188, 590, 188, { stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    text("OBJECTIVE", 170, 294, { fill: "var(--text-secondary)", "font-size": 16, "font-family": MONO, "text-anchor": "end" }),
    line(184, 290, 300, 298, { stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    text("CONDENSER", 170, 388, { fill: "var(--text-secondary)", "font-size": 16, "font-family": MONO, "text-anchor": "end" }),
    line(184, 388, 315, 388, { stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    text("SLIDE STAGE", 600, 336, { fill: "var(--text-secondary)", "font-size": 16, "font-family": MONO }),
    line(520, 336, 580, 336, { stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    text(`x/y stage: ${stageX.toFixed(1)}, ${stageY.toFixed(1)} mm`, 360, 498, { fill: "var(--text-secondary)", "font-size": 16, "font-family": MONO, "text-anchor": "middle" })
  );
  return root;
}

const MITOSIS_PALETTES = {
  normal: {
    bgCenter: "#fdf6ea", bgEdge: "#e9d5bf",
    cyto: "rgba(252, 229, 232, 0.96)",
    wall: "rgba(128, 36, 70, 0.94)",
    wallInner: "rgba(255, 240, 232, 0.3)",
    nucleus: "rgba(150, 36, 78, 0.88)",
    nucleolus: "rgba(74, 10, 36, 0.96)",
    chrom: "rgba(110, 16, 52, 0.96)",
    fiber: "rgba(170, 96, 118, 0.42)",
    pale: "rgba(255, 226, 232, 0.95)"
  },
  over: {
    bgCenter: "#a31545", bgEdge: "#7a1034",
    cyto: "rgba(122, 18, 46, 0.98)",
    wall: "rgba(122, 18, 46, 0.92)",
    wallInner: "rgba(122, 18, 46, 0.4)",
    nucleus: "rgba(122, 18, 46, 0.95)",
    nucleolus: "rgba(122, 18, 46, 0.9)",
    chrom: "rgba(96, 12, 36, 0.85)",
    fiber: "rgba(122, 18, 46, 0.3)",
    pale: "rgba(122, 18, 46, 0.85)"
  }
};

function roundedRectPath(ctx, x, y, w, h, r) {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

function drawMitoticFigure(ctx, phase, w, h, pal, variant) {
  const hw = w / 2;
  const hh = h / 2;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (phase === "prophase") {
    const rn = Math.min(w, h) * 0.3;
    const nx = w * 0.05;
    ctx.beginPath();
    ctx.arc(nx, 0, rn, 0, Math.PI * 2);
    ctx.strokeStyle = pal.wall;
    ctx.globalAlpha = 0.45;
    ctx.lineWidth = Math.max(0.8, w * 0.02);
    ctx.stroke();
    ctx.globalAlpha = 1;
    for (let i = 0; i < 5; i += 1) {
      const angle = variant * 6.283 + i * (6.283 / 5);
      const r1 = rn * 0.52;
      const x1 = nx + Math.cos(angle) * r1;
      const y1 = Math.sin(angle) * r1 * 0.82;
      const x2 = nx + Math.cos(angle + 0.85) * r1 * 0.9;
      const y2 = Math.sin(angle + 0.85) * r1 * 0.82;
      const mx = nx + Math.cos(angle + 0.42) * r1 * 0.95;
      const my = Math.sin(angle + 0.42) * r1 * 0.9;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(mx, my, x2, y2);
      ctx.strokeStyle = pal.chrom;
      ctx.lineWidth = Math.max(1.5, w * 0.06);
      ctx.stroke();
    }
    return;
  }
  if (phase === "metaphase") {
    ctx.strokeStyle = pal.fiber;
    ctx.lineWidth = Math.max(0.8, w * 0.016);
    for (let i = -1; i <= 1; i += 1) {
      const y = i * h * 0.16;
      ctx.beginPath();
      ctx.moveTo(-hw * 0.86, 0);
      ctx.quadraticCurveTo(-hw * 0.3, y * 0.5, 0, y * 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(hw * 0.86, 0);
      ctx.quadraticCurveTo(hw * 0.3, y * 0.5, 0, y * 0.6);
      ctx.stroke();
    }
    ctx.strokeStyle = pal.fiber;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(0, -hh * 0.82);
    ctx.lineTo(0, hh * 0.82);
    ctx.stroke();
    ctx.setLineDash([]);
    for (let i = -2; i <= 2; i += 1) {
      const y = i * h * 0.19;
      const bend = (((i + Math.round(variant * 10)) % 2) === 0 ? 1 : -1) * w * 0.035;
      const chromX = bend * 0.4 - w * 0.035 + (Math.sin(variant * 3 + i) * w * 0.02);
      ctx.beginPath();
      ctx.moveTo(chromX, y - h * 0.075);
      ctx.quadraticCurveTo(bend - w * 0.035, y, chromX, y + h * 0.075);
      ctx.strokeStyle = pal.chrom;
      ctx.lineWidth = Math.max(1.8, w * 0.07);
      ctx.stroke();
      // Second chromatid arm, slightly offset for a realistic X-shape.
      ctx.beginPath();
      ctx.moveTo(chromX + w * 0.04, y - h * 0.075);
      ctx.quadraticCurveTo(bend - w * 0.035 + w * 0.02, y, chromX + w * 0.04, y + h * 0.075);
      ctx.stroke();
    }
    return;
  }
  if (phase === "anaphase") {
    for (const side of [-1, 1]) {
      ctx.strokeStyle = pal.fiber;
      ctx.lineWidth = Math.max(0.8, w * 0.016);
      for (let i = -1; i <= 1; i += 1) {
        ctx.beginPath();
        ctx.moveTo(side * hw * 0.88, 0);
        ctx.quadraticCurveTo(side * w * 0.34, i * h * 0.1, side * w * 0.25, i * h * 0.15);
        ctx.stroke();
      }
      for (let i = -1; i <= 1; i += 1) {
        const y = i * h * 0.17;
        ctx.beginPath();
        ctx.moveTo(side * w * 0.38, y);
        ctx.quadraticCurveTo(side * w * 0.29, y - h * 0.02, side * w * 0.2, y - h * 0.075);
        ctx.moveTo(side * w * 0.38, y);
        ctx.quadraticCurveTo(side * w * 0.29, y + h * 0.02, side * w * 0.2, y + h * 0.075);
        ctx.strokeStyle = pal.chrom;
        ctx.lineWidth = Math.max(1.6, w * 0.062);
        ctx.stroke();
      }
    }
    return;
  }
  if (phase === "telophase") {
    ctx.strokeStyle = pal.pale;
    ctx.lineWidth = Math.max(1.2, w * 0.035);
    ctx.setLineDash([Math.max(2, w * 0.05), Math.max(2, w * 0.04)]);
    ctx.beginPath();
    ctx.moveTo(0, -hh * 0.62);
    ctx.lineTo(0, hh * 0.62);
    ctx.stroke();
    ctx.setLineDash([]);
    for (const side of [-1, 1]) {
      const nx = side * w * 0.23;
      const rn = Math.min(w, h) * 0.215;
      ctx.beginPath();
      ctx.arc(nx, 0, rn, 0, Math.PI * 2);
      ctx.fillStyle = pal.nucleus;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(nx + rn * 0.25, -rn * 0.2, rn * 0.33, 0, Math.PI * 2);
      ctx.fillStyle = pal.nucleolus;
      ctx.fill();
      ctx.strokeStyle = pal.chrom;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = Math.max(1, w * 0.03);
      ctx.beginPath();
      ctx.arc(nx, 0, rn * 0.62, -1.2 + side * 0.4, 0.9 + side * 0.4);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    return;
  }
  // Interphase: intact nuclear envelope, nucleolus and fine chromatin speckles.
  const rn = Math.min(w, h) * 0.25;
  const nx = w * 0.08;
  ctx.beginPath();
  ctx.arc(nx, 0, rn, 0, Math.PI * 2);
  ctx.fillStyle = pal.nucleus;
  ctx.fill();
  ctx.strokeStyle = pal.wall;
  ctx.globalAlpha = 0.5;
  ctx.lineWidth = Math.max(0.8, w * 0.02);
  ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.beginPath();
  ctx.arc(nx + rn * 0.26, -rn * 0.22, rn * 0.34, 0, Math.PI * 2);
  ctx.fillStyle = pal.nucleolus;
  ctx.fill();
  ctx.fillStyle = pal.nucleolus;
  ctx.globalAlpha = 0.45;
  for (let i = 0; i < 3; i += 1) {
    const angle = variant * 6.283 + i * 2.1;
    ctx.beginPath();
    ctx.arc(nx + Math.cos(angle) * rn * 0.5, Math.sin(angle) * rn * 0.5, rn * 0.11, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawMitosisSpecimen(ctx, width, height, cx, cy, radius, state) {
  const pal = state.overstained ? MITOSIS_PALETTES.over : MITOSIS_PALETTES.normal;
  const bg = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius * 1.04);
  bg.addColorStop(0, pal.bgCenter);
  bg.addColorStop(1, pal.bgEdge);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);
  const cells = Array.isArray(state.cells) ? state.cells : [];
  for (const cell of cells) {
    const px = cx + Number(cell.x || 0) * radius;
    const py = cy + Number(cell.y || 0) * radius;
    const w = Math.max(6, Number(cell.w || 0.3) * radius);
    const h = Math.max(5, Number(cell.h || 0.22) * radius);
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(Number(cell.angle) || 0);
    const corner = Math.min(w, h) * 0.17;
    roundedRectPath(ctx, -w / 2, -h / 2, w, h, corner);
    ctx.fillStyle = pal.cyto;
    ctx.fill();
    ctx.strokeStyle = pal.wall;
    ctx.lineWidth = Math.max(1.2, w * 0.05);
    ctx.stroke();
    roundedRectPath(ctx, -w / 2 + w * 0.045, -h / 2 + h * 0.065, w * 0.91, h * 0.87, corner * 0.8);
    ctx.strokeStyle = pal.wallInner;
    ctx.lineWidth = Math.max(0.7, w * 0.018);
    ctx.stroke();
    drawMitoticFigure(ctx, cell.phase, w, h, pal, Number(cell.variant) || 0);
    ctx.restore();
  }
  if (state.bubble) {
    const br = radius * 0.36;
    const bx = cx + radius * 0.26;
    const by = cy - radius * 0.24;
    const grad = ctx.createRadialGradient(bx - br * 0.3, by - br * 0.3, br * 0.1, bx, by, br);
    grad.addColorStop(0, "rgba(255,255,255,0.1)");
    grad.addColorStop(0.72, "rgba(214,232,255,0.12)");
    grad.addColorStop(1, "rgba(18,12,16,0.35)");
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.strokeStyle = "rgba(22, 12, 18, 0.88)";
    ctx.lineWidth = Math.max(4, radius * 0.05);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx, by, br * 0.86, -2.5, -0.7);
    ctx.strokeStyle = "rgba(255,255,255,0.72)";
    ctx.lineWidth = Math.max(1.6, radius * 0.02);
    ctx.stroke();
  }
}

function drawCrackLines(ctx, cx, cy, radius) {
  const cracks = [
    [[-0.82, -0.34], [-0.42, -0.2], [-0.18, -0.34], [0.06, -0.02], [0.34, 0.1], [0.52, 0.4]],
    [[-0.5, 0.52], [-0.24, 0.24], [-0.05, 0.16], [0.14, 0.36], [0.3, 0.68]]
  ];
  for (const crack of cracks) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 1, 0, Math.PI * 2);
    ctx.clip();
    for (const [offset, color, width] of [[1.4, "rgba(8,12,20,0.6)", 2.4], [0, "rgba(236,246,255,0.92)", 1.6]]) {
      ctx.beginPath();
      crack.forEach(([nx, ny], index) => {
        const x = cx + nx * radius + offset;
        const y = cy + ny * radius + offset;
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = "miter";
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function mountCompoundMicroscope(container, initialState = {}) {
  let state = {
    eyepiece: 10, objective: 40, focus: 0.5, stageX: 0, stageY: 0, specimen: "onion",
    overstained: false, bubble: false, cracked: false, cells: null, fieldRadiusUm: null,
    ...initialState
  };
  const host = document.createElement("div");
  const scope = document.createElement("div");
  const canvas = document.createElement("canvas");
  canvas.className = "instrument-canvas microscope-canvas";
  canvas.setAttribute("aria-label", "Circular microscope field of view with adjustable focus");
  canvas.style.cssText = MICROSCOPE_CANVAS_STYLE;
  scope.append(canvas);
  host.append(scope);
  container.append(host);
  let animationFrame = 0;
  let resizeObserver = null;
  let disposed = false;
  let needsDraw = true;

  function drawSpecimen(ctx, width, height, blur) {
    // Onion epidermis under acetocarmine: elongated brick-like cells with a
    // double wall, central vacuole and a stained nucleus in each cell.
    ctx.fillStyle = "#efe4d3";
    ctx.fillRect(0, 0, width, height);
    const cellWidth = 92;
    const cellHeight = 54;
    const wallAlpha = Math.max(0.28, 0.9 - blur * 0.5);
    const nucleusAlpha = Math.max(0.18, 0.82 - blur * 0.45);
    for (let row = -2; row < height / cellHeight + 2; row += 1) {
      for (let col = -2; col < width / cellWidth + 2; col += 1) {
        const offset = row % 2 ? cellWidth / 2 : 0;
        const x = col * cellWidth + offset - state.stageX * 2.2;
        const y = row * cellHeight - state.stageY * 2.2;
        const jitter = ((row * 17 + col * 31) % 7 - 3) * 0.65;
        const w = cellWidth - 5 + jitter;
        const h = cellHeight - 5 - jitter * 0.45;
        const path = () => {
          ctx.beginPath();
          ctx.moveTo(x + 7, y + 2);
          ctx.lineTo(x + w - 6, y + 4);
          ctx.lineTo(x + w, y + h * 0.42);
          ctx.lineTo(x + w - 7, y + h);
          ctx.lineTo(x + 10, y + h - 2);
          ctx.lineTo(x + 2, y + h * 0.48);
          ctx.closePath();
        };
        path();
        ctx.fillStyle = `rgba(219, 174, 184, ${0.44 + blur * 0.08})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(124, 54, 78, ${wallAlpha})`;
        ctx.lineWidth = Math.max(0.9, 2.4 - blur * 1.5);
        ctx.stroke();
        // Thin inner wall line reads as a real plant cell boundary.
        ctx.strokeStyle = `rgba(250, 226, 222, ${Math.max(0.1, 0.38 - blur * 0.25)})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
        // Central vacuole.
        ctx.beginPath();
        ctx.ellipse(x + w * 0.42, y + h * 0.48, w * 0.22, h * 0.24, -0.08, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(155, 89, 108, ${Math.max(0.12, 0.32 - blur * 0.2)})`;
        ctx.lineWidth = 0.8;
        ctx.stroke();
        // Nucleus and nucleolus.
        const nx = x + w * 0.69;
        const ny = y + h * 0.47;
        ctx.beginPath();
        ctx.ellipse(nx, ny, 9.5, 6.8, 0.16, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(111, 28, 58, ${nucleusAlpha})`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(nx - 1.5, ny - 1, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(68, 12, 35, ${nucleusAlpha})`;
        ctx.fill();
        // A few cytoplasmic granules, deterministic and sparse.
        ctx.fillStyle = `rgba(132, 72, 92, ${Math.max(0.08, 0.2 - blur * 0.12)})`;
        for (let dot = 0; dot < 3; dot += 1) {
          const dx = x + 12 + ((row * 11 + col * 7 + dot * 23) % Math.max(8, w - 24));
          const dy = y + 9 + ((row * 5 + col * 13 + dot * 17) % Math.max(8, h - 18));
          ctx.beginPath();
          ctx.arc(dx, dy, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  function draw() {
    if (disposed) return;
    const width = Math.max(1, canvas.clientWidth || 720);
    const height = Math.max(1, canvas.clientHeight || 300);
    const { ctx } = prepareCanvasFrame(canvas, width, height);
    const blur = Math.abs(clampNumber(state.focus, 0, 1, 0.5) - 0.5) * 2;
    const cx = width / 2;
    const cy = (height - 28) / 2;
    const radius = Math.max(24, Math.min(width / 2 - 14, (height - 28) / 2 - 6));
    // Let the CSS bench background show around the field so the canvas reads as
    // a machined eyepiece bezel rather than a flat black rectangle.
    // Dark bezel ring, then the circular field of view.
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
    ctx.fillStyle = "#2C3542";
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    if (blur >= 0.04) ctx.filter = `blur(${Math.min(7, blur * 7)}px)`;
    if (state.specimen === "mitosis") drawMitosisSpecimen(ctx, width, height, cx, cy, radius, state);
    else drawSpecimen(ctx, width, height, blur);
    ctx.restore();
    if (state.cracked) drawCrackLines(ctx, cx, cy, radius);
    // Crisp optical ring and crosshair are drawn after the blurred specimen.
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(210,232,255,.7)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 4, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(74,88,110,.9)";
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.strokeStyle = "rgba(45,212,191,.7)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy);
    ctx.lineTo(cx + 11, cy);
    ctx.moveTo(cx, cy - 11);
    ctx.lineTo(cx, cy + 11);
    ctx.stroke();
    // Scale bar and status strip remain sharp at every focus plane. The scale
    // bar sits on a dark plate so it stays readable over pale stained cells.
    const isMitosis = state.specimen === "mitosis";
    let barMicrons = 20;
    let barLength = 40;
    const fieldRadius = Number(state.fieldRadiusUm);
    if (isMitosis && Number.isFinite(fieldRadius) && fieldRadius > 0) {
      const candidates = [50, 20, 10, 5, 2];
      const chosen = candidates.find((microns) => {
        const px = (microns / fieldRadius) * radius;
        return px >= radius * 0.28 && px <= radius * 0.6;
      });
      if (chosen) {
        barMicrons = chosen;
        barLength = Math.max(18, Math.min(radius * 0.7, (barMicrons / fieldRadius) * radius));
      }
    }
    const barY = cy + radius + 12;
    const barX = cx - barLength / 2;
    const plateX = barX - 10;
    const plateY = barY - 10;
    const plateWidth = barLength + 20;
    const plateHeight = 20;
    ctx.fillStyle = "rgba(11,15,20,.78)";
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(plateX, plateY, plateWidth, plateHeight, 6);
    else ctx.rect(plateX, plateY, plateWidth, plateHeight);
    ctx.fill();
    ctx.strokeStyle = "rgba(240,244,248,.95)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(barX, barY);
    ctx.lineTo(barX + barLength, barY);
    ctx.moveTo(barX, barY - 4);
    ctx.lineTo(barX, barY + 4);
    ctx.moveTo(barX + barLength, barY - 4);
    ctx.lineTo(barX + barLength, barY + 4);
    ctx.stroke();
    ctx.fillStyle = "#F0F4F8";
    ctx.font = "600 11px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText(`${barMicrons} um`, barX + barLength / 2, barY - 3);
    ctx.fillStyle = "rgba(17,23,32,.96)";
    ctx.fillRect(0, height - 24, width, 24);
    ctx.fillStyle = "#A9B8CC";
    ctx.font = "12px ui-monospace, monospace";
    ctx.textAlign = "center";
    const specimenLabel = isMitosis
      ? (state.cracked ? "SLIDE CRACKED" : state.bubble ? "AIR BUBBLE ARTEFACT" : state.overstained ? "OVERSTAINED" : "ONION ROOT TIP - MITOSIS")
      : "ONION EPIDERMIS";
    ctx.fillText(`FOCUS ${state.focusPercent}% - ${state.totalMagnification}x - ${specimenLabel}`, width / 2, height - 7);
    needsDraw = false;
  }

  function scheduleConnectedDraw() {
    cancelAnimationFrame(animationFrame);
    // One layout-frame is enough; ResizeObserver handles subsequent size changes.
    // No perpetual animation loop is needed while the specimen is in focus.
    animationFrame = requestAnimationFrame(() => {
      if (!disposed && canvas.isConnected && canvas.clientWidth > 0) draw();
    });
  }

  function render(patch = {}) {
    state = { ...state, ...patch };
    const reading = calculateMicroscopeReading(state);
    state = { ...state, ...reading };
    // Derived fault flags mirror the simulation so the gallery and the lab
    // view agree on overstain / bubble / cracked status. Respect an explicit
    // flag passed in the patch; otherwise derive from stainMinutes/coverslipMode.
    if (patch && Object.prototype.hasOwnProperty.call(patch, "overstained")) {
      state.overstained = !!patch.overstained;
    } else {
      state.overstained = finiteNumber(state.stainMinutes, 4) > 6;
    }
    if (patch && Object.prototype.hasOwnProperty.call(patch, "bubble")) {
      state.bubble = !!patch.bubble;
    } else {
      state.bubble = state.coverslipMode === "dropped";
    }
    if (patch && Object.prototype.hasOwnProperty.call(patch, "cracked")) {
      state.cracked = !!patch.cracked;
    }
    scope.replaceChildren();
    scope.append(microscopeSvg(state), canvas);
    canvas.style.cssText = MICROSCOPE_CANVAS_STYLE;
    needsDraw = true;
    cancelAnimationFrame(animationFrame);
    scheduleConnectedDraw();
    return state;
  }

  render();
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(() => {
      if (canvas.isConnected && canvas.clientWidth > 0) draw();
    });
    resizeObserver.observe(canvas);
  }
  return {
    element: host,
    render,
    resize: draw,
    destroy() {
      disposed = true;
      cancelAnimationFrame(animationFrame);
      resizeObserver?.disconnect();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

export function mountSlidePrepTray(container, initialState = {}) {
  let state = { stain: "acetocarmine", coverslip: true, bubble: false, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    const stainColors = { acetocarmine: "#a31545", safranin: "#d14b72", methylene: "#356a9a", iodine: "#8b5a2b" };
    state.stain = Object.hasOwn(stainColors, state.stain) ? state.stain : "acetocarmine";
    state.coverslip = state.coverslip !== false;
    state.bubble = state.bubble === true;
    const color = stainColors[state.stain];
    const root = svgRoot("0 0 720 420", `Prepared microscope slide with ${state.stain} stain`);
    root.append(
      instrumentTitle("SLIDE PREP TRAY", null),
      text("CLEAN GLASS - COVERSLIP - CONTROLLED STAINING", 24, 52, { fill: "var(--text-secondary)", "font-size": 20, "font-family": MONO }),
      rect(95, 90, 530, 250, { rx: 18, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 4 }),
      rect(120, 115, 480, 200, { rx: 10, fill: "#d8d2c5", stroke: "#a39b8c" }),
      rect(155, 145, 410, 135, { rx: 5, fill: "rgba(220,240,255,.22)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2, transform: "rotate(-4 360 212)" }),
      rect(180, 165, 360, 95, { rx: 4, fill: color, opacity: state.coverslip ? 0.32 : 0.55, transform: "rotate(-4 360 212)" }),
      ...Array.from({ length: 7 }, (_, index) => rect(200 + index * 45, 180 + (index % 2) * 12, 32, 55, { rx: 12, fill: "none", stroke: color, "stroke-width": 2, opacity: 0.8, transform: "rotate(-4 360 212)" })),
      state.bubble ? circle(480, 195, 18, { fill: "rgba(255,255,255,.25)", stroke: "#fff", "stroke-width": 2 }) : null,
      path("M 120 365 L 600 365", { stroke: "var(--inst-brass)", "stroke-width": 2 }),
      text(`${state.stain.toUpperCase()}  •  ${state.coverslip ? "COVERSLIP PLACED" : "COVERSLIP PENDING"}${state.bubble ? "  •  AIR BUBBLE" : ""}`, 360, 400, { fill: state.bubble ? "var(--accent-fault)" : "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    host.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}

export function mountPotatoOsmometer(container, initialState = {}) {
  let state = { solutionConcentration: 0.4, time: 0, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    state.solutionConcentration = clampNumber(state.solutionConcentration, 0, 2, 0);
    state.time = clampNumber(state.time, 0, 100000, 0);
    const rise = calculateOsmometerRise(state.solutionConcentration, state.time);
    state = { ...state, rise };
    const root = svgRoot("0 0 720 520", `Potato osmometer with solution rise ${rise.toFixed(1)} millimetres`);
    root.append(
      instrumentTitle("POTATO OSMOTOMETER", "SEMI-PERMEABLE POTATO TUBER • OSMOTIC SOLUTION RISE"),
      rect(250, 70, 220, 25, { rx: 8, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
      path("M 275 95 L 275 390 Q 275 450 360 450 Q 445 450 445 390 L 445 95", { fill: "var(--inst-wood)", stroke: "#a27b5c", "stroke-width": 3 }),
      path("M 292 115 L 292 390 Q 292 430 360 430 Q 428 430 428 390 L 428 115 Z", { fill: "rgba(210,232,255,.15)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      rect(296, 350 - rise * 1.5, 128, rise * 1.5 + 75, { fill: "rgba(96,165,250,.55)" }),
      path(`M 296 ${350 - rise * 1.5} Q 360 ${340 - rise * 1.5} 424 ${350 - rise * 1.5}`, { fill: "none", stroke: "#d9f2ff", "stroke-width": 2 }),
      line(250, 350, 470, 350, { stroke: "var(--accent-amber)", "stroke-width": 1, "stroke-dasharray": "4 4" }),
      text("INITIAL LEVEL", 240, 354, { fill: "var(--accent-amber)", "font-size": 11, "font-family": MONO, "text-anchor": "end" }),
      line(470, 350 - rise * 1.5, 510, 350 - rise * 1.5, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      text(`Δh = ${rise.toFixed(1)} mm`, 520, 350 - rise * 1.5, { fill: "var(--accent-primary)", "font-size": 14, "font-family": MONO }),
      text(`t = ${state.time.toFixed(0)} min  •  C = ${state.solutionConcentration.toFixed(2)} mol/L`, 360, 495, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    host.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}
