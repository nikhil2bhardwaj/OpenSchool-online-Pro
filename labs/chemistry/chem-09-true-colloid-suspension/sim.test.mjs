import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize, snapToStep } from "./sim.js";

test("default colloid (sample 1) shows strong Tyndall scattering and zero faults", () => {
  const res = evaluate({});
  assert.equal(res.sample_index, 1);
  assert.equal(res.particle_size_nm, 180);
  assert.equal(res.tyndall_visible, true);
  assert.deepEqual(res.faults, []);
  assert.equal(res.canLog, true);
  assert.equal(captureReading(createInitialState()).particle_size_nm, 180);
});

test("true solution has no Tyndall cone; suspension is >1000 nm; fault triggers warning", () => {
  const trueSol = evaluate({ sample_index: 0 });
  assert.equal(trueSol.tyndall_visible, false);
  assert.ok(trueSol.particle_size_nm < 1);

  const susp = evaluate({ sample_index: 2 });
  assert.ok(susp.particle_size_nm > 1000);
  assert.equal(susp.tyndall_visible, true);

  const fault = evaluate({ sample_index: 2, unstirred_fault: 1 });
  assert.equal(fault.faults[0].code, "unstirred_suspension_settled_false_negative");
  assert.equal(fault.canLog, false);
  assert.equal(captureReading({ sample_index: 2, unstirred_fault: 1 }), null);
});

test("step(null) resets safely, snapToStep is symmetric, summarize handles guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(1.25, 0.5, -5, 5), 1.5);
  assert.equal(snapToStep(-1.25, 0.5, -5, 5), -1.5);
  assert.equal(summarize([]).values.scattering_pct, null);
  assert.equal(summarize(evaluate({ sample_index: 1 })).values.particle_size_nm, 180);
});
