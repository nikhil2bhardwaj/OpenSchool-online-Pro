import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialState,
  step,
  evaluate,
  evaluateFaults,
  captureReading,
  computeObservationRow,
  summarize,
  CONSTANTS
} from "./sim.js";

test("initial state is valid and immutable", () => {
  const state = createInitialState();
  assert.equal(state.loadN, 2);
  assert.equal(state.extensionCm, 4);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("k formula in N/cm matches SI N/m calculation", () => {
  const state = createInitialState({ loadN: 4, extensionCm: 8, elasticLimitN: 8, parallax: 0, mirrorAligned: 1 });
  const derived = evaluate(state);
  assert.ok(Math.abs(derived.springConstantNPerCm - 0.5) < 1e-9);
  // SI: x = 8 cm = 0.08 m, k = 4 / 0.08 = 50 N/m
  assert.ok(Math.abs(derived.springConstantNPerM - 50) < 1e-9);
  assert.ok(Math.abs(derived.springConstantNPerM / 100 - derived.springConstantNPerCm) < 1e-9);
});

test("boundary values clamp", () => {
  let state = createInitialState({ loadN: 99, extensionCm: 99, elasticLimitN: 1 });
  state = step(state, { type: "set", key: "loadN", value: 99 });
  state = step(state, { type: "set", key: "extensionCm", value: 99 });
  state = step(state, { type: "set", key: "elasticLimitN", value: 1 });
  const derived = evaluate(state);
  assert.equal(state.loadN, 10);
  assert.equal(state.extensionCm, 20);
  assert.equal(state.elasticLimitN, 5);
  assert.ok(Number.isFinite(derived.springConstantNPerCm));
  assert.ok(Number.isFinite(derived.springConstantNPerM));
});

test("zero extension guards k and raises invalid extension fault", () => {
  const state = createInitialState({ loadN: 2, extensionCm: 0 });
  const derived = evaluate(state);
  assert.ok(Number.isFinite(derived.springConstantNPerCm));
  assert.ok(Number.isFinite(derived.springConstantNPerM));
  assert.equal(derived.springConstantNPerCm, 0);
  assert.equal(derived.springConstantNPerM, 0);
  assert.ok(derived.faults.some((fault) => fault.code === "invalid_zero_extension"));
  assert.equal(derived.canLog, false);
  assert.equal(computeObservationRow(state), null);
});

test("elastic limit fault triggers and clears", () => {
  let state = createInitialState({ loadN: 10, elasticLimitN: 8 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "exceeded_elastic_limit_permanent_set"));
  assert.equal(derived.canLog, false);
  state = step(state, { type: "set", key: "loadN", value: 4 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "exceeded_elastic_limit_permanent_set"));
});

test("parallax fault triggers and clears", () => {
  let state = createInitialState({ parallax: 1, mirrorAligned: 0 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "parallax_mirror_scale_error"));
  state = step(state, { type: "set", key: "mirrorAligned", value: 1 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "parallax_mirror_scale_error"));
  assert.deepEqual(evaluateFaults(state), []);
});

test("resetFaults clears all declared faults", () => {
  let state = createInitialState({ loadN: 10, elasticLimitN: 5, parallax: 1, mirrorAligned: 0 });
  assert.ok(evaluateFaults(state).length >= 2);
  state = step(state, { type: "resetFaults" });
  assert.deepEqual(evaluateFaults(state), []);
  assert.equal(evaluate(state).canLog, true);
});

test("computeObservationRow returns null when blocked", () => {
  const state = createInitialState({ loadN: 10, elasticLimitN: 8 });
  assert.equal(computeObservationRow(state), null);
  const ok = createInitialState();
  assert.ok(computeObservationRow(ok));
});

test("captureReading includes every spec observation column and graph key", () => {
  const state = createInitialState();
  const row = captureReading(state);
  for (const key of ["loadN", "extensionCm", "springConstantNPerCm", "forceN"]) {
    assert.ok(Object.hasOwn(row, key), `missing ${key}`);
    assert.ok(Number.isFinite(row[key]), `${key} must be finite`);
  }
  // graph x_key = extensionCm, y_key = loadN
  assert.ok(Number.isFinite(row.extensionCm));
  assert.ok(Number.isFinite(row.loadN));
});

test("captureReading matches evaluate", () => {
  const state = createInitialState();
  const derived = evaluate(state);
  const row = captureReading(state);
  assert.equal(row.springConstantNPerCm, derived.springConstantNPerCm);
  assert.equal(row.springConstantNPerM, derived.springConstantNPerM);
  assert.equal(row.forceN, derived.forceN);
});

test("summarize handles persisted {values} trials", () => {
  const trials = [
    { values: captureReading(createInitialState({ loadN: 2, extensionCm: 4 })) },
    { values: captureReading(createInitialState({ loadN: 4, extensionCm: 8 })) }
  ];
  const summary = summarize(trials);
  assert.ok(Array.isArray(summary.items));
  assert.ok(summary.items.length >= 1);
  assert.equal(summary.values.trials, 2);
  assert.ok(Number.isFinite(summary.values.k));
  assert.ok(Number.isFinite(summary.values.mean_springConstantNPerM));
  assert.ok(Number.isFinite(summary.values.mean_extensionCm));
  assert.ok(Number.isFinite(summary.values.range_extensionCm));
  assert.ok(summary.values.range_extensionCm > 0);
});

test("summarize handles legacy raw rows", () => {
  const rows = [
    captureReading(createInitialState({ loadN: 1, extensionCm: 2 })),
    captureReading(createInitialState({ loadN: 5, extensionCm: 10 }))
  ];
  const summary = summarize(rows);
  assert.equal(summary.values.trials, 2);
  assert.ok(Number.isFinite(summary.values.k));
  const expectedMeanK = (50 + 50) / 2;
  assert.ok(Math.abs(summary.values.mean_springConstantNPerM - expectedMeanK) < 1e-9);
});

test("summarize empty and invalid inputs return empty summary", () => {
  assert.deepEqual(summarize([]), { items: [], values: {} });
  assert.deepEqual(summarize(), { items: [], values: {} });
  assert.deepEqual(summarize(null), { items: [], values: {} });
  assert.deepEqual(summarize([null, 42, "bad"]), { items: [], values: {} });
  const single = summarize(captureReading(createInitialState()));
  assert.equal(single.values.trials, 1);
  assert.ok(single.items.length >= 1);
});

test("step with numeric action is safe", () => {
  const state = createInitialState();
  const next = step(state, 0.016);
  assert.notEqual(next, state);
  assert.deepEqual(next, state);
});

test("CONSTANTS exposes gravity values", () => {
  assert.equal(CONSTANTS.GRAVITY_CM_S2.value, 980);
  assert.equal(CONSTANTS.GRAVITY_M_S2.value, 9.8);
});
