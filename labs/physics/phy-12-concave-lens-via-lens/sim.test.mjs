import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize } from "./sim.js";

test("default state gives u=+10, v=+20, f_c=-20 cm with zero faults", () => {
  const d = evaluate(createInitialState());
  assert.equal(d.uVirtualCm, 10);
  assert.equal(d.vImageCm, 20);
  assert.equal(d.fConcaveCm, -20);
  assert.equal(d.canLog, true);
  assert.deepEqual(evaluate({}).faults, []);
  assert.equal(evaluate({}).canLog, true);
});

test("u >= |f_c| triggers virtual_object_distance_exceeds_f_concave and resets cleanly", () => {
  const bad = step(createInitialState(), { type: "set", key: "lensSepCm", value: 8 });
  const db = evaluate(bad);
  assert.ok(db.faults.some((f) => f.code === "virtual_object_distance_exceeds_f_concave"));
  assert.equal(db.canLog, false);
  assert.equal(captureReading(bad), null);

  const fixed = step(bad, { type: "resetFaults" });
  assert.deepEqual(evaluate(fixed).faults, []);
  assert.equal(evaluate(fixed).canLog, true);
});

test("step(null) resets safely and clamps bounds", () => {
  const r = step(null, { type: "reset" });
  assert.equal(r.lensSepCm, 20);
  assert.equal(step(r, { type: "set", key: "lensSepCm", value: 999 }).lensSepCm, 28);
  assert.equal(step(r, { type: "set", key: "firstImagePosCm", value: 1 }).firstImagePosCm, 22);
  assert.equal(step(r, { type: "junk" }).firstImagePosCm, 30);
});

test("summarize recovers f_c = -20 cm and slope +1 across readings", () => {
  assert.equal(summarize([]).values.mean_f_concave_cm, null);
  assert.equal(summarize(null).fit, null);
  const r1 = captureReading(createInitialState());
  const r2 = captureReading(step(createInitialState(), { type: "set", key: "firstImagePosCm", value: 32 }));
  assert.equal(summarize(r1).values.mean_f_concave_cm, -20);
  const sum = summarize([{ values: r1 }, r2]);
  assert.equal(sum.values.mean_f_concave_cm, -20);
  assert.ok(Math.abs(sum.fit.slope - 1) < 0.02);
});
