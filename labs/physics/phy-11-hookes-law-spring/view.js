// Pure 2D SVG view for the Class 11 helical spring lab.
import { mountSpringBalance } from "../../../instruments/mechanics/instruments.js";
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
  return physicsPrimerDiagram("spring");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-hookes-law-spring",
    title: "Helical spring and load",
    badge: "Elasticity Bench",
    equation: "F = kx; k = slope of F versus x",
    evaluate,
    hostTwoUp: true,
    controls: [
      { key: "loadN", label: "Load F", unit: "N", min: 0, max: 10, step: 0.1, defaultValue: 2, digits: 1 },
      { key: "elasticLimitN", label: "Elastic limit", unit: "N", min: 5, max: 10, step: 0.1, defaultValue: 8, digits: 1 }
    ],
    toggles: [
      { key: "parallax", label: "Parallax viewing" },
      { key: "mirrorAligned", label: "Mirror aligned" }
    ],
    telemetry: [
      { key: "forceN", label: "Force F", unit: "N", digits: 1 },
      { key: "extensionCm", label: "Extension x", unit: "cm", digits: 1 },
      { key: "springConstantNPerM", label: "Spring constant k", unit: "N/m", digits: 1 },
      { key: "potentialEnergyJ", label: "Stored energy U", unit: "J", digits: 4 }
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
        loadN: initial.loadN || 2,
        rangeN: 10
      });

      // ---- Integrated 960x560 spring bench board ----
      const boardHost = h("div", { class: "instrument-mount" });
      const boardWrap = h("div", { style: "position:relative;width:100%;aspect-ratio:960/560;" });
      const boardSvg = document.createElementNS(SVG_NS, "svg");
      boardSvg.setAttribute("viewBox", "0 0 960 560");
      boardSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      boardSvg.setAttribute("class", "instrument-svg");
      boardSvg.setAttribute("role", "img");
      boardSvg.setAttribute("aria-label", "Hooke's law spring 960 by 560 bench board");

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
      title.textContent = "HELICAL SPRING LOAD-EXTENSION BENCH";
      boardSvg.append(title);

      const sub = document.createElementNS(SVG_NS, "text");
      sub.setAttribute("x", "480"); sub.setAttribute("y", "48");
      sub.setAttribute("fill", "var(--text-secondary)"); sub.setAttribute("font-size", "11");
      sub.setAttribute("font-family", "var(--font-mono)"); sub.setAttribute("text-anchor", "middle");
      sub.textContent = "F = kx  •  READ WITHOUT PARALLAX";
      boardSvg.append(sub);

      // retort stand
      const stand = document.createElementNS(SVG_NS, "rect");
      stand.setAttribute("x", "170"); stand.setAttribute("y", "120");
      stand.setAttribute("width", "14"); stand.setAttribute("height", "350");
      stand.setAttribute("rx", "4");
      stand.setAttribute("fill", "var(--inst-bezel)"); stand.setAttribute("stroke", "var(--inst-bezel-light)"); stand.setAttribute("stroke-width", "2");
      boardSvg.append(stand);

      const baseFoot = document.createElementNS(SVG_NS, "rect");
      baseFoot.setAttribute("x", "140"); baseFoot.setAttribute("y", "462");
      baseFoot.setAttribute("width", "74"); baseFoot.setAttribute("height", "12");
      baseFoot.setAttribute("rx", "4");
      baseFoot.setAttribute("fill", "var(--inst-bezel)"); baseFoot.setAttribute("stroke", "var(--inst-bezel-light)"); baseFoot.setAttribute("stroke-width", "2");
      boardSvg.append(baseFoot);

      // clamp arm
      const clampArm = document.createElementNS(SVG_NS, "rect");
      clampArm.setAttribute("x", "184"); clampArm.setAttribute("y", "112");
      clampArm.setAttribute("width", "260"); clampArm.setAttribute("height", "14");
      clampArm.setAttribute("rx", "4");
      clampArm.setAttribute("fill", "var(--inst-bezel)"); clampArm.setAttribute("stroke", "var(--inst-bezel-light)"); clampArm.setAttribute("stroke-width", "2");
      boardSvg.append(clampArm);

      const anchorX = 420;
      const anchorY = 126;

      // vertical mm mirror scale left of loupe rim (x < 705), downward orientation
      const scaleGroup = document.createElementNS(SVG_NS, "g");
      const scaleX = 600;
      const y0 = 186; // 0 cm at unloaded spring bottom (anchorY + baseLen)
      const pxPerCmScale = 8;
      // high-contrast backing strip
      const scaleBacking = document.createElementNS(SVG_NS, "rect");
      scaleBacking.setAttribute("x", "585"); scaleBacking.setAttribute("y", String(y0 - 10));
      scaleBacking.setAttribute("width", "40"); scaleBacking.setAttribute("height", String(20 * pxPerCmScale + 20));
      scaleBacking.setAttribute("rx", "4");
      scaleBacking.setAttribute("fill", "var(--inst-face)"); scaleBacking.setAttribute("stroke", "var(--inst-border)"); scaleBacking.setAttribute("stroke-width", "1");
      scaleGroup.append(scaleBacking);
      const scaleLine = document.createElementNS(SVG_NS, "line");
      scaleLine.setAttribute("x1", String(scaleX)); scaleLine.setAttribute("y1", String(y0));
      scaleLine.setAttribute("x2", String(scaleX)); scaleLine.setAttribute("y2", String(y0 + 20 * pxPerCmScale));
      scaleLine.setAttribute("stroke", "var(--inst-ink)"); scaleLine.setAttribute("stroke-width", "2");
      scaleGroup.append(scaleLine);
      for (let i = 0; i <= 20; i++) {
        const y = y0 + i * pxPerCmScale;
        const major = i % 5 === 0;
        const tick = document.createElementNS(SVG_NS, "line");
        tick.setAttribute("x1", String(scaleX)); tick.setAttribute("y1", String(y));
        tick.setAttribute("x2", String(scaleX + (major ? 14 : 8))); tick.setAttribute("y2", String(y));
        tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", major ? "1.5" : "0.8");
        scaleGroup.append(tick);
        if (major) {
          const lbl = document.createElementNS(SVG_NS, "text");
          lbl.setAttribute("x", String(scaleX + 18)); lbl.setAttribute("y", String(y + 4));
          lbl.setAttribute("fill", "var(--inst-ink)"); lbl.setAttribute("font-size", "10");
          lbl.setAttribute("font-family", "var(--font-mono)");
          lbl.textContent = String(i);
          scaleGroup.append(lbl);
        }
      }
      boardSvg.append(scaleGroup);

      // pointer needle (red) from spring bottom to scale
      const pointer = document.createElementNS(SVG_NS, "line");
      pointer.setAttribute("stroke", "var(--accent-fault)"); pointer.setAttribute("stroke-width", "2.5");
      boardSvg.append(pointer);

      // spring path (SVG static representation; canvas animates)
      const springPath = document.createElementNS(SVG_NS, "path");
      springPath.setAttribute("fill", "none");
      springPath.setAttribute("stroke", "var(--inst-copper)");
      springPath.setAttribute("stroke-width", "2.5");
      boardSvg.append(springPath);

      // hanger group
      const hangerG = document.createElementNS(SVG_NS, "g");
      const hangerRect = document.createElementNS(SVG_NS, "rect");
      hangerRect.setAttribute("x", "-26"); hangerRect.setAttribute("y", "0");
      hangerRect.setAttribute("width", "52"); hangerRect.setAttribute("height", "16");
      hangerRect.setAttribute("rx", "4");
      hangerRect.setAttribute("fill", "var(--inst-brass)"); hangerRect.setAttribute("stroke", "var(--inst-bezel)"); hangerRect.setAttribute("stroke-width", "2");
      hangerG.append(hangerRect);
      // stacked weights (dynamic via update)
      const weightsG = document.createElementNS(SVG_NS, "g");
      hangerG.append(weightsG);
      boardSvg.append(hangerG);

      // interactive handle on hanger
      const handleG = document.createElementNS(SVG_NS, "g");
      handleG.setAttribute("data-interactive-handle", "");
      handleG.setAttribute("tabindex", "0");
      handleG.setAttribute("role", "slider");
      handleG.setAttribute("aria-label", "Load F");
      handleG.setAttribute("aria-valuemin", "0");
      handleG.setAttribute("aria-valuemax", "10");
      handleG.setAttribute("aria-valuenow", String(initial.loadN || 2));
      handleG.setAttribute("aria-valuetext", `${(initial.loadN || 2).toFixed(1)} N`);
      handleG.style.cursor = "grab";
      const handleRect = document.createElementNS(SVG_NS, "rect");
      handleRect.setAttribute("x", "-14"); handleRect.setAttribute("y", "-14");
      handleRect.setAttribute("width", "28"); handleRect.setAttribute("height", "28");
      handleRect.setAttribute("rx", "6");
      handleRect.setAttribute("fill", "var(--inst-brass)"); handleRect.setAttribute("stroke", "var(--inst-bezel)");
      handleRect.setAttribute("stroke-width", "2");
      handleG.append(handleRect);
      const handleText = document.createElementNS(SVG_NS, "text");
      handleText.setAttribute("x", "0"); handleText.setAttribute("y", "5");
      handleText.setAttribute("fill", "var(--inst-ink)"); handleText.setAttribute("font-size", "10");
      handleText.setAttribute("font-family", "var(--font-mono)"); handleText.setAttribute("text-anchor", "middle");
      handleText.textContent = "F";
      handleG.append(handleText);
      boardSvg.append(handleG);

      // labels (upper-left bench margin, clear of pointer corridor and loupe rim)
      const kLabel = document.createElementNS(SVG_NS, "text");
      kLabel.setAttribute("x", "60"); kLabel.setAttribute("y", "120");
      kLabel.setAttribute("fill", "var(--text-secondary)"); kLabel.setAttribute("font-size", "11");
      kLabel.setAttribute("font-family", "var(--font-mono)"); kLabel.setAttribute("text-anchor", "start");
      boardSvg.append(kLabel);

      const xLabel = document.createElementNS(SVG_NS, "text");
      xLabel.setAttribute("x", "60"); xLabel.setAttribute("y", "140");
      xLabel.setAttribute("fill", "var(--text-secondary)"); xLabel.setAttribute("font-size", "11");
      xLabel.setAttribute("font-family", "var(--font-mono)"); xLabel.setAttribute("text-anchor", "start");
      boardSvg.append(xLabel);

      const uLabel = document.createElementNS(SVG_NS, "text");
      uLabel.setAttribute("x", "60"); uLabel.setAttribute("y", "160");
      uLabel.setAttribute("fill", "var(--text-secondary)"); uLabel.setAttribute("font-size", "11");
      uLabel.setAttribute("font-family", "var(--font-mono)"); uLabel.setAttribute("text-anchor", "start");
      boardSvg.append(uLabel);

      // fault badge below wood base
      const faultBadge = document.createElementNS(SVG_NS, "text");
      faultBadge.setAttribute("x", "480"); faultBadge.setAttribute("y", "542");
      faultBadge.setAttribute("fill", "var(--accent-fault)"); faultBadge.setAttribute("font-size", "12");
      faultBadge.setAttribute("font-weight", "700"); faultBadge.setAttribute("text-anchor", "middle");
      faultBadge.textContent = "";
      boardSvg.append(faultBadge);

      // loupe
      const loupeG = document.createElementNS(SVG_NS, "g");
      loupeG.setAttribute("data-loupe", "true");
      loupeG.setAttribute("data-loupe-value", "");
      const loupeR = 115;
      const loupeCx = 820, loupeCy = 160;
      const clipId = `spring-loupe-clip-${Math.random().toString(36).slice(2)}`;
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
      hairline.setAttribute("x1", String(loupeCx)); hairline.setAttribute("y1", String(loupeCy - loupeR + 6));
      hairline.setAttribute("x2", String(loupeCx)); hairline.setAttribute("y2", String(loupeCy + loupeR - 28));
      hairline.setAttribute("stroke", "var(--accent-fault)"); hairline.setAttribute("stroke-width", "1");
      loupeG.append(hairline);

      const loupeTitle = document.createElementNS(SVG_NS, "text");
      loupeTitle.setAttribute("x", loupeCx); loupeTitle.setAttribute("y", loupeCy - loupeR - 6);
      loupeTitle.setAttribute("fill", "var(--text-secondary)"); loupeTitle.setAttribute("font-size", "10");
      loupeTitle.setAttribute("font-family", "var(--font-mono)"); loupeTitle.setAttribute("text-anchor", "middle");
      loupeTitle.setAttribute("font-weight", "600");
      loupeTitle.textContent = "POINTER SCALE LOUPE";
      loupeG.append(loupeTitle);

      const loupeReadout = document.createElementNS(SVG_NS, "text");
      loupeReadout.setAttribute("x", loupeCx); loupeReadout.setAttribute("y", loupeCy + loupeR - 22);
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
      let currentLoad = initial.loadN || 2;
      let dragging = false;

      function clampLoad(v) {
        v = Number(v);
        if (!Number.isFinite(v)) v = 2;
        v = Math.max(0, Math.min(10, v));
        return Math.round(v * 10) / 10;
      }

      function setLoad(n) {
        n = clampLoad(n);
        currentLoad = n;
        api.dispatch({ type: "set", key: "loadN", value: n });
      }

      const pxPerCm = 8;
      const baseLen = 60;
      function geometry(state) {
        const derived = evaluate(state);
        const ext = derived.extensionCm || 0;
        const springLen = baseLen + ext * pxPerCm;
        const hangerY = anchorY + springLen;
        return { springLen, hangerY, ext };
      }

      function updateBench(state) {
        const derived = evaluate(state);
        const { springLen, hangerY, ext } = geometry(state);

        // hanger
        hangerG.setAttribute("transform", `translate(${anchorX} ${hangerY})`);

        // weights proportional to load
        weightsG.replaceChildren();
        const nWeights = Math.round((state.loadN || 0) * 2);
        for (let i = 0; i < nWeights; i++) {
          const w = document.createElementNS(SVG_NS, "rect");
          w.setAttribute("x", String(-18 + (i % 3) * 2));
          w.setAttribute("y", String(16 + Math.floor(i / 3) * 8));
          w.setAttribute("width", "36"); w.setAttribute("height", "7");
          w.setAttribute("rx", "2");
          w.setAttribute("fill", "var(--inst-brass)"); w.setAttribute("stroke", "var(--inst-bezel)"); w.setAttribute("stroke-width", "1");
          weightsG.append(w);
        }

        // pointer horizontal to scale (left edge x=585)
        pointer.setAttribute("x1", String(anchorX + 18));
        pointer.setAttribute("y1", String(hangerY));
        pointer.setAttribute("x2", "585");
        pointer.setAttribute("y2", String(hangerY));

        // labels
        kLabel.textContent = `k = ${derived.springConstantNPerM.toFixed(1)} N/m`;
        xLabel.textContent = `x = ${derived.extensionCm.toFixed(1)} cm`;
        uLabel.textContent = `U = ${derived.potentialEnergyJ.toFixed(4)} J`;

        // fault badge
        const faults = derived.faults || [];
        if (faults.length) {
          faultBadge.textContent = faults.map((f) => f.code.toUpperCase().replaceAll("_", " ")).join(" • ");
        } else {
          faultBadge.textContent = "";
        }

        // loupe scale (extension cm 0..20)
        loupeScaleG.replaceChildren();
        const center = ext;
        for (let k = -6; k <= 6; k++) {
          const value = Math.round((center + k * 0.5) * 10) / 10;
          if (value < 0 || value > 20) continue;
          const y = loupeCy - k * 12;
          if (y < loupeCy - loupeR + 8 || y > loupeCy + loupeR - 24) continue;
          const isMajor = (k % 2 === 0);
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
            lbl.textContent = value.toFixed(1) + " cm";
            loupeScaleG.append(lbl);
          }
        }
        loupeReadout.textContent = `x = ${derived.extensionCm.toFixed(2)} cm · F = ${derived.loadN.toFixed(2)} N`;
        loupeG.setAttribute("data-loupe-value", derived.extensionCm.toFixed(2));

        handleG.setAttribute("transform", `translate(${anchorX - 50} ${hangerY + 8})`);
        handleG.setAttribute("aria-valuenow", String(state.loadN || 0));
        handleG.setAttribute("aria-valuetext", `${(state.loadN || 0).toFixed(1)} N`);

        // spring balance sync
        springBalance.render({ loadN: state.loadN || 0, rangeN: 10 });
      }

      // pointer events on handle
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
        // map vertical position to load: higher = less load
        const load = clampLoad((svgY - 180) / 20);
        setLoad(load);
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
        if (e.key === "ArrowRight" || e.key === "ArrowDown") delta = 0.1;
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp") delta = -0.1;
        if (delta !== 0) {
          e.preventDefault();
          setLoad(currentLoad + delta);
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
        const derived = evaluate(state);
        const t = (elapsed || 0) / 1000;

        // spring coils animated
        const ext = derived.extensionCm || 0;
        const springLen = baseLen + ext * pxPerCm;
        const hangerY = anchorY + springLen;
        const wobble = Math.sin(t * 6) * (derived.faults && derived.faults.length ? 2 : 0.8);

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, 960, 520);
        ctx.clip();

        // support arm
        ctx.strokeStyle = getCssVar("--inst-bezel-light", "");
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(anchorX, anchorY - 20);
        ctx.lineTo(anchorX, anchorY);
        ctx.stroke();

        // spring (animated coil)
        ctx.strokeStyle = getCssVar("--inst-copper", "");
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        const coils = 8;
        const segs = coils * 6;
        for (let i = 0; i <= segs; i++) {
          const tt = i / segs;
          const y = anchorY + tt * springLen + Math.sin(tt * Math.PI * 2 * coils + t * 4) * (wobble * (1 - Math.abs(tt - 0.5)));
          const x = anchorX + (i % 2 === 0 ? -14 : 14);
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();

        // hanger
        ctx.fillStyle = getCssVar("--inst-brass", "");
        ctx.fillRect(anchorX - 26, anchorY + springLen, 52, 16);

        // force vector arrow (load down)
        const load = derived.loadN || 0;
        ctx.strokeStyle = getCssVar("--accent-positive", "");
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(anchorX, anchorY + springLen + 16);
        ctx.lineTo(anchorX, anchorY + springLen + 16 + load * 8);
        ctx.stroke();

        // fault visual: permanent set red zone (only when permanentSetCm > 0)
        if (derived.permanentSetCm > 0) {
          ctx.save();
          ctx.globalAlpha = 0.35;
          ctx.fillStyle = getCssVar("--accent-fault", "");
          ctx.fillRect(anchorX - 40, anchorY + baseLen, 80, derived.permanentSetCm * pxPerCm + 8);
          ctx.restore();
        }

        // parallax fault cue: dashed off-horizontal sightline + offset tick
        const hasParallaxFault = (derived.faults || []).some((f) => f.code === "parallax_mirror_scale_error");
        if (hasParallaxFault) {
          ctx.save();
          ctx.globalAlpha = 0.7;
          ctx.strokeStyle = getCssVar("--accent-amber", "");
          ctx.lineWidth = 1.5;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(120, 100);
          ctx.lineTo(scaleX, hangerY + 6);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.globalAlpha = 0.9;
          ctx.strokeStyle = getCssVar("--accent-fault", "");
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(scaleX - 6, y0 - 6);
          ctx.lineTo(scaleX + 6, y0 + 6);
          ctx.stroke();
          ctx.restore();
        }

        // invalid zero extension cue: dashed ring at 0 cm pointer position
        const hasZeroExtFault = (derived.faults || []).some((f) => f.code === "invalid_zero_extension");
        if (hasZeroExtFault) {
          ctx.save();
          ctx.globalAlpha = 0.8;
          ctx.strokeStyle = getCssVar("--accent-fault", "");
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(scaleX, y0, 14, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }

        // exceeded elastic limit flash
        if (derived.loadN > derived.elasticLimitN) {
          ctx.save();
          ctx.globalAlpha = 0.25 + 0.1 * Math.sin(t * 8);
          ctx.fillStyle = getCssVar("--accent-fault", "");
          ctx.fillRect(anchorX - 60, anchorY - 10, 120, springLen + 20);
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
      springBalance.render({ loadN: initialState.loadN || 2, rangeN: 10 });
      updateBench(initialState);

      const renderSetup = (state, derived) => {
        springBalance.render({ loadN: state.loadN || 0, rangeN: 10 });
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