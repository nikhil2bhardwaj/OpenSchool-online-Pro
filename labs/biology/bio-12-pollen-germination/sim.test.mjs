import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize, snapToStep } from "./sim.js";

test("default 10% sucrose medium yields 17/20 = 85.0% germination and zero faults", () => {
  const d = evaluate({});
  assert.equal(d.germinated_pollen, 17);
  assert.equal(d.germination_pct, 85.0);
  assert.equal(d.canLog, true);
});

test("both osmotic pollen faults emit synced codes and block logging", () => {
  let s = createInitialState();
  s = step(s, { type: "toggle", key: "hypotonic_burst_fault" });
  s = step(s, { type: "toggle", key: "hypertonic_inhibit_fault" });
  const d = evaluate(s);
  assert.deepEqual(
    d.faults.map((f) => f.code).sort(),
    ["excess_sucrose_hypertonic_inhibition", "pure_water_pollen_burst_hypotonic"]
  );
  assert.equal(d.canLog, false);
  assert.equal(captureReading(s), null);
});

test("step(null) resets safely, symmetric snapToStep, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-0.15, 0.1, -1, 1), -0.2);
  assert.equal(summarize([]).values.germination_pct, null);
  assert.equal(summarize({ germination_pct: 50.0, germinated_pollen: 10 }).values.germination_pct, 50.0);
});
