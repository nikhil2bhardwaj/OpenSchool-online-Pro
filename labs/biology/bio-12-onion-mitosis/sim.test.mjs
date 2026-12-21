// Node native test runner: node --test labs/biology/bio-12-onion-mitosis/sim.test.mjs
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
  computeFieldCells,
  fieldRadiusUm,
  summarize
} from "./sim.js";

const near = (actual, expected, tolerance = 1e-4) => {
  assert.ok(Number.isFinite(actual), `expected finite number, got ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tolerance, `expected ${actual} to be within ${tolerance} of ${expected}`);
};

test("initial state is valid, immutable and JSON serializable", () => {
  const state = createInitialState();
  assert.equal(state.eyepiece, 10);
  assert.equal(state.objective, 40);
  assert.equal(state.fineFocus, 0.5);
  assert.equal(state.stainMinutes, CONSTANTS.ACETOCARMINE_OPTIMAL_MIN.value);
  assert.equal(state.coverslipMode, "angled");
  assert.equal(state.slideCracked, false);
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);

  const snapshot = JSON.stringify(state);
  const next = step(state, { type: "set", key: "stageX", value: 2 });
  assert.notEqual(next, state);
  assert.equal(JSON.stringify(state), snapshot, "step must never mutate its input state");
  const tick = step(state, 0.016);
  assert.deepEqual(tick, state);
  assert.notEqual(tick, state);
});

test("initial bench field is countable and shows multiple mitotic stages", () => {
  const state = createInitialState();
  const d = evaluate(state);
  assert.equal(d.canLog, true);
  assert.equal(d.logBlockReason, null);
  assert.equal(d.faults.length, 0);
  assert.equal(d.zone, "meristem");
  assert.equal(d.totalMagnification, 400);
  assert.ok(d.totalCells >= 15);
  assert.ok(d.dividingCells >= 3);
  assert.ok(d.prophaseCells >= 1 && d.metaphaseCells >= 1 && d.anaphaseCells >= 1);
  const row = computeObservationRow(state);
  assert.ok(row);
  assert.deepEqual(captureReading(state), row);
});

test("total magnification follows Eyepiece x Objective for every standard combination", () => {
  const cases = [
    [10, 40, 400],
    [15, 40, 600],
    [10, 100, 1000],
    [15, 100, 1500]
  ];
  for (const [eyepiece, objective, expected] of cases) {
    const state = createInitialState({ eyepiece, objective });
    const d = evaluate(state);
    assert.equal(d.totalMagnification, eyepiece * objective);
    assert.equal(d.totalMagnification, expected);
  }
  // Unsupported slider values snap to the nearest real eyepiece / objective.
  assert.equal(evaluate(createInitialState({ eyepiece: 12 })).totalMagnification, 400);
  assert.equal(evaluate(createInitialState({ eyepiece: 14 })).totalMagnification, 600);
  assert.equal(evaluate(createInitialState({ objective: 90 })).totalMagnification, 1000);
  assert.equal(evaluate(createInitialState({ objective: 35 })).totalMagnification, 400);
});

test("mitotic index equals dividing cells over total cells times 100", () => {
  const state = createInitialState();
  const d = evaluate(state);
  const sumPhases = d.prophaseCells + d.metaphaseCells + d.anaphaseCells + d.telophaseCells + d.interphaseCells;
  assert.equal(sumPhases, d.totalCells);
  assert.equal(d.dividingCells, d.prophaseCells + d.metaphaseCells + d.anaphaseCells + d.telophaseCells);
  near(d.mitoticIndexPct, (d.dividingCells / d.totalCells) * 100, 1e-9);
  near(d.mitoticIndexPct, (4 / 18) * 100, 1e-4);
  const row = computeObservationRow(state);
  near(row.mitoticIndexPct, 22.22, 1e-2);

  // Phase shares of dividing cells must sum to 100%.
  const shareSum = d.phaseShares.prophase + d.phaseShares.metaphase + d.phaseShares.anaphase + d.phaseShares.telophase;
  near(shareSum, 100, 1e-9);
});

test("field radius shrinks inversely with magnification and 1000x fields are too small to score", () => {
  near(fieldRadiusUm(10, 40), 45, 1e-9);
  near(fieldRadiusUm(15, 40), 30, 1e-9);
  near(fieldRadiusUm(10, 100), 18, 1e-9);
  near(fieldRadiusUm(15, 100), 12, 1e-9);

  const mag400 = evaluate(createInitialState({ eyepiece: 10, objective: 40 }));
  const mag1000 = evaluate(createInitialState({ eyepiece: 10, objective: 100 }));
  assert.ok(mag1000.totalCells < mag400.totalCells);
  assert.equal(mag1000.canLog, false);
  assert.match(mag1000.logBlockReason, /representative field/i);
  assert.equal(computeObservationRow(createInitialState({ objective: 100 })), null);

  const mag600 = evaluate(createInitialState({ eyepiece: 15, objective: 40 }));
  assert.ok(mag600.totalCells >= CONSTANTS.MIN_CELLS_TO_COUNT.value);
  assert.equal(mag600.canLog, true);
});

test("only meristem cells divide; elongation fields give a zero mitotic index", () => {
  for (const stageX of [-5, 0, 4]) {
    const d = evaluate(createInitialState({ stageX, stageY: -5 }));
    assert.equal(d.zone, "elongation");
    assert.equal(d.dividingCells, 0);
    assert.equal(d.mitoticIndexPct, 0);
    assert.equal(d.interphaseCells, d.totalCells);
    assert.equal(d.canLog, true);
    assert.ok(d.fieldCells.every((cell) => cell.phase === "interphase"));
  }
  const boundary = evaluate(createInitialState({ stageX: 0, stageY: 0 }));
  assert.equal(boundary.zone, "boundary");
});

test("focus plane is sharp at 0.50 and tolerance tightens at high magnification", () => {
  const sharp = evaluate(createInitialState({ fineFocus: 0.5 }));
  assert.equal(sharp.inFocus, true);
  near(sharp.focusTolerance, CONSTANTS.FOCUS_TOLERANCE_400X.value, 1e-9);

  const at400 = evaluate(createInitialState({ fineFocus: 0.44, eyepiece: 10, objective: 40 }));
  assert.equal(at400.inFocus, true);
  assert.equal(computeObservationRow(createInitialState({ fineFocus: 0.44, eyepiece: 10, objective: 40 })) !== null, true);

  const at1000 = evaluate(createInitialState({ fineFocus: 0.44, eyepiece: 10, objective: 100 }));
  assert.ok(at1000.focusTolerance < at400.focusTolerance);
  assert.equal(at1000.inFocus, false);
  assert.match(at1000.logBlockReason, /focus/i);

  const blurred = evaluate(createInitialState({ fineFocus: 0.8 }));
  assert.equal(blurred.inFocus, false);
  assert.equal(blurred.canLog, false);
  assert.equal(computeObservationRow(createInitialState({ fineFocus: 0.8 })), null);
});

test("coarse knob at high power cracks the slide and clears on resetFaults", () => {
  const initial = createInitialState();
  const cracked = step(initial, { type: "coarseKnob" });
  assert.equal(cracked.slideCracked, true);
  assert.equal(initial.slideCracked, false, "input state must stay immutable");
  const d = evaluate(cracked);
  assert.equal(d.cracked, true);
  assert.equal(d.canLog, false);
  assert.ok(d.faults.some((fault) => fault.code === "coarse_knob_crash_40x_slide_crack" && fault.severity === "critical"));
  assert.equal(computeObservationRow(cracked), null);
  assert.equal(captureReading(cracked), null);

  const reset = step(cracked, { type: "resetFaults" });
  assert.equal(reset.slideCracked, false);
  assert.equal(evaluate(reset).faults.length, 0);
  assert.ok(evaluate(reset).canLog);
  assert.deepEqual(evaluateFaults(reset), []);
});

test("dropped coverslip traps an air bubble and clears cleanly", () => {
  const initial = createInitialState();
  const bubbled = step(initial, { type: "set", key: "coverslipMode", value: "dropped" });
  assert.equal(bubbled.coverslipMode, "dropped");
  const d = evaluate(bubbled);
  assert.equal(d.bubble, true);
  assert.equal(d.canLog, false);
  assert.deepEqual(d.faults.map((fault) => fault.code), ["air_bubble_artifact_coverslip"]);
  assert.equal(computeObservationRow(bubbled), null);

  const reset = step(bubbled, { type: "resetFaults" });
  assert.equal(reset.coverslipMode, "angled");
  assert.equal(evaluate(reset).faults.length, 0);
  assert.ok(evaluate(reset).canLog);
});

test("acetocarmine overstaining threshold is 6 minutes and resets to optimal 4 minutes", () => {
  const atLimit = evaluate(createInitialState({ stainMinutes: 6 }));
  assert.equal(atLimit.overstained, false);
  assert.equal(atLimit.faults.length, 0);
  assert.equal(atLimit.canLog, true);

  const over = createInitialState({ stainMinutes: 6.5 });
  const d = evaluate(over);
  assert.equal(d.overstained, true);
  assert.equal(d.canLog, false);
  assert.deepEqual(d.faults.map((fault) => fault.code), ["overstained_acetocarmine_low_contrast"]);
  assert.equal(computeObservationRow(over), null);

  const reset = step(over, { type: "resetFaults" });
  assert.equal(reset.stainMinutes, CONSTANTS.ACETOCARMINE_OPTIMAL_MIN.value);
  assert.equal(evaluate(reset).faults.length, 0);
  assert.equal(evaluate(reset).canLog, true);
});

test("all three fault conditions stack and reset together", () => {
  let state = createInitialState({ stainMinutes: 8, coverslipMode: "dropped" });
  state = step(state, { type: "coarseKnob" });
  const d = evaluate(state);
  assert.deepEqual(
    d.faults.map((fault) => fault.code).sort(),
    [
      "air_bubble_artifact_coverslip",
      "coarse_knob_crash_40x_slide_crack",
      "overstained_acetocarmine_low_contrast"
    ]
  );
  assert.equal(computeObservationRow(state), null);
  const reset = step(state, { type: "resetFaults" });
  assert.equal(evaluate(reset).faults.length, 0);
  assert.ok(evaluate(reset).canLog);
});

test("inputs clamp and snap to documented bounds without division or NaN leaks", () => {
  const extremes = [
    ["stageX", 99, 10],
    ["stageX", -99, -10],
    ["stageX", 1.26, 1.5],
    ["stageY", 99, 10],
    ["stageY", -99, -10],
    ["fineFocus", -5, 0],
    ["fineFocus", 9, 1],
    ["fineFocus", 0.333, 0.33],
    ["stainMinutes", 0, 1],
    ["stainMinutes", 99, 10]
  ];
  for (const [key, input, expected] of extremes) {
    const next = step(createInitialState(), { type: "set", key, value: input });
    assert.equal(next[key], expected, `${key}=${input}`);
    const d = evaluate(next);
    assert.ok(Number.isFinite(d.mitoticIndexPct));
    assert.ok(d.totalCells >= 0);
  }
  const huge = evaluate({ ...createInitialState(), stageX: 1e9, stageY: -1e9, fineFocus: NaN });
  assert.ok(Number.isFinite(huge.mitoticIndexPct));
  assert.ok(Number.isFinite(huge.totalMagnification));
});

test("field cells and counts are deterministic for identical states", () => {
  const state = createInitialState();
  const first = evaluate(state);
  const second = evaluate({ ...state });
  assert.deepEqual(computeFieldCells(state), computeFieldCells({ ...state }));
  assert.deepEqual(first.fieldCells, second.fieldCells);
  assert.equal(first.totalCells, second.totalCells);
  assert.equal(first.dividingCells, second.dividingCells);
  const meristemCell = first.fieldCells.find((cell) => cell.phase !== "interphase");
  assert.ok(meristemCell && meristemCell.meristem === true);
  assert.ok(meristemCell.x >= -1 && meristemCell.x <= 1 && meristemCell.y >= -1 && meristemCell.y <= 1);
  assert.ok(first.fieldCells.every((cell) => Math.hypot(cell.x, cell.y) <= 0.82 + 1e-9));
});

test("summarize pools four logged fields into mitotic index, dominant phase and graph slope", () => {
  const specs = [
    { stageX: 8, stageY: 6.5 },   // 18 cells, P1 M1 A2, D=4
    { stageX: -1, stageY: 6 },    // 19 cells, P1 M1 A1, D=3
    { stageX: 2.5, stageY: 5.5 }, // 18 cells, P2 T1, D=3
    { stageX: 4.5, stageY: 6 }    // 21 cells, P2 T2, D=4
  ];
  const trials = specs.map((spec) => ({ values: computeObservationRow(createInitialState(spec)) }));
  assert.ok(trials.every((trial) => trial.values));
  const summary = summarize(trials);
  assert.equal(summary.values.totalCells, 76);
  assert.equal(summary.values.dividingCells, 14);
  near(summary.values.mitoticIndexPct, (14 / 76) * 100, 0.01);
  assert.equal(summary.values.magnification, 400);
  assert.equal(summary.values.dominantPhase, "Prophase");
  near(summary.values.prophaseSharePct, (6 / 14) * 100, 0.1);
  near(summary.fit.slope, 1 / 6, 1e-4);
  near(summary.values.slope, 0.16667, 1e-4);
  assert.equal(summary.items.length, 3);
  assert.match(summary.items[0].value, /%$/);

  assert.deepEqual(summarize([]), { items: [], values: {}, fit: { slope: null, intercept: null, r2: null } });
  const single = summarize([trials[0]]);
  assert.equal(single.fit.slope, null);
  assert.equal(single.items.length, 3);
});
