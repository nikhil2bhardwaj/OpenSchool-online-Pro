import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const LAB = path.join(ROOT, "labs", "physics", "phy-12-meter-bridge");

test("meter bridge sim computes Wheatstone balance and resistivity", async () => {
  const mod = await import("../labs/physics/phy-12-meter-bridge/sim.js");
  const state = mod.createInitialState({ knownResistance: 10, balanceLength: 40 });
  const derived = mod.evaluate(state);
  assert.equal(derived.derived.X_ohm, 15);
  assert.ok(Math.abs(derived.derived.resistivity_ohm_m - 4.71238898038469e-7) < 1e-12);
  // null length equals balance length at balance
  assert.ok(Math.abs(derived.trueNullLength - 40) < 1e-9);
});

test("meter bridge sim guards null/invalid and resetFaults clears", async () => {
  const mod = await import("../labs/physics/phy-12-meter-bridge/sim.js");
  const s = mod.step(null, { type: "set", key: "balanceLength", value: 50 });
  assert.ok(s && typeof s === "object");
  const d = mod.evaluate(mod.createInitialState({ polarityReversed: true, looseContact: true }));
  assert.ok(Array.isArray(d.faults) && d.faults.length > 0);
  const cleared = mod.step(mod.createInitialState({ polarityReversed: true, looseContact: true }), { type: "resetFaults" });
  assert.equal(cleared.polarityReversed, false);
  assert.equal(cleared.looseContact, false);
});

test("meter bridge spec exposes 4 boolean toggles and worked_examples >= 2", () => {
  const spec = JSON.parse(fs.readFileSync(path.join(LAB, "spec.json"), "utf8"));
  const keys = spec.parameters.map((p) => p.key);
  for (const k of ["keyClosed", "polarityReversed", "looseContact", "jockeyScraped"]) {
    assert.ok(keys.includes(k), `missing toggle ${k}`);
  }
  assert.ok(Array.isArray(spec.worked_examples) && spec.worked_examples.length >= 2);
  assert.ok(Array.isArray(spec.qa_script_actions.fault_state));
  // fault_state should toggle a real fault (looseContact), not just stage record
  const joined = JSON.stringify(spec.qa_script_actions.fault_state);
  assert.ok(joined.includes("looseContact") || joined.includes("polarityReversed"), "fault_state must trigger a real fault");
});

test("meter bridge content v6/v7 include model_answer placeholders", () => {
  const content = JSON.parse(fs.readFileSync(path.join(LAB, "content.json"), "utf8"));
  const v6 = content.viva_bank.find((v) => v.id === "v6");
  const v7 = content.viva_bank.find((v) => v.id === "v7");
  assert.ok(v6 && v6.model_answer, "v6 missing model_answer");
  assert.ok(v7 && v7.model_answer, "v7 missing model_answer");
});

test("meter bridge view has no innerHTML and guards toast spam", () => {
  const src = fs.readFileSync(path.join(LAB, "view.js"), "utf8");
  assert.ok(!src.includes("innerHTML"), "view.js must not use innerHTML");
  // toast should be guarded by transition check
  assert.ok(src.includes("previousCriticalSignature"), "toast must be transition-guarded");
});

test("meter bridge view integrates 960x560 handle, loupe and canvas", () => {
  const src = fs.readFileSync(path.join(LAB, "view.js"), "utf8");
  assert.ok(src.includes('viewBox", "0 0 960 560"') || src.includes('setAttribute("viewBox", "0 0 960 560")'));
  assert.ok(src.includes("data-interactive-handle"));
  assert.ok(src.includes("data-loupe"));
  assert.ok(src.includes("canvas_utils"));
});