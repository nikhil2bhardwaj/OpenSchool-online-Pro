import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize, snapToStep, BOUNDS } from "./sim.js";

test("default t=6.0 cm gives R1=2.00, R2=4.00, R3=8.00 and mu=1.500", () => {
  const res = evaluate({});
  assert.equal(res.r1_cm, 2.0);
  assert.equal(res.r2_cm, 4.0);
  assert.equal(res.r3_cm, 8.0);
  assert.equal(res.real_depth_cm, 6.0);
  assert.equal(res.apparent_depth_cm, 4.0);
  assert.equal(res.normal_shift_cm, 2.0);
  assert.equal(res.measured_mu, 1.5);
  assert.equal(res.percent_error, 0);
  assert.deepEqual(res.faults, []);
  assert.equal(res.canLog, true);
  assert.equal(captureReading(createInitialState()).measured_mu, 1.5);
});

test("backlash error and swapped R2/R3 trigger synced fault codes and block logging", () => {
  const backlash = evaluate({ backlash_error: 1 });
  assert.equal(backlash.faults.length, 1);
  assert.equal(backlash.faults[0].code, "focus_backlash_error");
  assert.equal(backlash.canLog, false);
  assert.ok(backlash.measured_mu > 1.55);

  const swapped = evaluate({ swap_r2_r3: 1 });
  assert.equal(swapped.faults.length, 1);
  assert.equal(swapped.faults[0].code, "swapped_R2_and_R3");
  assert.equal(swapped.canLog, false);
  assert.equal(captureReading({ swap_r2_r3: 1 }), null);
  assert.ok(swapped.apparent_depth_cm < 0);
});

test("step(null) resets safely, clamps bounds, and snapToStep is symmetric", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  const hi = step(createInitialState(), { type: "set", key: "slab_thickness_cm", value: 99 });
  assert.equal(hi.slab_thickness_cm, BOUNDS.slab_thickness_cm.max);
  const lo = step(createInitialState(), { type: "set", key: "microscope_height_cm", value: -4 });
  assert.equal(lo.microscope_height_cm, BOUNDS.microscope_height_cm.min);
  assert.equal(snapToStep(1.25, 0.5, -5, 5), 1.5);
  assert.equal(snapToStep(-1.25, 0.5, -5, 5), -1.5);
});

test("summarize handles empty array, single object, and linear fit slope=1.500", () => {
  const empty = summarize([]);
  assert.equal(empty.values.measured_mu, null);
  assert.equal(empty.items.length, 4);

  const single = summarize(evaluate({ slab_thickness_cm: 4.5 }));
  assert.equal(single.values.measured_mu, 1.5);

  const multi = summarize([
    evaluate({ slab_thickness_cm: 3.0 }),
    evaluate({ slab_thickness_cm: 6.0 }),
    evaluate({ slab_thickness_cm: 9.0 })
  ]);
  assert.equal(multi.fit.slope, 1.5);
  assert.equal(multi.fit.r2, 1);
});
