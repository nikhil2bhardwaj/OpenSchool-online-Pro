// Pure 2D SVG + HiDPI Canvas view for the Class 11 spherometer lab.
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
  return physicsPrimerDiagram("spherometer");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-spherometer",
    title: "Spherometer and radius of curvature",
    badge: "Measurement Bench",
    equation: "R = l²/(6h) + h/2; LC = 0.01 mm",
    evaluate,
    controls: [
      { key: "legSpacing", label: "Leg spacing l", unit: "mm", min: 20, max: 80, step: 1, defaultValue: 50, digits: 0 },
      { key: "height", label: "Sagitta h", unit: "mm", min: 0.1, max: 10, step: 0.1, defaultValue: 5, digits: 1 }
    ],
    toggles: [
      { key: "baseLevel", label: "Base level on sphere" },
      { key: "backlash", label: "Screw backlash present" },
      { key: "backlashCompensated", label: "Backlash compensated" }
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
        "aria-label": "Spherometer 960 by 560 bench board"
      });

      // Wood base
      boardSvg.append(svgEl("rect", {
        x: "40", y: "470", width: "880", height: "45", rx: "8",
        fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      }));

      // Titles
      boardSvg.append(svgEl("text", {
        x: "350", y: "32",
        fill: "var(--text-primary)", "font-size": "16", "font-weight": "650", "text-anchor": "middle"
      }, "SPHEROMETER MEASUREMENT BENCH"));
      boardSvg.append(svgEl("text", {
        x: "350", y: "52",
        fill: "var(--text-secondary)", "font-size": "11", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "R = l²/(6h) + h/2  •  p = 1.0 mm, N = 100, LC = 0.01 mm"));

      // Spherical glass cap resting cleanly on wood base (y = 470)
      const glassFill = svgEl("path", {
        d: "M 220 470 Q 430 330 640 470 Z",
        fill: "var(--inst-glass-fill)", stroke: "var(--inst-glass-stroke)", "stroke-width": "2"
      });
      boardSvg.append(glassFill);

      // Stand supports anchoring glass cap flat to wood base
      const leftPedestal = svgEl("rect", {
        x: "208", y: "458", width: "24", height: "14", rx: "3",
        fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": "1"
      });
      const rightPedestal = svgEl("rect", {
        x: "628", y: "458", width: "24", height: "14", rx: "3",
        fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": "1"
      });
      boardSvg.append(leftPedestal, rightPedestal);

      // Spherometer tripod frame (translates slightly on uneven base)
      const rigG = svgEl("g", {});
      boardSvg.append(rigG);

      // Three tripod legs connecting frame arm (y=318) down to spherical cap
      const legLeft = svgEl("line", { stroke: "var(--inst-brass)", "stroke-width": "5", "stroke-linecap": "round" });
      const legRight = svgEl("line", { stroke: "var(--inst-brass)", "stroke-width": "5", "stroke-linecap": "round" });
      const legMid = svgEl("line", { stroke: "var(--inst-bezel-light)", "stroke-width": "3.5", "stroke-linecap": "round", "stroke-dasharray": "4 2" });
      const frameBar = svgEl("rect", {
        x: "330", y: "306", width: "200", height: "16", rx: "6",
        fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": "2"
      });
      rigG.append(legMid, legLeft, legRight, frameBar);

      // Vertical pitch-scale pillar (cream face so dark ticks & numerals are crisp)
      rigG.append(svgEl("rect", {
        x: "458", y: "120", width: "36", height: "194", rx: "4",
        fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      }));
      for (let i = 0; i <= 10; i++) {
        const y = 304 - i * 17.5;
        const major = i % 2 === 0;
        rigG.append(svgEl("line", {
          x1: "458", y1: y.toFixed(1), x2: major ? "474" : "467", y2: y.toFixed(1),
          stroke: "var(--inst-ink)", "stroke-width": major ? "1.5" : "0.9"
        }));
        if (major) {
          rigG.append(svgEl("text", {
            x: "478", y: (y + 3).toFixed(1),
            fill: "var(--inst-ink)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "start"
          }, String(i)));
        }
      }

      // Central threaded screw shaft
      const screwShaft = svgEl("rect", {
        x: "422", y: "110", width: "16", height: "285", rx: "3",
        fill: "var(--inst-bezel-light)", stroke: "var(--inst-bezel)", "stroke-width": "1.5"
      });
      rigG.append(screwShaft);

      // Screw tip pointer
      const screwTip = svgEl("polygon", {
        points: "424,395 436,395 430,410",
        fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": "1"
      });
      rigG.append(screwTip);

      // Leg spacing bracket below cap
      const bracketLine = svgEl("line", {
        stroke: "var(--accent-primary)", "stroke-width": "1.5", "stroke-dasharray": "4 3"
      });
      const bracketText = svgEl("text", {
        fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "l = 50 mm");
      boardSvg.append(bracketLine, bracketText);

      // Sagitta h bracket
      const sagLine = svgEl("line", {
        stroke: "var(--accent-amber)", "stroke-width": "1.8"
      });
      const sagText = svgEl("text", {
        fill: "var(--accent-amber)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "end"
      }, "h = 5.0 mm");
      boardSvg.append(sagLine, sagText);

      // Top-view equilateral triangle leg-impression inset (left side, well clear of loupe)
      const insetG = svgEl("g", {});
      insetG.append(svgEl("rect", {
        x: "56", y: "92", width: "148", height: "166", rx: "10",
        fill: "var(--bg-panel)", stroke: "var(--border-subtle)", "stroke-width": "1.5"
      }));
      insetG.append(svgEl("text", {
        x: "130", y: "112",
        fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "middle"
      }, "LEG IMPRESSION"));
      const insetPoly = svgEl("polygon", {
        fill: "none", stroke: "var(--inst-brass)", "stroke-width": "2"
      });
      const insetDots = [0, 1, 2].map(() => svgEl("circle", { r: "4", fill: "var(--accent-primary)", stroke: "var(--inst-bezel)", "stroke-width": "1" }));
      const insetVertLabels = ["A", "B", "C"].map((ch) => svgEl("text", {
        fill: "var(--text-primary)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, ch));
      const insetSideText = svgEl("text", {
        x: "130", y: "234",
        fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "side l = 50 mm");
      const insetAreaText = svgEl("text", {
        x: "130", y: "248",
        fill: "var(--text-muted)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "");
      insetG.append(insetPoly, ...insetDots, ...insetVertLabels, insetSideText, insetAreaText);
      boardSvg.append(insetG);

      // Circular brass disc (translates vertically with height h)
      const discG = svgEl("g", {});
      discG.append(svgEl("rect", {
        x: "366", y: "-12", width: "128", height: "24", rx: "6",
        fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      }));
      for (let i = -5; i <= 5; i++) {
        discG.append(svgEl("line", {
          x1: String(430 + i * 10), y1: "-10",
          x2: String(430 + i * 10), y2: i % 5 === 0 ? "8" : "2",
          stroke: "var(--inst-ink)", "stroke-width": i % 5 === 0 ? "1.4" : "0.9"
        }));
      }
      discG.append(svgEl("rect", {
        x: "418", y: "-28", width: "24", height: "16", rx: "4",
        fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": "1.5"
      }));
      rigG.append(discG);

      // Interactive handle on central disc / knob
      const handleG = svgEl("g", {
        "data-interactive-handle": "",
        tabindex: "0",
        role: "slider",
        "aria-label": "Adjust sagitta h",
        "aria-valuemin": "0.1",
        "aria-valuemax": "10",
        "aria-valuenow": String(initial.height ?? 5),
        "aria-valuetext": `${Number(initial.height ?? 5).toFixed(1)} mm`
      });
      handleG.style.cursor = "grab";
      handleG.append(svgEl("rect", {
        x: "-15", y: "-13", width: "30", height: "26", rx: "6",
        fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": "2"
      }));
      handleG.append(svgEl("text", {
        x: "0", y: "4",
        fill: "var(--inst-ink)", "font-size": "10", "font-family": "var(--font-mono)", "font-weight": "700", "text-anchor": "middle"
      }, "h"));
      rigG.append(handleG);

      // Telemetry text (left of loupe rim 705)
      const infoLabel = svgEl("text", {
        x: "58", y: "396",
        fill: "var(--text-secondary)", "font-size": "11", "font-family": "var(--font-mono)", "text-anchor": "start"
      }, "");
      const radiusLabel = svgEl("text", {
        x: "58", y: "416",
        fill: "var(--text-primary)", "font-size": "11", "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "start"
      }, "");
      const scaleLabel = svgEl("text", {
        x: "58", y: "436",
        fill: "var(--text-muted)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "start"
      }, "");
      boardSvg.append(infoLabel, radiusLabel, scaleLabel);

      // Fault badge below wood base (y = 542)
      const faultBadge = svgEl("text", {
        x: "480", y: "542",
        fill: "var(--accent-fault)", "font-size": "12", "font-weight": "700", "text-anchor": "middle"
      }, "");
      boardSvg.append(faultBadge);

      // Optical precision loupe (r = 115, cx = 820, cy = 200 -> left rim at 705)
      const loupeR = 115;
      const loupeCx = 820;
      const loupeCy = 200;
      const clipId = `sph-loupe-clip-${Math.random().toString(36).slice(2)}`;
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

      // Horizontal datum hairline stops cleanly before centered CSR numerals (loupeCx + 22)
      const hairline = svgEl("line", {
        x1: String(loupeCx - loupeR + 8), y1: String(loupeCy),
        x2: String(loupeCx + 16), y2: String(loupeCy),
        stroke: "var(--accent-fault)", "stroke-width": "1.2"
      });
      loupeG.append(hairline);
      loupeG.append(svgEl("text", {
        x: String(loupeCx), y: String(loupeCy - loupeR - 8),
        fill: "var(--text-secondary)", "font-size": "10", "font-family": "var(--font-mono)", "font-weight": "600", "text-anchor": "middle"
      }, "CIRCULAR SCALE LOUPE"));
      const loupeReadout = svgEl("text", {
        x: String(loupeCx), y: String(loupeCy + loupeR - 20),
        fill: "var(--inst-ink)", "font-size": "10", "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "");
      loupeG.append(loupeReadout);
      boardSvg.append(loupeG);

      // HiDPI Canvas 2D overlay (z-index: 2, pointer-events: none)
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

      let currentHeight = Number(initial.height ?? 5);
      let currentLegSpacing = Number(initial.legSpacing ?? 50);
      let dragging = false;

      function clampHeight(v) {
        const n = Number(v);
        const safe = Number.isFinite(n) ? Math.max(0.1, Math.min(10, n)) : 5;
        return Math.round(safe * 10) / 10;
      }

      function setHeight(next) {
        const h = clampHeight(next);
        currentHeight = h;
        api.dispatch({ type: "set", key: "height", value: h });
      }

      function updateBench(state) {
        const derived = evaluate(state);
        const hMm = derived.heightMm;
        const lMm = derived.legSpacingMm;
        currentHeight = hMm;
        currentLegSpacing = lMm;

        // Telemetry labels
        infoLabel.textContent = `l = ${lMm.toFixed(0)} mm  •  h = ${hMm.toFixed(2)} mm`;
        radiusLabel.textContent = `R = ${derived.radiusMm.toFixed(2)} mm`;
        const psr = Math.floor(derived.pitchScaleMm ?? hMm);
        const csr = derived.circularDivision ?? 0;
        scaleLabel.textContent = `PSR = ${psr} mm  •  CSR = ${csr} div  •  Δ = ${derived.legTriangleAreaMm2.toFixed(1)} mm²`;

        // Fault badge
        const faults = derived.faults || [];
        faultBadge.textContent = faults.length
          ? faults.map((f) => f.code.toUpperCase().replaceAll("_", " ")).join(" • ")
          : "";

        // Tilt rig subtly on uneven base fault
        const tiltDeg = faults.some((f) => f.code === "uneven_leg_base_plane") ? 6 : 0;
        rigG.setAttribute("transform", tiltDeg ? `rotate(${tiltDeg} 430 350)` : "rotate(0 430 350)");

        // Tripod legs match legSpacing l
        const halfSpan = Math.max(40, Math.min(110, lMm * 1.45));
        const legLeftX = 430 - halfSpan;
        const legRightX = 430 + halfSpan;
        const frameLeft = legLeftX - 18;
        const frameWidth = halfSpan * 2 + 36;
        frameBar.setAttribute("x", String(frameLeft));
        frameBar.setAttribute("width", String(frameWidth));
        legLeft.setAttribute("x1", String(legLeftX));
        legLeft.setAttribute("y1", "322");
        legLeft.setAttribute("x2", String(legLeftX));
        legLeft.setAttribute("y2", "448");
        legRight.setAttribute("x1", String(legRightX));
        legRight.setAttribute("y1", "322");
        legRight.setAttribute("x2", String(legRightX));
        legRight.setAttribute("y2", "448");
        legMid.setAttribute("x1", "430");
        legMid.setAttribute("y1", "322");
        legMid.setAttribute("x2", "430");
        legMid.setAttribute("y2", "418");

        // Glass dome arc curvature subtly reflects h
        const apexY = Math.max(350, Math.min(435, 430 - hMm * 6.5));
        glassFill.setAttribute("d", `M 220 470 Q 430 ${apexY.toFixed(1)} 640 470 Z`);

        // Leg spacing bracket
        bracketLine.setAttribute("x1", String(legLeftX));
        bracketLine.setAttribute("y1", "462");
        bracketLine.setAttribute("x2", String(legRightX));
        bracketLine.setAttribute("y2", "462");
        bracketText.setAttribute("x", "430");
        bracketText.setAttribute("y", "494");
        bracketText.textContent = `l = ${lMm.toFixed(0)} mm`;

        // Disc & screw vertical position in lockstep with h (0.1..10 -> discY 304..129)
        const discY = 304 - ((hMm - 0.1) / 9.9) * 175;
        discG.setAttribute("transform", `translate(0 ${discY.toFixed(1)})`);
        const tipY = Math.min(416, discY + 128);
        screwShaft.setAttribute("y", String((discY - 26).toFixed(1)));
        screwShaft.setAttribute("height", String(Math.max(60, tipY - (discY - 26) - 12).toFixed(1)));
        screwTip.setAttribute("points", `424,${(tipY - 12).toFixed(1)} 436,${(tipY - 12).toFixed(1)} 430,${tipY.toFixed(1)}`);

        // Sagitta bracket beside screw
        sagLine.setAttribute("x1", "356");
        sagLine.setAttribute("y1", String((apexY + 25).toFixed(1)));
        sagLine.setAttribute("x2", "356");
        sagLine.setAttribute("y2", String((discY + 12).toFixed(1)));
        sagText.setAttribute("x", "348");
        sagText.setAttribute("y", String(((apexY + 25 + discY + 12) / 2 + 4).toFixed(1)));
        sagText.textContent = `h = ${hMm.toFixed(1)} mm`;

        // Interactive handle moves in lockstep with circular disc
        handleG.setAttribute("transform", `translate(430 ${discY.toFixed(1)})`);
        handleG.setAttribute("aria-valuenow", String(hMm));
        handleG.setAttribute("aria-valuetext", `${hMm.toFixed(1)} mm`);

        // Top-view equilateral triangle leg-impression inset
        const insetCx = 130;
        const insetCy = 176;
        const insetSide = Math.max(36, Math.min(92, lMm * 1.1));
        const insetR = insetSide / Math.sqrt(3);
        const pts = [];
        for (let i = 0; i < 3; i++) {
          const ang = ((i * 120 - 90) * Math.PI) / 180;
          const px = insetCx + insetR * Math.cos(ang);
          const py = insetCy + insetR * Math.sin(ang);
          pts.push(`${px.toFixed(1)},${py.toFixed(1)}`);
          insetDots[i].setAttribute("cx", px.toFixed(1));
          insetDots[i].setAttribute("cy", py.toFixed(1));
          insetVertLabels[i].setAttribute("x", px.toFixed(1));
          insetVertLabels[i].setAttribute("y", (py + (i === 0 ? -9 : 16)).toFixed(1));
        }
        insetPoly.setAttribute("points", pts.join(" "));
        insetSideText.textContent = `side l = ${lMm.toFixed(0)} mm`;
        insetAreaText.textContent = `area = ${derived.legTriangleAreaMm2.toFixed(0)} mm²`;

        // Magnified circular-scale loupe (0..99, LC = 0.01 mm)
        loupeScaleG.replaceChildren();
        for (let k = -5; k <= 5; k++) {
          const idx = ((csr + k) % 100 + 100) % 100;
          const y = loupeCy - k * 12;
          if (y < loupeCy - loupeR + 14 || y > loupeCy + loupeR - 28) continue;
          const isCenter = k === 0;
          const tickHalf = isCenter ? 16 : 9;
          loupeScaleG.append(svgEl("line", {
            x1: String(loupeCx - tickHalf), y1: String(y),
            x2: String(loupeCx + tickHalf), y2: String(y),
            stroke: "var(--inst-ink)", "stroke-width": isCenter ? "1.6" : "0.8"
          }));
          if (isCenter || k % 2 === 0) {
            loupeScaleG.append(svgEl("text", {
              x: String(loupeCx + 22), y: String(y + 3),
              fill: "var(--inst-ink)", "font-size": "9", "font-family": "var(--font-mono)", "text-anchor": "start"
            }, String(idx)));
          }
        }
        loupeReadout.textContent = `h=${hMm.toFixed(2)} · PSR=${psr} · CSR=${csr}`;
        loupeG.setAttribute("data-loupe-value", derived.radiusMm.toFixed(2));
      }

      // Pointer drag handlers with dragging guard & e.currentTarget capture/release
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
        const frac = (304 - svgY) / 175;
        setHeight(0.1 + frac * 9.9);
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
          setHeight(currentHeight + delta);
          updateBench(api.getState());
          api.playSound?.("click");
        }
      }
      listen(handleG, "keydown", onKeyDown);

      // HiDPI Canvas animation loop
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
        const hMm = derived.heightMm;
        const discY = 304 - ((hMm - 0.1) / 9.9) * 175;
        const tipY = Math.min(416, discY + 128);
        const apexY = Math.max(350, Math.min(435, 430 - hMm * 6.5));

        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, 960, 520);
        ctx.clip();

        // Subtle curved wavefront shimmer along spherical glass cap
        ctx.save();
        ctx.strokeStyle = getCssVar("--inst-glass-stroke", "");
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(224, 468);
        ctx.quadraticCurveTo(430, apexY + Math.sin(t * 2.5) * 4, 636, 468);
        ctx.stroke();
        ctx.restore();

        // Animated screw-tip contact shimmer ring
        ctx.save();
        ctx.strokeStyle = getCssVar("--accent-primary", "");
        ctx.globalAlpha = 0.45 + 0.2 * Math.sin(t * 4);
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        const ringR = 10 + Math.sin(t * 3) * 3;
        ctx.moveTo(430 + ringR, tipY);
        ctx.lineTo(430 + ringR * 0.5, tipY + ringR * 0.3);
        ctx.arc(430, tipY, ringR, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();

        // Fault: uneven_leg_base_plane tilt cue
        if (derived.faults.some((f) => f.code === "uneven_leg_base_plane")) {
          ctx.save();
          ctx.strokeStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.9;
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
          ctx.beginPath();
          ctx.moveTo(300, 316);
          ctx.lineTo(560, 344);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = getCssVar("--accent-fault", "");
          ctx.globalAlpha = 0.2;
          ctx.fillRect(320, 306, 220, 26);
          ctx.restore();
        }

        // Fault: backlash_screw_play amber reverse-play arrow
        if (derived.faults.some((f) => f.code === "backlash_screw_play")) {
          ctx.save();
          ctx.strokeStyle = getCssVar("--accent-amber", "");
          ctx.globalAlpha = 0.9;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(392, discY - 34);
          ctx.lineTo(468, discY - 34);
          ctx.lineTo(458, discY - 42);
          ctx.moveTo(468, discY - 34);
          ctx.lineTo(458, discY - 26);
          ctx.moveTo(392, discY - 34);
          ctx.lineTo(402, discY - 42);
          ctx.moveTo(392, discY - 34);
          ctx.lineTo(402, discY - 26);
          ctx.stroke();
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
