import test from "node:test";
import assert from "node:assert/strict";

// Minimal DOM shim so primer SVG builders can run under Node.
if (typeof globalThis.document === "undefined") {
  function Node() {}
  globalThis.Node = Node;
  function makeEl(tag) {
    const attrs = {};
    const children = [];
    const el = {
      tagName: String(tag).toUpperCase(),
      style: { cssText: "" },
      dataset: {},
      _children: children,
      getAttribute(name) { return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null; },
      setAttribute(name, value) { attrs[name] = String(value); },
      removeAttribute(name) { delete attrs[name]; },
      appendChild(child) { children.push(child); if (child) child.parentNode = el; return child; },
      append(...xs) { for (const x of xs.flat(Infinity)) { if (x === null || x === undefined) continue; if (typeof x === "string") this.appendChild({ nodeType: 3, textContent: x, parentNode: el }); else this.appendChild(x); } },
      replaceChildren(...xs) { children.length = 0; this.append(...xs); },
      remove() {},
      querySelector(sel) { const all = this.querySelectorAll(sel); return all.length ? all[0] : null; },
      querySelectorAll(sel) {
        const out = [];
        function match(node, s) {
          s = String(s).trim();
          if (!s) return false;
          if (/^[a-zA-Z]+$/.test(s)) return String(node.tagName || "").toLowerCase() === s.toLowerCase();
          const am = s.match(/^\[([^\]=]+)(?:="([^"]*)")?\]$/);
          if (am) {
            const attr = am[1];
            const val = am[2];
            const actual = typeof node.getAttribute === "function" ? node.getAttribute(attr) : node[attr];
            if (val === undefined) return actual !== null && actual !== undefined;
            return String(actual) === val;
          }
          return false;
        }
        function walk(node) {
          for (const c of (node && node._children) || []) {
            if (c && typeof c === "object") {
              if (match(c, sel)) out.push(c);
              walk(c);
            }
          }
        }
        walk(this);
        return out;
      },
      parentNode: null,
    };
    Object.defineProperty(el, "textContent", {
      configurable: true,
      enumerable: true,
      get() { return children.map((c) => (typeof c === "string" ? c : (c && c.textContent) || "")).join(""); },
      set(v) { children.length = 0; children.push(String(v)); }
    });
    Object.setPrototypeOf(el, Node.prototype);
    return el;
  }
  globalThis.document = {
    createElement(tag) { return makeEl(tag); },
    createElementNS(ns, tag) { const el = makeEl(tag); el.namespaceURI = ns; return el; },
    createTextNode(t) { return { nodeType: 3, textContent: String(t) }; },
  };
}

const mod = await import("../instruments/physics/primers.js");

const KINDS = ["vernier", "screwGauge", "spherometer", "pendulum", "spring", "capillary", "stokes", "resonance", "friction", "buoyancy", "soundReflection"];

function allText(node) {
  const out = [];
  function walk(n) {
    if (!n) return;
    if (typeof n === "string") { out.push(n); return; }
    if (n.textContent && typeof n.textContent === "string" && n._children && n._children.length === 0) {
      // leaf text element
    }
    if (n.getAttribute && n.getAttribute("x") !== null && n.getAttribute("y") !== null) {
      const t = n.textContent;
      if (t) out.push(t);
    }
    for (const c of (n._children || [])) walk(c);
  }
  walk(node);
  return out;
}

function findText(node, pattern) {
  const matches = [];
  function walk(n) {
    if (!n || typeof n !== "object") return;
    if (n.getAttribute && n.getAttribute("x") !== null && n.getAttribute("y") !== null) {
      const t = (n.textContent || "").trim();
      if (pattern instanceof RegExp ? pattern.test(t) : t === pattern) {
        matches.push(n);
      }
    }
    for (const c of (n._children || [])) walk(c);
  }
  walk(node);
  return matches;
}

