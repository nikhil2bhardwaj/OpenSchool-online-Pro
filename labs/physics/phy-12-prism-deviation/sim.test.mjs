import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize } from "./sim.js";

test("default i=49 deg hits minimum deviation D_m ≈ 37.18 deg and mu ≈ 1.500", () => {
  const d = evaluate(createInitialState());
  assert.ok(Math.abs(d.deviationDeg - 37.18) < 0.05);
  assert.ok(Math.abs(d.muEst - 1.50) < 0.01);
  assert.equal(d.isTIR, false);
  assert.equal(d.canLog, true);
  assert.deepEqual(evaluate({}).faults, []);
  assert.equal(evaluate({}).canLog, true);
});

test("i=40 deg gives δ=38.46° and i=20 deg triggers total_internal_reflection_small_i", () => {
  const d40 = evaluate(step(createInitialState(), { type: "set", key: "angleIncidenceDeg", value: 40 }));
  assert.ok(Math.abs(d40.angleR1Deg - 25.37) < 0.05);
  assert.ok(Math.abs(d40.angleEDeg - 58.46) < 0.05);
  assert.ok(Math.abs(d40.deviationDeg - 38.46) < 0.05);

  const tir = step(createInitialState(), { type: "set", key: "angleIncidenceDeg", value: 20 });
  assert.equal(evaluate(tir).isTIR, true);
  assert.ok(evaluate(tir).faults.some((f) => f.code === "total_internal_reflection_small_i"));
  assert.equal(captureReading(tir), null);

  const few = step(createInitialState(), { type: "toggle", key: "insufficientPointsFault" });
  assert.ok(evaluate(few).faults.some((f) => f.code === "insufficient_points_around_minimum"));

  const fixed = step(step(tir, { type: "toggle", key: "insufficientPointsFault" }), { type: "resetFaults" });
  assert.deepEqual(evaluate(fixed).faults, []);
  assert.equal(evaluate(fixed).canLog, true);
});

test("step(null) resets safely and clamps bounds", () => {
  const r = step(null, { type: "reset" });
  assert.equal(r.angleIncidenceDeg, 49);
  assert.equal(step(r, { type: "set", key: "angleIncidenceDeg", value: 999 }).angleIncidenceDeg, 75);
  assert.equal(step(r, { type: "set", key: "angleIncidenceDeg", value: -5 }).angleIncidenceDeg, 15);
  assert.equal(step(r, { type: "junk" }).angleIncidenceDeg, 49);
});

test("summarize finds minimum deviation and computes refractive index μ ≈ 1.500", () => {
  assert.equal(summarize([]).values.measured_mu, null);
  assert.equal(summarize(null).values.min_deviation_deg, null);
  const r1 = captureReading(step(createInitialState(), { type: "set", key: "angleIncidenceDeg", value: 36 }));
  const r2 = captureReading(step(createInitialState(), { type: "set", key: "angleIncidenceDeg", value: 49 }));
  const r3 = captureReading(step(createInitialState(), { type: "set", key: "angleIncidenceDeg", value: 60 }));
  assert.ok(Math.abs(summarize(r2).values.measured_mu - 1.50) < 0.01);
  const sum = summarize([{ values: r1 }, r2, { values: r3 }]);
  assert.ok(Math.abs(sum.values.min_deviation_deg - 37.18) < 0.05);
  assert.ok(Math.abs(sum.values.measured_mu - 1.50) < 0.01);
});
