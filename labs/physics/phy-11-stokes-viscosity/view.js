// Pure 2D SVG + HiDPI Canvas view for the Class 11 Stokes viscosity lab.
import { mountScrewGauge, mountDigitalStopwatch } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

function getCssVar(name, fallback) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback || "";
  } catch {
    return fallback || "";
  }
}

export function primerDiagram() {
  return physicsPrimerDiagram("stokes");
}

const SVG_NS = "http://www.w3.org/2000/svg";

export function computeScrewGaugeReading(dMm) {
  const totalDivs = Math.round(Math.max(0, dMm) / 0.01);
  const pitchCount = Math.floor(totalDivs / 50);
  const psr = pitchCount * 0.5;
  const csr = totalDivs % 50;
  return { totalDivs, pitchCount, psr, csr };
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-stokes-viscosity",
    title: "Viscosity by terminal velocity",
    badge: "Fluid Bench",
    equation: "η = 2r²(ρ − σ)g / (9v_t)",
    evaluate,
    controls: [
      { key: "ballRadiusMm", label: "Ball radius r", unit: "mm", min: 1, max: 5, step: 0.1, defaultValue: 2, digits: 1 },
      { key: "ballDensityKgM3", label: "Ball density ρ", unit: "kg/m³", min: 2000, max: 8000, step: 100, defaultValue: 7800, digits: 0 },
      { key: "fluidDensityKgM3", label: "Fluid density σ", unit: "kg/m³", min: 800, max: 1300, step: 10, defaultValue: 1000, digits: 0 },
      { key: "terminalVelocityCmS", label: "Terminal velocity v_t", unit: "cm/s", min: 1, max: 20, step: 0.1, defaultValue: 5, digits: 1 }
    ],
    toggles: [
      { key: "wallEffect", label: "Wall effect" },
      { key: "measuredTooEarly", label: "Measured before terminal" }
    ],
    telemetry: [
      { key: "ballRadiusMm", label: "Radius r", unit: "mm", digits: 1 },
      { key: "terminalVelocityCmS", label: "Velocity v_t", unit: "cm/s", digits: 1 },
      { key: "viscosityPaS", label: "Viscosity η", unit: "Pa·s", digits: 4 }
    ],
    hostTwoUp: true,
    setup(host, initial) {
      const boardHost = document.createElement("div");
      const screwHost = document.createElement("div");
      const watchHost = document.createElement("div");
      host.append(boardHost, screwHost, watchHost);

      const screwGauge = mountScrewGauge(screwHost, { pitchReading: 4, circularDivision: 18, zeroError: 0 });
      const stopwatch = mountDigitalStopwatch(watchHost, { timeS: 0, running: false });

      // ---- Integrated 960x560 bench board ----
      const boardSvg = document.createElementNS(SVG_NS, "svg");
      boardSvg.setAttribute("viewBox", "0 0 960 560");
      boardSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      boardSvg.setAttribute("class", "instrument-svg");
      boardSvg.setAttribute("role", "img");
      boardSvg.setAttribute("aria-label", "Stokes viscosity 960 by 560 bench board");

      const canvasWrap = document.createElement("div");
      canvasWrap.style.position = "relative";
      canvasWrap.style.width = "100%";
      canvasWrap.style.aspectRatio = "960 / 560";
      const canvas = document.createElement("canvas");
      canvas.style.position = "absolute";
      canvas.style.inset = "0";
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.zIndex = "2";
      canvas.style.pointerEvents = "none";

      // Geometry
      const CX = 480;
      const TOP = 90;
      const BOTTOM = 470;
      const TRAVEL = BOTTOM - TOP;
      const TUBE_R = 55;
      const PX_PER_CM = TRAVEL / 20; // 20 cm total travel

      // liquid fill rect (amber glycerine) inside tube
      const liquidRect = document.createElementNS(SVG_NS, "rect");
      liquidRect.setAttribute("x", CX - TUBE_R);
      liquidRect.setAttribute("y", TOP);
      liquidRect.setAttribute("width", TUBE_R * 2);
      liquidRect.setAttribute("height", TRAVEL);
      liquidRect.setAttribute("fill", "var(--inst-glass-fill)");
      boardSvg.append(liquidRect);

      // glass cylinder walls
      const leftWall = document.createElementNS(SVG_NS, "line");
      leftWall.setAttribute("x1", CX - TUBE_R); leftWall.setAttribute("y1", TOP);
      leftWall.setAttribute("x2", CX - TUBE_R); leftWall.setAttribute("y2", BOTTOM);
      leftWall.setAttribute("stroke", "var(--inst-glass-stroke)"); leftWall.setAttribute("stroke-width", "2.5");
      boardSvg.append(leftWall);
      const rightWall = document.createElementNS(SVG_NS, "line");
      rightWall.setAttribute("x1", CX + TUBE_R); rightWall.setAttribute("y1", TOP);
      rightWall.setAttribute("x2", CX + TUBE_R); rightWall.setAttribute("y2", BOTTOM);
      rightWall.setAttribute("stroke", "var(--inst-glass-stroke)"); rightWall.setAttribute("stroke-width", "2.5");
      boardSvg.append(rightWall);

      // meniscus top (ellipse)
      const meniscus = document.createElementNS(SVG_NS, "ellipse");
      meniscus.setAttribute("cx", CX); meniscus.setAttribute("cy", TOP);
      meniscus.setAttribute("rx", TUBE_R); meniscus.setAttribute("ry", "8");
      meniscus.setAttribute("fill", "none");
      meniscus.setAttribute("stroke", "var(--inst-glass-stroke)"); meniscus.setAttribute("stroke-width", "1.5");
      boardSvg.append(meniscus);

      // top drop guide
      const guide = document.createElementNS(SVG_NS, "line");
      guide.setAttribute("x1", CX); guide.setAttribute("y1", "58");
      guide.setAttribute("x2", CX); guide.setAttribute("y2", TOP - 2);
      guide.setAttribute("stroke", "var(--inst-brass)"); guide.setAttribute("stroke-width", "2");
      guide.setAttribute("stroke-dasharray", "4 3");
      boardSvg.append(guide);
      const guideDot = document.createElementNS(SVG_NS, "circle");
      guideDot.setAttribute("cx", CX); guideDot.setAttribute("cy", "52");
      guideDot.setAttribute("r", "6");
      guideDot.setAttribute("fill", "var(--inst-brass)"); guideDot.setAttribute("stroke", "var(--inst-bezel)"); guideDot.setAttribute("stroke-width", "2");
      boardSvg.append(guideDot);

      // title
      const title = document.createElementNS(SVG_NS, "text");
      title.setAttribute("x", CX); title.setAttribute("y", "20");
      title.setAttribute("fill", "var(--text-primary)"); title.setAttribute("font-size", "15");
      title.setAttribute("font-weight", "650"); title.setAttribute("text-anchor", "middle");
      title.textContent = "STOKES VISCOSITY TUBE";
      boardSvg.append(title);

      // Mark A (upper) and Mark B (lower)
      const markA = document.createElementNS(SVG_NS, "line");
      markA.setAttribute("x1", CX - TUBE_R - 18); markA.setAttribute("y1", "0");
      markA.setAttribute("x2", CX + TUBE_R + 18); markA.setAttribute("y2", "0");
      markA.setAttribute("stroke", "var(--accent-primary)"); markA.setAttribute("stroke-width", "2");
      boardSvg.append(markA);
      const markALabel = document.createElementNS(SVG_NS, "text");
      markALabel.setAttribute("x", CX - TUBE_R - 14); markALabel.setAttribute("y", "4");
       markALabel.setAttribute("text-anchor", "end");
      markALabel.setAttribute("fill", "var(--accent-primary)"); markALabel.setAttribute("font-size", "12");
      markALabel.setAttribute("font-family", "var(--font-mono)"); markALabel.setAttribute("font-weight", "700");
      markALabel.textContent = "Mark A";
      boardSvg.append(markALabel);

      const markB = document.createElementNS(SVG_NS, "line");
      markB.setAttribute("x1", CX - TUBE_R - 18); markB.setAttribute("y1", "0");
      markB.setAttribute("x2", CX + TUBE_R + 18); markB.setAttribute("y2", "0");
      markB.setAttribute("stroke", "var(--accent-amber)"); markB.setAttribute("stroke-width", "2");
      boardSvg.append(markB);
      const markBLabel = document.createElementNS(SVG_NS, "text");
      markBLabel.setAttribute("x", CX + TUBE_R + 28); markBLabel.setAttribute("y", "4");
      markBLabel.setAttribute("fill", "var(--accent-amber)"); markBLabel.setAttribute("font-size", "12");
      markBLabel.setAttribute("font-family", "var(--font-mono)"); markBLabel.setAttribute("font-weight", "700");
      markBLabel.textContent = "Mark B";
      boardSvg.append(markBLabel);

      // h dimension callout (left side)
      const hLine = document.createElementNS(SVG_NS, "line");
      hLine.setAttribute("x1", CX - TUBE_R - 40); hLine.setAttribute("y1", "0");
      hLine.setAttribute("x2", CX - TUBE_R - 40); hLine.setAttribute("y2", "0");
      hLine.setAttribute("stroke", "var(--text-secondary)"); hLine.setAttribute("stroke-width", "1.2");
      boardSvg.append(hLine);
      const hLabel = document.createElementNS(SVG_NS, "text");
      hLabel.setAttribute("x", CX - TUBE_R - 46); hLabel.setAttribute("y", "0");
      hLabel.setAttribute("fill", "var(--text-secondary)"); hLabel.setAttribute("font-size", "11");
      hLabel.setAttribute("font-family", "var(--font-mono)"); hLabel.setAttribute("text-anchor", "end");
      hLabel.textContent = "h";
      boardSvg.append(hLabel);

      // fault badge (bottom area, clear of cylinder)
      const faultBadge = document.createElementNS(SVG_NS, "text");
      faultBadge.setAttribute("x", CX); faultBadge.setAttribute("y", "520");
      faultBadge.setAttribute("fill", "var(--accent-fault)"); faultBadge.setAttribute("font-size", "12");
      faultBadge.setAttribute("font-weight", "700"); faultBadge.setAttribute("text-anchor", "middle");
      faultBadge.textContent = "";
      boardSvg.append(faultBadge);

      // v_t readout (bottom)
      const vtReadout = document.createElementNS(SVG_NS, "text");
      vtReadout.setAttribute("x", CX); vtReadout.setAttribute("y", "545");
      vtReadout.setAttribute("fill", "var(--text-secondary)"); vtReadout.setAttribute("font-size", "12");
      vtReadout.setAttribute("font-family", "var(--font-mono)"); vtReadout.setAttribute("text-anchor", "middle");
      boardSvg.append(vtReadout);

      // interactive handle (side collar on right of tube, off ball centerline)
      const handleG = document.createElementNS(SVG_NS, "g");
      handleG.setAttribute("data-interactive-handle", "");
      handleG.setAttribute("tabindex", "0");
      handleG.setAttribute("role", "slider");
      handleG.setAttribute("aria-label", "Upper timing mark A position");
      handleG.setAttribute("aria-valuemin", "1");
      handleG.setAttribute("aria-valuemax", "20");
      handleG.style.cursor = "grab";
      const handleRect = document.createElementNS(SVG_NS, "rect");
      handleRect.setAttribute("x", "-16"); handleRect.setAttribute("y", "-14");
      handleRect.setAttribute("width", "32"); handleRect.setAttribute("height", "28");
      handleRect.setAttribute("rx", "6");
      handleRect.setAttribute("fill", "var(--inst-bezel)"); handleRect.setAttribute("stroke", "var(--inst-brass)");
      handleRect.setAttribute("stroke-width", "2");
      handleG.append(handleRect);
      const handleLabel = document.createElementNS(SVG_NS, "text");
      handleLabel.setAttribute("x", "0"); handleLabel.setAttribute("y", "-22");
      handleLabel.setAttribute("fill", "var(--text-primary)"); handleLabel.setAttribute("font-size", "10");
      handleLabel.setAttribute("font-weight", "700"); handleLabel.setAttribute("text-anchor", "middle");
      handleLabel.textContent = "MARK A";
      handleG.append(handleLabel);
      // horizontal reference line connecting handle to tube centerline
      const handleLine = document.createElementNS(SVG_NS, "line");
      handleLine.setAttribute("x1", "-100"); handleLine.setAttribute("y1", "0");
      handleLine.setAttribute("x2", "0"); handleLine.setAttribute("y2", "0");
      handleLine.setAttribute("stroke", "var(--accent-primary)"); handleLine.setAttribute("stroke-width", "1.2");
      handleLine.setAttribute("stroke-dasharray", "3 3");
      handleG.append(handleLine);
      boardSvg.append(handleG);

      // loupe (r=115, right panel, light face)
      const loupeG = document.createElementNS(SVG_NS, "g");
      loupeG.setAttribute("data-loupe", "true");
      loupeG.setAttribute("data-loupe-value", "");
      const loupeR = 115;
      const loupeCx = 820;
      const loupeCy = 280;
      const clipId = `stokes-loupe-clip-${Math.random().toString(36).slice(2)}`;
      const defs = document.createElementNS(SVG_NS, "defs");
      const clip = document.createElementNS(SVG_NS, "clipPath");
      clip.setAttribute("id", clipId);
      const clipCircle = document.createElementNS(SVG_NS, "circle");
      clipCircle.setAttribute("cx", loupeCx); clipCircle.setAttribute("cy", loupeCy); clipCircle.setAttribute("r", String(loupeR - 8));
      clip.append(clipCircle);
      defs.append(clip);
      boardSvg.append(defs);

      const loupeBg = document.createElementNS(SVG_NS, "circle");
      loupeBg.setAttribute("cx", loupeCx); loupeBg.setAttribute("cy", loupeCy); loupeBg.setAttribute("r", String(loupeR));
      loupeBg.setAttribute("fill", "var(--inst-face)"); loupeBg.setAttribute("stroke", "var(--inst-bezel-light)");
      loupeBg.setAttribute("stroke-width", "3");
      loupeG.append(loupeBg);

      const loupeScaleG = document.createElementNS(SVG_NS, "g");
      loupeScaleG.setAttribute("clip-path", `url(#${clipId})`);
      loupeG.append(loupeScaleG);

      const hairline = document.createElementNS(SVG_NS, "line");
      hairline.setAttribute("x1", loupeCx); hairline.setAttribute("y1", loupeCy - loupeR + 6);
      hairline.setAttribute("x2", loupeCx); hairline.setAttribute("y2", loupeCy + loupeR - 26);
      hairline.setAttribute("stroke", "var(--accent-fault)"); hairline.setAttribute("stroke-width", "1");
      loupeG.append(hairline);

      const loupeReadout = document.createElementNS(SVG_NS, "text");
      loupeReadout.setAttribute("x", loupeCx); loupeReadout.setAttribute("y", loupeCy + loupeR - 8);
      loupeReadout.setAttribute("fill", "var(--inst-ink)"); loupeReadout.setAttribute("font-size", "11");
      loupeReadout.setAttribute("font-family", "var(--font-mono)"); loupeReadout.setAttribute("text-anchor", "middle");
      loupeReadout.textContent = "d = 0.00 mm";
      loupeG.append(loupeReadout);

      const loupeTitle = document.createElementNS(SVG_NS, "text");
      loupeTitle.setAttribute("x", loupeCx); loupeTitle.setAttribute("y", loupeCy - loupeR - 6);
      loupeTitle.setAttribute("fill", "var(--text-secondary)"); loupeTitle.setAttribute("font-size", "10");
      loupeTitle.setAttribute("font-family", "var(--font-mono)"); loupeTitle.setAttribute("text-anchor", "middle");
      loupeTitle.textContent = "SCREW GAUGE  d = 2r";
      loupeG.append(loupeTitle);

      boardSvg.append(loupeG);

      // state
      let dragging = false;
      let currentV = (initial && initial.terminalVelocityCmS) || 5;

      function vToMarkY(v) {
        const frac = (v - 1) / 19;
        return TOP + 40 + frac * (TRAVEL - 80);
      }
      function markYToV(y) {
        const frac = (y - (TOP + 40)) / (TRAVEL - 80);
        const v = 1 + frac * 19;
        return Math.max(1, Math.min(20, v));
      }

      function computeFallDistance(yA, yBf) {
        return Math.max(0.01, (yBf - yA) / (PX_PER_CM * 100));
      }

      function updateLoupe(psr, csr, dMm, vtCmS) {
         loupeScaleG.replaceChildren();
         const pitchPx = 14;
         const sleeveG = document.createElementNS(SVG_NS, "g");
         for (let step = -2; step <= 2; step++) {
           const val = psr + step * 0.5;
           if (val < 0) continue;
           const px = loupeCx + step * pitchPx;
           if (px < loupeCx - loupeR + 12 || px > loupeCx + loupeR - 12) continue;
           const tick = document.createElementNS(SVG_NS, "line");
           tick.setAttribute("x1", px); tick.setAttribute("y1", loupeCy - 12);
           tick.setAttribute("x2", px); tick.setAttribute("y2", loupeCy + 12);
           tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", "1.4");
           sleeveG.append(tick);
           const lbl = document.createElementNS(SVG_NS, "text");
           lbl.setAttribute("x", px); lbl.setAttribute("y", loupeCy + 26);
           lbl.setAttribute("fill", "var(--inst-ink)"); lbl.setAttribute("font-size", "9");
           lbl.setAttribute("font-family", "var(--font-mono)"); lbl.setAttribute("text-anchor", "middle");
           lbl.textContent = val.toFixed(1);
           sleeveG.append(lbl);
         }
         loupeScaleG.append(sleeveG);

         const circularTickPx = 2.35;
         const stepY = circularTickPx;
         const thimbleG = document.createElementNS(SVG_NS, "g");
         for (let delta = -5; delta <= 5; delta++) {
           const div = ((csr + delta) % 50 + 50) % 50;
           const y = loupeCy - delta * stepY;
           const t = document.createElementNS(SVG_NS, "line");
           t.setAttribute("x1", loupeCx - 8); t.setAttribute("y1", y);
           t.setAttribute("x2", loupeCx + (div % 5 === 0 ? 14 : 10)); t.setAttribute("y2", y);
           t.setAttribute("stroke", "var(--inst-ink)"); t.setAttribute("stroke-width", div % 5 === 0 ? "1.2" : "0.7");
           thimbleG.append(t);
           if (div % 5 === 0) {
             const lbl = document.createElementNS(SVG_NS, "text");
             lbl.setAttribute("x", loupeCx + 18); lbl.setAttribute("y", y + 3);
             lbl.setAttribute("fill", "var(--inst-ink)"); lbl.setAttribute("font-size", "8");
             lbl.setAttribute("font-family", "var(--font-mono)"); lbl.setAttribute("text-anchor", "start");
             lbl.textContent = String(div);
             thimbleG.append(lbl);
           }
         }
         loupeScaleG.append(thimbleG);

         const datum = document.createElementNS(SVG_NS, "line");
         datum.setAttribute("x1", loupeCx - loupeR + 6); datum.setAttribute("y1", loupeCy);
         datum.setAttribute("x2", loupeCx + loupeR - 6); datum.setAttribute("y2", loupeCy);
         datum.setAttribute("stroke", "var(--accent-fault)"); datum.setAttribute("stroke-width", "1.2");
         loupeScaleG.append(datum);

         loupeReadout.textContent = "";
         const t1 = document.createElementNS(SVG_NS, "tspan");
         t1.setAttribute("x", loupeCx); t1.setAttribute("dy", "0");
         t1.textContent = `d = ${dMm.toFixed(2)} mm`;
         const t2 = document.createElementNS(SVG_NS, "tspan");
         t2.setAttribute("x", loupeCx); t2.setAttribute("dy", "12");
         t2.textContent = `vₜ = ${vtCmS.toFixed(1)} cm/s`;
         loupeReadout.append(t1, t2);
         loupeReadout.setAttribute("y", loupeCy + loupeR - 28);
         loupeG.setAttribute("data-loupe-value", dMm.toFixed(2));
       }

      function updateMarks(state) {
        const v = (state && state.terminalVelocityCmS) || currentV;
        currentV = v;
        const yA = vToMarkY(v);
        const yBf = Math.max(yA + 30, Math.min(BOTTOM - 10, yA + 120));
        markA.setAttribute("y1", yA); markA.setAttribute("y2", yA);
        markALabel.setAttribute("y", yA + 4);
        markB.setAttribute("y1", yBf); markB.setAttribute("y2", yBf);
        markBLabel.setAttribute("y", yBf + 4);
        hLine.setAttribute("y1", yA); hLine.setAttribute("y2", yBf);
        hLabel.setAttribute("y", (yA + yBf) / 2 + 4);
        const fallDistanceM = computeFallDistance(yA, yBf);
        const fallDistanceCm = fallDistanceM * 100;
        hLabel.textContent = `h = ${fallDistanceCm.toFixed(1)} cm`;

        // handle transform (side collar, off centerline)
        handleG.setAttribute("transform", `translate(${CX + TUBE_R + 28}, ${yA})`);
        handleG.setAttribute("aria-valuenow", v.toFixed(1));
      }

      // pointer events
      function onPointerDown(e) {
        dragging = true;
        handleG.style.cursor = "grabbing";
        try { handleG.setPointerCapture(e.pointerId); } catch (_) {}
        e.preventDefault();
      }
      function onPointerMove(e) {
        if (!dragging) return;
        const rect = boardSvg.getBoundingClientRect();
        const svgY = (e.clientY - rect.top) * (560 / rect.height);
        const v = markYToV(svgY);
        currentV = v;
        api.dispatch({ type: "set", key: "terminalVelocityCmS", value: v });
      }
      function onPointerUp(e) {
        dragging = false;
        handleG.style.cursor = "grab";
        try { handleG.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      handleG.addEventListener("pointerdown", onPointerDown);
      handleG.addEventListener("pointermove", onPointerMove);
      handleG.addEventListener("pointerup", onPointerUp);
      handleG.addEventListener("pointercancel", onPointerUp);

      const keyHandler = (e) => {
        let delta = 0;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") delta = e.shiftKey ? 1 : 0.1;
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") delta = e.shiftKey ? -1 : -0.1;
        if (delta !== 0) {
          e.preventDefault();
          const next = Math.max(1, Math.min(20, currentV + delta));
          currentV = next;
          api.dispatch({ type: "set", key: "terminalVelocityCmS", value: next });
          api.playSound("click");
        }
      };
      handleG.addEventListener("keydown", keyHandler);

      // canvas lifecycle
      let canvasLifecycle = null;
      const drawCanvas = (cvs, cssW, cssH, elapsed) => {
        const surface = prepareCanvasFrame(cvs, cssW, cssH);
        const { ctx, width, height } = surface;
        const scale = Math.min(cssW / 960, cssH / 560);
        const ox = (cssW - 960 * scale) / 2;
        const oy = (cssH - 560 * scale) / 2;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(scale, scale);

        const state = api.getState();
        const v = (state && state.terminalVelocityCmS) || 5;
        const r = (state && state.ballRadiusMm) || 2;
        const wall = !!(state && state.wallEffect);

        // fluid streamlines
        ctx.strokeStyle = getCssVar("--inst-glass-stroke", "");
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1;
        for (let i = -TUBE_R + 8; i < TUBE_R; i += 10) {
          ctx.beginPath();
          ctx.moveTo(CX + i, TOP);
          ctx.lineTo(CX + i, BOTTOM);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // clip to tube interior
        ctx.save();
        ctx.beginPath();
        ctx.rect(CX - TUBE_R, TOP, TUBE_R * 2, TRAVEL);
        ctx.clip();

        // animated sphere
        const speedPxPerS = v * 4;
        const t = (elapsed || 0) / 1000;
        const tau = 0.6;
        const dist = speedPxPerS * (t - tau * (1 - Math.exp(-t / tau)));
        const cycle = TRAVEL - 20;
        const y = TOP + 10 + (dist % cycle);
        const ballRpx = r * 3;
        const ballX = wall ? CX + (TUBE_R - ballRpx - 6) : CX;

        // wake rings
        ctx.strokeStyle = getCssVar("--inst-glass-stroke", "");
        ctx.globalAlpha = 0.25;
        ctx.lineWidth = 1;
        for (let k = 0; k < 3; k++) {
          const ringY = y - 18 - k * 12;
          if (ringY > TOP) {
            ctx.beginPath();
            ctx.ellipse(ballX, ringY, ballRpx + 4 + k * 3, 3, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1;

        // wall proximity highlight
        if (wall) {
          ctx.fillStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.12;
          ctx.fillRect(CX + TUBE_R - 12, TOP, 12, TRAVEL);
          ctx.globalAlpha = 1;
        }

        // sphere
        ctx.fillStyle = getCssVar("--inst-brass", "");
        ctx.beginPath();
        ctx.arc(ballX, y, ballRpx, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = getCssVar("--inst-ink", "");
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.restore(); // clip

        // bench base / stand
        ctx.fillStyle = getCssVar("--inst-wood", "");
        ctx.fillRect(CX - TUBE_R - 20, BOTTOM, TUBE_R * 2 + 40, 12);
        ctx.strokeStyle = getCssVar("--inst-bezel", "");
        ctx.lineWidth = 1;
        ctx.strokeRect(CX - TUBE_R - 20, BOTTOM, TUBE_R * 2 + 40, 12);

        ctx.restore();
      };

      canvasLifecycle = withCanvasLifecycle(canvas, drawCanvas, { animate: true });
      const roDisconnect = observeCanvasResize(canvas, () => {
        if (canvasLifecycle) canvasLifecycle.resize();
      });
      canvasLifecycle.start();

      canvasWrap.append(boardSvg, canvas);
      boardHost.append(canvasWrap);

      // screw gauge & stopwatch cleanup of extra handles/loupes
      screwHost.querySelectorAll("[data-interactive-handle]").forEach((el) => el.removeAttribute("data-interactive-handle"));
      screwHost.querySelectorAll("[data-loupe]").forEach((el) => el.removeAttribute("data-loupe"));

      const instruments = [screwGauge, stopwatch];

      // initial
      updateMarks(initial);

      let previousFaultSignature = null;
      let initialRenderDone = false;

      function renderBoard(state, derived) {
        updateMarks(state);
        const faults = (derived && derived.faults) || [];
        faultBadge.textContent = faults.length ? faults[0].code.toUpperCase().replaceAll("_", " ") : "";
        const sig = faults.map((f) => f.code).join("|");
        if (initialRenderDone && sig && sig !== previousFaultSignature) {
          api.playSound("fault");
          if (faults.length) api.showToast(faults[0].message, true);
        }
        previousFaultSignature = sig;
        initialRenderDone = true;

        // loupe update
        const r = (state && state.ballRadiusMm) || 2;
        const d = r * 2;
        const v = (state && state.terminalVelocityCmS) || currentV;
        const totalDivs = Math.round(d / 0.01);
        const psr = Math.floor(totalDivs / 50) * 0.5;
        const csr = totalDivs % 50;
        updateLoupe(psr, csr, d, v);

        vtReadout.textContent = `v_t = ${v.toFixed(1)} cm/s  ·  r = ${r.toFixed(1)} mm  ·  η = ${(derived && derived.viscosityPaS != null ? derived.viscosityPaS : 0).toFixed(4)} Pa·s`;
      }

      return {
        items: instruments,
        render(state, derived) {
          // Screw gauge reads the ball diameter d = 2r (mm) using pitch 0.5 mm / LC 0.01 mm.
          const dMm = (state.ballRadiusMm || 0) * 2;
          const { pitchCount, csr } = computeScrewGaugeReading(dMm);
          screwGauge.render({ pitchReading: pitchCount, circularDivision: Math.max(0, Math.min(49, csr)) });
          // stopwatch shows fall time t = h / v_t for live Mark A-B span.
          const yA = vToMarkY((state && state.terminalVelocityCmS) || currentV);
          const yBf = Math.max(yA + 30, Math.min(BOTTOM - 10, yA + 120));
          const fallDistanceM = computeFallDistance(yA, yBf);
          const vMs = ((state && state.terminalVelocityCmS) || 5) / 100;
          const fallTime = fallDistanceM / vMs;
          stopwatch.render({ timeS: fallTime, running: !(state && state.measuredTooEarly) });
          renderBoard(state, derived);
        },
        destroy() {
          try { canvasLifecycle && canvasLifecycle.destroy(); } catch (_) {}
          try { roDisconnect && roDisconnect(); } catch (_) {}
          try { handleG.removeEventListener("pointerdown", onPointerDown); } catch (_) {}
          try { handleG.removeEventListener("pointermove", onPointerMove); } catch (_) {}
          try { handleG.removeEventListener("pointercancel", onPointerUp); } catch (_) {}
          try { handleG.removeEventListener("pointerup", onPointerUp); } catch (_) {}
          try { handleG.removeEventListener("keydown", keyHandler); } catch (_) {}
          for (const inst of instruments) { try { inst.destroy(); } catch (_) {} }
        }
      };
    }
  });
}

