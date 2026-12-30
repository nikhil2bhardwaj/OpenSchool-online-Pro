// Pure 2D SVG view for the Class 11 screw gauge lab.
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
  return physicsPrimerDiagram("screwGauge");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-screw-gauge",
    title: "Screw gauge and zero error",
    badge: "Measurement Bench",
    equation: "TR = (PSR × p) + (CSR × LC) − ZE; LC = 0.01 mm",
    evaluate,
    controls: [
      { key: "pitchReading", label: "Pitch scale PSR", unit: "div", min: 0, max: 20, step: 1, defaultValue: 10, digits: 0 },
      { key: "circularDivision", label: "Circular scale CSR", unit: "div", min: 0, max: 49, step: 1, defaultValue: 32, digits: 0 },
      { key: "zeroError", label: "Zero error ZE", unit: "mm", min: -0.05, max: 0.05, step: 0.01, defaultValue: 0, digits: 2 }
    ],
    toggles: [
      { key: "zeroCorrectionApplied", label: "Apply zero-error correction" },
      { key: "ratchetUsed", label: "Use ratchet" },
      { key: "overtightened", label: "Overtighten screw" },
      { key: "backlash", label: "Reverse turn (backlash)" },
      { key: "backlashCompensated", label: "Compensate backlash" },
      { key: "zeroErrorSignFlipped", label: "Flip zero-error sign" }
    ],
    telemetry: [
      { key: "observedReadingMm", label: "Observed", unit: "mm", digits: 3 },
      { key: "correctedReadingMm", label: "Corrected", unit: "mm", digits: 3 },
      { key: "zeroErrorMm", label: "Zero error", unit: "mm", digits: 3 }
    ],
    setup(host, initial) {
      const listeners = [];
      const listen = (target, type, handler) => {
        target.addEventListener(type, handler);
        listeners.push(() => { try { target.removeEventListener(type, handler); } catch (e) {} });
      };

      // ---- Bench board ----
      const boardHost = h("div", { class: "instrument-mount" });
      const boardWrap = h("div", { style: "position:relative;width:100%;aspect-ratio:960/560;" });
      const boardSvg = document.createElementNS(SVG_NS, "svg");
      boardSvg.setAttribute("viewBox", "0 0 960 560");
      boardSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      boardSvg.setAttribute("class", "instrument-svg");
      boardSvg.setAttribute("role", "img");
      boardSvg.setAttribute("aria-label", "Screw gauge 960 by 560 bench board");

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
      title.textContent = "SCREW GAUGE MEASUREMENT BENCH";
      boardSvg.append(title);

      const sub = document.createElementNS(SVG_NS, "text");
      sub.setAttribute("x", "480"); sub.setAttribute("y", "48");
      sub.setAttribute("fill", "var(--text-secondary)"); sub.setAttribute("font-size", "11");
      sub.setAttribute("font-family", "var(--font-mono)"); sub.setAttribute("text-anchor", "middle");
      sub.textContent = "TR = (PSR × p) + (CSR × LC) − ZE  •  LC = 0.01 mm";
      boardSvg.append(sub);

      // supporting stands resting on wood base (y=470)
      for (const sx of [150, 360, 600]) {
        const stand = document.createElementNS(SVG_NS, "rect");
        stand.setAttribute("x", String(sx)); stand.setAttribute("y", "350");
        stand.setAttribute("width", "16"); stand.setAttribute("height", "120");
        stand.setAttribute("rx", "4");
        stand.setAttribute("fill", "var(--inst-bezel)"); stand.setAttribute("stroke", "var(--inst-bezel-light)"); stand.setAttribute("stroke-width", "1");
        boardSvg.append(stand);
      }
      const basePlate = document.createElementNS(SVG_NS, "rect");
      basePlate.setAttribute("x", "100"); basePlate.setAttribute("y", "460");
      basePlate.setAttribute("width", "760"); basePlate.setAttribute("height", "12");
      basePlate.setAttribute("rx", "4");
      basePlate.setAttribute("fill", "var(--inst-bezel)"); basePlate.setAttribute("stroke", "var(--inst-bezel-light)"); basePlate.setAttribute("stroke-width", "1");
      boardSvg.append(basePlate);

      // screw gauge frame: anvil (left) + barrel (center) + thimble (right)
      const THIMBLE_BASE_X = 480;
      const RATCHET_BASE_X = 600;
      const HANDLE_BASE_X = 560;
      const ANVIL_RIGHT_X = 180;
      const PITCH_DX_PER_DIV = 3;

      const anvil = document.createElementNS(SVG_NS, "rect");
      anvil.setAttribute("x", "120"); anvil.setAttribute("y", "180");
      anvil.setAttribute("width", "60"); anvil.setAttribute("height", "120");
      anvil.setAttribute("rx", "8");
      anvil.setAttribute("fill", "var(--inst-bezel)"); anvil.setAttribute("stroke", "var(--inst-bezel-light)"); anvil.setAttribute("stroke-width", "2");
      boardSvg.append(anvil);

      const barrel = document.createElementNS(SVG_NS, "rect");
      barrel.setAttribute("x", "180"); barrel.setAttribute("y", "150");
      barrel.setAttribute("width", "360"); barrel.setAttribute("height", "180");
      barrel.setAttribute("rx", "12");
      barrel.setAttribute("fill", "var(--inst-face)"); barrel.setAttribute("stroke", "var(--inst-bezel)"); barrel.setAttribute("stroke-width", "3");
      boardSvg.append(barrel);

      // pitch scale ticks + numerals on the cream barrel (0..20 PSR, ×0.5 mm each)
      const pitchGroup = document.createElementNS(SVG_NS, "g");
      for (let i = 0; i <= 20; i++) {
        const x = 200 + i * 12;
        const major = i % 2 === 0;
        const tick = document.createElementNS(SVG_NS, "line");
        tick.setAttribute("x1", String(x)); tick.setAttribute("y1", "150");
        tick.setAttribute("x2", String(x)); tick.setAttribute("y2", String(major ? 180 : 165));
        tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", major ? "1.5" : "0.8");
        pitchGroup.append(tick);
        if (major) {
          const lbl = document.createElementNS(SVG_NS, "text");
          lbl.setAttribute("x", String(x)); lbl.setAttribute("y", "194");
          lbl.setAttribute("fill", "var(--inst-ink)"); lbl.setAttribute("font-size", "9");
          lbl.setAttribute("font-family", "var(--font-mono)"); lbl.setAttribute("text-anchor", "middle");
          lbl.textContent = String(i);
          pitchGroup.append(lbl);
        }
      }
      boardSvg.append(pitchGroup);

      // datum line (red reference) across barrel to thimble face
      const datum = document.createElementNS(SVG_NS, "line");
      datum.setAttribute("x1", "180"); datum.setAttribute("y1", "240");
      datum.setAttribute("x2", String(THIMBLE_BASE_X)); datum.setAttribute("y2", "240");
      datum.setAttribute("stroke", "var(--accent-fault)"); datum.setAttribute("stroke-width", "1.5");
      datum.setAttribute("stroke-dasharray", "6 4");
      boardSvg.append(datum);

      // specimen (wire) across the anvil, width tracks pitchReading
      const specimen = document.createElementNS(SVG_NS, "rect");
      specimen.setAttribute("x", "110"); specimen.setAttribute("y", "225");
      specimen.setAttribute("width", "70"); specimen.setAttribute("height", "30");
      specimen.setAttribute("rx", "4");
      specimen.setAttribute("fill", "var(--inst-copper)"); specimen.setAttribute("stroke", "var(--inst-bezel)"); specimen.setAttribute("stroke-width", "2");
      boardSvg.append(specimen);

      const thimble = document.createElementNS(SVG_NS, "rect");
      thimble.setAttribute("x", String(THIMBLE_BASE_X)); thimble.setAttribute("y", "130");
      thimble.setAttribute("width", "120"); thimble.setAttribute("height", "220");
      thimble.setAttribute("rx", "14");
      thimble.setAttribute("fill", "var(--inst-face-dim)"); thimble.setAttribute("stroke", "var(--inst-bezel)"); thimble.setAttribute("stroke-width", "3");
      boardSvg.append(thimble);

      const ratchet = document.createElementNS(SVG_NS, "rect");
      ratchet.setAttribute("x", String(RATCHET_BASE_X)); ratchet.setAttribute("y", "170");
      ratchet.setAttribute("width", "60"); ratchet.setAttribute("height", "140");
      ratchet.setAttribute("rx", "10");
      ratchet.setAttribute("fill", "var(--inst-brass)"); ratchet.setAttribute("stroke", "var(--inst-bezel)"); ratchet.setAttribute("stroke-width", "2");
      boardSvg.append(ratchet);

      // circular scale ticks on thimble (0..49)
      const circGroup = document.createElementNS(SVG_NS, "g");
      for (let i = 0; i < 50; i++) {
        const y = 145 + i * 4;
        const major = i % 5 === 0;
        const tick = document.createElementNS(SVG_NS, "line");
        tick.setAttribute("x1", String(THIMBLE_BASE_X)); tick.setAttribute("y1", String(y));
        tick.setAttribute("x2", String(THIMBLE_BASE_X + (major ? 30 : 15))); tick.setAttribute("y2", String(y));
        tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", major ? "1.2" : "0.7");
        circGroup.append(tick);
      }
      boardSvg.append(circGroup);

      // labels (left of loupe rim 705)
      const obsLabel = document.createElementNS(SVG_NS, "text");
      obsLabel.setAttribute("x", "60"); obsLabel.setAttribute("y", "400");
      obsLabel.setAttribute("fill", "var(--text-secondary)"); obsLabel.setAttribute("font-size", "11");
      obsLabel.setAttribute("font-family", "var(--font-mono)"); obsLabel.setAttribute("text-anchor", "start");
      boardSvg.append(obsLabel);

      const corrLabel = document.createElementNS(SVG_NS, "text");
      corrLabel.setAttribute("x", "60"); corrLabel.setAttribute("y", "420");
      corrLabel.setAttribute("fill", "var(--text-secondary)"); corrLabel.setAttribute("font-size", "11");
      corrLabel.setAttribute("font-family", "var(--font-mono)"); corrLabel.setAttribute("text-anchor", "start");
      boardSvg.append(corrLabel);

      const zeLabel = document.createElementNS(SVG_NS, "text");
      zeLabel.setAttribute("x", "60"); zeLabel.setAttribute("y", "440");
      zeLabel.setAttribute("fill", "var(--text-secondary)"); zeLabel.setAttribute("font-size", "11");
      zeLabel.setAttribute("font-family", "var(--font-mono)"); zeLabel.setAttribute("text-anchor", "start");
      boardSvg.append(zeLabel);

      // fault badge below base
      const faultBadge = document.createElementNS(SVG_NS, "text");
      faultBadge.setAttribute("x", "480"); faultBadge.setAttribute("y", "542");
      faultBadge.setAttribute("fill", "var(--accent-fault)"); faultBadge.setAttribute("font-size", "12");
      faultBadge.setAttribute("font-weight", "700"); faultBadge.setAttribute("text-anchor", "middle");
      faultBadge.textContent = "";
      boardSvg.append(faultBadge);

      // interactive handle (thimble grip)
      const handleG = document.createElementNS(SVG_NS, "g");
      handleG.setAttribute("data-interactive-handle", "");
      handleG.setAttribute("tabindex", "0");
      handleG.setAttribute("role", "slider");
      handleG.setAttribute("aria-label", "Adjust circular scale");
      handleG.setAttribute("aria-valuemin", "0");
      handleG.setAttribute("aria-valuemax", "49");
      handleG.setAttribute("aria-valuenow", String(initial.circularDivision || 32));
      handleG.setAttribute("aria-valuetext", `${initial.circularDivision || 32} div`);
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
      handleText.textContent = "CSR";
      handleG.append(handleText);
      boardSvg.append(handleG);

      // thimble skirt indicator (moves with circularDivision)
      const thimbleSkirt = document.createElementNS(SVG_NS, "line");
      thimbleSkirt.setAttribute("stroke", "var(--accent-amber)"); thimbleSkirt.setAttribute("stroke-width", "2");
      boardSvg.append(thimbleSkirt);

      // loupe
      const loupeG = document.createElementNS(SVG_NS, "g");
      loupeG.setAttribute("data-loupe", "true");
      loupeG.setAttribute("data-loupe-value", "");
      const loupeR = 115;
      const loupeCx = 820, loupeCy = 160;
      const clipId = `screw-loupe-clip-${Math.random().toString(36).slice(2)}`;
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
      hairline.setAttribute("x1", String(loupeCx - loupeR + 6)); hairline.setAttribute("y1", String(loupeCy));
      hairline.setAttribute("x2", String(loupeCx + 18)); hairline.setAttribute("y2", String(loupeCy));
      hairline.setAttribute("stroke", "var(--accent-fault)"); hairline.setAttribute("stroke-width", "1");
      loupeG.append(hairline);

      const loupeTitle = document.createElementNS(SVG_NS, "text");
      loupeTitle.setAttribute("x", loupeCx); loupeTitle.setAttribute("y", loupeCy - loupeR - 6);
      loupeTitle.setAttribute("fill", "var(--text-secondary)"); loupeTitle.setAttribute("font-size", "10");
      loupeTitle.setAttribute("font-family", "var(--font-mono)"); loupeTitle.setAttribute("text-anchor", "middle");
      loupeTitle.setAttribute("font-weight", "600");
      loupeTitle.textContent = "THIMBLE & SLEEVE LOUPE";
      loupeG.append(loupeTitle);

      const loupeReadout = document.createElementNS(SVG_NS, "text");
      loupeReadout.setAttribute("x", loupeCx); loupeReadout.setAttribute("y", loupeCy + loupeR - 22);
      loupeReadout.setAttribute("fill", "var(--inst-ink)"); loupeReadout.setAttribute("font-size", "10");
      loupeReadout.setAttribute("font-family", "var(--font-mono)"); loupeReadout.setAttribute("text-anchor", "middle");
      loupeG.append(loupeReadout);
      boardSvg.append(loupeG);

      // (canvas overlay appended below after lifecycle wiring)
      boardHost.append(boardWrap);

      host.append(boardHost);

      // ---- state / interaction ----
      let currentCircular = initial.circularDivision || 32;

      function clampCircular(v) {
        v = Number(v);
        if (!Number.isFinite(v)) v = 32;
        v = Math.max(0, Math.min(49, v));
        return Math.round(v);
      }

      function setCirc(n) {
        n = clampCircular(n);
        currentCircular = n;
        api.dispatch({ type: "set", key: "circularDivision", value: n });
      }

      function updateBench(state) {
        const derived = evaluate(state);

        obsLabel.textContent = `Obs = ${derived.observedReadingMm.toFixed(3)} mm`;
        corrLabel.textContent = `Corr = ${derived.correctedReadingMm.toFixed(3)} mm`;
        zeLabel.textContent = `ZE = ${derived.zeroErrorMm.toFixed(2)} mm`;

        // fault badge
        const faults = derived.faults || [];
        if (faults.length) {
          faultBadge.textContent = faults.map((f) => f.code.toUpperCase().replaceAll("_", " ")).join(" • ");
        } else {
          faultBadge.textContent = "";
        }

        // axial motion: thimble, ratchet, circular scale, handle and specimen track pitchReading
        const pitch = state.pitchReading ?? 10;
        const dx = (pitch - 10) * PITCH_DX_PER_DIV;
        const cy = 145 + (state.circularDivision || 0) * 4;

        thimble.setAttribute("x", String(THIMBLE_BASE_X + dx));
        ratchet.setAttribute("x", String(RATCHET_BASE_X + dx));
        circGroup.setAttribute("transform", `translate(${dx} 0)`);
        thimbleSkirt.setAttribute("x1", String(THIMBLE_BASE_X + dx));
        thimbleSkirt.setAttribute("y1", String(cy));
        thimbleSkirt.setAttribute("x2", String(THIMBLE_BASE_X + 30 + dx));
        thimbleSkirt.setAttribute("y2", String(cy));
        const specimenW = 40 + pitch * 3;
        specimen.setAttribute("width", String(specimenW));
        specimen.setAttribute("x", String(ANVIL_RIGHT_X - specimenW));

        // handle transform (lockstep with thimble + CSR)
        handleG.setAttribute("transform", `translate(${HANDLE_BASE_X + dx} ${cy})`);
        handleG.setAttribute("aria-valuenow", String(state.circularDivision || 0));
        handleG.setAttribute("aria-valuetext", `${state.circularDivision || 0} div`);

        // loupe cyclic window around csr
        loupeScaleG.replaceChildren();
        const csr = state.circularDivision || 0;
        const center = csr;
        for (let k = -5; k <= 5; k++) {
          const idx = ((center + k) % 50 + 50) % 50;
          const value = idx;
          const y = loupeCy - k * 12;
          if (y < loupeCy - loupeR + 8 || y > loupeCy + loupeR - 24) continue;
          const isMajor = (k === 0);
          const tick = document.createElementNS(SVG_NS, "line");
          const tickLen = isMajor ? 16 : 10;
          tick.setAttribute("x1", String(loupeCx - tickLen)); tick.setAttribute("y1", String(y));
          tick.setAttribute("x2", String(loupeCx + tickLen)); tick.setAttribute("y2", String(y));
          tick.setAttribute("stroke", "var(--inst-ink)"); tick.setAttribute("stroke-width", isMajor ? "1.6" : "0.8");
          loupeScaleG.append(tick);
          if (isMajor || k % 2 === 0) {
            const lbl = document.createElementNS(SVG_NS, "text");
            lbl.setAttribute("x", String(loupeCx + 22)); lbl.setAttribute("y", String(y + 3));
            lbl.setAttribute("fill", "var(--inst-ink)"); lbl.setAttribute("font-size", "9");
            lbl.setAttribute("font-family", "var(--font-mono)"); lbl.setAttribute("text-anchor", "start");
            lbl.textContent = String(value);
            loupeScaleG.append(lbl);
          }
        }
        loupeReadout.textContent = `CSR = ${csr} · Obs = ${derived.observedReadingMm.toFixed(2)} mm`;
        loupeG.setAttribute("data-loupe-value", derived.observedReadingMm.toFixed(3));

        // zero error offset indicator: if ZE nonzero, draw? already badge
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
        // map y (145..345) to 0..49
        const idx = Math.round((svgY - 145) / 4);
        setCirc(idx);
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
        if (e.key === "ArrowRight" || e.key === "ArrowUp") delta = 1;
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") delta = -1;
        if (delta !== 0) {
          e.preventDefault();
          setCirc(currentCircular + delta);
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
        const pitchNow = state.pitchReading ?? 10;
        const dxPitch = (pitchNow - 10) * PITCH_DX_PER_DIV;

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, 960, 520);
        ctx.clip();

        // sleeve PSR graduation / zero-error offset cues (subtle, off scale face)
        ctx.save();
        ctx.strokeStyle = getCssVar("--inst-ink", "");
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1;
        for (let i = 0; i < 5; i++) {
          const yy = 170 + i * 32 + Math.sin(t * 2 + i) * 1.5;
          ctx.beginPath();
          ctx.moveTo(185, yy);
          ctx.lineTo(200, yy);
          ctx.stroke();
        }
        // zero-error offset cue
        if (Math.abs(derived.zeroErrorMm || 0) > 1e-9) {
          ctx.strokeStyle = getCssVar("--accent-amber", "");
          ctx.globalAlpha = 0.6;
          ctx.setLineDash([3, 3]);
          const zx = 180 + (derived.zeroErrorMm || 0) * 40;
          ctx.beginPath();
          ctx.moveTo(zx, 150);
          ctx.lineTo(zx, 180);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();

        // thread shimmer (subtle, bounded to specimen area)
        const sheen = 0.5 + 0.5 * Math.sin(t * 4);
        ctx.strokeStyle = getCssVar("--inst-copper", "");
        ctx.globalAlpha = 0.2 + 0.1 * sheen;
        ctx.lineWidth = 1;
        for (let i = 0; i < 3; i++) {
          const yy = 228 + i * 6 + Math.sin(t * 3 + i) * 2;
          ctx.beginPath();
          ctx.moveTo(105 + Math.sin(t + i) * 2, yy);
          ctx.lineTo(185 + Math.cos(t + i) * 2, yy);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;

        // fault highlights
        if (derived.faults && derived.faults.some((f) => f.code === "uncorrected_zero_error")) {
          ctx.save();
          ctx.strokeStyle = getCssVar("--accent-amber", "");
          ctx.globalAlpha = 0.8;
          ctx.setLineDash([4, 3]);
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(300, 220);
          ctx.lineTo(300, 260);
          ctx.stroke();
          ctx.restore();
        }
        if (derived.faults && derived.faults.some((f) => f.code === "zero_error_sign_flip")) {
          ctx.save();
          ctx.strokeStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.9;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(360, 230);
          ctx.lineTo(400, 230);
          ctx.stroke();
          ctx.restore();
        }
        if (derived.faults && derived.faults.some((f) => f.code === "overtightened_without_ratchet")) {
          ctx.save();
          ctx.fillStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.35;
          ctx.fillRect(RATCHET_BASE_X + dxPitch + 2, 172, 56, 136);
          ctx.restore();
        }

        ctx.restore();
        ctx.restore();
      }, { animate: true });

      const ro = observeCanvasResize(canvas, (w, h) => {
        if (canvasLifecycle && typeof canvasLifecycle.resize === "function") canvasLifecycle.resize();
      });
      canvasLifecycle.start();

      // initial
      const initialState = api.getState();
      updateBench(initialState);

      // render hook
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
