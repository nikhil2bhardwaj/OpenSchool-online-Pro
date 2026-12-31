import test from "node:test";
import assert from "node:assert/strict";
import { createInitialState, evaluate, step, captureReading, summarize, snapToStep } from "./sim.js";

test("default displacement reaction Fe + CuSO4 gives +5.2 C and zero faults", () => {
  const r = evaluate({});
  assert.equal(r.reaction_type, "Displacement");
  assert.equal(r.delta_t_c, 5.2);
  assert.deepEqual(r.faults, []);
  assert.equal(r.canLog, true);
  assert.equal(captureReading(createInitialState()).delta_t_c, 5.2);
});

test("both faults emit synced codes and block logging", () => {
  const f1 = evaluate({ oxidized_nail_fault: 1 });
  assert.equal(f1.faults[0].code, "oxidized_iron_nail_slow_displacement");
  assert.equal(f1.canLog, false);
  const f2 = evaluate({ reaction_index: 1, overheat_so2_fault: 1 });
  assert.equal(f2.faults[0].code, "overheating_feso4_so2_warning");
  assert.equal(f2.canLog, false);
});

test("step(null) resets safely, snapToStep symmetric, summarize guards", () => {
  assert.deepEqual(step(null, { type: "reset" }), createInitialState());
  assert.equal(snapToStep(1.25, 0.5, -5, 5), 1.5);
  assert.equal(snapToStep(-1.25, 0.5, -5, 5), -1.5);
  assert.equal(summarize([]).values.delta_t_c, null);
  assert.equal(summarize(evaluate({ reaction_index: 0 })).values.delta_t_c, 12.5);
});
