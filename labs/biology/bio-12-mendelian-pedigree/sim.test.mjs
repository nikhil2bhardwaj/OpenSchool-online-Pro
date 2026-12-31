import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize, snapToStep } from "./sim.js";

test("default monohybrid N=160 gives chi-square 0.53 (accepted) and zero faults", () => {
  const d = evaluate({});
  assert.equal(d.chi_square, 0.53);
  assert.equal(d.fit_accepted, true);
  assert.equal(d.canLog, true);
});

test("dihybrid N=160 gives chi-square 0.44 and small-sample fault blocks logging", () => {
  let s = step(createInitialState(), { type: "set", key: "cross_index", value: 1 });
  assert.equal(evaluate(s).chi_square, 0.44);
  s = step(s, { type: "toggle", key: "small_sample_fault" });
  const df = evaluate(s);
  assert.deepEqual(df.faults.map((f) => f.code), ["small_sample_size_chi_square_drift"]);
  assert.equal(df.canLog, false);
  assert.equal(captureReading(s), null);
});

test("step(null) resets safely, symmetric snapToStep, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-0.15, 0.1, -1, 1), -0.2);
  assert.equal(summarize([]).values.chi_square, null);
  assert.equal(summarize({ chi_square: 0.53, sample_size: 160 }).values.chi_square, 0.53);
});
