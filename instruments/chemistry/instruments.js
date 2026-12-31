import {
  el, rect, circle, line, path, text, svgRoot, group, clamp, lerp,
  instrumentTitle, formatNumber
} from "../instrument_utils.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../core/canvas_utils.js";
import { buretteYForVolume, calculateBuretteGeometry, clampNumber, finiteNumber, BURETTE_LC_ML } from "../instrument_math.js";

const VIEWBOX = "0 0 960 560";
const MONO = "var(--font-mono)";
let instanceCounter = 0;

function getCssVar(name, fallback = "") {
  if (typeof document !== "undefined" && typeof getComputedStyle === "function") {
    const value = getComputedStyle(document.documentElement).getPropertyValue(name);
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (trimmed) return trimmed;
  }
  return fallback;
}

function svgPoint(svg, clientX, clientY) {
  if (!svg || typeof svg.getBoundingClientRect !== "function") return null;
  const bounds = svg.getBoundingClientRect();
  if (!bounds || !bounds.width || !bounds.height) return null;
  return {
    x: ((clientX - bounds.left) / bounds.width) * 960,
    y: ((clientY - bounds.top) / bounds.height) * 560
  };
}

function createListenerBag() {
  const entries = [];
  return {
    on(target, type, handler, options) {
      if (!target || typeof target.addEventListener !== "function") return;
      target.addEventListener(type, handler, options);
      entries.push([target, type, handler, options]);
    },
    clear() {
      while (entries.length) {
        const [target, type, handler, options] = entries.pop();
        if (target && typeof target.removeEventListener === "function") {
          target.removeEventListener(type, handler, options);
        }
      }
    }
  };
}

function createDragController() {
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
    try {
      captureEl?.releasePointerCapture?.(e?.pointerId);
    } catch { /* ignore */ }
  };
  return {
    start({ handle, getSvg, onDrag, event }) {
      stop();
      const startPt = svgPoint(getSvg(), event?.clientX ?? 0, event?.clientY ?? 0);
      const target = doc && typeof doc.addEventListener === "function" ? doc : handle;
      const onMove = (e) => {
        if (!active) return;
        const pt = svgPoint(getSvg(), e.clientX, e.clientY);
        if (!pt || !active.onDrag) return;
        active.onDrag(pt, {
          start: active.startPt || pt,
          deltaX: active.startPt ? pt.x - active.startPt.x : 0,
          deltaY: active.startPt ? pt.y - active.startPt.y : 0,
          event: e
        });
      };
      const onEnd = (e) => stop(e);
      active = { target, onMove, onEnd, onDrag, startPt, captureEl: event?.currentTarget || handle };
      if (target && typeof target.addEventListener === "function") {
        target.addEventListener("pointermove", onMove);
        target.addEventListener("pointerup", onEnd);
        target.addEventListener("pointercancel", onEnd);
      }
      try {
        active.captureEl?.setPointerCapture?.(event?.pointerId);
      } catch { /* ignore */ }
      if (startPt && onDrag) {
        onDrag(startPt, { start: startPt, deltaX: 0, deltaY: 0, event });
      }
    },
    destroy: stop
  };
}

function roundToStep(value, step) {
  if (!step || step <= 0) return value;
  const inv = 1 / step;
  return Math.round((Number(value) || 0) * inv) / inv;
}

function bindSliderHandle(bag, drag, handle, getSvg, { onDrag, onKeyStep, step = 1, coarseStep = step * 5 }) {
  if (!handle) return;
  bag.on(handle, "pointerdown", (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault?.();
    drag.start({ handle, getSvg, onDrag, event: e });
  });
  bag.on(handle, "keydown", (e) => {
    if (!onKeyStep) return;
    const amount = e.shiftKey ? coarseStep : step;
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault?.();
      onKeyStep(amount);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault?.();
      onKeyStep(-amount);
    } else if (e.key === "Home") {
      e.preventDefault?.();
      onKeyStep("min");
    } else if (e.key === "End") {
      e.preventDefault?.();
      onKeyStep("max");
    }
  });
}

function createHost(container) {
  const host = document.createElement("div");
  host.className = "instrument-mount";
  host.style.position = "relative";
  host.style.width = "100%";
  host.style.maxWidth = "960px";
  host.style.margin = "0 auto";
  container.append(host);
  return host;
}

function styleSvg(root) {
  root.style.display = "block";
  root.style.width = "100%";
  root.style.height = "auto";
  root.style.position = "relative";
  root.style.zIndex = "1";
  return root;
}

function createOverlayCanvas(label) {
  const canvas = document.createElement("canvas");
  canvas.className = "instrument-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  return canvas;
}

function makeCanvasDraw(draw) {
  return (target, cssWidth, cssHeight, elapsedMs) => {
    const { ctx, width, height } = prepareCanvasFrame(target, cssWidth, cssHeight);
    const scale = Math.min(width / 960, height / 560);
    const ox = (width - 960 * scale) / 2;
    const oy = (height - 560 * scale) / 2;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.rect(0, 0, 960, 560);
    ctx.clip();
    draw(ctx, elapsedMs || 0);
    ctx.restore();
  };
}

