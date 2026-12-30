// Pure 2D SVG + HiDPI Canvas view for the Class 9 sound reflection lab.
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
  return physicsPrimerDiagram("soundReflection");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-09-sound-reflection",
    title: "Reflection of sound",
    badge: "Wave Bench",
    equation: "angle of incidence = angle of reflection",
    evaluate,
    controls: [
      { key: "angleIncidenceDeg", label: "Angle of incidence i", unit: "\u00b0", min: 0, max: 90, step: 1, defaultValue: 45, digits: 0 },
      { key: "angleReflectionDeg", label: "Angle of reflection r", unit: "\u00b0", min: 0, max: 90, step: 1, defaultValue: 45, digits: 0 }
    ],
    toggles: [
      { key: "bafflePresent", label: "Baffle present" },
      { key: "directLeakage", label: "Direct leakage" }
    ],
    telemetry: [
      { key: "angleIncidenceDeg", label: "Incidence i", unit: "\u00b0", digits: 1 },
      { key: "angleReflectionDeg", label: "Reflection r", unit: "\u00b0", digits: 1 },
      { key: "angleDifferenceDeg", label: "Difference \u0394", unit: "\u00b0", digits: 1 },
      { key: "intensityPct", label: "Loudness", unit: "%", digits: 1 }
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
        "aria-label": "Sound reflection 960 by 560 bench board"
      });

      // Wood base
      boardSvg.append(svgEl("rect", {
        x: "40", y: "470", width: "880", height: "45", rx: "8",
        fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      }));

      boardSvg.append(svgEl("text", {
        x: "300", y: "32",
        fill: "var(--text-primary)", "font-size": "16", "font-weight": "650", "text-anchor": "middle"
      }, "SOUND REFLECTION BENCH"));
      boardSvg.append(svgEl("text", {
        x: "300", y: "52",
        fill: "var(--text-secondary)", "font-size": "11", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "i = r  \u2022  baffle blocks direct sound  \u2022  normal = dashed line"));

      // Reflecting board (horizontal) grounded onto wood base (y=470) with stand legs
      for (const sx of [140, 568]) {
        boardSvg.append(svgEl("rect", {
          x: String(sx), y: "270", width: "12", height: "200", rx: "2",
          fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": "1.2"
        }));
      }
      boardSvg.append(svgEl("rect", {
        x: "100", y: "250", width: "520", height: "20", rx: "4",
        fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": "2"
      }));
      boardSvg.append(svgEl("text", {
        x: "200", y: "286",
        fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "start"
      }, "Reflecting board"));

      // Incidence point marker
      boardSvg.append(svgEl("circle", {
        cx: "360", cy: "260", r: "5",
        fill: "var(--accent-primary)", stroke: "var(--inst-bezel)", "stroke-width": "1"
      }));

      // Source tube group (extends upward, rotates -i)
      const sourceG = svgEl("g", { "data-source-tube": "" });
      sourceG.append(svgEl("rect", {
        x: "-7", y: "-170", width: "14", height: "170", rx: "6",
        fill: "var(--inst-copper)", stroke: "var(--inst-bezel)", "stroke-width": "1.5"
      }));
      sourceG.append(svgEl("text", {
        x: "-14", y: "-90",
        fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "end"
      }, "Source tube"));
      boardSvg.append(sourceG);

      // Detector tube group (extends upward, rotates r) + interactive handle
      const detectorG = svgEl("g", { "data-detector-tube": "" });
      detectorG.append(svgEl("rect", {
        x: "-7", y: "-170", width: "14", height: "170", rx: "6",
        fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": "1.5"
      }));
      detectorG.append(svgEl("text", {
        x: "14", y: "-90",
        fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "start"
      }, "Detector tube"));
      const handleG = svgEl("g", {
        "data-interactive-handle": "",
        tabindex: "0",
        role: "slider",
        "aria-label": "Adjust angle of reflection",
        "aria-valuemin": "0",
        "aria-valuemax": "90",
        "aria-valuenow": String(initial.angleReflectionDeg ?? 45),
        "aria-valuetext": `${Number(initial.angleReflectionDeg ?? 45).toFixed(0)} deg`
      });
      handleG.style.cursor = "grab";
      handleG.append(svgEl("rect", {
        x: "6", y: "-185", width: "30", height: "26", rx: "6",
        fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      }));
      handleG.append(svgEl("text", {
        x: "21", y: "-169",
        fill: "var(--inst-ink)", "font-size": "10", "font-family": "var(--font-mono)", "font-weight": "700", "text-anchor": "middle"
      }, "r"));
      detectorG.append(handleG);
      boardSvg.append(detectorG);

      // Baffle (vertical screen along normal, between tubes)
      const baffleG = svgEl("g", { "data-baffle": "" });
      baffleG.append(svgEl("rect", {
        x: "354", y: "80", width: "12", height: "160", rx: "3",
        fill: "var(--inst-bezel-light)", stroke: "var(--inst-bezel)", "stroke-width": "1.5"
      }));
      baffleG.append(svgEl("text", {
        x: "360", y: "72",
        fill: "var(--text-secondary)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "Baffle"));
      boardSvg.append(baffleG);

      // Normal (vertical dashed) upward from reflecting board surface, rendered above baffle
      boardSvg.append(svgEl("line", {
        x1: "360", y1: "80", x2: "360", y2: "250",
        stroke: "var(--accent-amber)", "stroke-width": "1.6", "stroke-dasharray": "8 4 2 4"
      }));
      boardSvg.append(svgEl("text", {
        x: "368", y: "92",
        fill: "var(--accent-amber)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "start"
      }, "Normal"));

      // Telemetry left of loupe rim (705)
      const iLabel = svgEl("text", { x: "58", y: "380", fill: "var(--text-primary)", "font-size": "12", "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "start" }, "");
      const rLabel = svgEl("text", { x: "58", y: "400", fill: "var(--text-primary)", "font-size": "12", "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "start" }, "");
      const dLabel = svgEl("text", { x: "58", y: "420", fill: "var(--text-secondary)", "font-size": "11", "font-family": "var(--font-mono)", "text-anchor": "start" }, "");
      const lLabel = svgEl("text", { x: "58", y: "440", fill: "var(--accent-primary)", "font-size": "11", "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "start" }, "");
      boardSvg.append(iLabel, rLabel, dLabel, lLabel);

      // Loudness bar gauge
      const barBg = svgEl("rect", { x: "58", y: "452", width: "160", height: "10", rx: "4", fill: "var(--bg-panel-elevated)", stroke: "var(--border-subtle)", "stroke-width": "1" });
      const barFill = svgEl("rect", { x: "58", y: "452", width: "0", height: "10", rx: "4", fill: "var(--accent-primary)" });
      boardSvg.append(barBg, barFill);
      boardSvg.append(svgEl("text", { x: "224", y: "460", fill: "var(--text-muted)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "start" }, "Loudness"));

      // Fault badge below wood base (y = 542)
      const faultBadge = svgEl("text", {
        x: "480", y: "542",
        fill: "var(--accent-fault)", "font-size": "12", "font-weight": "700", "text-anchor": "middle"
      }, "");
      boardSvg.append(faultBadge);

      // Optical precision loupe (r = 115, cx = 820, cy = 200)
      const loupeR = 115;
      const loupeCx = 820;
      const loupeCy = 200;
      const clipId = `sr-loupe-clip-${Math.random().toString(36).slice(2)}`;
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

      // Protractor arc ticks 0..90 around loupe center (radius 90)
      for (let a = 0; a <= 90; a += 5) {
        const rad = (a * Math.PI) / 180;
        const x1 = loupeCx + (loupeR - 26) * Math.cos(rad);
        const y1 = loupeCy - (loupeR - 26) * Math.sin(rad);
        const x2 = loupeCx + (loupeR - 16) * Math.cos(rad);
        const y2 = loupeCy - (loupeR - 16) * Math.sin(rad);
        loupeScaleG.append(svgEl("line", {
          x1: x1.toFixed(1), y1: y1.toFixed(1), x2: x2.toFixed(1), y2: y2.toFixed(1),
          stroke: "var(--inst-ink)", "stroke-width": a % 10 === 0 ? "1.4" : "0.8"
        }));
        if (a % 10 === 0) {
          const xt = loupeCx + (loupeR - 34) * Math.cos(rad);
          const yt = loupeCy - (loupeR - 34) * Math.sin(rad);
          loupeScaleG.append(svgEl("text", {
            x: xt.toFixed(1), y: (yt + 3).toFixed(1),
            fill: "var(--inst-ink)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "middle"
          }, String(a)));
        }
      }
      // Red hairline for r (stops before protractor numeral ring at r-34)
      const hairline = svgEl("line", {
        x1: String(loupeCx), y1: String(loupeCy),
        x2: String(loupeCx + loupeR - 46), y2: String(loupeCy),
        stroke: "var(--accent-fault)", "stroke-width": "1.4"
      });
      loupeG.append(hairline);
      loupeG.append(svgEl("text", {
        x: String(loupeCx), y: String(loupeCy - loupeR - 8),
        fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "middle"
      }, "PROTRACTOR LOUPE"));
      const loupeReadout = svgEl("text", {
        x: String(loupeCx),
        fill: "var(--inst-ink)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "");
      const loupeLine1 = svgEl("tspan", {
        x: String(loupeCx), y: String(loupeCy + loupeR - 36),
        "text-anchor": "middle"
      }, "");
      const loupeLine2 = svgEl("tspan", {
        x: String(loupeCx), y: String(loupeCy + loupeR - 22),
        "text-anchor": "middle", "font-size": "9"
      }, "");
      loupeReadout.append(loupeLine1, loupeLine2);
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

      let dragging = false;
      let currentI = Number(initial.angleIncidenceDeg ?? 45);
      let currentR = Number(initial.angleReflectionDeg ?? 45);

      function clampAngle(v) {
        const n = Number(v);
        const safe = Number.isFinite(n) ? Math.max(0, Math.min(90, n)) : 45;
        return Math.round(safe);
      }

      function setReflection(next) {
        const r = clampAngle(next);
        currentR = r;
        api.dispatch({ type: "set", key: "angleReflectionDeg", value: r });
      }

      function updateBench(state) {
        const derived = evaluate(state);
        const i = derived.angleIncidenceDeg;
        const r = derived.angleReflectionDeg;
        currentI = i;
        currentR = r;

        // Rotate tubes
        const iRad = (i * Math.PI) / 180;
        const rRad = (r * Math.PI) / 180;
        sourceG.setAttribute("transform", `translate(360 260) rotate(${-i})`);
        detectorG.setAttribute("transform", `translate(360 260) rotate(${r})`);

        // Baffle visibility
        baffleG.setAttribute("opacity", derived.bafflePresent ? "1" : "0.25");

        // Telemetry
        iLabel.textContent = `i = ${i.toFixed(0)}\u00b0`;
        rLabel.textContent = `r = ${r.toFixed(0)}\u00b0`;
        dLabel.textContent = `\u0394 = ${derived.angleDifferenceDeg.toFixed(0)}\u00b0`;
        lLabel.textContent = `Loudness = ${derived.intensityPct.toFixed(0)}%`;
        barFill.setAttribute("width", String(Math.max(0, Math.min(160, derived.intensityPct * 1.6))));

        // Fault badge
        const faults = derived.faults || [];
        faultBadge.textContent = faults.length
          ? faults.map((f) => f.code.toUpperCase().replaceAll("_", " ")).join(" \u2022 ")
          : "";

        // Loupe hairline rotates to r (stops cleanly inside numeral ring)
        const hr = (r * Math.PI) / 180;
        hairline.setAttribute("x2", String(loupeCx + (loupeR - 46) * Math.cos(hr)));
        hairline.setAttribute("y2", String(loupeCy - (loupeR - 46) * Math.sin(hr)));
        loupeLine1.textContent = `r = ${r.toFixed(0)}\u00b0 \u00b7 \u0394 = ${derived.angleDifferenceDeg.toFixed(0)}\u00b0`;
        loupeLine2.textContent = `Signal ${derived.intensityPct.toFixed(0)}%`;
        loupeG.setAttribute("data-loupe-value", derived.intensityPct.toFixed(0));

        // Handle ARIA
        handleG.setAttribute("aria-valuenow", String(r));
        handleG.setAttribute("aria-valuetext", `${r.toFixed(0)} deg`);
        handleG.setAttribute("transform", `translate(0 0)`);
      }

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
        const svgY = (e.clientY - rect.top) * (560 / (rect.height || 560));
        // map vertical position to angle 0..90
        const frac = 1 - (svgY - 100) / 360;
        setReflection(frac * 90);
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
          setReflection(currentR + delta);
          updateBench(api.getState());
          api.playSound?.("click");
        }
      }
      listen(handleG, "keydown", onKeyDown);

      // Canvas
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
        const i = derived.angleIncidenceDeg;
        const r = derived.angleReflectionDeg;
        const intensity = derived.intensityPct / 100;

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, 960, 560);
        ctx.clip();

        // Incoming wave pulses (teal) along source tube
        ctx.save();
        ctx.translate(360, 260);
        ctx.rotate((-i * Math.PI) / 180);
        ctx.strokeStyle = getCssVar("--accent-primary", "");
        ctx.globalAlpha = 0.7;
        ctx.lineWidth = 2;
        for (let k = 0; k < 4; k++) {
          const y = -40 - k * 35 - (t * 40) % 35;
          ctx.beginPath();
          ctx.moveTo(-10, y);
          ctx.lineTo(10, y);
          ctx.stroke();
        }
        ctx.restore();

        // Reflected wave pulses (amber) along detector tube, amplitude scales with intensity
        ctx.save();
        ctx.translate(360, 260);
        ctx.rotate((r * Math.PI) / 180);
        ctx.strokeStyle = getCssVar("--accent-amber", "");
        ctx.globalAlpha = 0.3 + 0.6 * intensity;
        ctx.lineWidth = 2;
        for (let k = 0; k < 4; k++) {
          const y = -40 - k * 35 - (t * 40) % 35;
          ctx.beginPath();
          ctx.moveTo(-10, y);
          ctx.lineTo(10, y);
          ctx.stroke();
        }
        ctx.restore();

        // Leakage path if fault
        if (derived.faults.some((f) => f.code === "direct_sound_leakage_without_baffle")) {
          ctx.save();
          ctx.strokeStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.85;
          ctx.lineWidth = 2;
          ctx.setLineDash([6, 4]);
          ctx.beginPath();
          ctx.moveTo(280, 180);
          ctx.quadraticCurveTo(360, 120, 440, 180);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.15;
          ctx.fillRect(330, 150, 60, 60);
          ctx.restore();
        }

        // Mismatch cue
        if (derived.faults.some((f) => f.code === "off_reflection_angle_weak_signal")) {
          ctx.save();
          ctx.strokeStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.6;
          ctx.lineWidth = 1.5;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(360, 260, 60, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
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