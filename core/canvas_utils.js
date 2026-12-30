const DEFAULT_DPR_CAP = 2;

export function getDpr() {
  return Math.min(globalThis.window?.devicePixelRatio || 1, DEFAULT_DPR_CAP);
}

export function resizeCanvas(canvas, cssWidth, cssHeight) {
  if (!canvas) throw new TypeError("A canvas element is required");
  const width = Math.max(1, Number(cssWidth) || canvas.clientWidth || 1);
  const height = Math.max(1, Number(cssHeight) || canvas.clientHeight || 1);
  const dpr = getDpr();
  const backingWidth = Math.round(width * dpr);
  const backingHeight = Math.round(height * dpr);
  if (canvas.width !== backingWidth) canvas.width = backingWidth;
  if (canvas.height !== backingHeight) canvas.height = backingHeight;
  // CSS owns the display size; only the backing store is changed here.
  // Setting inline pixel dimensions would lock responsive canvases to their first size.
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas 2D context is unavailable");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  return { ctx, width, height, dpr };
}

export function prepareCanvasFrame(canvas, cssWidth, cssHeight) {
  const surface = resizeCanvas(canvas, cssWidth, cssHeight);
  const { ctx, width, height, dpr } = surface;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return surface;
}

export function createHiDPICanvas({ width = 320, height = 180, label = "Simulation canvas" } = {}) {
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", label);
  canvas.width = Math.round(width * getDpr());
  canvas.height = Math.round(height * getDpr());
  const resize = (nextWidth, nextHeight) => resizeCanvas(
    canvas,
    nextWidth || canvas.clientWidth || width,
    nextHeight || canvas.clientHeight || height
  );
  resize(width, height);
  return { canvas, resize };
}

export function crispLine(ctx, x1, y1, x2, y2) {
  const vertical = Math.abs(x2 - x1) < 0.01;
  const horizontal = Math.abs(y2 - y1) < 0.01;
  const offset = vertical || horizontal ? 0.5 : 0;
  ctx.beginPath();
  ctx.moveTo(x1 + (vertical ? offset : 0), y1 + (horizontal ? offset : 0));
  ctx.lineTo(x2 + (vertical ? offset : 0), y2 + (horizontal ? offset : 0));
  ctx.stroke();
}

export function drawArrow(ctx, x1, y1, x2, y2, { size = 8, width = 1.8 } = {}) {
  const angle = Math.atan2(y2 - y1, x2 - x1);
  ctx.save();
  ctx.lineWidth = width;
  crispLine(ctx, x1, y1, x2, y2);
  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - size * Math.cos(angle - Math.PI / 6), y2 - size * Math.sin(angle - Math.PI / 6));
  ctx.lineTo(x2 - size * Math.cos(angle + Math.PI / 6), y2 - size * Math.sin(angle + Math.PI / 6));
  ctx.closePath();
  ctx.fillStyle = ctx.strokeStyle;
  ctx.fill();
  ctx.restore();
}

export function withCanvasLifecycle(canvas, draw, { width, height, animate = false } = {}) {
  let frame = 0;
  let running = false;
  let disposed = false;
  let resumeAfterVisibility = false;
  let startedAt = 0;
  const nowMs = () => (typeof performance !== "undefined" && typeof performance.now === "function") ? performance.now() : Date.now();
  const tick = (timestamp) => {
    frame = 0;
    if (disposed) return;
    if (globalThis.document?.hidden) {
      resumeAfterVisibility = running;
      running = false;
      return;
    }
    if (!startedAt) startedAt = (typeof timestamp === "number" && Number.isFinite(timestamp)) ? timestamp : nowMs();
    const elapsed = ((typeof timestamp === "number" && Number.isFinite(timestamp)) ? timestamp : nowMs()) - startedAt;
    const cssWidth = width || canvas.clientWidth;
    const cssHeight = height || canvas.clientHeight;
    draw(canvas, cssWidth, cssHeight, elapsed);
    if (animate && !disposed && !globalThis.document?.hidden) frame = requestAnimationFrame(tick);
    else running = false;
  };
  const start = () => {
    if (running || disposed) return;
    if (globalThis.document?.hidden) {
      resumeAfterVisibility = true;
      return;
    }
    running = true;
    if (!startedAt) startedAt = nowMs();
    frame = requestAnimationFrame(tick);
  };
  const stop = () => {
    running = false;
    resumeAfterVisibility = false;
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  };
  const onVisibilityChange = () => {
    if (globalThis.document?.hidden) {
      if (running) resumeAfterVisibility = true;
      running = false;
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
    } else if (resumeAfterVisibility && !disposed) {
      resumeAfterVisibility = false;
      start();
    }
  };
  globalThis.document?.addEventListener("visibilitychange", onVisibilityChange);
  const resize = () => {
    if (disposed) return;
    const cssWidth = width || canvas.clientWidth;
    const cssHeight = height || canvas.clientHeight;
    const elapsed = startedAt ? nowMs() - startedAt : 0;
    draw(canvas, cssWidth, cssHeight, elapsed);
  };
  return {
    start,
    stop,
    resize,
    destroy() {
      disposed = true;
      stop();
      globalThis.document?.removeEventListener("visibilitychange", onVisibilityChange);
    }
  };
}

export function observeCanvasResize(canvas, callback) {
  if (typeof ResizeObserver === "undefined") return () => {};
  const observer = new ResizeObserver(() => callback(canvas.clientWidth, canvas.clientHeight));
  observer.observe(canvas);
  return () => observer.disconnect();
}
