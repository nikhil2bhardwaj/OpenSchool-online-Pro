// Pure 2D SVG view for the Class 9 Archimedes buoyancy lab.
import { mountSpringBalance } from "../../../instruments/mechanics/instruments.js";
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
  return physicsPrimerDiagram("buoyancy");
}

export function mount(container, api) {
  const SVG_NS = "http://www.w3.org/2000/svg";

  return mountPhysicsLab(container, api, {
    id: "phy-09-archimedes-buoyancy",
    title: "Archimedes buoyancy",
    badge: "Fluid Bench",
    equation: "F_b = W_air − W_water",
    evaluate,
    hostTwoUp: true,
    controls: [
      { key: "weightAirN", label: "Weight in air W_air", unit: "N", min: 0, max: 20, step: 0.1, defaultValue: 10, digits: 1 },
      { key: "weightWaterN", label: "Weight in water W_water", unit: "N", min: 0, max: 20, step: 0.1, defaultValue: 6, digits: 1 },
      { key: "liquidDensityKgM3", label: "Liquid density", unit: "kg/m³", min: 800, max: 1300, step: 10, defaultValue: 1000, digits: 0 }
    ],
    toggles: [
      { key: "touchingBottom", label: "Solid touching bottom" },
      { key: "spoutNotPrimed", label: "Overflow spout not primed" }
    ],
    telemetry: [
      { key: "buoyantForceN", label: "Buoyant force F_b", unit: "N", digits: 2 },
      { key: "displacedVolumeCm3", label: "Displaced volume", unit: "cm³", digits: 1 },
      { key: "relativeDensity", label: "Relative density RD", digits: 3 }
    ],
    setup(host, initial) {
      const listeners = [];
      const listen = (target, type, handler) => {
        target.addEventListener(type, handler);
        listeners.push(() => target.removeEventListener(type, handler));
      };

      // ---- Instrument bay: spring balance ----
      const sbHost = h("div", { class: "instrument-mount" });
      const springBalance = mountSpringBalance(sbHost, {
        loadN: initial.weightWaterN || 6,
        rangeN: 20
      });

      // ---- Integrated 960x560 buoyancy bench board ----
      const boardHost = h("div", { class: "instrument-mount" });
      const boardWrap = h("div", { style: "position:relative;width:100%;aspect-ratio:960/560;" });
      const boardSvg = document.createElementNS(SVG_NS, "svg");
      boardSvg.setAttribute("viewBox", "0 0 960 560");
      boardSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      boardSvg.setAttribute("class", "instrument-svg");
      boardSvg.setAttribute("role", "img");
      boardSvg.setAttribute("aria-label", "Archimedes buoyancy 960 by 560 bench board");

      // wooden base
      const wood = document.createElementNS(SVG_NS, "rect");
      wood.setAttribute("x", "40"); wood.setAttribute("y", "470");
      wood.setAttribute("width", "880"); wood.setAttribute("height", "50");
      wood.setAttribute("rx", "8");
      wood.setAttribute("fill", "var(--inst-wood)"); wood.setAttribute("stroke", "var(--inst-bezel)"); wood.setAttribute("stroke-width", "2");
      boardSvg.append(wood);

      // title
      const title = document.createElementNS(SVG_NS, "text");
      title.setAttribute("x", "480"); title.setAttribute("y", "34");
      title.setAttribute("fill", "var(--text-primary)"); title.setAttribute("font-size", "16");
      title.setAttribute("font-weight", "650"); title.setAttribute("text-anchor", "middle");
      title.textContent = "ARCHIMEDES BUOYANCY BENCH";
      boardSvg.append(title);

      // beaker
      const beakerX = 300, beakerY = 260, beakerW = 220, beakerH = 210;
      const beakerBack = document.createElementNS(SVG_NS, "rect");
      beakerBack.setAttribute("x", beakerX); beakerBack.setAttribute("y", beakerY);
      beakerBack.setAttribute("width", beakerW); beakerBack.setAttribute("height", beakerH);
      beakerBack.setAttribute("rx", "12");
      beakerBack.setAttribute("fill", "var(--inst-glass-fill)"); beakerBack.setAttribute("stroke", "var(--inst-glass-stroke)"); beakerBack.setAttribute("stroke-width", "2");
      boardSvg.append(beakerBack);

      const waterLine = document.createElementNS(SVG_NS, "line");
      waterLine.setAttribute("x1", beakerX + 4); waterLine.setAttribute("y1", "320");
      waterLine.setAttribute("x2", beakerX + beakerW - 4); waterLine.setAttribute("y2", "320");
      waterLine.setAttribute("stroke", "var(--accent-primary)"); waterLine.setAttribute("stroke-width", "1.2");
      boardSvg.append(waterLine);

      const beakerLabel = document.createElementNS(SVG_NS, "text");
      beakerLabel.setAttribute("x", beakerX + beakerW / 2); beakerLabel.setAttribute("y", beakerY + beakerH + 22);
      beakerLabel.setAttribute("fill", "var(--text-secondary)"); beakerLabel.setAttribute("font-size", "12");
      beakerLabel.setAttribute("font-family", "var(--font-mono)"); beakerLabel.setAttribute("text-anchor", "middle");
      beakerLabel.textContent = "OVERFLOW BEAKER";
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
      standRod.setAttribute("x1", standX); standRod.setAttribute("y1", "90");
      standRod.setAttribute("x2", standX); standRod.setAttribute("y2", "455");
      standRod.setAttribute("stroke", "var(--inst-bezel)"); standRod.setAttribute("stroke-width", "6");
      boardSvg.append(standRod);
      const clamp = document.createElementNS(SVG_NS, "rect");
      clamp.setAttribute("x", standX - 6); clamp.setAttribute("y", "80");
      clamp.setAttribute("width", "60"); clamp.setAttribute("height", "20");
      clamp.setAttribute("rx", "4");
      clamp.setAttribute("fill", "var(--inst-brass)"); clamp.setAttribute("stroke", "var(--inst-bezel)"); clamp.setAttribute("stroke-width", "1.5");
      boardSvg.append(clamp);

      // suspension arm
      const arm = document.createElementNS(SVG_NS, "line");
      arm.setAttribute("x1", standX + 4); arm.setAttribute("y1", "90");
      arm.setAttribute("x2", "430"); arm.setAttribute("y2", "90");
      arm.setAttribute("stroke", "var(--inst-bezel)"); arm.setAttribute("stroke-width", "4");
      boardSvg.append(arm);

      // cord + block (dynamic)
      const cord = document.createElementNS(SVG_NS, "line");
      cord.setAttribute("stroke", "var(--inst-copper)"); cord.setAttribute("stroke-width", "2");
      boardSvg.append(cord);
      const block = document.createElementNS(SVG_NS, "rect");
      block.setAttribute("width", "44"); block.setAttribute("height", "56");
      block.setAttribute("rx", "6");
      block.setAttribute("fill", "var(--inst-bezel)"); block.setAttribute("stroke", "var(--inst-bezel-light)"); block.setAttribute("stroke-width", "2");
      boardSvg.append(block);
      const blockLabel = document.createElementNS(SVG_NS, "text");
      blockLabel.setAttribute("fill", "var(--text-secondary)"); blockLabel.setAttribute("font-size", "11");
      blockLabel.setAttribute("font-family", "var(--font-mono)"); blockLabel.setAttribute("text-anchor", "middle");
      boardSvg.append(blockLabel);

      // labels
      const wAirLabel = document.createElementNS(SVG_NS, "text");
      wAirLabel.setAttribute("x", "560"); wAirLabel.setAttribute("y", "120");
      wAirLabel.setAttribute("fill", "var(--text-secondary)"); wAirLabel.setAttribute("font-size", "12");
      wAirLabel.setAttribute("font-family", "var(--font-mono)"); wAirLabel.setAttribute("text-anchor", "start");
      boardSvg.append(wAirLabel);

      const wAppLabel = document.createElementNS(SVG_NS, "text");
      wAppLabel.setAttribute("x", "560"); wAppLabel.setAttribute("y", "140");
      wAppLabel.setAttribute("fill", "var(--accent-amber)"); wAppLabel.setAttribute("font-size", "12");
      wAppLabel.setAttribute("font-family", "var(--font-mono)"); wAppLabel.setAttribute("text-anchor", "start");
      boardSvg.append(wAppLabel);

      const fbLabel = document.createElementNS(SVG_NS, "text");
      fbLabel.setAttribute("x", "560"); fbLabel.setAttribute("y", "160");
      fbLabel.setAttribute("fill", "var(--accent-primary)"); fbLabel.setAttribute("font-size", "12");
      fbLabel.setAttribute("font-family", "var(--font-mono)"); fbLabel.setAttribute("text-anchor", "start");
      boardSvg.append(fbLabel);

      const rdLabel = document.createElementNS(SVG_NS, "text");
      rdLabel.setAttribute("x", "560"); rdLabel.setAttribute("y", "180");
      rdLabel.setAttribute("fill", "var(--text-secondary)"); rdLabel.setAttribute("font-size", "12");
      rdLabel.setAttribute("font-family", "var(--font-mono)"); rdLabel.setAttribute("text-anchor", "start");
      boardSvg.append(rdLabel);

      // fault badge
      const faultBadge = document.createElementNS(SVG_NS, "text");
      faultBadge.setAttribute("x", "480"); faultBadge.setAttribute("y", "542");
      faultBadge.setAttribute("fill", "var(--accent-fault)"); faultBadge.setAttribute("font-size", "12");
      faultBadge.setAttribute("font-weight", "700"); faultBadge.setAttribute("text-anchor", "middle");
      faultBadge.textContent = "";
      boardSvg.append(faultBadge);

      // handle on stand shaft
      const handleG = document.createElementNS(SVG_NS, "g");
      handleG.setAttribute("data-interactive-handle", "");
      handleG.setAttribute("tabindex", "0");
      handleG.setAttribute("role", "slider");
      handleG.setAttribute("aria-label", "Immersion depth");
      handleG.setAttribute("aria-valuemin", "0");
      handleG.setAttribute("aria-valuemax", "20");
      handleG.setAttribute("aria-valuenow", String(initial.weightWaterN));
      handleG.setAttribute("aria-valuetext", `${(initial.weightWaterN || 0).toFixed(1)} N`);
      handleG.style.cursor = "grab";
      const handleRect = document.createElementNS(SVG_NS, "rect");
      handleRect.setAttribute("x", "-14"); handleRect.setAttribute("y", "-14");
      handleRect.setAttribute("width", "28"); handleRect.setAttribute("height", "28");
      handleRect.setAttribute("rx", "6");
      handleRect.setAttribute("fill", "var(--inst-brass)"); handleRect.setAttribute("stroke", "var(--inst-bezel)");
      handleRect.setAttribute("stroke-width", "2");
      handleG.append(handleRect);
      boardSvg.append(handleG);

      // loupe (right side), r=115
      const loupeG = document.createElementNS(SVG_NS, "g");
      loupeG.setAttribute("data-loupe", "true");
      loupeG.setAttribute("data-loupe-value", "");
      const loupeR = 115;
      const loupeCx = 820, loupeCy = 160;
      const clipId = `buoy-loupe-clip-${Math.random().toString(36).slice(2)}`;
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

      const loupeTitle = document.createElementNS(SVG_NS, "text");
      loupeTitle.setAttribute("x", loupeCx); loupeTitle.setAttribute("y", loupeCy - loupeR - 6);
      loupeTitle.setAttribute("fill", "var(--text-secondary)"); loupeTitle.setAttribute("font-size", "10");
      loupeTitle.setAttribute("font-family", "var(--font-mono)"); loupeTitle.setAttribute("text-anchor", "middle");
      loupeTitle.setAttribute("font-weight", "600");
      loupeTitle.textContent = "SPRING SCALE";
      loupeG.append(loupeTitle);

      const loupeReadout = document.createElementNS(SVG_NS, "text");
      loupeReadout.setAttribute("x", loupeCx); loupeReadout.setAttribute("y", loupeCy + loupeR - 18);
      loupeReadout.setAttribute("fill", "var(--inst-ink)"); loupeReadout.setAttribute("font-size", "10");
      loupeReadout.setAttribute("font-family", "var(--font-mono)"); loupeReadout.setAttribute("text-anchor", "middle");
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

      host.append(sbHost, boardHost);

      // ---- state / interaction ----
      let currentW = initial.weightWaterN || 6;
      let dragging = false;

      function clampW(v) {
        v = Number(v);
        if (!Number.isFinite(v)) v = 6;
        v = Math.max(0, Math.min(20, v));
        return Math.round(v * 10) / 10;
      }

      function setW(n) {
        n = clampW(n);
        currentW = n;
        api.dispatch({ type: "set", key: "weightWaterN", value: n });
      }

      function immersionFraction(state) {
        const wa = state.weightAirN || 0;
        const ww = state.weightWaterN || 0;
        if (wa <= 0) return 0;
        return Math.max(0, Math.min(1, (wa - ww) / wa));
      }

      function updateBench(state) {
        const derived = evaluate(state);
        const imm = immersionFraction(state);
        const touching = Boolean(state.touchingBottom);
        // block position (downward immersion as imm increases)
        const blockH = 56;
        const blockX = 398;
        const topY0 = 252; // in air, just above surface
        const topY1 = 330; // fully submerged inside liquid
        let topY = topY0 + imm * (topY1 - topY0);
        if (touching) topY = 470 - blockH; // flush on beaker floor
        block.setAttribute("x", String(blockX));
        block.setAttribute("y", String(topY));
        const cordX = blockX + 22;
        const handleY = 100 + imm * 300;
        const armY = handleY;
        cord.setAttribute("x1", String(cordX));
        cord.setAttribute("y1", String(armY));
        cord.setAttribute("x2", String(cordX));
        cord.setAttribute("y2", String(topY));
        blockLabel.setAttribute("x", String(cordX));
        if (touching) {
           blockLabel.setAttribute("y", String(topY + blockH / 2 + 4));
           blockLabel.setAttribute("fill", "var(--text-primary)");
         } else {
           blockLabel.setAttribute("y", String(topY + blockH + 14));
           blockLabel.setAttribute("fill", "var(--text-secondary)");
         }
        blockLabel.textContent = `m = ${(state.weightAirN / 9.8).toFixed(2)} kg`;

        // handle on stand shaft
        handleG.setAttribute("transform", `translate(${standX}, ${handleY})`);

        // suspension arm moves in lockstep with handle
        arm.setAttribute("y1", String(armY));
        arm.setAttribute("y2", String(armY));

        // labels
        wAirLabel.textContent = `W_air = ${(state.weightAirN || 0).toFixed(1)} N`;
        wAppLabel.textContent = `W_app = ${(state.weightWaterN || 0).toFixed(1)} N`;
        fbLabel.textContent = `F_B = ${derived.buoyantForceN.toFixed(2)} N`;
        rdLabel.textContent = `RD(water) = ${derived.relativeDensityWater !== undefined ? derived.relativeDensityWater.toFixed(3) : derived.relativeDensity.toFixed(3)}`;
        // fault badge
        const faults = derived.faults || [];
        if (faults.length) {
          faultBadge.textContent = faults.map((f) => f.code.toUpperCase().replaceAll("_", " ")).join(" • ");
        } else {
          faultBadge.textContent = "";
        }

        // loupe scale centered on apparent weight
        loupeScaleG.replaceChildren();
        const center = state.weightWaterN || 0;
        const pxPerN = 12;
        for (let k = -4; k <= 4; k++) {
          const value = Math.round((center + k * 0.5) * 10) / 10;
          if (value < 0 || value > 20) continue;
          const y = loupeCy - k * (0.5 * pxPerN);
          if (y < loupeCy - loupeR + 8 || y > loupeCy + loupeR - 24) continue;
          const isMajor = k % 2 === 0;
          const tick = document.createElementNS(SVG_NS, "line");
          const tickLen = isMajor ? 14 : 9;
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
        // hairline already at center
        loupeReadout.textContent = `W_app = ${(state.weightWaterN || 0).toFixed(2)} N`;
        loupeG.setAttribute("data-loupe-value", (state.weightWaterN || 0).toFixed(2));

        handleG.setAttribute("aria-valuenow", String(state.weightWaterN || 0));
        handleG.setAttribute("aria-valuetext", `${(state.weightWaterN || 0).toFixed(1)} N`);

        springBalance.render({ loadN: state.weightWaterN || 0 });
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
        const imm = Math.max(0, Math.min(1, (svgY - 100) / 300));
        const wa = api.getState().weightAirN || 10;
        const ww = wa * (1 - imm);
        setW(ww);
        const state = api.getState();
        updateBench(state);
      }
      function onPointerUp(e) {
        dragging = false;
        handleG.style.cursor = "grab";
        try { handleG.releasePointerCapture(e.pointerId); } catch (_) {}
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
          setW(currentW + delta);
          const state = api.getState();
          updateBench(state);
          api.playSound("click");
        }
      };
      listen(handleG, "keydown", keyHandler);

      // canvas
      const canvasLifecycle = withCanvasLifecycle(canvas, (cvs, cssW, cssH, elapsed) => {
        const surface = prepareCanvasFrame(cvs, cssW, cssH);
        const { ctx } = surface;
        const scale = Math.min(cssW / 960, cssH / 560);
        const ox = (cssW - 960 * scale) / 2;
        const oy = (cssH - 560 * scale) / 2;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(scale, scale);

        const state = api.getState();
        const imm = immersionFraction(state);
        const t = (elapsed || 0) / 1000;
        const beakerX = 300, beakerW = 220;
        const beakerY = 260, beakerH = 210;
        const baseWaterY = 320;
        const rise = imm * 24;
        const surfaceY = baseWaterY - rise;
        const rho = state.liquidDensityKgM3 || 1000;
        const waterColor = rho >= 1100 ? "--accent-amber" : "--accent-primary";

        // liquid (clipped to beaker)
        ctx.save();
        ctx.beginPath();
        ctx.rect(beakerX + 2, surfaceY, beakerW - 4, beakerY + beakerH - surfaceY);
        ctx.clip();
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = getCssVar(waterColor, "");
        ctx.fillRect(beakerX + 2, surfaceY, beakerW - 4, beakerY + beakerH - surfaceY);
        ctx.restore();

        // surface shimmer
        ctx.strokeStyle = getCssVar(waterColor, "");
        ctx.globalAlpha = 0.6;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(beakerX + 4, surfaceY + Math.sin(t * 2) * 1.5);
        ctx.lineTo(beakerX + beakerW - 4, surfaceY + Math.sin(t * 2 + 1) * 1.5);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // micro-bubbles
        for (let i = 0; i < 6; i++) {
          const bx = beakerX + 20 + (i * 31) % (beakerW - 40);
          const by = surfaceY + 10 + ((t * 40 + i * 17) % (beakerH - 40));
          ctx.globalAlpha = 0.35;
          ctx.fillStyle = getCssVar("--inst-glass-stroke", "");
          ctx.beginPath();
          ctx.arc(bx, by, 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;

        // fault visual (clipped to beaker interior)
        ctx.save();
        ctx.beginPath();
        ctx.rect(beakerX + 2, beakerY, beakerW - 4, beakerH);
        ctx.clip();
        if (state.touchingBottom) {
          ctx.save();
          ctx.globalAlpha = 0.4;
          ctx.fillStyle = getCssVar("--accent-fault", "");
          ctx.fillRect(beakerX + 2, beakerY + beakerH - 8, beakerW - 4, 8);
          ctx.restore();
        }
        if (state.spoutNotPrimed) {
          ctx.save();
          ctx.globalAlpha = 0.35;
          ctx.fillStyle = getCssVar("--accent-amber", "");
          ctx.fillRect(beakerX + beakerW - 6, beakerY + 40, 12, beakerH - 80);
          ctx.restore();
        }
        ctx.restore();

        ctx.restore();
      }, { animate: true });

      const resizeCanvasFn = () => {
        const rect = boardWrap.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) canvasLifecycle.resize();
      };
      const roDisconnect = observeCanvasResize(canvas, () => resizeCanvasFn());
      canvasLifecycle.start();

      const initialState = api.getState();
      springBalance.render({ loadN: initialState.weightWaterN || 6, rangeN: 20 });
      updateBench(initialState);

      const renderSetup = (state, derived) => {
        springBalance.render({ loadN: state.weightWaterN || 0, rangeN: 20 });
        updateBench(state);
      };

      return {
        items: [springBalance],
        hostTwoUp: true,
        render: renderSetup,
        destroy() {
          try { canvasLifecycle.destroy(); } catch (_) {}
          try { roDisconnect(); } catch (_) {}
          for (const cleanup of listeners.splice(0)) { try { cleanup(); } catch (_) {} }
          try { springBalance.destroy(); } catch (_) {}
        }
      };
    }
  });
}
