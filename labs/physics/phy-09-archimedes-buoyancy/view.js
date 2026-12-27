// Pure 2D SVG view for the Class 9 Archimedes buoyancy lab.
import { mountArchimedesRig } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";
import { getDpr } from "../../../core/canvas_utils.js";

export function primerDiagram() {
  return physicsPrimerDiagram("buoyancy");
}

const controls = [
  { key: "weightAirN", label: "Weight in air W_air", unit: "N", min: 0, max: 20, step: 0.1, defaultValue: 10, digits: 1 },
  { key: "weightWaterN", label: "Weight in water W_water", unit: "N", min: 0, max: 20, step: 0.1, defaultValue: 6, digits: 1 },
  { key: "liquidDensityKgM3", label: "Liquid density", unit: "kg/m³", min: 800, max: 1300, step: 10, defaultValue: 1000, digits: 0 }
];
const toggles = [
  { key: "touchingBottom", label: "Solid touching bottom" },
  { key: "spoutNotPrimed", label: "Overflow spout not primed" }
];

export function mount(container, api) {
  const dpr = getDpr();
  container.setAttribute("data-dpr", String(dpr));
  container.classList.add("instrument-bench");
  return mountPhysicsLab(container, api, {
    id: "phy-09-archimedes-buoyancy",
    title: "Archimedes buoyancy",
    badge: "Fluid Bench",
    equation: "F_b = W_air − W_water",
    evaluate,
    controls,
    toggles,
    telemetry: [
      { key: "buoyantForceN", label: "Buoyant force F_b", unit: "N", digits: 2 },
      { key: "displacedVolumeCm3", label: "Displaced volume", unit: "cm³", digits: 1 },
      { key: "relativeDensity", label: "Relative density RD", digits: 3 }
    ],
    setup(host, initial) {
      const instrument = mountArchimedesRig(host, initial);
      return {
        items: [instrument],
        render(state) { instrument.render(state); }
      };
    }
  });
}
