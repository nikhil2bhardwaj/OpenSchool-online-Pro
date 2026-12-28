// Pure 2D SVG view for the Class 11 friction on inclined plane lab.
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
  return physicsPrimerDiagram("friction");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-friction-inclined",
    title: "Friction on inclined plane",
    badge: "Mechanics Bench",
    equation: "f_max = μ_s N; W_∥ = mg sinθ",
    evaluate,
    hostTwoUp: true,
    controls: [
      { key: "massKg", label: "Mass m", unit: "kg", min: 0.5, max: 10, step: 0.1, defaultValue: 2, digits: 1 },
      { key: "angleDeg", label: "Incline angle θ", unit: "°", min: 0, max: 60, step: 1, defaultValue: 30, digits: 0 },
      { key: "coefficientStatic", label: "Coefficient μ_s", unit: "", min: 0.1, max: 1, step: 0.01, defaultValue: 0.4, digits: 2 },
      { key: "coefficientKinetic", label: "Coefficient μ_k", unit: "", min: 0.05, max: 0.9, step: 0.01, defaultValue: 0.3, digits: 2 },
      { key: "appliedForceN", label: "Applied force F", unit: "N", min: 0, max: 50, step: 0.1, defaultValue: 5, digits: 1 }
    ],
    toggles: [
      { key: "suddenJerk", label: "Sudden jerk" },
      { key: "springParallel", label: "Spring balance parallel to plane" }
    ],
    telemetry: [
      { key: "normalForceN", label: "Normal N", unit: "N", digits: 2 },
      { key: "limitingFrictionN", label: "Limiting friction f_max", unit: "N", digits: 2 },
      { key: "parallelWeightN", label: "Parallel weight", unit: "N", digits: 2 },
      { key: "accelerationMps2", label: "Acceleration a", unit: "m/s²", digits: 3 }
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
        loadN: initial.appliedForceN || 5,
        rangeN: 50
      });

      // ---- Integrated 960x560 inclined-plane bench board ----
      const boardHost = h("div", { class: "instrument-mount" });
      const boardWrap = h("div", { style: "position:relative;width:100%;aspect-ratio:960/560;" });
      const boardSvg = document.createElementNS(SVG_NS, "svg");
      boardSvg.setAttribute("viewBox", "0 0 960 560");
      boardSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      boardSvg.setAttribute("class", "instrument-svg");
      boardSvg.setAttribute("role", "img");
      boardSvg.setAttribute("aria-label", "Inclined plane friction 960 by 560 bench board");

      // wooden base
      const wood = document.createElementNS(SVG_NS, "rect");
      wood.setAttribute("x", "40"); wood.setAttribute("y", "470");
      wood.setAttribute("width", "880"); wood.setAttribute("height", "45");
      wood.setAttribute("rx", "8");
      wood.setAttribute("fill", "var(--inst-wood)"); wood.setAttribute("stroke", "var(--inst-bezel)"); wood.setAttribute("stroke-width", "2");
      boardSvg.append(wood);

      // title
      const title = document.createElementNS(SVG_NS, "text");
      title.setAttribute("x", "480"); title.setAttribute("y", "30");
      title.setAttribute("fill", "var(--text-primary)"); title.setAttribute("font-size", "16");
      title.setAttribute("font-weight", "650"); title.setAttribute("text-anchor", "middle");
      title.textContent = "INCLINED PLANE FRICTION BENCH";
      boardSvg.append(title);

      const sub = document.createElementNS(SVG_NS, "text");
      sub.setAttribute("x", "480"); sub.setAttribute("y", "48");
      sub.setAttribute("fill", "var(--text-secondary)"); sub.setAttribute("font-size", "11");
      sub.setAttribute("font-family", "var(--font-mono)"); sub.setAttribute("text-anchor", "middle");
      sub.textContent = "PULL PARALLEL TO THE INCLINED PLANE";
      boardSvg.append(sub);

      // hinge
      const hingeX = 140, hingeY = 470;
      const hinge = document.createElementNS(SVG_NS, "circle");
      hinge.setAttribute("cx", hingeX); hinge.setAttribute("cy", hingeY); hinge.setAttribute("r", "10");
      hinge.setAttribute("fill", "var(--inst-bezel)"); hinge.setAttribute("stroke", "var(--inst-bezel-light)"); hinge.setAttribute("stroke-width", "2");
      boardSvg.append(hinge);

      // plank (dynamic)
      const plank = document.createElementNS(SVG_NS, "line");
      plank.setAttribute("stroke", "var(--inst-wood)"); plank.setAttribute("stroke-width", "16");
      plank.setAttribute("stroke-linecap", "round");
      boardSvg.append(plank);

      // support prop (dynamic vertical)
      const prop = document.createElementNS(SVG_NS, "line");
      prop.setAttribute("stroke", "var(--inst-bezel-light)"); prop.setAttribute("stroke-width", "4");
      boardSvg.append(prop);

      // block group (dynamic)
      const blockG = document.createElementNS(SVG_NS, "g");
      const blockRect = document.createElementNS(SVG_NS, "rect");
      blockRect.setAttribute("x", "-30"); blockRect.setAttribute("y", "-40");
      blockRect.setAttribute("width", "60"); blockRect.setAttribute("height", "40");
      blockRect.setAttribute("rx", "6");
      blockRect.setAttribute("fill", "var(--inst-bezel)"); blockRect.setAttribute("stroke", "var(--inst-bezel-light)"); blockRect.setAttribute("stroke-width", "2");
      blockG.append(blockRect);
      const blockLabel = document.createElementNS(SVG_NS, "text");
      blockLabel.setAttribute("x", "0"); blockLabel.setAttribute("y", "-14");
      blockLabel.setAttribute("fill", "var(--text-secondary)"); blockLabel.setAttribute("font-size", "10");
      blockLabel.setAttribute("font-family", "var(--font-mono)"); blockLabel.setAttribute("text-anchor", "middle");
      blockG.append(blockLabel);
      boardSvg.append(blockG);

      // pulley at raised end (dynamic)
      const pulley = document.createElementNS(SVG_NS, "circle");
      pulley.setAttribute("r", "12");
      pulley.setAttribute("fill", "var(--inst-brass)"); pulley.setAttribute("stroke", "var(--inst-bezel)"); pulley.setAttribute("stroke-width", "2");
      boardSvg.append(pulley);

      // string parallel to plane (dynamic)
      const stringLine = document.createElementNS(SVG_NS, "line");
      stringLine.setAttribute("stroke", "var(--inst-copper)"); stringLine.setAttribute("stroke-width", "2");
      boardSvg.append(stringLine);

      // angle label
      const angleLabel = document.createElementNS(SVG_NS, "text");
      angleLabel.setAttribute("fill", "var(--accent-amber)"); angleLabel.setAttribute("font-size", "13");
      angleLabel.setAttribute("font-family", "var(--font-mono)"); angleLabel.setAttribute("text-anchor", "middle");
      boardSvg.append(angleLabel);

      // theta arc
      const thetaArc = document.createElementNS(SVG_NS, "path");
      thetaArc.setAttribute("fill", "none"); thetaArc.setAttribute("stroke", "var(--accent-amber)");
      thetaArc.setAttribute("stroke-width", "1.5");
      boardSvg.append(thetaArc);

      // force labels (static positions, updated text)
      const nLabel = document.createElementNS(SVG_NS, "text");
      nLabel.setAttribute("fill", "var(--accent-primary)"); nLabel.setAttribute("font-size", "11");
      nLabel.setAttribute("font-family", "var(--font-mono)"); nLabel.setAttribute("text-anchor", "end");
      boardSvg.append(nLabel);

      const fLabel = document.createElementNS(SVG_NS, "text");
      fLabel.setAttribute("fill", "var(--accent-amber)"); fLabel.setAttribute("font-size", "11");
      fLabel.setAttribute("font-family", "var(--font-mono)"); fLabel.setAttribute("text-anchor", "end");
      boardSvg.append(fLabel);

      const wLabel = document.createElementNS(SVG_NS, "text");
      wLabel.setAttribute("fill", "var(--accent-positive)"); wLabel.setAttribute("font-size", "11");
      wLabel.setAttribute("font-family", "var(--font-mono)"); wLabel.setAttribute("text-anchor", "end");
      boardSvg.append(wLabel);

      const faLabel = document.createElementNS(SVG_NS, "text");
      faLabel.setAttribute("fill", "var(--accent-amber)"); faLabel.setAttribute("font-size", "11");
      faLabel.setAttribute("font-family", "var(--font-mono)"); faLabel.setAttribute("text-anchor", "end");
      boardSvg.append(faLabel);

      // mass/coeff labels
      const infoLabel = document.createElementNS(SVG_NS, "text");
      infoLabel.setAttribute("x", "480"); infoLabel.setAttribute("y", "66");
      infoLabel.setAttribute("fill", "var(--text-secondary)"); infoLabel.setAttribute("font-size", "11");
      infoLabel.setAttribute("font-family", "var(--font-mono)"); infoLabel.setAttribute("text-anchor", "middle");
      boardSvg.append(infoLabel);

      // fault badge
      const faultBadge = document.createElementNS(SVG_NS, "text");
      faultBadge.setAttribute("x", "480"); faultBadge.setAttribute("y", "542");
      faultBadge.setAttribute("fill", "var(--accent-fault)"); faultBadge.setAttribute("font-size", "12");
      faultBadge.setAttribute("font-weight", "700"); faultBadge.setAttribute("text-anchor", "middle");
      faultBadge.textContent = "";
      boardSvg.append(faultBadge);

      // interactive handle (elevation jack collar)
      const handleG = document.createElementNS(SVG_NS, "g");
      handleG.setAttribute("data-interactive-handle", "");
      handleG.setAttribute("tabindex", "0");
      handleG.setAttribute("role", "slider");
      handleG.setAttribute("aria-label", "Incline angle");
      handleG.setAttribute("aria-valuemin", "0");
      handleG.setAttribute("aria-valuemax", "60");
      handleG.setAttribute("aria-valuenow", String(initial.angleDeg || 30));
      handleG.setAttribute("aria-valuetext", `${(initial.angleDeg || 30).toFixed(0)} deg`);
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
      handleText.textContent = "θ";
      handleG.append(handleText);
      boardSvg.append(handleG);

      // loupe (right side), r=115
      const loupeG = document.createElementNS(SVG_NS, "g");
      loupeG.setAttribute("data-loupe", "true");
      loupeG.setAttribute("data-loupe-value", "");
      const loupeR = 115;
      const loupeCx = 820, loupeCy = 160;
      const clipId = `fric-loupe-clip-${Math.random().toString(36).slice(2)}`;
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
      loupeTitle.textContent = "INCLINE & FORCE LOUPE";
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
      let currentAngle = initial.angleDeg || 30;
      let dragging = false;

      function clampAngle(v) {
        v = Number(v);
        if (!Number.isFinite(v)) v = 30;
        v = Math.max(0, Math.min(60, v));
        return Math.round(v);
      }

      function setAngle(n) {
        n = clampAngle(n);
        currentAngle = n;
        api.dispatch({ type: "set", key: "angleDeg", value: n });
      }

      const planeLen = 520;
      function geometry(state) {
        const theta = (state.angleDeg || 0) * Math.PI / 180;
        const endX = hingeX + planeLen * Math.cos(theta);
        const endY = hingeY - planeLen * Math.sin(theta);
        const d = 260;
        const bx = hingeX + d * Math.cos(theta);
        const by = hingeY - d * Math.sin(theta);
        return { theta, endX, endY, bx, by };
      }

      function updateBench(state) {
        const derived = evaluate(state);
        const { theta, endX, endY, bx, by } = geometry(state);

        // plank
        plank.setAttribute("x1", String(hingeX));
        plank.setAttribute("y1", String(hingeY));
        plank.setAttribute("x2", String(endX));
        plank.setAttribute("y2", String(endY));

        // prop under raised end
        prop.setAttribute("x1", String(endX));
        prop.setAttribute("y1", String(endY));
        prop.setAttribute("x2", String(endX));
        prop.setAttribute("y2", String(hingeY));

        // block
        blockG.setAttribute("transform", `translate(${bx} ${by}) rotate(${- (state.angleDeg || 0)}) translate(0 -8)`);
        blockLabel.textContent = `m=${(state.massKg || 0).toFixed(1)}kg`;

        // pulley
        pulley.setAttribute("cx", String(endX));
        pulley.setAttribute("cy", String(endY));

        // string parallel to plane from block to pulley
        const dx = endX - bx, dy = endY - by;
        const len = Math.hypot(dx, dy) || 1;
        const ux = dx / len, uy = dy / len;
        // string from block center toward pulley, slightly offset
        stringLine.setAttribute("x1", String(bx + ux * 30));
        stringLine.setAttribute("y1", String(by + uy * 30));
        stringLine.setAttribute("x2", String(endX - ux * 14));
        stringLine.setAttribute("y2", String(endY - uy * 14));

        // angle label + arc
        angleLabel.setAttribute("x", String(hingeX + 90 * Math.cos(theta / 2)));
        angleLabel.setAttribute("y", String(hingeY - 90 * Math.sin(theta / 2)));
        angleLabel.textContent = `θ = ${(state.angleDeg || 0).toFixed(0)}°`;

        const arcR = 60;
        const ax1 = hingeX + arcR;
        const ay1 = hingeY;
        const ax2 = hingeX + arcR * Math.cos(theta);
        const ay2 = hingeY - arcR * Math.sin(theta);
        const large = theta > Math.PI ? 1 : 0;
        thetaArc.setAttribute("d", `M ${ax1} ${ay1} A ${arcR} ${arcR} 0 ${large} 0 ${ax2} ${ay2}`);

        // info label
        infoLabel.textContent = `μs=${(state.coefficientStatic || 0).toFixed(2)}  μk=${(state.coefficientKinetic || 0).toFixed(2)}  F=${(state.appliedForceN || 0).toFixed(1)} N`;

        // force labels (right margin, clear of loupe left rim at x=705)
        nLabel.setAttribute("x", "690"); nLabel.setAttribute("y", "120");
        nLabel.textContent = `N = ${derived.normalForceN.toFixed(2)} N`;
        fLabel.setAttribute("x", "690"); fLabel.setAttribute("y", "140");
        fLabel.textContent = `f = ${derived.slipping ? derived.kineticFrictionN.toFixed(2) : derived.staticFrictionN.toFixed(2)} N`;
        wLabel.setAttribute("x", "690"); wLabel.setAttribute("y", "160");
        wLabel.textContent = `mg sinθ = ${derived.parallelWeightN.toFixed(2)} N`;
        faLabel.setAttribute("x", "690"); faLabel.setAttribute("y", "180");
        faLabel.textContent = `F_app = ${derived.appliedForceN.toFixed(1)} N`;

        // fault badge
        const faults = derived.faults || [];
        if (faults.length) {
          faultBadge.textContent = faults.map((f) => f.code.toUpperCase().replaceAll("_", " ")).join(" • ");
        } else {
          faultBadge.textContent = "";
        }

        // loupe scale (angle degrees 0..60)
        loupeScaleG.replaceChildren();
        const center = state.angleDeg || 0;
        for (let k = -6; k <= 6; k++) {
          const value = Math.round((center + k * 2) * 1) ;
          if (value < 0 || value > 60) continue;
          const y = loupeCy - k * 12;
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
            lbl.textContent = String(value) + "°";
            loupeScaleG.append(lbl);
          }
        }
        loupeReadout.textContent = `θ = ${(state.angleDeg || 0).toFixed(0)}° · f = ${derived.slipping ? derived.kineticFrictionN.toFixed(2) : Math.abs(derived.staticFrictionN).toFixed(2)} N`;
        loupeG.setAttribute("data-loupe-value", (state.angleDeg || 0).toFixed(1));

        handleG.setAttribute("transform", `translate(${endX} ${(endY + hingeY) / 2})`);
        handleG.setAttribute("aria-valuenow", String(state.angleDeg || 0));
        handleG.setAttribute("aria-valuetext", `${(state.angleDeg || 0).toFixed(0)} deg`);

        // spring balance sync
        springBalance.render({ loadN: state.appliedForceN || 0, rangeN: 50 });

        // fault visuals handled in canvas; badge already set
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
        // map svgY: 470 -> 0 deg, 170 -> 60 deg
        const angle = clampAngle((470 - svgY) * (60 / 300));
        setAngle(angle);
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
        if (e.key === "ArrowRight" || e.key === "ArrowUp") delta = 1;
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") delta = -1;
        if (delta !== 0) {
          e.preventDefault();
          setAngle(currentAngle + delta);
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
        const theta = (state.angleDeg || 0) * Math.PI / 180;
        const { bx, by } = geometry(state);
        const t = (elapsed || 0) / 1000;

        // block slide offset when slipping
        let slide = 0;
        if (derived.slipping) {
          slide = (Math.sin(t * 4) * 12);
          if (derived.slipDirection === "up") slide = Math.abs(slide);
          else slide = -Math.abs(slide);
        }
        // apply slide along plane
        const ux = Math.cos(theta), uy = -Math.sin(theta); // up-plane unit
        const normX = -Math.sin(theta), normY = -Math.cos(theta); // plank normal (above)
        const drawBx = bx + (derived.slipping ? slide * ux : 0) + normX * 8;
        const drawBy = by + (derived.slipping ? slide * uy : 0) + normY * 8;

        // force arrows from block center
        const cos = Math.cos(theta), sin = Math.sin(theta);
        // down-plane unit vector
        const downX = -cos, downY = sin;
        // up-plane unit
        const upX = cos, upY = -sin;
        // normal out (above plane) reused from plank normal (normX/normY)

        const N = derived.normalForceN;
        const scaleF = 4;
        // N arrow
        ctx.strokeStyle = getCssVar("--accent-primary", "");
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(drawBx, drawBy);
        ctx.lineTo(drawBx + normX * N * scaleF, drawBy + normY * N * scaleF);
        ctx.stroke();
        // arrowhead
        drawArrowHead(ctx, drawBx + normX * N * scaleF, drawBy + normY * N * scaleF, normX, normY);

        // mg sin theta down-plane
        const wpar = derived.parallelWeightN;
        ctx.strokeStyle = getCssVar("--accent-positive", "");
        ctx.beginPath();
        ctx.moveTo(drawBx, drawBy);
        ctx.lineTo(drawBx + downX * wpar * scaleF, drawBy + downY * wpar * scaleF);
        ctx.stroke();
        drawArrowHead(ctx, drawBx + downX * wpar * scaleF, drawBy + downY * wpar * scaleF, downX, downY);

        // F_applied up-plane
        const fa = derived.appliedForceN;
        ctx.strokeStyle = getCssVar("--accent-amber", "");
        ctx.beginPath();
        ctx.moveTo(drawBx, drawBy);
        ctx.lineTo(drawBx + upX * fa * scaleF, drawBy + upY * fa * scaleF);
        ctx.stroke();
        drawArrowHead(ctx, drawBx + upX * fa * scaleF, drawBy + upY * fa * scaleF, upX, upY);

        // friction
        let fricMag = 0;
        let fx = 0, fy = 0;
        if (derived.slipping) {
          fricMag = derived.kineticFrictionN;
          if (derived.slipDirection === "up") { fx = downX; fy = downY; }
          else { fx = upX; fy = upY; }
        } else {
          fricMag = Math.abs(derived.staticFrictionN);
          if (derived.staticFrictionN >= 0) { fx = upX; fy = upY; }
          else { fx = downX; fy = downY; }
        }
        if (fricMag > 0) {
          ctx.strokeStyle = getCssVar("--accent-amber", "");
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.moveTo(drawBx, drawBy);
          ctx.lineTo(drawBx + fx * fricMag * scaleF, drawBy + fy * fricMag * scaleF);
          ctx.stroke();
          ctx.setLineDash([]);
          drawArrowHead(ctx, drawBx + fx * fricMag * scaleF, drawBy + fy * fricMag * scaleF, fx, fy);
        }

        // static shimmer when not slipping
        if (!derived.slipping) {
          ctx.save();
          ctx.globalAlpha = 0.35;
          ctx.strokeStyle = getCssVar("--inst-brass", "");
          ctx.lineWidth = 1;
          const phase = t * 2;
          for (let i = 0; i < 8; i++) {
            const lx = drawBx - 20 + i * 6;
            const ly = drawBy + 2 + Math.sin(phase + i) * 1.5;
            ctx.beginPath();
            ctx.moveTo(lx, ly);
            ctx.lineTo(lx + 4, ly - 2);
            ctx.stroke();
          }
          ctx.restore();
        }

        // fault visual: off-parallel string warning arc (clipped to upper area)
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, 960, 520);
        ctx.clip();
        if (!state.springParallel) {
          ctx.save();
          ctx.globalAlpha = 0.6;
          ctx.strokeStyle = getCssVar("--accent-fault", "");
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          // draw a tilted string line not parallel
          ctx.beginPath();
          ctx.moveTo(bx, by);
          ctx.lineTo(bx + 80, by - 20);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
        if (state.suddenJerk) {
          ctx.save();
          ctx.globalAlpha = 0.3;
          ctx.fillStyle = getCssVar("--accent-fault", "");
          ctx.translate(drawBx, drawBy);
          ctx.rotate(-theta);
          ctx.fillRect(-40, -50, 80, 100);
          ctx.restore();
        }
        ctx.restore();

        ctx.restore();
      }, { animate: true });

      function drawArrowHead(ctx, x, y, ux, uy) {
        const size = 7;
        const angle = Math.atan2(uy, ux);
        ctx.save();
        ctx.fillStyle = ctx.strokeStyle;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - size * Math.cos(angle - Math.PI / 6), y - size * Math.sin(angle - Math.PI / 6));
        ctx.lineTo(x - size * Math.cos(angle + Math.PI / 6), y - size * Math.sin(angle + Math.PI / 6));
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }

      const resizeCanvasFn = () => {
        const rect = boardWrap.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) canvasLifecycle.resize();
      };
      const roDisconnect = observeCanvasResize(canvas, () => resizeCanvasFn());
      canvasLifecycle.start();

      const initialState = api.getState();
      springBalance.render({ loadN: initialState.appliedForceN || 5, rangeN: 50 });
      updateBench(initialState);

      const renderSetup = (state, derived) => {
        springBalance.render({ loadN: state.appliedForceN || 0, rangeN: 50 });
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