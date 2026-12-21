import test from "node:test";
import assert from "node:assert/strict";
import {
  CONSTANTS,
  createInitialState,
  step,
  evaluate,
  evaluateFaults,
  computeObservationRow,
  captureReading,
  summarize
} from "./sim.js";

const close = (actual, expected, tolerance = 1e-4) => {
  assert.ok(Number.isFinite(actual), `expected finite number, got ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} not within ${tolerance} of ${expected}`);
};

test("initial state is valid, JSON-serializable and immutable through step", () => {
  const initial = createInitialState();
  assert.equal(initial.knownResistance, 10);
  assert.equal(initial.balanceLength, 40);
  assert.equal(initial.wireLengthCm, 100);
  assert.equal(initial.pitchReading, 0);
  assert.equal(initial.circularDivision, 20);
  assert.equal(JSON.parse(JSON.stringify(initial)).knownResistance, 10);

  const snapshot = JSON.stringify(initial);
  const next = step(initial, { type: "set", key: "knownResistance", value: 25 });
  assert.notEqual(next, initial);
  assert.equal(initial.knownResistance, 10);
  assert.equal(next.knownResistance, 25);
  assert.equal(JSON.stringify(initial), snapshot);

  const tick = step(initial, 0.016);
  assert.notEqual(tick, initial);
  assert.deepEqual(tick, initial);
});

test("default bench is balanced with X = 15 ohm and zero-error-free screw gauge reading 0.20 mm", () => {
  const result = evaluate(createInitialState());
  close(result.trueNullLength, 40, 1e-9);
  close(result.readings.deflectionDiv, 0, 1e-9);
  assert.equal(result.atBalance, true);
  assert.equal(result.canLog, true);
  assert.equal(result.logBlockReason, "");
  assert.equal(result.faults.length, 0);
  close(result.diameterMm, 0.20, 1e-12);
  close(result.derived.X_ohm, 15, 1e-9);
  close(result.derived.ratio, 40 / 60, 1e-9);
  assert.equal(result.derived.xErrorPercent, 0);
});

test("meter bridge formula X = R(100 - l)/l matches analytical values", () => {
  const s1 = { ...createInitialState(), knownResistance: 20, balanceLength: 57.1 };
  const r1 = evaluate(s1);
  close(r1.trueNullLength, 20 * 100 / 35, 1e-9);
  close(r1.derived.X_ohm, 20 * (100 - 57.1) / 57.1, 1e-9);
  close(r1.derived.ratio, 57.1 / (100 - 57.1), 1e-9);
  assert.equal(r1.atBalance, true, "nearest 0.1 cm jockey position is within tolerance");
  assert.ok(r1.derived.xErrorPercent < 0.2);

  const s2 = { ...createInitialState(), knownResistance: 30, balanceLength: 66.7 };
  const r2 = evaluate(s2);
  close(r2.derived.X_ohm, 30 * (100 - 66.7) / 66.7, 1e-9);
  assert.equal(r2.atBalance, true);

  const s3 = { ...createInitialState(), knownResistance: 15, balanceLength: 50 };
  const r3 = evaluate(s3);
  close(r3.derived.X_ohm, 15, 1e-9);
  close(r3.derived.ratio, 1, 1e-9);
});

test("specific resistance rho = X pi d^2 / (4 L) matches analytical value", () => {
  const result = evaluate(createInitialState());
  const expected = 15 * Math.PI * (0.2e-3) ** 2 / 4 / 1;
  close(result.derived.resistivity_ohm_m, expected, 1e-12);
  close(result.derived.resistivity_ohm_m, CONSTANTS.TRUE_RESISTIVITY_OHM_M.value, 1e-12);
  assert.ok(result.derived.rhoErrorPercent < 1e-9, "floating-point percentage error is negligible");
  const row = computeObservationRow(createInitialState());
  close(Number(row.rho_ohm_m), expected, 1e-10);
  close(row.X_ohm, 15, 1e-9);
  close(row.diameter_mm, 0.2, 1e-9);
  close(row.L_cm, 100, 1e-9);
});

test("screw gauge least count and zero-error correction", () => {
  const positive = evaluate({ ...createInitialState(), zeroErrorMm: 0.01 });
  close(positive.diameterMm, 0.19, 1e-12);
  const negative = evaluate({ ...createInitialState(), zeroErrorMm: -0.01 });
  close(negative.diameterMm, 0.21, 1e-12);
  const pitch = evaluate({ ...createInitialState(), pitchReading: 1, circularDivision: 6, zeroErrorMm: 0 });
  close(pitch.diameterMm, 0.56, 1e-12);
  assert.equal(CONSTANTS.SCREW_GAUGE_LEAST_COUNT_MM.value, 0.01);
  close(computeObservationRow({ ...createInitialState(), pitchReading: 1, circularDivision: 6 }).diameter_mm, 0.56, 1e-9);
});

