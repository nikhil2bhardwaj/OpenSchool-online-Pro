// Pure 2D SVG view for the Class 11 vernier calipers lab.
import { mountVernierCaliper } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";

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
      const instrument = mountVernierCaliper(host, initial);
      return {
        items: [instrument],
        render(state) { instrument.render(state); }
      };
    }
  });
}
