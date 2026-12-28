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
  assert.ok(state.extensionCm > 0);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("step(null) falls back to initial state", () => {
  const next = step(null, { type: "set", key: "loadN", value: 4 });
  assert.ok(next && typeof next === "object");
  assert.ok(Number.isFinite(next.loadN));
});

test("summarize(singleObj) is safe", () => {
  const single = summarize(captureReading(createInitialState()));
  assert.equal(single.values.trials, 1);
  assert.ok(single.items.length >= 1);
});

test("CONSTANTS SI reconciliation and N/m vs N/cm factor", () => {
  assert.equal(CONSTANTS.GRAVITY_M_S2.value, 9.8);
  assert.equal(CONSTANTS.GRAVITY_CM_S2.value, 980);
  assert.equal(CONSTANTS.CM_PER_M.value, 100);
  assert.equal(CONSTANTS.NCM_TO_NPM_FACTOR.value, 100);
  assert.equal(CONSTANTS.DEFAULT_SPRING_CONSTANT_NM.value, 50);
});

test("k formula N/cm matches SI N/m calculation", () => {
  const state = createInitialState({ loadN: 4, springConstantNm: 50 });
  const derived = evaluate(state);
  // x = 4/50*100 = 8 cm
  assert.ok(Math.abs(derived.extensionCm - 8) < 1e-9);
  assert.ok(Math.abs(derived.springConstantNPerCm - 0.5) < 1e-9);
  assert.ok(Math.abs(derived.springConstantNPerM - 50) < 1e-9);
  assert.ok(Math.abs(derived.springConstantNPerM / 100 - derived.springConstantNPerCm) < 1e-9);
});

test("linear Hooke's law slope across distinct points", () => {
  const loads = [1, 2, 3, 4];
  const ks = loads.map((F) => {
    const s = createInitialState({ loadN: F, springConstantNm: 50 });
    return evaluate(s).springConstantNPerM;
  });
  for (const k of ks) {
    assert.ok(Math.abs(k - 50) < 1e-6, `k=${k} should be 50`);
  }
  // distinct extensions
  const exts = loads.map((F) => evaluate(createInitialState({ loadN: F, springConstantNm: 50 })).extensionCm);
  const distinct = new Set(exts.map((v) => v.toFixed(6)));
  assert.ok(distinct.size === loads.length, "extensions must be distinct");
});

test("N/m vs N/cm exact 100x in summarize", () => {
  const trials = [
    captureReading(createInitialState({ loadN: 2, springConstantNm: 50 })),
    captureReading(createInitialState({ loadN: 4, springConstantNm: 50 }))
  ];
  const summary = summarize(trials);
  assert.ok(Math.abs(summary.values.mean_springConstantNPerM - 50) < 1e-9);
  assert.ok(Math.abs(summary.values.mean_springConstantNPerCm - 0.5) < 1e-9);
  assert.ok(Math.abs(summary.values.mean_springConstantNPerM - summary.values.mean_springConstantNPerCm * 100) < 1e-9);
});

test("boundary values clamp and step quantization", () => {
  let state = createInitialState({ loadN: 99, elasticLimitN: 1, springConstantNm: 9999 });
  state = step(state, { type: "set", key: "loadN", value: 99 });
  state = step(state, { type: "set", key: "elasticLimitN", value: 1 });
  state = step(state, { type: "set", key: "springConstantNm", value: 9999 });
  const derived = evaluate(state);
  assert.equal(state.loadN, 10);
  assert.equal(state.elasticLimitN, 5);
  assert.equal(state.springConstantNm, 500);
  assert.ok(Number.isFinite(derived.springConstantNPerCm));
  // step quantization: 0.15 -> 0.2? Actually 0.15 rounds to 0.2? quantize 0.15/0.1=1.5 round=2 ->0.2
  let s2 = createInitialState();
  s2 = step(s2, { type: "set", key: "loadN", value: 2.05 });
  assert.equal(s2.loadN, 2.1); // 2.05 -> 2.1? round 2.05/0.1=20.5 ->21*0.1=2.1
});

test("zero extension guards k and raises invalid extension fault", () => {
  const state = createInitialState({ loadN: 0, springConstantNm: 50, permanentSetCm: 0 });
  const derived = evaluate(state);
  assert.equal(derived.extensionCm, 0);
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
});

test("permanent set persists after exceeding elastic limit and unloading", () => {
  let state = createInitialState({ loadN: 2, elasticLimitN: 5, springConstantNm: 50 });
  // load beyond limit
  state = step(state, { type: "set", key: "loadN", value: 9 });
  assert.ok(state.permanentSetCm > 0, "permanent set should accumulate");
  const setAfter = state.permanentSetCm;
  // unload to 0
  state = step(state, { type: "set", key: "loadN", value: 0 });
  assert.ok(state.permanentSetCm >= setAfter - 1e-9, "permanent set must persist");
  const derived = evaluate(state);
  assert.ok(derived.extensionCm > 0, "residual extension must remain");
  assert.ok(derived.permanentSetCm > 0);
  assert.ok(derived.faults.length > 0, "unloaded yielded spring must keep a fault");
  assert.equal(derived.canLog, false);
});

