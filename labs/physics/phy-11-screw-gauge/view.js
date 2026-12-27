// Pure 2D SVG view for the Class 11 screw gauge lab.
import { mountScrewGauge } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";

export function primerDiagram() {
  return physicsPrimerDiagram("screwGauge");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-screw-gauge",
    title: "Screw gauge and zero error",
    badge: "Measurement Bench",
    equation: "TR = PSR + CSR × LC − ZE; LC = 0.01 mm",
    evaluate,
    controls: [
      { key: "pitchReading", label: "Pitch scale PSR", unit: "div", min: 0, max: 20, step: 1, defaultValue: 10, digits: 0 },
      { key: "circularDivision", label: "Circular scale CSR", unit: "div", min: 0, max: 49, step: 1, defaultValue: 32, digits: 0 },
      { key: "zeroError", label: "Zero error ZE", unit: "mm", min: -0.01, max: 0.01, step: 0.001, defaultValue: 0, digits: 3 }
    ],
    toggles: [
      { key: "zeroCorrectionApplied", label: "Apply zero-error correction" },
      { key: "ratchetUsed", label: "Use ratchet" },
      { key: "overtightened", label: "Overtighten screw" },
      { key: "backlash", label: "Reverse turn (backlash)" },
      { key: "backlashCompensated", label: "Compensate backlash" },
      { key: "zeroErrorSignFlipped", label: "Flip zero-error sign" }
    ],
    telemetry: [
      { key: "observedReadingMm", label: "Observed", unit: "mm", digits: 3 },
      { key: "correctedReadingMm", label: "Corrected", unit: "mm", digits: 3 },
      { key: "zeroErrorMm", label: "Zero error", unit: "mm", digits: 3 }
    ],
    setup(host, initial) {
      const instrument = mountScrewGauge(host, initial);
      return {
        items: [instrument],
        render(state) { instrument.render(state); }
      };
    }
  });
}
