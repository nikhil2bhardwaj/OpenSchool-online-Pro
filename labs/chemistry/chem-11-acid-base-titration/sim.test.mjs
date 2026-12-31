import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, snapToStep, captureReading, summarize } from "./sim.js";

test("default equivalence reading yields 0.100 M and 4.00 g/L with zero faults", () => {
  const d = evaluate({});
  assert.equal(d.titrant_volume_ml, 20.0);
  assert.equal(d.naoh_molarity_m, 0.1);
  assert.equal(d.naoh_strength_gl, 4.0);
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
});

test("all three faults emit exact synced codes and block logging", () => {
  const s1 = step(createInitialState(), { type: "toggle", key: "wrong_indicator_fault" });
  assert.ok(evaluate(s1).faults.some((f) => f.code === "wrong_indicator_methyl_orange_weak_acid"));
  const s2 = step(createInitialState(), { type: "toggle", key: "air_bubble_fault" });
  assert.ok(evaluate(s2).faults.some((f) => f.code === "air_bubble_burette_nozzle"));
  const s3 = step(createInitialState(), { type: "set", key: "titrant_volume_ml", value: 24.0 });
  assert.ok(evaluate(s3).faults.some((f) => f.code === "endpoint_overshoot"));
  assert.equal(evaluate(s3).canLog, false);
  assert.equal(captureReading(s3), null);
});

test("step(null) resets safely, snapToStep symmetric, summarize handles guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-0.15, 0.1, -1, 1), -0.2);
  assert.equal(summarize([]).values.naoh_strength_gl, null);
  const single = summarize(captureReading(createInitialState()));
  assert.equal(single.values.naoh_strength_gl, 4.0);
});