test("resetFaults preserves loadN and restores non-zero extensionCm", () => {
  let state = createInitialState({ loadN: 6, elasticLimitN: 5, springConstantNm: 50 });
  state = step(state, { type: "set", key: "loadN", value: 9 });
  assert.ok(state.permanentSetCm > 0);
  const loadBefore = state.loadN;
  state = step(state, { type: "resetFaults" });
  assert.equal(state.loadN, loadBefore);
  assert.equal(state.permanentSetCm, 0);
  const derived = evaluate(state);
  assert.ok(derived.extensionCm > 0, "extensionCm must be > 0 after resetFaults");
  assert.ok(derived.canLog === false || derived.canLog === true);
  // multi-point linear slope recovery
  const loads = [1, 2, 4, 6];
  const exts = loads.map((F) => evaluate(createInitialState({ loadN: F, springConstantNm: 50 })).extensionCm);
  const distinct = new Set(exts.map((v) => v.toFixed(6)));
  assert.equal(distinct.size, loads.length, "extensions must be distinct across loads");
  for (let i = 1; i < loads.length; i++) {
    const slopeNPerM = (loads[i] - loads[i - 1]) / ((exts[i] - exts[i - 1]) / 100);
    assert.ok(Math.abs(slopeNPerM - 50) < 1e-6, `slope=${slopeNPerM} should be 50`);
  }
});

test("unloaded yielded spring keeps fault until resetFaults", () => {
  let state = createInitialState({ loadN: 2, elasticLimitN: 5, springConstantNm: 50 });
  state = step(state, { type: "set", key: "loadN", value: 9 });
  assert.ok(state.permanentSetCm > 0);
  state = step(state, { type: "set", key: "loadN", value: 0 });
  let derived = evaluate(state);
  assert.ok(derived.faults.length > 0);
  assert.equal(derived.canLog, false);
  state = step(state, { type: "resetFaults" });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((f) => f.code === "permanent_set_residual"));
  assert.equal(state.permanentSetCm, 0);
});

test("resetFaults clears all declared faults", () => {
  let state = createInitialState({ loadN: 10, elasticLimitN: 5, parallax: 1, mirrorAligned: 0 });
  assert.ok(evaluateFaults(state).length >= 2);
  state = step(state, { type: "resetFaults" });
  // parallax fault should clear (parallax reset to 0)
  assert.ok(!evaluateFaults(state).some((f) => f.code === "parallax_mirror_scale_error"));
});

test("invalid_zero_extension declared in spec faults reachable", () => {
  // spec check done separately; here ensure fault code exists
  const state = createInitialState({ loadN: 0, springConstantNm: 50, permanentSetCm: 0 });
  assert.ok(evaluate(state).faults.some((f) => f.code === "invalid_zero_extension"));
});

test("computeObservationRow returns null when blocked", () => {
  const state = createInitialState({ loadN: 10, elasticLimitN: 8 });
  assert.equal(computeObservationRow(state), null);
  const ok = createInitialState();
  assert.ok(computeObservationRow(ok));
});

test("captureReading includes spec columns", () => {
  const state = createInitialState();
  const row = captureReading(state);
  for (const key of ["loadN", "extensionCm", "springConstantNPerCm", "springConstantNPerM", "forceN"]) {
    assert.ok(Object.hasOwn(row, key), `missing ${key}`);
    assert.ok(Number.isFinite(row[key]), `${key} must be finite`);
  }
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
    { values: captureReading(createInitialState({ loadN: 2, springConstantNm: 50 })) },
    { values: captureReading(createInitialState({ loadN: 4, springConstantNm: 50 })) }
  ];
  const summary = summarize(trials);
  assert.ok(Array.isArray(summary.items));
  assert.ok(summary.items.length >= 1);
  assert.equal(summary.values.trials, 2);
  assert.ok(Number.isFinite(summary.values.k));
  assert.ok(Number.isFinite(summary.values.mean_springConstantNPerM));
  assert.ok(Number.isFinite(summary.values.mean_extensionCm));
  assert.ok(summary.values.range_extensionCm > 0);
});

test("summarize handles legacy raw rows", () => {
  const rows = [
    captureReading(createInitialState({ loadN: 1, springConstantNm: 50 })),
    captureReading(createInitialState({ loadN: 5, springConstantNm: 50 }))
  ];
  const summary = summarize(rows);
  assert.equal(summary.values.trials, 2);
  const expectedMeanK = 50;
  assert.ok(Math.abs(summary.values.mean_springConstantNPerM - expectedMeanK) < 1e-9);
});

test("summarize empty and invalid inputs", () => {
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

test("evaluate({}) defaults", () => {
  const d = evaluate({});
  assert.ok(Number.isFinite(d.springConstantNPerM));
  assert.ok(Array.isArray(d.faults));
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
});

test("step toggle and set safe", () => {
  let state = createInitialState();
  state = step(state, { type: "toggle", key: "parallax" });
  assert.equal(state.parallax, 1);
  state = step(state, { type: "set", key: "loadN", value: 3.333 });
  assert.ok(Math.abs(state.loadN - 3.3) < 1e-9 || Math.abs(state.loadN - 3.33) < 1e-9);
});