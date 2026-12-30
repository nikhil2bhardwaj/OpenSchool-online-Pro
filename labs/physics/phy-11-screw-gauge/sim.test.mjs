import test from "node:test";
import assert from "node:assert/strict";
import {
  createInitialState,
  step,
  evaluate,
  captureReading,
  computeObservationRow,
  summarize,
  CONSTANTS,
  computeScrewGaugeReading
} from "./sim.js";

test("initial state is valid and immutable", () => {
  const state = createInitialState();
  assert.equal(state.pitchReading, 10);
  assert.equal(state.circularDivision, 32);
  const copy = { ...state };
  step(state, 0.016);
  assert.deepEqual(state, copy);
});

test("screw gauge reading matches LC", () => {
  const state = createInitialState({ pitchReading: 10, circularDivision: 32, zeroError: 0, zeroCorrectionApplied: 1 });
  const derived = evaluate(state);
  assert.ok(Math.abs(derived.observedReadingMm - (10 * 0.5 + 32 * 0.01)) < 1e-9);
  assert.ok(Math.abs(derived.correctedReadingMm - 5.32) < 1e-9);
});

test("zero error correction", () => {
  const state = createInitialState({ pitchReading: 5, circularDivision: 10, zeroError: 0.01, zeroCorrectionApplied: 1 });
  const derived = evaluate(state);
  assert.ok(Math.abs(derived.correctedReadingMm - (2.5 + 0.1 - 0.01)) < 1e-9);
});

test("boundary values clamp", () => {
  let state = createInitialState({ pitchReading: 99, circularDivision: 99, zeroError: 9 });
  state = step(state, { type: "set", key: "pitchReading", value: 99 });
  state = step(state, { type: "set", key: "circularDivision", value: 99 });
  state = step(state, { type: "set", key: "zeroError", value: 9 });
  const derived = evaluate(state);
  assert.equal(state.pitchReading, 20);
  assert.equal(state.circularDivision, 49);
  assert.equal(state.zeroError, 0.05);
  assert.ok(Number.isFinite(derived.correctedReadingMm));
});

test("overtightening fault triggers and clears", () => {
  let state = createInitialState({ ratchetUsed: 0, overtightened: 1 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "overtightened_without_ratchet"));
  assert.equal(derived.canLog, false);
  state = step(state, { type: "set", key: "ratchetUsed", value: 1 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "overtightened_without_ratchet"));
});

test("backlash fault triggers and clears", () => {
  let state = createInitialState({ backlash: 1, backlashCompensated: 0 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "backlash_error_reverse_turn"));
  state = step(state, { type: "set", key: "backlashCompensated", value: 1 });
  derived = evaluate(state);
  assert.ok(!derived.faults.some((fault) => fault.code === "backlash_error_reverse_turn"));
});

test("zero-error sign flip fault triggers", () => {
  let state = createInitialState({ zeroErrorSignFlipped: 1 });
  let derived = evaluate(state);
  assert.ok(derived.faults.some((fault) => fault.code === "zero_error_sign_flip"));
});

test("computeObservationRow returns null when blocked", () => {
  const state = createInitialState({ ratchetUsed: 0, overtightened: 1 });
  assert.equal(computeObservationRow(state), null);
  const ok = createInitialState();
  assert.ok(computeObservationRow(ok));
});

test("captureReading matches evaluate", () => {
  const state = createInitialState();
  const derived = evaluate(state);
  const row = captureReading(state);
  assert.equal(row.correctedReadingMm, derived.correctedReadingMm);
});

test("step with numeric action is safe", () => {
  const state = createInitialState();
  const next = step(state, 0.016);
  assert.notEqual(next, state);
  assert.deepEqual(next, state);
});

test("signed zero error is subtracted for both signs", () => {
  for (const zeroError of [0.01, -0.01]) {
    const state = createInitialState({ pitchReading: 5, circularDivision: 10, zeroError, zeroCorrectionApplied: 1 });
    const derived = evaluate(state);
    assert.ok(Math.abs(derived.correctedReadingMm - (2.6 - zeroError)) < 1e-9);
    assert.equal(derived.zeroErrorSignFlipped, 0);
  }
});

test("uncorrected nonzero zero error and sign flip block logging", () => {
  const uncorrected = createInitialState({ zeroError: -0.01, zeroCorrectionApplied: 0 });
  assert.ok(evaluate(uncorrected).faults.some((fault) => fault.code === "uncorrected_zero_error"));
  assert.equal(captureReading(uncorrected), null);
  const flipped = createInitialState({ zeroError: 0.01, zeroErrorSignFlipped: 1 });
  assert.ok(evaluate(flipped).faults.some((fault) => fault.code === "zero_error_sign_flip"));
  assert.equal(captureReading(flipped), null);
  const cleared = step(flipped, { type: "resetFaults" });
  assert.equal(captureReading(cleared) !== null, true);
});

test("summary handles persisted and legacy trials and empty input", () => {
  assert.deepEqual(summarize([]), { items: [], values: {} });
  const summary = summarize([{ values: { correctedReadingMm: 5, observedReadingMm: 5.1 } }, { correctedReadingMm: 7, observedReadingMm: 7.1 }]);
  assert.equal(summary.values.correctedReadingMm, 6);
  assert.equal(summary.values.range_correctedReadingMm, 2);
  assert.ok(Array.isArray(summary.items));
});


test("zeroErrorSignFlipped distorts by 2*|ZE|", () => {
  const ze = 0.02;
  const base = createInitialState({ pitchReading: 5, circularDivision: 10, zeroError: ze, zeroCorrectionApplied: 1, zeroErrorSignFlipped: 0 });
  const flipped = createInitialState({ pitchReading: 5, circularDivision: 10, zeroError: ze, zeroCorrectionApplied: 1, zeroErrorSignFlipped: 1 });
  const d0 = evaluate(base);
  const d1 = evaluate(flipped);
  const diff = Math.abs(d1.correctedReadingMm - d0.correctedReadingMm);
  assert.ok(Math.abs(diff - 2 * Math.abs(ze)) < 1e-9, `diff ${diff}`);
});

test("computeScrewGaugeReading rollover", () => {
  const fn = computeScrewGaugeReading;
  assert.ok(typeof fn === "function");
  for (const obs of [0.499, 0.999, 1.999]) {
    const r = fn(obs, 0.5, 50);
    assert.equal(r.csr, 0, `csr for ${obs} = ${r.csr}`);
  }
});

test("evaluate({}) zero-fault default", () => {
  const d = evaluate({});
  assert.equal((d.faults || []).length, 0);
  assert.equal(d.canLog, true);
});

test("step(null) safe", () => {
  const next = step(null, { type: "set", key: "pitchReading", value: 4 });
  assert.ok(next && typeof next === "object");
});

test("summarize(singleObj) safe", () => {
  const row = captureReading(createInitialState());
  const s = summarize(row);
  assert.ok(s && Array.isArray(s.items));
});

test("snapToStep negative half-step symmetric", () => {
  const s1 = step(createInitialState(), { type: "set", key: "zeroError", value: -0.005 });
  assert.equal(s1.zeroError, -0.01);
  const s2 = step(createInitialState(), { type: "set", key: "zeroError", value: -0.004 });
  assert.ok(s2.zeroError === 0);
});
