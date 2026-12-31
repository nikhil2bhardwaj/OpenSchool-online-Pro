import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, snapToStep, captureReading, summarize } from "./sim.js";

test("default aldehyde Tollens test uses 70 C water bath and zero faults", () => {
  const d = evaluate({});
  assert.equal(d.group_index, 3);
  assert.equal(d.bath_temp_c, 70);
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
});

test("both organic lab safety faults emit synced codes and block logging", () => {
  const s1 = step(createInitialState(), { type: "toggle", key: "direct_heat_tollens_fault" });
  assert.equal(evaluate(s1).faults[0].code, "heated_tollens_directly_no_water_bath");
  assert.equal(captureReading(s1), null);
  const s2 = step(createInitialState(), { type: "toggle", key: "wet_tube_sodium_fault" });
  assert.equal(evaluate(s2).faults[0].code, "wet_test_tube_sodium_metal_hazard");
});

test("step(null) resets safely, snapToStep symmetric, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-2.5, 1, -5, 5), -3);
  assert.equal(summarize([]).values.confidence_pct, null);
  assert.equal(summarize(captureReading(createInitialState())).values.confidence_pct, 96);
});
