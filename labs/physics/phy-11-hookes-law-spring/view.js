// Pure 2D SVG view for the Class 11 helical spring lab.
import { mountHelicalSpring } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";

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
    controls: [
      { key: "loadN", label: "Load F", unit: "N", min: 0, max: 10, step: 0.1, defaultValue: 2, digits: 1 },
      { key: "extensionCm", label: "Extension x", unit: "cm", min: 0, max: 20, step: 0.1, defaultValue: 4, digits: 1 },
      { key: "elasticLimitN", label: "Elastic limit", unit: "N", min: 5, max: 10, step: 0.1, defaultValue: 8, digits: 1 }
    ],
    toggles: [
      { key: "parallax", label: "Parallax viewing" },
      { key: "mirrorAligned", label: "Mirror aligned" }
    ],
    telemetry: [
      { key: "forceN", label: "Force F", unit: "N", digits: 1 },
      { key: "extensionCm", label: "Extension x", unit: "cm", digits: 1 },
      { key: "springConstantNPerCm", label: "Spring constant k", unit: "N/cm", digits: 3 }
    ],
    setup(host, initial) {
      const instrument = mountHelicalSpring(host, initial);
      return {
        items: [instrument],
        render(state) { instrument.render(state); }
      };
    }
  });
}
