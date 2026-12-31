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
function getCssVar(name, fallback) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback || "";
  } catch {
    return fallback || "";
  }
}
const SVG_NS = "http://www.w3.org/2000/svg";

function bindInteractiveHandle(el, opts) {
  const { label, min, max, step, getValue, onChange, axis } = opts || {};
  el.setAttribute("data-interactive-handle", "");
  el.setAttribute("tabindex", "0");
  el.setAttribute("role", "slider");
  el.setAttribute("aria-label", label || "Adjust instrument");
  el.setAttribute("aria-valuemin", String(min ?? 0));
  el.setAttribute("aria-valuemax", String(max ?? 100));
  el.setAttribute("aria-valuenow", String(getValue ? getValue() : 0));
  if (el.style) el.style.cursor = "grab";
  const cleanups = [];
  const track = (type, fn) => { el.addEventListener(type, fn); cleanups.push(() => { try { el.removeEventListener(type, fn); } catch {} }); };
  let dragging = false;
  let start = 0;
  let startVal = 0;
  const onPointerDown = (e) => {
    dragging = true;
    start = (axis === "vertical") ? e.clientY : e.clientX;
    startVal = getValue ? getValue() : 0;
    try { el.setPointerCapture?.(e.pointerId); } catch {}
    e.preventDefault?.();
  };
  const onPointerMove = (e) => {
    if (!dragging) return;
    const pos = (axis === "vertical") ? e.clientY : e.clientX;
    const steps = Math.round((pos - start) / 8);
    const next = clamp(startVal + steps * (step ?? 1), min ?? 0, max ?? 100);
    if (getValue && next !== getValue()) {
      el.setAttribute("aria-valuenow", String(next));
      if (onChange) onChange(next);
    }
  };
  const onPointerUp = () => { dragging = false; };
  const onPointerCancel = () => { dragging = false; };
  const onKeyDown = (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") {
      e.preventDefault?.();
      const n = clamp((getValue ? getValue() : 0) + (step ?? 1), min ?? 0, max ?? 100);
      el.setAttribute("aria-valuenow", String(n));
      if (onChange) onChange(n);
    } else if (e.key === "ArrowLeft" || e.key === "ArrowDown") {
      e.preventDefault?.();
      const n = clamp((getValue ? getValue() : 0) - (step ?? 1), min ?? 0, max ?? 100);
      el.setAttribute("aria-valuenow", String(n));
      if (onChange) onChange(n);
    }
  };
  track("pointerdown", onPointerDown);
  track("pointermove", onPointerMove);
  track("pointerup", onPointerUp);
  track("pointercancel", onPointerCancel);
  track("keydown", onKeyDown);
  const docMove = (e) => { if (dragging) onPointerMove(e); };
  const docUp = () => { dragging = false; };
  document.addEventListener("mousemove", docMove);
  document.addEventListener("mouseup", docUp);
  cleanups.push(() => document.removeEventListener("mousemove", docMove));
  cleanups.push(() => document.removeEventListener("mouseup", docUp));
  return () => cleanups.forEach((c) => { try { c(); } catch {} });
}

