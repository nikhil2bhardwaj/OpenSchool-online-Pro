// Pure 2D SVG view for the Class 11 friction on inclined plane lab.
import { mountFrictionBlockRamp } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";
import { getDpr } from "../../../core/canvas_utils.js";

export function primerDiagram() {
  return physicsPrimerDiagram("friction");
}

export function mount(container, api) {
  const dpr = getDpr();
  container.setAttribute("data-dpr", String(dpr));
  container.classList.add("instrument-bench");
  return mountPhysicsLab(container, api, {
    id: "phy-11-friction-inclined",
    title: "Friction on inclined plane",
    badge: "Mechanics Bench",
    equation: "f_max = μ_sN; W_parallel = mg sinθ",
    evaluate,
    controls: [
      { key: "massKg", label: "Mass m", unit: "kg", min: 0.5, max: 10, step: 0.1, defaultValue: 2, digits: 1 },
      { key: "angleDeg", label: "Incline angle θ", unit: "°", min: 0, max: 60, step: 1, defaultValue: 30, digits: 0 },
      { key: "coefficientStatic", label: "Coefficient μ_s", unit: "", min: 0.1, max: 1, step: 0.01, defaultValue: 0.4, digits: 2 },
      { key: "appliedForceN", label: "Applied force F", unit: "N", min: 0, max: 50, step: 0.1, defaultValue: 5, digits: 1 }
    ],
    toggles: [
      { key: "suddenJerk", label: "Sudden jerk" },
      { key: "springHorizontal", label: "Spring balance horizontal" }
    ],
    telemetry: [
      { key: "normalForceN", label: "Normal N", unit: "N", digits: 2 },
      { key: "limitingFrictionN", label: "Limiting friction f_max", unit: "N", digits: 2 },
      { key: "parallelWeightN", label: "Parallel weight", unit: "N", digits: 2 }
    ],
    setup(host, initial) {
      const instrument = mountFrictionBlockRamp(host, { ...initial, coefficient: initial.coefficientStatic });
      return {
        items: [instrument],
        render(state) {
          instrument.render({ ...state, coefficient: state.coefficientStatic });
        }
      };
    }
  });
}
