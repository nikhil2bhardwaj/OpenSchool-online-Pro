import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize, snapToStep } from "./sim.js";

test("default onion peel 10x objective yields 100x total magnification and 1800 um field", () => {
  const d = evaluate({});
  assert.equal(d.total_magnification_x, 100);
  assert.equal(d.field_diameter_um, 1800);
  assert.equal(d.faults.length, 0);
  assert.equal(d.canLog, true);
});

test("all three mount faults emit synced codes and block logging", () => {
  let s = createInitialState();
  s = step(s, { type: "toggle", key: "folded_peel_fault" });
  s = step(s, { type: "toggle", key: "wrong_stain_fault" });
  s = step(s, { type: "toggle", key: "air_bubble_fault" });
  const d = evaluate(s);
  assert.deepEqual(
    d.faults.map((f) => f.code).sort(),
    ["air_bubble_artifact_coverslip", "folded_epidermal_peel", "wrong_stain_safranin_vs_methylene_blue"]
  );
  assert.equal(d.canLog, false);
  assert.equal(captureReading(s), null);
});

test("step(null) resets safely, symmetric snapToStep, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-0.15, 0.1, -1, 1), -0.2);
  assert.equal(snapToStep(0.15, 0.1, -1, 1), 0.2);
  assert.equal(summarize([]).values.total_magnification_x, null);
  assert.equal(summarize({ total_magnification_x: 400, field_diameter_um: 450 }).values.total_magnification_x, 400);
});
