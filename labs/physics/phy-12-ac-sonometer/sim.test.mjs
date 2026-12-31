import test from "node:test";
import assert from "node:assert/strict";
import { CONSTANTS, createInitialState, step, evaluate, captureReading, summarize, resonantLengthForMassCm } from "./sim.js";

test("default state hits exact 50 Hz resonance with zero faults and JSON serializability", () => {
  const s = createInitialState();
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
  const d = evaluate({});
  assert.deepEqual(d.faults, []);
  assert.equal(d.canLog, true);
  assert.equal(d.atResonance, true);
  assert.equal(d.paperRiderThrown, true);
  assert.ok(Math.abs(d.f_ac_hz - 50) < 0.2);
});

test("NCERT worked examples at M=1.0 kg (l=35 cm) and M=4.0 kg (l=70 cm) are exact", () => {
  assert.ok(Math.abs(resonantLengthForMassCm(1.0) - 35.0) < 1e-6);
  assert.ok(Math.abs(resonantLengthForMassCm(4.0) - 70.0) < 1e-6);
  const d1 = evaluate({ massKg: 1.0, bridgeDistanceCm: 35.0 });
  assert.equal(d1.n_wire_hz, 100);
  assert.equal(d1.f_ac_hz, 50);
  const d2 = evaluate({ massKg: 4.0, bridgeDistanceCm: 70.0 });
  assert.equal(d2.n_wire_hz, 100);
  assert.equal(d2.f_ac_hz, 50);
});

test("step immutability, null guards, fault triggers, and resetFaults", () => {
  const s0 = step(null, { type: "reset" });
  const s1 = step(s0, { type: "set", key: "massKg", value: 4.0 });
  assert.equal(s0.massKg, 2.0);
  assert.equal(s1.massKg, 4.0);
  assert.equal(step(s1, { type: "set", key: "bridgeDistanceCm", value: NaN }).bridgeDistanceCm, 49.5);

  const f2 = evaluate({ forgotFactorTwo: 1 });
  assert.ok(f2.faults.some((f) => f.code === "forgot_factor_of_two_ac_cycles"));
  assert.ok(f2.f_ac_hz > 95);
  assert.ok(!f2.faults.some((f) => f.code === "non_magnetic_brass_wire_no_resonance"));

  const brass = evaluate({ brassWireFault: 1 });
  assert.ok(brass.faults.some((f) => f.code === "non_magnetic_brass_wire_no_resonance"));
  assert.equal(brass.atResonance, false);
  assert.equal(brass.canLog, false);
  assert.equal(captureReading({ brassWireFault: 1 }), null);

  const reset = step({ forgotFactorTwo: 1, brassWireFault: 1, massKg: 4.0 }, { type: "resetFaults" });
  assert.equal(reset.forgotFactorTwo, 0);
  assert.equal(reset.brassWireFault, 0);
  assert.equal(reset.massKg, 4.0);
});

test("captureReading and summarize guard empty, null, undefined, single, and enveloped rows", () => {
  assert.equal(summarize([]).items.length, 0);
  assert.equal(summarize(null).items.length, 0);
  assert.equal(summarize(undefined).items.length, 0);
  const r1 = captureReading({ massKg: 1.0, bridgeDistanceCm: 35.0 });
  const r2 = captureReading({ massKg: 4.0, bridgeDistanceCm: 70.0 });
  assert.equal(summarize(r1).values.trial_count, 1);
  const sum = summarize([{ values: r1 }, r2]);
  assert.equal(sum.values.trial_count, 2);
  assert.equal(sum.values.mean_f_ac_hz, 50);
  assert.equal(CONSTANTS.TRUE_AC_FREQ_HZ.value, 50);
});
