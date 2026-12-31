import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize, snapToStep } from "./sim.js";

test("default S=12, E=40 yields SI=23.1% and zero faults", () => {
  const d = evaluate({});
  assert.equal(d.stomatal_index_pct, 23.1);
  assert.equal(d.total_cells, 52);
  assert.equal(d.canLog, true);
});

test("both stomata mount faults emit synced codes and block logging", () => {
  let s = createInitialState();
  s = step(s, { type: "toggle", key: "upper_epidermis_fault" });
  s = step(s, { type: "toggle", key: "dried_mount_fault" });
  const d = evaluate(s);
  assert.deepEqual(
    d.faults.map((f) => f.code).sort(),
    ["dried_mount_missing_glycerine", "upper_epidermis_dicot_low_stomata"]
  );
  assert.equal(d.canLog, false);
  assert.equal(captureReading(s), null);
});

test("step(null) resets safely, symmetric snapToStep, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(-0.15, 0.1, -1, 1), -0.2);
  assert.equal(summarize([]).values.stomatal_index_pct, null);
  assert.equal(summarize({ stomatal_index_pct: 25.0, stomata_count: 20 }).values.stomatal_index_pct, 25.0);
});
