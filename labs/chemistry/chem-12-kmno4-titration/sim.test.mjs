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
  summarize,
  simulationMeta
} from "./sim.js";

const close = (actual, expected, tolerance = 1e-6) => {
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} not within ${tolerance} of ${expected}`);
};

const solve = (overrides = {}) => {
  let state = createInitialState();
  for (const [key, value] of Object.entries(overrides || {})) {
    state = step(state, { type: "set", key, value });
  }
  if (!Object.prototype.hasOwnProperty.call(overrides || {}, "buretteReadingMl")) {
    state = step(state, { type: "set", key: "buretteReadingMl", value: 40 });
  }
  return state;
};

test("initial state is valid, immutable and in a clean prepared setup", () => {
  const s0 = createInitialState();
  const snapshot = JSON.stringify(s0);
  const d0 = evaluate(s0);
  assert.equal(d0.faults.length, 0);
  assert.equal(d0.atEndpoint, false);
  assert.equal(d0.canLog, false);
  assert.equal(d0.equivalenceVolumeMl, 40);
  assert.equal(computeObservationRow(s0), null);
  const s1 = step(s0, { type: "set", key: "buretteReadingMl", value: 20 });
  assert.equal(s0.buretteReadingMl, 0);
  assert.equal(s1.buretteReadingMl, 20);
  assert.equal(JSON.stringify(s0), snapshot);
  assert.equal(typeof step(s0, 0.016), "object");
  assert.equal(s0.standard, "oxalic");
  assert.equal(simulationMeta.id, "chem-12-kmno4-titration");
});

test("oxalic acid redox relation 2 M1 V1 = 5 M2 V2 gives 0.0200 M KMnO4 and 3.161 g/L", () => {
  const state = solve();
  const d = evaluate(state);
  assert.equal(d.atEndpoint, true);
  assert.equal(d.canLog, true);
  assert.equal(d.endpointState, "pale_pink");
  close(d.kmno4MolarityM, 0.02, 1e-12);
  close(d.kmno4StrengthGL, 0.02 * 158.034, 1e-9);
  const row = computeObservationRow(state);
  assert.equal(row.standard, "Oxalic acid");
  assert.equal(row.pipetteVolumeMl, 20);
  assert.equal(row.titreVolumeMl, 40);
  assert.equal(row.kmno4MolarityM, 0.02);
  assert.equal(row.kmno4StrengthGL, 3.161);
  assert.deepEqual(captureReading(state), row);
  assert.equal(CONSTANTS.STANDARD_OXALIC_MOLARITY_M.value, 0.1);
});

test("Mohr's salt relation M1 V1 = 5 M2 V2 gives 0.0200 M at 10.00 mL and scales with pipette volume", () => {
  const state = { ...createInitialState({ standard: "mohr" }), buretteReadingMl: 10 };
  const d = evaluate(state);
  assert.equal(d.standardLabel, "Mohr's salt");
  assert.equal(d.equivalenceVolumeMl, 10);
  assert.equal(d.canLog, true);
  close(d.kmno4MolarityM, 0.02, 1e-12);
  const row = computeObservationRow(state);
  assert.equal(row.standard, "Mohr's salt");
  assert.equal(row.titreVolumeMl, 10);
  assert.equal(row.kmno4MolarityM, 0.02);
  const scaled = { ...createInitialState({ standard: "mohr", pipetteVolumeMl: 25 }), buretteReadingMl: 12.5 };
  const dScaled = evaluate(scaled);
  assert.equal(dScaled.equivalenceVolumeMl, 12.5);
  assert.equal(dScaled.canLog, true);
  close(dScaled.kmno4MolarityM, 0.02, 1e-12);
});

test("Mohr's salt needs no warming while oxalic acid is blocked below 55 degrees C", () => {
  const coldMohr = { ...createInitialState({ standard: "mohr", temperatureC: 28 }), buretteReadingMl: 10 };
  assert.equal(evaluateFaults(coldMohr).length, 0);
  assert.equal(evaluate(coldMohr).canLog, true);

  const state = { ...createInitialState({ temperatureC: 30 }), buretteReadingMl: 40 };
  const faults = evaluateFaults(state);
  assert.equal(faults.length, 1);
  assert.equal(faults[0].code, "temperature_too_low_oxalic_slow");
  assert.equal(faults[0].severity, "critical");
  assert.equal(evaluate(state).canLog, false);
  assert.equal(computeObservationRow(state), null);
  const fixed = step(state, { type: "resetFaults" });
  assert.equal(fixed.temperatureC, 65);
  assert.equal(evaluateFaults(fixed).length, 0);
  assert.equal(evaluate(fixed).canLog, true);
});

test("missing dilute H2SO4 produces brown MnO2 fault and clears on resetFaults", () => {
  const state = { ...createInitialState(), acidAdded: false, buretteReadingMl: 20 };
  const d = evaluate(state);
  assert.equal(d.endpointState, "brown_mno2");
  assert.equal(d.flaskLabel, "Brown MnO2 — acid missing");
  const fault = evaluateFaults(state).find((f) => f.code === "missing_dilute_h2so4_brown_mno2");
  assert.ok(fault);
  assert.equal(fault.severity, "critical");
  assert.equal(d.canLog, false);
  assert.equal(computeObservationRow(state), null);
  const cleared = step(state, { type: "resetFaults" });
  assert.equal(cleared.acidAdded, true);
  assert.equal(evaluateFaults(cleared).some((f) => f.code === "missing_dilute_h2so4_brown_mno2"), false);
  // With acid restored, still mid-titration (colourless), so not loggable yet.
  assert.equal(evaluate(cleared).atEndpoint, false);
  const noAdd = { ...createInitialState(), acidAdded: false, buretteReadingMl: 0 };
  assert.equal(evaluateFaults(noAdd).length, 0);
  assert.equal(evaluate(noAdd).canLog, false);
});

test("endpoint window accepts pale pink and rejects under-titration and overshoot", () => {
  const lowerEdge = { ...createInitialState(), buretteReadingMl: 39.95 };
  assert.equal(evaluate(lowerEdge).endpointState, "pale_pink");
  assert.equal(evaluate(lowerEdge).canLog, true);
  const under = { ...createInitialState(), buretteReadingMl: 39.9 };
  assert.equal(evaluate(under).endpointState, "colourless");
  assert.equal(evaluate(under).atEndpoint, false);
  assert.match(evaluate(under).logBlockReason, /colourless/i);
  assert.equal(computeObservationRow(under), null);

  const upperEdge = { ...createInitialState(), buretteReadingMl: 40.3 };
  assert.equal(evaluate(upperEdge).endpointState, "pale_pink");
  assert.equal(evaluate(upperEdge).canLog, true);
  assert.equal(evaluate(upperEdge).excessMl, 0.3);

  const over = { ...createInitialState(), buretteReadingMl: 40.35 };
  const dOver = evaluate(over);
  assert.equal(dOver.endpointState, "deep_magenta");
  const fault = dOver.faults.find((f) => f.code === "endpoint_overshoot_deep_magenta");
  assert.ok(fault);
  assert.equal(fault.severity, "critical");
  assert.equal(dOver.canLog, false);
  assert.equal(computeObservationRow(over), null);
  const reset = step(over, { type: "resetFaults" });
  assert.equal(reset.buretteReadingMl, 0);
  assert.equal(evaluateFaults(reset).length, 0);
});

test("reading the lower meniscus of coloured KMnO4 raises a warning and a systematic positive offset", () => {
  const state = { ...createInitialState(), buretteReadingMl: 40, readingMode: "lower" };
  const d = evaluate(state);
  assert.equal(d.atEndpoint, true);
  assert.equal(d.canLog, true);
  assert.equal(d.meniscusOffsetMl, 0.3);
  assert.equal(d.reportedReadingMl, 40.3);
  assert.equal(d.titreVolumeMl, 40.3);
  close(d.kmno4MolarityM, 0.8 / 40.3, 1e-12);
  const faults = evaluateFaults(state);
  assert.equal(faults.length, 1);
  assert.equal(faults[0].code, "wrong_meniscus_read_upper_vs_lower");
  assert.equal(faults[0].severity, "warning");
  const row = computeObservationRow(state);
  assert.equal(row.finalReadingMl, 40.3);
  assert.ok(row.kmno4MolarityM < 0.02);
  const fixed = step(state, { type: "resetFaults" });
  assert.equal(fixed.readingMode, "upper");
  assert.equal(evaluateFaults(fixed).length, 0);
  assert.equal(computeObservationRow(fixed).kmno4MolarityM, 0.02);
  const zero = { ...createInitialState(), readingMode: "lower" };
  assert.equal(evaluateFaults(zero).length, 0);
  assert.equal(evaluate(zero).meniscusOffsetMl, 0);
});

test("step clamps, snaps to instrument resolution and handles toggles immutably", () => {
  const s0 = createInitialState();
  const snapBurette = step(s0, { type: "set", key: "buretteReadingMl", value: 40.03 });
  assert.equal(snapBurette.buretteReadingMl, 40.05);
  assert.equal(step(s0, { type: "set", key: "buretteReadingMl", value: 999 }).buretteReadingMl, 50);
  assert.equal(step(s0, { type: "set", key: "buretteReadingMl", value: -4 }).buretteReadingMl, 0);
  assert.equal(step(s0, { type: "set", key: "pipetteVolumeMl", value: 17 }).pipetteVolumeMl, 15);
  assert.equal(step(s0, { type: "set", key: "pipetteVolumeMl", value: 2 }).pipetteVolumeMl, 10);
  assert.equal(step(s0, { type: "set", key: "pipetteVolumeMl", value: 99 }).pipetteVolumeMl, 25);
  assert.equal(step(s0, { type: "set", key: "temperatureC", value: 10 }).temperatureC, 25);
  assert.equal(step(s0, { type: "set", key: "temperatureC", value: 300 }).temperatureC, 80);
  assert.equal(step(s0, { type: "toggle", key: "acidAdded" }).acidAdded, false);
  assert.equal(step(s0, { type: "toggle", key: "readingMode" }).readingMode, "lower");
  assert.equal(step(s0, { type: "toggle", key: "standard" }).standard, "mohr");
  assert.equal(step(s0, { type: "set", key: "standard", value: "bogus" }).standard, "oxalic");
  const dropped = step(s0, { type: "drop", delta: 0.05 });
  assert.equal(dropped.buretteReadingMl, 0.05);
  assert.equal(step(s0, { type: "drop", delta: -1 }).buretteReadingMl, 0);
  assert.equal(step(s0, { type: "reset" }).pipetteVolumeMl, 20);
  assert.equal(s0.buretteReadingMl, 0);
});

test("summarize recovers KMnO4 molarity from the titre-vs-pipette-volume slope", () => {
  const trials = [
    [10, 20],
    [15, 30],
    [20, 40],
    [25, 50]
  ].map(([pipetteVolumeMl, buretteReadingMl]) => {
    const state = { ...createInitialState({ pipetteVolumeMl }), buretteReadingMl };
    return { values: computeObservationRow(state) };
  });
  const summary = summarize(trials);
  assert.equal(summary.items.length, 3);
  assert.equal(summary.values.trials, 4);
  close(summary.values.kmno4MolarityM, 0.02, 1e-12);
  close(summary.values.kmno4StrengthGL, 3.16068, 1e-9);
  close(summary.fit.slope, 2, 1e-9);
  close(summary.fit.r2, 1, 1e-12);
  close(summary.values.molarityFromSlope, 0.02, 1e-12);
  assert.equal(summary.items[0].value, "0.0200 mol/L");
  assert.equal(summary.items[1].value, "3.161 g/L");

  const mohrTrials = [
    { ...createInitialState({ standard: "mohr", pipetteVolumeMl: 10 }), buretteReadingMl: 5 },
    { ...createInitialState({ standard: "mohr", pipetteVolumeMl: 20 }), buretteReadingMl: 10 }
  ].map((state) => ({ values: computeObservationRow(state) }));
  const mohrSummary = summarize(mohrTrials);
  close(mohrSummary.values.molarityFromSlope, 0.02, 1e-12);
  close(mohrSummary.fit.slope, 0.5, 1e-12);

  assert.deepEqual(summarize([]), { items: [], values: {}, fit: { slope: null, intercept: null, r2: null } });
  assert.equal(summarize([{ values: { kmno4MolarityM: null, titreVolumeMl: null } }]).items.length, 0);
  const single = summarize([{ values: computeObservationRow(solve()) }]);
  assert.equal(single.items.length, 3);
  assert.equal(single.items[2].value, "—");
});

test("boundary guards and stoichiometry verification", () => {
  // Out-of-range burette reading clamps to 0-50 mL
  const over = step(createInitialState(), { type: "set", key: "buretteReadingMl", value: 999 });
  assert.equal(over.buretteReadingMl, 50);
  const under = step(createInitialState(), { type: "set", key: "buretteReadingMl", value: -10 });
  assert.equal(under.buretteReadingMl, 0);

  // Stoichiometry: oxalic acid 0.1 M × 20 mL = 4. eq; KMnO4 0.02 M at V2=40 mL
  // Verify M2 = 2*M1*V1/(5*V2) = 2*0.1*20/(5*40) = 0.02 M
  const state = { ...createInitialState({ pipetteVolumeMl: 20 }), buretteReadingMl: 40 };
  const d = evaluate(state);
  assert.equal(d.atEndpoint, true);
  assert.equal(d.canLog, true);
  close(d.kmno4MolarityM, 0.02, 1e-12);
  close(d.kmno4StrengthGL, 0.02 * 158.034, 1e-9);

  // Mohr's salt: M1*V1 = 5*M2*V2 → M2 = M1*V1/(5*V2)
  // With M1=0.05, V1=10, V2=10 → M2 = 0.05*10/(5*10) = 0.01 M
  // Strength = 0.01 * 158.034 = 1.58034 g/L
  const mohrState = { ...createInitialState({ standard: "mohr", pipetteVolumeMl: 10 }), buretteReadingMl: 10 };
  const dMohr = evaluate(mohrState);
  assert.equal(dMohr.standardLabel, "Mohr's salt");
  close(dMohr.kmno4MolarityM, 0.01, 1e-12);
  close(dMohr.kmno4StrengthGL, 1.58034, 1e-4);

  // Verify wrong_meniscus_read_upper_vs_lower fault is suppressed when readingMode is "upper"
  const upperState = { ...createInitialState(), buretteReadingMl: 40, readingMode: "upper" };
  const upperFaults = evaluateFaults(upperState);
  assert.equal(upperFaults.length, 0, "Upper meniscus should not trigger wrong_meniscus_read_upper_vs_lower fault");

  // Verify the fault triggers when readingMode is "lower" with same reading
  const lowerState = { ...createInitialState(), buretteReadingMl: 40, readingMode: "lower" };
  const lowerFaults = evaluateFaults(lowerState);
  assert.equal(lowerFaults.length, 1);
  assert.equal(lowerFaults[0].code, "wrong_meniscus_read_upper_vs_lower");
});
