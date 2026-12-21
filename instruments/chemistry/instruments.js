import { rect, circle, line, path, text, svgRoot, group, clamp, linearTicks, instrumentTitle, formatNumber } from "../instrument_utils.js";
import { prepareCanvasFrame } from "../../core/canvas_utils.js";
import { buretteYForVolume, calculateBuretteGeometry, clampNumber, finiteNumber } from "../instrument_math.js";

const MONO = "var(--font-mono)";

function buretteSvg(state) {
  const geometry = calculateBuretteGeometry(state.volume, state.capacity, state.colored);
  const { volume, capacity, colored, readY, wallY, controlY, liquidHeight, hasLiquid, empty, bottomY } = geometry;
  const liquidColor = typeof state.liquidColor === "string" && state.liquidColor
    ? state.liquidColor
    : (colored ? "#8e174d" : "rgba(170, 220, 255, 0.42)");
  // The scale is printed in pale enamel ink on the dark glass. Major ticks and
  // numerals stay well clear of the left highlight strip and rounded rim.
  const SCALE_INK = "#F2F6FA";
  const MINOR_INK = "#C4D3E4";
  const root = svgRoot("0 0 668 560", `Graduated burette reading ${formatNumber(volume)} millilitres`);
  const labelDigits = capacity <= 10 ? 1 : 0;
  const ticks = [];
  // One hundred equal intervals give 0.5 mL minor ticks on a 50 mL burette;
  // every twentieth tick is a labelled 10 mL graduation. The volume mapping,
  // rather than a meniscus offset, determines every tick position.
  for (let index = 0; index <= 100; index += 1) {
    const value = index * capacity / 100;
    const y = buretteYForVolume(value, capacity);
    const major = index % 20 === 0;
    const medium = index % 2 === 0;
    ticks.push(line(332, y, major ? 366 : medium ? 354 : 345, y, {
      stroke: major ? SCALE_INK : MINOR_INK,
      "stroke-width": major ? 1.8 : medium ? 1.2 : 0.9,
      opacity: major ? 1 : 0.8
    }));
    if (major) ticks.push(text(value.toFixed(labelDigits), 328, y + 5, {
      fill: SCALE_INK, "font-size": 15, "font-weight": 600, "font-family": MONO, "text-anchor": "end"
    }));
  }
  const surfaceCurve = `M 332 ${wallY} Q 360 ${controlY} 388 ${wallY}`;
  root.append(
    instrumentTitle("GRADUATED BURETTE", "0.05 mL LEAST COUNT • READ TO 0.01 mL"),
    rect(290, 76, 140, 16, { rx: 7, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)" }),
    rect(298, 82, 124, 312, { rx: 12, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
    rect(301, 94, 5, 284, { rx: 2.5, fill: "#fff", opacity: 0.16 }),
    rect(400, 96, 4, 282, { rx: 2, fill: "#fff", opacity: 0.08 }),
    hasLiquid ? path(`${surfaceCurve} L 388 ${bottomY} L 332 ${bottomY} Z`, {
      fill: liquidColor, opacity: colored ? 0.94 : 0.6
    }) : null,
    hasLiquid ? path(surfaceCurve, {
      fill: "none", stroke: colored ? "#e05a9a" : "#eaf8ff", "stroke-width": colored ? 2.4 : 2.8
    }) : null,
    ...ticks,
    // Stopcock, delivery nozzle and a residual drop when the burette is empty.
    rect(322, bottomY, 76, 18, { rx: 4, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
    rect(310, bottomY + 18, 100, 22, { rx: 8, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    path(`M 350 ${bottomY + 40} L 350 ${bottomY + 60} L 358 ${bottomY + 82} L 362 ${bottomY + 82} L 370 ${bottomY + 60} L 370 ${bottomY + 40} Z`, {
      fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2
    }),
    line(328, bottomY + 29, 392, bottomY + 29, { stroke: "var(--inst-brass)", "stroke-width": 6, "stroke-linecap": "round" }),
    circle(398, bottomY + 29, 8, { fill: "var(--inst-brass)", stroke: "#6f5225" }),
    empty ? circle(360, bottomY + 87, 3, { fill: colored ? "#e05a9a" : "rgba(190, 224, 255, 0.7)" }) : null,
    line(332, readY, 520, readY, { stroke: "var(--accent-amber)", "stroke-width": 1.2, "stroke-dasharray": "4 4" }),
    text(colored ? "UPPER EDGE" : "LOWER MENISCUS", 530, readY - 8, {
      fill: "var(--accent-amber)", "font-size": 15, "font-family": MONO
    }),
    text(`${formatNumber(volume)} mL`, 530, readY + 19, {
      fill: "var(--text-primary)", "font-size": 20, "font-family": MONO
    }),
    text(colored ? "Deeply colored: read upper edge" : "Aqueous colorless: read lower edge", 370, 540, {
      fill: "var(--text-secondary)", "font-size": 16, "text-anchor": "middle"
    })
  );
  return root;
}

export function mountGraduatedBurette(container, initialState = {}) {
  let state = { volume: 0, capacity: 50, colored: false, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    state.capacity = clampNumber(state.capacity, 1, 100, 50);
    state.volume = clampNumber(state.volume, 0, state.capacity, 0);
    state.colored = state.colored === true;
    state.liquidColor = typeof state.liquidColor === "string" && state.liquidColor ? state.liquidColor : undefined;
    const reading = calculateBuretteGeometry(state.volume, state.capacity, state.colored);
    state = { ...state, ...reading };
    host.replaceChildren(buretteSvg(state));
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}

function flaskSvg(state) {
  const fill = clamp(Number(state.fillLevel) || 0, 0, 1);
  const swirl = Number(state.swirl) || 0;
  const solutionColor = state.solutionColor || "#3b82f6";
  const baseY = 430;
  const liquidY = baseY - fill * 115;
  const root = svgRoot("0 0 720 540", `Conical flask ${Math.round(fill * 100)} percent filled`);
  root.append(
    instrumentTitle("CONICAL FLASK", "BOROSILICATE • 250 mL"),
    ellipseShadow(360, 456, 150, 18),
    path("M 302 90 L 302 240 L 170 420 Q 155 450 195 450 L 525 450 Q 565 450 550 420 L 418 240 L 418 90", { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 4 }),
    path(`M 212 ${liquidY + 25} Q 360 ${liquidY - 20 + swirl * 8} 508 ${liquidY + 25} L 540 420 Q 550 438 520 438 L 200 438 Q 170 438 180 420 Z`, { fill: solutionColor, opacity: 0.72 }),
    path(`M 212 ${liquidY + 25} Q 360 ${liquidY - 20 + swirl * 8} 508 ${liquidY + 25}`, { fill: "none", stroke: "#d9f2ff", "stroke-width": 2, opacity: 0.8 }),
    path("M 290 112 L 290 238 L 190 392", { fill: "none", stroke: "#fff", "stroke-width": 9, opacity: 0.18, "stroke-linecap": "round" }),
    rect(286, 78, 148, 20, { rx: 8, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
    ...Array.from({ length: 4 }, (_, index) => line(index % 2 ? 470 : 490, 330 + index * 25, index % 2 ? 495 : 515, 330 + index * 25, { stroke: "var(--inst-glass-stroke)", "stroke-width": 1.5 })),
    text("250 mL", 460, 320, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "end" }),
    text(`${Math.round(fill * 250)} mL`, 360, 500, { fill: "var(--accent-primary)", "font-size": 20, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" })
  );
  return root;
}

function ellipseShadow(cx, cy, rx, ry) {
  return path(`M ${cx - rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx + rx} ${cy} A ${rx} ${ry} 0 1 0 ${cx - rx} ${cy}`, { fill: "#000", opacity: 0.22 });
}

export function mountConicalFlask(container, initialState = {}) {
  let state = { fillLevel: 0.45, swirl: 0, solutionColor: "#3b82f6", ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    state.fillLevel = clampNumber(state.fillLevel, 0, 1, 0);
    state.swirl = clampNumber(state.swirl, -1, 1, 0);
    state.solutionColor = typeof state.solutionColor === "string" && state.solutionColor ? state.solutionColor : "#3b82f6";
    host.replaceChildren(flaskSvg(state));
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}

export function mountVolumetricPipette(container, initialState = {}) {
  let state = { volume: 25, delivered: false, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    state.volume = clampNumber(state.volume, 1, 100, 25);
    state.delivered = state.delivered === true;
    const root = svgRoot("0 0 720 540", `Volumetric pipette, nominal volume ${state.volume} millilitres`);
    root.append(
      instrumentTitle("VOLUMETRIC PIPETTE", `${state.volume} mL • SINGLE MARK • TO DELIVER`),
      rect(315, 75, 90, 25, { rx: 10, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 2 }),
      path("M 330 100 L 330 165 Q 330 185 350 190 L 350 410 Q 350 435 360 450 Q 370 435 370 410 L 370 190 Q 390 185 390 165 L 390 100 Z", { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
      path("M 350 190 L 350 410 Q 350 435 360 450 Q 370 435 370 410 L 370 190", state.delivered ? { fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 } : { fill: "rgba(170,220,255,.35)", stroke: "none" }),
      line(325, 165, 395, 165, { stroke: "var(--accent-positive)", "stroke-width": 2 }),
      text(`${state.volume} mL`, 410, 170, { fill: "var(--accent-positive)", "font-size": 17, "font-weight": 700, "font-family": MONO }),
      path("M 339 115 L 339 155", { stroke: "#fff", "stroke-width": 5, opacity: 0.25, "stroke-linecap": "round" }),
      circle(360, 450, state.delivered ? 3 : 5, { fill: state.delivered ? "var(--accent-primary)" : "rgba(170,220,255,.6)" }),
      text(state.delivered ? "Deliver by free drainage; do not blow out." : "Fill above mark, then adjust meniscus exactly to mark.", 360, 510, { fill: "var(--text-secondary)", "font-size": 13, "text-anchor": "middle" })
    );
    host.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}

export function mountBunsenBurner(container, initialState = {}) {
  let state = { flame: true, airOpening: 0.65, ...initialState };
  const host = document.createElement("div");
  const canvas = document.createElement("canvas");
  canvas.className = "instrument-canvas";
  canvas.setAttribute("aria-label", "Animated Bunsen burner flame");
  canvas.style.cssText = "display:block;width:100%;height:360px";
  host.append(canvas);
  container.append(host);
  let animationFrame = 0;
  let resizeObserver = null;
  let disposed = false;
  let running = false;
  let resumeAfterVisibility = false;
  let phase = 0;
  function draw() {
    if (disposed) return;
    const cssWidth = Math.max(140, canvas.clientWidth || 720);
    const cssHeight = Math.max(130, canvas.clientHeight || 360);
    const { ctx } = prepareCanvasFrame(canvas, cssWidth, cssHeight);
    // Draw in a fixed 360-unit-tall design space, scaled uniformly so the
    // burner reads cleanly both in the gallery and inside compact lab benches.
    const scale = cssHeight / 360;
    const width = cssWidth / scale;
    const height = 360;
    ctx.save();
    ctx.scale(scale, scale);
    const cx = width / 2;
    const baseY = height - 50;
    // Transparent canvas so the burner integrates onto the bench surface (no
    // darker rectangular cutout box).
    ctx.clearRect(0, 0, width, height);
    // Circular/stepped metal base.
    ctx.fillStyle = "#2C3542";
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(cx - 52, baseY - 14, 104, 18, 6);
    else ctx.rect(cx - 52, baseY - 14, 104, 18);
    ctx.fill();
    ctx.fillStyle = "#1A1E24";
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") ctx.roundRect(cx - 40, baseY - 4, 80, 10, 4);
    else ctx.rect(cx - 40, baseY - 4, 80, 10);
    ctx.fill();
    // Metallic burner barrel (vertical tube).
    const barrelGrad = ctx.createLinearGradient(cx - 12, 0, cx + 12, 0);
    barrelGrad.addColorStop(0, "#6B7A8F");
    barrelGrad.addColorStop(0.5, "#A9B8CC");
    barrelGrad.addColorStop(1, "#4A586E");
    ctx.fillStyle = barrelGrad;
    ctx.fillRect(cx - 11, baseY - 108, 22, 96);
    ctx.strokeStyle = "#9FB0C7";
    ctx.lineWidth = 1;
    ctx.strokeRect(cx - 11, baseY - 108, 22, 96);
    // Adjustable air-hole collar.
    ctx.fillStyle = "#C99A45";
    ctx.fillRect(cx - 16, baseY - 62, 32, 12);
    ctx.fillStyle = "#7a5a20";
    for (let i = 0; i < 4; i += 1) {
      ctx.beginPath();
      ctx.arc(cx - 8 + i * 5.5, baseY - 56, 1.6, 0, Math.PI * 2);
      ctx.fill();
    }
    // Gas inlet tube (horizontal) on the side.
    ctx.fillStyle = "#4A586E";
    ctx.fillRect(cx + 11, baseY - 92, 34, 8);
    // Top nozzle rim.
    ctx.fillStyle = "#1A1E24";
    ctx.fillRect(cx - 13, baseY - 112, 26, 6);
    if (state.flame) {
      const openness = clampNumber(state.airOpening, 0, 1, 0);
      const flameHeight = 75 + openness * 90;
      const gradient = ctx.createRadialGradient(cx, baseY - 110, 5, cx, baseY - 110, flameHeight);
      gradient.addColorStop(0, "rgba(45,212,191,.95)");
      gradient.addColorStop(0.22, "rgba(59,130,246,.75)");
      gradient.addColorStop(0.52, "rgba(245,158,11,.75)");
      gradient.addColorStop(1, "rgba(244,63,94,0)");
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(cx - 22, baseY - 102);
      ctx.bezierCurveTo(cx - 45, baseY - 145, cx - 10 + Math.sin(phase) * 8, baseY - 110 - flameHeight, cx, baseY - 110 - flameHeight);
      ctx.bezierCurveTo(cx + 18 + Math.cos(phase) * 8, baseY - 130 - flameHeight * 0.55, cx + 45, baseY - 145, cx + 22, baseY - 102);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "rgba(210,235,255,.8)";
      ctx.beginPath();
      ctx.ellipse(cx, baseY - 112, 12, 24 + openness * 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    const openness = clampNumber(state.airOpening, 0, 1, 0);
    ctx.fillStyle = "#9FB0C7";
    ctx.font = "600 16px ui-monospace, monospace";
    ctx.textAlign = "center";
    ctx.fillText(state.flame ? `AIR OPENING ${Math.round(openness * 100)}% • ${openness > 0.5 ? "OXIDISING / BLUE" : "YELLOW SAFETY FLAME"}` : "FLAME OFF", cx, 30);
    ctx.restore();
  }
  function animate() {
    animationFrame = 0;
    if (disposed || !running || document.hidden) return;
    phase += 0.08;
    draw();
    if (state.flame && running) animationFrame = requestAnimationFrame(animate);
  }
  function start() {
    if (running || disposed) return;
    if (document.hidden) {
      resumeAfterVisibility = true;
      return;
    }
    running = true;
    if (state.flame && !animationFrame) animationFrame = requestAnimationFrame(animate);
    else draw();
  }
  function stop() {
    running = false;
    resumeAfterVisibility = false;
    if (animationFrame) cancelAnimationFrame(animationFrame);
    animationFrame = 0;
  }
  function onVisibilityChange() {
    if (document.hidden) {
      if (running) resumeAfterVisibility = true;
      running = false;
      if (animationFrame) cancelAnimationFrame(animationFrame);
      animationFrame = 0;
    } else if (resumeAfterVisibility && !disposed) {
      resumeAfterVisibility = false;
      start();
    }
  }
  document.addEventListener("visibilitychange", onVisibilityChange);
  function render(patch = {}) {
    state = { ...state, ...patch };
    state.flame = state.flame !== false;
    state.airOpening = clampNumber(state.airOpening, 0, 1, 0);
    stop();
    draw();
    if (state.flame) start();
    return state;
  }
  render();
  if (typeof ResizeObserver !== "undefined") {
    resizeObserver = new ResizeObserver(draw);
    resizeObserver.observe(canvas);
  }
  return {
    element: host,
    render,
    resize: draw,
    start,
    stop,
    destroy() {
      disposed = true;
      stop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
      resizeObserver?.disconnect();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

export function mountTestTubeRack(container, initialState = {}) {
  let state = { tubes: 3, fillColors: ["#60a5fa", "#f59e0b", "#22c55e"], ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    state.tubes = clampNumber(Math.round(finiteNumber(state.tubes, 3)), 1, 6, 3);
    state.fillColors = Array.isArray(state.fillColors) && state.fillColors.length
      ? state.fillColors.filter((color) => typeof color === "string" && color).slice(0, 6)
      : ["#60a5fa", "#f59e0b", "#22c55e"];
    if (!state.fillColors.length) state.fillColors = ["#60a5fa"];
    const root = svgRoot("0 0 720 480", `Test tube rack holding ${state.tubes} tubes`);
    root.append(instrumentTitle("TEST TUBE RACK", "BORO SILICATE • INDEPENDENT SAMPLE HOLDERS"));
    for (let index = 0; index < state.tubes; index += 1) {
      const x = state.tubes === 1 ? 360 : 150 + index * (420 / (state.tubes - 1));
      const color = state.fillColors[index % state.fillColors.length] || "#60a5fa";
      root.append(
        path(`M ${x - 24} 100 L ${x - 24} 320 Q ${x - 24} 370 ${x} 370 Q ${x + 24} 370 ${x + 24} 320 L ${x + 24} 100`, { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
        path(`M ${x - 20} 230 L ${x - 20} 320 Q ${x - 20} 360 ${x} 360 Q ${x + 20} 360 ${x + 20} 320 L ${x + 20} 230 Z`, { fill: color, opacity: 0.75 }),
        path(`M ${x - 13} 115 L ${x - 13} 205`, { stroke: "#fff", "stroke-width": 5, opacity: 0.18, "stroke-linecap": "round" }),
        rect(x - 29, 92, 58, 14, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)" }),
        text(`T${index + 1}`, x, 410, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
      );
    }
    root.append(rect(100, 280, 520, 28, { rx: 6, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }), rect(100, 350, 520, 25, { rx: 6, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }));
    host.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}

export function mountDropperBottle(container, initialState = {}) {
  let state = { label: "DROPPER REAGENT", fillLevel: 0.72, liquidColor: "#cfe8ff", lifted: false, ...initialState };
  const host = document.createElement("div");
  container.append(host);
  function render(patch = {}) {
    state = { ...state, ...patch };
    state.fillLevel = clampNumber(finiteNumber(state.fillLevel, 0.72), 0, 1, 0.72);
    state.lifted = state.lifted === true;
    const labelText = typeof state.label === "string" && state.label.trim() ? state.label.trim().slice(0, 26) : "DROPPER REAGENT";
    const liquidColor = typeof state.liquidColor === "string" && state.liquidColor ? state.liquidColor : "#cfe8ff";
    const root = svgRoot("0 0 420 300", `Dropper bottle ${labelText}, ${Math.round(state.fillLevel * 100)} percent full`);
    const bodyTop = 118;
    const bodyBottom = 262;
    const liquidTop = bodyBottom - (bodyBottom - bodyTop - 8) * state.fillLevel;
    const dropperShift = state.lifted ? -34 : 0;
    root.append(
      instrumentTitle("DROPPER BOTTLE", labelText.toUpperCase()),
      path("M 150 262 L 150 128 Q 150 106 172 106 L 248 106 Q 270 106 270 128 L 270 262 Q 270 278 252 278 L 168 278 Q 150 278 150 262 Z", { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
      path("M 162 128 L 162 260", { stroke: "#fff", "stroke-width": 5, opacity: 0.22, "stroke-linecap": "round" }),
      path("M 200 118 L 200 262", { stroke: "#fff", "stroke-width": 4, opacity: 0.14, "stroke-linecap": "round" }),
      path("M 252 130 L 252 262", { stroke: "#fff", "stroke-width": 3, opacity: 0.12, "stroke-linecap": "round" }),
      path("M 156 132 Q 210 124 264 132", { fill: "none", stroke: "#ffffff", "stroke-width": 2, opacity: 0.28 }),
      state.fillLevel > 0 ? path(`M 155 ${liquidTop} L 155 262 Q 155 273 170 273 L 250 273 Q 265 273 265 262 L 265 ${liquidTop} Q 210 ${liquidTop + 7} 155 ${liquidTop} Z`, { fill: liquidColor, opacity: 0.72 }) : null,
      path("M 162 250 L 162 140", { stroke: "#fff", "stroke-width": 6, opacity: 0.18, "stroke-linecap": "round" }),
      path("M 198 248 L 198 150", { stroke: "#fff", "stroke-width": 5, opacity: 0.12, "stroke-linecap": "round" }),
      rect(186, 86, 48, 22, { rx: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      group({ transform: `translate(0 ${dropperShift})` }, [
        rect(194, 56, 32, 36, { rx: 12, fill: "#c0563b", stroke: "#7d3220", "stroke-width": 2 }),
        rect(202, 90, 16, 10, { rx: 3, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.5 }),
        path("M 204 100 L 204 236 L 208 262 L 212 236 L 212 100 Z", { fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
        path("M 206 190 L 206 248 L 208 260 L 210 248 L 210 190 Z", { fill: liquidColor, opacity: 0.85 })
      ]),
      // Label pill is drawn after the pipette stem so the text stays legible
      // and sits on top of the stem with an opaque background.
      rect(160, 168, 100, 48, { rx: 6, fill: "#f3efe3", stroke: "#b9ae93", "stroke-width": 1.5 }),
      text(labelText.toUpperCase(), 210, 188, { fill: "#31180f", "font-size": 12, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text(`Fill: ${Math.round(state.fillLevel * 100)}%`, 210, 206, { fill: "#6b4a34", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      state.lifted ? group({ class: "droplet" }, [
        path("M 208 282 Q 202 290 208 294 Q 214 290 208 282 Z", { fill: liquidColor, stroke: "var(--inst-glass-stroke)", "stroke-width": 1 })
      ]) : null,
      text(state.lifted ? "DROPPER LIFTED • DROP FORMING" : "DROPPER SEATED IN BOTTLE", 210, 294, {
        fill: state.lifted ? "var(--accent-amber)" : "var(--text-secondary)",
        "font-size": 11, "font-family": MONO, "text-anchor": "middle"
      })
    );
    host.replaceChildren(root);
    return state;
  }
  render();
  return { element: host, render, resize() {}, destroy() { host.remove(); }, getState: () => ({ ...state }) };
}