function allLines(node) {
  const out = [];
  function walk(n) {
    if (!n || typeof n !== "object") return;
    if (String(n.tagName || "").toLowerCase() === "line") {
      const x1 = parseFloat(n.getAttribute("x1"));
      const y1 = parseFloat(n.getAttribute("y1"));
      const x2 = parseFloat(n.getAttribute("x2"));
      const y2 = parseFloat(n.getAttribute("y2"));
      if (Number.isFinite(x1) && Number.isFinite(y1) && Number.isFinite(x2) && Number.isFinite(y2)) {
        out.push({ node: n, x1, y1, x2, y2, stroke: n.getAttribute("stroke") });
      }
    }
    for (const c of (n._children || [])) walk(c);
  }
  walk(node);
  return out;
}

test("all physics primers return non-empty SVG with zero mojibake", () => {
  for (const kind of KINDS) {
    const svg = mod.physicsPrimerDiagram(kind);
    assert.ok(svg, `${kind} returns svg`);
    assert.equal(String(svg.tagName || "").toLowerCase(), "svg", `${kind} root is svg`);
    assert.ok((svg._children || []).length > 0, `${kind} has children`);
    const texts = allText(svg).join(" ");
    for (const seq of ["Ã", "â€", "Â"]) {
      assert.ok(!texts.includes(seq), `${kind} contains mojibake ${seq}`);
    }
  }
});

test("vernier primer separates formerly overlapping labels", () => {
  const svg = mod.physicsPrimerDiagram("vernier");
  const a = findText(svg, "vernier zero")[0];
  const b = findText(svg, "VSR × LC")[0];
  assert.ok(a && b, "both labels present");
  const ya = parseFloat(a.getAttribute("y"));
  const yb = parseFloat(b.getAttribute("y"));
  const xa = parseFloat(a.getAttribute("x"));
  const xb = parseFloat(b.getAttribute("x"));
  const verticalOk = Math.abs(ya - yb) >= 14;
  const horizontalOk = (xa + 80 < xb) || (xb + 80 < xa);
  assert.ok(verticalOk || horizontalOk, `vernier labels overlap: (${xa},${ya}) vs (${xb},${yb})`);
});

test("stokes primer has downward W/mg, upward F_b and F_v with distinct x", () => {
  const svg = mod.physicsPrimerDiagram("stokes");
  const texts = allText(svg).join(" ");
  assert.match(texts, /F_b/);
  assert.match(texts, /F_v/);
  assert.match(texts, /W\s*=\s*mg|mg/);
  const lines = allLines(svg);
  const downward = lines.filter((l) => l.y2 > l.y1);
  const upward = lines.filter((l) => l.y2 < l.y1);
  assert.ok(downward.length > 0, "missing downward vector");
  assert.ok(upward.length >= 2, "missing upward vectors");
  const xs = new Set(upward.map((l) => l.x1));
  assert.ok(xs.size >= 2, "upward vectors share x");
});

test("friction primer mg is vertical and N is tilted", () => {
  const svg = mod.physicsPrimerDiagram("friction");
  const lines = allLines(svg);
  const mgLine = lines.find((l) => Math.abs(l.x2 - l.x1) < 1 && l.y2 > l.y1);
  assert.ok(mgLine, "missing vertical mg");
  // Normal vector N: a non-vertical line from block center pointing up-left,
  // perpendicular-ish to the ramp (stroke primary, upward, x decreasing).
  const nLine = lines.find((l) => l.stroke === "var(--accent-primary)" && l.y2 < l.y1 && l.x2 < l.x1);
  assert.ok(nLine, "missing tilted normal N");
  assert.ok(Math.abs(nLine.x2 - nLine.x1) > 0.5, "N must be tilted, not vertical");
  // mg label must be clear of mg cos theta arrow tip
  const mgLabel = findText(svg, "mg")[0];
  const cosTipX = mgLine ? null : null;
  // locate mg cos theta dashed arrow tip: primary dashed downward-right
  const cosArrow = lines.find((l) => l.stroke === "var(--accent-primary)" && l.y2 > l.y1 && l.x2 > l.x1);
  assert.ok(cosArrow, "missing mg cos theta arrow");
  const mgLabelX = parseFloat(mgLabel.getAttribute("x"));
  const mgLabelY = parseFloat(mgLabel.getAttribute("y"));
  const sep = Math.hypot(mgLabelX - cosArrow.x2, mgLabelY - cosArrow.y2);
  assert.ok(sep >= 18, `mg label too close to mg cos theta tip: sep=${sep.toFixed(1)}`);
});