test("boundary values and division guards", () => {
  const atZero = evaluate({ ...createInitialState(), balanceLength: 0 });
  assert.equal(atZero.derived.X_ohm, null);
  assert.equal(atZero.derived.ratio, null);
  assert.equal(atZero.derived.resistivity_ohm_m, null);
  assert.equal(atZero.atBalance, false);
  assert.equal(atZero.canLog, false);
  assert.equal(computeObservationRow({ ...createInitialState(), balanceLength: 0 }), null);

  const atHundred = evaluate({ ...createInitialState(), balanceLength: 100 });
  assert.equal(atHundred.derived.X_ohm, null);
  assert.equal(atHundred.derived.ratio, null);
  assert.equal(atHundred.canLog, false);

  const clamped = step(createInitialState(), { type: "set", key: "knownResistance", value: 999 });
  assert.equal(clamped.knownResistance, 50);
  const clampedLow = step(createInitialState(), { type: "set", key: "knownResistance", value: -4 });
  assert.equal(clampedLow.knownResistance, 2);
  const clampedLength = step(createInitialState(), { type: "set", key: "balanceLength", value: 140 });
  assert.equal(clampedLength.balanceLength, 100);
  const divided = step(createInitialState(), { type: "set", key: "circularDivision", value: 99.7 });
  assert.equal(divided.circularDivision, 49);
  const negativeDivision = step(createInitialState(), { type: "set", key: "circularDivision", value: -3 });
  assert.equal(negativeDivision.circularDivision, 0);
  const zeroWire = evaluate({ ...createInitialState(), wireLengthCm: 0 });
  assert.ok(Number.isFinite(zeroWire.derived.resistivity_ohm_m), "sim clamps wire length to its valid range");
  assert.equal(step(createInitialState(), { type: "set", key: "wireLengthCm", value: 500 }).wireLengthCm, 150);
});

test("zero-diameter guard and non-integer input sanitisation", () => {
  const noDiameter = evaluate({ ...createInitialState(), pitchReading: 0, circularDivision: 0 });
  assert.equal(noDiameter.diameterMm, 0);
  assert.equal(noDiameter.derived.resistivity_ohm_m, null);
  assert.equal(noDiameter.derived.rhoErrorPercent, null);
  assert.ok(noDiameter.advisories.some((text) => text.includes("diameter")));
  const garbage = step(createInitialState(), { type: "set", key: "balanceLength", value: "abc" });
  assert.equal(garbage.balanceLength, 0);
  const unknownKey = step(createInitialState(), { type: "set", key: "trueUnknownResistance", value: 99 });
  assert.equal(unknownKey.trueUnknownResistance, 15, "hidden truth cannot be edited from the bench");
});

test("galvanometer pegging fault triggers far from null and clears near balance", () => {
  const far = evaluate({ ...createInitialState(), balanceLength: 5 });
  const pegged = evaluateFaults({ ...createInitialState(), balanceLength: 5 });
  assert.equal(far.pegged, true);
  assert.equal(far.atBalance, false);
  assert.ok(far.deflectionDiv <= -30);
  assert.ok(pegged.some((fault) => fault.code === "galvanometer_pegged_one_side"));
  assert.equal(far.canLog, false);

  const cleared = evaluate({ ...createInitialState(), balanceLength: 39.8 });
  assert.equal(cleared.pegged, false);
  assert.equal(cleared.atBalance, false);
  assert.ok(!cleared.faults.some((fault) => fault.code === "galvanometer_pegged_one_side"));
  assert.ok(cleared.logBlockReason.includes("null"));
});

test("reversed emf polarity fault triggers and clears cleanly", () => {
  const faultyState = step(createInitialState(), { type: "toggle", key: "polarityReversed" });
  const faulty = evaluate(faultyState);
  assert.ok(faulty.faults.some((fault) => fault.code === "reversed_emf_polarity" && fault.severity === "critical"));
  assert.equal(faulty.readings.deflectionDiv, -30);
  assert.equal(faulty.atBalance, false);
  assert.equal(faulty.canLog, false);
  assert.ok(faulty.logBlockReason.length > 0);

  const cleared = evaluate(step(faultyState, { type: "toggle", key: "polarityReversed" }));
  assert.equal(cleared.faults.length, 0);
  assert.equal(cleared.atBalance, true);
  assert.equal(cleared.canLog, true);
});

test("loose copper strip contact fault triggers and clears cleanly", () => {
  const faultyState = step(createInitialState(), { type: "toggle", key: "looseContact" });
  const faulty = evaluate(faultyState);
  const fault = faulty.faults.find((item) => item.code === "loose_copper_strip_contact");
  assert.ok(fault);
  assert.equal(fault.severity, "critical");
  assert.equal(faulty.atBalance, false);
  assert.notEqual(faulty.readings.deflectionDiv, 0);
  assert.equal(faulty.canLog, false);

  const cleared = evaluate(step(faultyState, { type: "toggle", key: "looseContact" }));
  assert.ok(!cleared.faults.some((item) => item.code === "loose_copper_strip_contact"));
  assert.equal(cleared.atBalance, true);
});

