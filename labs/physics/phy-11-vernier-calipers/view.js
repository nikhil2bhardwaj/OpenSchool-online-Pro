// Pure 2D SVG + HiDPI Canvas view for the Class 11 vernier calipers lab.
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
  return physicsPrimerDiagram("vernier");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-vernier-calipers",
    title: "Vernier calipers and beaker volume",
    badge: "Measurement Bench",
    equation: "d = MSR + VSR × LC − ZE; V = π(d/2)²h",
    evaluate,
    controls: [
      { key: "mainScale", label: "Main scale MSR", unit: "cm", min: 0, max: 10, step: 0.1, defaultValue: 2.5, digits: 1 },
      { key: "vernierDivision", label: "Vernier division VSR", unit: "div", min: 0, max: 49, step: 1, defaultValue: 18, digits: 0 },
      { key: "zeroError", label: "Zero error ZE", unit: "cm", min: -0.1, max: 0.1, step: 0.01, defaultValue: 0, digits: 2 },
      { key: "beakerHeight", label: "Beaker depth h", unit: "cm", min: 5, max: 15, step: 0.1, defaultValue: 8, digits: 1 }
    ],
    toggles: [
      { key: "zeroCorrectionApplied", label: "Apply zero-error correction" },
      { key: "parallaxView", label: "View at an angle (parallax)" },
      { key: "eyeAligned", label: "Eye perpendicular to scale" }
    ],
    telemetry: [
      { key: "observedReadingCm", label: "Observed diameter", unit: "cm", digits: 3 },
      { key: "correctedDiameterCm", label: "Corrected d", unit: "cm", digits: 3 },
      { key: "volumeCm3", label: "Volume V", unit: "cm³", digits: 2 },
      { key: "zeroErrorCm", label: "Zero error", unit: "cm", digits: 3 }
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
        "aria-label": "Vernier Calipers 960 by 560 bench board"
      });

      // Wood base
      boardSvg.append(svgEl("rect", {
        x: "40", y: "470", width: "880", height: "45", rx: "8",
        fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      }));

      // Title
      boardSvg.append(svgEl("text", {
        x: "480", y: "32",
        fill: "var(--text-primary)", "font-size": "16", "font-weight": "650", "text-anchor": "middle"
      }, "VERNIER CALIPERS MEASUREMENT BENCH"));
      boardSvg.append(svgEl("text", {
        x: "480", y: "52",
        fill: "var(--text-secondary)", "font-size": "11", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "d = MSR + VSR × LC − ZE  •  LC = 0.002 cm  •  V = π(d/2)²h"));

      // Subtle support pillars grounding the fixed jaw (x=74) and right beam (x=620) to wood base (y=470)
      boardSvg.append(svgEl("rect", {
        x: "74", y: "268", width: "12", height: "202", rx: "2",
        fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": "1.2"
      }));
      boardSvg.append(svgEl("rect", {
        x: "620", y: "240", width: "12", height: "230", rx: "2",
        fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": "1.2"
      }));

      // Fixed main scale strip (cream face, 0..10 cm at 56 px/cm -> right edge 676, clear of loupe rim 705)
      const mainStrip = svgEl("rect", {
        x: "100", y: "180", width: "576", height: "60", rx: "6",
        fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      });
      boardSvg.append(mainStrip);

      // Fixed jaw (left) with support pillars grounding to wood base
      boardSvg.append(svgEl("rect", {
        x: "60", y: "150", width: "40", height: "120", rx: "4",
        fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": "2"
      }));
      // Left support pillar: from top of wood base (y=515) up to bottom of fixed jaw (y=270)
      boardSvg.append(svgEl("rect", {
        x: "55", y: "270", width: "10", height: "245", rx: "2",
        fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": "1"
      }));
      // Right support pillar
      boardSvg.append(svgEl("rect", {
        x: "90", y: "270", width: "10", height: "245", rx: "2",
        fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": "1"
      }));
      // jaw tip
      boardSvg.append(svgEl("rect", {
        x: "90", y: "205", width: "10", height: "30", rx: "2",
        fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": "1"
      }));

      // Main scale ticks & numerals (0..10 cm, 0.1 cm divisions, 5.6 px/mm)
      const mainTicksG = svgEl("g", {});
      for (let i = 0; i <= 100; i++) {
        const x = 100 + i * 5.6;
        const major = i % 10 === 0;
        const half = i % 5 === 0;
        mainTicksG.append(svgEl("line", {
          x1: x.toFixed(1), y1: "180",
          x2: x.toFixed(1), y2: major ? "210" : (half ? "195" : "190"),
          stroke: "var(--inst-ink)", "stroke-width": major ? "1.5" : (half ? "1.0" : "0.7")
        }));
        if (major) {
          mainTicksG.append(svgEl("text", {
            x: x.toFixed(1), y: "232",
            fill: "var(--inst-ink)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle"
          }, String(i / 10)));
        }
      }
      boardSvg.append(mainTicksG);

      // Movable vernier jaw group (translates with observed reading)
      const movableG = svgEl("g", {});
      // vernier strip (tall enough for ticks y=240..268 and numerals cleanly below at y=285)
      movableG.append(svgEl("rect", {
        x: "0", y: "240", width: "274.4", height: "54", rx: "4",
        fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      }));
      // vernier ticks (0..49)
      const vernierTicksG = svgEl("g", {});
      for (let i = 0; i <= 49; i++) {
        const x = i * (49 * 6 / 49); // not used; recompute below
      }
      // We'll generate ticks dynamically in update; placeholder group
      const vernierTickGroup = svgEl("g", {});
      movableG.append(vernierTickGroup);
      // jaw block
      movableG.append(svgEl("rect", {
        x: "-40", y: "245", width: "40", height: "85", rx: "4",
        fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": "2"
      }));
      boardSvg.append(movableG);

      // Interactive handle on movable jaw
      const handleG = svgEl("g", {
        "data-interactive-handle": "",
        tabindex: "0",
        role: "slider",
        "aria-label": "Adjust main scale reading",
        "aria-valuemin": "0",
        "aria-valuemax": "10",
        "aria-valuenow": String(initial.mainScale ?? 2.5),
        "aria-valuetext": `${Number(initial.mainScale ?? 2.5).toFixed(1)} cm`
      });
      handleG.style.cursor = "grab";
      handleG.append(svgEl("rect", {
        x: "-14", y: "-14", width: "28", height: "28", rx: "6",
        fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      }));
      handleG.append(svgEl("text", {
        x: "0", y: "4",
        fill: "var(--inst-ink)", "font-size": "10", "font-family": "var(--font-mono)", "font-weight": "700", "text-anchor": "middle"
      }, "MS"));
      movableG.append(handleG);

      // Beaker on wood base (right side)
      const beakerG = svgEl("g", {});
      boardSvg.append(beakerG);

      // Telemetry labels (placed cleanly right of fixed-jaw pillar & below sliding jaw/"MS" handle)
      const infoLabel = svgEl("text", {
        x: "112", y: "388",
        fill: "var(--text-secondary)", "font-size": "11", "font-family": "var(--font-mono)", "text-anchor": "start"
      }, "");
      const dLabel = svgEl("text", {
        x: "112", y: "410",
        fill: "var(--text-primary)", "font-size": "11", "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "start"
      }, "");
      const vLabel = svgEl("text", {
        x: "112", y: "432",
        fill: "var(--text-muted)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "start"
      }, "");
      boardSvg.append(infoLabel, dLabel, vLabel);

      // Fault badge below wood base (y=542)
      const faultBadge = svgEl("text", {
        x: "480", y: "542",
        fill: "var(--accent-fault)", "font-size": "12", "font-weight": "700", "text-anchor": "middle"
      }, "");
      boardSvg.append(faultBadge);

      // Optical precision loupe (r=115, cx=820, cy=200)
      const loupeR = 115;
      const loupeCx = 820;
      const loupeCy = 200;
      const clipId = `vc-loupe-clip-${Math.random().toString(36).slice(2)}`;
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
      // vertical red crosshair (vernier coincidence)
      const crosshair = svgEl("line", {
        x1: String(loupeCx), y1: String(loupeCy - loupeR + 12),
        x2: String(loupeCx), y2: String(loupeCy + loupeR - 42),
        stroke: "var(--accent-fault)", "stroke-width": "1.3"
      });
      loupeG.append(crosshair);
      loupeG.append(svgEl("text", {
        x: String(loupeCx), y: String(loupeCy - loupeR - 8),
        fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "middle"
      }, "VERNIER COINCIDENCE LOUPE"));
      const loupeReadout = svgEl("text", {
        x: String(loupeCx), y: String(loupeCy + loupeR - 18),
        fill: "var(--inst-ink)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "");
      loupeG.append(loupeReadout);
      boardSvg.append(loupeG);

      // HiDPI Canvas overlay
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

      let currentMainScale = Number(initial.mainScale ?? 2.5);
      let dragging = false;

      function clampMain(v) {
        const n = Number(v);
        const safe = Number.isFinite(n) ? Math.max(0, Math.min(10, n)) : 0;
        return Math.round(safe * 10) / 10;
      }

      function setMainScale(next) {
        const m = clampMain(next);
        currentMainScale = m;
        api.dispatch({ type: "set", key: "mainScale", value: m });
      }

      function updateBench(state) {
        const derived = evaluate(state);
        currentMainScale = derived.msrCm;
        const observed = derived.observedReadingCm;
        const jawX = 100 + observed * 56;

        // movable group translate
        movableG.setAttribute("transform", `translate(${jawX.toFixed(1)} 0)`);

        // vernier ticks inside movable strip (0..49 VSD at 5.6 px/div, numerals cleanly below at y=285)
        vernierTickGroup.replaceChildren();
        for (let i = 0; i <= 49; i++) {
          const x = i * 5.6;
          const major = i % 5 === 0;
          vernierTickGroup.append(svgEl("line", {
            x1: x.toFixed(1), y1: "240",
            x2: x.toFixed(1), y2: major ? "268" : "255",
            stroke: "var(--inst-ink)", "stroke-width": major ? "1.4" : "0.8"
          }));
          if (major) {
            vernierTickGroup.append(svgEl("text", {
              x: x.toFixed(1), y: "285",
              fill: "var(--inst-ink)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "middle"
            }, String(i)));
          }
        }
        // match vernier strip width to 49 * 5.6 = 274.4
        const strip = movableG.querySelector("rect");
        if (strip) {
          strip.setAttribute("width", "274.4");
          strip.setAttribute("x", "0");
        }

        // handle transform within movable group: place at strip center-ish
        handleG.setAttribute("transform", `translate(-20 287)`);
        handleG.setAttribute("aria-valuenow", String(derived.msrCm));
        handleG.setAttribute("aria-valuetext", `${derived.msrCm.toFixed(1)} cm`);

        // beaker
        beakerG.replaceChildren();
        const dCm = derived.correctedDiameterCm > 0 ? derived.correctedDiameterCm : 2.5;
        const hCm = derived.beakerHeightCm;
        const pxPerCm = 8;
        const beakerW = Math.max(40, dCm * pxPerCm);
        const beakerH = Math.max(40, hCm * pxPerCm);
        const bx = 880 - beakerW / 2;
        const by = 470 - beakerH;
        beakerG.append(svgEl("rect", {
          x: String(bx), y: String(by), width: String(beakerW), height: String(beakerH), rx: "6",
          fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": "2"
        }));
        beakerG.append(svgEl("ellipse", {
          cx: String(880), cy: String(by), rx: String(beakerW / 2), ry: "8",
          fill: "none", stroke: "var(--inst-glass-stroke)", "stroke-width": "1.5"
        }));
        beakerG.append(svgEl("text", {
          x: "880", y: String(by - 10),
          fill: "var(--text-muted)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "middle"
        }, `d=${dCm.toFixed(2)}cm h=${hCm.toFixed(1)}cm`));

        // Telemetry labels
        infoLabel.textContent = `MSR=${derived.msrCm.toFixed(1)}  VSR=${derived.vsrDiv}  obs=${derived.observedReadingCm.toFixed(3)} cm`;
        dLabel.textContent = `Corrected d = ${derived.correctedDiameterCm.toFixed(3)} cm`;
        vLabel.textContent = `Volume V = ${derived.volumeCm3.toFixed(2)} cm³`;

        // Fault badge
        const faults = derived.faults || [];
        faultBadge.textContent = faults.length
          ? faults.map((f) => f.code.toUpperCase().replaceAll("_", " ")).join(" • ")
          : "";

        // Loupe magnified coincidence
        loupeScaleG.replaceChildren();
        // seam line
        loupeScaleG.append(svgEl("line", {
          x1: String(loupeCx - 52), y1: String(loupeCy),
          x2: String(loupeCx + 52), y2: String(loupeCy),
          stroke: "var(--inst-bezel)", "stroke-width": "1"
        }));
        // main-scale ticks above seam (drop down to seam)
        for (let k = -4; k <= 4; k++) {
          const x = loupeCx + k * 12;
          const coincident = k === 0;
          loupeScaleG.append(svgEl("line", {
            x1: String(x), y1: String(loupeCy - 32),
            x2: String(x), y2: String(loupeCy),
            stroke: coincident ? "var(--accent-fault)" : "var(--inst-ink)",
            "stroke-width": coincident ? "2" : "1.2"
          }));
        }
        // vernier ticks below seam (rise up to seam)
        for (let i = 0; i <= 8; i++) {
          const x = loupeCx + (i - 4) * 10;
          const coincident = i === 4;
          loupeScaleG.append(svgEl("line", {
            x1: String(x), y1: String(loupeCy),
            x2: String(x), y2: String(loupeCy + 22),
            stroke: coincident ? "var(--accent-fault)" : "var(--inst-brass)",
            "stroke-width": coincident ? "2" : "1.0"
          }));
        }
        // 2-line readout centered inside bottom circle
        loupeReadout.setAttribute("y", String(loupeCy + loupeR - 36));
        while (loupeReadout.firstChild) loupeReadout.removeChild(loupeReadout.firstChild);
        const t1 = svgEl("tspan", { x: String(loupeCx), dy: "0" }, `MSR ${derived.msrCm.toFixed(1)} · VSR ${derived.vsrDiv}`);
        const t2 = svgEl("tspan", { x: String(loupeCx), dy: "14" }, `d ${derived.correctedDiameterCm.toFixed(3)} · V ${derived.volumeCm3.toFixed(2)}`);
        loupeReadout.append(t1, t2);
        loupeG.setAttribute("data-loupe-value", derived.correctedDiameterCm.toFixed(3));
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
        const svgX = (e.clientX - rect.left) * (960 / (rect.width || 960));
        const observed = (svgX - 100) / 56;
        const msr = Math.max(0, Math.min(10, observed));
        setMainScale(msr);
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
        if (e.key === "ArrowRight" || e.key === "ArrowUp") delta = 0.1;
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") delta = -0.1;
        if (delta !== 0) {
          e.preventDefault?.();
          setMainScale(currentMainScale + delta);
          updateBench(api.getState());
          api.playSound?.("click");
        }
      }
      listen(handleG, "keydown", onKeyDown);

      // HiDPI Canvas animation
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

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, 960, 560);
        ctx.clip();

        // jaw contact shimmer
        const jawX = 100 + derived.observedReadingCm * 56;
        ctx.save();
        ctx.strokeStyle = getCssVar("--accent-primary", "");
        ctx.globalAlpha = 0.4 + 0.2 * Math.sin(t * 4);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(jawX - 4, 210);
        ctx.lineTo(jawX + 4, 210);
        ctx.stroke();
        ctx.restore();

        // liquid sheen in beaker (clipped to beaker interior)
        const _dCm = derived.correctedDiameterCm > 0 ? derived.correctedDiameterCm : 2.5;
        const _hCm = derived.beakerHeightCm;
        const _pxPerCm = 8;
        const _beakerW = Math.max(40, _dCm * _pxPerCm);
        const _beakerH = Math.max(40, _hCm * _pxPerCm);
        const _bx = 880 - _beakerW / 2;
        const _by = 470 - _beakerH;
        ctx.save();
        ctx.beginPath();
        ctx.rect(_bx, _by, _beakerW, _beakerH);
        ctx.clip();
        ctx.save();
        ctx.strokeStyle = getCssVar("--inst-glass-stroke", "");
        ctx.globalAlpha = 0.25;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(850, 440 + Math.sin(t * 2) * 3);
        ctx.quadraticCurveTo(880, 430 + Math.sin(t * 2.5) * 4, 910, 440 + Math.sin(t * 2) * 3);
        ctx.stroke();
        ctx.restore();
        ctx.restore();

        // Fault overlays
        const faults = derived.faults || [];
        if (faults.some((f) => f.code === "parallax_reading_offset")) {
          ctx.save();
          ctx.strokeStyle = getCssVar("--accent-amber", "");
          ctx.globalAlpha = 0.9;
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(60, 150);
          ctx.lineTo(200, 230);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.restore();
        }
        if (faults.some((f) => f.code === "uncorrected_positive_zero_error" || f.code === "uncorrected_negative_zero_error")) {
          ctx.save();
          ctx.strokeStyle = getCssVar("--accent-amber", "");
          ctx.globalAlpha = 0.9;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(120, 120);
          ctx.lineTo(200, 120);
          ctx.lineTo(190, 112);
          ctx.moveTo(200, 120);
          ctx.lineTo(190, 128);
          ctx.stroke();
          ctx.restore();
        }
        if (faults.some((f) => f.code === "invalid_corrected_diameter")) {
          ctx.save();
          ctx.fillStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.25;
          ctx.fillRect(760, 400, 240, 80);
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
