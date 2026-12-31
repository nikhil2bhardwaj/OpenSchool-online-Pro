import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize } from "./sim.js";

test("default state gives x_i=30, x_m=10, R=20, f=+10 cm with zero faults", () => {
  const d = evaluate(createInitialState());
  assert.equal(d.xImageCm, 30);
  assert.equal(d.xMirrorCm, 10);
  assert.equal(d.radiusCm, 20);
  assert.equal(d.focalLengthCm, 10);
  assert.equal(d.canLog, true);
  assert.deepEqual(evaluate({}).faults, []);
  assert.equal(evaluate({}).canLog, true);
});

test("gap >= x_image triggers lens_mirror_gap_exceeds_image_distance and blocks logging", () => {
  const bad = step(createInitialState(), { type: "set", key: "lensMirrorGapCm", value: 34 });
  const db = evaluate(bad);
  assert.ok(db.faults.some((f) => f.code === "lens_mirror_gap_exceeds_image_distance"));
  assert.equal(db.canLog, false);
  assert.equal(captureReading(bad), null);

  const fixed = step(bad, { type: "resetFaults" });
  assert.deepEqual(evaluate(fixed).faults, []);
  assert.equal(evaluate(fixed).canLog, true);
});

test("step(null) resets safely and clamps bounds", () => {
  const r = step(null, { type: "reset" });
  assert.equal(r.lensMirrorGapCm, 10);
  assert.equal(step(r, { type: "set", key: "lensMirrorGapCm", value: 999 }).lensMirrorGapCm, 40);
  assert.equal(step(r, { type: "set", key: "objectDistCm", value: 1 }).objectDistCm, 20);
  assert.equal(step(r, { type: "junk" }).objectDistCm, 30);
});

test("summarize handles empty, single, and multi-row enveloped readings", () => {
  assert.equal(summarize([]).values.mean_focal_length_cm, null);
  assert.equal(summarize(null).fit, null);
  const r1 = captureReading(createInitialState());
  const s2 = step(step(createInitialState(), { type: "set", key: "objectDistCm", value: 24 }), { type: "set", key: "lensMirrorGapCm", value: 20 });
  const r2 = captureReading(s2);
  assert.equal(summarize(r1).values.mean_focal_length_cm, 10);
  const sum = summarize([{ values: r1 }, r2]);
  assert.ok(Math.abs(sum.values.mean_focal_length_cm - 10) < 0.05);
  assert.ok(sum.fit !== null);
});