test("scraped jockey heating fault triggers drift and clears cleanly", () => {
  const faultyState = step(createInitialState(), { type: "toggle", key: "jockeyScraped" });
  const faulty = evaluate(faultyState);
  assert.ok(faulty.faults.some((fault) => fault.code === "jockey_scraped_wire_heating"));
  assert.notEqual(faulty.readings.deflectionDiv, 0);
  assert.equal(faulty.atBalance, false);
  assert.equal(faulty.canLog, false);

  const cleared = evaluate(step(faultyState, { type: "toggle", key: "jockeyScraped" }));
  assert.equal(cleared.faults.length, 0);
  assert.equal(cleared.atBalance, true);
});

test("open plug key gives a false zero deflection and clears when closed", () => {
  const openState = step(createInitialState(), { type: "toggle", key: "keyClosed" });
  const open = evaluate(openState);
  assert.equal(open.readings.deflectionDiv, 0);
  assert.ok(open.faults.some((fault) => fault.code === "key_open_no_current"));
  assert.equal(open.atBalance, false);
  assert.equal(open.canLog, false);
  assert.ok(open.logBlockReason.toLowerCase().includes("key"));

  const closed = evaluate(step(openState, { type: "toggle", key: "keyClosed" }));
  assert.equal(closed.faults.length, 0);
  assert.equal(closed.atBalance, true);
  assert.equal(closed.canLog, true);
});

test("balancing outside 30-70 cm raises an advisory but not a fault", () => {
  const state = { ...createInitialState(), knownResistance: 3, balanceLength: 16.7 };
  const result = evaluate(state);
  assert.equal(result.atBalance, true);
  assert.equal(result.inRecommendedWindow, false);
  assert.equal(result.faults.length, 0);
  assert.ok(result.advisories.length >= 1);
  assert.equal(result.canLog, true);
});

test("observation row and captureReading are identical and include every table column", () => {
  const state = { ...createInitialState(), knownResistance: 20, balanceLength: 57.1 };
  const row = computeObservationRow(state);
  assert.deepEqual(captureReading(state), row);
  for (const key of ["R_ohm", "l_cm", "ratio", "X_ohm", "diameter_mm", "L_cm", "rho_ohm_m"]) {
    assert.ok(Object.hasOwn(row, key), `missing ${key}`);
    assert.ok(row[key] !== null && Number.isFinite(Number(row[key])), `${key} should be finite`);
  }
  assert.equal(row.R_ohm, 20);
  assert.equal(row.l_cm, 57.1);
  assert.equal(typeof row.rho_ohm_m, "number");
  assert.ok(row.rho_ohm_m > 1e-7 && row.rho_ohm_m < 1e-6);
});

test("reset and jockey nudges behave predictably", () => {
  const moved = step(createInitialState(), { type: "jockey-adjust", delta: -0.3 });
  assert.equal(moved.balanceLength, 39.7);
  const clamped = step(createInitialState(), { type: "jockey-adjust", delta: 500 });
  assert.equal(clamped.balanceLength, 100);
  const reset = step(moved, { type: "reset" });
  assert.equal(reset.balanceLength, 40);
  assert.equal(reset.knownResistance, 10);
  const faulty = step(step(createInitialState(), { type: "toggle", key: "looseContact" }), { type: "toggle", key: "polarityReversed" });
  const cleared = step(faulty, { type: "resetFaults" });
  assert.equal(cleared.looseContact, false);
  assert.equal(cleared.polarityReversed, false);
  assert.equal(cleared.keyClosed, true);
  assert.equal(evaluate(cleared).faults.length, 0);
});

test("summarize aggregates logged trials and recovers X from the graph slope", () => {
  const states = [
    { ...createInitialState(), knownResistance: 10, balanceLength: 40 },
    { ...createInitialState(), knownResistance: 15, balanceLength: 50 },
    { ...createInitialState(), knownResistance: 20, balanceLength: 57.1 },
    { ...createInitialState(), knownResistance: 30, balanceLength: 66.7 }
  ];
  const trials = states.map((state) => ({ values: computeObservationRow(state) }));
  const summary = summarize(trials);
  assert.equal(summary.items.length, 3);
  assert.equal(summary.values.trials, 4);
  close(summary.values.X_ohm, (15 + 15 + 15.03 + 14.98) / 4, 1e-9);
  close(summary.values.rho_ohm_m, CONSTANTS.TRUE_RESISTIVITY_OHM_M.value, 2e-10);
  assert.ok(Math.abs(summary.fit.slope - 1 / 15) < 5e-4);
  assert.ok(summary.fit.r2 > 0.999);
  assert.ok(summary.items[2].value.endsWith("Ω"));
  assert.ok(Math.abs(parseFloat(summary.items[2].value) - 1 / summary.fit.slope) < 0.01);
  assert.deepEqual(summarize([]), { items: [], values: {}, fit: { slope: null, intercept: null, r2: null } });
  assert.equal(summarize([{ values: { X_ohm: null, rho_ohm_m: null } }]).items.length, 0);
});
