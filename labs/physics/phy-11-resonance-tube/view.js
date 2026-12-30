// Pure 2D SVG + HiDPI Canvas view for the Class 11 resonance tube lab.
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

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === undefined || child === null || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
}

function svgEl(tag, attrs = {}, textContent) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    node.setAttribute(key, value === true ? "" : String(value));
  }
  if (textContent !== undefined && textContent !== null) {
    node.textContent = String(textContent);
  }
  return node;
}

export function primerDiagram() {
  return physicsPrimerDiagram("resonance");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-resonance-tube",
    title: "Resonance tube and tuning fork",
    badge: "Wave Bench",
    equation: "v = 2ν(l₂ − l₁); e = (l₂ − 3l₁)/2",
    evaluate,
    controls: [
      { key: "frequencyHz", label: "Tuning fork frequency", unit: "Hz", min: 256, max: 512, step: 1, defaultValue: 512, digits: 0 },
      { key: "l1Cm", label: "First resonance l1", unit: "cm", min: 1, max: 40, step: 0.1, defaultValue: 16.5, digits: 1 },
      { key: "l2Cm", label: "Second resonance l2", unit: "cm", min: 20, max: 120, step: 0.1, defaultValue: 51.0, digits: 1 }
    ],
    toggles: [
      { key: "missedFirstHarmonic", label: "Missed first resonance" },
      { key: "tuningForkTouching", label: "Fork touching rim" }
    ],
    telemetry: [
      { key: "frequencyHz", label: "Frequency", unit: "Hz", digits: 0 },
      { key: "l1Cm", label: "First resonance l1", unit: "cm", digits: 1 },
      { key: "speedMPerS", label: "Speed of sound", unit: "m/s", digits: 1 },
      { key: "endCorrectionCm", label: "End correction e", unit: "cm", digits: 2 }
    ],
    setup(host, initial) {
      const listeners = [];
      const listen = (target, type, handler) => {
        target.addEventListener(type, handler);
        listeners.push(() => {
          try { target.removeEventListener(type, handler); } catch { /* ignore */ }
        });
      };

      const boardHost = el("div", { class: "instrument-mount" });
      const boardWrap = el("div", { style: "position:relative;width:100%;aspect-ratio:960/560;" });
      const boardSvg = svgEl("svg", {
        viewBox: "0 0 960 560",
        preserveAspectRatio: "xMidYMid meet",
        class: "instrument-svg",
        role: "img",
        "aria-label": "Resonance tube 960 by 560 bench board"
      });

      // Wood base
      boardSvg.append(svgEl("rect", {
        x: "40", y: "470", width: "880", height: "45", rx: "8",
        fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      }));

      // Title
      boardSvg.append(svgEl("text", {
        x: "510", y: "30",
        fill: "var(--text-primary)", "font-size": "16", "font-weight": "650", "text-anchor": "middle"
      }, "RESONANCE TUBE  •  SPEED OF SOUND"));
      boardSvg.append(svgEl("text", {
        x: "510", y: "50",
        fill: "var(--text-secondary)", "font-size": "11", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "v = 2ν(l₂ − l₁)  •  e = (l₂ − 3l₁)/2  •  (lengths in cm)"));

      // Resonance glass tube (vertical), grounded on wood base
      const tubeLeft = 290;
      const tubeRight = 350;
      const tubeTop = 100;
      const tubeBottom = 470;
      boardSvg.append(svgEl("rect", {
        x: String(tubeLeft), y: String(tubeTop), width: String(tubeRight - tubeLeft), height: String(tubeBottom - tubeTop), rx: "6",
        fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": "2"
      }));
      // tube rim (top opening highlight)
      boardSvg.append(svgEl("ellipse", {
        cx: String((tubeLeft + tubeRight) / 2), cy: String(tubeTop),
        rx: String((tubeRight - tubeLeft) / 2 + 2), ry: "6",
        fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": "1.5"
      }));

      // Cream metre scale strip right beside tube (0..120 cm, top-down air column)
      const scaleLeft = 366;
      const scaleRight = 412;
      boardSvg.append(svgEl("rect", {
        x: String(scaleLeft), y: String(tubeTop), width: String(scaleRight - scaleLeft), height: String(tubeBottom - tubeTop), rx: "4",
        fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      }));
      for (let cm = 0; cm <= 120; cm += 2) {
        const y = tubeTop + (cm / 120) * (tubeBottom - tubeTop);
        const major = cm % 20 === 0;
        boardSvg.append(svgEl("line", {
          x1: String(scaleLeft), y1: y.toFixed(1),
          x2: String(major ? scaleLeft + 14 : scaleLeft + 8), y2: y.toFixed(1),
          stroke: "var(--inst-ink)", "stroke-width": major ? "1.4" : "0.8"
        }));
        if (major) {
          const ly = Math.max(tubeTop + 10, Math.min(tubeBottom - 4, y + 3));
          boardSvg.append(svgEl("text", {
            x: String(scaleLeft + 18), y: ly.toFixed(1),
            fill: "var(--inst-ink)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "start"
          }, String(cm)));
        }
      }

      // Water reservoir (left) with curved hose to tube bottom
      const resX = 180;
      const resW = 60;
      const resTop = 300;
      const resBottom = 470;
      boardSvg.append(svgEl("rect", {
        x: String(resX), y: String(resTop), width: String(resW), height: String(resBottom - resTop), rx: "6",
        fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": "2"
      }));
      // hose curve
      boardSvg.append(svgEl("path", {
        d: `M ${resX + resW} ${resBottom - 20} C ${resX + resW + 40} ${resBottom - 20}, ${tubeLeft - 40} ${tubeBottom - 10}, ${tubeLeft} ${tubeBottom - 10}`,
        fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": "6", "stroke-linecap": "round"
      }));
      boardSvg.append(svgEl("text", {
        x: String(resX + resW / 2), y: String(resTop - 8),
        fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "WATER RESERVOIR"));

      // Water column inside tube (translucent) — updated in updateBench
      const waterRect = svgEl("rect", {
        x: String(tubeLeft + 2), y: String(tubeTop),
        width: String(tubeRight - tubeLeft - 4), height: "0",
        fill: "var(--inst-glass-fill)", opacity: "0.55"
      });
      boardSvg.append(waterRect);

      // Faint dashed reference line at l1
      const l1Line = svgEl("line", {
        x1: String(tubeLeft - 6), y1: "0",
        x2: String(tubeRight + 6), y2: "0",
        stroke: "var(--text-muted)", "stroke-width": "1.2", "stroke-dasharray": "5 4", opacity: "0.7"
      });
      boardSvg.append(l1Line);

      // Tuning fork above tube rim
      const forkG = svgEl("g", {});
      boardSvg.append(forkG);
      const forkStem = svgEl("rect", {
        x: "312", y: "40", width: "16", height: "40", rx: "3",
        fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": "1.5"
      });
      const forkLeft = svgEl("rect", {
        x: "298", y: "20", width: "6", height: "36", rx: "2",
        fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": "1"
      });
      const forkRight = svgEl("rect", {
        x: "336", y: "20", width: "6", height: "36", rx: "2",
        fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": "1"
      });
      const forkBase = svgEl("rect", {
        x: "308", y: "56", width: "24", height: "8", rx: "2",
        fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": "1"
      });
      forkG.append(forkStem, forkLeft, forkRight, forkBase);
      boardSvg.append(svgEl("text", {
        x: "320", y: "14",
        fill: "var(--text-secondary)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "TUNING FORK"));

      // Telemetry text (left of tube, x=58)
      const nuLabel = svgEl("text", { x: "58", y: "382", fill: "var(--text-secondary)", "font-size": "11", "font-family": "var(--font-mono)", "text-anchor": "start" }, "");
      const l1Label = svgEl("text", { x: "58", y: "400", fill: "var(--text-secondary)", "font-size": "11", "font-family": "var(--font-mono)", "text-anchor": "start" }, "");
      const l2Label = svgEl("text", { x: "58", y: "418", fill: "var(--text-secondary)", "font-size": "11", "font-family": "var(--font-mono)", "text-anchor": "start" }, "");
      const vLabel = svgEl("text", { x: "58", y: "436", fill: "var(--text-primary)", "font-size": "11", "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "start" }, "");
      const eLabel = svgEl("text", { x: "58", y: "454", fill: "var(--text-muted)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "start" }, "");
      boardSvg.append(nuLabel, l1Label, l2Label, vLabel, eLabel);

      // Fault badge
      const faultBadge = svgEl("text", {
        x: "480", y: "542",
        fill: "var(--accent-fault)", "font-size": "12", "font-weight": "700", "text-anchor": "middle"
      }, "");
      boardSvg.append(faultBadge);

      // Interactive handle on reservoir slider grip
      let currentL2 = Number(initial.l2Cm ?? 51.0);
      const handleG = svgEl("g", {
        "data-interactive-handle": "",
        tabindex: "0",
        role: "slider",
        "aria-label": "Adjust water level l2",
        "aria-valuemin": "20",
        "aria-valuemax": "120",
        "aria-valuenow": String(currentL2),
        "aria-valuetext": `${currentL2.toFixed(1)} cm`
      });
      handleG.style.cursor = "grab";
      handleG.append(svgEl("rect", {
        x: "-14", y: "-10", width: "28", height: "20", rx: "6",
        fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      }));
      handleG.append(svgEl("text", {
        x: "0", y: "4",
        fill: "var(--inst-ink)", "font-size": "9", "font-family": "var(--font-mono)", "font-weight": "700", "text-anchor": "middle"
      }, "l₂"));
      boardSvg.append(handleG);

      // Optical loupe
      const loupeR = 115;
      const loupeCx = 820;
      const loupeCy = 200;
      const clipId = `res-loupe-clip-${Math.random().toString(36).slice(2)}`;
      const defs = svgEl("defs", {});
      const clip = svgEl("clipPath", { id: clipId });
      clip.append(svgEl("circle", { cx: String(loupeCx), cy: String(loupeCy), r: String(loupeR - 10) }));
      defs.append(clip);
      boardSvg.append(defs);

      const loupeG = svgEl("g", {
        "data-loupe": "true",
        "data-loupe-value": ""
      });
      loupeG.append(svgEl("circle", {
        cx: String(loupeCx), cy: String(loupeCy), r: String(loupeR),
        fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": "3"
      }));
      const loupeScaleG = svgEl("g", { "clip-path": `url(#${clipId})` });
      loupeG.append(loupeScaleG);
      const hairline = svgEl("line", {
        x1: String(loupeCx - loupeR + 8), y1: String(loupeCy),
        x2: String(loupeCx + 16), y2: String(loupeCy),
        stroke: "var(--accent-fault)", "stroke-width": "1.2"
      });
      loupeG.append(hairline);
      loupeG.append(svgEl("text", {
        x: String(loupeCx), y: String(loupeCy - loupeR - 8),
        fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "middle"
      }, "MENISCUS LOUPE"));
      const loupeReadout = svgEl("text", {
        x: String(loupeCx), y: String(loupeCy + loupeR - 20),
        fill: "var(--inst-ink)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "");
      loupeG.append(loupeReadout);
      boardSvg.append(loupeG);

      // Canvas overlay
      const canvas = document.createElement("canvas");
      canvas.style.position = "absolute";
      canvas.style.inset = "0";
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.zIndex = "2";
      canvas.style.pointerEvents = "none";

      boardWrap.append(boardSvg, canvas);
      boardHost.append(boardWrap);
      host.append(boardHost);

      let dragging = false;

      function cmToY(cm) {
        return tubeTop + (cm / 120) * (tubeBottom - tubeTop);
      }

      function clampL2(v) {
        const n = Number(v);
        const safe = Number.isFinite(n) ? Math.max(20, Math.min(120, n)) : 51;
        return Math.round(safe * 10) / 10;
      }

      function setL2(next) {
        const v = clampL2(next);
        currentL2 = v;
        api.dispatch({ type: "set", key: "l2Cm", value: v });
      }

      function updateBench(state) {
        const derived = evaluate(state);
        const l1 = derived.l1Cm;
        const l2 = derived.l2Cm;
        currentL2 = l2;
        const freq = derived.frequencyHz;
        const v = derived.speedMPerS;
        const e = derived.endCorrectionCm;
        const invalid = derived.invalidLength;
        const missed = derived.faults.some((f) => f.code === "missed_first_harmonic");
        const touching = derived.faults.some((f) => f.code === "tuning_fork_touching_tube_rim");

        // Telemetry
        nuLabel.textContent = `ν = ${freq} Hz`;
        l1Label.textContent = `l₁ = ${l1.toFixed(1)} cm`;
        l2Label.textContent = `l₂ = ${l2.toFixed(1)} cm`;
        vLabel.textContent = `v = ${v.toFixed(1)} m/s`;
        eLabel.textContent = `e = ${e.toFixed(2)} cm`;

        // Fault badge
        const faults = derived.faults || [];
        faultBadge.textContent = faults.length
          ? faults.map((f) => f.code.toUpperCase().replaceAll("_", " ")).join(" • ")
          : "";

        // Water column matching l2
        const waterY = cmToY(l2);
        waterRect.setAttribute("y", String(waterY.toFixed(1)));
        waterRect.setAttribute("height", String((tubeBottom - waterY).toFixed(1)));

        // Dashed reference line at l1
        const l1Y = cmToY(l1);
        l1Line.setAttribute("y1", l1Y.toFixed(1));
        l1Line.setAttribute("y2", l1Y.toFixed(1));

        // Reservoir water level (translucent) - fill up to handleY
        // handle position
        const handleY = cmToY(l2);
        handleG.setAttribute("transform", `translate(215 ${handleY.toFixed(1)})`);
        handleG.setAttribute("aria-valuenow", String(l2));
        handleG.setAttribute("aria-valuetext", `${l2.toFixed(1)} cm`);

        // Tuning fork drops onto rim when fault
        const forkY = touching ? 86 : 40;
        forkG.setAttribute("transform", `translate(0 ${forkY - 40})`);

        // Loupe magnified water meniscus vs top-down scale (l2 ± 4 cm, increasing downward)
        loupeScaleG.replaceChildren();
        for (let i = -8; i <= 8; i++) {
          const cm = l2 + i * 0.5;
          const y = loupeCy + i * 12;
          if (y < loupeCy - loupeR + 12 || y > loupeCy + loupeR - 24) continue;
          const isCenter = i === 0;
          const tickHalf = isCenter ? 18 : (i % 2 === 0 ? 12 : 7);
          loupeScaleG.append(svgEl("line", {
            x1: String(loupeCx - tickHalf), y1: String(y),
            x2: String(loupeCx + tickHalf), y2: String(y),
            stroke: "var(--inst-ink)", "stroke-width": isCenter ? "1.6" : "0.8"
          }));
          if (i % 2 === 0) {
            loupeScaleG.append(svgEl("text", {
              x: String(loupeCx + 22), y: String(y + 3),
              fill: "var(--inst-ink)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "start"
            }, cm.toFixed(1)));
          }
        }
        loupeReadout.textContent = `l₂=${l2.toFixed(1)}  v=${v.toFixed(1)}  e=${e.toFixed(2)}`;
        loupeG.setAttribute("data-loupe-value", l2.toFixed(1));

        // Canvas redraw triggered by lifecycle render
      }

      // Pointer drag handlers
      function onPointerDown(e) {
        dragging = true;
        handleG.style.cursor = "grabbing";
        try { e.currentTarget?.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
        e.preventDefault?.();
      }
      function onPointerMove(e) {
        if (!dragging) return;
        const rect = boardSvg.getBoundingClientRect();
        const svgY = (e.clientY - rect.top) * (560 / (rect.height || 560));
        const frac = (svgY - tubeTop) / (tubeBottom - tubeTop);
        setL2(frac * 120);
        updateBench(api.getState());
      }
      function onPointerUp(e) {
        dragging = false;
        handleG.style.cursor = "grab";
        try { e.currentTarget?.releasePointerCapture?.(e.pointerId); } catch { /* ignore */ }
      }
      listen(handleG, "pointerdown", onPointerDown);
      listen(handleG, "pointermove", onPointerMove);
      listen(handleG, "pointerup", onPointerUp);
      listen(handleG, "pointercancel", onPointerUp);

      function onKeyDown(e) {
        let delta = 0;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") delta = 1;
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") delta = -1;
        if (delta !== 0) {
          e.preventDefault?.();
          setL2(currentL2 + delta);
          updateBench(api.getState());
          api.playSound?.("click");
        }
      }
      listen(handleG, "keydown", onKeyDown);

      // HiDPI Canvas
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
        const l1 = derived.l1Cm;
        const l2 = derived.l2Cm;
        const freq = derived.frequencyHz;
        const invalid = derived.invalidLength;
        const missed = derived.faults.some((f) => f.code === "missed_first_harmonic");
        const touching = derived.faults.some((f) => f.code === "tuning_fork_touching_tube_rim");

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, 960, 560);
        ctx.clip();

        const waterY = cmToY(l2);
        const rimY = tubeTop;
        const colCenter = (tubeLeft + tubeRight) / 2;

        // Standing acoustic wave inside air column (node at water meniscus, antinode at rim)
        ctx.save();
        ctx.strokeStyle = getCssVar("--accent-primary", "");
        ctx.globalAlpha = 0.85;
        ctx.lineWidth = 2;
        ctx.beginPath();
        const steps = 40;
        for (let i = 0; i <= steps; i++) {
          const frac = i / steps;
          const y = waterY - frac * (waterY - rimY);
          const amp = Math.sin((Math.PI / 2) * frac) * 18;
          const phase = Math.cos(2 * Math.PI * (freq / 200) * t);
          const x = colCenter + amp * phase;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
        ctx.restore();

        // Node/antinode markers
        ctx.save();
        ctx.fillStyle = getCssVar("--accent-amber", "");
        ctx.globalAlpha = 0.9;
        ctx.beginPath();
        ctx.arc(colCenter, waterY, 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(colCenter, rimY, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // Per-fault overlays
        if (missed) {
          ctx.save();
          ctx.strokeStyle = getCssVar("--accent-amber", "");
          ctx.globalAlpha = 0.9;
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          const l1Y = cmToY(l1);
          ctx.beginPath();
          ctx.ellipse(colCenter, l1Y, 26, 10, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
        if (touching) {
          ctx.save();
          ctx.fillStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.85;
          ctx.beginPath();
          ctx.arc(colCenter, rimY, 9, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
        if (invalid) {
          ctx.save();
          ctx.fillStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.25;
          ctx.fillRect(tubeLeft, tubeTop, tubeRight - tubeLeft, tubeBottom - tubeTop);
          ctx.restore();
        }

        ctx.restore();
        ctx.restore();
      }, { animate: true });

      const roCleanup = observeCanvasResize(canvas, () => {
        canvasLifecycle.resize?.();
      });
      canvasLifecycle.start();

      updateBench(api.getState());

      return {
        items: [],
        render(state) {
          updateBench(state);
          canvasLifecycle.render?.();
        },
        destroy() {
          listeners.forEach((fn) => fn());
          listeners.splice(0);
          try {
            if (typeof roCleanup === "function") roCleanup();
            else if (roCleanup && typeof roCleanup.disconnect === "function") roCleanup.disconnect();
          } catch { /* ignore */ }
          try { canvasLifecycle.destroy?.(); } catch { /* ignore */ }
        }
      };
    }
  });
}