// =========== mountGraduatedBurette ===========
function mountGraduatedBurette(container, initialState = {}) {
  let customLiquidColor = typeof initialState.liquidColor === "string" && initialState.liquidColor
    ? initialState.liquidColor
    : null;
  let state = { volume: 0, capacity: 50, colored: false, ...initialState };
  if (!customLiquidColor) delete state.liquidColor;

  const host = createHost(container);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  let dragBaseVolume = 0;

  function normalize() {
    const capacity = clampNumber(state.capacity, 1, 100, 50);
    let volume = clampNumber(finiteNumber(state.volume, 0), 0, capacity, 0);
    volume = roundToStep(volume, BURETTE_LC_ML);
    volume = clampNumber(volume, 0, capacity, 0);
    const colored = state.colored === true;
    const liquidColor = customLiquidColor || (colored ? "#7c1650" : "#b9dcff");
    state = { ...state, capacity, volume, colored, liquidColor };
    return calculateBuretteGeometry(volume, capacity, colored);
  }

  function render(patch = {}) {
    bag.clear();
    if (patch && typeof patch === "object" && Object.hasOwn(patch, "liquidColor")) {
      customLiquidColor = typeof patch.liquidColor === "string" && patch.liquidColor ? patch.liquidColor : null;
      if (!customLiquidColor) delete patch.liquidColor;
    }
    state = { ...state, ...(patch && typeof patch === "object" ? patch : {}) };
    const geometry = normalize();
    const { volume, capacity, colored, readY, wallY, controlY, liquidHeight, hasLiquid, empty, bottomY } = geometry;
    const liquidColor = state.liquidColor;
    const labelDigits = capacity <= 10 ? 1 : 0;

    const root = styleSvg(svgRoot(VIEWBOX, `Graduated burette reading ${formatNumber(volume)} millilitres`));
    currentSvg = root;

    const glassX = 300;
    const glassW = 120;
    const boreLeft = 306;
    const boreRight = 414;

    // Graduated scale: 100 intervals, major every 20, medium every 2.
    const ticks = [];
    for (let index = 0; index <= 100; index += 1) {
      const value = index * capacity / 100;
      const y = buretteYForVolume(value, capacity);
      const major = index % 20 === 0;
      const medium = index % 2 === 0;
      ticks.push(line(boreLeft, y, major ? 344 : medium ? 332 : 322, y, {
        "data-tick": "true",
        stroke: major ? "var(--inst-face)" : "var(--text-secondary)",
        "stroke-width": major ? 1.8 : medium ? 1.2 : 0.9,
        opacity: major ? 1 : 0.8
      }));
      if (major) {
        ticks.push(text(value.toFixed(labelDigits), 294, y + 5, {
          "data-tick-label": "true",
          fill: "var(--inst-face)",
          "font-size": 15,
          "font-weight": 600,
          "font-family": MONO,
          "text-anchor": "end"
        }));
      }
    }

    const surfaceCurve = `M ${boreLeft} ${wallY} Q 360 ${controlY} ${boreRight} ${wallY}`;
    const liquidPath = hasLiquid
      ? `M ${boreLeft} ${wallY} Q 360 ${controlY} ${boreRight} ${wallY} L ${boreRight} ${bottomY} L ${boreLeft} ${bottomY} Z`
      : null;

    // Magnified 144px meniscus loupe (r=72) centered at (760,235).
    const lcx = 760;
    const lcy = 235;
    const loupeR = 72;
    const lscale = 1.15;
    const clipId = `burette-loupe-clip-${++instanceCounter}`;
    const mapX = (x) => lcx + (x - 360) * lscale;
    const mapY = (y) => lcy + (y - readY) * lscale;

    const loupeInk = colored ? "var(--inst-face)" : "var(--inst-ink)";
    const loupeTicks = [];
    for (let index = 0; index <= 100; index += 1) {
      const value = index * capacity / 100;
      const y = buretteYForVolume(value, capacity);
      const ly = mapY(y);
      if (Math.abs(ly - lcy) > loupeR - 5) continue;
      const major = index % 20 === 0;
      const medium = index % 2 === 0;
      loupeTicks.push(line(mapX(boreLeft), ly, mapX(major ? 344 : medium ? 332 : 322), ly, {
        "data-loupe-tick": "true",
        stroke: loupeInk,
        "stroke-width": major ? 1.2 : 0.7,
        opacity: 0.9
      }));
      if (major) {
        loupeTicks.push(text(value.toFixed(labelDigits), mapX(352), ly + 3, {
          fill: loupeInk,
          "font-size": 8,
          "font-family": MONO,
          "text-anchor": "start"
        }));
      }
    }

    const loupeLiquidD = hasLiquid
      ? `M ${mapX(boreLeft)} ${mapY(wallY)} Q ${mapX(360)} ${mapY(controlY)} ${mapX(boreRight)} ${mapY(wallY)} L ${mapX(boreRight)} ${lcy + loupeR + 12} L ${mapX(boreLeft)} ${lcy + loupeR + 12} Z`
      : null;

    const loupeClipped = group({ "clip-path": `url(#${clipId})` }, [
      line(mapX(boreLeft), lcy - loupeR, mapX(boreLeft), lcy + loupeR, { stroke: "var(--inst-bezel)", "stroke-width": 1.4, opacity: 0.4 }),
      line(mapX(boreRight), lcy - loupeR, mapX(boreRight), lcy + loupeR, { stroke: "var(--inst-bezel)", "stroke-width": 1.4, opacity: 0.4 }),
      loupeLiquidD ? path(loupeLiquidD, { fill: liquidColor, opacity: colored ? 0.82 : 0.45 }) : null,
      ...loupeTicks,
      hasLiquid ? path(`M ${mapX(boreLeft)} ${mapY(wallY)} Q ${mapX(360)} ${mapY(controlY)} ${mapX(boreRight)} ${mapY(wallY)}`, {
        "data-loupe-meniscus": "true",
        fill: "none",
        stroke: "var(--accent-amber)",
        "stroke-width": 3,
        "stroke-linecap": "round"
      }) : null
    ]);

    const loupeG = group({
      "data-loupe": "burette-meniscus",
      "data-loupe-value": formatNumber(volume),
      "aria-label": `Meniscus loupe: ${formatNumber(volume)} millilitres`
    }, [
      el("defs", {}, [
        el("clipPath", { id: clipId }, [circle(lcx, lcy, loupeR)])
      ]),
      circle(lcx, lcy, loupeR, { fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 5 }),
      circle(lcx, lcy, loupeR - 4, { fill: "none", stroke: "var(--border-subtle)", "stroke-width": 1 }),
      loupeClipped,
      line(lcx - 60, lcy, lcx + 60, lcy, {
        "data-loupe-datum": "true",
        stroke: "var(--accent-amber)",
        "stroke-width": 1.4,
        "stroke-dasharray": "4 3"
      }),
      group({ "clip-path": `url(#${clipId})` }, [
        rect(724, 270, 72, 30, { rx: 8, fill: "var(--inst-face)", stroke: "var(--border-subtle)", "stroke-width": 0.8 }),
        text(`${formatNumber(volume)} mL`, lcx, 283, {
          "data-loupe-readout": "true",
          fill: "var(--inst-ink)",
          "font-size": 10,
          "font-weight": 700,
          "font-family": MONO,
          "text-anchor": "middle"
        }),
        text(colored ? "UPPER EDGE" : "LOWER MENISCUS", lcx, 295, {
          "data-loupe-mode": "true",
          fill: "var(--inst-ink)",
          "font-size": 6.6,
          "font-family": MONO,
          "text-anchor": "middle"
        })
      ])
    ]);

    // Interactive stopcock: drag horizontally or use arrow keys (step 0.05 mL, Shift 0.5 mL).
    const stopcockY = bottomY + 15;
    const stopcockG = group({
      "data-interactive-handle": "burette-stopcock",
      tabindex: "0",
      role: "slider",
      "aria-label": "Burette stopcock delivery volume",
      "aria-orientation": "vertical",
      "aria-valuemin": "0",
      "aria-valuemax": `${capacity}`,
      "aria-valuenow": formatNumber(volume),
      "aria-valuetext": `${formatNumber(volume)} millilitres`,
      style: "cursor: ns-resize;"
    }, [
      path(`M 344 ${bottomY - 2} L 376 ${bottomY - 2} L 370 ${bottomY + 22} L 350 ${bottomY + 22} Z`, {
        fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2
      }),
      rect(316, bottomY + 4, 88, 22, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      circle(360, stopcockY, 9, { fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      line(360, stopcockY, 398, stopcockY + 8, { stroke: "var(--inst-brass)", "stroke-width": 6, "stroke-linecap": "round" }),
      circle(398, stopcockY + 8, 8, { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      circle(398, stopcockY + 8, 2.5, { fill: "var(--inst-bezel)" }),
      path(`M 350 ${bottomY + 28} L 370 ${bottomY + 28} L 366 ${bottomY + 62} L 360 ${bottomY + 84} L 354 ${bottomY + 62} Z`, {
        fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2
      }),
      empty ? circle(360, bottomY + 91, 3, { fill: "var(--accent-primary)" }) : null
    ]);

    root.append(
      instrumentTitle("GRADUATED BURETTE", "0.05 mL LEAST COUNT \u2022 READ TO 0.05 mL"),
      rect(290, 74, 140, 22, { rx: 7, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(glassX, 94, glassW, 302, {
        "data-burette-glass": "true",
        rx: 12,
        fill: "var(--inst-glass-fill)",
        stroke: "var(--inst-glass-stroke)",
        "stroke-width": 3
      }),
      rect(308, 102, 5, 282, { rx: 2.5, fill: "var(--text-primary)", opacity: 0.16 }),
      rect(404, 102, 4, 280, { rx: 2, fill: "var(--text-primary)", opacity: 0.08 }),
      liquidPath ? path(liquidPath, { "data-burette-liquid": "true", fill: liquidColor, opacity: colored ? 0.94 : 0.58 }) : null,
      hasLiquid ? path(surfaceCurve, {
        "data-meniscus": "true",
        fill: "none",
        stroke: colored ? "var(--accent-amber)" : "var(--inst-face)",
        "stroke-width": colored ? 2.4 : 2.8,
        "stroke-linecap": "round"
      }) : null,
      ...ticks,
      stopcockG,
      loupeG,
      text("MENISCUS LOUPE \u2022 4\u00d7", lcx, lcy - loupeR - 14, {
        fill: "var(--text-secondary)",
        "font-size": 11,
        "font-family": MONO,
        "text-anchor": "middle"
      }),
      text(colored ? "UPPER EDGE" : "LOWER MENISCUS", lcx, 338, {
        fill: "var(--accent-amber)",
        "font-size": 15,
        "font-weight": 700,
        "font-family": MONO,
        "text-anchor": "middle"
      }),
      text(`${formatNumber(volume)} mL`, lcx, 366, {
        fill: "var(--text-primary)",
        "font-size": 22,
        "font-weight": 700,
        "font-family": MONO,
        "text-anchor": "middle"
      }),
      text(colored ? "Deeply colored: read upper edge" : "Aqueous colorless: read lower edge", 480, 536, {
        fill: "var(--text-secondary)",
        "font-size": 14,
        "text-anchor": "middle"
      })
    );

    function setVolume(next) {
      const clamped = clampNumber(roundToStep(next, BURETTE_LC_ML), 0, state.capacity, 0);
      if (Math.abs(clamped - state.volume) < 1e-9) return;
      render({ volume: clamped });
    }

    bag.on(stopcockG, "pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault?.();
      dragBaseVolume = state.volume;
      drag.start({
        handle: stopcockG,
        getSvg: () => currentSvg,
        event: e,
        onDrag: (_pt, info) => {
          const coarse = info.event && info.event.shiftKey ? 10 : 1;
          setVolume(dragBaseVolume + info.deltaX * BURETTE_LC_ML * coarse);
        }
      });
    });

    bag.on(stopcockG, "keydown", (e) => {
      const step = e.shiftKey ? 0.5 : BURETTE_LC_ML;
      if (e.key === "ArrowUp" || e.key === "ArrowRight") {
        e.preventDefault?.();
        setVolume(state.volume + step);
      } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
        e.preventDefault?.();
        setVolume(state.volume - step);
      } else if (e.key === "Home") {
        e.preventDefault?.();
        setVolume(0);
      } else if (e.key === "End") {
        e.preventDefault?.();
        setVolume(state.capacity);
      }
    });

    host.replaceChildren(root);
  }

  render();

  return {
    element: host,
    render,
    resize() {},
    destroy() {
      drag.destroy();
      bag.clear();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

// =========== mountConicalFlask ===========
function mountConicalFlask(container, initialState = {}) {
  let state = { fillLevel: 0.45, swirl: 0, solutionColor: "#3b82f6", ...initialState };
  const host = createHost(container);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  const cx = 480;
  const baseY = 430;
  const MAX_RISE = 290;

  function flaskWallsAtY(y) {
    if (y <= 240) return 58;
    if (y >= 430) return 190;
    return lerp(58, 190, (y - 240) / 190);
  }

  function liquidGeometry(fill) {
    const surfaceY = baseY - fill * MAX_RISE;
    const ys = [];
    for (let y = baseY; y > surfaceY + 0.001; y -= 4) ys.push(Math.max(y, surfaceY));
    if (!ys.length || Math.abs(ys[ys.length - 1] - surfaceY) > 0.01) ys.push(surfaceY);
    const half = (y) => Math.max(0, flaskWallsAtY(y) - 4);
    return { surfaceY, ys, half };
  }

  function buildLiquidPath(fill) {
    if (fill <= 0) return null;
    const { surfaceY, ys, half } = liquidGeometry(fill);
    const leftPts = ys.map((y) => `${(cx - half(y)).toFixed(1)} ${y.toFixed(1)}`);
    const rightPts = [...ys].reverse().map((y) => `${(cx + half(y)).toFixed(1)} ${y.toFixed(1)}`);
    const leftTopX = cx - half(surfaceY);
    const rightTopX = cx + half(surfaceY);
    const d = `M ${(cx - half(baseY)).toFixed(1)} ${baseY.toFixed(1)} L ${leftPts.join(" L ")} Q ${cx} ${(surfaceY + 14).toFixed(1)} ${rightTopX.toFixed(1)} ${surfaceY.toFixed(1)} L ${rightPts.slice(1).join(" L ")} Z`;
    return { d, leftTopX, rightTopX, surfaceY };
  }

  const canvas = createOverlayCanvas("Conical flask swirling liquid animation");

  function drawFlask(ctx, elapsedMs) {
    const fill = clamp(Number(state.fillLevel) || 0, 0, 1);
    if (fill <= 0) return;
    const swirl = clamp(Number(state.swirl) || 0, -1, 1);
    const { surfaceY, ys, half } = liquidGeometry(fill);
    // Clip strictly inside the liquid volume.
    ctx.beginPath();
    ctx.moveTo(cx - half(ys[0]), ys[0]);
    for (let i = 1; i < ys.length; i += 1) ctx.lineTo(cx - half(ys[i]), ys[i]);
    ctx.quadraticCurveTo(cx, surfaceY + 14, cx + half(surfaceY), surfaceY);
    for (let i = ys.length - 1; i >= 0; i -= 1) ctx.lineTo(cx + half(ys[i]), ys[i]);
    ctx.closePath();
    ctx.clip();

    const t = (elapsedMs || 0) / 1000;
    const primary = getCssVar("--accent-primary", "");
    const highlight = getCssVar("--text-primary", "");
    if (Math.abs(swirl) > 1e-6) {
      const dir = swirl >= 0 ? 1 : -1;
      for (let i = 0; i < 4; i += 1) {
        const y = surfaceY + 28 + i * 24;
        const phase = t * (1.7 + Math.abs(swirl) * 2.4) * dir + i * 1.35;
        const rx = (32 + i * 26) * (0.75 + 0.25 * Math.abs(swirl));
        const offset = Math.sin(phase) * (16 + 26 * Math.abs(swirl));
        ctx.globalAlpha = Math.min(0.85, 0.28 + Math.abs(swirl) * 0.42);
        if (primary) ctx.strokeStyle = primary;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(cx + offset, y, rx, 9 + i * 2, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    if (highlight) ctx.strokeStyle = highlight;
    ctx.globalAlpha = 0.3;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(cx - 44, surfaceY + 2);
    ctx.quadraticCurveTo(cx, surfaceY + 13, cx + 44, surfaceY + 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  const lifecycle = withCanvasLifecycle(canvas, makeCanvasDraw(drawFlask), { animate: true });
  const stopResize = observeCanvasResize(canvas, () => lifecycle.resize());

  function setSwirl(next) {
    const clamped = clampNumber(roundToStep(next, 0.05), -1, 1, 0);
    if (Math.abs(clamped - state.swirl) < 1e-9) return;
    render({ swirl: clamped });
  }

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...(patch && typeof patch === "object" ? patch : {}) };
    state.fillLevel = clampNumber(finiteNumber(state.fillLevel, 0.45), 0, 1, 0.45);
    state.swirl = clampNumber(roundToStep(finiteNumber(state.swirl, 0), 0.05), -1, 1, 0);
    state.solutionColor = typeof state.solutionColor === "string" && state.solutionColor ? state.solutionColor : "#3b82f6";

    const fill = state.fillLevel;
    const swirl = state.swirl;
    const solutionColor = state.solutionColor;
    const liquid = buildLiquidPath(fill);
    const root = styleSvg(svgRoot(VIEWBOX, `Conical flask ${Math.round(fill * 100)} percent filled with swirl ${swirl.toFixed(2)}`));
    currentSvg = root;

    // Outer borosilicate flask glass path (neck half-width 58, taper to 190 at y=430).
    const glassD = [
      `M ${cx - 58} 132`,
      `L ${cx - 58} 240`,
      `L ${cx - 190} 430`,
      "Q 288 442 302 442",
      "L 658 442",
      "Q 672 442 670 430",
      `L ${cx + 58} 240`,
      `L ${cx + 58} 132`,
      "Z"
    ].join(" ");

    // Graduation lines on flask body.
    const gradMarks = [];
    for (let i = 0; i < 4; i += 1) {
      const y = 430 - i * 28;
      const hw = flaskWallsAtY(y);
      gradMarks.push(
        line(cx + hw - 18, y, cx + hw - 4, y, { stroke: "var(--text-secondary)", "stroke-width": 1.1, opacity: 0.65 }),
        text(`${(i + 1) * 50}`, cx + hw - 22, y + 4, {
          fill: "var(--text-secondary)", "font-size": 9, "font-family": MONO, "text-anchor": "end", opacity: 0.8
        })
      );
    }

    const knobX = cx + swirl * 100;
    const swirlG = group({
      "data-interactive-handle": "flask-swirl",
      tabindex: "0",
      role: "slider",
      "aria-label": "Flask swirl intensity",
      "aria-valuemin": "-1",
      "aria-valuemax": "1",
      "aria-valuenow": swirl.toFixed(2),
      "aria-valuetext": `Swirl ${swirl.toFixed(2)}`,
      style: "cursor: ew-resize;"
    }, [
      rect(350, 466, 260, 40, { rx: 18, fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
      line(386, 486, 574, 486, { stroke: "var(--border-strong)", "stroke-width": 6, "stroke-linecap": "round" }),
      line(386, 486, knobX, 486, { stroke: "var(--accent-primary)", "stroke-width": 4, "stroke-linecap": "round", opacity: 0.85 }),
      circle(knobX, 486, 12, { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      circle(knobX, 486, 4, { fill: "var(--inst-bezel)" })
    ]);

    root.append(
      instrumentTitle("CONICAL FLASK", "250 mL \u2022 BORO 3.3 \u2022 SWIRL CONTROL"),
      path(glassD, { "data-flask-glass": "true", fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3.5 }),
      rect(cx - 66, 128, 132, 14, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      path(`M ${cx - 50} 146 L ${cx - 50} 238`, { stroke: "var(--text-primary)", "stroke-width": 5, opacity: 0.18, "stroke-linecap": "round" }),
      path(`M ${cx - 156} 406 L ${cx - 96} 290`, { stroke: "var(--text-primary)", "stroke-width": 4, opacity: 0.14, "stroke-linecap": "round" }),
      ...gradMarks,
      liquid ? path(liquid.d, { "data-flask-liquid": "true", fill: solutionColor, opacity: 0.72 }) : null,
      liquid ? path(`M ${liquid.leftTopX.toFixed(1)} ${liquid.surfaceY.toFixed(1)} Q ${cx} ${(liquid.surfaceY + 14).toFixed(1)} ${liquid.rightTopX.toFixed(1)} ${liquid.surfaceY.toFixed(1)}`, {
        "data-flask-surface": "true",
        fill: "none",
        stroke: "var(--text-primary)",
        "stroke-width": 2,
        opacity: 0.45
      }) : null,
      swirlG,
      text("SWIRL", 336, 491, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "end" }),
      text(`${swirl.toFixed(2)}`, 630, 491, { fill: "var(--accent-primary)", "font-size": 13, "font-family": MONO, "text-anchor": "start" }),
      text(`FILL ${Math.round(fill * 100)}%`, 70, 226, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO }),
      text(`VOLUME ${(fill * 250).toFixed(0)} mL / 250 mL`, 70, 246, { fill: "var(--text-primary)", "font-size": 12, "font-family": MONO })
    );

    bag.on(swirlG, "pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault?.();
      drag.start({
        handle: swirlG,
        getSvg: () => currentSvg,
        event: e,
        onDrag: (pt) => setSwirl((pt.x - cx) / 100)
      });
    });
    bag.on(swirlG, "keydown", (e) => {
      const step = e.shiftKey ? 0.25 : 0.05;
      if (e.key === "ArrowRight" || e.key === "ArrowUp") {
        e.preventDefault?.();
        setSwirl(state.swirl + step);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
        e.preventDefault?.();
        setSwirl(state.swirl - step);
      } else if (e.key === "Home") {
        e.preventDefault?.();
        setSwirl(-1);
      } else if (e.key === "End") {
        e.preventDefault?.();
        setSwirl(1);
      }
    });

    host.replaceChildren(root, canvas);
    lifecycle.stop();
    lifecycle.resize();
    if (fill > 0 && Math.abs(swirl) > 1e-6) lifecycle.start();
  }

  render();
  return {
    element: host,
    render,
    resize() { lifecycle.resize(); },
    destroy() {
      drag.destroy();
      bag.clear();
      lifecycle.destroy();
      stopResize();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

// =========== mountDropperBottle ===========
function mountDropperBottle(container, initialState = {}) {
  let state = { label: "DROPPER REAGENT", fillLevel: 0.72, liquidColor: "#cfe8ff", lifted: false, ...initialState };
  const host = createHost(container);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  let lastPointerToggle = 0;
  const cx = 480;
  const canvas = createOverlayCanvas("Falling droplets animation");

  function drawDropper(ctx, elapsedMs) {
    if (!state.lifted) return;
    const t = (elapsedMs || 0) / 1000;
    const dropColor = getCssVar("--accent-primary", "");
    const rimColor = getCssVar("--inst-glass-stroke", "");
    ctx.save();
    ctx.beginPath();
    ctx.rect(420, 414, 120, 54);
    ctx.clip();
    for (let i = 0; i < 3; i += 1) {
      const phase = (t * 0.95 + i * 0.34) % 1;
      const y = 421 + phase * 42;
      const x = cx + Math.sin((t + i) * 2.1) * 7;
      const rx = 4.4 + (i === 0 ? 1.4 : 0);
      if (dropColor) ctx.fillStyle = dropColor;
      ctx.globalAlpha = 0.85 * (1 - phase * 0.4);
      ctx.beginPath();
      ctx.ellipse(x, y, rx * 0.85, rx * 1.55, 0, 0, Math.PI * 2);
      ctx.fill();
      if (rimColor) {
        ctx.strokeStyle = rimColor;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  const lifecycle = withCanvasLifecycle(canvas, makeCanvasDraw(drawDropper), { animate: true });
  const stopResize = observeCanvasResize(canvas, () => lifecycle.resize());

  function toggleLifted() {
    render({ lifted: !state.lifted });
  }

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...(patch && typeof patch === "object" ? patch : {}) };
    state.fillLevel = clampNumber(finiteNumber(state.fillLevel, 0.72), 0, 1, 0.72);
    state.lifted = state.lifted === true;
    state.label = typeof state.label === "string" && state.label.trim() ? state.label.trim() : "DROPPER REAGENT";
    state.liquidColor = typeof state.liquidColor === "string" && state.liquidColor ? state.liquidColor : "#cfe8ff";
    const displayLabel = state.label.slice(0, 26).toUpperCase();
    const liquidColor = state.liquidColor;
    const lifted = state.lifted;
    const fill = state.fillLevel;

    const root = styleSvg(svgRoot(VIEWBOX, `Dropper bottle ${displayLabel}, ${Math.round(fill * 100)} percent full, ${lifted ? "lifted" : "seated"}`));
    currentSvg = root;

    const clipId = `dropper-bottle-clip-${++instanceCounter}`;
    const liquidTop = 400 - fill * 210;
    const droplet = lifted
      ? group({ "data-droplet": "forming" }, [
          path("M 480 421 C 488 435 490 445 480 451 C 470 445 472 435 480 421 Z", {
            "data-droplet-shape": "true",
            fill: liquidColor,
            opacity: 0.9,
            stroke: "var(--inst-glass-stroke)",
            "stroke-width": 1.2
          }),
          circle(480, 462, 3.5, { "data-droplet-drop": "true", fill: liquidColor, opacity: 0.8 })
        ])
      : null;

    const dropperShift = lifted ? -48 : 0;
    const dropperG = group({
      "data-interactive-handle": "dropper-toggle",
      tabindex: "0",
      role: "switch",
      "aria-label": "Lift dropper from bottle",
      "aria-checked": `${lifted}`,
      transform: `translate(0 ${dropperShift})`,
      style: "cursor: pointer;"
    }, [
      rect(452, 70, 56, 48, { rx: 18, fill: "var(--inst-copper)", stroke: "var(--inst-bezel)", "stroke-width": 2.5 }),
      path("M 464 80 Q 480 74 496 80", { fill: "none", stroke: "var(--text-primary)", "stroke-width": 2.5, opacity: 0.35, "stroke-linecap": "round" }),
      rect(466, 116, 28, 12, { rx: 3, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.5 }),
      path("M 472 128 L 472 344 L 480 376 L 488 344 L 488 128 Z", {
        fill: "var(--inst-glass-fill)",
        stroke: "var(--inst-glass-stroke)",
        "stroke-width": 2.5
      }),
      fill > 0 ? path("M 475 214 L 475 344 L 480 364 L 485 344 L 485 214 Z", { fill: liquidColor, opacity: 0.8 }) : null,
      line(478, 138, 478, 326, { stroke: "var(--text-primary)", "stroke-width": 1.6, opacity: 0.3 })
    ]);

    const statusText = lifted ? "DROPPER LIFTED \u2022 DROP FORMING" : "DROPPER SEATED IN BOTTLE";
    root.append(
      instrumentTitle("DROPPER BOTTLE", displayLabel),
      el("defs", {}, [
        el("clipPath", { id: clipId }, [
          path("M 406 204 Q 406 178 448 168 L 448 128 L 512 128 L 512 168 Q 554 178 554 204 L 554 396 Q 554 404 546 404 L 414 404 Q 406 404 406 396 Z")
        ])
      ]),
      // Bottle outer glass, bottom at y=410
      path("M 400 204 Q 400 174 448 166 L 448 122 L 512 122 L 512 166 Q 560 174 560 204 L 560 394 Q 560 410 544 410 L 416 410 Q 400 410 400 394 Z", {
        "data-bottle-glass": "true",
        fill: "var(--inst-glass-fill)",
        stroke: "var(--inst-glass-stroke)",
        "stroke-width": 3.5
      }),
      rect(438, 110, 84, 16, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      fill > 0 ? group({ "clip-path": `url(#${clipId})` }, [
        path(`M 402 ${liquidTop.toFixed(1)} Q 480 ${(liquidTop + 10).toFixed(1)} 558 ${liquidTop.toFixed(1)} L 558 406 L 402 406 Z`, {
          "data-bottle-liquid": "true",
          fill: liquidColor,
          opacity: 0.72
        }),
        path(`M 402 ${liquidTop.toFixed(1)} Q 480 ${(liquidTop + 10).toFixed(1)} 558 ${liquidTop.toFixed(1)}`, {
          fill: "none",
          stroke: "var(--text-primary)",
          "stroke-width": 2,
          opacity: 0.35
        })
      ]) : null,
      path("M 412 208 L 412 384", { stroke: "var(--text-primary)", "stroke-width": 5, opacity: 0.16, "stroke-linecap": "round" }),
      path("M 548 214 L 548 386", { stroke: "var(--text-primary)", "stroke-width": 3, opacity: 0.1, "stroke-linecap": "round" }),
      dropperG,
      // Label band on bottle (drawn above the dropper stem for legibility)
      rect(418, 274, 124, 62, { rx: 6, fill: "var(--inst-face)", opacity: 0.94, stroke: "var(--inst-bezel-light)", "stroke-width": 1.4 }),
      text(displayLabel.slice(0, 18), cx, 304, {
        fill: "var(--inst-ink)", "font-size": 12, "font-weight": 700, "font-family": MONO, "text-anchor": "middle"
      }),
      text("REAGENT", cx, 324, { fill: "var(--inst-bezel)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      droplet,
      text(lifted ? "\u2191 LIFTED" : "\u2193 SEATED", cx, 492, {
        fill: lifted ? "var(--accent-amber)" : "var(--text-secondary)",
        "font-size": 11,
        "font-family": MONO,
        "text-anchor": "middle"
      }),
      text(statusText, cx, 516, {
        "data-status": "dropper",
        fill: lifted ? "var(--accent-amber)" : "var(--text-secondary)",
        "font-size": 11,
        "font-family": MONO,
        "text-anchor": "middle"
      })
    );

    bag.on(dropperG, "pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault?.();
      lastPointerToggle = Date.now();
      toggleLifted();
    });
    bag.on(dropperG, "click", (e) => {
      if (Date.now() - lastPointerToggle < 350) return;
      e.preventDefault?.();
      toggleLifted();
    });
    bag.on(dropperG, "keydown", (e) => {
      if (e.key === " " || e.key === "Enter" || e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") {
        e.preventDefault?.();
        toggleLifted();
      }
    });

    host.replaceChildren(root, canvas);
    lifecycle.stop();
    lifecycle.resize();
    if (lifted) lifecycle.start();
  }

  render();
  return {
    element: host,
    render,
    resize() { lifecycle.resize(); },
    destroy() {
      drag.destroy();
      bag.clear();
      lifecycle.destroy();
      stopResize();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

// =========== mountVolumetricPipette ===========
function mountVolumetricPipette(container, initialState = {}) {
  let state = { volume: 25, delivered: false, ...initialState };
  const host = createHost(container);
  const bag = createListenerBag();
  let currentSvg = null;
  const cx = 480;

  function toggleDelivered() {
    render({ delivered: !state.delivered });
  }

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...(patch && typeof patch === "object" ? patch : {}) };
    state.volume = Math.round(clampNumber(finiteNumber(state.volume, 25), 1, 100, 25));
    state.delivered = state.delivered === true;
    const { volume, delivered } = state;

    const root = styleSvg(svgRoot(VIEWBOX, `Volumetric pipette ${volume} millilitres, ${delivered ? "delivered" : "filled"}`));
    root.setAttribute("data-delivered", delivered ? "true" : "false");
    currentSvg = root;

    const glassD = "M 472 128 L 472 164 Q 440 176 440 214 Q 440 252 472 264 L 472 428 L 480 448 L 488 428 L 488 264 Q 520 252 520 214 Q 520 176 488 164 L 488 128 Z";
    const liquidD = "M 475 146 L 475 165 Q 445 177 445 214 Q 445 249 475 261 L 475 425 L 480 443 L 485 425 L 485 261 Q 515 249 515 214 Q 515 177 485 165 L 485 146 Z";

    const bulbG = group({
      "data-interactive-handle": "pipette-deliver",
      tabindex: "0",
      role: "switch",
      "aria-label": "Toggle pipette delivery",
      "aria-checked": `${delivered}`,
      style: "cursor: pointer;"
    }, [
      path("M 456 72 Q 456 58 480 58 Q 504 58 504 72 L 500 104 Q 496 116 480 116 Q 464 116 460 104 Z", {
        fill: "var(--inst-copper)",
        stroke: "var(--inst-bezel)",
        "stroke-width": 2.5
      }),
      path("M 466 72 Q 480 64 494 72", {
        fill: "none",
        stroke: "var(--text-primary)",
        "stroke-width": 2.5,
        opacity: 0.35,
        "stroke-linecap": "round"
      }),
      rect(466, 114, 28, 12, { rx: 3, fill: "var(--inst-bezel)", stroke: "var(--inst-brass)", "stroke-width": 1.5 })
    ]);

    root.append(
      instrumentTitle("VOLUMETRIC PIPETTE", `${volume} mL \u2022 SINGLE MARK \u2022 TO DELIVER`),
      path(glassD, {
        "data-pipette-glass": "true",
        fill: "var(--inst-glass-fill)",
        stroke: "var(--inst-glass-stroke)",
        "stroke-width": 3
      }),
      delivered ? null : path(liquidD, {
        "data-pipette-liquid": "true",
        fill: "var(--accent-negative)",
        opacity: 0.5
      }),
      delivered ? null : line(475, 146, 485, 146, { stroke: "var(--accent-primary)", "stroke-width": 2.4 }),
      path("M 458 190 Q 450 214 458 238", {
        fill: "none",
        stroke: "var(--text-primary)",
        "stroke-width": 4,
        opacity: 0.3,
        "stroke-linecap": "round"
      }),
      path("M 475 278 L 475 410", {
        fill: "none",
        stroke: "var(--text-primary)",
        "stroke-width": 2,
        opacity: 0.24,
        "stroke-linecap": "round"
      }),
      line(464, 146, 496, 146, { stroke: "var(--accent-positive)", "stroke-width": 2.2 }),
      text(`${volume} mL`, 506, 151, {
        fill: "var(--accent-positive)",
        "font-size": 15,
        "font-weight": 700,
        "font-family": MONO,
        "text-anchor": "start"
      }),
      text(delivered ? "DELIVERED" : "PRESS BULB", 446, 90, {
        fill: delivered ? "var(--accent-primary)" : "var(--text-secondary)",
        "font-size": 12,
        "font-family": MONO,
        "text-anchor": "end"
      }),
      bulbG,
      delivered ? circle(480, 457, 4.2, {
        "data-pipette-drop": "true",
        fill: "var(--accent-primary)",
        opacity: 0.9
      }) : null,
      text(delivered ? "DELIVERED \u2022 FREE DRAINAGE (DO NOT BLOW OUT)" : "FILLED TO CALIBRATION MARK \u2022 READY TO DELIVER", cx, 520, {
        "data-status": "pipette",
        fill: delivered ? "var(--accent-primary)" : "var(--text-secondary)",
        "font-size": 14,
        "font-family": MONO,
        "text-anchor": "middle"
      })
    );

    bag.on(bulbG, "click", (e) => {
      e.preventDefault?.();
      toggleDelivered();
    });
    bag.on(bulbG, "keydown", (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault?.();
        toggleDelivered();
      } else if (e.key === "ArrowUp" || e.key === "ArrowRight") {
        e.preventDefault?.();
        if (!state.delivered) toggleDelivered();
      } else if (e.key === "ArrowDown" || e.key === "ArrowLeft") {
        e.preventDefault?.();
        if (state.delivered) toggleDelivered();
      }
    });

    host.replaceChildren(root);
  }

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() {
      bag.clear();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

// =========== mountTestTubeRack ===========
function mountTestTubeRack(container, initialState = {}) {
  let state = {
    tubes: 3,
    fillColors: ["#60a5fa", "#f59e0b", "#22c55e"],
    activeTube: 1,
    ...initialState
  };
  const host = createHost(container);
  const bag = createListenerBag();
  let currentSvg = null;
  const cx = 480;

  function normalize() {
    state.tubes = Math.round(clampNumber(finiteNumber(state.tubes, 3), 1, 6, 3));
    const colors = Array.isArray(state.fillColors)
      ? state.fillColors.filter((color) => typeof color === "string" && color.trim()).slice(0, 6)
      : [];
    state.fillColors = colors.length ? colors : ["#60a5fa", "#f59e0b", "#22c55e"];
    state.activeTube = Math.round(clampNumber(finiteNumber(state.activeTube, 1), 1, state.tubes, 1));
  }

  function selectTube(next) {
    const target = ((Math.round(next) - 1) % state.tubes + state.tubes) % state.tubes + 1;
    if (target === state.activeTube) return;
    render({ activeTube: target });
  }

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...(patch && typeof patch === "object" ? patch : {}) };
    normalize();
    const { tubes, fillColors, activeTube } = state;
    const activeIndex = activeTube - 1;

    const root = styleSvg(svgRoot(VIEWBOX, `Test tube rack holding ${tubes} tubes, active tube ${activeTube}`));
    root.setAttribute("data-active-tube", String(activeTube));
    currentSvg = root;

    const spacing = tubes === 1 ? 0 : Math.min(150, 560 / (tubes - 1));
    const tubeXs = Array.from({ length: tubes }, (_, index) => cx + (index - (tubes - 1) / 2) * spacing);

    root.append(
      instrumentTitle("TEST TUBE RACK", "BOROSILICATE \u2022 INDEPENDENT SAMPLE HOLDERS"),
      rect(262, 474, 436, 12, { rx: 6, fill: "var(--bg-app)", opacity: 0.45 }),
      // Back rail and side posts sit behind the tubes.
      rect(150, 196, 660, 24, { rx: 8, fill: "var(--inst-wood)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
      line(160, 200, 800, 200, { stroke: "var(--inst-brass)", "stroke-width": 1.4, opacity: 0.35 }),
      rect(150, 196, 22, 214, { rx: 6, fill: "var(--inst-wood)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
      rect(788, 196, 22, 214, { rx: 6, fill: "var(--inst-wood)", stroke: "var(--border-strong)", "stroke-width": 1.5 })
    );

    let activeHandle = null;
    const tubeGroups = [];
    for (let index = 0; index < tubes; index += 1) {
      const x = tubeXs[index];
      const color = fillColors[index % fillColors.length];
      const isActive = index === activeIndex;
      const lift = isActive ? -14 : 0;
      const children = [
        isActive ? rect(x - 36, 96, 72, 322, {
          rx: 30,
          fill: "none",
          stroke: "var(--accent-primary)",
          "stroke-width": 1.6,
          "stroke-dasharray": "6 5",
          opacity: 0.7
        }) : null,
        path(`M ${x - 26} 112 L ${x - 26} 372 A 26 26 0 0 0 ${x + 26} 372 L ${x + 26} 112`, {
          fill: "var(--inst-glass-fill)",
          stroke: "var(--inst-glass-stroke)",
          "stroke-width": 3
        }),
        path(`M ${x - 22} 268 L ${x - 22} 372 A 22 22 0 0 0 ${x + 22} 372 L ${x + 22} 268 Q ${x} 278 ${x - 22} 268 Z`, {
          "data-tube-liquid": String(index + 1),
          fill: color,
          opacity: 0.78
        }),
        path(`M ${x - 22} 268 Q ${x} 278 ${x + 22} 268`, {
          fill: "none",
          stroke: "var(--text-primary)",
          "stroke-width": 1.6,
          opacity: 0.35
        }),
        line(x - 14, 132, x - 14, 252, {
          stroke: "var(--text-primary)",
          "stroke-width": 4,
          opacity: 0.2,
          "stroke-linecap": "round"
        }),
        rect(x - 30, 104, 60, 14, {
          rx: 5,
          fill: "var(--inst-glass-fill)",
          stroke: isActive ? "var(--accent-primary)" : "var(--inst-glass-stroke)",
          "stroke-width": isActive ? 2.6 : 2
        }),
        text(`T${index + 1}`, x, 448, {
          fill: isActive ? "var(--accent-primary)" : "var(--text-secondary)",
          "font-size": 13,
          "font-weight": isActive ? 700 : 500,
          "font-family": MONO,
          "text-anchor": "middle"
        })
      ];
      const attrs = isActive
        ? {
            "data-interactive-handle": "rack-select",
            "data-active-tube": String(index + 1),
            tabindex: "0",
            role: "slider",
            "aria-label": "Active test tube",
            "aria-valuemin": "1",
            "aria-valuemax": `${tubes}`,
            "aria-valuenow": `${index + 1}`,
            "aria-valuetext": `Test tube ${index + 1}`,
            transform: `translate(0 ${lift})`,
            style: "cursor: pointer;"
          }
        : {
            "data-tube": String(index + 1),
            "data-active-tube": "false",
            transform: `translate(0 ${lift})`,
            style: "cursor: pointer;"
          };
      const tubeG = group(attrs, children);
      tubeGroups.push(tubeG);
      if (isActive) activeHandle = tubeG;
    }
    root.append(...tubeGroups);

    // Front rails and wooden base sit in front of the tube stems.
    root.append(
      rect(150, 316, 660, 24, { rx: 7, fill: "var(--inst-wood)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
      line(160, 320, 800, 320, { stroke: "var(--inst-brass)", "stroke-width": 1.4, opacity: 0.35 }),
      rect(136, 386, 688, 26, { rx: 8, fill: "var(--inst-wood)", stroke: "var(--border-strong)", "stroke-width": 1.8 }),
      line(148, 391, 812, 391, { stroke: "var(--inst-brass)", "stroke-width": 1.4, opacity: 0.3 }),
      rect(164, 412, 38, 12, { rx: 4, fill: "var(--inst-wood)", stroke: "var(--border-strong)", "stroke-width": 1.2 }),
      rect(758, 412, 38, 12, { rx: 4, fill: "var(--inst-wood)", stroke: "var(--border-strong)", "stroke-width": 1.2 }),
      text(`ACTIVE TUBE T${activeTube} \u2022 ${tubes} TUBE${tubes > 1 ? "S" : ""} ON RACK`, cx, 516, {
        "data-status": "rack",
        fill: "var(--accent-primary)",
        "font-size": 14,
        "font-family": MONO,
        "text-anchor": "middle"
      })
    );

    for (let index = 0; index < tubes; index += 1) {
      const tubeG = tubeGroups[index];
      if (index === activeIndex) {
        bag.on(tubeG, "click", (e) => {
          e.preventDefault?.();
          selectTube(activeIndex + 2 > tubes ? 1 : activeIndex + 2);
        });
        bag.on(tubeG, "keydown", (e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowUp" || e.key === "Enter" || e.key === " ") {
            e.preventDefault?.();
            selectTube(activeIndex + 2 > tubes ? 1 : activeIndex + 2);
          } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
            e.preventDefault?.();
            selectTube(activeIndex <= 0 ? tubes : activeIndex);
          } else if (e.key === "Home") {
            e.preventDefault?.();
            selectTube(1);
          } else if (e.key === "End") {
            e.preventDefault?.();
            selectTube(tubes);
          }
        });
      } else {
        bag.on(tubeG, "click", (e) => {
          e.preventDefault?.();
          selectTube(index + 1);
        });
      }
    }

    host.replaceChildren(root);
  }

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() {
      bag.clear();
      host.remove();
    },
    getState: () => ({ ...state, fillColors: [...state.fillColors] })
  };
}

// =========== mountBunsenBurner ===========
function mountBunsenBurner(container, initialState = {}) {
  let state = { flame: true, airOpening: 0.65, ...initialState };
  const host = createHost(container);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  let dragBaseAir = 0;
  let disposed = false;
  const cx = 480;
  const canvas = createOverlayCanvas("Animated Bunsen burner flame");

  function drawBurner(ctx, elapsedMs) {
    if (!state.flame || disposed) return;
    const t = (elapsedMs || 0) / 1000;
    const openness = clampNumber(state.airOpening, 0, 1, 0);
    const baseY = 288;
    const flicker = Math.sin(t * 8.5) * 3.5 + Math.sin(t * 5.1 + 1.3) * 2.2;
    const flameH = 88 + openness * 118 + flicker * 0.4;
    const swayX = Math.sin(t * 6.4) * (5 + openness * 4);
    const outer = getCssVar(openness >= 0.45 ? "--accent-negative" : "--accent-amber", "");
    const mid = getCssVar(openness >= 0.45 ? "--accent-primary" : "--accent-amber", "");
    const core = getCssVar("--inst-face", "");

    ctx.save();
    ctx.beginPath();
    ctx.rect(360, 58, 240, 238);
    ctx.clip();

    if (outer) {
      ctx.fillStyle = outer;
      ctx.globalAlpha = 0.78;
      ctx.beginPath();
      ctx.moveTo(cx - 20, baseY);
      ctx.bezierCurveTo(cx - 40, baseY - flameH * 0.34, cx - 14 + swayX, baseY - flameH * 0.72, cx + swayX, baseY - flameH);
      ctx.bezierCurveTo(cx + 16 + swayX * 0.6, baseY - flameH * 0.7, cx + 40, baseY - flameH * 0.32, cx + 20, baseY);
      ctx.closePath();
      ctx.fill();
    }
    if (mid) {
      ctx.fillStyle = mid;
      ctx.globalAlpha = 0.86;
      const midH = flameH * 0.72;
      ctx.beginPath();
      ctx.moveTo(cx - 14, baseY);
      ctx.bezierCurveTo(cx - 26, baseY - midH * 0.36, cx - 8 + swayX * 0.8, baseY - midH * 0.76, cx + swayX * 0.8, baseY - midH);
      ctx.bezierCurveTo(cx + 12 + swayX * 0.5, baseY - midH * 0.72, cx + 26, baseY - midH * 0.34, cx + 14, baseY);
      ctx.closePath();
      ctx.fill();
    }
    if (core) {
      ctx.fillStyle = core;
      ctx.globalAlpha = 0.65;
      const innerH = flameH * (openness >= 0.45 ? 0.42 : 0.3);
      ctx.beginPath();
      ctx.moveTo(cx - 8, baseY);
      ctx.quadraticCurveTo(cx - 13, baseY - innerH * 0.55, cx + swayX * 0.3, baseY - innerH);
      ctx.quadraticCurveTo(cx + 13, baseY - innerH * 0.55, cx + 8, baseY);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  const lifecycle = withCanvasLifecycle(canvas, makeCanvasDraw(drawBurner), { animate: true });
  const stopResize = observeCanvasResize(canvas, () => lifecycle.resize());

  function setAir(next) {
    const value = clampNumber(roundToStep(next, 0.01), 0, 1, state.airOpening);
    if (Math.abs(value - state.airOpening) < 1e-9) return;
    render({ airOpening: value });
  }

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...(patch && typeof patch === "object" ? patch : {}) };
    state.flame = state.flame !== false;
    state.airOpening = clampNumber(roundToStep(finiteNumber(state.airOpening, 0.65), 0.01), 0, 1, 0.65);
    const { flame, airOpening } = state;
    const pct = Math.round(airOpening * 100);
    const flameMode = airOpening >= 0.5 ? "OXIDISING / BLUE FLAME" : "YELLOW SAFETY FLAME";

    const root = styleSvg(svgRoot(VIEWBOX, `Bunsen burner ${flame ? "lit" : "off"}, air opening ${pct} percent`));
    currentSvg = root;

    const holes = [];
    for (let i = 0; i < 4; i += 1) {
      holes.push(circle(460 + i * 14, 359, 3.2, {
        fill: "var(--inst-bezel)",
        opacity: i < 1 + Math.round(airOpening * 3) ? 0.85 : 0.3
      }));
    }

    const airG = group({
      "data-interactive-handle": "bunsen-air",
      tabindex: "0",
      role: "slider",
      "aria-label": "Burner air opening",
      "aria-valuemin": "0",
      "aria-valuemax": "1",
      "aria-valuenow": airOpening.toFixed(2),
      "aria-valuetext": `${pct} percent air opening`,
      style: "cursor: ew-resize;"
    }, [
      rect(446, 344, 68, 30, { rx: 7, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2.5 }),
      rect(450, 349, 4, 20, { rx: 2, fill: "var(--inst-face)", opacity: 0.35 }),
      rect(506, 349, 4, 20, { rx: 2, fill: "var(--inst-face)", opacity: 0.35 }),
      ...holes
    ]);

    root.append(
      instrumentTitle("BUNSEN BURNER", "NATURAL GAS \u2022 AIR-REGULATED FLAME"),
      rect(230, 458, 500, 20, { rx: 9, fill: "var(--inst-wood)", stroke: "var(--border-strong)", "stroke-width": 1.5 }),
      rect(260, 478, 440, 8, { rx: 4, fill: "var(--bg-app)", opacity: 0.45 }),
      path("M 404 460 L 424 430 L 536 430 L 556 460 Z", {
        fill: "var(--inst-bezel)",
        stroke: "var(--inst-bezel-light)",
        "stroke-width": 2
      }),
      rect(416, 424, 128, 14, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.8 }),
      rect(460, 298, 40, 132, { rx: 5, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(465, 302, 6, 124, { rx: 3, fill: "var(--inst-face)", opacity: 0.22 }),
      rect(490, 302, 5, 124, { rx: 2.5, fill: "var(--bg-app)", opacity: 0.22 }),
      rect(452, 284, 56, 18, { rx: 6, fill: "var(--inst-bezel-light)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      path("M 500 396 L 640 396 Q 664 396 664 420 L 664 446 L 642 446 L 642 422 Q 642 414 634 414 L 500 414 Z", {
        fill: "var(--inst-bezel)",
        stroke: "var(--inst-bezel-light)",
        "stroke-width": 2
      }),
      rect(638, 434, 28, 14, { rx: 3, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.5 }),
      line(448, 384, 512, 384, { stroke: "var(--border-strong)", "stroke-width": 4, "stroke-linecap": "round" }),
      line(448, 384, 448 + 64 * airOpening, 384, { stroke: "var(--accent-primary)", "stroke-width": 4, "stroke-linecap": "round" }),
      airG,
      line(360, 359, 444, 359, { stroke: "var(--border-strong)", "stroke-width": 1.2 }),
      circle(444, 359, 2.5, { fill: "var(--border-strong)" }),
      text("AIR COLLAR", 352, 355, {
        fill: "var(--text-secondary)",
        "font-size": 12,
        "font-family": MONO,
        "text-anchor": "end"
      }),
      text(`${pct}%`, 352, 372, {
        fill: "var(--accent-primary)",
        "font-size": 13,
        "font-weight": 700,
        "font-family": MONO,
        "text-anchor": "end"
      }),
      line(666, 438, 704, 420, { stroke: "var(--border-strong)", "stroke-width": 1.2 }),
      circle(666, 438, 2.5, { fill: "var(--border-strong)" }),
      text("GAS INLET", 710, 418, {
        fill: "var(--text-secondary)",
        "font-size": 12,
        "font-family": MONO
      }),
      text(flame ? `AIR OPENING ${pct}% \u2022 ${flameMode}` : "FLAME OFF", cx, 524, {
        "data-status": "burner",
        fill: flame ? (airOpening >= 0.5 ? "var(--accent-primary)" : "var(--accent-amber)") : "var(--accent-fault)",
        "font-size": 14,
        "font-family": MONO,
        "text-anchor": "middle"
      })
    );

    bag.on(airG, "pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault?.();
      dragBaseAir = state.airOpening;
      drag.start({
        handle: airG,
        getSvg: () => currentSvg,
        event: e,
        onDrag: (_pt, info) => setAir(dragBaseAir + info.deltaX / 240)
      });
    });
    bag.on(airG, "keydown", (e) => {
      const step = e.shiftKey ? 0.1 : 0.05;
      if (e.key === "ArrowRight" || e.key === "ArrowUp") {
        e.preventDefault?.();
        setAir(state.airOpening + step);
      } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
        e.preventDefault?.();
        setAir(state.airOpening - step);
      } else if (e.key === "Home") {
        e.preventDefault?.();
        setAir(0);
      } else if (e.key === "End") {
        e.preventDefault?.();
        setAir(1);
      }
    });

    host.replaceChildren(root, canvas);
    lifecycle.stop();
    lifecycle.resize();
    if (flame) lifecycle.start();
  }

  function start() {
    if (disposed) return;
    if (state.flame) lifecycle.start();
    else lifecycle.resize();
  }

  function stop() {
    lifecycle.stop();
  }

  render();
  return {
    element: host,
    render,
    resize() { lifecycle.resize(); },
    start,
    stop,
    destroy() {
      disposed = true;
      drag.destroy();
      bag.clear();
      lifecycle.destroy();
      stopResize();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

// =========================================================================
// S3-03: Upgraded Chemistry Instruments (6)
// =========================================================================
export { mountGraduatedBurette, mountConicalFlask, mountDropperBottle, mountVolumetricPipette, mountTestTubeRack, mountBunsenBurner, mountpHStripComparator, mountDigitalBalance, mountThermometerCalorimeter, mountChromatographyJar, mountBeakerCrossRig }

// =========================================================================
// S3-07: Missing Chemistry Instruments (5)
// =========================================================================

const PH_SWATCHES = [
  "#b71c1c", "#d32f2f", "#e64a19", "#f57c00", "#fbc02d",
  "#cddc39", "#7cb342", "#2e7d32", "#00897b", "#00acc1",
  "#1e88e5", "#3949ab", "#5e35b1", "#6a1b9a", "#4a148c"
];

function classifyPh(ph) {
  if (ph < 3) return "STRONG ACID";
  if (ph < 6.5) return "WEAK ACID";
  if (ph <= 7.5) return "NEUTRAL";
  if (ph <= 11) return "WEAK BASE";
  return "STRONG BASE";
}

function phColorFor(ph) {
  const clamped = clampNumber(ph, 0, 14, 7);
  const idx = Math.round(clamped);
  return PH_SWATCHES[clamp(idx, 0, 14)];
}

function mountpHStripComparator(container, initialState = {}) {
  let state = { ph: 7, sampleLabel: "Unknown Solution", ...initialState };
  const host = createHost(container);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.ph = roundToStep(clampNumber(state.ph, 0, 14, 7), 0.5);
    const swatchColor = phColorFor(state.ph);
    const kind = classifyPh(state.ph);
    const root = styleSvg(svgRoot(VIEWBOX, `pH strip comparator reading pH ${state.ph.toFixed(1)} (${kind})`));
    currentSvg = root;

    const stripX = 110;
    const swW = 46;
    const swGap = 4;
    const totalW = 15 * swW + 14 * swGap;
    const startX = (960 - totalW) / 2;
    const pointerX = startX + (state.ph / 14) * (totalW - swW) + swW / 2;

    const swatches = PH_SWATCHES.map((col, idx) => {
      const sx = startX + idx * (swW + swGap);
      const isSelected = Math.round(state.ph) === idx;
      return group({}, [
        rect(sx, 286, swW, 92, {
          rx: 5,
          fill: col,
          stroke: isSelected ? "var(--inst-face)" : "var(--inst-bezel)",
          "stroke-width": isSelected ? 3.5 : 1.2
        }),
        text(String(idx), sx + swW / 2, 404, {
          fill: isSelected ? "var(--accent-primary)" : "var(--text-secondary)",
          "font-size": 12,
          "font-weight": isSelected ? 700 : 500,
          "font-family": MONO,
          "text-anchor": "middle"
        })
      ]);
    });

    const handleG = group({
      "data-interactive-handle": "ph-selector",
      tabindex: "0",
      role: "slider",
      "aria-label": "pH comparator value",
      "aria-valuemin": "0",
      "aria-valuemax": "14",
      "aria-valuenow": state.ph.toFixed(1),
      style: "cursor: ew-resize;"
    }, [
      rect(pointerX - 24, 154, 48, 114, { rx: 6, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(pointerX - 20, 214, 40, 50, { rx: 4, fill: swatchColor, stroke: "var(--inst-bezel)", "stroke-width": 1.2, "data-ph-strip": "true" }),
      path(`M ${pointerX - 8} 274 L ${pointerX + 8} 274 L ${pointerX} 285 Z`, { fill: "var(--accent-amber)" })
    ]);

    const setPh = (next) => {
      const snapped = roundToStep(clampNumber(next, 0, 14, 7), 0.5);
      if (Math.abs(snapped - state.ph) < 1e-9) return;
      render({ ph: snapped });
    };

    bindSliderHandle(bag, drag, handleG, () => currentSvg, {
      step: 0.5,
      coarseStep: 1,
      onDrag(pt) {
        const frac = clamp((pt.x - (startX + swW / 2)) / (totalW - swW), 0, 1);
        setPh(frac * 14);
      },
      onKeyStep(delta) {
        if (delta === "min") setPh(0);
        else if (delta === "max") setPh(14);
        else setPh(state.ph + delta);
      }
    });

    root.append(
      instrumentTitle("pH STRIP COMPARATOR", "UNIVERSAL INDICATOR • pH 0–14 COLOR CHART"),
      rect(65, 66, 830, 52, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(`pH = ${state.ph.toFixed(1)}   •   ${kind}   •   ${String(state.sampleLabel || "Sample")}`, 480, 98, {
        fill: "var(--accent-primary)", "font-size": 15, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      rect(startX - 18, 270, totalW + 36, 152, { rx: 12, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      ...swatches,
      handleG,
      line(stripX, 464, 960 - stripX, 464, { stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
      text("ACIDIC (0–6)", 190, 492, { fill: "var(--accent-fault)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text("NEUTRAL (7)", 480, 492, { fill: "var(--accent-success)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text("BASIC (8–14)", 770, 492, { fill: "var(--accent-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text("Drag dipped strip or use ←/→ to match color chart", 480, 526, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );

    host.replaceChildren(root);
    return { ...state };
  }

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() { drag.destroy(); bag.clear(); host.remove(); },
    getState: () => ({ ...state })
  };
}

function mountDigitalBalance(container, initialState = {}) {
  let state = { massG: 12.45, tareOffsetG: 0, maxCapacityG: 500, ...initialState };
  const host = createHost(container);
  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.maxCapacityG = clampNumber(state.maxCapacityG, 10, 2000, 500);
    state.massG = clampNumber(state.massG, 0, state.maxCapacityG, 0);
    state.tareOffsetG = clampNumber(state.tareOffsetG, 0, state.maxCapacityG, 0);
    const displayG = state.massG - state.tareOffsetG;
    const overload = state.massG >= state.maxCapacityG - 1e-6;
    const panDrop = clamp((state.massG / state.maxCapacityG) * 14, 0, 14);
    state = { ...state, displayG };

    const root = styleSvg(svgRoot(VIEWBOX, `Digital balance reading ${displayG.toFixed(3)} grams`));
    currentSvg = root;

    const massHandle = group({
      "data-interactive-handle": "balance-mass",
      tabindex: "0",
      role: "slider",
      "aria-label": "Sample mass on pan",
      "aria-valuemin": "0",
      "aria-valuemax": String(state.maxCapacityG),
      "aria-valuenow": state.massG.toFixed(2),
      style: "cursor: ns-resize;"
    }, [
      rect(348, 178 + panDrop, 264, 18, { rx: 8, fill: "var(--inst-bezel-light)", stroke: "var(--inst-face)", "stroke-width": 1.6 }),
      rect(462, 196 + panDrop, 36, 36 - panDrop, { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5 }),
      state.massG > 0.01 ? rect(430, 134 + panDrop, 100, 44, { rx: 8, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 }) : null,
      state.massG > 0.01 ? text(`${state.massG.toFixed(2)} g`, 480, 162 + panDrop, { fill: "var(--inst-ink)", "font-size": 13, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }) : null
    ]);

    const tareBtn = group({
      "data-interactive-handle": "balance-tare",
      tabindex: "0",
      role: "button",
      "aria-label": "Tare balance",
      style: "cursor: pointer;"
    }, [
      rect(606, 314, 102, 46, { rx: 10, fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      text("TARE", 657, 343, { fill: "var(--inst-ink)", "font-size": 14, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" })
    ]);

    const setMass = (next) => {
      const clamped = roundToStep(clampNumber(next, 0, state.maxCapacityG, 0), 0.05);
      if (Math.abs(clamped - state.massG) < 1e-9) return;
      render({ massG: clamped });
    };

    bindSliderHandle(bag, drag, massHandle, () => currentSvg, {
      step: 0.5,
      coarseStep: 5,
      onDrag(pt, meta) {
        setMass(state.massG + meta.deltaY * 0.4);
      },
      onKeyStep(delta) {
        if (delta === "min") setMass(0);
        else if (delta === "max") setMass(state.maxCapacityG);
        else setMass(state.massG + delta);
      }
    });

    bag.on(tareBtn, "click", () => render({ tareOffsetG: state.massG }));
    bag.on(tareBtn, "keydown", (e) => {
      if (e.key === " " || e.key === "Enter") {
        e.preventDefault?.();
        render({ tareOffsetG: state.massG });
      }
    });

    root.append(
      instrumentTitle("DIGITAL BALANCE", `ANALYTICAL PAN BALANCE • 0–${state.maxCapacityG} g (0.001 g)`),
      // Bench surface
      rect(100, 444, 760, 28, { rx: 8, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      // Balance feet
      rect(226, 428, 44, 16, { rx: 4, fill: "var(--inst-bezel)" }),
      rect(690, 428, 44, 16, { rx: 4, fill: "var(--inst-bezel)" }),
      // Main chassis
      rect(200, 232, 560, 198, { rx: 24, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
      // LCD readout screen
      rect(246, 286, 332, 102, { rx: 12, fill: "var(--bg-app)", stroke: "var(--border-strong)", "stroke-width": 2 }),
      text(state.tareOffsetG > 0 ? "NET • TARE ACTIVE" : "GROSS MASS", 268, 314, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO }),
      text(overload ? "MAX LOAD" : `${displayG.toFixed(3)} g`, 554, 362, {
        fill: overload ? "var(--accent-fault)" : "var(--accent-primary)",
        "font-size": 36, "font-weight": 700, "font-family": MONO, "text-anchor": "end", class: "telemetry"
      }),
      massHandle,
      tareBtn,
      text(`TARE OFFSET: ${state.tareOffsetG.toFixed(3)} g`, 480, 514, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );

    host.replaceChildren(root);
    return { ...state };
  }

  render();
  return {
    element: host,
    render,
    resize() {},
    destroy() { drag.destroy(); bag.clear(); host.remove(); },
    getState: () => ({ ...state })
  };
}

function mountThermometerCalorimeter(container, initialState = {}) {
  let state = { temperatureC: 28.5, initialTempC: 25.0, massG: 100, specificHeatJGC: 4.184, ...initialState };
  const host = createHost(container);
  host.style.cssText = "position:relative;width:100%;max-width:960px;margin:0 auto;";
  const svgLayer = document.createElement("div");
  svgLayer.style.cssText = "position:relative;z-index:1;";
  const canvas = document.createElement("canvas");
  canvas.className = "instrument-canvas calorimeter-canvas";
  canvas.setAttribute("aria-label", "Calorimeter liquid thermal shimmer");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  host.append(svgLayer, canvas);

  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  let disposed = false;

  const drawCanvas = (targetCanvas = canvas, rawW, rawH, elapsedMs = 0) => {
    if (disposed) return;
    const cssW = Math.max(120, rawW || targetCanvas.clientWidth || 960);
    const cssH = Math.max(70, rawH || targetCanvas.clientHeight || 560);
    const { ctx } = prepareCanvasFrame(targetCanvas, cssW, cssH);
    ctx.clearRect(0, 0, cssW, cssH);
    const scale = Math.min(cssW / 960, cssH / 560);
    const offX = (cssW - 960 * scale) / 2;
    const offY = (cssH - 560 * scale) / 2;
    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.rect(286, 260, 188, 166);
    ctx.clip();
    const dT = Math.abs(state.temperatureC - state.initialTempC);
    const col = getCssVar(state.temperatureC >= state.initialTempC ? "--accent-amber" : "--accent-primary", "");
    const t = (elapsedMs || 0) / 1000;
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.globalAlpha = clamp(0.18 + dT * 0.015, 0.15, 0.55);
    for (let i = 0; i < 4; i += 1) {
      const bx = 316 + i * 44;
      ctx.beginPath();
      for (let y = 418; y >= 270; y -= 12) {
        const wave = Math.sin(y * 0.07 - t * 3 + i * 1.4) * (2 + Math.min(5, dT * 0.2));
        if (y === 418) ctx.moveTo(bx + wave, y);
        else ctx.lineTo(bx + wave, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  };

  const lifecycle = withCanvasLifecycle(canvas, (t, w, h, e) => drawCanvas(t, w, h, e), { animate: true });
  const stopResize = observeCanvasResize(canvas, () => { if (!disposed) lifecycle.resize(); });

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.temperatureC = clampNumber(state.temperatureC, -10, 110, 25);
    state.initialTempC = clampNumber(state.initialTempC, -10, 110, 25);
    state.massG = clampNumber(state.massG, 1, 2000, 100);
    state.specificHeatJGC = clampNumber(state.specificHeatJGC, 0.1, 10, 4.184);
    const deltaTC = state.temperatureC - state.initialTempC;
    const heatJ = state.massG * state.specificHeatJGC * deltaTC;
    state = { ...state, deltaTC, heatJ };

    const bulbFrac = (state.temperatureC + 10) / 120;
    const mercuryTop = lerp(374, 150, bulbFrac);
    const thermX = 380;
    const lcx = 740;
    const lcy = 280;
    const loupeR = 68;
    const clipId = `cal-loupe-${++instanceCounter}`;

    const tempHandle = group({
      "data-interactive-handle": "calorimeter-temp",
      tabindex: "0",
      role: "slider",
      "aria-label": "Calorimeter temperature",
      "aria-valuemin": "-10",
      "aria-valuemax": "110",
      "aria-valuenow": state.temperatureC.toFixed(1),
      style: "cursor: ns-resize;"
    }, [
      rect(thermX - 7, 134, 14, 248, { rx: 7, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      circle(thermX, 386, 13, { fill: "var(--accent-fault)", stroke: "var(--inst-glass-stroke)", "stroke-width": 1.8 }),
      rect(thermX - 3.5, mercuryTop, 7, 386 - mercuryTop, { rx: 3, fill: "var(--accent-fault)" })
    ]);

    const setTemp = (next) => {
      const snapped = roundToStep(clampNumber(next, -10, 110, 25), 0.5);
      if (Math.abs(snapped - state.temperatureC) < 1e-9) return;
      render({ temperatureC: snapped });
    };

    bindSliderHandle(bag, drag, tempHandle, () => currentSvg, {
      step: 0.5,
      coarseStep: 5,
      onDrag(pt) {
        const frac = clamp((374 - pt.y) / (374 - 150), 0, 1);
        setTemp(-10 + frac * 120);
      },
      onKeyStep(delta) {
        if (delta === "min") setTemp(-10);
        else if (delta === "max") setTemp(110);
        else setTemp(state.temperatureC + delta);
      }
    });

    const loupeTicks = [];
    for (let t = Math.ceil((state.temperatureC - 12) / 2) * 2; t <= state.temperatureC + 12; t += 2) {
      if (t < -10 || t > 110) continue;
      const ly = lcy - (t - state.temperatureC) * 5;
      if (Math.abs(ly - lcy) > loupeR - 8) continue;
      const major = t % 10 === 0;
      loupeTicks.push(line(lcx - 14, ly, major ? lcx - 32 : lcx - 24, ly, { stroke: "var(--inst-ink)", "stroke-width": major ? 1.8 : 1 }));
      if (major) loupeTicks.push(text(String(t), lcx - 36, ly + 4, { fill: "var(--inst-ink)", "font-size": 10, "font-family": MONO, "text-anchor": "end" }));
    }

    const loupeG = group({
      "data-loupe": "calorimeter-thermometer",
      "data-loupe-value": state.temperatureC.toFixed(1)
    }, [
      el("defs", {}, [el("clipPath", { id: clipId }, [circle(lcx, lcy, loupeR)])]),
      circle(lcx, lcy, loupeR, { fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 4.5 }),
      group({ "clip-path": `url(#${clipId})` }, [
        rect(lcx - 6, lcy - loupeR, 12, loupeR * 2, { fill: "var(--border-subtle)", opacity: 0.3 }),
        rect(lcx - 4, lcy, 8, loupeR, { fill: "var(--accent-fault)" }),
        ...loupeTicks
      ]),
      line(lcx - 56, lcy, lcx + 56, lcy, { stroke: "var(--accent-amber)", "stroke-width": 1.6, "stroke-dasharray": "4 3" }),
      rect(lcx - 44, lcy + 26, 88, 22, { rx: 6, fill: "var(--bg-app)", stroke: "var(--border-strong)" }),
      text(`${state.temperatureC.toFixed(1)} °C`, lcx, lcy + 41, { fill: "var(--accent-primary)", "font-size": 11, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" })
    ]);

    const root = styleSvg(svgRoot(VIEWBOX, `Calorimeter thermometer reading ${state.temperatureC.toFixed(1)} degrees Celsius`));
    currentSvg = root;
    root.append(
      instrumentTitle("THERMOMETER & CALORIMETER", "INSULATED CUP • q = m c ΔT"),
      rect(65, 66, 830, 50, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(`T = ${state.temperatureC.toFixed(1)} °C   •   ΔT = ${deltaTC >= 0 ? "+" : ""}${deltaTC.toFixed(1)} °C   •   q = ${heatJ >= 0 ? "+" : ""}${(heatJ / 1000).toFixed(2)} kJ`, 480, 96, {
        fill: deltaTC >= 0 ? "var(--accent-amber)" : "var(--accent-primary)", "font-size": 14, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      // Insulated vessel outer & inner copper cup
      rect(256, 212, 248, 242, { rx: 18, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.4 }),
      rect(282, 232, 196, 198, { rx: 8, fill: "var(--bg-app)", stroke: "var(--inst-copper)", "stroke-width": 2.5 }),
      // Solution fill
      rect(284, 260, 192, 168, { rx: 4, fill: "#38bdf8", opacity: 0.36 }),
      // Lid
      rect(248, 200, 264, 18, { rx: 6, fill: "var(--inst-wood)", stroke: "#9a7355", "stroke-width": 2 }),
      // Stirrer rod
      line(330, 168, 330, 392, { stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
      line(308, 392, 352, 392, { stroke: "var(--inst-bezel-light)", "stroke-width": 4, "stroke-linecap": "round" }),
      tempHandle,
      loupeG,
      text("THERMOMETER LOUPE", lcx, lcy - loupeR - 14, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      text("Drag thermometer column or use ↑/↓ to adjust temperature", 480, 514, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );

    svgLayer.replaceChildren(root);
    lifecycle.resize();
    drawCanvas(canvas);
    return { ...state };
  }

  render();
  lifecycle.start();
  return {
    element: host,
    render,
    resize: () => lifecycle.resize(),
    destroy() {
      disposed = true;
      drag.destroy();
      bag.clear();
      stopResize();
      lifecycle.destroy();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

function mountChromatographyJar(container, initialState = {}) {
  let state = {
    progress: 0.72,
    solventHeightCm: 10,
    spots: [
      { label: "Chl-b", rf: 0.32, color: "#65a30d" },
      { label: "Chl-a", rf: 0.55, color: "#15803d" },
      { label: "Xanth", rf: 0.72, color: "#eab308" },
      { label: "Carot", rf: 0.94, color: "#f97316" }
    ],
    ...initialState
  };
  const host = createHost(container);
  host.style.cssText = "position:relative;width:100%;max-width:960px;margin:0 auto;";
  const svgLayer = document.createElement("div");
  svgLayer.style.cssText = "position:relative;z-index:1;";
  const canvas = document.createElement("canvas");
  canvas.className = "instrument-canvas chrom-canvas";
  canvas.setAttribute("aria-label", "Paper chromatography solvent front animation");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  host.append(svgLayer, canvas);

  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  let disposed = false;

  const drawCanvas = (targetCanvas = canvas, rawW, rawH) => {
    if (disposed) return;
    const cssW = Math.max(120, rawW || targetCanvas.clientWidth || 960);
    const cssH = Math.max(70, rawH || targetCanvas.clientHeight || 560);
    const { ctx } = prepareCanvasFrame(targetCanvas, cssW, cssH);
    ctx.clearRect(0, 0, cssW, cssH);
    const scale = Math.min(cssW / 960, cssH / 560);
    const offX = (cssW - 960 * scale) / 2;
    const offY = (cssH - 560 * scale) / 2;
    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    const originY = 408;
    const maxFrontY = 178;
    const frontY = lerp(originY, maxFrontY, clampNumber(state.progress, 0, 1, 0.72));
    ctx.beginPath();
    ctx.rect(364, 178, 132, 266);
    ctx.clip();
    const solventColor = getCssVar("--accent-primary", "");
    ctx.fillStyle = solventColor;
    ctx.globalAlpha = 0.22;
    ctx.fillRect(364, frontY, 132, 444 - frontY);
    ctx.globalAlpha = 0.42;
    ctx.fillRect(364, lerp(frontY, 444, 0.65), 132, 444 - lerp(frontY, 444, 0.65));
    ctx.restore();
  };

  const lifecycle = withCanvasLifecycle(canvas, (t, w, h) => drawCanvas(t, w, h), { animate: false });
  const stopResize = observeCanvasResize(canvas, () => { if (!disposed) lifecycle.resize(); });

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.progress = roundToStep(clampNumber(state.progress, 0, 1, 0.72), 0.02);
    state.solventHeightCm = clampNumber(state.solventHeightCm, 1, 20, 10);
    const originY = 408;
    const maxFrontY = 178;
    const frontY = lerp(originY, maxFrontY, state.progress);
    const frontCm = state.progress * state.solventHeightCm;

    const frontHandle = group({
      "data-interactive-handle": "chrom-progress",
      tabindex: "0",
      role: "slider",
      "aria-label": "Solvent front progress",
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": String(Math.round(state.progress * 100)),
      style: "cursor: ns-resize;"
    }, [
      line(362, frontY, 498, frontY, { stroke: "var(--accent-primary)", "stroke-width": 2.4, "stroke-dasharray": "5 3" }),
      circle(506, frontY, 8, { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.6 })
    ]);

    const setProgress = (next) => {
      const snapped = roundToStep(clampNumber(next, 0, 1, 0.72), 0.02);
      if (Math.abs(snapped - state.progress) < 1e-9) return;
      render({ progress: snapped });
    };

    bindSliderHandle(bag, drag, frontHandle, () => currentSvg, {
      step: 0.02,
      coarseStep: 0.1,
      onDrag(pt) {
        setProgress((originY - pt.y) / (originY - maxFrontY));
      },
      onKeyStep(delta) {
        if (delta === "min") setProgress(0);
        else if (delta === "max") setProgress(1);
        else setProgress(state.progress + delta);
      }
    });

    const spots = Array.isArray(state.spots) ? state.spots : [];
    const spotNodes = spots.map((spot) => {
      const sy = lerp(originY, frontY, clampNumber(spot.rf, 0, 1, 0.5));
      return group({}, [
        circle(430, sy, 10, { fill: spot.color || "#22c55e", opacity: 0.9, stroke: "var(--inst-bezel)", "stroke-width": 1 }),
        text(`${spot.label}: Rf=${Number(spot.rf).toFixed(2)}`, 570, sy + 4, { fill: "var(--text-primary)", "font-size": 11, "font-family": MONO })
      ]);
    });

    const root = styleSvg(svgRoot(VIEWBOX, `Chromatography jar at ${Math.round(state.progress * 100)} percent solvent front`));
    currentSvg = root;
    root.append(
      instrumentTitle("CHROMATOGRAPHY JAR", "PAPER CHROMATOGRAPHY • Rf = d_spot / d_solvent"),
      rect(65, 66, 830, 50, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(`Solvent front = ${frontCm.toFixed(2)} cm (${Math.round(state.progress * 100)}%)   •   ${spots.length} pigment bands resolved`, 480, 96, {
        fill: "var(--accent-primary)", "font-size": 14, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      // Glass jar + lid
      rect(310, 146, 240, 314, { rx: 14, fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": 3 }),
      rect(298, 132, 264, 18, { rx: 6, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      // Solvent reservoir at base
      rect(314, 418, 232, 38, { rx: 4, fill: "#38bdf8", opacity: 0.32 }),
      // Filter paper strip
      rect(364, 158, 132, 286, { rx: 2, fill: "var(--inst-face)", stroke: "var(--border-subtle)", "stroke-width": 1.2 }),
      // Pencil origin baseline
      line(364, originY, 496, originY, { stroke: "var(--inst-ink)", "stroke-width": 1.2, "stroke-dasharray": "4 3" }),
      text("ORIGIN", 352, originY + 4, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "end" }),
      ...spotNodes,
      frontHandle,
      text("Drag solvent front dot or use ↑/↓ to advance elution", 480, 514, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );

    svgLayer.replaceChildren(root);
    lifecycle.resize();
    drawCanvas(canvas);
    return { ...state };
  }

  render();
  lifecycle.start();
  return {
    element: host,
    render,
    resize: () => lifecycle.resize(),
    destroy() {
      disposed = true;
      drag.destroy();
      bag.clear();
      stopResize();
      lifecycle.destroy();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}

function mountBeakerCrossRig(container, initialState = {}) {
  let state = { turbidity: 0.45, elapsedS: 28, ...initialState };
  const host = createHost(container);
  host.style.cssText = "position:relative;width:100%;max-width:960px;margin:0 auto;";
  const svgLayer = document.createElement("div");
  svgLayer.style.cssText = "position:relative;z-index:1;";
  const canvas = document.createElement("canvas");
  canvas.className = "instrument-canvas beaker-cross-canvas";
  canvas.setAttribute("aria-label", "Colloidal sulfur turbidity obscuring cross mark");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:block;";
  host.append(svgLayer, canvas);

  const bag = createListenerBag();
  const drag = createDragController();
  let currentSvg = null;
  let disposed = false;

  const drawCanvas = (targetCanvas = canvas, rawW, rawH) => {
    if (disposed) return;
    const cssW = Math.max(120, rawW || targetCanvas.clientWidth || 960);
    const cssH = Math.max(70, rawH || targetCanvas.clientHeight || 560);
    const { ctx } = prepareCanvasFrame(targetCanvas, cssW, cssH);
    ctx.clearRect(0, 0, cssW, cssH);
    const scale = Math.min(cssW / 960, cssH / 560);
    const offX = (cssW - 960 * scale) / 2;
    const offY = (cssH - 560 * scale) / 2;
    ctx.save();
    ctx.translate(offX, offY);
    ctx.scale(scale, scale);

    ctx.beginPath();
    ctx.arc(480, 294, 114, 0, Math.PI * 2);
    ctx.clip();
    const alpha = clamp(state.turbidity * 0.96, 0, 0.96);
    const faceCol = getCssVar("--inst-face", "");
    const dimCol = getCssVar("--inst-face-dim", "");
    const brassCol = getCssVar("--inst-brass", "");
    ctx.globalAlpha = alpha;
    ctx.fillStyle = faceCol;
    ctx.fillRect(360, 174, 240, 240);
    ctx.globalAlpha = alpha * 0.35;
    ctx.fillStyle = dimCol;
    ctx.fillRect(360, 174, 240, 240);
    ctx.globalAlpha = alpha * 0.16;
    ctx.fillStyle = brassCol;
    ctx.fillRect(360, 174, 240, 240);
    ctx.restore();
  };

  const lifecycle = withCanvasLifecycle(canvas, (t, w, h) => drawCanvas(t, w, h), { animate: false });
  const stopResize = observeCanvasResize(canvas, () => { if (!disposed) lifecycle.resize(); });

  function render(patch = {}) {
    bag.clear();
    state = { ...state, ...patch };
    state.turbidity = roundToStep(clampNumber(state.turbidity, 0, 1, 0.45), 0.05);
    state.elapsedS = Math.max(0, finiteNumber(state.elapsedS, 28));
    const hidden = state.turbidity >= 0.92;
    const rate = state.elapsedS > 0 ? 1 / state.elapsedS : 0;

    const trackX1 = 310;
    const trackX2 = 650;
    const trackY = 472;
    const knobX = lerp(trackX1, trackX2, state.turbidity);
    const handleG = group({
      "data-interactive-handle": "beaker-turbidity",
      tabindex: "0",
      role: "slider",
      "aria-label": "Sulfur precipitation turbidity",
      "aria-valuemin": "0",
      "aria-valuemax": "100",
      "aria-valuenow": String(Math.round(state.turbidity * 100)),
      style: "cursor: ew-resize;"
    }, [
      rect(trackX1, trackY - 4, trackX2 - trackX1, 8, { rx: 4, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      line(trackX1, trackY, knobX, trackY, { stroke: "var(--accent-amber)", "stroke-width": 4, "stroke-linecap": "round" }),
      circle(knobX, trackY, 11, { fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2 })
    ]);

    const setTurb = (next) => {
      const snapped = roundToStep(clampNumber(next, 0, 1, 0.45), 0.05);
      if (Math.abs(snapped - state.turbidity) < 1e-9) return;
      render({ turbidity: snapped });
    };

    bindSliderHandle(bag, drag, handleG, () => currentSvg, {
      step: 0.05,
      coarseStep: 0.1,
      onDrag(pt) {
        setTurb((pt.x - trackX1) / (trackX2 - trackX1));
      },
      onKeyStep(delta) {
        if (delta === "min") setTurb(0);
        else if (delta === "max") setTurb(1);
        else setTurb(state.turbidity + delta);
      }
    });

    const root = styleSvg(svgRoot(VIEWBOX, `Disappearing cross beaker kinetics turbidity ${Math.round(state.turbidity * 100)} percent`));
    currentSvg = root;
    root.append(
      instrumentTitle("BEAKER CROSS RIG", "CHEMICAL KINETICS • Na₂S₂O₃ + 2HCl → S↓ TURBIDITY"),
      rect(65, 66, 830, 50, { rx: 10, fill: "var(--bg-panel)", stroke: "var(--border-subtle)" }),
      text(`Turbidity = ${Math.round(state.turbidity * 100)}%   •   t = ${state.elapsedS.toFixed(1)} s   •   1/t = ${rate.toFixed(4)} s⁻¹   •   ${hidden ? "CROSS DISAPPEARED" : "CROSS VISIBLE"}`, 480, 96, {
        fill: hidden ? "var(--accent-amber)" : "var(--accent-primary)", "font-size": 13, "font-family": MONO, "text-anchor": "middle", class: "telemetry"
      }),
      // White ceramic tile beneath beaker
      rect(346, 160, 268, 268, { rx: 16, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.4 }),
      // Bold black X mark
      line(416, 230, 544, 358, { stroke: "var(--inst-ink)", "stroke-width": 20, "stroke-linecap": "round" }),
      line(544, 230, 416, 358, { stroke: "var(--inst-ink)", "stroke-width": 20, "stroke-linecap": "round" }),
      // Top-down glass beaker rim
      circle(480, 294, 118, { fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": 6 }),
      circle(480, 294, 114, { fill: "none", stroke: "var(--text-primary)", "stroke-width": 1.2, opacity: 0.25 }),
      text("TURBIDITY", trackX1 - 14, trackY + 4, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "end" }),
      text(`${Math.round(state.turbidity * 100)}%`, trackX2 + 14, trackY + 4, { fill: "var(--accent-amber)", "font-size": 12, "font-family": MONO }),
      handleG,
      text("Drag turbidity slider or use ←/→ to precipitate colloidal sulfur", 480, 518, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" })
    );

    svgLayer.replaceChildren(root);
    lifecycle.resize();
    drawCanvas(canvas);
    return { ...state };
  }

  render();
  lifecycle.start();
  return {
    element: host,
    render,
    resize: () => lifecycle.resize(),
    destroy() {
      disposed = true;
      drag.destroy();
      bag.clear();
      stopResize();
      lifecycle.destroy();
      host.remove();
    },
    getState: () => ({ ...state })
  };
}
