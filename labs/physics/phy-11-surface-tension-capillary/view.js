// Pure 2D SVG view for the Class 11 surface tension capillary lab.
import { mountTravellingMicroscope } from "../../../instruments/mechanics/instruments.js";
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
  return physicsPrimerDiagram("capillary");
}

export function mount(container, api) {
  const SVG_NS = "http://www.w3.org/2000/svg";

  // ---- Shared travelling microscope mount (instrument bay) ----
  // Built inside setup() so it can be destroyed with the lab.

  return mountPhysicsLab(container, api, {
    id: "phy-11-surface-tension-capillary",
    title: "Capillary rise and surface tension",
    badge: "Fluid Bench",
    equation: "T = r(h + r/3)ρg / (2 cosθ)",
    evaluate,
    hostTwoUp: true,
    controls: [
      { key: "capillaryRadiusMm", label: "Capillary radius r", unit: "mm", min: 0.5, max: 2, step: 0.1, defaultValue: 0.5, digits: 1 },
      { key: "capillaryRiseCm", label: "Capillary rise h", unit: "cm", min: 1, max: 10, step: 0.1, defaultValue: 3.0, digits: 2 },
      { key: "contactAngleDeg", label: "Contact angle θ", unit: "°", min: 0, max: 30, step: 1, defaultValue: 0, digits: 0 }
    ],
    toggles: [
      { key: "greasy", label: "Greasy tube" },
      { key: "airBubble", label: "Air bubble trapped" }
    ],
    telemetry: [
      { key: "capillaryRadiusMm", label: "Radius r", unit: "mm", digits: 1 },
      { key: "capillaryRiseCm", label: "Rise h", unit: "cm", digits: 2 },
      { key: "surfaceTensionNm", label: "Surface tension T", unit: "N/m", digits: 4 }
    ],
    setup(host, initial) {
      const listeners = [];
      const listen = (target, type, handler) => {
        target.addEventListener(type, handler);
        listeners.push(() => target.removeEventListener(type, handler));
      };

      // ---- Instrument bay: travelling microscope ----
      const microscopeHost = h("div", { class: "instrument-mount" });
      const microscope = mountTravellingMicroscope(microscopeHost, {
        magnification: 40,
        focus: initial.capillaryRiseCm * 10
      });

      // ---- Integrated 960x560 capillary bench board ----
      const boardHost = h("div", { class: "instrument-mount" });
      const boardWrap = h("div", { style: "position:relative;width:100%;aspect-ratio:960/560;" });
      const boardSvg = document.createElementNS(SVG_NS, "svg");
      boardSvg.setAttribute("viewBox", "0 0 960 560");
      boardSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      boardSvg.setAttribute("class", "instrument-svg");
      boardSvg.setAttribute("role", "img");
      boardSvg.setAttribute("aria-label", "Capillary rise 960 by 560 bench board");

      // wooden base
      const wood = document.createElementNS(SVG_NS, "rect");
      wood.setAttribute("x", "40"); wood.setAttribute("y", "470");
      wood.setAttribute("width", "900"); wood.setAttribute("height", "50");
      wood.setAttribute("rx", "8");
      wood.setAttribute("fill", "var(--inst-wood)"); wood.setAttribute("stroke", "var(--inst-bezel)"); wood.setAttribute("stroke-width", "2");
      boardSvg.append(wood);

      // title
      const title = document.createElementNS(SVG_NS, "text");
      title.setAttribute("x", "480"); title.setAttribute("y", "34");
      title.setAttribute("fill", "var(--text-primary)"); title.setAttribute("font-size", "16");
      title.setAttribute("font-weight", "650"); title.setAttribute("text-anchor", "middle");
      title.textContent = "CAPILLARY RISE BENCH";
      boardSvg.append(title);

      // beaker
      const beakerX = 250, beakerY = 300, beakerW = 220, beakerH = 170;
      const beakerBack = document.createElementNS(SVG_NS, "rect");
      beakerBack.setAttribute("x", beakerX); beakerBack.setAttribute("y", beakerY);
      beakerBack.setAttribute("width", beakerW); beakerBack.setAttribute("height", beakerH);
      beakerBack.setAttribute("rx", "10");
      beakerBack.setAttribute("fill", "var(--inst-glass-fill)"); beakerBack.setAttribute("stroke", "var(--inst-glass-stroke)"); beakerBack.setAttribute("stroke-width", "2");
      boardSvg.append(beakerBack);
      // water surface line (will be updated)
      const waterLine = document.createElementNS(SVG_NS, "line");
      waterLine.setAttribute("x1", beakerX + 4); waterLine.setAttribute("y1", "330");
      waterLine.setAttribute("x2", beakerX + beakerW - 4); waterLine.setAttribute("y2", "330");
      waterLine.setAttribute("stroke", "var(--accent-primary)"); waterLine.setAttribute("stroke-width", "1.2");
      boardSvg.append(waterLine);
      const beakerLabel = document.createElementNS(SVG_NS, "text");
      beakerLabel.setAttribute("x", beakerX + beakerW / 2); beakerLabel.setAttribute("y", beakerY + beakerH + 22);
      beakerLabel.setAttribute("fill", "var(--text-secondary)"); beakerLabel.setAttribute("font-size", "12");
      beakerLabel.setAttribute("font-family", "var(--font-mono)"); beakerLabel.setAttribute("text-anchor", "middle");
      beakerLabel.textContent = "BEAKER SURFACE (h₂)";
      boardSvg.append(beakerLabel);

      // retort stand
      const standX = 180;
      const standBase = document.createElementNS(SVG_NS, "rect");
      standBase.setAttribute("x", standX - 40); standBase.setAttribute("y", "455");
      standBase.setAttribute("width", "80"); standBase.setAttribute("height", "15");
      standBase.setAttribute("rx", "4");
      standBase.setAttribute("fill", "var(--inst-bezel)"); standBase.setAttribute("stroke", "var(--inst-bezel-light)"); standBase.setAttribute("stroke-width", "1");
      boardSvg.append(standBase);
      const standRod = document.createElementNS(SVG_NS, "line");
      standRod.setAttribute("x1", standX); standRod.setAttribute("y1", "120");
      standRod.setAttribute("x2", standX); standRod.setAttribute("y2", "455");
      standRod.setAttribute("stroke", "var(--inst-bezel)"); standRod.setAttribute("stroke-width", "6");
      boardSvg.append(standRod);
      const clamp = document.createElementNS(SVG_NS, "rect");
      clamp.setAttribute("x", standX - 6); clamp.setAttribute("y", "110");
      clamp.setAttribute("width", "60"); clamp.setAttribute("height", "20");
      clamp.setAttribute("rx", "4");
      clamp.setAttribute("fill", "var(--inst-brass)"); clamp.setAttribute("stroke", "var(--inst-bezel)"); clamp.setAttribute("stroke-width", "1.5");
      boardSvg.append(clamp);

      // capillary tube center
      const tubeCx = 360;
      const tubeTop = 120;
      const tubeBottom = 330; // water surface
      const tubeLeft = document.createElementNS(SVG_NS, "line");
      tubeLeft.setAttribute("x1", tubeCx - 6); tubeLeft.setAttribute("y1", tubeTop);
      tubeLeft.setAttribute("x2", tubeCx - 6); tubeLeft.setAttribute("y2", tubeBottom);
      tubeLeft.setAttribute("stroke", "var(--accent-primary)"); tubeLeft.setAttribute("stroke-width", "2");
      boardSvg.append(tubeLeft);
      const tubeRight = document.createElementNS(SVG_NS, "line");
      tubeRight.setAttribute("x1", tubeCx + 6); tubeRight.setAttribute("y1", tubeTop);
      tubeRight.setAttribute("x2", tubeCx + 6); tubeRight.setAttribute("y2", tubeBottom);
      tubeRight.setAttribute("stroke", "var(--accent-primary)"); tubeRight.setAttribute("stroke-width", "2");
      boardSvg.append(tubeRight);
      const tubeTopCap = document.createElementNS(SVG_NS, "line");
      tubeTopCap.setAttribute("x1", tubeCx - 6); tubeTopCap.setAttribute("y1", tubeTop);
      tubeTopCap.setAttribute("x2", tubeCx + 6); tubeTopCap.setAttribute("y2", tubeTop);
      tubeTopCap.setAttribute("stroke", "var(--accent-primary)"); tubeTopCap.setAttribute("stroke-width", "2");
      boardSvg.append(tubeTopCap);

      // meniscus (curved) - dynamic
      const meniscus = document.createElementNS(SVG_NS, "path");
      meniscus.setAttribute("fill", "none");
      meniscus.setAttribute("stroke", "var(--accent-primary)");
      meniscus.setAttribute("stroke-width", "2");
      boardSvg.append(meniscus);

      const meniscusLabel = document.createElementNS(SVG_NS, "text");
      meniscusLabel.setAttribute("x", tubeCx + 16); meniscusLabel.setAttribute("y", tubeTop - 8);
      meniscusLabel.setAttribute("fill", "var(--text-secondary)"); meniscusLabel.setAttribute("font-size", "12");
      meniscusLabel.setAttribute("font-family", "var(--font-mono)");
      meniscusLabel.textContent = "MENISCUS (h₁)";
      boardSvg.append(meniscusLabel);

      const hLabel = document.createElementNS(SVG_NS, "text");
      hLabel.setAttribute("x", tubeCx + 120); hLabel.setAttribute("y", "230");
      hLabel.setAttribute("fill", "var(--accent-amber)"); hLabel.setAttribute("font-size", "13");
      hLabel.setAttribute("font-family", "var(--font-mono)"); hLabel.setAttribute("text-anchor", "start");
      hLabel.textContent = "h = 0.00 cm";
      boardSvg.append(hLabel);

      const tLabel = document.createElementNS(SVG_NS, "text");
      tLabel.setAttribute("x", tubeCx + 120); tLabel.setAttribute("y", "250");
      tLabel.setAttribute("fill", "var(--text-secondary)"); tLabel.setAttribute("font-size", "12");
      tLabel.setAttribute("font-family", "var(--font-mono)"); tLabel.setAttribute("text-anchor", "start");
      tLabel.textContent = "T = 0.0000 N/m";
      boardSvg.append(tLabel);

      // fault badge (outside beaker)
      const faultBadge = document.createElementNS(SVG_NS, "text");
      faultBadge.setAttribute("x", "480"); faultBadge.setAttribute("y", "500");
      faultBadge.setAttribute("fill", "var(--accent-fault)"); faultBadge.setAttribute("font-size", "12");
      faultBadge.setAttribute("font-weight", "700"); faultBadge.setAttribute("text-anchor", "middle");
      faultBadge.textContent = "";
      boardSvg.append(faultBadge);

      // travelling microscope graphic on right
      const msX = 700;
      const msBase = document.createElementNS(SVG_NS, "rect");
      msBase.setAttribute("x", msX - 30); msBase.setAttribute("y", "440");
      msBase.setAttribute("width", "60"); msBase.setAttribute("height", "30");
      msBase.setAttribute("rx", "4");
      msBase.setAttribute("fill", "var(--inst-bezel)"); msBase.setAttribute("stroke", "var(--inst-brass)"); msBase.setAttribute("stroke-width", "2");
      boardSvg.append(msBase);
      const msPillar = document.createElementNS(SVG_NS, "line");
      msPillar.setAttribute("x1", msX); msPillar.setAttribute("y1", "120");
      msPillar.setAttribute("x2", msX); msPillar.setAttribute("y2", "440");
      msPillar.setAttribute("stroke", "var(--inst-bezel)"); msPillar.setAttribute("stroke-width", "6");
      boardSvg.append(msPillar);
      const msBarrel = document.createElementNS(SVG_NS, "rect");
      msBarrel.setAttribute("x", msX - 110); msBarrel.setAttribute("y", "200");
      msBarrel.setAttribute("width", "110"); msBarrel.setAttribute("height", "24");
      msBarrel.setAttribute("rx", "4");
      msBarrel.setAttribute("fill", "var(--inst-bezel)"); msBarrel.setAttribute("stroke", "var(--inst-bezel-light)"); msBarrel.setAttribute("stroke-width", "1.5");
      boardSvg.append(msBarrel);
      const msLabel = document.createElementNS(SVG_NS, "text");
      msLabel.setAttribute("x", "660"); msLabel.setAttribute("y", "110");
      msLabel.setAttribute("fill", "var(--text-secondary)"); msLabel.setAttribute("font-size", "11");
      msLabel.setAttribute("font-family", "var(--font-mono)"); msLabel.setAttribute("text-anchor", "middle");
      msLabel.textContent = "TRAVELLING MICROSCOPE";
      boardSvg.append(msLabel);

      // interactive handle on microscope carriage (vertical)
      const handleG = document.createElementNS(SVG_NS, "g");
      handleG.setAttribute("data-interactive-handle", "");
      handleG.setAttribute("tabindex", "0");
      handleG.setAttribute("role", "slider");
      handleG.setAttribute("aria-label", "Travelling microscope elevation");
      handleG.setAttribute("aria-valuemin", "1");
      handleG.setAttribute("aria-valuemax", "10");
      handleG.setAttribute("aria-valuenow", String(initial.capillaryRiseCm));
      handleG.setAttribute("aria-valuetext", `${initial.capillaryRiseCm.toFixed(2)} cm`);
      handleG.style.cursor = "grab";
      const handleRect = document.createElementNS(SVG_NS, "rect");
      handleRect.setAttribute("x", "-14"); handleRect.setAttribute("y", "-14");
      handleRect.setAttribute("width", "28"); handleRect.setAttribute("height", "28");
      handleRect.setAttribute("rx", "6");
      handleRect.setAttribute("fill", "var(--inst-brass)"); handleRect.setAttribute("stroke", "var(--inst-bezel)");
      handleRect.setAttribute("stroke-width", "2");
      handleG.append(handleRect);
      const handleLine = document.createElementNS(SVG_NS, "line");
      handleLine.setAttribute("x1", "0"); handleLine.setAttribute("y1", "-14");
      handleLine.setAttribute("x2", "0"); handleLine.setAttribute("y2", "14");
      handleLine.setAttribute("stroke", "var(--accent-amber)"); handleLine.setAttribute("stroke-width", "3");
      handleG.append(handleLine);
      boardSvg.append(handleG);

      // loupe (top-right), r=115
      const loupeG = document.createElementNS(SVG_NS, "g");
      loupeG.setAttribute("data-loupe", "true");
      loupeG.setAttribute("data-loupe-value", "");
      const loupeR = 115;
      const loupeCx = 820, loupeCy = 160;
      const clipId = `cap-loupe-clip-${Math.random().toString(36).slice(2)}`;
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

      const hairline = document.createElementNS(SVG_NS, "line");
      hairline.setAttribute("x1", loupeCx); hairline.setAttribute("y1", loupeCy - loupeR + 6);
      hairline.setAttribute("x2", loupeCx); hairline.setAttribute("y2", loupeCy + loupeR - 28);
      hairline.setAttribute("stroke", "var(--accent-fault)"); hairline.setAttribute("stroke-width", "1");
      loupeG.append(hairline);

      const loupeReadout = document.createElementNS(SVG_NS, "text");
      loupeReadout.setAttribute("x", loupeCx); loupeReadout.setAttribute("y", loupeCy + loupeR - 12);
      loupeReadout.setAttribute("fill", "var(--inst-ink)"); loupeReadout.setAttribute("font-size", "11");
      loupeReadout.setAttribute("font-family", "var(--font-mono)"); loupeReadout.setAttribute("text-anchor", "middle");
      loupeReadout.textContent = "h = 0.00 cm";
      loupeG.append(loupeReadout);
      boardSvg.append(loupeG);

      // canvas overlay
      const canvas = document.createElement("canvas");
      canvas.style.position = "absolute";
      canvas.style.inset = "0";
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.zIndex = "2";
      canvas.style.pointerEvents = "none";
      boardWrap.append(boardSvg, canvas);
      boardHost.append(boardWrap);

      host.append(microscopeHost, boardHost);

      // ---- state / interaction ----
      let currentH = initial.capillaryRiseCm;
      let dragging = false;

      function clampH(v) {
        v = Number(v);
        if (!Number.isFinite(v)) v = 1;
        v = Math.max(1, Math.min(10, v));
        return Math.round(v * 10) / 10;
      }

      function setH(cm) {
        cm = clampH(cm);
        currentH = cm;
        api.dispatch({ type: "set", key: "capillaryRiseCm", value: cm });
      }

      function updateMeniscus(cm, theta, greasy, airBubble, radiusMm) {
        const pxPerCm = 10;
        const waterY = 330;
        const meniscusY = waterY - cm * pxPerCm;
        // concave meniscus, flattening as theta rises
        const thetaRad = (theta || 0) * Math.PI / 180;
         const sag = Math.max(1, (greasy ? 1.5 : (8 * Math.cos(thetaRad))));
        const d = `M ${tubeCx - 6} ${meniscusY} Q ${tubeCx} ${meniscusY + sag} ${tubeCx + 6} ${meniscusY}`;
        meniscus.setAttribute("d", d);
        // handle position on microscope pillar
        const handleY = 200 + (cm - 1) * 20;
        handleG.setAttribute("transform", `translate(${msX}, ${handleY})`);
         msBarrel.setAttribute("y", String(handleY - 12));
        // h label
        hLabel.textContent = `h = ${cm.toFixed(2)} cm`;
        // T label
        const derived = evaluate(api.getState());
        const T = derived.surfaceTensionNm;
        tLabel.textContent = `T = ${Number.isFinite(T) ? T.toFixed(4) : "—"} N/m`;
        // fault badge
        const faults = derived.faults || [];
        if (faults.length) {
          faultBadge.textContent = faults.map((f) => f.code.toUpperCase().replaceAll("_", " ")).join(" • ");
        } else {
          faultBadge.textContent = "";
        }
        // loupe scale: shift ticks with cm
        loupeScaleG.replaceChildren();
        const pxPerCmLoupe = 36;
        for (let k = -20; k <= 20; k += 1) {
          const value = Math.round((cm + k * 0.1) * 10) / 10;
           if (value < 1 || value > 10) continue;
           const y = loupeCy - (value - cm) * pxPerCmLoupe;
           if (y < loupeCy - loupeR + 8 || y > loupeCy + loupeR - 8) continue;
          // bounds already checked above
          const isMajor = k % 10 === 0;
           const isHalf = !isMajor && k % 5 === 0;
          const tick = document.createElementNS(SVG_NS, "line");
          const tickLen = isMajor ? 14 : (isHalf ? 9 : 5);
           tick.setAttribute("x1", String(loupeCx - tickLen)); tick.setAttribute("y1", String(y));
          tick.setAttribute("x2", String(loupeCx + tickLen)); tick.setAttribute("y2", String(y));
          tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", isMajor ? "1.4" : "0.8");
          loupeScaleG.append(tick);
          if (isMajor) {
            const lbl = document.createElementNS(SVG_NS, "text");
            lbl.setAttribute("x", String(loupeCx + 20)); lbl.setAttribute("y", String(y + 3));
            lbl.setAttribute("fill", "var(--inst-ink)"); lbl.setAttribute("font-size", "9");
            lbl.setAttribute("font-family", "var(--font-mono)"); lbl.setAttribute("text-anchor", "start");
            lbl.textContent = value.toFixed(1);
            loupeScaleG.append(lbl);
          }
        }
        // draw meniscus curve in loupe
        const mPath = document.createElementNS(SVG_NS, "path");
        const loupeSag = Math.max(2, (greasy ? 2 : (8 * Math.cos((theta || 0) * Math.PI / 180))));
         mPath.setAttribute("d", `M ${loupeCx - 40} ${loupeCy} Q ${loupeCx} ${loupeCy + loupeSag} ${loupeCx + 40} ${loupeCy}`);
        mPath.setAttribute("fill", "none"); mPath.setAttribute("stroke", "var(--accent-primary)");
        mPath.setAttribute("stroke-width", "2");
        loupeScaleG.append(mPath);
        loupeReadout.textContent = `h = ${cm.toFixed(2)} cm`;
        loupeG.setAttribute("data-loupe-value", cm.toFixed(2));
        handleG.setAttribute("aria-valuenow", cm.toFixed(2));
        handleG.setAttribute("aria-valuetext", `${cm.toFixed(2)} cm`);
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
        // map y to h: handleY 200..400 -> h 1..10
        const cm = 1 + (svgY - 200) / 200 * 9;
        setH(cm);
        const state = api.getState();
        const derived = evaluate(state);
        updateMeniscus(state.capillaryRiseCm, state.contactAngleDeg, state.greasy, state.airBubble, state.capillaryRadiusMm);
        microscope.render({ focus: state.capillaryRiseCm * 10 });
      }
      function onPointerUp(e) {
        dragging = false;
        handleG.style.cursor = "grab";
        try { handleG.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      // removed duplicate binding
      // removed duplicate binding
      // removed duplicate binding
      // removed duplicate binding
      listen(handleG, "pointerdown", onPointerDown);
      listen(handleG, "pointermove", onPointerMove);
      listen(handleG, "pointerup", onPointerUp);
      listen(handleG, "pointercancel", onPointerUp);

      const keyHandler = (e) => {
        let delta = 0;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") delta = e.shiftKey ? 1 : 0.1;
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") delta = e.shiftKey ? -1 : -0.1;
        if (delta !== 0) {
          e.preventDefault();
          setH(currentH + delta);
          const state = api.getState();
          const derived = evaluate(state);
          updateMeniscus(state.capillaryRiseCm, state.contactAngleDeg, state.greasy, state.airBubble, state.capillaryRadiusMm);
          microscope.render({ focus: state.capillaryRiseCm * 10 });
          api.playSound("click");
        }
      };
      // removed duplicate binding
      listen(handleG, "keydown", keyHandler);

      // canvas
      const canvasLifecycle = withCanvasLifecycle(canvas, (cvs, cssW, cssH, elapsed) => {
        const surface = prepareCanvasFrame(cvs, cssW, cssH);
        const { ctx, width, height } = surface;
        const scale = Math.min(cssW / 960, cssH / 560);
        const ox = (cssW - 960 * scale) / 2;
        const oy = (cssH - 560 * scale) / 2;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(scale, scale);

        const state = api.getState();
        const derived = evaluate(state);
        const cm = state.capillaryRiseCm;
        const theta = state.contactAngleDeg;
        const greasy = state.greasy;
        const airBubble = state.airBubble;
        const tubeCx = 360;
        const waterY = 330;
        const meniscusY = waterY - cm * 10;
        const t = (elapsed || 0) / 1000;
        const shimmer = Math.sin(t * 2.5) * 2;

        // liquid column (clipped to tube bore)
        ctx.save();
        ctx.beginPath();
        ctx.rect(tubeCx - 5, meniscusY, 10, waterY - meniscusY);
        ctx.clip();
        ctx.globalAlpha = 0.22;
        ctx.fillStyle = getCssVar("--accent-primary", "");
        ctx.fillRect(tubeCx - 5, meniscusY, 10, waterY - meniscusY);
        ctx.restore();

        // meniscus curve
        const thetaRad = (theta || 0) * Math.PI / 180;
         const sag = Math.max(1, (greasy ? 1.5 : (8 * Math.cos(thetaRad))));
        ctx.strokeStyle = getCssVar("--accent-primary", "");
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(tubeCx - 5, meniscusY + shimmer);
        ctx.quadraticCurveTo(tubeCx, meniscusY + sag + shimmer, tubeCx + 5, meniscusY + shimmer);
        ctx.stroke();

        // beaker water surface shimmer
        ctx.strokeStyle = getCssVar("--accent-primary", "");
        ctx.globalAlpha = 0.5;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(254, waterY + Math.sin(t * 1.5) * 1.5);
        ctx.lineTo(466, waterY + Math.sin(t * 1.5 + 1) * 1.5);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // fault cue
        if (greasy || airBubble) {
          ctx.save();
          ctx.globalAlpha = 0.35;
          if (greasy) {
            ctx.fillStyle = getCssVar("--accent-fault", "");
            ctx.beginPath(); ctx.rect(tubeCx - 5, meniscusY, 10, waterY - meniscusY); ctx.clip(); ctx.fillRect(tubeCx - 5, meniscusY - 8, 10, waterY - meniscusY + 8);
          }
          if (airBubble) {
            ctx.fillStyle = getCssVar("--accent-amber", "");
            ctx.beginPath();
            ctx.arc(tubeCx, Math.min(Math.max(meniscusY + 12, meniscusY + 12), waterY - 8), Math.min(3.5, Math.max(2, 5 - 1.5)), 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        }

        ctx.restore();
      }, { animate: true });

      const resizeCanvasFn = () => {
        const rect = boardWrap.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) canvasLifecycle.resize();
      };
      const roDisconnect = observeCanvasResize(canvas, () => resizeCanvasFn());
      canvasLifecycle.start();

      // initial
      const initialState = api.getState();
      microscope.render({ radiusMm: 0, riseCm: 0, contactAngleDeg: 0, greasy: false, airBubble: false });
      microscope.render({ focus: initialState.capillaryRiseCm * 10 });
      updateMeniscus(initialState.capillaryRiseCm, initialState.contactAngleDeg, initialState.greasy, initialState.airBubble, initialState.capillaryRadiusMm);

      // render hook for mountPhysicsLab
      const renderSetup = (state, derived) => {
        microscope.render({ focus: state.capillaryRiseCm * 10 });
        updateMeniscus(state.capillaryRiseCm, state.contactAngleDeg, state.greasy, state.airBubble, state.capillaryRadiusMm);
      };

      return {
        items: [microscope],
        hostTwoUp: true,
        render: renderSetup,
        destroy() {
          try { canvasLifecycle.destroy(); } catch (_) {}
          try { roDisconnect(); } catch (_) {}
          try { handleG.removeEventListener("pointerdown", onPointerDown); } catch (_) {}
          try { handleG.removeEventListener("pointermove", onPointerMove); } catch (_) {}
          try { handleG.removeEventListener("pointerup", onPointerUp); } catch (_) {}
          try { handleG.removeEventListener("pointercancel", onPointerUp); } catch (_) {}
          try { handleG.removeEventListener("keydown", keyHandler); } catch (_) {}
          for (const cleanup of listeners.splice(0)) { try { cleanup(); } catch (_) {} }
          try { microscope.destroy(); } catch (_) {}
        }
      };
    }
  });
}
