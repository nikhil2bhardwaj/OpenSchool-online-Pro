// Pure 2D SVG view for the Class 11 spherometer lab.
import { mountSpherometer } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";

export function primerDiagram() {
  return physicsPrimerDiagram("spherometer");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-spherometer",
    title: "Spherometer and radius of curvature",
    badge: "Measurement Bench",
    equation: "R = l²/(6h) + h/2",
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
      const instrument = mountSpherometer(host, { ...initial, unevenBase: !initial.baseLevel });
      return {
        items: [instrument],
        render(state) {
          instrument.render({ legSpacing: state.legSpacing, height: state.height, unevenBase: !state.baseLevel, backlash: state.backlash, backlashCompensated: state.backlashCompensated });
        }
      };
    }
  });
}
