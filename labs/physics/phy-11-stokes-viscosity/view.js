// Pure 2D SVG view for the Class 11 Stokes viscosity lab.
import { mountStokesViscosityTube, mountScrewGauge, mountDigitalStopwatch } from "../../../instruments/mechanics/instruments.js";
import { mountPhysicsLab } from "../../../instruments/physics/view.js";
import { physicsPrimerDiagram } from "../../../instruments/physics/primers.js";
import { evaluate } from "./sim.js";

export function primerDiagram() {
  return physicsPrimerDiagram("stokes");
}

export function mount(container, api) {
  return mountPhysicsLab(container, api, {
    id: "phy-11-stokes-viscosity",
    title: "Viscosity by terminal velocity",
    badge: "Fluid Bench",
    equation: "η = 2r²(ρ − σ)g / (9v_t)",
    evaluate,
    controls: [
      { key: "ballRadiusMm", label: "Ball radius r", unit: "mm", min: 1, max: 5, step: 0.1, defaultValue: 2, digits: 1 },
      { key: "ballDensityKgM3", label: "Ball density ρ", unit: "kg/m³", min: 2000, max: 8000, step: 100, defaultValue: 7800, digits: 0 },
      { key: "fluidDensityKgM3", label: "Fluid density σ", unit: "kg/m³", min: 800, max: 1300, step: 10, defaultValue: 1000, digits: 0 },
      { key: "terminalVelocityCmS", label: "Terminal velocity v_t", unit: "cm/s", min: 1, max: 20, step: 0.1, defaultValue: 5, digits: 1 }
    ],
    toggles: [
      { key: "wallEffect", label: "Wall effect" },
      { key: "measuredTooEarly", label: "Measured before terminal" }
    ],
    telemetry: [
      { key: "ballRadiusMm", label: "Radius r", unit: "mm", digits: 1 },
      { key: "terminalVelocityCmS", label: "Velocity v_t", unit: "cm/s", digits: 1 },
      { key: "viscosityPaS", label: "Viscosity η", unit: "Pa·s", digits: 4 }
    ],
    hostTwoUp: true,
    setup(host, initial) {
      const tubeHost = document.createElement("div");
      const gaugeHost = document.createElement("div");
      const watchHost = document.createElement("div");
      host.append(tubeHost, gaugeHost, watchHost);
      const tube = mountStokesViscosityTube(tubeHost, initial);
      const gauge = mountScrewGauge(gaugeHost, { pitchReading: 4, circularDivision: 18, zeroError: 0 });
      const watch = mountDigitalStopwatch(watchHost, { timeS: 0, running: false });
      return {
        items: [tube, gauge, watch],
        render(state) {
          tube.render(state);
          gauge.render({ pitchReading: Math.round(state.ballRadiusMm * 2), circularDivision: Math.round((state.ballRadiusMm % 0.5) * 20) });
          watch.render({ timeS: state.terminalVelocityCmS, running: !state.measuredTooEarly });
        }
      };
    }
  });
}
