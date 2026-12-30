import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialState,
  step,
  evaluate,
  captureReading,
  computeObservationRow,
  summarize,
  CONSTANTS
} from "./sim.js";

test("initial state is valid and immutable", () => {
  const state = createInitialState();
  assert.equal(state.legSpacing, 50);
  assert.equal(state.height, 5);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("radius formula", () => {
  const state = createInitialState({ legSpacing: 50, height: 5, baseLevel: 1, backlash: 0, backlashCompensated: 1 });
  const derived = evaluate(state);
  const expected = (50 * 50) / (6 * 5) + 5 / 2;
  assert.ok(Math.abs(derived.radiusMm - expected) < 1e-2);
});

test("boundary values clamp", () => {
  let state = createInitialState({ legSpacing: 999, height: 0, baseLevel: 0, backlash: 9 });
  state = step(state, { type: "set", key: "legSpacing", value: 999 });
  state = step(state, { type: "set", key: "height", value: 0 });
  const derived = evaluate(state);
  assert.equal(state.legSpacing, 80);
  assert.equal(state.height, 0.1);
  assert.ok(Number.isFinite(derived.radiusMm));
});

test("uneven base fault triggers and clears", () => {
  let state = createInitialState({ baseLevel: 0 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "uneven_leg_base_plane"));
  state = step(state, { type: "set", key: "baseLevel", value: 1 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "uneven_leg_base_plane"));
});

test("backlash fault triggers and clears", () => {
  let state = createInitialState({ backlash: 1, backlashCompensated: 0 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "backlash_screw_play"));
  state = step(state, { type: "set", key: "backlashCompensated", value: 1 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "backlash_screw_play"));
});

test("computeObservationRow returns null when blocked", () => {
  const state = createInitialState({ baseLevel: 0 });
  assert.equal(computeObservationRow(state), null);
  const ok = createInitialState();
  assert.ok(computeObservationRow(ok));
});

test("captureReading matches evaluate", () => {
  const state = createInitialState();
  const derived = evaluate(state);
  const row = captureReading(state);
  assert.equal(row.radiusMm, derived.radiusMm);
});

test("step with numeric action is safe", () => {
  const state = createInitialState();
  const next = step(state, 0.016);
  assert.notEqual(next, state);
  assert.deepEqual(next, state);
});

test("summary handles persisted and legacy trials and empty input", () => {
  assert.deepEqual(summarize([]), { items: [], values: {} });
  const summary = summarize([{ values: { radiusMm: 100, heightMm: 5 } }, { radiusMm: 120, heightMm: 6 }]);
  assert.equal(summary.values.radiusMm, 110);
  assert.equal(summary.values.range_radiusMm, 20);
  assert.ok(Array.isArray(summary.items));
  assert.equal(summarize([{ radiusMm: 100, heightMm: 5 }]).values.radiusMm, 100);
});

test("snapToStep symmetric half-away-from-zero on flatGlassZeroMm", () => {
  // +0.05 -> +0.1, -0.05 -> -0.1 (step 0.01? use 0.1 step via height? test via evaluate clamp)
  // Test through step set on flatGlassZeroMm with step 0.01: 0.005 -> 0.01, -0.005 -> -0.01
  let state = createInitialState();
  state = step(state, { type: "set", key: "flatGlassZeroMm", value: 0.005 });
  assert.equal(state.flatGlassZeroMm, 0.01);
  state = createInitialState();
  state = step(state, { type: "set", key: "flatGlassZeroMm", value: -0.005 });
  assert.equal(state.flatGlassZeroMm, -0.01);
  // -0 normalized to 0
  state = createInitialState();
  state = step(state, { type: "set", key: "flatGlassZeroMm", value: -0 });
  assert.equal(state.flatGlassZeroMm, 0);
  assert.equal(Object.is(state.flatGlassZeroMm, -0), false);
});

test("step set rejects non-finite / non-numeric inputs", () => {
  const base = createInitialState({ height: 5 });
  for (const bad of [NaN, Infinity, -Infinity, null, "", "abc", true, false]) {
    const next = step(base, { type: "set", key: "height", value: bad });
    assert.equal(next.height, base.height, `rejected ${String(bad)}`);
  }
});

test("evaluate clamps out-of-range legSpacing, height, flatGlassZeroMm", () => {
  const d = evaluate(createInitialState({ legSpacing: 999, height: 999, flatGlassZeroMm: 999, flatGlassZeroApplied: 0 }));
  assert.equal(d.legSpacingMm, 80);
  assert.equal(d.heightMm, 10);
  assert.equal(d.flatGlassZeroMm, 1);
});

test("invalid effective height fault triggers, blocks canLog, clears via resetFaults", () => {
  const state = createInitialState({ height: 1, flatGlassZeroMm: 2, flatGlassZeroApplied: 1 });
  const derived = evaluate(state);
  assert.ok(derived.faults.some((f) => f.code === "invalid_effective_height"));
  assert.equal(derived.canLog, false);
  assert.ok(Number.isFinite(derived.radiusMm));
  assert.ok(!Number.isNaN(derived.radiusMm));
  const cleared = step(state, { type: "resetFaults" });
  assert.equal(evaluate(cleared).faults.some((f) => f.code === "invalid_effective_height"), false);
});

test("evaluate({}) returns no faults", () => {
  const d = evaluate({});
  assert.deepEqual(d.faults, []);
  assert.equal(d.canLog, true);
});

test("observation rows include every spec and graph key", async () => {
  const { readFile } = await import("node:fs/promises");
  const spec = JSON.parse(await readFile(new URL("./spec.json", import.meta.url), "utf8"));
  const row = captureReading(createInitialState());
  const required = spec.observation_table.columns.map((column) => column.key);
  if (spec.graph.enabled) required.push(spec.graph.x_key, spec.graph.y_key);
  for (const key of required) assert.ok(Object.hasOwn(row, key), `missing ${key}`);
});
