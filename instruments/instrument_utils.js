export const SVG_NS = "http://www.w3.org/2000/svg";

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function formatNumber(value, digits = 2) {
  return Number.isFinite(Number(value)) ? Number(value).toFixed(digits) : "—";
}

// Note: "svg" intentionally stays outside HTML_TAGS so el("svg") uses createElementNS(SVG_NS, "svg").
const HTML_TAGS = new Set([
  "div", "section", "span", "p", "h1", "h2", "h3", "button", "label", "output",
  "table", "thead", "tbody", "tr", "th", "td",
  "canvas", "input", "select", "option", "a", "pre", "code"
]);

export function el(tag, attrs = {}, children = []) {
  const node = HTML_TAGS.has(tag)
    ? document.createElement(tag)
    : document.createElementNS(SVG_NS, tag);
  setAttributes(node, attrs);
  append(node, ...children);
  return node;
}

export function setAttributes(node, attrs = {}) {
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null) continue;
    if (key === "text" || key === "textContent") node.textContent = String(value);
    else node.setAttribute(key, String(value));
  }
  return node;
}

export function append(parent, ...children) {
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null) continue;
    parent.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return parent;
}

export function group(attrs = {}, children = []) {
  if (Array.isArray(attrs)) return el("g", {}, attrs);
  return el("g", attrs, children);
}

export function rect(x, y, width, height, attrs = {}) {
  return el("rect", { x, y, width, height, ...attrs });
}

export function circle(cx, cy, r, attrs = {}) {
  return el("circle", { cx, cy, r, ...attrs });
}

export function line(x1, y1, x2, y2, attrs = {}) {
  return el("line", { x1, y1, x2, y2, ...attrs });
}

export function path(d, attrs = {}) {
  return el("path", { d, ...attrs });
}

export function text(value, x, y, attrs = {}) {
  return el("text", { x, y, text: String(value), ...attrs });
}

export function svgRoot(viewBox, ariaLabel, className = "instrument-svg") {
  return el("svg", {
    viewBox,
    role: "img",
    "aria-label": ariaLabel,
    class: className,
    preserveAspectRatio: "xMidYMid meet",
    xmlns: SVG_NS
  });
}

export function linearTicks({
  x1,
  y1,
  x2,
  y2,
  count = 10,
  majorEvery = 5,
  majorLength = 12,
  minorLength = 7,
  attrs = {}
}) {
  const ticks = group({ class: "instrument-ticks" });
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy) || 1;
  const nx = -dy / length;
  const ny = dx / length;
  for (let index = 0; index <= count; index += 1) {
    const major = index % majorEvery === 0;
    const size = major ? majorLength : minorLength;
    const t = index / count;
    const x = lerp(x1, x2, t);
    const y = lerp(y1, y2, t);
    ticks.append(line(x, y, x + nx * size, y + ny * size, {
      stroke: "var(--inst-ink)",
      "stroke-width": major ? 1.5 : 0.8,
      "stroke-linecap": "round",
      ...attrs
    }));
  }
  return ticks;
}

export function brassTerminal(cx, cy, label, polarity = "", labelDy = 28) {
  return group({ class: "binding-terminal" }, [
    circle(cx, cy, 12, { fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 2 }),
    circle(cx, cy, 7, { fill: "var(--inst-brass)", stroke: "#7c5a24", "stroke-width": 1 }),
    circle(cx, cy, 2.5, { fill: "var(--inst-bezel)" }),
    label ? text(label, cx, cy + labelDy, {
      fill: "var(--text-secondary)",
      "font-size": 14,
      "font-family": "var(--font-mono)",
      "text-anchor": "middle"
    }) : null,
    polarity ? text(polarity, cx, cy - 19, {
      fill: polarity === "+" ? "var(--accent-positive)" : "var(--accent-negative)",
      "font-size": 15,
      "font-weight": 700,
      "text-anchor": "middle"
    }) : null
  ]);
}

export function instrumentTitle(title, subtitle, x = 24, y = 30) {
  return group({ class: "instrument-caption" }, [
    text(title, x, y, {
      fill: "var(--text-primary)",
      "font-size": 18,
      "font-weight": 650,
      "font-family": "var(--font-sans)"
    }),
    subtitle ? text(subtitle, x, y + 22, {
      fill: "var(--text-secondary)",
      "font-size": 15,
      "font-family": "var(--font-mono)",
      "letter-spacing": "0.03em"
    }) : null
  ]);
}

/**
 * Instrument modules export mount<InstrumentName>(container, initialState).
 * The returned lifecycle is { element, render, resize, destroy }.
 * render(nextState) shallow-merges a partial state and updates the apparatus.
 */
