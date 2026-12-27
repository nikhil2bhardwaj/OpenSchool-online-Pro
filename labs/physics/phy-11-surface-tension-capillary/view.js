// Pure 2D SVG view for the Class 11 surface tension capillary lab.
import { mountCapillaryTubeRig } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";

export function primerDiagram() {
  return physicsPrimerDiagram("capillary");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-surface-tension-capillary",
    title: "Capillary rise and surface tension",
    badge: "Fluid Bench",
    equation: "T = r(h + r/3)ρg / (2 cosθ)",
    evaluate,
    controls: [
      { key: "capillaryRadiusMm", label: "Capillary radius r", unit: "mm", min: 0.5, max: 2, step: 0.1, defaultValue: 1, digits: 1 },
      { key: "capillaryRiseCm", label: "Capillary rise h", unit: "cm", min: 1, max: 10, step: 0.1, defaultValue: 5, digits: 1 },
      { key: "contactAngleDeg", label: "Contact angle θ", unit: "°", min: 0, max: 30, step: 1, defaultValue: 0, digits: 0 }
    ],
    toggles: [
      { key: "greasy", label: "Greasy tube" },
      { key: "airBubble", label: "Air bubble trapped" }
    ],
    telemetry: [
      { key: "capillaryRadiusMm", label: "Radius r", unit: "mm", digits: 1 },
      { key: "capillaryRiseCm", label: "Rise h", unit: "cm", digits: 1 },
      { key: "surfaceTensionNm", label: "Surface tension T", unit: "N/m", digits: 4 }
    ],
    setup(host, initial) {
      const instrument = mountCapillaryTubeRig(host, {
        radiusMm: initial.capillaryRadiusMm,
        riseCm: initial.capillaryRiseCm,
        contactAngleDeg: initial.contactAngleDeg,
        greasy: initial.greasy,
        airBubble: initial.airBubble
      });
      return {
        items: [instrument],
        render(state) {
          instrument.render({ radiusMm: state.capillaryRadiusMm, riseCm: state.capillaryRiseCm, contactAngleDeg: state.contactAngleDeg, greasy: state.greasy, airBubble: state.airBubble });
        }
      };
    }
  });
}