test("buoyancy primer string inside beaker and W longer than F_b", () => {
  const svg = mod.physicsPrimerDiagram("buoyancy");
  const lines = allLines(svg);
  // string: vertical line with y1 ~70-166
  const verticals = lines.filter((l) => Math.abs(l.x2 - l.x1) < 1);
  const stringLine = verticals.find((l) => l.y1 < l.y2 && l.y1 >= 60 && l.y2 <= 230);
  assert.ok(stringLine, "missing suspension string");
  const stringX = stringLine.x1;
  const beakerInnerLeft = 304;
  const beakerInnerRight = 476;
  assert.ok(stringX > beakerInnerLeft && stringX < beakerInnerRight, `string cuts wall: ${stringX}`);
  // W: positive (red) downward longest; F_b: primary (teal) upward
  const positiveDown = lines.filter((l) => l.stroke === "var(--accent-positive)" && l.y2 > l.y1);
  const primaryUp = lines.filter((l) => l.stroke === "var(--accent-primary)" && l.y2 < l.y1);
  assert.ok(positiveDown.length > 0, "missing W");
  assert.ok(primaryUp.length > 0, "missing F_b");
  const lenW = Math.max(...positiveDown.map((l) => Math.abs(l.y2 - l.y1)));
  // F_b is the primary upward line starting lower (solid center)
  const fb = primaryUp.reduce((a, b) => (a.y1 > b.y1 ? a : b));
  const lenFb = Math.abs(fb.y2 - fb.y1);
  assert.ok(lenW > lenFb, `W (${lenW}) not longer than F_b (${lenFb})`);
});

test("primer diagrams keep all non-footer shapes above y=272", () => {
  for (const kind of ["vernier", "stokes", "friction", "buoyancy"]) {
    const svg = mod.physicsPrimerDiagram(kind);
    // footer formula is at y=294; ensure no diagram primitive exceeds 272
    // (text y attributes included). Allow footer's own 294/318 by checking
    // that only the mono/label footer elements sit above 272.
    const offenders = [];
    function walk(n, depth = 0) {
      if (!n || typeof n !== "object") return;
      if (n.getAttribute) {
        for (const a of ["y", "y1", "y2"]) {
          const v = parseFloat(n.getAttribute(a));
          if (Number.isFinite(v) && v > 272) {
            const t = (n.textContent || "").trim();
            // footer formula/caption are allowed
            if (t !== "d = MSR + VSR × LC − ZE" && t !== "η = 2r²(ρ − σ)g / (9vₜ)" &&
                t !== "N = mg cos θ  •  fₘₐₓ = μₛN" && t !== "F_b = W_air − W_water  •  RD = W_air/F_b" &&
                t !== "50 VSD = 49 MSD • LC = 0.002 cm" && t !== "Measure only after terminal velocity is reached" &&
                t !== "Pull steadily along the plane; align the spring balance" && t !== "Suspend the solid freely; prime the overflow spout") {
              offenders.push({ kind, attr: a, v, text: t });
            }
          }
        }
      }
      for (const c of (n._children || [])) walk(c, depth + 1);
    }
    walk(svg);
    assert.equal(offenders.length, 0, `${kind} has primitives above 272: ${JSON.stringify(offenders.slice(0,5))}`);
  }
});

test("vernier annotations use light ink on dark background", () => {
  const svg = mod.physicsPrimerDiagram("vernier");
  for (const label of ["MSR", "VSR × LC", "0", "5", "10"]) {
    const nodes = findText(svg, label);
    for (const n of nodes) {
      const fill = n.getAttribute("fill");
      assert.notEqual(fill, "var(--inst-ink)", `${label} uses dark inst-ink`);
    }
  }
});

