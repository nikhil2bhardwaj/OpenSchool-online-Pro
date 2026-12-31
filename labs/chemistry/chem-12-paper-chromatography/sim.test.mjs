import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, snapToStep, captureReading, summarize } from "./sim.js";

test("default Chlorophyll a at 10.0 cm solvent front yields d=5.80 cm, Rf=0.58, zero faults", () => {
  const d = evaluate({});
  assert.equal(d.solute_distance_cm, 5.8);
  assert.equal(d.rf_value, 0.58);
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
});

test("both chromatography faults emit synced codes and block logging", () => {
  const s1 = step(createInitialState(), { type: "toggle", key: "spot_submerged_fault" });
  assert.equal(evaluate(s1).faults[0].code, "spot_submerged_below_solvent_line");
  assert.equal(evaluate(s1).rf_value, 0);
  assert.equal(captureReading(s1), null);
  const s2 = step(createInitialState(), { type: "toggle", key: "ink_bleed_fault" });
  assert.equal(evaluate(s2).faults[0].code, "ink_pen_baseline_bleed");
});

test("step(null) resets safely, snapToStep symmetric, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-0.75, 0.5, -2, 2), -1.0);
  assert.equal(summarize([]).values.rf_value, null);
  assert.equal(summarize(captureReading(createInitialState())).values.rf_value, 0.58);
});
