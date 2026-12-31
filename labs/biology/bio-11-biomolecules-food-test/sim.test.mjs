import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize, snapToStep } from "./sim.js";

test("default reducing sugar Benedict's test at 90 C gives 640 nm brick red and zero faults", () => {
  const d = evaluate({});
  assert.equal(d.indicator_nm, 640);
  assert.equal(d.confidence_pct, 100);
  assert.equal(d.canLog, true);
});

test("both biomolecule faults emit synced codes and block logging", () => {
  let s = createInitialState();
  s = step(s, { type: "toggle", key: "unheated_benedicts_fault" });
  s = step(s, { type: "toggle", key: "sucrose_confusion_fault" });
  const d = evaluate(s);
  assert.deepEqual(
    d.faults.map((f) => f.code).sort(),
    ["sucrose_non_reducing_confusion", "unheated_benedicts_false_negative"]
  );
  assert.equal(d.canLog, false);
  assert.equal(captureReading(s), null);
});

test("step(null) resets safely, symmetric snapToStep, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-0.15, 0.1, -1, 1), -0.2);
  assert.equal(summarize([]).values.indicator_nm, null);
  assert.equal(summarize({ indicator_nm: 460, confidence_pct: 100 }).values.indicator_nm, 460);
});