function buildLoupe(state, options) {
  if (!options || !options.loupe) return null;
  const valueKey = options.valueKey;
  const value = Number(state[valueKey] ?? 0);
  const kind = options.loupeKind || "generic";
  const pos = options.loupePosition ? options.loupePosition(state) : [880, 60];
  const lx = pos[0], ly = pos[1];
  const r = (options && options.loupeRadius) ? options.loupeRadius : 100;
  const g = document.createElementNS(SVG_NS, "g");  g.setAttribute("data-loupe", "");
  g.setAttribute("data-loupe-value", String(state[valueKey]));
  g.setAttribute("transform", `translate(${lx},${ly})`);
  const outer = document.createElementNS(SVG_NS, "circle");
  outer.setAttribute("cx", "0"); outer.setAttribute("cy", "0"); outer.setAttribute("r", String(r));
  outer.setAttribute("fill", "var(--inst-face)"); outer.setAttribute("stroke", "var(--inst-bezel)"); outer.setAttribute("stroke-width", "4");
  g.append(outer);
  const clipId = `loupe-clip-${Math.random().toString(36).slice(2)}`;
  const defs = document.createElementNS(SVG_NS, "defs");
  const clip = document.createElementNS(SVG_NS, "clipPath");
  clip.setAttribute("id", clipId);
  const clipCircle = document.createElementNS(SVG_NS, "circle");
  clipCircle.setAttribute("cx", "0"); clipCircle.setAttribute("cy", "0"); clipCircle.setAttribute("r", String(r - 8));
  clip.append(clipCircle);
  defs.append(clip);
  g.append(defs);
  const content = document.createElementNS(SVG_NS, "g");
  content.setAttribute("clip-path", `url(#${clipId})`);
  // crosshair hairline
  const hline = document.createElementNS(SVG_NS, "line");
  hline.setAttribute("x1", String(-(r-8))); hline.setAttribute("y1", "0"); hline.setAttribute("x2", String(r-8)); hline.setAttribute("y2", "0");
  hline.setAttribute("stroke", "var(--accent-fault)"); hline.setAttribute("stroke-width", "1");
  content.append(hline);
  const vline = document.createElementNS(SVG_NS, "line");
  vline.setAttribute("x1", "0"); vline.setAttribute("y1", String(-(r-8))); vline.setAttribute("x2", "0"); vline.setAttribute("y2", String(r-30));
  vline.setAttribute("stroke", "var(--accent-fault)"); vline.setAttribute("stroke-width", "1");
  content.append(vline);

  if (kind === "vernier" || kind === "microscope") {
    // magnified main + vernier millimeter ticks aligning on hairline
    for (let i = -6; i <= 6; i++) {
      const x = i * 14;
      const tick = document.createElementNS(SVG_NS, "line");
      tick.setAttribute("x1", String(x)); tick.setAttribute("y1", "-40");
      tick.setAttribute("x2", String(x)); tick.setAttribute("y2", i % 5 === 0 ? "-20" : "-30");
      tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", i % 5 === 0 ? "1.5" : "0.8");
      content.append(tick);
    }
    // movable vernier tick set translated by value
    const offset = (value % 10) * 1.4;
    for (let i = 0; i < 5; i++) {
      const x = -35 + i * 7 + offset;
      const tick = document.createElementNS(SVG_NS, "line");
      tick.setAttribute("x1", String(x)); tick.setAttribute("y1", "10");
      tick.setAttribute("x2", String(x)); tick.setAttribute("y2", i % 2 === 0 ? "28" : "20");
      tick.setAttribute("stroke", "var(--accent-primary)"); tick.setAttribute("stroke-width", "1.2");
      content.append(tick);
    }
  } else if (kind === "screw" || kind === "spherometer") {
    // pitch sleeve + circular 0-99 scale
    for (let i = 0; i < 10; i++) {
      const y = -40 + i * 8;
      const tick = document.createElementNS(SVG_NS, "line");
      tick.setAttribute("x1", "-40"); tick.setAttribute("y1", String(y));
      tick.setAttribute("x2", i % 5 === 0 ? "-18" : "-28"); tick.setAttribute("y2", String(y));
      tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", i % 5 === 0 ? "1.5" : "0.8");
      content.append(tick);
    }
    // circular scale dots translated by value
    const ang = (value / 50) * Math.PI * 2;
    const dx = Math.cos(ang) * 24;
    const dy = Math.sin(ang) * 24;
    const dot = document.createElementNS(SVG_NS, "circle");
    dot.setAttribute("cx", String(dx)); dot.setAttribute("cy", String(dy)); dot.setAttribute("r", "3");
    dot.setAttribute("fill", "var(--accent-amber)");
    content.append(dot);
  } else if (kind === "capillary") {
    // magnified glass bore + concave meniscus
    const bore = document.createElementNS(SVG_NS, "rect");
    bore.setAttribute("x", "-18"); bore.setAttribute("y", "-40");
    bore.setAttribute("width", "36"); bore.setAttribute("height", "80");
    bore.setAttribute("fill", "none"); bore.setAttribute("stroke", "var(--inst-glass-stroke)"); bore.setAttribute("stroke-width", "2");
    content.append(bore);
    const men = document.createElementNS(SVG_NS, "path");
    const baseY = Math.min(30, Math.max(-30, (value || 5) * 2 - 20));
    men.setAttribute("d", `M -16 ${baseY} Q 0 ${baseY - 6} 16 ${baseY}`);
    men.setAttribute("fill", "none"); men.setAttribute("stroke", "var(--accent-primary)"); men.setAttribute("stroke-width", "2");
    content.append(men);
    // mm scale
    for (let i = -4; i <= 4; i++) {
      const y = i * 10;
      const tick = document.createElementNS(SVG_NS, "line");
      tick.setAttribute("x1", "20"); tick.setAttribute("y1", String(y));
      tick.setAttribute("x2", "28"); tick.setAttribute("y2", String(y));
      tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", "0.8");
      content.append(tick);
    }
  } else if (kind === "stokes") {
    // magnified glass-cylinder mm marks + terminal-velocity reference line + sphere crosshair
    const tubeR = 24;
    // vertical mm scale ticks on left/right of magnified bore
    for (let i = -4; i <= 4; i++) {
      const y = i * 12;
      const tick = document.createElementNS(SVG_NS, "line");
      tick.setAttribute("x1", String(-tubeR)); tick.setAttribute("y1", String(y));
      tick.setAttribute("x2", String(-tubeR - 8)); tick.setAttribute("y2", String(y));
      tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", i === 0 ? "1.5" : "0.8");
      content.append(tick);
      const tick2 = document.createElementNS(SVG_NS, "line");
      tick2.setAttribute("x1", String(tubeR)); tick2.setAttribute("y1", String(y));
      tick2.setAttribute("x2", String(tubeR + 8)); tick2.setAttribute("y2", String(y));
      tick2.setAttribute("stroke", "var(--inst-ink)"); tick2.setAttribute("stroke-width", i === 0 ? "1.5" : "0.8");
      content.append(tick2);
    }
    // cylinder walls
    const leftWall = document.createElementNS(SVG_NS, "line");
    leftWall.setAttribute("x1", String(-tubeR)); leftWall.setAttribute("y1", "-52");
    leftWall.setAttribute("x2", String(-tubeR)); leftWall.setAttribute("y2", "52");
    leftWall.setAttribute("stroke", "var(--inst-glass-stroke)"); leftWall.setAttribute("stroke-width", "2");
    content.append(leftWall);
    const rightWall = document.createElementNS(SVG_NS, "line");
    rightWall.setAttribute("x1", String(tubeR)); rightWall.setAttribute("y1", "-52");
    rightWall.setAttribute("x2", String(tubeR)); rightWall.setAttribute("y2", "52");
    rightWall.setAttribute("stroke", "var(--inst-glass-stroke)"); rightWall.setAttribute("stroke-width", "2");
    content.append(rightWall);
    // terminal velocity reference line (horizontal amber)
    const ref = document.createElementNS(SVG_NS, "line");
    ref.setAttribute("x1", String(-tubeR - 4)); ref.setAttribute("y1", "0");
    ref.setAttribute("x2", String(tubeR + 4)); ref.setAttribute("y2", "0");
    ref.setAttribute("stroke", "var(--accent-amber)"); ref.setAttribute("stroke-width", "1.5");
    ref.setAttribute("stroke-dasharray", "4 3");
    content.append(ref);
    // sphere alignment crosshair (circle)
    const sphere = document.createElementNS(SVG_NS, "circle");
    sphere.setAttribute("cx", "0"); sphere.setAttribute("cy", String(Math.min(40, Math.max(-40, (value || 5) * 2 - 10))));
    sphere.setAttribute("r", "6");
    sphere.setAttribute("fill", "none"); sphere.setAttribute("stroke", "var(--accent-primary)"); sphere.setAttribute("stroke-width", "1.5");
    content.append(sphere);
  } else if (kind === "pendulum") {
    // magnified meter-scale graduation + bob pointer
    for (let i = 0; i <= 6; i++) {
      const x = -40 + i * 13;
      const tick = document.createElementNS(SVG_NS, "line");
      tick.setAttribute("x1", String(x)); tick.setAttribute("y1", "-10");
      tick.setAttribute("x2", String(x)); tick.setAttribute("y2", i % 2 === 0 ? "12" : "6");
      tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", "1");
      content.append(tick);
    }
    const ptr = document.createElementNS(SVG_NS, "circle");
    ptr.setAttribute("cx", String((value % 10) * 6 - 20)); ptr.setAttribute("cy", "20"); ptr.setAttribute("r", "3");
    ptr.setAttribute("fill", "var(--accent-primary)");
    content.append(ptr);
  } else {
    // generic magnified crosshair only
    for (let i = -4; i <= 4; i++) {
      const x = i * 16;
      const tick = document.createElementNS(SVG_NS, "line");
      tick.setAttribute("x1", String(x)); tick.setAttribute("y1", "-30");
      tick.setAttribute("x2", String(x)); tick.setAttribute("y2", "-22");
      tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", "0.8");
      content.append(tick);
    }
  }

  g.append(content);
  const readout = document.createElementNS(SVG_NS, "text");
  readout.setAttribute("x", "0"); readout.setAttribute("y", String(r - 18));  readout.setAttribute("text-anchor", "middle");
  readout.setAttribute("fill", "var(--inst-ink)"); readout.setAttribute("font-size", "10"); readout.setAttribute("font-family", MONO);
  readout.textContent = Number.isFinite(value) ? value.toFixed(2) : String(state[valueKey]);
  g.append(readout);
  return g;
}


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

    // Canvas layer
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
      const draw = (c, w, h, elapsedMs) => {
        const { ctx, width, height } = prepareCanvasFrame(c, w, h);
        const scale = Math.min(width / 960, height / 560);
        const ox = (width - 960 * scale) / 2;
        const oy = (height - 560 * scale) / 2;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(scale, scale);
        // backdrop removed so canvas-backed instruments match sibling SVG cards
        if (typeof options.drawCanvas === "function") options.drawCanvas(ctx, 960, 560, state, elapsedMs ?? 0);
        ctx.restore();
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

    let handleCleanups = [];

    function render(patch = {}) {
      if (patch && typeof patch === "object") state = { ...state, ...patch };
      const hadHandleFocus = typeof document !== "undefined" && document.activeElement &&
        typeof document.activeElement.hasAttribute === "function" &&
        document.activeElement.hasAttribute("data-interactive-handle") &&
        typeof host.contains === "function" && host.contains(document.activeElement);
      for (const c of handleCleanups) { try { c(); } catch {} }
      handleCleanups = [];

      const baseSvg = renderSvg(state);

      // handles: bind to any existing [data-interactive-handle] in rendered SVG
      const handles = Array.from(baseSvg.querySelectorAll("[data-interactive-handle]"));
      for (const h of handles) {
        const cleanup = bindInteractiveHandle(h, {
          label: options.handleLabel || "Adjust instrument",
          min, max, step,
          getValue: () => Number(state[valueKey] ?? 0),
          onChange: (v) => { state = { ...state, [valueKey]: v }; render(); },
          axis: options.handleAxis || "horizontal"
        });
        handleCleanups.push(cleanup);
      }

      // loupe (only for the first/top instrument host to stay within desktop fold)
      let loupeG = null;
      const hasPriorInstrument = !!container.previousElementSibling && typeof container.previousElementSibling.querySelector === "function" && !!container.previousElementSibling.querySelector("svg");
      if (options.loupe && !hasPriorInstrument) {
        loupeG = buildLoupe(state, options);
      }
      if (loupeG) baseSvg.append(loupeG);

      svgHost.replaceChildren(baseSvg);
      if (hadHandleFocus && handles[0] && typeof handles[0].focus === "function") {
        try { handles[0].focus(); } catch {}
      }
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
      rect(110, 190, 250, 72, { rx: 8, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),      path("M 115 190 L 115 135 L 145 135 L 145 190 Z", { fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
      path(`M 330 262 L ${zeroX} 262 L ${zeroX} 218 L 330 218 Z`, { fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
      rect(scaleLeft, 170, scaleRight - scaleLeft, 42, { rx: 5, fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      rect(scaleLeft, 212, scaleRight - scaleLeft, 65, { rx: 5, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 2 }),
      ...mainTicks,
      ...vernierTicks,
      line(coincidenceX, 165, coincidenceX, 279, { stroke: "var(--accent-positive)", "stroke-width": 1.5 }),
      text("VERNIER 0", zeroX, 306, { fill: "var(--inst-face)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      text(`TR = ${correctedReading.toFixed(3)} cm`, 480, 465, { fill: "var(--accent-primary)", "font-size": 25, "font-weight": 700, "font-family": MONO, "text-anchor": "middle" }),
      text(`Observed ${reading.observedReading.toFixed(3)} \u2212 ZE (${reading.zeroError.toFixed(3)}) when corrected`, 480, 495, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      (() => { const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", `translate(${coincidenceX},230)`); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  {
    valueKey: "vernierDivision",
    min: 0,
    max: 49,
    step: 1,
    handleLabel: "Adjust vernier coincidence",
    handleAxis: "horizontal",
    handlePosition: (s) => {
      const x = 480 + (s.vernierDivision || 0) * 0.1;
      return [Math.min(900, Math.max(60, x)), 200];
    },
    loupe: true,
    loupeKind: "vernier",
    loupeRadius: 65,
    loupePosition: () => [825, 480]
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
      rect(155, 190, 440, 105, { rx: 10, fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),      rect(595, 175, 150, 135, { rx: 12, fill: "var(--inst-face-dim)", stroke: "var(--inst-bezel)", "stroke-width": 3 }),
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
      text("LC = pitch / circular divisions = 0.5 mm / 50 = 0.01 mm", 480, 495, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      (() => { const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", "translate(670,184)"); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  {
    valueKey: "circularDivision",
    min: 0,
    max: 49,
    step: 1,
    handleLabel: "Adjust circular scale",
    handleAxis: "vertical",
    handlePosition: (s) => [670, 184 + (s.circularDivision || 0) * 2.35],
    loupe: true,
    loupeKind: "screw",
    loupeRadius: 65,
    loupePosition: () => [825, 480]  }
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
      circle(cx, cy, outerRadius, { fill: "var(--inst-wood)", stroke: "var(--inst-wood)", "stroke-width": 2 }),      circle(cx, cy, innerRadius, { fill: "var(--inst-face-dim)", stroke: "none" }),
      ...majorTicks, ...minorTicks,
      text(`R = ${reading.radius.toFixed(2)} mm`, cx, cy + outerRadius + 30, { fill: "var(--accent-primary)", "font-size": 18, "font-family": MONO, "text-anchor": "middle" }),
      text(`h = ${state.height} mm \u2022 l = ${state.legSpacing} mm`, cx, cy + outerRadius + 50, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      state.unevenBase ? text("LEVEL BASE FIRST", cx, cy - outerRadius - 12, { fill: "var(--accent-fault)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }) : null,
      (() => { const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", "translate(480,110)"); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  {
    valueKey: "height",
    min: 0.1,
    max: 10,
    step: 0.1,
    handleLabel: "Adjust sagitta height",
    handleAxis: "vertical",
    handlePosition: (s) => [480, 280 - 170],
    loupe: true,
    loupeKind: "spherometer",
    loupeRadius: 65,
    loupePosition: () => [825, 480]  }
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
      circle(cx, topY, 6, { fill: "var(--inst-brass)" }),
      text(`L = ${Lcm} cm`, cx, 520, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`T = ${period.toFixed(3)} s`, cx, 500, { fill: "var(--accent-primary)", "font-size": 16, "font-family": MONO, "text-anchor": "middle" }),
      state.conical ? text("CONICAL SWING FAULT", cx, 50, { fill: "var(--accent-fault)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }) : null,
      (() => { const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", `translate(${bobX},${bobY})`); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  {
    valueKey: "lengthCm",
    min: 20,
    max: 120,
    step: 1,
    handleLabel: "Adjust pendulum length",
    handleAxis: "horizontal",
    handlePosition: (s) => {
      const Lcm = s.lengthCm || s.length || 80;
      const amp = (s.amplitudeDeg || 0) * Math.PI / 180;
      const cx = 480, topY = 80;
      const bobX = cx + (Lcm * 2.5) * Math.sin(amp);
      const bobY = topY + (Lcm * 2.5) * Math.cos(amp);
      return [bobX, bobY];
    },
    loupe: true,
    loupeKind: "pendulum",
    loupeRadius: 100,
    loupePosition: () => [800, 400],    canvas: true,
    canvasLabel: "Pendulum oscillation canvas",
    drawCanvas: (ctx, w, h, state, elapsedMs) => {
      const Lcm = state.lengthCm || state.length || 80;
      const cx = 480;
      const topY = 80;
      const scale = 2.5;
      const amp = (state.amplitudeDeg || 0) * Math.PI / 180;
      const g = 9.8;
      const Lm = Lcm / 100;
      const period = 2 * Math.PI * Math.sqrt(Lm / g);
      const omega = (period > 0) ? (2 * Math.PI / period) : 1;
      const t = (elapsedMs || 0) / 1000;
      const angle = amp * Math.cos(omega * t);
      let bobX = cx + (Lcm * scale) * Math.sin(angle);
      let bobY = topY + (Lcm * scale) * Math.cos(angle);
      if (state.conical) {
        bobX += (Lcm * scale) * 0.18 * Math.sin(2 * omega * t);
      }
      ctx.strokeStyle = getCssVar("--accent-primary", "");
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, topY);
      ctx.lineTo(bobX, bobY);
      ctx.stroke();
      ctx.fillStyle = getCssVar("--accent-primary", "");
      ctx.beginPath();
      ctx.arc(bobX, bobY, (state.bobRadiusCm || 1.2) * 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
);

// --- Digital Stopwatch ---
export function mountDigitalStopwatch(container, initialState = {}) {
  function formatTime(t) {
    const total = Math.max(0, Number(t) || 0);
    const mm = Math.floor(total / 60);
    const ss = (total % 60).toFixed(2);
    return `${String(mm).padStart(2, "0")}:${ss.padStart(5, "0")}`;
  }

  let state = { timeS: 0, running: false, laps: [], _baseElapsed: null, _baseTime: 0, ...initialState };
  let lcdEl = null;
  let crownEl = null;
  const host = document.createElement("div");
  host.className = "instrument-svg-host";
  host.style.position = "relative";
  host.style.width = "100%";
  host.style.maxWidth = "960px";
  host.style.margin = "0 auto";
  container.append(host);

  const min = 0, max = 120, step = 0.01, valueKey = "timeS";

  // HiDPI canvas layer
  const canvas = document.createElement("canvas");
  canvas.className = "mech-canvas";
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", "Digital stopwatch chronometer face");
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;";
  host.append(canvas);

  const svgHost = document.createElement("div");
  svgHost.style.position = "relative";
  svgHost.style.zIndex = "1";
  host.append(svgHost);

  function drawCanvas(ctx, w, h, state, elapsedMs) {
    // update elapsed time while running, keyed to canvas lifecycle clock
    if (state.running) {
      if (state._baseElapsed == null) {
        state._baseElapsed = elapsedMs;
        state._baseTime = state.timeS;
      }
      state.timeS = state._baseTime + (elapsedMs - state._baseElapsed) / 1000;
    } else {
      state._baseElapsed = null;
    }

    // keep visible SVG LCD live while running
    if (lcdEl) {
      try { lcdEl.textContent = formatTime(state.timeS); } catch {}
    }
    if (crownEl) {
      try { crownEl.setAttribute("aria-valuenow", String(state.timeS)); crownEl.setAttribute("aria-valuetext", formatTime(state.timeS)); } catch {}
    }

    const cx = 204, cy = 210, r = 56;
    // graduation ticks
    ctx.strokeStyle = getCssVar("--text-secondary", "");
    ctx.lineWidth = 1;
    for (let i = 0; i < 60; i += 1) {
      const a = (i / 60) * Math.PI * 2 - Math.PI / 2;
      const inner = i % 5 === 0 ? r - 9 : r - 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
      ctx.stroke();
    }
    // sweeping needle (seconds)
    const sec = state.timeS % 60;
    const ang = (sec / 60) * Math.PI * 2 - Math.PI / 2;
    ctx.strokeStyle = getCssVar("--accent-fault", "");
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(ang) * (r - 3), cy + Math.sin(ang) * (r - 3));
    ctx.stroke();
    // pivot cap
    ctx.fillStyle = getCssVar("--inst-brass", "");
    ctx.beginPath();
    ctx.arc(cx, cy, 4, 0, Math.PI * 2);
    ctx.fill();
    // needle tip marker (moves each frame)
    ctx.fillStyle = getCssVar("--accent-fault", "");
    ctx.beginPath();
    ctx.arc(cx + Math.cos(ang) * (r - 3), cy + Math.sin(ang) * (r - 3), 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  let canvasLifecycle = null;
  let canvasResizeDisconnect = null;
  const draw = (c, w, h, elapsedMs) => {
    const { ctx, width, height } = prepareCanvasFrame(c, w, h);
    const scale = Math.min(width / 960, height / 560);
    const ox = (width - 960 * scale) / 2;
    const oy = (height - 560 * scale) / 2;
    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);
    drawCanvas(ctx, 960, 560, state, elapsedMs ?? 0);
    ctx.restore();
  };
  canvasLifecycle = withCanvasLifecycle(canvas, draw, { animate: true });
  canvasResizeDisconnect = observeCanvasResize(canvas, () => { if (canvasLifecycle) canvasLifecycle.resize(); });
  canvasLifecycle.resize();
  canvasLifecycle.start();

  const btnCleanups = [];
  const btn = (label, onClick) => {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("tabindex", "0");
    b.setAttribute("role", "button");
    b.setAttribute("aria-label", label);
    b.style.cssText = "padding:6px 14px;margin:4px;border-radius:6px;border:1px solid var(--inst-bezel-light);background:var(--inst-bezel);color:var(--text-primary);font:600 12px var(--font-mono);cursor:pointer;";
    b.textContent = label;
    const onKey = (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onClick(); } };
    b.addEventListener("click", onClick);
    b.addEventListener("keydown", onKey);
    btnCleanups.push(() => {
      b.removeEventListener("click", onClick);
      b.removeEventListener("keydown", onKey);
    });
    return b;
  };

  const btnRow = document.createElement("div");
  btnRow.style.cssText = "position:absolute;bottom:8px;left:0;right:0;display:flex;justify-content:center;gap:8px;flex-wrap:wrap;z-index:3;";
  const startBtn = btn(state.running ? "STOP" : "START", () => { state.running ? stop() : start(); });
  const lapBtn = btn("LAP", () => lap());
  const resetBtn = btn("RESET", () => reset());
  btnRow.append(startBtn, lapBtn, resetBtn);
  host.append(btnRow);

  let handleCleanups = [];

  function start() {
    if (state.running) return;
    state.running = true;
    state._baseElapsed = null;
    state._baseTime = state.timeS;
    render();
  }
  function stop() {
    if (!state.running) return;
    state.running = false;
    state._baseElapsed = null;
    render();
  }
  function reset() {
    stop();
    state.timeS = 0;
    state.laps = [];
    state._baseElapsed = null;
    state._baseTime = 0;
    render();
  }
  function lap() {
    state.laps = [...state.laps, state.timeS];
    render();
  }

  function render(patch = {}) {
    const prevRunning = state.running;
    if (patch && typeof patch === "object") {
      if (patch.timeS !== undefined) state.timeS = Number(patch.timeS);
      if (patch.running !== undefined) state.running = Boolean(patch.running);
      if (patch.laps !== undefined) state.laps = patch.laps;
    }
    // handle running transitions from patch
    if (patch && patch.running === true && !prevRunning) {
      state.running = true;
      state._baseElapsed = null;
      state._baseTime = state.timeS;
    }
    if (patch && patch.running === false && prevRunning) {
      state.running = false;
      state._baseElapsed = null;
    }

    for (const c of handleCleanups) { try { c(); } catch {} }
    handleCleanups = [];

    const mm = Math.floor(state.timeS / 60);
    const ss = (state.timeS % 60).toFixed(2);
    const root = svgRoot(VIEWBOX, "Digital stopwatch");
    const lapLines = [];
    const recent = state.laps.slice(-4);
    const offsetBase = state.laps.length - recent.length;
    recent.forEach((t, i) => {
      const idx = offsetBase + i + 1;
      const prev = idx > 1 ? state.laps[idx - 2] : 0;
      const delta = t - prev;
      lapLines.push(text(`#${idx}  ${formatTime(t)}  +${formatTime(delta)}`, 805, 195 + i * 20, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "middle" }));
    });
    root.append(
      instrumentTitle("DIGITAL STOPWATCH", "0.01 s RESOLUTION"),
      // Analog chronometer dial cleanly left of LCD bezel (no overlap with x=320 border)
      circle(204, 210, 68, { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2.5 }),
      circle(204, 210, 58, { fill: "var(--bg-app)", stroke: "var(--border-subtle)", "stroke-width": 1.5 }),
      text("60", 204, 162, { fill: "var(--text-secondary)", "font-size": 9, "font-family": MONO, "text-anchor": "middle" }),
      text("30", 204, 263, { fill: "var(--text-secondary)", "font-size": 9, "font-family": MONO, "text-anchor": "middle" }),
      text("15", 256, 213, { fill: "var(--text-secondary)", "font-size": 9, "font-family": MONO, "text-anchor": "middle" }),
      text("45", 152, 213, { fill: "var(--text-secondary)", "font-size": 9, "font-family": MONO, "text-anchor": "middle" }),
      rect(300, 150, 360, 120, { rx: 16, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      rect(320, 170, 320, 80, { rx: 8, fill: "var(--bg-app)", stroke: "var(--accent-primary)", "stroke-width": 2 }),
      (() => { const t = text(`${String(mm).padStart(2, "0")}:${ss.padStart(5, "0")}`, 480, 225, { fill: "var(--accent-primary)", "font-size": 44, "font-family": MONO, "text-anchor": "middle", "font-weight": 700 }); lcdEl = t; return t; })(),
      rect(680, 150, 250, 200, { rx: 12, fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      text("LAP MEMORY", 805, 175, { fill: "var(--text-primary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle", "font-weight": 700 }),
      ...lapLines
    );
    // crown plunger handle (real hardware) at top of stopwatch
    const crown = document.createElementNS(SVG_NS, "g");
    crownEl = crown;
    crown.setAttribute("data-interactive-handle", "");
    crown.setAttribute("transform", "translate(480,120)");
    const crownCirc = document.createElementNS(SVG_NS, "circle");
    crownCirc.setAttribute("cx", "0"); crownCirc.setAttribute("cy", "0"); crownCirc.setAttribute("r", "14");
    crownCirc.setAttribute("fill", "var(--inst-brass)"); crownCirc.setAttribute("stroke", "var(--inst-bezel)"); crownCirc.setAttribute("stroke-width", "2");
    crown.append(crownCirc);
    const crownText = document.createElementNS(SVG_NS, "text");
    crownText.setAttribute("x", "0"); crownText.setAttribute("y", "5"); crownText.setAttribute("text-anchor", "middle");
    crownText.setAttribute("fill", "var(--inst-ink)"); crownText.setAttribute("font-size", "10"); crownText.setAttribute("font-family", MONO);
    crownText.textContent = "\u25B2";
    crown.append(crownText);
    root.append(crown);

    const handleCleanup = bindInteractiveHandle(crown, {
      label: "Adjust stopwatch elapsed time (arrows)",
      min, max, step,
      getValue: () => Number(state.timeS || 0),
      onChange: (v) => { state.timeS = v; state._baseElapsed = null; render(); },
      axis: "horizontal"
    });
    const clickHandler = () => { state.running ? stop() : start(); };
    crown.addEventListener("click", clickHandler);
    handleCleanups.push(handleCleanup);
    handleCleanups.push(() => crown.removeEventListener("click", clickHandler));

    svgHost.replaceChildren(root);
    if (canvasLifecycle) canvasLifecycle.resize();
    startBtn.textContent = state.running ? "STOP" : "START";
    return { ...state, timeS: state.timeS, running: state.running, laps: [...state.laps], formatted: formatTime(state.timeS) };
  }

  const keyHandler = (e) => {
    const target = e && e.target;
    const tag = target && target.tagName ? String(target.tagName).toLowerCase() : "";
    if (tag === "button" || tag === "input" || tag === "select" || tag === "textarea") return;
    if (e.code === "Space" || e.key === " ") { e.preventDefault(); state.running ? stop() : start(); }
    else if (e.key === "l" || e.key === "L") { e.preventDefault(); lap(); }
    else if (e.key === "r" || e.key === "R") { e.preventDefault(); reset(); }
  };
  host.tabIndex = 0;
  host.addEventListener("keydown", keyHandler);

  state.running = Boolean(state.running);
  render();
  if (state.running) { state.running = false; start(); }

  return {
    element: host,
    render,
    resize() { if (canvasLifecycle) canvasLifecycle.resize(); },
    destroy() {
      host.removeEventListener("keydown", keyHandler);
      if (canvasResizeDisconnect) canvasResizeDisconnect();
      if (canvasLifecycle) canvasLifecycle.destroy();
      for (const c of handleCleanups) { try { c(); } catch {} }
      handleCleanups = [];
      for (const c of btnCleanups.splice(0)) { try { c(); } catch {} }
      host.remove();
    },
    getState: () => ({ timeS: state.timeS, running: state.running, laps: [...state.laps], formatted: formatTime(state.timeS) })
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
      state.exceeded || F > (state.elasticLimitN || 8) ? text("ELASTIC LIMIT EXCEEDED", cx, 80, { fill: "var(--accent-fault)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }) : null,
      (() => { const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", `translate(${cx},${cy + 60 + (state.extensionCm||0)*2})`); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  { valueKey: "loadN", min: 0, max: 20, step: 0.1, handleLabel: "Adjust applied load", handleAxis: "vertical", handlePosition: () => [480, 320], loupe: false }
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
      state.airBubble ? text("AIR BUBBLE", cx + 60, cy + height / 2, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700 }) : null,
      (() => { const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", `translate(${cx + 40},${cy + height - 8})`); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  {
    valueKey: "riseCm",
    min: 0,
    max: 15,
    step: 0.1,
    handleLabel: "Adjust capillary rise",
    handleAxis: "vertical",
    handlePosition: (s) => [480, 120 + (s.riseCm || 5) * 12],
    loupe: true,
    loupeKind: "capillary",
    loupeRadius: 65,
    loupePosition: () => [825, 480],    canvas: true,
    canvasLabel: "Capillary meniscus canvas",
    drawCanvas: (ctx, w, h, state, elapsedMs) => {
      const cx = 480;
      const rise = state.riseCm || 5;
      const tubeH = rise * 12;
      const top = 120;
      const baseY = top + tubeH;
      const t = (elapsedMs || 0) / 1000;
      const shimmer = Math.sin(t * 3) * 2.5;
      // meniscus shimmer (concave) strictly inside bore
      ctx.strokeStyle = getCssVar("--accent-primary", "");
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx - 18, baseY + shimmer);
      ctx.quadraticCurveTo(cx, baseY - 8 + shimmer, cx + 18, baseY + shimmer);
      ctx.stroke();
      // subtle liquid column
      ctx.save();
      ctx.globalAlpha = 0.18;
      ctx.fillStyle = getCssVar("--accent-primary", "");
      ctx.fillRect(cx - 16, top, 32, tubeH);
      ctx.restore();
    }
  }
);

// --- Stokes Viscosity Tube ---
export const mountStokesViscosityTube = makeMount(
  { ballRadiusMm: 2, terminalVelocityCmS: 5, wallEffect: false, measuredTooEarly: false, tooEarly: false },
  (state) => {
    const cx = 480, cy = 120;
    const tubeR = 40, travel = 260;
    const tooEarly = state.measuredTooEarly ?? state.tooEarly;
    const root = svgRoot(VIEWBOX, "Stokes viscosity tube");
    // graduated scale marks on the glass cylinder
    const scaleMarks = [];
    for (let i = 0; i <= 10; i++) {
      const y = cy + (travel / 10) * i;
      scaleMarks.push(line(cx - tubeR - 6, y, cx - tubeR, y, { stroke: "var(--text-muted)", "stroke-width": 1 }));
      scaleMarks.push(text(String(i), cx - tubeR - 14, y + 3, { fill: "var(--text-muted)", "font-size": 9, "font-family": MONO, "text-anchor": "end" }));
    }
    root.append(
      instrumentTitle("STOKES VISCOSITY TUBE", "v_t = 2r\u00b2(\u03c1_s\u2212\u03c1_l)g / 9\u03b7"),
      line(cx - tubeR, cy, cx - tubeR, cy + travel, { stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      line(cx + tubeR, cy, cx + tubeR, cy + travel, { stroke: "var(--inst-glass-stroke)", "stroke-width": 2 }),
      ...scaleMarks,
      text(`v_t = ${state.terminalVelocityCmS} cm/s`, cx, cy + travel + 25, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      state.wallEffect ? text("WALL EFFECT", cx + tubeR + 70, cy + travel / 2, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null,
      tooEarly ? text("BEFORE TERMINAL v", 120, 90, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "start" }) : null,
      (() => { const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", `translate(${cx},${cy})`); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  {
    valueKey: "terminalVelocityCmS",
    min: 0.1,
    max: 20,
    step: 0.1,
    handleLabel: "Adjust terminal velocity",
    handleAxis: "vertical",
    handlePosition: () => [480, 120],
    loupe: true,
    loupeKind: "stokes",
    loupeRadius: 100,
    loupePosition: () => [800, 400],    canvas: true,
    canvasLabel: "Stokes falling sphere canvas",
    drawCanvas: (ctx, w, h, state, elapsedMs) => {
      const cx = 480;
      const tubeR = 40;
      const top = 120;
      const travel = 260;
      // clip strictly inside tube bore
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - tubeR, top, tubeR * 2, travel);
      ctx.clip();
      // fluid streamlines
      ctx.strokeStyle = getCssVar("--inst-glass-stroke", "");
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 1;
      for (let i = -tubeR + 6; i < tubeR; i += 8) {
        ctx.beginPath();
        ctx.moveTo(cx + i, top);
        ctx.lineTo(cx + i, top + travel);
        ctx.stroke();
      }
      // single animated steel sphere falling smoothly
      const t = (elapsedMs || 0) / 1000;
      const v = state.terminalVelocityCmS || 5;
      const y = top + ((t * v * 4) % travel);
      const ballR = (state.ballRadiusMm || 2) * 3;
      ctx.fillStyle = getCssVar("--inst-brass", "");
      ctx.beginPath();
      ctx.arc(cx, y, ballR, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = getCssVar("--inst-ink", "");
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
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
      text(`e = ${e >= 0 ? "+" : ""}${e.toFixed(2)} cm`, cx, openEndY + 22, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      text("Node: closed end \u2022 Antinode: open mouth", cx, openEndY + 40, { fill: "var(--text-secondary)", "font-size": 10, "font-family": MONO, "text-anchor": "middle" }),
      (state.l2Cm || 0) < 3 * (state.l1Cm || 0) ? text("NEGATIVE END CORRECTION", cx, openEndY + 58, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null,
      (() => { const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", `translate(${cx},${80 + (state.l1Cm || 16) * 2})`); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  {
    valueKey: "l1Cm",
    min: 1,
    max: 80,
    step: 0.1,
    handleLabel: "Adjust first resonance length",
    handleAxis: "vertical",
    handlePosition: (s) => [480, 80 + (s.l1Cm || 16) * 2],
    loupe: false,
    canvas: true,
    canvasLabel: "Resonance air column canvas",
    drawCanvas: (ctx, w, h, state, elapsedMs) => {
      const cx = 480;
      const top = 80;
      const bottom = 400;
      const t = (elapsedMs || 0) / 1000;
      const phase = t * 4;
      // standing wave clipped inside air column only
      ctx.save();
      ctx.beginPath();
      ctx.rect(cx - 15, top, 30, bottom - top);
      ctx.clip();
      ctx.strokeStyle = getCssVar("--accent-amber", "");
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (let y = top; y <= bottom; y += 2) {
        const x = cx + Math.sin((y - top) * 0.08 + phase) * 8;
        if (y === top) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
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
      rect(cx - 30, cy - 20, 60, 40, { rx: 4, fill: "var(--inst-brass)", stroke: "var(--inst-wood)", "stroke-width": 2, transform: `rotate(${-state.angleDeg || 0} ${cx} ${cy})` }),      text(`\u03b8 = ${(state.angleDeg || 0).toFixed(1)}\u00b0`, cx, y2 - 20, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`\u03bc = ${(state.coefficient || 0).toFixed(2)}`, cx, y2 - 5, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`F_applied = ${(state.appliedForceN || 0).toFixed(1)} N (parallel)`, cx, y1 + 30, { fill: "var(--accent-amber)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      (() => { const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", `translate(${cx},${cy})`); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  { valueKey: "angleDeg", min: 0, max: 60, step: 1, handleLabel: "Adjust incline angle", handleAxis: "horizontal", handlePosition: () => [480, 300], loupe: false }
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
      rect(zeroX - 20, cy - 40, scaleLen + 40, 80, { rx: 8, fill: "var(--inst-wood)", stroke: "var(--inst-wood)", "stroke-width": 2 }),      line(zeroX, cy, zeroX + scaleLen, cy, { stroke: "var(--inst-ink)", "stroke-width": 2 }),
      ...Array.from({ length: maxForce + 1 }, (_, i) => line(zeroX + i * pxPerN, cy - 8, zeroX + i * pxPerN, cy + 8, { stroke: "var(--inst-ink)", "stroke-width": 1.2 })),
      line(needleX, cy - 25, needleX, cy + 25, { stroke: "var(--accent-fault)", "stroke-width": 2.5 }),
      text(`${current.toFixed(1)} N`, cx, cy + 60, { fill: "var(--accent-primary)", "font-size": 18, "font-family": MONO, "text-anchor": "middle" }),
      (() => { const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", `translate(${needleX},${cy})`); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  { valueKey: "loadN", min: 0, max: 20, step: 0.1, handleLabel: "Adjust load", handleAxis: "vertical", handlePosition: (s) => {
    const maxForce = s.rangeN || 10;
    const current = s.loadN || 0;
    const cx = 480, cy = 260;
    const scaleLen = 260;
    const zeroX = cx - scaleLen / 2;
    const pxPerN = scaleLen / maxForce;
    return [zeroX + current * pxPerN, cy];
  }, loupe: false }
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
      circle(cx, cy + 40, 18, { fill: "var(--inst-brass)", stroke: "var(--inst-wood)", "stroke-width": 1 }),
      text(`W_air = ${(state.weightAirN || 0).toFixed(1)} N`, cx, cy - 90, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`W_liq = ${(state.weightWaterN || 0).toFixed(1)} N`, cx, cy - 70, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      text(`F_b = ${buoyant.toFixed(2)} N`, cx, cy + 124, { fill: "var(--accent-primary)", "font-size": 16, "font-family": MONO, "text-anchor": "middle" }),
      state.touchingBottom ? text("TOUCHING BOTTOM (FAULT)", cx, cy + 148, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null,
      state.spoutNotPrimed ? text("SPOUT NOT PRIMED", cx, cy + 168, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null,
      (() => { const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", `translate(${cx},${cy + 40})`); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  {
    valueKey: "weightWaterN",
    min: 0,
    max: 20,
    step: 0.1,
    handleLabel: "Adjust weight in liquid",
    handleAxis: "vertical",
    handlePosition: () => [480, 240],
    loupe: false,
    canvas: true,
    canvasLabel: "Archimedes buoyancy canvas",
    drawCanvas: (ctx, w, h, state) => {
      const cx = 480, cy = 200;
      ctx.save();
      ctx.globalAlpha = 0.22;
      ctx.fillStyle = getCssVar("--accent-primary", "");
      ctx.fillRect(cx - 116, cy, 232, 96);
      ctx.restore();
      ctx.save();
      ctx.globalAlpha = 0.5;
      ctx.strokeStyle = getCssVar("--inst-glass-stroke", "");
      ctx.strokeRect(cx - 116, cy, 232, 96);
      ctx.restore();
      ctx.fillStyle = getCssVar("--inst-brass", "");
      ctx.beginPath();
      ctx.arc(cx, cy + 40, 14, 0, Math.PI * 2);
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
    const iDx = cx - srcX, iDy = cy - srcY, iLen = Math.hypot(iDx, iDy) || 1;
    const iNx = (-iDy / iLen) * 9, iNy = (iDx / iLen) * 9;
    const rDx = detX - cx, rDy = detY - cy, rLen = Math.hypot(rDx, rDy) || 1;
    const rNx = (-rDy / rLen) * 9, rNy = (rDx / rLen) * 9;
    const root = svgRoot(VIEWBOX, "Sound reflection rig");
    // rotated cylindrical tubes (thicker strokes) pivoted at wall
    root.append(
      instrumentTitle("SOUND REFLECTION", "i = r"),
      // incident cylindrical tube (shaded wall body + inner bore + end caps)
      path(`M ${srcX + iNx} ${srcY + iNy} L ${cx + iNx} ${cy + iNy} L ${cx - iNx} ${cy - iNy} L ${srcX - iNx} ${srcY - iNy} Z`, { fill: "var(--accent-primary)", opacity: 0.18, stroke: "none" }),
      path(`M ${srcX + iNx} ${srcY + iNy} L ${cx + iNx} ${cy + iNy}`, { stroke: "var(--accent-primary)", "stroke-width": 1.5, opacity: 0.6 }),
      path(`M ${srcX - iNx} ${srcY - iNy} L ${cx - iNx} ${cy - iNy}`, { stroke: "var(--accent-primary)", "stroke-width": 1.5, opacity: 0.6 }),
      line(srcX, srcY, cx, cy, { stroke: "var(--accent-primary)", "stroke-width": 2 }),
      circle(srcX, srcY, 9, { fill: "var(--accent-primary)", opacity: 0.4, stroke: "var(--accent-primary)", "stroke-width": 1.5 }),
      // reflected cylindrical tube
      path(`M ${cx + rNx} ${cy + rNy} L ${detX + rNx} ${detY + rNy} L ${detX - rNx} ${detY - rNy} L ${cx - rNx} ${cy - rNy} Z`, { fill: "var(--accent-amber)", opacity: 0.18, stroke: "none" }),
      path(`M ${cx + rNx} ${cy + rNy} L ${detX + rNx} ${detY + rNy}`, { stroke: "var(--accent-amber)", "stroke-width": 1.5, opacity: 0.6 }),
      path(`M ${cx - rNx} ${cy - rNy} L ${detX - rNx} ${detY - rNy}`, { stroke: "var(--accent-amber)", "stroke-width": 1.5, opacity: 0.6 }),
      line(cx, cy, detX, detY, { stroke: "var(--accent-amber)", "stroke-width": 2 }),
      circle(detX, detY, 9, { fill: "var(--accent-amber)", opacity: 0.4, stroke: "var(--accent-amber)", "stroke-width": 1.5 }),
      // open end-cap rings at reflecting wall
      circle(cx, cy, 10, { fill: "none", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
      circle(srcX, srcY, 18, { fill: "var(--accent-primary)" }),
      text("Source", srcX, srcY + 40, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      circle(detX, detY, 18, { fill: "var(--accent-amber)" }),
      text("Detector", detX, detY + 40, { fill: "var(--text-secondary)", "font-size": 11, "font-family": MONO, "text-anchor": "middle" }),
      text(`i = ${i}\u00b0`, srcX + 30, srcY - 25, { fill: "var(--accent-primary)", "font-size": 12, "font-family": MONO }),
      text(`r = ${r}\u00b0`, detX + 30, detY - 25, { fill: "var(--accent-amber)", "font-size": 12, "font-family": MONO }),      // reflecting wall (full height)
      line(cx, cy - 160, cx, cy + 160, { stroke: "var(--inst-bezel)", "stroke-width": 4 }),
      // full-height acoustic baffle partition (before normal)
      state.bafflePresent ? rect(cx - 6, cy - 180, 12, 360, { fill: "var(--inst-brass)", stroke: "var(--inst-wood)", "stroke-width": 1 }) : null,      // dashed normal AFTER wall and baffle
      line(cx, cy - 140, cx, cy + 140, { stroke: "var(--text-muted)", "stroke-width": 1.5, "stroke-dasharray": "6 4" }),
      text("Normal", cx + 8, cy - 150, { fill: "var(--text-muted)", "font-size": 10, "font-family": MONO }),
      !state.bafflePresent ? text("BAFFLE REMOVED", cx, cy - 195, { fill: "var(--accent-fault)", "font-size": 12, "font-weight": 700, "text-anchor": "middle" }) : null,      (!state.bafflePresent || state.directLeakage) ? path(`M ${srcX} ${srcY} Q ${cx} ${cy-60} ${detX} ${detY}`, { fill: "none", stroke: "var(--accent-fault)", "stroke-width": 2, "stroke-dasharray": "4 3" }) : null,      state.directLeakage ? text("DIRECT LEAKAGE", cx, cy - 130, { fill: "var(--accent-fault)", "font-size": 11, "font-weight": 700, "text-anchor": "middle" }) : null,
      (() => { const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", `translate(${srcX},${srcY})`); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  {
    valueKey: "angleIncidenceDeg",
    min: 0,
    max: 90,
    step: 1,
    handleLabel: "Adjust angle of incidence",
    handleAxis: "horizontal",
    handlePosition: (s) => {
      const i = (s.angleIncidenceDeg || 0) * Math.PI / 180;
      const L = 180, cx = 480, cy = 280;
      return [cx - L * Math.cos(i), cy - L * Math.sin(i)];
    },
    loupe: false,
    canvas: true,
    canvasLabel: "Sound reflection wave canvas",
    drawCanvas: (ctx, w, h, state, elapsedMs) => {
      const cx = 480;
      const cy = 280;
      const i = (state.angleIncidenceDeg || 0) * Math.PI / 180;
      const r = (state.angleReflectionDeg || 0) * Math.PI / 180;
      const L = 180;
      const t = (elapsedMs || 0) / 1000;
      const srcX = cx - L * Math.cos(i);
      const srcY = cy - L * Math.sin(i);
      const detX = cx + L * Math.cos(r);
      const detY = cy - L * Math.sin(r);
      // incident & reflected rays
      ctx.strokeStyle = getCssVar("--accent-primary", "");
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(srcX, srcY);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      ctx.strokeStyle = getCssVar("--accent-amber", "");
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(detX, detY);
      ctx.stroke();
      // traveling wavefront arcs
      function wavefronts(x0, y0, x1, y1, color) {
        const dx = x1 - x0, dy = y1 - y0;
        const len = Math.hypot(dx, dy) || 1;
        const ang = Math.atan2(dy, dx);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.5;
        for (let k = 0; k < 4; k++) {
          const frac = ((t * 0.6 + k * 0.25) % 1);
          const px = x0 + dx * frac;
          const py = y0 + dy * frac;
          ctx.beginPath();
          ctx.arc(px, py, 12, ang - Math.PI / 2, ang + Math.PI / 2);
          ctx.stroke();
        }
      }
      wavefronts(srcX, srcY, cx, cy, getCssVar("--accent-primary", ""));
      wavefronts(cx, cy, detX, detY, getCssVar("--accent-amber", ""));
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
      rect(cx - 120, cy - 80, 240, 160, { rx: 8, fill: "var(--inst-wood)", stroke: "var(--inst-wood)", "stroke-width": 2 }),      circle(cx, cy - 40, 18, { fill: "var(--accent-primary)" }),
      text(`Mag: ${state.magnification}\u00d7`, cx, cy - 10, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      line(cx, cy + 60, cx, cy + 160, { stroke: "var(--accent-primary)", "stroke-width": 1 }),
      text(`Focus: ${(state.focus || 0).toFixed(2)} mm`, cx, cy + 180, { fill: "var(--text-secondary)", "font-size": 12, "font-family": MONO, "text-anchor": "middle" }),
      (() => { const fy = clamp(state.focus || 0, -10, 10) * 6; const g = document.createElementNS(SVG_NS, "g"); g.setAttribute("data-interactive-handle", ""); g.setAttribute("transform", `translate(${cx},${cy + fy})`); const h = document.createElementNS(SVG_NS, "rect"); h.setAttribute("x","-7"); h.setAttribute("y","-7"); h.setAttribute("width","14"); h.setAttribute("height","14"); h.setAttribute("rx","3"); h.setAttribute("fill","var(--inst-brass)"); h.setAttribute("stroke","var(--inst-bezel)"); h.setAttribute("stroke-width","2"); g.append(h); return g; })()
    );
    return root;
  },
  {
    valueKey: "focus",
    min: -50,
    max: 50,
    step: 0.1,
    handleLabel: "Adjust fine focus",
    handleAxis: "vertical",
    handlePosition: (s) => [480, 200 + clamp(s.focus || 0, -10, 10) * 6],
    loupe: true,
    loupeKind: "capillary",
    loupeRadius: 110,
    loupePosition: () => [800, 280]
  }
);
