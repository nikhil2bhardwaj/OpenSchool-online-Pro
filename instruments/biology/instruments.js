import { group, rect, circle, line, path, text, svgRoot, clamp, lerp, instrumentTitle } from "../instrument_utils.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../core/canvas_utils.js";
import { calculateMicroscopeReading, calculateOsmometerRise, clampNumber, finiteNumber } from "../instrument_math.js";

const MONO = "var(--font-mono)";
const MICROSCOPE_CANVAS_STYLE = "position:absolute;left:53%;top:10%;width:44%;height:72%;display:block;border:1px solid var(--border-subtle);border-radius:12px;background:var(--bg-bench)";

function computeMicroscopeScaleBar(state, fovWidthPx = 422, fovHeightPx = 403) {
  const isMitosis = state.specimen === "mitosis";
  const radius = Math.max(24, Math.min(fovWidthPx / 2 - 14, fovHeightPx / 2 - 14));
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
  const specimenLabel = isMitosis
    ? (state.cracked ? "CRACKED" : state.bubble ? "AIR BUBBLE" : state.overstained ? "OVERSTAINED" : "ONION MITOSIS")
    : "ONION EPIDERMIS";
  const focusPct = Number.isFinite(Number(state.focusPercent)) ? Number(state.focusPercent) : Math.round(clampNumber(state.focus, 0, 1, 0.5) * 100);
  const totalMag = Number.isFinite(Number(state.totalMagnification)) ? Number(state.totalMagnification) : Math.round(clampNumber(state.eyepiece, 1, 20, 10) * clampNumber(state.objective, 1, 100, 40));
  return { barMicrons, barLength, specimenLabel, statusText: `FOCUS ${focusPct}% • ${totalMag}× • ${specimenLabel}` };
}

function microscopeSvg(state) {
  const eyepiece = Math.round(clampNumber(state.eyepiece, 1, 20, 10));
  const objective = Math.round(clampNumber(state.objective, 1, 100, 40));
  const stageX = clampNumber(state.stageX, -10, 10, 0);
  const stageY = clampNumber(state.stageY, -10, 10, 0);
  const root = svgRoot("0 0 960 560", `Compound microscope, total magnification ${eyepiece * objective} times`);
  const scopeG = group({ transform: "translate(-12 68) scale(0.72)" });
  root.append(
    instrumentTitle("COMPOUND MICROSCOPE", "OPTICAL ASSEMBLY & EYEPIECE FOV"),
    scopeG
  );
  scopeG.append(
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
  // Attach stage pan handle directly to the brass stage fine-control knob on the arm (no floating pill).
  const knobHandle = document.createElementNS("http://www.w3.org/2000/svg", "g");
  knobHandle.setAttribute("data-interactive-handle", "microscope-stage-knob");
  knobHandle.setAttribute("tabindex", "0");
  knobHandle.setAttribute("role", "slider");
  knobHandle.setAttribute("aria-label", "Microscope field of view pan");
  knobHandle.setAttribute("aria-valuemin", "-10");
  knobHandle.setAttribute("aria-valuemax", "10");
  knobHandle.setAttribute("aria-valuenow", stageX.toFixed(1));
  knobHandle.style.cursor = "grab";
  knobHandle.append(
    circle(235, 305, 14, { fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 2 }),
    circle(235, 305, 5, { fill: "var(--inst-bezel)" })
  );
  scopeG.append(knobHandle);

  // Crisp vector scale bar & status readout inside the 960×560 SVG frame (no Canvas fillText).
  const { barMicrons, barLength, statusText } = computeMicroscopeScaleBar(state);
  const fovCx = 720;
  const barY = 486;
  const barX = fovCx - barLength / 2;
  const plateW = Math.max(96, barLength + 44);
  root.append(
    group({ class: "microscope-scale-readout" }, [
      rect(fovCx - plateW / 2, barY - 21, plateW, 28, { rx: 6, fill: "var(--bg-app)", stroke: "var(--border-subtle)", "stroke-width": 1.2 }),
      line(barX, barY, barX + barLength, barY, { stroke: "var(--text-primary)", "stroke-width": 2 }),
      line(barX, barY - 3, barX, barY + 3, { stroke: "var(--text-primary)", "stroke-width": 2 }),
      line(barX + barLength, barY - 3, barX + barLength, barY + 3, { stroke: "var(--text-primary)", "stroke-width": 2 }),
      text(`${barMicrons} µm`, fovCx, barY - 6, { fill: "var(--text-primary)", "font-size": 12, "font-weight": 600, "font-family": MONO, "text-anchor": "middle" })
    ]),
    group({ class: "microscope-status-readout" }, [
      rect(509, 502, 422, 28, { rx: 8, fill: "var(--bg-bench)", stroke: "var(--border-subtle)", "stroke-width": 1.2 }),
      text(statusText, fovCx, 520, { fill: "var(--text-secondary)", "font-size": 13, "font-family": MONO, "text-anchor": "middle" })
    ])
  );
  return root;
}

function getMitosisPalette(overstained) {
  const face = bioCssVar("--inst-face", "");
  const faceDim = bioCssVar("--inst-face-dim", "");
  const fault = bioCssVar("--accent-fault", "");
  const ink = bioCssVar("--inst-ink", "");
  if (overstained) {
    return {
      bgCenter: fault, bgEdge: ink,
      cyto: fault, cytoAlpha: 0.72,
      wall: ink, wallAlpha: 0.7,
      wallInner: fault, wallInnerAlpha: 0.35,
      nucleus: ink, nucleusAlpha: 0.8,
      nucleolus: ink, nucleolusAlpha: 0.92,
      chrom: ink, chromAlpha: 0.85,
      fiber: fault, fiberAlpha: 0.3,
      pale: fault, paleAlpha: 0.5
    };
  }
  return {
    bgCenter: face, bgEdge: faceDim,
    cyto: fault, cytoAlpha: 0.14,
    wall: fault, wallAlpha: 0.78,
    wallInner: face, wallInnerAlpha: 0.4,
    nucleus: fault, nucleusAlpha: 0.68,
    nucleolus: ink, nucleolusAlpha: 0.88,
    chrom: ink, chromAlpha: 0.82,
    fiber: fault, fiberAlpha: 0.36,
    pale: face, paleAlpha: 0.85
  };
}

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
  const pal = getMitosisPalette(state.overstained);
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
    ctx.globalAlpha = pal.cytoAlpha;
    ctx.fillStyle = pal.cyto;
    ctx.fill();
    ctx.globalAlpha = pal.wallAlpha;
    ctx.strokeStyle = pal.wall;
    ctx.lineWidth = Math.max(1.2, w * 0.05);
    ctx.stroke();
    roundedRectPath(ctx, -w / 2 + w * 0.045, -h / 2 + h * 0.065, w * 0.91, h * 0.87, corner * 0.8);
    ctx.globalAlpha = pal.wallInnerAlpha;
    ctx.strokeStyle = pal.wallInner;
    ctx.lineWidth = Math.max(0.7, w * 0.018);
    ctx.stroke();
    ctx.globalAlpha = 1;
    drawMitoticFigure(ctx, cell.phase, w, h, pal, Number(cell.variant) || 0);
    ctx.restore();
  }
  if (state.bubble) {
    const br = radius * 0.36;
    const bx = cx + radius * 0.26;
    const by = cy - radius * 0.24;
    const face = bioCssVar("--inst-face", "");
    const ink = bioCssVar("--inst-ink", "");
    const primary = bioCssVar("--text-primary", "");
    ctx.save();
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = face;
    ctx.fill();
    ctx.globalAlpha = 0.86;
    ctx.strokeStyle = ink;
    ctx.lineWidth = Math.max(4, radius * 0.05);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(bx, by, br * 0.86, -2.5, -0.7);
    ctx.globalAlpha = 0.72;
    ctx.strokeStyle = primary;
    ctx.lineWidth = Math.max(1.6, radius * 0.02);
    ctx.stroke();
    ctx.restore();
  }
}

