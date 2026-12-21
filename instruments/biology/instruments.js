import { rect, circle, line, path, text, svgRoot, clamp, instrumentTitle } from "../instrument_utils.js";
import { prepareCanvasFrame } from "../../core/canvas_utils.js";
import { calculateMicroscopeReading, calculateOsmometerRise, clampNumber, finiteNumber } from "../instrument_math.js";

const MONO = "var(--font-mono)";
const MICROSCOPE_CANVAS_STYLE = "display:block;width:100%;max-width:420px;height:300px;margin:10px auto 0;border:1px solid var(--border-subtle);border-radius:12px;background:#0B0F14";

function microscopeSvg(state) {
  const eyepiece = Math.round(clampNumber(state.eyepiece, 1, 20, 10));
  const objective = Math.round(clampNumber(state.objective, 1, 100, 40));
  const stageX = clampNumber(state.stageX, -10, 10, 0);
  const stageY = clampNumber(state.stageY, -10, 10, 0);
  // A tighter viewBox keeps the callouts legible inside compact bench cards.
  const root = svgRoot("12 0 692 520", `Compound microscope, total magnification ${eyepiece * objective} times`);
  root.append(
    instrumentTitle("COMPOUND MICROSCOPE", `TOTAL MAGNIFICATION = ${eyepiece} × ${objective} = ${eyepiece * objective}×`),
    // Weighted base, inclined arm, body tube and eyepiece.
    path("M 130 458 Q 142 402 260 402 L 342 402 L 342 458 Z", { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    path("M 282 405 Q 238 250 322 142 Q 382 62 478 86 L 514 148 Q 422 132 402 222 L 390 405", { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    path("M 408 82 L 510 43 L 554 108 L 452 146 Z", { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 3 }),
    rect(438, 43, 88, 36, { rx: 12, fill: "#111820", stroke: "var(--inst-brass)", "stroke-width": 2, transform: "rotate(-20 482 61)" }),
    circle(480, 86, 24, { fill: "var(--inst-bezel-light)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    // Revolving nosepiece and three objective barrels.
    circle(382, 190, 48, { fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 3 }),
    circle(382, 190, 30, { fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    path("M 350 220 L 320 292", { stroke: "var(--inst-bezel-light)", "stroke-width": 30, "stroke-linecap": "round" }),
    path("M 382 232 L 382 292", { stroke: "var(--inst-bezel)", "stroke-width": 26, "stroke-linecap": "round" }),
    path("M 414 220 L 446 286", { stroke: "var(--inst-bezel-light)", "stroke-width": 24, "stroke-linecap": "round" }),
    rect(294, 282, 54, 34, { rx: 7, fill: "#111820", stroke: "var(--inst-brass)", "stroke-width": 2, transform: "rotate(18 321 299)" }),
    rect(360, 282, 44, 34, { rx: 7, fill: "#111820", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    rect(432, 274, 54, 34, { rx: 7, fill: "#111820", stroke: "var(--inst-brass)", "stroke-width": 2, transform: "rotate(-18 459 291)" }),
    circle(321, 318, 13, { fill: "#111820", stroke: "var(--inst-brass)", "stroke-width": 2 }),
    // Stage, slide, condenser and illuminator.
    rect(190, 346, 326, 24, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    rect(250, 332, 198, 12, { rx: 3, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
    rect(320, 320, 68, 12, { rx: 2, fill: "rgba(225,190,120,.35)", stroke: "#d8bd88", "stroke-width": 1 }),
    circle(354, 390, 44, { fill: "#C99A45", opacity: 0.25, stroke: "var(--inst-brass)", "stroke-width": 3 }),
    circle(354, 390, 22, { fill: "#F4F1EA", opacity: 0.8 }),
    circle(414, 257, 34, { fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 3 }),
    circle(414, 257, 24, { fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    line(414, 235, 414, 279, { stroke: "var(--inst-ink)", "stroke-width": 3 }),
    circle(414, 257, 5, { fill: "var(--inst-brass)" }),
    // Clear leader labels, kept outside the mechanical silhouettes.
    text("EYEPIECE", 604, 72, { fill: "var(--text-secondary)", "font-size": 16, "font-family": MONO }),
    line(558, 68, 590, 68, { stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    text("NOSEPIECE", 604, 188, { fill: "var(--text-secondary)", "font-size": 16, "font-family": MONO }),
    line(438, 184, 590, 184, { stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    text("OBJECTIVE", 170, 294, { fill: "var(--text-secondary)", "font-size": 16, "font-family": MONO, "text-anchor": "end" }),
    line(184, 290, 294, 298, { stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    text("CONDENSER", 510, 258, { fill: "var(--text-secondary)", "font-size": 16, "font-family": MONO }),
    line(448, 254, 494, 254, { stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    text("SLIDE STAGE", 540, 342, { fill: "var(--text-secondary)", "font-size": 16, "font-family": MONO }),
    line(520, 338, 570, 338, { stroke: "var(--border-strong)", "stroke-width": 1.5 }),
    text(`x/y stage: ${stageX.toFixed(1)}, ${stageY.toFixed(1)} mm`, 400, 500, { fill: "var(--text-secondary)", "font-size": 16, "font-family": MONO, "text-anchor": "middle" })
  );
  return root;
}

export function mountCompoundMicroscope(container, initialState = {}) {
  let state = { eyepiece: 10, objective: 40, focus: 0.5, stageX: 0, stageY: 0, specimen: "onion", ...initialState };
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
    ctx.fillStyle = "#0B0F14";
    ctx.fillRect(0, 0, width, height);
    // Dark bezel, then the circular field of view.
    ctx.beginPath();
    ctx.arc(cx, cy, radius + 5, 0, Math.PI * 2);
    ctx.fillStyle = "#2C3542";
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.clip();
    if (blur >= 0.04) ctx.filter = `blur(${Math.min(7, blur * 7)}px)`;
    drawSpecimen(ctx, width, height, blur);
    ctx.restore();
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
    const barLength = 40;
    const barX = cx + radius * 0.26;
    const barY = cy + radius * 0.66;
    const plateX = barX - 10;
    const plateY = barY - 27;
    const plateWidth = barLength + 20;
    const plateHeight = 35;
    ctx.fillStyle = "rgba(11,15,20,.78)";
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(plateX, plateY, plateWidth, plateHeight, 7);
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
    ctx.fillText("20 µm", barX + barLength / 2, barY - 9);
    ctx.fillStyle = "rgba(17,23,32,.96)";
    ctx.fillRect(0, height - 28, width, 28);
    ctx.fillStyle = "#A9B8CC";
    ctx.font = "12px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText(`FOCUS ${state.focusPercent}% • ${state.totalMagnification}× • ONION EPIDERMIS`, width / 2, height - 9);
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
      instrumentTitle("SLIDE PREP TRAY", "CLEAN GLASS • COVERSLIP • CONTROLLED STAINING"),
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
