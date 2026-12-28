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

const G = CONSTANTS.GRAVITY_M_S2.value;

test("initial state is valid and immutable", () => {
  const state = createInitialState();
  assert.equal(state.massKg, 2);
  assert.equal(state.angleDeg, 30);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("normal and friction formulas use CONSTANTS.GRAVITY_M_S2", () => {
  const state = createInitialState({ massKg: 2, angleDeg: 30, coefficientStatic: 0.4, suddenJerk: 0, springParallel: 1 });
  const derived = evaluate(state);
  const theta = 30 * Math.PI / 180;
  const N = 2 * G * Math.cos(theta);
  assert.ok(Math.abs(derived.normalForceN - N) < 1e-2);
  assert.ok(Math.abs(derived.limitingFrictionN - 0.4 * N) < 1e-2);
  assert.ok(Math.abs(derived.parallelWeightN - 2 * G * Math.sin(theta)) < 1e-2);
  assert.ok(Math.abs(derived.kineticFrictionN - 0.3 * N) < 1e-2);
});

test("SI equation values at angle 0 and max boundary", () => {
  const atZero = evaluate(createInitialState({ massKg: 5, angleDeg: 0 }));
  assert.ok(Math.abs(atZero.normalForceN - 5 * G) < 1e-6);
  assert.ok(Math.abs(atZero.parallelWeightN - 0) < 1e-6);
  const atMax = evaluate(createInitialState({ massKg: 5, angleDeg: 60 }));
  const theta60 = 60 * Math.PI / 180;
  assert.ok(Math.abs(atMax.normalForceN - 5 * G * Math.cos(theta60)) < 1e-2);
  assert.ok(Math.abs(atMax.parallelWeightN - 5 * G * Math.sin(theta60)) < 1e-2);
});

test("boundary values clamp", () => {
  let state = createInitialState({ massKg: 0, angleDeg: 99, coefficientStatic: 0 });
  state = step(state, { type: "set", key: "massKg", value: 0 });
  state = step(state, { type: "set", key: "angleDeg", value: 99 });
  state = step(state, { type: "set", key: "coefficientStatic", value: 0 });
  const derived = evaluate(state);
  assert.equal(state.massKg, 0.5);
  assert.equal(state.angleDeg, 60);
  assert.equal(state.coefficientStatic, 0.1);
  assert.ok(Number.isFinite(derived.limitingFrictionN));
  assert.ok(Number.isFinite(derived.normalForceN));
  assert.ok(Number.isFinite(derived.parallelWeightN));
});

test("NUMBER_BOUNDS.step snaps cleanly", () => {
  const s = createInitialState({ massKg: 2.0000001, angleDeg: 30.4, coefficientStatic: 0.4000001 });
  assert.equal(s.massKg, 2);
  assert.equal(s.angleDeg, 30);
  assert.equal(s.coefficientStatic, 0.4);
  let st = createInitialState();
  st = step(st, { type: "set", key: "massKg", value: 2.05 });
  assert.equal(st.massKg, 2.1); // snap 0.1? 2.05 rounds to 2.1? Math.round(2.05/0.1)=21 ->2.1 (banker? no)
  // evaluate fallback
  const d = evaluate({});
  assert.ok(Number.isFinite(d.normalForceN));
});

test("step(null, action) safe", () => {
  const next = step(null, { type: "set", key: "massKg", value: 3 });
  assert.ok(next);
  assert.equal(typeof next, "object");
  const next2 = step(undefined, { type: "reset" });
  assert.ok(next2);
});

test("summarize(singleObj) safe", () => {
  const row = captureReading(createInitialState());
  const s = summarize(row);
  assert.ok(s && typeof s === "object");
  assert.ok(Array.isArray(s.items));
});

test("sudden jerk fault triggers and clears", () => {
  let state = createInitialState({ suddenJerk: 1 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "sudden_jerk_breaks_static_friction"));
  state = step(state, { type: "set", key: "suddenJerk", value: 0 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "sudden_jerk_breaks_static_friction"));
});

test("non-parallel fault triggers and clears", () => {
  let state = createInitialState({ springParallel: 0 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "non_parallel_pull"));
  state = step(state, { type: "set", key: "springParallel", value: 1 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "non_parallel_pull"));
});

test("resetFaults clears both faults", () => {
  let state = createInitialState({ suddenJerk: 1, springParallel: 0 });
  assert.equal(evaluate(state).faults.length, 2);
  state = step(state, { type: "resetFaults" });
  assert.equal(evaluate(state).faults.length, 0);
  assert.equal(state.suddenJerk, 0);
  assert.equal(state.springParallel, 1);
});

test("appliedForceN drives static friction direction", () => {
  const base = { massKg: 2, angleDeg: 30, coefficientStatic: 0.4, coefficientKinetic: 0.3, suddenJerk: 0, springParallel: 1 };
  // applied < mg sinθ => static friction positive (up-plane, holding against gravity)
  const low = evaluate(createInitialState({ ...base, appliedForceN: 5 }));
  assert.equal(low.slipping, false);
  // staticFrictionN = mg sinθ - applied > 0
  assert.ok(low.staticFrictionN > 0);
  // applied > mg sinθ but within fmax => static friction negative
  const high = evaluate(createInitialState({ ...base, appliedForceN: 12 }));
  assert.equal(high.slipping, false);
  assert.ok(high.staticFrictionN < 0);
  // exact balance
  const bal = evaluate(createInitialState({ ...base, appliedForceN: 9.8 }));
  assert.ok(Math.abs(bal.staticFrictionN) < 1e-6);
});

test("up-plane slip regime", () => {
  const state = createInitialState({ massKg: 2, angleDeg: 30, coefficientStatic: 0.4, coefficientKinetic: 0.3, appliedForceN: 50, suddenJerk: 0, springParallel: 1 });
  const d = evaluate(state);
  assert.equal(d.slipping, true);
  assert.equal(d.slipDirection, "up");
  assert.ok(d.accelerationMps2 > 0);
  assert.ok(d.netForceN > 0);
});

test("down-plane slip regime", () => {
  // applied 0, angle steep so mg sinθ exceeds fmax
  const state = createInitialState({ massKg: 2, angleDeg: 60, coefficientStatic: 0.1, coefficientKinetic: 0.05, appliedForceN: 0, suddenJerk: 0, springParallel: 1 });
  const d = evaluate(state);
  assert.equal(d.slipping, true);
  assert.equal(d.slipDirection, "down");
  assert.ok(d.accelerationMps2 < 0);
  assert.ok(d.netForceN < 0);
});

test("angle of repose and limiting up-plane pull", () => {
  const d = evaluate(createInitialState({ massKg: 2, angleDeg: 30, coefficientStatic: 0.4, suddenJerk: 0, springParallel: 1 }));
  assert.ok(Math.abs(d.angleReposeDeg - Math.atan(0.4) * 180 / Math.PI) < 1e-2);
  assert.ok(Math.abs(d.limitingUpPlanePullN - (d.parallelWeightN + d.limitingFrictionN)) < 1e-6);
});

test("computeObservationRow returns null when blocked", () => {
  const state = createInitialState({ suddenJerk: 1 });
  assert.equal(computeObservationRow(state), null);
  const ok = createInitialState();
  assert.ok(computeObservationRow(ok));
});

test("captureReading matches evaluate and includes all required keys", () => {
  const state = createInitialState();
  const derived = evaluate(state);
  const row = captureReading(state);
  assert.equal(row.limitingFrictionN, derived.limitingFrictionN);
  const required = [
    "massKg", "angleDeg", "normalForceN", "limitingFrictionN", "parallelWeightN",
    "coefficientStatic", "appliedForceN"
  ];
  for (const key of required) {
    assert.ok(Object.hasOwn(row, key), `row missing key ${key}`);
  }
});

test("step with numeric action is safe", () => {
  const state = createInitialState();
  const next = step(state, 0.016);
  assert.notEqual(next, state);
  assert.deepEqual(next, state);
});

test("summarize with empty array returns empty shape", () => {
  const summary = summarize([]);
  assert.deepEqual(summary, { items: [], values: {} });
});

test("summarize with non-array input returns empty shape", () => {
  assert.deepEqual(summarize(null), { items: [], values: {} });
  assert.deepEqual(summarize({}), { items: [], values: {} });
  assert.deepEqual(summarize("nope"), { items: [], values: {} });
});

test("summarize accepts host form { values: row }", () => {
  const row1 = captureReading(createInitialState({ massKg: 2, angleDeg: 30 }));
  const row2 = captureReading(createInitialState({ massKg: 3, angleDeg: 45 }));
  const summary = summarize([{ values: row1 }, { values: row2 }]);
  assert.ok(Array.isArray(summary.items));
  assert.ok(summary.items.length >= 1);
  assert.equal(typeof summary.values, "object");
  assert.equal(summary.values.trials, 2);
});

test("summarize accepts legacy raw rows", () => {
  const row1 = captureReading(createInitialState({ massKg: 2, angleDeg: 30 }));
  const row2 = captureReading(createInitialState({ massKg: 3, angleDeg: 45 }));
  const summary = summarize([row1, row2]);
  assert.ok(summary.items.length >= 1);
  assert.equal(summary.values.trials, 2);
});

test("summarize mixed host and legacy forms", () => {
  const row1 = captureReading(createInitialState({ massKg: 2, angleDeg: 30 }));
  const row2 = captureReading(createInitialState({ massKg: 3, angleDeg: 45 }));
  const summary = summarize([{ values: row1 }, row2]);
  assert.equal(summary.values.trials, 2);
  assert.ok(summary.items.length >= 1);
});

test("summarize filters rows without finite derived values", () => {
  const summary = summarize([{ foo: "bar" }, { values: null }, 42]);
  assert.deepEqual(summary, { items: [], values: {} });
});

test("summarize single trial produces range of zero", () => {
  const row = captureReading(createInitialState());
  const summary = summarize([{ values: row }]);
  assert.equal(summary.values.trials, 1);
  assert.equal(summary.values.range_normalForceN, 0);
  assert.equal(summary.values.range_limitingFrictionN, 0);
  assert.equal(summary.values.range_parallelWeightN, 0);
});

test("evaluate({}) returns valid defaults", () => {
  const d = evaluate({});
  assert.ok(Number.isFinite(d.normalForceN));
  assert.ok(Number.isFinite(d.limitingFrictionN));
  assert.ok(Number.isFinite(d.parallelWeightN));
  assert.ok(Array.isArray(d.faults));
});