function drawCrackLines(ctx, cx, cy, radius) {
  const cracks = [
    [[-0.82, -0.34], [-0.42, -0.2], [-0.18, -0.34], [0.06, -0.02], [0.34, 0.1], [0.52, 0.4]],
    [[-0.5, 0.52], [-0.24, 0.24], [-0.05, 0.16], [0.14, 0.36], [0.3, 0.68]]
  ];
  const shadowCol = bioCssVar("--bg-app", "");
  const glintCol = bioCssVar("--text-primary", "");
  for (const crack of cracks) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 1, 0, Math.PI * 2);
    ctx.clip();
    for (const [offset, color, alpha, width] of [[1.4, shadowCol, 0.6, 2.4], [0, glintCol, 0.92, 1.6]]) {
      ctx.beginPath();
      crack.forEach(([nx, ny], index) => {
        const x = cx + nx * radius + offset;
        const y = cy + ny * radius + offset;
        if (index === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineJoin = "miter";
      ctx.stroke();
    }
    ctx.restore();
  }
}

export function mountCompoundMicroscope(container, initialState = {}) {
  let explicitOverstained = Object.prototype.hasOwnProperty.call(initialState, "overstained");
  let explicitBubble = Object.prototype.hasOwnProperty.call(initialState, "bubble");
  let explicitCracked = Object.prototype.hasOwnProperty.call(initialState, "cracked");
  let state = {
    eyepiece: 10, objective: 40, focus: 0.5, stageX: 0, stageY: 0, specimen: "onion",
    overstained: false, bubble: false, cracked: false, cells: null, fieldRadiusUm: null,
    ...initialState
  };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  const scope = document.createElement("div");
  scope.style.cssText = "position:relative;width:100%;max-width:960px;margin:0 auto;";
  const svgHost = document.createElement("div");
  svgHost.style.cssText = "position:relative;z-index:1;";
  const canvas = document.createElement("canvas");
  canvas.className = "instrument-canvas microscope-canvas";
  canvas.setAttribute("tabindex", "0");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Circular microscope field of view with adjustable focus");
  canvas.style.cssText = MICROSCOPE_CANVAS_STYLE + ";z-index:2;pointer-events:auto;touch-action:none;";
  scope.append(svgHost, canvas);
  host.append(scope);
  container.append(host);

  function positionCanvas() {
    const svgEl = svgHost.firstElementChild;
    const cw = (svgEl && svgEl.clientWidth) || scope.clientWidth || 0;
    const ch = (svgEl && svgEl.clientHeight) || scope.clientHeight || 0;
    if (cw <= 0 || ch <= 0) return;
    const scale = Math.min(cw / 960, ch / 560);
    const ox = (cw - 960 * scale) / 2;
    const oy = (ch - 560 * scale) / 2;
    canvas.style.left = `${ox + 509 * scale}px`;
    canvas.style.top = `${oy + 56 * scale}px`;
    canvas.style.width = `${422 * scale}px`;
    canvas.style.height = `${403 * scale}px`;
  }
  let disposed = false;
  let needsDraw = true;

  const listeners = [];
  function track(target, type, fn, options) {
    target.addEventListener(type, fn, options);
    listeners.push({ target, type, fn, options });
  }

  function drawSpecimen(ctx, width, height, blur) {
    const face = bioCssVar("--inst-face", "");
    const faceDim = bioCssVar("--inst-face-dim", "");
    const fault = bioCssVar("--accent-fault", "");
    const ink = bioCssVar("--inst-ink", "");
    ctx.save();
    ctx.fillStyle = faceDim;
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
        ctx.globalAlpha = Math.min(0.4, 0.22 + blur * 0.06);
        ctx.fillStyle = fault;
        ctx.fill();
        ctx.globalAlpha = wallAlpha * 0.78;
        ctx.strokeStyle = fault;
        ctx.lineWidth = Math.max(0.9, 2.4 - blur * 1.5);
        ctx.stroke();
        ctx.globalAlpha = Math.max(0.1, 0.38 - blur * 0.25);
        ctx.strokeStyle = face;
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(x + w * 0.42, y + h * 0.48, w * 0.22, h * 0.24, -0.08, 0, Math.PI * 2);
        ctx.globalAlpha = Math.max(0.12, 0.32 - blur * 0.2);
        ctx.strokeStyle = fault;
        ctx.lineWidth = 0.8;
        ctx.stroke();
        const nx = x + w * 0.69;
        const ny = y + h * 0.47;
        ctx.beginPath();
        ctx.ellipse(nx, ny, 9.5, 6.8, 0.16, 0, Math.PI * 2);
        ctx.globalAlpha = nucleusAlpha * 0.78;
        ctx.fillStyle = fault;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(nx - 1.5, ny - 1, 2.2, 0, Math.PI * 2);
        ctx.globalAlpha = nucleusAlpha * 0.88;
        ctx.fillStyle = ink;
        ctx.fill();
        ctx.globalAlpha = Math.max(0.08, 0.2 - blur * 0.12);
        ctx.fillStyle = ink;
        for (let dot = 0; dot < 3; dot += 1) {
          const dx = x + 12 + ((row * 11 + col * 7 + dot * 23) % Math.max(8, w - 24));
          const dy = y + 9 + ((row * 5 + col * 13 + dot * 17) % Math.max(8, h - 18));
          ctx.beginPath();
          ctx.arc(dx, dy, 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  function draw() {
    if (disposed) return;
    const width = Math.max(1, canvas.clientWidth || 422);
    const height = Math.max(1, canvas.clientHeight || 403);
    const { ctx } = prepareCanvasFrame(canvas, width, height);
    const blur = Math.abs(clampNumber(state.focus, 0, 1, 0.5) - 0.5) * 2;
    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.max(24, Math.min(width / 2 - 14, height / 2 - 14));
    const bezel = bioCssVar("--inst-bezel", "");
    const bezelLight = bioCssVar("--inst-bezel-light", "");
    const glassStroke = bioCssVar("--inst-glass-stroke", "");
    const accent = bioCssVar("--accent-primary", "");
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
    ctx.fillStyle = bezel;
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
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.globalAlpha = 0.85;
    ctx.strokeStyle = glassStroke;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, radius - 4, 0, Math.PI * 2);
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = bezelLight;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx - 11, cy);
    ctx.lineTo(cx + 11, cy);
    ctx.moveTo(cx, cy - 11);
    ctx.lineTo(cx, cy + 11);
    ctx.stroke();
    ctx.restore();
    needsDraw = false;
  }

  const lifecycle = withCanvasLifecycle(canvas, () => {
    if (!disposed && canvas.isConnected && canvas.clientWidth > 0) draw();
  }, { animate: false });
  const stopResizeObserver = observeCanvasResize(scope, () => {
    if (!disposed && canvas.isConnected && scope.clientWidth > 0) {
      positionCanvas();
      lifecycle.resize();
    }
  });

  // drag-to-pan
  let dragging = false;
  let dragStartX = 0, dragStartY = 0;
  let dragStartStageX = 0, dragStartStageY = 0;

  function applyPan(newX, newY) {
    const snappedX = Math.round(clampNumber(newX, -10, 10) * 2) / 2;
    const snappedY = Math.round(clampNumber(newY, -10, 10) * 2) / 2;
    render({ stageX: snappedX, stageY: snappedY });
  }

  function onPointerDown(e) {
    dragging = true;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragStartStageX = clampNumber(state.stageX, -10, 10, 0);
    dragStartStageY = clampNumber(state.stageY, -10, 10, 0);
    const ct = e.currentTarget;
    try { if (ct && typeof ct.setPointerCapture === "function") ct.setPointerCapture(e.pointerId); } catch (_) {}
  }
  function onPointerMove(e) {
    if (!dragging) return;
    const dx = e.clientX - dragStartX;
    const dy = e.clientY - dragStartY;
    const newX = dragStartStageX + dx / 30;
    const newY = dragStartStageY - dy / 30;
    applyPan(newX, newY);
  }
  function onPointerUp(e) {
    dragging = false;
    const ct = (e && e.currentTarget) ? e.currentTarget : canvas;
    try { if (ct && typeof ct.releasePointerCapture === "function") ct.releasePointerCapture(e.pointerId); } catch (_) {}
  }

  function keyHandler(e) {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA" || e.target.tagName === "BUTTON")) return;
    const coarse = e.shiftKey ? 2 : 0.5;
    let dx = 0, dy = 0;
    if (e.key === "ArrowRight") dx = coarse;
    else if (e.key === "ArrowLeft") dx = -coarse;
    else if (e.key === "ArrowUp") dy = coarse;
    else if (e.key === "ArrowDown") dy = -coarse;
    if (dx !== 0 || dy !== 0) {
      e.preventDefault();
      applyPan(clampNumber(state.stageX + dx, -10, 10), clampNumber(state.stageY + dy, -10, 10));
    }
  }

  track(canvas, "pointerdown", onPointerDown);
  track(canvas, "pointermove", onPointerMove);
  track(canvas, "pointerup", onPointerUp);
  track(canvas, "pointercancel", onPointerUp);
  track(canvas, "keydown", keyHandler);
  track(document, "pointermove", onPointerMove);
  track(document, "pointerup", onPointerUp);

  // also support SVG handle
  // (wired after render creates svg? we'll wire in render via delegation not needed; handle in svg is visual only)
  // Actually wire keyboard via document? no.

  let svgHandleCleanups = [];
  const clearSvgHandleCleanups = () => {
    while (svgHandleCleanups.length) {
      const [target, type, fn] = svgHandleCleanups.pop();
      try { target.removeEventListener(type, fn); } catch (_) {}
    }
  };

  function render(patch = {}) {
    clearSvgHandleCleanups();
    state = { ...state, ...patch };
    const reading = calculateMicroscopeReading(state);
    state = { ...state, ...reading };
    // explicit flag tracking
    if (Object.prototype.hasOwnProperty.call(patch, "overstained")) {
      explicitOverstained = true;
      state.overstained = !!patch.overstained;
    } else if (Object.prototype.hasOwnProperty.call(patch, "stainMinutes")) {
      explicitOverstained = false;
    }
    if (Object.prototype.hasOwnProperty.call(patch, "bubble")) {
      explicitBubble = true;
      state.bubble = !!patch.bubble;
    } else if (Object.prototype.hasOwnProperty.call(patch, "coverslipMode")) {
      explicitBubble = false;
    }
    if (Object.prototype.hasOwnProperty.call(patch, "cracked")) {
      explicitCracked = true;
      state.cracked = !!patch.cracked;
    }
    if (!explicitOverstained) {
      state.overstained = finiteNumber(state.stainMinutes, 4) > 6;
    }
    if (!explicitBubble) {
      state.bubble = state.coverslipMode === "dropped";
    }
    if (!explicitCracked && state.cracked === undefined) {
      state.cracked = false;
    }

    const svg = microscopeSvg(state);
    svgHost.replaceChildren(svg);
    positionCanvas();
    const svgHandle = svg.querySelector("[data-interactive-handle]");
    if (svgHandle) {
      const bindHandle = (type, fn) => {
        svgHandle.addEventListener(type, fn);
        svgHandleCleanups.push([svgHandle, type, fn]);
      };
      bindHandle("pointerdown", onPointerDown);
      bindHandle("pointermove", onPointerMove);
      bindHandle("pointerup", onPointerUp);
      bindHandle("pointercancel", onPointerUp);
      bindHandle("keydown", keyHandler);
    }
    needsDraw = true;
    lifecycle.stop();
    lifecycle.start();
    return state;
  }

  render(initialState && Object.keys(initialState).length ? {} : {});
  // Actually need initial render with state already set. state already includes initialState. Render without patch.
  // Re-render properly:
  // (above render() called with no patch, but state already has initialState merged at init). Good enough.
  // But explicit flags initial: already set. render() without patch won't change explicit flags. Good.

  return {
    element: host,
    render,
    resize: () => lifecycle.resize(),
    destroy() {
      disposed = true;
      clearSvgHandleCleanups();
      for (const { target, type, fn, options } of listeners) {
        try { target.removeEventListener(type, fn, options); } catch (_) {}
      }
      listeners.length = 0;
      stopResizeObserver();
      lifecycle.destroy();
      host.replaceChildren();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

export function mountSlidePrepTray(container, initialState = {}) {
  let state = { stain: "acetocarmine", coverslip: true, bubble: false, ...initialState };
  const host = document.createElement("div");
  const scope = document.createElement("div");
  scope.style.position = "relative";
  const svgHost = document.createElement("div");
  scope.append(svgHost);
  host.append(scope);
  container.append(host);

  const stainColors = { acetocarmine: "#a31545", safranin: "#d14b72", methylene: "#356a9a", iodine: "#8b5a2b" };
  let handleCleanups = [];
  const clearHandleCleanups = () => {
    while (handleCleanups.length) {
      const [target, type, fn] = handleCleanups.pop();
      try { target.removeEventListener(type, fn); } catch (_) {}
    }
  };

  function render(patch = {}) {
    clearHandleCleanups();
    state = { ...state, ...patch };
    state.stain = Object.hasOwn(stainColors, state.stain) ? state.stain : "acetocarmine";
    state.coverslip = state.coverslip !== false;
    state.bubble = state.bubble === true;
    const color = stainColors[state.stain];
    const root = svgRoot("0 0 960 560", `Prepared microscope slide with ${state.stain} stain`);
    const trayG = document.createElementNS("http://www.w3.org/2000/svg", "g");
    trayG.setAttribute("transform", "translate(120, 42)");
    trayG.append(
      rect(95, 90, 530, 250, { rx: 18, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 4 }),
      rect(120, 115, 480, 200, { rx: 10, fill: "#d8d2c5", stroke: "#a39b8c" }),
      rect(155, 145, 410, 135, { rx: 5, fill: "rgba(220,240,255,.22)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2, transform: "rotate(-4 360 212)" }),
      rect(180, 165, 360, 95, { rx: 4, fill: color, opacity: state.coverslip ? 0.32 : 0.55, transform: "rotate(-4 360 212)" }),
      ...Array.from({ length: 7 }, (_, index) => rect(200 + index * 45, 180 + (index % 2) * 12, 32, 55, { rx: 12, fill: "none", stroke: color, "stroke-width": 2, opacity: 0.8, transform: "rotate(-4 360 212)" })),
      state.bubble ? circle(480, 195, 18, { fill: "rgba(255,255,255,.25)", stroke: "#fff", "stroke-width": 2 }) : null,
      path("M 120 365 L 600 365", { stroke: "var(--inst-brass)", "stroke-width": 2 }),
      text(`${state.stain.toUpperCase()}  •  ${state.coverslip ? "COVERSLIP PLACED" : "COVERSLIP PENDING"}${state.bubble ? "  •  AIR BUBBLE" : ""}`, 360, 398, { fill: state.bubble ? "var(--accent-fault)" : "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    // Centered coverslip toggle pill directly below tray caption
    const handleG = document.createElementNS("http://www.w3.org/2000/svg", "g");
    handleG.setAttribute("transform", "translate(480, 492)");
    const handleRect = rect(-86, -16, 172, 32, { rx: 16, fill: state.coverslip ? "var(--inst-brass)" : "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 });
    handleRect.setAttribute("data-interactive-handle", "slide-tray-coverslip");
    handleRect.setAttribute("tabindex", "0");
    handleRect.setAttribute("role", "switch");
    handleRect.setAttribute("aria-label", "Toggle coverslip");
    handleRect.setAttribute("aria-checked", String(state.coverslip));
    handleRect.style.cursor = "pointer";
    handleG.append(handleRect, text(state.coverslip ? "COVERSLIP: PLACED" : "COVERSLIP: OFF", 0, 5, { fill: state.coverslip ? "var(--inst-ink)" : "var(--text-primary)", "font-size": 11, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }));
    root.append(
      instrumentTitle("SLIDE PREP TRAY", "CLEAN GLASS • COVERSLIP • CONTROLLED STAINING"),
      trayG,
      handleG
    );

    // wire toggle
    const toggle = () => render({ coverslip: !state.coverslip });
    const onKey = (e) => {
      if (e.key === " " || e.key === "Enter" || e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault();
        toggle();
      }
    };
    handleRect.addEventListener("click", toggle);
    handleRect.addEventListener("keydown", onKey);
    handleCleanups.push([handleRect, "click", toggle], [handleRect, "keydown", onKey]);

    svgHost.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { clearHandleCleanups(); host.replaceChildren(); host.remove(); }, getState: () => ({ ...state }) };
}

export function mountPotatoOsmometer(container, initialState = {}) {
  let state = { solutionConcentration: 0.4, time: 0, ...initialState };
  const host = document.createElement("div");
  const scope = document.createElement("div");
  const svgHost = document.createElement("div");
  scope.append(svgHost);
  host.append(scope);
  container.append(host);

  let handleCleanups = [];
  const clearHandleCleanups = () => {
    while (handleCleanups.length) {
      const [target, type, fn] = handleCleanups.pop();
      try { target.removeEventListener(type, fn); } catch (_) {}
    }
  };

  function render(patch = {}) {
    clearHandleCleanups();
    state = { ...state, ...patch };
    state.solutionConcentration = clampNumber(state.solutionConcentration, 0, 2, 0);
    state.time = clampNumber(state.time, 0, 100000, 0);
    const rise = calculateOsmometerRise(state.solutionConcentration, state.time);
    state = { ...state, rise };
    const liquidTopY = Math.max(118, 350 - rise * 1.5);
    const liquidH = Math.max(12, 425 - liquidTopY);
    const root = svgRoot("0 0 960 560", `Potato osmometer with solution rise ${rise.toFixed(1)} millimetres`);
    const bodyG = document.createElementNS("http://www.w3.org/2000/svg", "g");
    bodyG.setAttribute("transform", "translate(120, 12)");
    bodyG.append(
      rect(250, 70, 220, 25, { rx: 8, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
      path("M 275 95 L 275 390 Q 275 450 360 450 Q 445 450 445 390 L 445 95", { fill: "var(--inst-wood)", stroke: "#a27b5c", "stroke-width": 3 }),
      path("M 292 115 L 292 390 Q 292 430 360 430 Q 428 430 428 390 L 428 115 Z", { fill: "rgba(210,232,255,.15)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      rect(296, liquidTopY, 128, liquidH, { fill: "rgba(96,165,250,.55)" }),
      path(`M 296 ${liquidTopY} Q 360 ${liquidTopY - 10} 424 ${liquidTopY}`, { fill: "none", stroke: "#d9f2ff", "stroke-width": 2 }),
      line(250, 350, 470, 350, { stroke: "var(--accent-amber)", "stroke-width": 1, "stroke-dasharray": "4 4" }),
      text("INITIAL LEVEL", 240, 354, { fill: "var(--accent-amber)", "font-size": 11, "font-family": MONO, "text-anchor": "end" }),
      line(470, liquidTopY, 510, liquidTopY, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      text(`Δh = ${rise.toFixed(1)} mm`, 520, liquidTopY + 4, { fill: "var(--accent-primary)", "font-size": 14, "font-family": MONO })
    );
    // Centered horizontal elapsed-time scrubber slider beneath osmometer
    const trackX1 = 350;
    const trackX2 = 610;
    const trackY = 516;
    const thumbX = trackX1 + (clampNumber(state.time, 0, 120, 0) / 120) * (trackX2 - trackX1);
    const handleG = document.createElementNS("http://www.w3.org/2000/svg", "g");
    handleG.append(
      text("ELAPSED TIME", trackX1 - 14, trackY + 4, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "end" }),
      rect(trackX1, trackY - 4, trackX2 - trackX1, 8, { rx: 4, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      line(trackX1, trackY, thumbX, trackY, { stroke: "var(--accent-primary)", "stroke-width": 4, "stroke-linecap": "round" }),
      text(`${state.time.toFixed(0)} min • C = ${state.solutionConcentration.toFixed(2)} mol/L`, trackX2 + 14, trackY + 4, { fill: "var(--accent-primary)", "font-size": 12, "font-family": MONO })
    );
    const handleRect = circle(thumbX, trackY, 11, { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 });
    handleRect.setAttribute("data-interactive-handle", "osmometer-time");
    handleRect.setAttribute("tabindex", "0");
    handleRect.setAttribute("role", "slider");
    handleRect.setAttribute("aria-label", "Osmometer time");
    handleRect.setAttribute("aria-valuemin", "0");
    handleRect.setAttribute("aria-valuemax", "120");
    handleRect.setAttribute("aria-valuenow", String(state.time));
    handleRect.style.cursor = "ew-resize";
    handleG.append(handleRect);
    root.append(
      instrumentTitle("POTATO OSMOTOMETER", "SEMI-PERMEABLE POTATO TUBER • OSMOTIC SOLUTION RISE"),
      bodyG,
      handleG
    );

    const adjustTime = (delta) => {
      const next = clampNumber(state.time + delta, 0, 120, 0);
      render({ time: next });
    };
    const onClick = () => adjustTime(1);
    const onKey = (e) => {
      const coarse = e.shiftKey ? 10 : 1;
      if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault(); adjustTime(coarse); }
      else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault(); adjustTime(-coarse); }
    };
    // drag
    let dragging = false;
    let startX = 0, startTime = 0;
    const onDown = (e) => {
      dragging = true;
      startX = e.clientX;
      startTime = state.time;
      try { handleRect.setPointerCapture(e.pointerId); } catch (_) {}
    };
    const onMove = (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const next = clampNumber(startTime + Math.round(dx / 10), 0, 120, 0);
      render({ time: next });
    };
    const onUp = (e) => { dragging = false; try { handleRect.releasePointerCapture(e.pointerId); } catch (_) {} };
    const bindHandle = (type, fn) => {
      handleRect.addEventListener(type, fn);
      handleCleanups.push([handleRect, type, fn]);
    };
    bindHandle("click", onClick);
    bindHandle("keydown", onKey);
    bindHandle("pointerdown", onDown);
    bindHandle("pointermove", onMove);
    bindHandle("pointerup", onUp);
    bindHandle("pointercancel", onUp);

    svgHost.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { clearHandleCleanups(); host.replaceChildren(); host.remove(); }, getState: () => ({ ...state }) };
}

// =========================================================================
// S3-08: Missing Biology Instruments (5)
// =========================================================================

function bioCssVar(name, fallback = "") {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback;
  } catch {
    return fallback;
  }
}

function bioSvgPoint(svg, clientX, clientY) {
  if (!svg || typeof svg.getBoundingClientRect !== "function") return null;
  const b = svg.getBoundingClientRect();
  if (!b || !b.width || !b.height) return null;
  return { x: ((clientX - b.left) / b.width) * 960, y: ((clientY - b.top) / b.height) * 560 };
}

function bioListenerBag() {
  const entries = [];
  return {
    on(target, type, fn, opts) {
      if (!target || typeof target.addEventListener !== "function") return;
      target.addEventListener(type, fn, opts);
      entries.push([target, type, fn, opts]);
    },
    clear() {
      while (entries.length) {
        const [t, ty, fn, opts] = entries.pop();
        if (t && typeof t.removeEventListener === "function") t.removeEventListener(ty, fn, opts);
      }
    }
  };
}

function bioDragController() {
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
    try { captureEl?.releasePointerCapture?.(e?.pointerId); } catch { /* ignore */ }
  };
  return {
    start({ handle, getSvg, onDrag, event }) {
      stop();
      const startPt = bioSvgPoint(getSvg(), event.clientX, event.clientY);
      const target = doc && typeof doc.addEventListener === "function" ? doc : handle;
      const onMove = (e) => {
        if (!active) return;
        const pt = bioSvgPoint(getSvg(), e.clientX, e.clientY);
        if (pt && active.onDrag) active.onDrag(pt, e);
      };
      const onEnd = (e) => stop(e);
      active = { target, onMove, onEnd, onDrag, captureEl: event.currentTarget || handle };
      if (target && typeof target.addEventListener === "function") {
        target.addEventListener("pointermove", onMove);
        target.addEventListener("pointerup", onEnd);
        target.addEventListener("pointercancel", onEnd);
      }
      try { active.captureEl?.setPointerCapture?.(event?.pointerId); } catch { /* ignore */ }
      if (startPt && onDrag) onDrag(startPt, event);
    },
    destroy: stop
  };
}

function bindBioSlider(bag, drag, handle, getSvg, { onDrag, onKeyStep, step = 1, coarseStep = step * 5 }) {
  if (!handle) return;
  bag.on(handle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault?.();
    drag.start({ handle, getSvg, onDrag, event: e });
  });
  bag.on(handle, "keydown", (e) => {
    if (!onKeyStep) return;
    const amt = e.shiftKey ? coarseStep : step;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") { e.preventDefault?.(); onKeyStep(amt); }
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") { e.preventDefault?.(); onKeyStep(-amt); }
  });
}

export function mountGanongPotometer(container, initialState = {}) {
  let state = { lightIntensity: 0.65, humidityPct: 45, timeMin: 10, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  host.style.cssText = "position:relative;width:100%;max-width:960px;margin:0 auto;";
  const svgLayer = document.createElement("div");
  svgLayer.style.cssText = "position:relative;z-index:1;";
  const canvas = document.createElement("canvas");
  canvas.className = "instrument-canvas potometer-canvas";
  canvas.setAttribute("aria-label", "Ganong potometer air bubble movement");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  host.append(svgLayer, canvas);
  container.append(host);

  const bag = bioListenerBag();
  const drag = bioDragController();
  let currentSvg = null;
  let disposed = false;

  const computeRate = () => {
    const light = clampNumber(state.lightIntensity, 0, 1, 0.65);
    const hum = clampNumber(state.humidityPct, 10, 95, 45);
    return Math.max(0.2, 0.6 + light * 5.2 * (1 - hum / 120));
  };

  const drawCanvas = (target = canvas, rawW, rawH, elapsedMs = 0) => {
    if (disposed) return;
    const cssW = Math.max(120, rawW || target.clientWidth || 960);
    const cssH = Math.max(70, rawH || target.clientHeight || 560);
    const { ctx } = prepareCanvasFrame(target, cssW, cssH);
    ctx.clearRect(0, 0, cssW, cssH);
    const scale = Math.min(cssW / 960, cssH / 560);
    const offX = (cssW - 960 * scale) / 2;
    const offY = (cssH - 560 * scale) / 2;
    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.rect(306, 304, 412, 14);
    ctx.clip();
    const rate = computeRate();
    const travel = ((state.timeMin * rate * 1.4) + ((elapsedMs || 0) / 1000) * rate * 1.8) % 340;
    const bubbleX = 686 - travel;
    const accent = bioCssVar("--accent-primary", "");
    const face = bioCssVar("--inst-face", "");
    // Water shimmer inside capillary
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.25;
    ctx.fillRect(306, 304, 412, 14);
    // Air bubble
    ctx.globalAlpha = 0.92;
    ctx.fillStyle = face;
    ctx.beginPath();
    ctx.ellipse(bubbleX, 311, 10, 5.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  };

  const lifecycle = withCanvasLifecycle(canvas, (t, w, h, e) => drawCanvas(t, w, h, e), { animate: true });
  const stopRO = observeCanvasResize(canvas, () => { if (!disposed) lifecycle.resize(); });

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.lightIntensity = clampNumber(state.lightIntensity, 0, 1, 0.65);
    state.humidityPct = clampNumber(state.humidityPct, 10, 95, 45);
    state.timeMin = clampNumber(state.timeMin, 0, 60, 10);
    const rate = computeRate();
    state = { ...state, rateMmMin: rate };

    const trackX1 = 310, trackX2 = 650, trackY = 474;
    const knobX = lerp(trackX1, trackX2, state.lightIntensity);
    const handleG = group({
      "data-interactive-handle": "potometer-light",
      tabindex: "0", role: "slider", "aria-label": "Light intensity",
      "aria-valuemin": "0", "aria-valuemax": "100", "aria-valuenow": String(Math.round(state.lightIntensity * 100)),
      style: "cursor: ew-resize;"
    }, [
      rect(trackX1, trackY - 4, trackX2 - trackX1, 8, { rx: 4, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      line(trackX1, trackY, knobX, trackY, { stroke: "var(--accent-amber)", "stroke-width": 4, "stroke-linecap": "round" }),
      circle(knobX, trackY, 11, { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 })
    ]);

    const setLight = (v) => {
      const clamped = Math.round(clampNumber(v, 0, 1, 0.65) * 20) / 20;
      if (Math.abs(clamped - state.lightIntensity) < 1e-9) return;
      render({ lightIntensity: clamped });
    };
    bindBioSlider(bag, drag, handleG, () => currentSvg, {
      step: 0.05, coarseStep: 0.1,
      onDrag(pt) { setLight((pt.x - trackX1) / (trackX2 - trackX1)); },
      onKeyStep(d) { setLight(state.lightIntensity + d); }
    });

    const ticks = Array.from({ length: 11 }, (_, i) => {
      const tx = 318 + i * 35;
      return group({}, [
        line(tx, 326, tx, 338, { stroke: "var(--text-secondary)", "stroke-width": 1.3 }),
        text(String(i), tx, 354, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "middle" })
      ]);
    });

    const root = svgRoot("0 0 960 560", `Ganong potometer rate ${rate.toFixed(2)} mm/min`);
    currentSvg = root;
    root.append(
      instrumentTitle("GANONG POTOMETER", "TRANSPIRATION RATE • AIR BUBBLE CAPILLARY"),
      rect(65, 66, 830, 50, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(`Rate = ${rate.toFixed(2)} mm/min   •   Light = ${Math.round(state.lightIntensity * 100)}%   •   Humidity = ${Math.round(state.humidityPct)}%`, 480, 96, {
        fill: "var(--accent-primary)", "font-size": 14, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      // Wooden support base & cradles
      rect(140, 412, 680, 26, { rx: 8, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      rect(246, 326, 16, 86, { rx: 3, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 1.5 }),
      rect(504, 320, 12, 92, { rx: 3, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 1.5 }),
      // Leafy twig at left
      rect(220, 250, 14, 72, { rx: 4, fill: "#6b4f35" }),
      path("M 227 254 Q 178 214 198 184 Q 232 204 227 254 Z", { fill: "#22c55e", opacity: 0.85 }),
      path("M 227 250 Q 272 204 256 176 Q 222 198 227 250 Z", { fill: "#16a34a", opacity: 0.9 }),
      path("M 227 228 Q 204 182 227 154 Q 250 182 227 228 Z", { fill: "#4ade80", opacity: 0.88 }),
      // Stoppered glass reservoir bulb + horizontal capillary + bent dip tip
      rect(200, 300, 106, 26, { rx: 10, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2.4 }),
      rect(304, 302, 416, 18, { rx: 4, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      path("M 718 311 L 758 311 L 758 378", { fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": 10, "stroke-linecap": "round", "stroke-linejoin": "round" }),
      path("M 718 311 L 758 311 L 758 378", { fill: "none", stroke: "#38bdf8", "stroke-width": 4, opacity: 0.55, "stroke-linecap": "round", "stroke-linejoin": "round" }),
      // Water beaker at right
      rect(718, 286, 86, 126, { rx: 8, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2.4 }),
      rect(722, 326, 78, 82, { rx: 4, fill: "#38bdf8", opacity: 0.35 }),
      // Overhead water reservoir funnel
      rect(448, 210, 44, 62, { rx: 10, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      line(470, 272, 470, 302, { stroke: "var(--inst-glass-stroke)", "stroke-width": 6 }),
      ...ticks,
      text("cm", 696, 354, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "middle" }),
      text("LIGHT", trackX1 - 14, trackY + 4, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "end" }),
      text(`${Math.round(state.lightIntensity * 100)}%`, trackX2 + 14, trackY + 4, { fill: "var(--accent-amber)", "font-size": 12, "font-family": MONO }),
      handleG,
      text("Drag light slider or use ←/→ to change transpiration rate", 480, 520, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    svgLayer.replaceChildren(root);
    lifecycle.resize();
    drawCanvas(canvas);
    return { ...state };
  }

  render();
  lifecycle.start();
  return {
    element: host, render, resize: () => lifecycle.resize(),
    destroy() { disposed = true; drag.destroy(); bag.clear(); stopRO(); lifecycle.destroy(); host.remove(); },
    getState: () => ({ ...state })
  };
}

export function mountRespirometer(container, initialState = {}) {
  let state = { timeMin: 25, kohPresent: true, germinating: true, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  host.style.cssText = "position:relative;width:100%;max-width:960px;margin:0 auto;";
  const svgLayer = document.createElement("div");
  svgLayer.style.cssText = "position:relative;z-index:1;";
  const canvas = document.createElement("canvas");
  canvas.className = "instrument-canvas respirometer-canvas";
  canvas.setAttribute("aria-label", "Respirometer water level rise showing CO2 absorption");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  host.append(svgLayer, canvas);
  container.append(host);

  const bag = bioListenerBag();
  const drag = bioDragController();
  let currentSvg = null;
  let disposed = false;

  const waterRisePx = () => (state.kohPresent && state.germinating ? clamp(state.timeMin * 2.0, 0, 110) : 0);

  const drawCanvas = (target = canvas, rawW, rawH) => {
    if (disposed) return;
    const cssW = Math.max(120, rawW || target.clientWidth || 960);
    const cssH = Math.max(70, rawH || target.clientHeight || 560);
    const { ctx } = prepareCanvasFrame(target, cssW, cssH);
    ctx.clearRect(0, 0, cssW, cssH);
    const scale = Math.min(cssW / 960, cssH / 560);
    const offX = (cssW - 960 * scale) / 2;
    const offY = (cssH - 560 * scale) / 2;
    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.rect(622, 180, 10, 194);
    ctx.clip();
    const rise = waterRisePx();
    const col = bioCssVar("--accent-primary", "");
    ctx.fillStyle = col;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(622, 344 - rise, 10, rise + 28);
    ctx.restore();
  };

  const lifecycle = withCanvasLifecycle(canvas, (t, w, h) => drawCanvas(t, w, h), { animate: false });
  const stopRO = observeCanvasResize(canvas, () => { if (!disposed) lifecycle.resize(); });

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.timeMin = clampNumber(state.timeMin, 0, 60, 25);
    state.kohPresent = state.kohPresent !== false;
    state.germinating = state.germinating !== false;
    const rise = waterRisePx();
    const deltaMm = rise * 0.4;
    state = { ...state, waterRiseMm: deltaMm };

    const trackX1 = 310, trackX2 = 650, trackY = 474;
    const knobX = lerp(trackX1, trackX2, state.timeMin / 60);
    const handleG = group({
      "data-interactive-handle": "respirometer-time",
      tabindex: "0", role: "slider", "aria-label": "Respiration elapsed time",
      "aria-valuemin": "0", "aria-valuemax": "60", "aria-valuenow": String(Math.round(state.timeMin)),
      style: "cursor: ew-resize;"
    }, [
      rect(trackX1, trackY - 4, trackX2 - trackX1, 8, { rx: 4, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      line(trackX1, trackY, knobX, trackY, { stroke: "var(--accent-primary)", "stroke-width": 4, "stroke-linecap": "round" }),
      circle(knobX, trackY, 11, { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 })
    ]);

    const setTime = (v) => {
      const clamped = Math.round(clampNumber(v, 0, 60, 25));
      if (clamped === state.timeMin) return;
      render({ timeMin: clamped });
    };
    bindBioSlider(bag, drag, handleG, () => currentSvg, {
      step: 1, coarseStep: 5,
      onDrag(pt) { setTime(((pt.x - trackX1) / (trackX2 - trackX1)) * 60); },
      onKeyStep(d) { setTime(state.timeMin + d); }
    });

    const seeds = Array.from({ length: 7 }, (_, i) => circle(266 + (i % 4) * 26 + (i > 3 ? 12 : 0), 382 - Math.floor(i / 4) * 14, 7, { fill: "#d97706", stroke: "#78350f", "stroke-width": 1.2 }));

    const root = svgRoot("0 0 960 560", `Respirometer CO2 absorption water rise ${deltaMm.toFixed(1)} mm`);
    currentSvg = root;
    root.append(
      instrumentTitle("RESPIROMETER (CO₂ RELEASE)", "GERMINATING SEEDS • KOH ABSORPTION"),
      rect(65, 66, 830, 50, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(`t = ${Math.round(state.timeMin)} min   •   Water rise Δh = ${deltaMm.toFixed(1)} mm   •   ${state.kohPresent ? "KOH ABSORBING CO₂" : "NO KOH"}`, 480, 96, {
        fill: state.kohPresent ? "var(--accent-primary)" : "var(--accent-amber)", "font-size": 14, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      // Conical flask
      path("M 286 196 L 286 266 L 222 396 Q 214 410 238 410 L 390 410 Q 414 410 406 396 L 342 266 L 342 196 Z", { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
      rect(278, 184, 72, 18, { rx: 4, fill: "var(--inst-wood)", stroke: "#9a7355" }),
      // Germinating seeds
      ...(state.germinating ? seeds : []),
      // Hanging KOH ignition tube
      state.kohPresent ? group({}, [
        line(314, 202, 314, 248, { stroke: "var(--text-secondary)", "stroke-width": 1.2 }),
        rect(300, 248, 28, 56, { rx: 6, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 1.8 }),
        rect(303, 272, 22, 28, { rx: 4, fill: "#e2e8f0", opacity: 0.78 }),
        text("KOH", 314, 322, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "middle" })
      ]) : null,
      // Bent delivery tube into water beaker
      path("M 314 184 L 314 148 L 627 148 L 627 374", { fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": 12, "stroke-linecap": "round", "stroke-linejoin": "round" }),
      rect(570, 314, 126, 98, { rx: 8, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2.4 }),
      rect(574, 344, 118, 64, { rx: 4, fill: "#38bdf8", opacity: 0.3 }),
      line(642, 344 - rise, 668, 344 - rise, { stroke: "var(--accent-primary)", "stroke-width": 1.8 }),
      text(`Δh = ${deltaMm.toFixed(1)} mm`, 676, 348 - rise, { fill: "var(--accent-primary)", "font-size": 12, "font-family": MONO }),
      text("TIME", trackX1 - 14, trackY + 4, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "end" }),
      text(`${Math.round(state.timeMin)} min`, trackX2 + 14, trackY + 4, { fill: "var(--accent-primary)", "font-size": 12, "font-family": MONO }),
      handleG,
      text("Drag time slider or use ←/→ to observe CO₂ absorption", 480, 520, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    svgLayer.replaceChildren(root);
    lifecycle.resize();
    drawCanvas(canvas);
    return { ...state };
  }

  render();
  lifecycle.start();
  return {
    element: host, render, resize: () => lifecycle.resize(),
    destroy() { disposed = true; drag.destroy(); bag.clear(); stopRO(); lifecycle.destroy(); host.remove(); },
    getState: () => ({ ...state })
  };
}

export function mountPetriDish(container, initialState = {}) {
  let state = { mode: "pollen", elapsedMin: 30, count: 8, ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = bioListenerBag();
  const drag = bioDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.mode = state.mode === "colonies" ? "colonies" : "pollen";
    state.elapsedMin = clampNumber(state.elapsedMin, 0, 90, 30);
    state.count = clampNumber(Math.round(finiteNumber(state.count, 8)), 1, 16, 8);
    const growth = state.elapsedMin / 90;

    const nodes = [];
    for (let i = 0; i < state.count; i += 1) {
      const ang = (i * 2.39996);
      const rad = 18 + Math.sqrt((i + 1) / state.count) * 70;
      const px = 480 + Math.cos(ang) * rad;
      const py = 282 + Math.sin(ang) * rad;
      if (state.mode === "pollen") {
        const tubeLen = growth * 36;
        nodes.push(group({}, [
          circle(px, py, 9, { fill: "#eab308", stroke: "#854d0e", "stroke-width": 1.6 }),
          tubeLen > 2 ? path(`M ${px + 7} ${py} Q ${px + 7 + tubeLen * 0.5} ${py - 10} ${px + 7 + tubeLen} ${py + 6}`, { fill: "none", stroke: "#fef08a", "stroke-width": 3, "stroke-linecap": "round" }) : null
        ]));
      } else {
        nodes.push(circle(px, py, 6 + growth * 14, { fill: i % 2 ? "#4ade80" : "#fde047", opacity: 0.85, stroke: "var(--inst-bezel)", "stroke-width": 1.2 }));
      }
    }

    const trackX1 = 310, trackX2 = 650, trackY = 474;
    const knobX = lerp(trackX1, trackX2, growth);
    const handleG = group({
      "data-interactive-handle": "petri-time",
      tabindex: "0", role: "slider", "aria-label": "Culture incubation time",
      "aria-valuemin": "0", "aria-valuemax": "90", "aria-valuenow": String(Math.round(state.elapsedMin)),
      style: "cursor: ew-resize;"
    }, [
      rect(trackX1, trackY - 4, trackX2 - trackX1, 8, { rx: 4, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      line(trackX1, trackY, knobX, trackY, { stroke: "var(--accent-success)", "stroke-width": 4, "stroke-linecap": "round" }),
      circle(knobX, trackY, 11, { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 })
    ]);

    const setTime = (v) => {
      const next = Math.round(clampNumber(v, 0, 90, 30));
      if (next === state.elapsedMin) return;
      render({ elapsedMin: next });
    };
    bindBioSlider(bag, drag, handleG, () => currentSvg, {
      step: 5, coarseStep: 15,
      onDrag(pt) { setTime(((pt.x - trackX1) / (trackX2 - trackX1)) * 90); },
      onKeyStep(d) { setTime(state.elapsedMin + d); }
    });

    const root = svgRoot("0 0 960 560", `Petri dish ${state.mode} mode at ${state.elapsedMin} minutes`);
    currentSvg = root;
    root.append(
      instrumentTitle("PETRI DISH", state.mode === "pollen" ? "POLLEN GERMINATION • SUCROSE + BORIC ACID" : "CULTURE PLATE • COLONY GROWTH"),
      rect(65, 66, 830, 50, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(`Mode: ${state.mode.toUpperCase()}   •   t = ${Math.round(state.elapsedMin)} min   •   Specimens = ${state.count}`, 480, 96, {
        fill: "var(--accent-success)", "font-size": 14, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      circle(480, 282, 146, { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 5 }),
      circle(480, 282, 134, { fill: state.mode === "pollen" ? "#334155" : "#1e293b", opacity: 0.72 }),
      ...nodes,
      text("TIME", trackX1 - 14, trackY + 4, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "end" }),
      text(`${Math.round(state.elapsedMin)} min`, trackX2 + 14, trackY + 4, { fill: "var(--accent-success)", "font-size": 12, "font-family": MONO }),
      handleG,
      text("Drag time slider or use ←/→ to incubate culture", 480, 520, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    host.replaceChildren(root);
    return { ...state };
  }

  render();
  return { element: host, render, resize() {}, destroy() { drag.destroy(); bag.clear(); host.remove(); }, getState: () => ({ ...state }) };
}

export function mountTestTubeBioAssay(container, initialState = {}) {
  let state = {
    starchPositive: true,
    sugarPositive: true,
    proteinPositive: false,
    fatPositive: true,
    ...initialState
  };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  container.append(host);
  const bag = bioListenerBag();

  const assays = [
    { key: "starchPositive", name: "Starch", reagent: "Iodine", posColor: "#1e1b4b", negColor: "#ca8a04", posLabel: "BLUE-BLACK (+)", negLabel: "AMBER (−)" },
    { key: "sugarPositive", name: "Reducing Sugar", reagent: "Benedict", posColor: "#dc2626", negColor: "#0284c7", posLabel: "BRICK RED (+)", negLabel: "BLUE (−)" },
    { key: "proteinPositive", name: "Protein", reagent: "Biuret", posColor: "#7e22ce", negColor: "#38bdf8", posLabel: "VIOLET (+)", negLabel: "LIGHT BLUE (−)" },
    { key: "fatPositive", name: "Fat / Lipid", reagent: "Sudan III", posColor: "#ea580c", negColor: "#cbd5e1", posLabel: "RED-ORANGE (+)", negLabel: "CLEAR (−)" }
  ];

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    const root = svgRoot("0 0 960 560", "Biochemical food tests: starch, sugar, protein, fat");

    const tubes = assays.map((a, idx) => {
      const tx = 210 + idx * 180;
      const isPos = Boolean(state[a.key]);
      const col = isPos ? a.posColor : a.negColor;
      const tubeG = group({
        "data-interactive-handle": idx === 0 ? "bioassay-positive" : `bioassay-toggle-${idx}`,
        tabindex: "0", role: "switch", "aria-label": `Toggle ${a.name} test result`,
        "aria-checked": String(isPos), style: "cursor: pointer;"
      }, [
        path(`M ${tx - 30} 150 L ${tx - 30} 366 A 30 30 0 0 0 ${tx + 30} 366 L ${tx + 30} 150`, { fill: "var(--inst-glass-fill)", stroke: isPos ? "var(--accent-primary)" : "var(--inst-glass-stroke)", "stroke-width": isPos ? 3.2 : 2.6 }),
        path(`M ${tx - 26} 276 L ${tx - 26} 366 A 26 26 0 0 0 ${tx + 26} 366 L ${tx + 26} 276 Z`, { fill: col, opacity: 0.9 }),
        rect(tx - 36, 138, 72, 16, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)" }),
        text(a.name, tx, 434, { fill: "var(--text-primary)", "font-size": 13, "font-weight": 600, "text-anchor": "middle" }),
        text(a.reagent, tx, 454, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
        text(isPos ? a.posLabel : a.negLabel, tx, 480, { fill: isPos ? "var(--accent-success)" : "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" })
      ]);
      const toggle = () => render({ [a.key]: !state[a.key] });
      bag.on(tubeG, "click", toggle);
      bag.on(tubeG, "keydown", (e) => {
        if (e.key === " " || e.key === "Enter" || e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowRight" || e.key === "ArrowLeft") {
          e.preventDefault?.(); toggle();
        }
      });
      return tubeG;
    });

    root.append(
      instrumentTitle("BIOCHEMICAL FOOD TESTS", "BIOMOLECULES • STARCH • SUGAR • PROTEIN • FAT"),
      rect(65, 66, 830, 50, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text("Click or press Space on any tube to toggle positive (+) vs negative (−) reaction", 480, 96, {
        fill: "var(--accent-primary)", "font-size": 13, "font-family": MONO, "text-anchor": "middle"
      }),
      // Wooden rack shelves
      rect(130, 326, 700, 18, { rx: 6, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      rect(130, 396, 700, 20, { rx: 6, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      ...tubes,
      text("NCERT Class 11 Biomolecules • Colorimetric qualitative assays", 480, 524, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );
    host.replaceChildren(root);
    return { ...state };
  }

  render();
  return { element: host, render, resize() {}, destroy() { bag.clear(); host.remove(); }, getState: () => ({ ...state }) };
}

export function mountPunnettSimCanvas(container, initialState = {}) {
  let state = { mode: "dihybrid", ...initialState };
  const host = document.createElement("div");
  host.className = "instrument-mount";
  host.style.cssText = "position:relative;width:100%;max-width:960px;margin:0 auto;";
  const svgLayer = document.createElement("div");
  svgLayer.style.cssText = "position:relative;z-index:1;";
  const canvas = document.createElement("canvas");
  canvas.className = "instrument-canvas punnett-canvas";
  canvas.setAttribute("aria-label", "Mendelian Punnett square grid and ratio chart");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  host.append(svgLayer, canvas);
  container.append(host);

  const bag = bioListenerBag();
  let disposed = false;

  const getData = () => {
    const colSuccess = bioCssVar("--accent-success", "");
    const colAmber = bioCssVar("--accent-amber", "");
    const colPrimary = bioCssVar("--accent-primary", "");
    const colFault = bioCssVar("--accent-fault", "");
    if (state.mode === "monohybrid") {
      return {
        gametes: ["A", "a"],
        ratioText: "Phenotype 3 : 1   •   Genotype 1 AA : 2 Aa : 1 aa",
        counts: [{ label: "A_ (Dom)", n: 3, color: colSuccess }, { label: "aa (Rec)", n: 1, color: colAmber }],
        cellColor: (g) => (g.includes("A") ? colSuccess : colAmber)
      };
    }
    return {
      gametes: ["AB", "Ab", "aB", "ab"],
      ratioText: "Phenotype 9 : 3 : 3 : 1   (Dihybrid AaBb × AaBb)",
      counts: [
        { label: "A_B_ (RY)", n: 9, color: colSuccess },
        { label: "A_bb (RG)", n: 3, color: colPrimary },
        { label: "aaB_ (WY)", n: 3, color: colAmber },
        { label: "aabb (WG)", n: 1, color: colFault }
      ],
      cellColor: (g) => {
        const A = g.includes("A"), B = g.includes("B");
        if (A && B) return colSuccess;
        if (A && !B) return colPrimary;
        if (!A && B) return colAmber;
        return colFault;
      }
    };
  };

  const combine = (g1, g2) => {
    if (g1.length === 1) return [g1, g2].sort().join("");
    const pairA = [g1[0], g2[0]].sort().join("");
    const pairB = [g1[1], g2[1]].sort().join("");
    return pairA + pairB;
  };

  const drawCanvas = (target = canvas, rawW, rawH) => {
    if (disposed) return;
    const cssW = Math.max(120, rawW || target.clientWidth || 960);
    const cssH = Math.max(70, rawH || target.clientHeight || 560);
    const { ctx } = prepareCanvasFrame(target, cssW, cssH);
    ctx.clearRect(0, 0, cssW, cssH);
    const scale = Math.min(cssW / 960, cssH / 560);
    const offX = (cssW - 960 * scale) / 2;
    const offY = (cssH - 560 * scale) / 2;
    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    const d = getData();
    const n = d.gametes.length;
    const cell = n === 2 ? 120 : 64;
    const gx = 160;
    const gy = 178;
    ctx.beginPath();
    ctx.rect(0, 0, 960, 560);
    ctx.clip();
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        const geno = combine(d.gametes[r], d.gametes[c]);
        ctx.fillStyle = d.cellColor(geno);
        ctx.globalAlpha = 0.28;
        ctx.fillRect(gx + c * cell + 2, gy + r * cell + 2, cell - 4, cell - 4);
      }
    }
    // Distribution bar chart right side
    const total = d.counts.reduce((s, x) => s + x.n, 0);
    d.counts.forEach((item, i) => {
      const by = 216 + i * 54;
      const bw = (item.n / total) * 260;
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = item.color;
      ctx.fillRect(540, by, bw, 26);
    });
    ctx.restore();
  };

  const lifecycle = withCanvasLifecycle(canvas, (t, w, h) => drawCanvas(t, w, h), { animate: false });
  const stopRO = observeCanvasResize(canvas, () => { if (!disposed) lifecycle.resize(); });

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.mode = state.mode === "monohybrid" ? "monohybrid" : "dihybrid";
    const d = getData();
    const n = d.gametes.length;
    const cell = n === 2 ? 120 : 64;
    const gx = 160;
    const gy = 178;

    const labels = [];
    for (let i = 0; i < n; i += 1) {
      labels.push(text(d.gametes[i], gx + i * cell + cell / 2, gy - 14, { fill: "var(--accent-primary)", "font-size": 14, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }));
      labels.push(text(d.gametes[i], gx - 20, gy + i * cell + cell / 2 + 5, { fill: "var(--accent-amber)", "font-size": 14, "font-weight": 700, "font-family": MONO, "text-anchor": "end" }));
    }
    const cells = [];
    for (let r = 0; r < n; r += 1) {
      for (let c = 0; c < n; c += 1) {
        const geno = combine(d.gametes[r], d.gametes[c]);
        cells.push(rect(gx + c * cell, gy + r * cell, cell, cell, { fill: "none", stroke: "var(--border-strong)", "stroke-width": 1.6 }));
        cells.push(text(geno, gx + c * cell + cell / 2, gy + r * cell + cell / 2 + 5, { fill: "var(--text-primary)", "font-size": n === 2 ? 20 : 13, "font-weight": 600, "font-family": MONO, "text-anchor": "middle" }));
      }
    }
    const barLabels = d.counts.map((item, i) => group({}, [
      text(`${item.label}  (${item.n}/${n * n})`, 540, 208 + i * 54, { fill: "var(--text-primary)", "font-size": 12, "font-family": MONO })
    ]));

    const modeBtn = group({
      "data-interactive-handle": "punnett-mode",
      tabindex: "0", role: "switch", "aria-label": "Toggle monohybrid or dihybrid cross",
      "aria-checked": String(state.mode === "dihybrid"), style: "cursor: pointer;"
    }, [
      rect(370, 480, 220, 36, { rx: 18, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      text(state.mode === "dihybrid" ? "MODE: DIHYBRID (9:3:3:1)" : "MODE: MONOHYBRID (3:1)", 480, 503, {
        fill: "var(--inst-ink)", "font-size": 12, "font-weight": 700, "font-family": MONO, "text-anchor": "middle"
      })
    ]);
    const toggleMode = () => render({ mode: state.mode === "dihybrid" ? "monohybrid" : "dihybrid" });
    bag.on(modeBtn, "click", toggleMode);
    bag.on(modeBtn, "keydown", (e) => {
      if (e.key === " " || e.key === "Enter" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault?.(); toggleMode();
      }
    });

    const root = svgRoot("0 0 960 560", `Punnett square ${state.mode} simulation`);
    root.append(
      instrumentTitle("PUNNETT SQUARE SIMULATOR", "MENDELIAN INHERITANCE • SEGREGATION & INDEPENDENT ASSORTMENT"),
      rect(65, 66, 830, 50, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(d.ratioText, 480, 96, { fill: "var(--accent-primary)", "font-size": 14, "font-family": MONO, "text-anchor": "middle", class: "telemetry" }),
      ...labels,
      ...cells,
      text("PHENOTYPE DISTRIBUTION", 540, 178, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO }),
      ...barLabels,
      modeBtn
    );
    svgLayer.replaceChildren(root);
    lifecycle.resize();
    drawCanvas(canvas);
    return { ...state };
  }

  render();
  lifecycle.start();
  return {
    element: host, render, resize: () => lifecycle.resize(),
    destroy() { disposed = true; bag.clear(); stopRO(); lifecycle.destroy(); host.remove(); },
    getState: () => ({ ...state })
  };
}
