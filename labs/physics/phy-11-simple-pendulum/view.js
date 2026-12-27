// Pure 2D SVG view for the Class 11 simple pendulum lab.
import { mountSimplePendulum, mountDigitalStopwatch } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";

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
      { key: "measuredTime20", label: "Time for 20 oscillations", unit: "s", min: 20, max: 60, step: 0.1, defaultValue: 36, digits: 1 }
    ],
    toggles: [
      { key: "includeBobRadius", label: "Include bob radius in L" },
      { key: "conical", label: "Conical swing" }
    ],
    telemetry: [
      { key: "effectiveLengthCm", label: "Effective L", unit: "cm", digits: 1 },
      { key: "periodS", label: "Period T", unit: "s", digits: 3 },
      { key: "gCmS2", label: "g", unit: "cm/s²", digits: 1 }
    ],
    setup(host, initial) {
      const pendulumHost = document.createElement("div");
      const stopwatchHost = document.createElement("div");
      host.append(pendulumHost, stopwatchHost);
      const pendulum = mountSimplePendulum(pendulumHost, initial);
      const stopwatch = mountDigitalStopwatch(stopwatchHost, { timeS: initial.measuredTime20, running: false });
      return {
        items: [pendulum, stopwatch],
        render(state, derived) {
          pendulum.render({
            lengthCm: derived.effectiveLengthCm,
            stringLengthCm: state.stringLength,
            amplitudeDeg: state.amplitudeDeg,
            conical: state.conical,
            bobRadiusCm: state.bobRadius,
            includeBobRadius: Boolean(state.includeBobRadius)
          });
          stopwatch.render({ timeS: derived.time20S, running: false });
        }
      };
    }
  });
}
