import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, snapToStep, captureReading, summarize } from "./sim.js";

test("default 30 mL at 30 C yields t=40.0 s, 1/t=0.0250 s-1, zero faults", () => {
  const d = evaluate({});
  assert.equal(d.time_s, 40.0);
  assert.equal(d.rate_inv_s, 0.025);
  assert.equal(d.water_vol_ml, 15.0);
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
});

test("halving concentration doubles time; higher temperature accelerates; faults block logging", () => {
  const half = evaluate({ thiosulphate_vol_ml: 15.0 });
  assert.equal(half.time_s, 80.0);
  const hot = evaluate({ temp_c: 45.0 });
  assert.ok(hot.time_s < 40.0);
  const sf = step(createInitialState(), { type: "toggle", key: "cross_opacity_fault" });
  assert.equal(evaluate(sf).faults[0].code, "different_cross_mark_opacity");
  assert.equal(captureReading(sf), null);
  const sv = step(createInitialState(), { type: "toggle", key: "unequal_volume_fault" });
  assert.equal(evaluate(sv).faults[0].code, "unequal_total_volume_dilution");
});

test("step(null) resets safely, snapToStep symmetric, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-7.5, 5, -20, 20), -10);
  assert.equal(summarize([]).values.rate_inv_s, null);
  assert.equal(summarize(captureReading(createInitialState())).values.rate_inv_s, 0.025);
});