test("buoyancy spring balance above rim and F_b label clears liquid surface", () => {
  const svg = mod.physicsPrimerDiagram("buoyancy");
  const lines = allLines(svg);
  // spring balance bottom: rect y+height; find rect via all rects? Use vertical string segments.
  // beaker rim: top horizontal? We'll infer rimY as min y among beaker path? Use water surface line instead.
  // Find dashed liquid surface line (amber, horizontal)
  const surface = lines.find((l) => l.stroke === "var(--accent-amber)" && Math.abs(l.y1 - l.y2) < 0.5 && l.x2 > l.x1 && l.y1 >= 190 && l.y1 <= 210);
  assert.ok(surface, "missing liquid surface line");
  const surfaceY = surface.y1;
  // spring balance: find rect? search all rects
  const rects = [];
  function walkRects(n) {
    if (!n || typeof n !== "object") return;
    if (String(n.tagName || "").toLowerCase() === "rect") {
      const x = parseFloat(n.getAttribute("x")); const y = parseFloat(n.getAttribute("y"));
      const w = parseFloat(n.getAttribute("width")); const h = parseFloat(n.getAttribute("height"));
      if (Number.isFinite(x)&&Number.isFinite(y)&&Number.isFinite(w)&&Number.isFinite(h)) rects.push({x,y,w,h});
    }
    for (const c of (n._children || [])) walkRects(c);
  }
  walkRects(svg);
  // spring balance rect is the one near top center
  const balance = rects.reduce((a,b) => (a && a.y < b.y ? a : b));
  const balanceBottom = balance.y + balance.h;
  // beaker rim approximated as top of beaker path y=160; use surfaceY-40 as rim? Instead check balanceBottom < surfaceY - 10 (rim above surface)
  assert.ok(balanceBottom < surfaceY - 10, `balance bottom ${balanceBottom} not clear of rim/surface ${surfaceY}`);
  // F_b label clearance from surface line
  const fbLabel = findText(svg, "F_b")[0];
  assert.ok(fbLabel, "missing F_b label");
  const fbY = parseFloat(fbLabel.getAttribute("y"));
  assert.ok(Math.abs(fbY - surfaceY) >= 12, `F_b label ${fbY} too close to surface ${surfaceY}`);
});

test("stokes vectors satisfy visual equilibrium", () => {
  const svg = mod.physicsPrimerDiagram("stokes");
  const lines = allLines(svg);
  const downward = lines.filter((l) => l.stroke === "var(--accent-positive)" && l.y2 > l.y1);
  const upwardA = lines.filter((l) => l.stroke === "var(--accent-primary)" && l.y2 < l.y1);
  const upwardB = lines.filter((l) => l.stroke === "var(--accent-amber)" && l.y2 < l.y1);
  const lenW = Math.max(...downward.map((l) => Math.abs(l.y2 - l.y1)));
  const lenFb = Math.max(...upwardA.map((l) => Math.abs(l.y2 - l.y1)));
  const lenFv = Math.max(...upwardB.map((l) => Math.abs(l.y2 - l.y1)));
  assert.ok(Math.abs((lenFv + lenFb) - lenW) <= 4, `equilibrium off: ${lenFv}+${lenFb} vs ${lenW}`);
  // W = mg label clears steady region line
  const wLabel = findText(svg, "W = mg")[0];
  assert.ok(wLabel, "missing W = mg label");
  const steadyLines = lines.filter((l) => l.stroke === "var(--accent-success)" && Math.abs(l.y1-l.y2)<0.5);
  const steadyY = steadyLines.map((l)=>l.y1).sort()[0];
  const wY = parseFloat(wLabel.getAttribute("y"));
  assert.ok(Math.abs(wY - steadyY) >= 10, `W=mg label ${wY} too close to steady line ${steadyY}`);
});

test("friction mg label has clear separation from mg cos theta tip", () => {
  // already covered in friction test; keep as alias assertion
  const svg = mod.physicsPrimerDiagram("friction");
  const lines = allLines(svg);
  const cosArrow = lines.find((l) => l.stroke === "var(--accent-primary)" && l.y2 > l.y1 && l.x2 > l.x1);
  const mgLabel = findText(svg, "mg")[0];
  const sep = Math.hypot(parseFloat(mgLabel.getAttribute("x")) - cosArrow.x2, parseFloat(mgLabel.getAttribute("y")) - cosArrow.y2);
  assert.ok(sep >= 18, `sep=${sep}`);
});