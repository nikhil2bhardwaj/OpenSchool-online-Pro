// Pure 2D SVG view for the Class 11 resonance tube lab.
import { mountResonanceTube } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";

export function primerDiagram() {
  return physicsPrimerDiagram("resonance");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-resonance-tube",
    title: "Resonance tube and tuning fork",
    badge: "Wave Bench",
    equation: "v = 2ν(l₂ − l₁); e = (l₂ − 3l₁)/2",
    evaluate,
    controls: [
      { key: "frequencyHz", label: "Tuning fork frequency", unit: "Hz", min: 256, max: 512, step: 1, defaultValue: 512, digits: 0 },
      { key: "l1Cm", label: "First resonance l1", unit: "cm", min: 1, max: 40, step: 0.1, defaultValue: 16.5, digits: 1 },
      { key: "l2Cm", label: "Second resonance l2", unit: "cm", min: 20, max: 120, step: 0.1, defaultValue: 51, digits: 1 }
    ],
    toggles: [
      { key: "missedFirstHarmonic", label: "Missed first resonance" },
      { key: "tuningForkTouching", label: "Fork touching rim" }
    ],
    telemetry: [
      { key: "frequencyHz", label: "Frequency", unit: "Hz", digits: 0 },
      { key: "l1Cm", label: "First resonance l1", unit: "cm", digits: 1 },
      { key: "speedMPerS", label: "Speed of sound", unit: "m/s", digits: 1 },
      { key: "endCorrectionCm", label: "End correction e", unit: "cm", digits: 2 }
    ],
    setup(host, initial) {
      const instrument = mountResonanceTube(host, initial);
      return {
        items: [instrument],
        render(state) { instrument.render(state); }
      };
    }
  });
}
