// Pure 2D SVG view for the Class 11 spherometer lab.
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function getCssVar(name, fallback) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback || "";
  } catch {
    return fallback || "";
  }
}

function h(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "checked") node.checked = Boolean(value);
    else if (key === "value") node.value = value;
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

export function primerDiagram() {
  return physicsPrimerDiagram("spherometer");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-spherometer",
    title: "Spherometer and radius of curvature",
    badge: "Measurement Bench",
    equation: "R = l²/(6h) + h/2  •  LC = 0.01 mm",
    evaluate,
    controls: [
      { key: "legSpacing", label: "Leg spacing l", unit: "mm", min: 20, max: 80, step: 1, defaultValue: 50, digits: 0 },
      { key: "height", label: "Sagitta h", unit: "mm", min: 0.1, max: 10, step: 0.1, defaultValue: 5, digits: 2 },
      { key: "flatGlassZeroMm", label: "Flat-glass zero", unit: "mm", min: -1, max: 1, step: 0.01, defaultValue: 0, digits: 2 }
    ],
    toggles: [
      { key: "baseLevel", label: "Base level on sphere" },
      { key: "backlash", label: "Screw backlash present" },
      { key: "backlashCompensated", label: "Backlash compensated" },
      { key: "flatGlassZeroApplied", label: "Apply flat-glass zero" }
    ],
    telemetry: [
      { key: "legSpacingMm", label: "Leg spacing l", unit: "mm", digits: 1 },
      { key: "heightMm", label: "Sagitta h", unit: "mm", digits: 2 },
      { key: "radiusMm", label: "Radius R", unit: "mm", digits: 2 }
    ],
    setup(host, initial) {
      const listeners = [];
      const listen = (target, type, handler) => {
        target.addEventListener(type, handler);
        listeners.push(() => { try { target.removeEventListener(type, handler); } catch (e) {} });
      };

      const boardHost = h("div", { class: "instrument-mount" });
      const boardWrap = h("div", { style: "position:relative;width:100%;aspect-ratio:960/560;" });
      const boardSvg = document.createElementNS(SVG_NS, "svg");
      boardSvg.setAttribute("viewBox", "0 0 960 560");
      boardSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      boardSvg.setAttribute("class", "instrument-svg");
      boardSvg.setAttribute("role", "img");
      boardSvg.setAttribute("aria-label", "Spherometer 960 by 560 bench board");

      // wood base
      const wood = document.createElementNS(SVG_NS, "rect");
      wood.setAttribute("x", "40"); wood.setAttribute("y", "470");
      wood.setAttribute("width", "880"); wood.setAttribute("height", "45");
      wood.setAttribute("rx", "8");
      wood.setAttribute("fill", "var(--inst-wood)"); wood.setAttribute("stroke", "var(--inst-bezel)"); wood.setAttribute("stroke-width", "2");
      boardSvg.append(wood);

      const title = document.createElementNS(SVG_NS, "text");
      title.setAttribute("x", "480"); title.setAttribute("y", "30");
      title.setAttribute("fill", "var(--text-primary)"); title.setAttribute("font-size", "16");
      title.setAttribute("font-weight", "650"); title.setAttribute("text-anchor", "middle");
      title.textContent = "SPHEROMETER MEASUREMENT BENCH";
      boardSvg.append(title);

      const sub = document.createElementNS(SVG_NS, "text");
      sub.setAttribute("x", "480"); sub.setAttribute("y", "48");
      sub.setAttribute("fill", "var(--text-secondary)"); sub.setAttribute("font-size", "11");
      sub.setAttribute("font-family", "var(--font-mono)"); sub.setAttribute("text-anchor", "middle");
      sub.textContent = "R = l²/(6h) + h/2  •  LC = 0.01 mm  •  l in mm";
      boardSvg.append(sub);

      // spherical surface arc (cross-section) resting on wood base
      const spherePath = document.createElementNS(SVG_NS, "path");
      spherePath.setAttribute("d", "M 200 470 Q 400 300 600 470");
      spherePath.setAttribute("fill", "none");
      spherePath.setAttribute("stroke", "var(--inst-glass-stroke)");
      spherePath.setAttribute("stroke-width", "2");
      boardSvg.append(spherePath);

      // three leg tips triangle (equilateral, side l) - positions updated in render
      const legGroup = document.createElementNS(SVG_NS, "g");
      for (let i = 0; i < 3; i++) {
        const leg = document.createElementNS(SVG_NS, "line");
        leg.setAttribute("stroke", "var(--inst-brass)"); leg.setAttribute("stroke-width", "3");
        legGroup.append(leg);
      }
      boardSvg.append(legGroup);

      // leg spacing bracket
      const bracket = document.createElementNS(SVG_NS, "g");
      const bracketLine = document.createElementNS(SVG_NS, "line");
      bracketLine.setAttribute("stroke", "var(--text-secondary)"); bracketLine.setAttribute("stroke-width", "1");
      bracketLine.setAttribute("stroke-dasharray", "4 3");
      bracket.append(bracketLine);
      const bracketLabel = document.createElementNS(SVG_NS, "text");
      bracketLabel.setAttribute("fill", "var(--text-secondary)"); bracketLabel.setAttribute("font-size", "10");
      bracketLabel.setAttribute("font-family", "var(--font-mono)"); bracketLabel.setAttribute("text-anchor", "middle");
      bracket.append(bracketLabel);
      boardSvg.append(bracket);

      // top-view equilateral triangle inset (A,B,C, side l)
      const insetG = document.createElementNS(SVG_NS, "g");
      const insetTitle = document.createElementNS(SVG_NS, "text");
      insetTitle.setAttribute("x", "120"); insetTitle.setAttribute("y", "110");
      insetTitle.setAttribute("fill", "var(--text-secondary)"); insetTitle.setAttribute("font-size", "10");
      insetTitle.setAttribute("font-family", "var(--font-mono)"); insetTitle.setAttribute("text-anchor", "middle");
      insetTitle.textContent = "TOP VIEW";
      insetG.append(insetTitle);
      const insetTri = document.createElementNS(SVG_NS, "polygon");
      insetTri.setAttribute("fill", "none");
      insetTri.setAttribute("stroke", "var(--inst-brass)");
      insetTri.setAttribute("stroke-width", "1.5");
      insetG.append(insetTri);
      const insetLabels = [];
      for (const lbl of ["A", "B", "C"]) {
        const t = document.createElementNS(SVG_NS, "text");
        t.setAttribute("fill", "var(--text-secondary)"); t.setAttribute("font-size", "9");
        t.setAttribute("font-family", "var(--font-mono)"); t.setAttribute("text-anchor", "middle");
        t.textContent = lbl;
        insetG.append(t);
        insetLabels.push(t);
      }
      const sideLabel = document.createElementNS(SVG_NS, "text");
      sideLabel.setAttribute("fill", "var(--text-secondary)"); sideLabel.setAttribute("font-size", "9");
      sideLabel.setAttribute("font-family", "var(--font-mono)"); sideLabel.setAttribute("text-anchor", "middle");
      insetG.append(sideLabel);
      boardSvg.append(insetG);

      // central screw column
      const screwCol = document.createElementNS(SVG_NS, "rect");
      screwCol.setAttribute("x", "392"); screwCol.setAttribute("y", "120");
      screwCol.setAttribute("width", "16"); screwCol.setAttribute("height", "260");
      screwCol.setAttribute("rx", "4");
      screwCol.setAttribute("fill", "var(--inst-bezel)"); screwCol.setAttribute("stroke", "var(--inst-bezel-light)"); screwCol.setAttribute("stroke-width", "1");
      boardSvg.append(screwCol);

      // pitch scale (vertical) beside screw
      const pitchScaleG = document.createElementNS(SVG_NS, "g");
      for (let i = 0; i <= 10; i++) {
        const y = 380 - i * 24;
        const tick = document.createElementNS(SVG_NS, "line");
        tick.setAttribute("x1", "412"); tick.setAttribute("y1", String(y));
        tick.setAttribute("x2", String(i % 2 === 0 ? 432 : 422)); tick.setAttribute("y2", String(y));
        tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", i % 2 === 0 ? "1.5" : "0.8");
        pitchScaleG.append(tick);
        if (i % 2 === 0) {
          const lbl = document.createElementNS(SVG_NS, "text");
          lbl.setAttribute("x", "436"); lbl.setAttribute("y", String(y + 3));
          lbl.setAttribute("fill", "var(--inst-ink)"); lbl.setAttribute("font-size", "9");
          lbl.setAttribute("font-family", "var(--font-mono)"); lbl.setAttribute("text-anchor", "start");
          lbl.textContent = String(i);
          pitchScaleG.append(lbl);
        }
      }
      boardSvg.append(pitchScaleG);

      // circular brass disc (moves vertically with height h)
      const discG = document.createElementNS(SVG_NS, "g");
      const disc = document.createElementNS(SVG_NS, "circle");
      disc.setAttribute("cx", "400"); disc.setAttribute("cy", "200");
      disc.setAttribute("r", "46");
      disc.setAttribute("fill", "var(--inst-brass)"); disc.setAttribute("stroke", "var(--inst-bezel)"); disc.setAttribute("stroke-width", "3");
      discG.append(disc);
      // circular scale ticks on disc (0..99, but draw 0,25,50,75 labels)
      const discScale = document.createElementNS(SVG_NS, "g");
      discG.append(discScale);
      const discLabel = document.createElementNS(SVG_NS, "text");
      discLabel.setAttribute("x", "400"); discLabel.setAttribute("y", "205");
      discLabel.setAttribute("fill", "var(--inst-ink)"); discLabel.setAttribute("font-size", "10");
      discLabel.setAttribute("font-family", "var(--font-mono)"); discLabel.setAttribute("text-anchor", "middle");
      discLabel.textContent = "CSR";
      discG.append(discLabel);
      boardSvg.append(discG);

      // interactive handle on disc
      const handleG = document.createElementNS(SVG_NS, "g");
      handleG.setAttribute("data-interactive-handle", "");
      handleG.setAttribute("tabindex", "0");
      handleG.setAttribute("role", "slider");
      handleG.setAttribute("aria-label", "Adjust sagitta h");
      handleG.setAttribute("aria-valuemin", "0.1");
      handleG.setAttribute("aria-valuemax", "10");
      handleG.style.cursor = "grab";
      const handleRect = document.createElementNS(SVG_NS, "rect");
      handleRect.setAttribute("x", "-16"); handleRect.setAttribute("y", "-16");
      handleRect.setAttribute("width", "32"); handleRect.setAttribute("height", "32");
      handleRect.setAttribute("rx", "8");
      handleRect.setAttribute("fill", "var(--inst-brass)"); handleRect.setAttribute("stroke", "var(--inst-bezel)");
      handleRect.setAttribute("stroke-width", "2");
      handleG.append(handleRect);
      const handleText = document.createElementNS(SVG_NS, "text");
      handleText.setAttribute("x", "0"); handleText.setAttribute("y", "5");
      handleText.setAttribute("fill", "var(--inst-ink)"); handleText.setAttribute("font-size", "10");
      handleText.setAttribute("font-family", "var(--font-mono)"); handleText.setAttribute("text-anchor", "middle");
      handleText.textContent = "h";
      handleG.append(handleText);
      boardSvg.append(handleG);

      // fault badge below base
      const faultBadge = document.createElementNS(SVG_NS, "text");
      faultBadge.setAttribute("x", "480"); faultBadge.setAttribute("y", "542");
      faultBadge.setAttribute("fill", "var(--accent-fault)"); faultBadge.setAttribute("font-size", "12");
      faultBadge.setAttribute("font-weight", "700"); faultBadge.setAttribute("text-anchor", "middle");
      faultBadge.textContent = "";
      boardSvg.append(faultBadge);

      // labels left of loupe rim (<=700)
      const infoLabel = document.createElementNS(SVG_NS, "text");
      infoLabel.setAttribute("x", "60"); infoLabel.setAttribute("y", "400");
      infoLabel.setAttribute("fill", "var(--text-secondary)"); infoLabel.setAttribute("font-size", "11");
      infoLabel.setAttribute("font-family", "var(--font-mono)"); infoLabel.setAttribute("text-anchor", "start");
      boardSvg.append(infoLabel);

      const radiusLabel = document.createElementNS(SVG_NS, "text");
      radiusLabel.setAttribute("x", "60"); radiusLabel.setAttribute("y", "420");
      radiusLabel.setAttribute("fill", "var(--text-secondary)"); radiusLabel.setAttribute("font-size", "11");
      radiusLabel.setAttribute("font-family", "var(--font-mono)"); radiusLabel.setAttribute("text-anchor", "start");
      boardSvg.append(radiusLabel);

      // loupe
      const loupeG = document.createElementNS(SVG_NS, "g");
      loupeG.setAttribute("data-loupe", "true");
      loupeG.setAttribute("data-loupe-value", "");
      const loupeR = 115;
      const loupeCx = 820, loupeCy = 160;
      const clipId = `sph-loupe-clip-${Math.random().toString(36).slice(2)}`;
      const defs = document.createElementNS(SVG_NS, "defs");
      const clip = document.createElementNS(SVG_NS, "clipPath");
      clip.setAttribute("id", clipId);
      const clipCircle = document.createElementNS(SVG_NS, "circle");
      clipCircle.setAttribute("cx", loupeCx); clipCircle.setAttribute("cy", loupeCy); clipCircle.setAttribute("r", String(loupeR - 12));
      clip.append(clipCircle);
      defs.append(clip);
      boardSvg.append(defs);

      const loupeBg = document.createElementNS(SVG_NS, "circle");
      loupeBg.setAttribute("cx", loupeCx); loupeBg.setAttribute("cy", loupeCy); loupeBg.setAttribute("r", loupeR);
      loupeBg.setAttribute("fill", "var(--inst-face)"); loupeBg.setAttribute("stroke", "var(--inst-bezel-light)");
      loupeBg.setAttribute("stroke-width", "3");
      loupeG.append(loupeBg);

      const loupeScaleG = document.createElementNS(SVG_NS, "g");
      loupeScaleG.setAttribute("clip-path", `url(#${clipId})`);
      loupeG.append(loupeScaleG);

      // horizontal datum hairline (for vertical circular scale 0..99)
      const hairline = document.createElementNS(SVG_NS, "line");
      hairline.setAttribute("x1", String(loupeCx - loupeR + 6)); hairline.setAttribute("y1", String(loupeCy));
      hairline.setAttribute("x2", String(loupeCx + 18)); hairline.setAttribute("y2", String(loupeCy));
      hairline.setAttribute("stroke", "var(--accent-fault)"); hairline.setAttribute("stroke-width", "1");
      loupeG.append(hairline);

      const loupeTitle = document.createElementNS(SVG_NS, "text");
      loupeTitle.setAttribute("x", loupeCx); loupeTitle.setAttribute("y", loupeCy - loupeR - 6);
      loupeTitle.setAttribute("fill", "var(--text-secondary)"); loupeTitle.setAttribute("font-size", "10");
      loupeTitle.setAttribute("font-family", "var(--font-mono)"); loupeTitle.setAttribute("text-anchor", "middle");
      loupeTitle.setAttribute("font-weight", "600");
      loupeTitle.textContent = "CIRCULAR SCALE LOUPE";
      loupeG.append(loupeTitle);

      const loupeReadout = document.createElementNS(SVG_NS, "text");
      loupeReadout.setAttribute("x", loupeCx); loupeReadout.setAttribute("y", loupeCy + loupeR - 22);
      loupeReadout.setAttribute("fill", "var(--inst-ink)"); loupeReadout.setAttribute("font-size", "10");
      loupeReadout.setAttribute("font-family", "var(--font-mono)"); loupeReadout.setAttribute("text-anchor", "middle");
      loupeG.append(loupeReadout);
      boardSvg.append(loupeG);

      boardHost.append(boardWrap);
      host.append(boardHost);

      // ---- state / interaction ----
      let currentHeight = initial.height || 5;

      function clampHeight(v) {
        v = Number(v);
        if (!Number.isFinite(v)) v = 5;
        v = Math.max(0.1, Math.min(10, v));
        return Math.round(v * 10) / 10;
      }

      function setHeight(n) {
        n = clampHeight(n);
        currentHeight = n;
        api.dispatch({ type: "set", key: "height", value: n });
      }

      function updateBench(state) {
        const derived = evaluate(state);

        infoLabel.textContent = `l = ${derived.legSpacingMm} mm  •  h = ${derived.heightMm} mm  •  PSR = ${Math.floor(derived.pitchScaleMm)}  CSR = ${derived.circularDivision}`;
        radiusLabel.textContent = `R = ${derived.radiusMm} mm  •  area = ${derived.legTriangleAreaMm2} mm²`;

        const faults = derived.faults || [];
        if (faults.length) {
          faultBadge.textContent = faults.map((f) => f.code.toUpperCase().replaceAll("_", " ")).join(" • ");
        } else {
          faultBadge.textContent = "";
        }

        // leg spacing in px (2 px per mm)
        const lMm = derived.legSpacingMm || 50;
        const scale = 2;
        const lPx = lMm * scale;
        // equilateral triangle centered at (400, 360), side lPx
        const cx = 400, cy = 360;
        const r = lPx / Math.sqrt(3);
        const positions = [];
        for (let i = 0; i < 3; i++) {
          const ang = (i * 120 - 90) * Math.PI / 180;
          positions.push({ x: cx + r * Math.cos(ang), y: cy + r * Math.sin(ang) });
        }
        // update leg lines: from leg tip to central screw bottom (400, 300-ish)
        const legs = legGroup.querySelectorAll("line");
        legs.forEach((leg, i) => {
          const p = positions[i];
          leg.setAttribute("x1", String(p.x));
          leg.setAttribute("y1", String(p.y));
          leg.setAttribute("x2", "400");
          leg.setAttribute("y2", "300");
        });

        // bracket between first two legs
        bracketLine.setAttribute("x1", String(positions[0].x));
        bracketLine.setAttribute("y1", String(positions[0].y + 10));
        bracketLine.setAttribute("x2", String(positions[1].x));
        bracketLine.setAttribute("y2", String(positions[1].y + 10));
        bracketLabel.setAttribute("x", String((positions[0].x + positions[1].x) / 2));
        bracketLabel.setAttribute("y", String(positions[0].y + 24));
        bracketLabel.textContent = `l = ${lMm} mm`;

        // top-view inset triangle
        const insetCx = 120, insetCy = 170, insetScale = 0.8;
        const insetR = (lMm * insetScale) / Math.sqrt(3);
        const pts = [];
        for (let i = 0; i < 3; i++) {
          const ang = (i * 120 - 90) * Math.PI / 180;
          pts.push(`${insetCx + insetR * Math.cos(ang)},${insetCy + insetR * Math.sin(ang)}`);
        }
        insetTri.setAttribute("points", pts.join(" "));
        const insetPts = [];
        for (let i = 0; i < 3; i++) {
          const ang = (i * 120 - 90) * Math.PI / 180;
          insetPts.push({ x: insetCx + insetR * Math.cos(ang), y: insetCy + insetR * Math.sin(ang) });
        }
        insetLabels.forEach((lbl, i) => {
          lbl.setAttribute("x", String(insetPts[i].x));
          lbl.setAttribute("y", String(insetPts[i].y - 6));
        });
        sideLabel.setAttribute("x", String(insetCx));
        sideLabel.setAttribute("y", String(insetCy + insetR + 14));
        sideLabel.textContent = `side l = ${lMm} mm`;

        // disc vertical position: map height 0.1..10 to y 360..160
        const hMm = derived.heightMm || 5;
        const discY = 360 - ((hMm - 0.1) / (10 - 0.1)) * 200;
        discG.setAttribute("transform", `translate(0 ${discY - 200})`);
        handleG.setAttribute("transform", `translate(400 ${discY})`);
        handleG.setAttribute("aria-valuenow", String(hMm));
        handleG.setAttribute("aria-valuetext", `${hMm} mm`);

        // loupe circular scale (0..99), highlight current CSR
        loupeScaleG.replaceChildren();
        const csr = derived.circularDivision || 0;
        for (let k = -4; k <= 4; k++) {
          const idx = ((csr + k) % 100 + 100) % 100;
          const y = loupeCy - k * 11;
          if (y < loupeCy - loupeR + 10 || y > loupeCy + loupeR - 12) continue;
          const isMajor = (k === 0);
          const tick = document.createElementNS(SVG_NS, "line");
          const tickLen = isMajor ? 16 : 9;
          tick.setAttribute("x1", String(loupeCx - tickLen)); tick.setAttribute("y1", String(y));
          tick.setAttribute("x2", String(loupeCx + tickLen)); tick.setAttribute("y2", String(y));
          tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", isMajor ? "1.6" : "0.8");
          loupeScaleG.append(tick);
          if (isMajor || k % 2 === 0) {
            const lbl = document.createElementNS(SVG_NS, "text");
            lbl.setAttribute("x", String(loupeCx + 22)); lbl.setAttribute("y", String(y + 3));
            lbl.setAttribute("fill", "var(--inst-ink)"); lbl.setAttribute("font-size", "9");
            lbl.setAttribute("font-family", "var(--font-mono)"); lbl.setAttribute("text-anchor", "start");
            lbl.textContent = String(idx);
            loupeScaleG.append(lbl);
          }
        }
        loupeReadout.textContent = `h = ${hMm} mm  •  PSR = ${Math.floor(derived.pitchScaleMm)}  CSR = ${csr}`;
        loupeG.setAttribute("data-loupe-value", derived.radiusMm.toFixed(2));
      }

      // pointer events
      let dragging = false;
      function onPointerDown(e) {
        dragging = true;
        handleG.style.cursor = "grabbing";
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch (e2) {}
        e.preventDefault();
      }
      function onPointerMove(e) {
        if (!dragging) return;
        const rect = boardSvg.getBoundingClientRect();
        const svgY = (e.clientY - rect.top) * (560 / (rect.height || 560));
        // map discY range 160..360 to height 10..0.1
        const frac = 1 - (svgY - 160) / 200;
        const newH = 0.1 + frac * (10 - 0.1);
        setHeight(newH);
        const state = api.getState();
        updateBench(state);
      }
      function onPointerUp(e) {
        dragging = false;
        handleG.style.cursor = "grab";
        try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (e2) {}
      }
      listen(handleG, "pointerdown", onPointerDown);
      listen(handleG, "pointermove", onPointerMove);
      listen(handleG, "pointerup", onPointerUp);
      listen(handleG, "pointercancel", onPointerUp);

      const keyHandler = (e) => {
        let delta = 0;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") delta = 0.1;
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") delta = -0.1;
        if (delta !== 0) {
          e.preventDefault();
          setHeight(currentHeight + delta);
          const state = api.getState();
          updateBench(state);
          api.playSound("click");
        }
      };
      listen(handleG, "keydown", keyHandler);

      // canvas
      let canvasLifecycle = null;
      const canvas = document.createElement("canvas");
      canvas.style.position = "absolute";
      canvas.style.inset = "0";
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.zIndex = "2";
      canvas.style.pointerEvents = "none";
      boardWrap.append(boardSvg, canvas);

      canvasLifecycle = withCanvasLifecycle(canvas, (cvs, cssW, cssH, elapsed) => {
        const surface = prepareCanvasFrame(cvs, cssW, cssH);
        const { ctx } = surface;
        const scale = Math.min(cssW / 960, cssH / 560);
        const ox = (cssW - 960 * scale) / 2;
        const oy = (cssH - 560 * scale) / 2;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(scale, scale);

        const state = api.getState();
        const derived = evaluate(state);
        const t = (elapsed || 0) / 1000;

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, 960, 520);
        ctx.clip();

        // subtle curvature arc shimmer
        ctx.save();
        ctx.strokeStyle = getCssVar("--inst-glass-stroke", "");
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(200, 470);
        ctx.quadraticCurveTo(400, 300 + Math.sin(t * 2) * 3, 600, 470);
        ctx.stroke();
        ctx.restore();

        // screw-contact shimmer ring
        ctx.save();
        ctx.strokeStyle = getCssVar("--inst-brass", "");
        ctx.globalAlpha = 0.5 + 0.2 * Math.sin(t * 4);
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(400, 300, 12 + Math.sin(t * 3) * 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // red tilt warning when uneven base
        if (derived.faults && derived.faults.some((f) => f.code === "uneven_leg_base_plane")) {
          ctx.save();
          ctx.strokeStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(260, 350);
          ctx.lineTo(540, 370);
          ctx.stroke();
          ctx.setLineDash([]);
          // warning label rect
          ctx.fillStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.25;
          ctx.fillRect(300, 330, 200, 24);
          ctx.restore();
        }

        // amber backlash play arrow
        if (derived.faults && derived.faults.some((f) => f.code === "backlash_screw_play")) {
          ctx.save();
          ctx.strokeStyle = getCssVar("--accent-amber", "");
          ctx.globalAlpha = 0.9;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(400, 180);
          ctx.lineTo(430, 180);
          ctx.lineTo(422, 172);
          ctx.moveTo(430, 180);
          ctx.lineTo(422, 188);
          ctx.stroke();
          ctx.restore();
        }

        ctx.restore();
        ctx.restore();
      }, { animate: true });

      const ro = observeCanvasResize(canvas, (w, h2) => {
        if (canvasLifecycle && typeof canvasLifecycle.resize === "function") canvasLifecycle.resize();
      });
      canvasLifecycle.start();

      const initialState = api.getState();
      updateBench(initialState);

      const render = (state) => {
        updateBench(state);
        if (canvasLifecycle && typeof canvasLifecycle.render === "function") canvasLifecycle.render();
      };

      const destroy = () => {
        listeners.forEach((fn) => { try { fn(); } catch (e) {} });
        listeners.splice(0);
        try {
          if (typeof ro === "function") ro();
          else if (ro && typeof ro.disconnect === "function") ro.disconnect();
        } catch (e) {}
        try { if (canvasLifecycle && typeof canvasLifecycle.destroy === "function") canvasLifecycle.destroy(); } catch (e) {}
      };

      return {
        items: [],
        render,
        destroy,
        _canvasLifecycle: canvasLifecycle,
        _ro: ro
      };
    }
  });
}