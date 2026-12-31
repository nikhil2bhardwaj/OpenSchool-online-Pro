import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize, snapToStep } from "./sim.js";

test("default lemon juice gives pH=2.3, pOH=11.7, zero faults", () => {
  const r = evaluate({});
  assert.equal(r.ph, 2.3);
  assert.equal(r.poh, 11.7);
  assert.equal(r.ph_sum, 14.0);
  assert.deepEqual(r.faults, []);
  assert.equal(r.canLog, true);
  assert.equal(captureReading(createInitialState()).ph, 2.3);
});

test("HCl is 1.0, NaOH is 13.0, both faults trigger synced codes", () => {
  assert.equal(evaluate({ sample_index: 0 }).ph, 1.0);
  assert.equal(evaluate({ sample_index: 5 }).ph, 13.0);
  const f1 = evaluate({ sample_index: 0, contaminated_dropper: 1 });
  assert.equal(f1.faults[0].code, "contaminated_dropper_cross_neutralization");
  assert.ok(f1.ph > 1.0);
  const f2 = evaluate({ sample_index: 0, dry_hcl_fault: 1 });
  assert.equal(f2.faults[0].code, "dry_solid_hcl_no_ionization");
  assert.equal(f2.ph, 7.0);
});

test("step(null) resets safely, snapToStep symmetric, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(1.25, 0.5, -5, 5), 1.5);
  assert.equal(snapToStep(-1.25, 0.5, -5, 5), -1.5);
  assert.equal(summarize([]).values.ph, null);
  assert.equal(summarize(evaluate({ sample_index: 3 })).values.ph, 7.0);
});
