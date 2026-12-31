import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize, snapToStep } from "./sim.js";

test("default 0.5 M sucrose yields Pi=12.39 bar, Psi_s=-12.39 bar, zero faults", () => {
  const d = evaluate({});
  assert.equal(d.osmotic_pressure_bar, 12.39);
  assert.equal(d.solute_potential_bar, -12.39);
  assert.equal(d.canLog, true);
});

test("both osmometer faults emit synced codes, halt rise, and block logging", () => {
  let s = createInitialState();
  s = step(s, { type: "toggle", key: "boiled_potato_fault" });
  s = step(s, { type: "toggle", key: "isotonic_fault" });
  const d = evaluate(s);
  assert.deepEqual(
    d.faults.map((f) => f.code).sort(),
    ["boiled_potato_dead_membrane_no_osmosis", "equal_isotonic_concentration"]
  );
  assert.equal(d.level_rise_mm, 0);
  assert.equal(d.canLog, false);
  assert.equal(captureReading(s), null);
});

test("step(null) resets safely, symmetric snapToStep, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-0.15, 0.1, -1, 1), -0.2);
  assert.equal(summarize([]).values.osmotic_pressure_bar, null);
  assert.equal(summarize({ osmotic_pressure_bar: 24.79, solute_potential_bar: -24.79 }).values.osmotic_pressure_bar, 24.79);
});
