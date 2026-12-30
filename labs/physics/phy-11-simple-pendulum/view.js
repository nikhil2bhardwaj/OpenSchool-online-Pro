// Pure 2D SVG view for the Class 11 simple pendulum lab.
import { mountDigitalStopwatch, mountVernierCaliper } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";
import { prepareCanvasFrame, withCanvasLifecycle, observeCanvasResize } from "../../../core/canvas_utils.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const PIVOT_X = 400;
const PIVOT_Y = 96;
const PX_PER_CM = 3;
const RULER_X = 530;
const RULER_Y = 76;
const RULER_W = 96;
const RULER_H = 376;
const HANDLE_X = 648;
const LOUPE_CX = 820;
const LOUPE_CY = 160;
const LOUPE_R = 115;
const G_M_S2 = 9.8;

function getCssVar(name, fallback) {
  try {
    const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    return v || fallback || "";
  } catch {
    return fallback || "";
  }
}

function div(className) {
  const el = document.createElement("div");
  if (className) el.className = className;
  return el;
}

function svgNode(tag, attrs = {}, textContent) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    el.setAttribute(key, value === true ? "" : String(value));
  }
  if (textContent !== undefined) el.textContent = textContent;
  return el;
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function roundTo(value, decimals) {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export function primerDiagram() {
  return physicsPrimerDiagram("pendulum");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-simple-pendulum",
    title: "Simple pendulum and stopwatch",
    badge: "Oscillation Bench",
    equation: "T = 2π√(L/g); measure L to the bob centre",
    evaluate,
    hostTwoUp: true,
    controls: [
      { key: "stringLength", label: "String length", unit: "cm", min: 60, max: 100, step: 0.1, defaultValue: 80, digits: 1 },
      { key: "bobRadius", label: "Bob radius", unit: "cm", min: 1, max: 2, step: 0.1, defaultValue: 1.2, digits: 1 },
      { key: "amplitudeDeg", label: "Amplitude", unit: "°", min: 5, max: 20, step: 1, defaultValue: 10, digits: 0 },
      { key: "measuredTime20", label: "Time for 20 oscillations", unit: "s", min: 20, max: 60, step: 0.1, defaultValue: 36, digits: 1 },
      { key: "timingErrorS", label: "Timing error (reaction)", unit: "s", min: -0.5, max: 0.5, step: 0.1, defaultValue: 0, digits: 1 }
    ],
    toggles: [
      { key: "includeBobRadius", label: "Include bob radius in L" },
      { key: "conical", label: "Conical swing" }
    ],
    telemetry: [
      { key: "effectiveLengthCm", label: "Effective L", unit: "cm", digits: 1 },
      { key: "periodS", label: "Period T", unit: "s", digits: 3 },
      { key: "periodSquaredS2", label: "T²", unit: "s²", digits: 3 },
      { key: "gCmS2", label: "g", unit: "cm/s²", digits: 1 }
    ],
    setup(host, initial) {
      const listeners = [];
      const listen = (target, type, handler) => {
        target.addEventListener(type, handler);
        listeners.push(() => target.removeEventListener(type, handler));
      };

      // ---- Instrument bay: stopwatch + vernier caliper stacked in the side column ----
      const stopwatchHost = div("instrument-mount");
      const vernierHost = div("instrument-mount");
      const sideHost = div("instrument-mount");
      sideHost.style.display = "grid";
      sideHost.style.gap = "12px";
      sideHost.style.alignContent = "start";
      sideHost.append(stopwatchHost, vernierHost);

      // ---- Integrated 960x560 simple pendulum bench board ----
      const boardHost = div("instrument-mount");
      const boardWrap = div();
      boardWrap.style.position = "relative";
      boardWrap.style.width = "100%";
      boardWrap.style.aspectRatio = "960/560";

      const boardSvg = document.createElementNS(SVG_NS, "svg");
      boardSvg.setAttribute("viewBox", "0 0 960 560");
      boardSvg.setAttribute("preserveAspectRatio", "xMidYMid meet");
      boardSvg.setAttribute("class", "instrument-svg");
      boardSvg.setAttribute("role", "img");
      boardSvg.setAttribute("aria-label", "Simple pendulum 960 by 560 bench board");

      // wooden base
      boardSvg.append(
        svgNode("rect", {
          x: 40, y: 470, width: 900, height: 50, rx: 8,
          fill: "var(--inst-wood)", stroke: "var(--inst-bezel)", "stroke-width": 2
        })
      );

      // title & header equation
      boardSvg.append(
        svgNode("text", {
          x: 480, y: 32, fill: "var(--text-primary)", "font-size": 16,
          "font-weight": 650, "text-anchor": "middle"
        }, "SIMPLE PENDULUM BENCH"),
        svgNode("text", {
          x: 932, y: 32, fill: "var(--text-secondary)", "font-size": 11,
          "font-family": "var(--font-mono)", "text-anchor": "end"
        }, "T = 2π√(L/g)")
      );

      // retort stand: grounded base, vertical rod and horizontal boom
      boardSvg.append(
        svgNode("rect", {
          x: 48, y: 454, width: 100, height: 16, rx: 4,
          fill: "var(--inst-bezel)", stroke: "var(--inst-bezel-light)", "stroke-width": 1.5
        }),
        svgNode("line", {
          x1: 98, y1: 86, x2: 98, y2: 454,
          stroke: "var(--inst-bezel)", "stroke-width": 6, "stroke-linecap": "round"
        }),
        svgNode("line", {
          x1: 95, y1: 88, x2: 95, y2: 450,
          stroke: "var(--inst-bezel-light)", "stroke-width": 1.2, opacity: 0.6
        }),
        svgNode("rect", {
          x: 80, y: 78, width: 36, height: 20, rx: 4,
          fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 1.5
        }),
        svgNode("line", {
          x1: 98, y1: 88, x2: PIVOT_X, y2: 88,
          stroke: "var(--inst-bezel)", "stroke-width": 5, "stroke-linecap": "round"
        }),
        svgNode("line", {
          x1: 115, y1: 86, x2: PIVOT_X - 8, y2: 86,
          stroke: "var(--inst-bezel-light)", "stroke-width": 1.2, opacity: 0.55
        }),
        // pivot clamp
        svgNode("circle", {
          cx: PIVOT_X, cy: PIVOT_Y, r: 7,
          fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2
        }),
        svgNode("line", {
          x1: PIVOT_X, y1: 88, x2: PIVOT_X, y2: PIVOT_Y - 6,
          stroke: "var(--inst-bezel)", "stroke-width": 3
        })
      );

      // left telemetry readouts (kept left of the swing envelope)
      const readoutStyle = (y, size, fill, anchor) => ({
        x: 136, y, fill, "font-size": size, "font-family": "var(--font-mono)",
        "text-anchor": anchor || "start"
      });
      const lReadout = svgNode("text", readoutStyle(140, 14, "var(--accent-amber)"), "L = 81.2 cm");
      const tReadout = svgNode("text", readoutStyle(164, 14, "var(--accent-primary)"), "T = 1.800 s");
      const gReadout = svgNode("text", readoutStyle(188, 13, "var(--text-primary)"), "g = 9.89 m/s²");
      const t2Readout = svgNode("text", readoutStyle(212, 12, "var(--text-secondary)"), "T² = 3.24 s²");
      const expectReadout = svgNode("text", readoutStyle(236, 11, "var(--text-secondary)"), "T_exp(9.8) = 1.809 s");
      const secondReadout = svgNode("text", readoutStyle(260, 11, "var(--text-secondary)"), "2nd pendulum L = 99.3 cm");
      const timeReadout = svgNode("text", readoutStyle(284, 11, "var(--text-secondary)"), "20 osc time = 36.0 s");
      const corrReadout = svgNode("text", readoutStyle(312, 11, "var(--text-muted)"), "ΔT/T = 0.0% (small-angle SHM)");
      const ampReadout = svgNode("text", readoutStyle(336, 11, "var(--text-secondary)"), "Amplitude = 10° (limit 15°)");
      boardSvg.append(lReadout, tReadout, gReadout, t2Readout, expectReadout, secondReadout, timeReadout, corrReadout, ampReadout);

      // vertical centimetre ruler (cream instrument face)
      boardSvg.append(
        svgNode("text", {
          x: RULER_X + RULER_W / 2, y: 68, fill: "var(--text-secondary)", "font-size": 10,
          "font-family": "var(--font-mono)", "text-anchor": "middle"
        }, "L SCALE (cm)"),
        svgNode("rect", {
          x: RULER_X, y: RULER_Y, width: RULER_W, height: RULER_H, rx: 6,
          fill: "var(--inst-face)", stroke: "var(--inst-bezel)", "stroke-width": 2
        })
      );
      for (let cm = 0; cm <= 100; cm += 1) {
        const y = PIVOT_Y + cm * PX_PER_CM;
        const major = cm % 10 === 0;
        const half = cm % 5 === 0;
        const len = major ? 17 : half ? 11 : 6;
        boardSvg.append(svgNode("line", {
          x1: RULER_X + 8, y1: y, x2: RULER_X + 8 + len, y2: y,
          stroke: "var(--inst-ink)", "stroke-width": major ? 1.3 : half ? 0.9 : 0.6
        }));
        if (major) {
          boardSvg.append(svgNode("text", {
            x: RULER_X + 32, y: y + 3, fill: "var(--inst-ink)", "font-size": 9,
            "font-family": "var(--font-mono)", "text-anchor": "start"
          }, String(cm)));
        }
      }

      // reading pointer on the left edge of the ruler (moves with effective length)
      const indicatorMarker = svgNode("path", {
        d: "M 514 0 L 528 -6 L 528 6 Z",
        fill: "var(--accent-amber)", stroke: "var(--inst-bezel)", "stroke-width": 1
      });
      // omitted bob-radius bracket between measured L and physical bob centre
      const radiusGapBoard = svgNode("path", {
        d: "M 640 0 L 654 0 M 640 0 L 640 0 M 650 0 L 650 0",
        fill: "none", stroke: "var(--accent-fault)", "stroke-width": 1.6,
        "stroke-dasharray": "4 3"
      });
      boardSvg.append(indicatorMarker, radiusGapBoard);

      // height label near ruler bottom
      const physicalLabel = svgNode("text", {
        x: RULER_X + RULER_W / 2, y: 444, fill: "var(--text-secondary)", "font-size": 9,
        "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "pivot → bob centre");
      boardSvg.append(physicalLabel);

      // fault badge below wood base (y=542)
      const faultBadge = svgNode("text", {
        x: 480, y: 542, fill: "var(--accent-fault)", "font-size": 12,
        "font-weight": 700, "text-anchor": "middle"
      }, "");
      boardSvg.append(faultBadge);

      // interactive length clamp on the ruler (direct drag + keyboard)
      const handleG = svgNode("g", {
        "data-interactive-handle": "",
        transform: `translate(${HANDLE_X}, ${PIVOT_Y + 81.2 * PX_PER_CM})`,
        tabindex: "0",
        role: "slider",
        "aria-label": "Pendulum length clamp",
        "aria-valuemin": "60",
        "aria-valuemax": "100",
        "aria-valuenow": "80",
        "aria-valuetext": "80.0 cm string length"
      });
      handleG.style.cursor = "grab";
      handleG.append(
        svgNode("line", {
          x1: -24, y1: 0, x2: -13, y2: 0,
          stroke: "var(--accent-amber)", "stroke-width": 2.5
        }),
        svgNode("rect", {
          x: -13, y: -11, width: 26, height: 22, rx: 5,
          fill: "var(--inst-brass)", stroke: "var(--inst-bezel)", "stroke-width": 2
        }),
        svgNode("line", {
          x1: -4, y1: -6, x2: -4, y2: 6,
          stroke: "var(--accent-amber)", "stroke-width": 2
        }),
        svgNode("line", {
          x1: 4, y1: -6, x2: 4, y2: 6,
          stroke: "var(--accent-amber)", "stroke-width": 2
        })
      );
      boardSvg.append(handleG);

      // optical precision loupe (r=115) magnifying the cm scale around effective L
      const loupeG = svgNode("g", { "data-loupe": "true", "data-loupe-value": "" });
      const clipId = `pend-loupe-clip-${Math.random().toString(36).slice(2)}`;
      const defs = svgNode("defs");
      const clipPath = svgNode("clipPath", { id: clipId });
      clipPath.append(svgNode("circle", { cx: LOUPE_CX, cy: LOUPE_CY, r: LOUPE_R - 12 }));
      defs.append(clipPath);
      loupeG.append(defs);
      loupeG.append(svgNode("circle", {
        cx: LOUPE_CX, cy: LOUPE_CY, r: LOUPE_R,
        fill: "var(--inst-face)", stroke: "var(--inst-bezel-light)", "stroke-width": 3
      }));
      loupeG.append(svgNode("circle", {
        cx: LOUPE_CX, cy: LOUPE_CY, r: LOUPE_R - 6,
        fill: "none", stroke: "var(--inst-bezel)", "stroke-width": 1.2, opacity: 0.4
      }));
      const loupeScaleG = svgNode("g", { "clip-path": `url(#${clipId})` });
      loupeG.append(loupeScaleG);
      loupeG.append(svgNode("line", {
        x1: LOUPE_CX - 88, y1: LOUPE_CY, x2: LOUPE_CX + 88, y2: LOUPE_CY,
        stroke: "var(--accent-fault)", "stroke-width": 1
      }));
      loupeG.append(svgNode("text", {
        x: LOUPE_CX, y: LOUPE_CY - 82, fill: "var(--inst-ink)", "font-size": 9,
        "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "4× SCALE · CM"));
      const loupeReadout = svgNode("text", {
        x: LOUPE_CX, y: LOUPE_CY + 78, fill: "var(--inst-ink)", "font-size": 11,
        "font-family": "var(--font-mono)", "text-anchor": "middle"
      }, "L = 81.2 cm");
      loupeG.append(loupeReadout);
      boardSvg.append(loupeG);

      // canvas overlay (HiDPI, above the SVG bench)
      const canvas = document.createElement("canvas");
      canvas.style.position = "absolute";
      canvas.style.inset = "0";
      canvas.style.width = "100%";
      canvas.style.height = "100%";
      canvas.style.zIndex = "2";
      canvas.style.pointerEvents = "none";
      boardWrap.append(boardSvg, canvas);
      boardHost.append(boardWrap);

      host.append(boardHost, sideHost);

      // ---- shared instrument mounts ----
      const stopwatch = mountDigitalStopwatch(stopwatchHost, {
        timeS: initial.measuredTime20,
        running: false
      });
      const initialDiameter = (Number(initial.bobRadius) || 1.2) * 2;
      const initialMain = Math.floor(initialDiameter * 10 + 1e-6) / 10;
      const initialDiv = clamp(Math.round((initialDiameter - initialMain) / 0.002), 0, 49);
      const vernier = mountVernierCaliper(vernierHost, {
        mainScale: initialMain,
        vernierDivision: initialDiv,
        zeroError: 0,
        zeroCorrectionApplied: true
      });
      vernierHost.querySelectorAll("[data-loupe]").forEach((el) => el.removeAttribute("data-loupe"));

      // ---- state / interaction ----
      let currentStringLength = Number(initial.stringLength) || 80;
      let dragging = false;
      let lastSyncedTime20 = Number(initial.measuredTime20) || 36;
      let lastSyncedBobRadius = Number(initial.bobRadius) || 1.2;

      function clampString(cm) {
        const n = Number(cm);
        if (!Number.isFinite(n)) return 80;
        return roundTo(clamp(n, 60, 100), 1);
      }

      function setStringLength(cm) {
        currentStringLength = clampString(cm);
        api.dispatch({ type: "set", key: "stringLength", value: currentStringLength });
      }

      function rebuildLoupe(effectiveCm, bobRadiusCm, includeBobRadius) {
        loupeScaleG.replaceChildren();
        const pxPerCm = 12;
        const startCm = Math.floor(effectiveCm) - 6;
        const endCm = Math.ceil(effectiveCm) + 6;
        for (let cm = startCm; cm <= endCm; cm += 1) {
          if (cm < 0 || cm > 100) continue;
          const dy = (cm - effectiveCm) * pxPerCm;
          if (Math.abs(dy) > 70) continue;
          const y = LOUPE_CY + dy;
          const major = cm % 10 === 0;
          const half = cm % 5 === 0;
          const len = major ? 42 : half ? 30 : 18;
          loupeScaleG.append(svgNode("line", {
            x1: LOUPE_CX - 78, y1: y, x2: LOUPE_CX - 78 + len, y2: y,
            stroke: "var(--inst-ink)", "stroke-width": major ? 1.5 : half ? 1.0 : 0.7
          }));
          if (cm % 2 === 0 || cm === 100) {
            loupeScaleG.append(svgNode("text", {
              x: LOUPE_CX - 30, y: y + 3, fill: "var(--inst-ink)", "font-size": 9,
              "font-family": "var(--font-mono)", "text-anchor": "start"
            }, String(cm)));
          }
        }
        if (!includeBobRadius) {
          const y1 = LOUPE_CY;
          const y2 = LOUPE_CY + Math.min(60, bobRadiusCm * pxPerCm);
          const bx = LOUPE_CX + 54;
          loupeScaleG.append(svgNode("path", {
            d: `M ${bx - 7} ${y1} L ${bx + 7} ${y1} M ${bx} ${y1} L ${bx} ${y2} M ${bx - 7} ${y2} L ${bx + 7} ${y2}`,
            fill: "none", stroke: "var(--accent-fault)", "stroke-width": 1.6,
            "stroke-dasharray": "4 3"
          }));
          loupeScaleG.append(svgNode("text", {
            x: bx + 11, y: (y1 + y2) / 2 + 3, fill: "var(--accent-fault)", "font-size": 9,
            "font-family": "var(--font-mono)", "text-anchor": "start"
          }, "r"));
        }
      }

      function syncBoard(state, derived) {
        const d = derived || evaluate(state);
        const effectiveCm = Number(d.effectiveLengthCm) || 0;
        const stringCm = Number(state.stringLength) || 80;
        const bobRcm = Number(state.bobRadius) || 1.2;
        const includeBob = Boolean(state.includeBobRadius);
        const physicalCm = stringCm + bobRcm;

        lReadout.textContent = `L = ${effectiveCm.toFixed(1)} cm`;
        tReadout.textContent = `T = ${Number(d.periodS).toFixed(3)} s`;
        gReadout.textContent = `g = ${Number(d.gMPerS2).toFixed(2)} m/s²`;
        t2Readout.textContent = `T² = ${Number(d.periodSquaredS2).toFixed(3)} s²`;
        expectReadout.textContent = `T_exp(9.8) = ${Number(d.expectedPeriodS).toFixed(3)} s`;
        secondReadout.textContent = `2nd pendulum L = ${Number(d.secondsPendulumLengthCm).toFixed(1)} cm`;
        timeReadout.textContent = `20 osc time = ${Number(d.time20S).toFixed(1)} s`;
        const largeAmp = Number(d.finiteAmpCorrectionPct) > 0;
        if (largeAmp) {
          corrReadout.textContent = `ΔT/T = +${Number(d.finiteAmpCorrectionPct).toFixed(2)}% → corrected T = ${Number(d.correctedPeriodS).toFixed(3)} s`;
          corrReadout.setAttribute("fill", "var(--accent-fault)");
        } else {
          corrReadout.textContent = "ΔT/T = 0.0% (small-angle SHM)";
          corrReadout.setAttribute("fill", "var(--text-muted)");
        }
        ampReadout.textContent = `Amplitude = ${Number(state.amplitudeDeg).toFixed(0)}° (limit 15°)`;

        // ruler reading pointer and omitted-radius bracket
        const yEff = PIVOT_Y + effectiveCm * PX_PER_CM;
        const yPhys = PIVOT_Y + physicalCm * PX_PER_CM;
        indicatorMarker.setAttribute("d", `M 514 ${yEff.toFixed(1)} L 528 ${(yEff - 6).toFixed(1)} L 528 ${(yEff + 6).toFixed(1)} Z`);
        if (!includeBob) {
          radiusGapBoard.setAttribute("d", `M 638 ${yEff.toFixed(1)} L 654 ${yEff.toFixed(1)} M 648 ${yEff.toFixed(1)} L 648 ${yPhys.toFixed(1)} M 638 ${yPhys.toFixed(1)} L 654 ${yPhys.toFixed(1)}`);
        } else {
          radiusGapBoard.setAttribute("d", "");
        }

        // handle tracks physical bob-centre level and carries the live string length
        handleG.setAttribute("transform", `translate(${HANDLE_X}, ${yPhys.toFixed(1)})`);
        handleG.setAttribute("aria-valuenow", stringCm.toFixed(1));
        handleG.setAttribute("aria-valuetext", `${stringCm.toFixed(1)} cm string length`);

        // loupe
        rebuildLoupe(effectiveCm, bobRcm, includeBob);
        loupeReadout.textContent = `L = ${effectiveCm.toFixed(1)} cm`;
        loupeG.setAttribute("data-loupe-value", effectiveCm.toFixed(1));

        // fault badge
        const faults = Array.isArray(d.faults) ? d.faults : [];
        faultBadge.textContent = faults.length
          ? faults.map((f) => String(f.code || "").toUpperCase().replaceAll("_", " ")).join(" • ")
          : "";

        // stopwatch sync only when idle and the measured-time value changes
        const sw = stopwatch.getState();
        if (!sw.running && Math.abs(Number(d.time20S) - lastSyncedTime20) > 1e-6) {
          stopwatch.render({ timeS: Number(d.time20S) });
          lastSyncedTime20 = Number(d.time20S);
        }
        // vernier reads bob diameter = 2r (cm) when the bob radius changes
        if (Math.abs(bobRcm - lastSyncedBobRadius) > 1e-9) {
          const diameter = bobRcm * 2;
          const mainScale = Math.floor(diameter * 10 + 1e-6) / 10;
          const division = clamp(Math.round((diameter - mainScale) / 0.002), 0, 49);
          vernier.render({ mainScale, vernierDivision: division });
          lastSyncedBobRadius = bobRcm;
        }
      }

      // ---- pointer + keyboard interaction on the length clamp ----
      function onPointerDown(e) {
        dragging = true;
        handleG.style.cursor = "grabbing";
        const target = e.currentTarget || handleG;
        try { target.setPointerCapture(e.pointerId); } catch (_) {}
        if (typeof e.preventDefault === "function") e.preventDefault();
      }
      function onPointerMove(e) {
        if (!dragging) return;
        const rect = boardSvg.getBoundingClientRect();
        const heightPx = rect.height || 560;
        const svgY = ((Number(e.clientY) || 0) - (rect.top || 0)) * (560 / heightPx);
        const stateNow = api.getState() || initial;
        const bobR = Number(stateNow.bobRadius) || 1.2;
        const nextString = (svgY - PIVOT_Y) / PX_PER_CM - bobR;
        setStringLength(nextString);
        const nextState = api.getState() || initial;
        syncBoard(nextState, evaluate(nextState));
      }
      function onPointerUp(e) {
        dragging = false;
        handleG.style.cursor = "grab";
        const target = e.currentTarget || handleG;
        try { target.releasePointerCapture(e.pointerId); } catch (_) {}
      }
      listen(handleG, "pointerdown", onPointerDown);
      listen(handleG, "pointermove", onPointerMove);
      listen(handleG, "pointerup", onPointerUp);
      listen(handleG, "pointercancel", onPointerUp);

      const keyHandler = (e) => {
        let delta = 0;
        if (e.key === "ArrowRight" || e.key === "ArrowUp") delta = e.shiftKey ? 1 : 0.1;
        else if (e.key === "ArrowLeft" || e.key === "ArrowDown") delta = e.shiftKey ? -1 : -0.1;
        if (delta !== 0) {
          if (typeof e.preventDefault === "function") e.preventDefault();
          const stateNow = api.getState() || initial;
          setStringLength((Number(stateNow.stringLength) || currentStringLength) + delta);
          const nextState = api.getState() || initial;
          syncBoard(nextState, evaluate(nextState));
          api.playSound("click");
        }
      };
      listen(handleG, "keydown", keyHandler);

      // Couple a completed stopwatch timing back to the measured t20 control.
      listen(stopwatchHost, "click", () => {
        const sw = stopwatch.getState();
        if (!sw.running && Number.isFinite(sw.timeS) && sw.timeS >= 20 && sw.timeS <= 60) {
          const rounded = roundTo(sw.timeS, 1);
          if (Math.abs(rounded - lastSyncedTime20) > 1e-6) {
            api.dispatch({ type: "set", key: "measuredTime20", value: rounded });
          }
        }
      });

      // ---- HiDPI Canvas 2D oscillation animation ----
      const canvasLifecycle = withCanvasLifecycle(canvas, (cvs, cssW, cssH, elapsed) => {
        const surface = prepareCanvasFrame(cvs, cssW, cssH);
        const { ctx } = surface;
        const scale = Math.min(cssW / 960, cssH / 560);
        const ox = (cssW - 960 * scale) / 2;
        const oy = (cssH - 560 * scale) / 2;
        ctx.save();
        ctx.translate(ox, oy);
        ctx.scale(scale, scale);
        ctx.beginPath();
        ctx.rect(0, 0, 960, 470);
        ctx.clip();

        const st = api.getState() || initial;
        const stringCm = Number(st.stringLength) || 80;
        const bobRcm = Number(st.bobRadius) || 1.2;
        const physicalCm = stringCm + bobRcm;
        const Lpx = physicalCm * PX_PER_CM;
        const ampRad = ((Number(st.amplitudeDeg) || 10) * Math.PI) / 180;
        const Lm = physicalCm / 100;
        const periodS = 2 * Math.PI * Math.sqrt(Lm / G_M_S2);
        const omega = periodS > 0 ? (2 * Math.PI) / periodS : 1;
        const t = (elapsed || 0) / 1000;
        const phase = omega * t;
        const conical = Boolean(st.conical);
        const largeAmp = (Number(st.amplitudeDeg) || 0) > 15;
        const includeBob = Boolean(st.includeBobRadius);
        const bobPx = Math.max(9, bobRcm * 10);

        // swing envelope arc / conical orbit guide
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.strokeStyle = getCssVar(largeAmp ? "--accent-fault" : "--border-strong", "");
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        if (conical) {
          const rx = Lpx * Math.sin(ampRad);
          const ry = Math.max(6, rx * 0.28);
          const cy = PIVOT_Y + Lpx * Math.cos(ampRad);
          for (let i = 0; i <= 48; i += 1) {
            const ang = (i / 48) * Math.PI * 2;
            const px = PIVOT_X + Math.cos(ang) * rx;
            const py = cy + Math.sin(ang) * ry;
            if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
          }
        } else {
          ctx.arc(PIVOT_X, PIVOT_Y, Lpx, Math.PI / 2 - ampRad, Math.PI / 2 + ampRad);
        }
        ctx.stroke();
        ctx.restore();

        // large-amplitude warning cone (finite-amplitude non-SHM cue)
        if (largeAmp) {
          ctx.save();
          ctx.globalAlpha = 0.55;
          ctx.strokeStyle = getCssVar("--accent-fault", "");
          ctx.lineWidth = 1.2;
          for (const sign of [-1, 1]) {
            const ex = PIVOT_X + sign * Lpx * Math.sin(ampRad);
            const ey = PIVOT_Y + Lpx * Math.cos(ampRad);
            ctx.beginPath();
            ctx.moveTo(PIVOT_X, PIVOT_Y);
            ctx.lineTo(ex, ey);
            ctx.stroke();
          }
          ctx.restore();
        }

        // live bob position: planar SHM or conical swirl
        let bobX;
        let bobY;
        if (conical) {
          const rx = Lpx * Math.sin(ampRad);
          const ry = Math.max(6, rx * 0.28);
          const cy = PIVOT_Y + Lpx * Math.cos(ampRad);
          bobX = PIVOT_X + Math.cos(phase) * rx;
          bobY = cy + Math.sin(phase) * ry;
        } else {
          const ang = ampRad * Math.cos(phase);
          bobX = PIVOT_X + Lpx * Math.sin(ang);
          bobY = PIVOT_Y + Lpx * Math.cos(ang);
        }

        // string
        ctx.save();
        ctx.strokeStyle = getCssVar("--text-secondary", "");
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(PIVOT_X, PIVOT_Y);
        ctx.lineTo(bobX, bobY);
        ctx.stroke();
        ctx.restore();

        // bob
        ctx.save();
        ctx.fillStyle = getCssVar("--inst-brass", "");
        ctx.beginPath();
        ctx.arc(bobX, bobY, bobPx, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = getCssVar("--inst-bezel", "");
        ctx.stroke();
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = getCssVar("--inst-face", "");
        ctx.beginPath();
        ctx.arc(bobX - bobPx * 0.3, bobY - bobPx * 0.3, Math.max(2, bobPx * 0.22), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

        // omitted bob-radius fault cue (dashed ring + radial tick)
        if (!includeBob) {
          ctx.save();
          ctx.strokeStyle = getCssVar("--accent-fault", "");
          ctx.lineWidth = 1.6;
          ctx.globalAlpha = 0.9;
          ctx.beginPath();
          ctx.arc(bobX, bobY, bobPx + 5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(bobX, bobY);
          ctx.lineTo(bobX, bobY + bobPx + 5);
          ctx.stroke();
          ctx.restore();
        }

        ctx.restore();
      }, { animate: true });

      const resizeCanvasFn = () => {
        const rect = boardWrap.getBoundingClientRect();
        if (rect.width > 0 && rect.height > 0) canvasLifecycle.resize();
      };
      const roDisconnect = observeCanvasResize(canvas, () => resizeCanvasFn());
      canvasLifecycle.resize();
      canvasLifecycle.start();

      syncBoard(initial, evaluate(initial));

      const renderSetup = (state, derived) => {
        const st = state || api.getState() || initial;
        syncBoard(st, derived || evaluate(st));
      };

      return {
        items: [stopwatch, vernier],
        hostTwoUp: true,
        render: renderSetup,
        destroy() {
          try { canvasLifecycle.destroy(); } catch (_) {}
          try { roDisconnect(); } catch (_) {}
          for (const cleanup of listeners.splice(0)) { try { cleanup(); } catch (_) {} }
        }
      };
    }
  });
}
