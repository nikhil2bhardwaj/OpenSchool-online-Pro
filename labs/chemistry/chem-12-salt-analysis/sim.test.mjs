import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, snapToStep, captureReading, summarize } from "./sim.js";

test("default CuSO4 salt maps to Group 2, logKsp=-35.2, zero faults", () => {
  const d = evaluate({});
  assert.equal(d.group_number, 2);
  assert.equal(d.log_ksp, -35.2);
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
});

test("all three qualitative analysis faults emit exact synced codes and block logging", () => {
  const s1 = step(createInitialState(), { type: "toggle", key: "skip_group_fault" });
  assert.equal(evaluate(s1).faults[0].code, "skipped_group_order_false_precipitate");
  const s2 = step(createInitialState(), { type: "toggle", key: "excess_nh4oh_fault" });
  assert.equal(evaluate(s2).faults[0].code, "excess_nh4oh_dissolves_zn_cu");
  const s3 = step(createInitialState(), { type: "toggle", key: "dirty_wire_fault" });
  assert.equal(evaluate(s3).faults[0].code, "dirty_platinum_wire_sodium_masking");
  assert.equal(evaluate(s3).flame_nm, 589);
  assert.equal(captureReading(s3), null);
});

test("step(null) resets safely, snapToStep symmetric, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-2.5, 1, -5, 5), -3);
  assert.equal(summarize([]).values.log_ksp, null);
  assert.equal(summarize(captureReading(createInitialState())).values.log_ksp, -35.2);
});
