// Pure 2D SVG view for the Class 9 sound reflection lab.
import { mountSoundReflectionRig } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";
import { getDpr } from "../../../core/canvas_utils.js";

export function primerDiagram() {
  return physicsPrimerDiagram("soundReflection");
}

export function mount(container, api) {
  const dpr = getDpr();
  container.setAttribute("data-dpr", String(dpr));
  container.classList.add("instrument-bench");
  return mountPhysicsLab(container, api, {
    id: "phy-09-sound-reflection",
    title: "Reflection of sound",
    badge: "Wave Bench",
    equation: "angle of incidence = angle of reflection",
    evaluate,
    controls: [
      { key: "angleIncidenceDeg", label: "Angle of incidence i", unit: "°", min: 0, max: 90, step: 1, defaultValue: 45, digits: 0 },
      { key: "angleReflectionDeg", label: "Angle of reflection r", unit: "°", min: 0, max: 90, step: 1, defaultValue: 45, digits: 0 }
    ],
    toggles: [
      { key: "bafflePresent", label: "Baffle present" },
      { key: "directLeakage", label: "Direct leakage" }
    ],
    telemetry: [
      { key: "angleIncidenceDeg", label: "Incidence i", unit: "°", digits: 1 },
      { key: "angleReflectionDeg", label: "Reflection r", unit: "°", digits: 1 },
      { key: "angleDifferenceDeg", label: "Difference Δ", unit: "°", digits: 1 }
    ],
    setup(host, initial) {
      const instrument = mountSoundReflectionRig(host, initial);
      return {
        items: [instrument],
        render(state) { instrument.render(state); }
      };
    }
  });
}
