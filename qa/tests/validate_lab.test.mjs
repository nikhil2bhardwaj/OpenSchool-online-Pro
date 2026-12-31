import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import {
  checkReducerImmutability,
  checkObservationRow,
  discoverAllLabs,
  findDuplicateJsonKeys,
  parseArgs,
  readJson,
  resolveLabDir,
  scanVivaValue,
  validateContent,
  validateManifest,
  validateSimContract,
  validateSpecStructure
} from "../validate_lab.mjs";
import { checkImports, parseModuleSyntax, stripComments } from "../check_imports.mjs";
import {
  expectedThresholdForTarget,
  validateVisionReport,
  validateVisionReports
} from "../validate_vision_report.mjs";

function manifestFixture() {
  return {
    instrument_registry: { mechanics: ["VernierCaliper"] },
    labs: [{
      id: "phy-11-example",
      instruments: ["VernierCaliper"]
    }]
  };
}

function specFixture() {
  return {
    id: "phy-11-example",
    title: "Example measurement lab",
    class: 11,
    subject: "physics",
    chapter: "Units and Measurements",
    aim: "Measure a length and calculate its derived value accurately.",
    parameters: [{ key: "length" }],
    outputs: [{ key: "diameter", label: "Diameter", unit: "cm", precision: 2 }],
    equations: [{ id: "L", expression: "L = 2 * length", latex: "L=2l", variables: ["L", "length"] }],
    observation_table: {
      columns: [{ key: "length" }, { key: "diameter" }]
    },
    graph: { enabled: true, x_key: "length", y_key: "diameter" },
    instruments: ["VernierCaliper"]
  };
}

function contentFixture() {
  return {
    lab_id: "phy-11-example",
    ncert_reference: {
      class: 11,
      chapter: "Units and Measurements",
      rationalized_2026_verified: true
    },
    concept_primer: {
      hook: "A useful hook.",
      core_intuition: "A substantive explanation of the measurement and its calculation.",
      equation_ids: ["L"],
      sign_convention_note: "Measure in the stated direction.",
      key_takeaways: ["First point", "Second point", "Third point"]
    },
    apparatus_checklist: [
      { name: "Caliper", role: "Measures diameter", range_or_spec: "0-10 cm" },
      { name: "Sample", role: "Provides the specimen", range_or_spec: "One cylinder" }
    ],
    procedure_steps: [
      "Check the instrument zero.",
      "Measure the specimen.",
      "Record the reading.",
      "Calculate the result."
    ],
    precautions: ["Avoid parallax.", "Use the ratchet.", "Record units."],
    sources_of_error: ["Zero error.", "Parallax."],
    worked_example: {
      given: { length: 2 },
      steps: ["Substitute the length.", "Calculate the answer."],
      final_answer: 4,
      unit: "cm"
    },
    viva_bank: Array.from({ length: 6 }, (_, index) => ({
      id: `v${index + 1}`,
      question: index === 0
        ? "What is your latest length, {{latest.length}} cm?"
        : "Explain the measurement without student data.",
      model_answer: index === 0
        ? "The result scope may contain {{result.diameter}}."
        : "Explain the principle carefully.",
      uses_student_readings: index === 0,
      expected_concepts: ["measurement", "units"],
      difficulty: "foundation"
    })),
    exam_traps: ["CBSE Board", "JEE Main", "NEET"].map((exam_tag) => ({
      exam_tag,
      misconception: "A common misconception.",
      correction: "Use the correct relationship.",
      quick_check: "Check the units."
    }))
  };
}

test("duplicate JSON scanner reports nested keys and exact paths", () => {
  const source = `{
    "id": "one",
    "nested": {
      "id": "two",
      "id": "three"
    },
    "items": [{"key": 1}, {"key": 2, "key": 3}],
    "text": " braces { [ ] and \\" escaped quotes are not keys"
  }`;
  const duplicates = findDuplicateJsonKeys(source);
  assert.deepEqual(duplicates.map(({ key, path }) => ({ key, path })), [
    { key: "id", path: "$.nested.id" },
    { key: "key", path: "$.items[1].key" }
  ]);
  assert.ok(duplicates.every((duplicate) => Number.isInteger(duplicate.offset)));

  const valid = findDuplicateJsonKeys('{"a":{"b":[1,true,null,"}"]},"a2":"x"}');
  assert.deepEqual(valid, []);
});

test("readJson reports exact file, key, line and column for duplicates", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "opencode-duplicate-json-"));
  const file = path.join(directory, "spec.json");
  fs.writeFileSync(file, '{\n  "id": "first",\n  "id": "second"\n}');
  const errors = [];
  const parsed = readJson(file, errors, directory);
  assert.equal(parsed.id, "second");
  assert.equal(errors.length, 1);
  assert.match(errors[0], /spec\.json/);
  assert.match(errors[0], /"id"/);
  assert.match(errors[0], /\$\.id/);
  assert.match(errors[0], /line 3, column 3/);
  fs.rmSync(directory, { recursive: true, force: true });
});

test("spec graph keys must be observation columns and parameter keys unique", () => {
  const spec = specFixture();
  spec.graph.y_key = "missing";
  spec.parameters.push({ key: "length" });
  const errors = [];
  validateSpecStructure(spec, errors);
  assert.ok(errors.some((error) => error.includes('graph.y_key="missing"')));
  assert.ok(errors.some((error) => error.includes('duplicate parameter key "length"')));
});

test("observation rows include every table and enabled graph key", () => {
  const errors = [];
  checkObservationRow({ length: 2 }, specFixture(), "captureReading()", errors);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /"diameter"/);

  const disabledGraph = specFixture();
  disabledGraph.graph = { enabled: false };
  const noError = [];
  checkObservationRow({ length: 2, diameter: 3 }, disabledGraph, "captureReading()", noError);
  assert.deepEqual(noError, []);
});

test("dynamic viva placeholders allow latest, result and mean only", () => {
  const errors = [];
  const count = scanVivaValue("Latest {{latest.x}}, mean {{mean.y}}, result {{result.z}}", "viva", errors);
  scanVivaValue("Bad {{history.x}} and malformed {{latest}}", "viva", errors);
  assert.equal(count, 3);
  assert.ok(errors.some((error) => error.includes('{{history.x}}')));
  assert.ok(errors.some((error) => error.includes('{{latest}}')));
});

test("content validation requires substantive examples and reading placeholders", () => {
  const spec = specFixture();
  const content = contentFixture();
  const validErrors = [];
  validateContent(content, spec, validErrors);
  assert.deepEqual(validErrors, []);

  const invalid = structuredClone(content);
  invalid.concept_primer = {};
  invalid.worked_example = { given: {}, steps: [], final_answer: null, unit: "" };
  invalid.viva_bank[0].uses_student_readings = true;
  invalid.viva_bank[0].question = "A static question without student data";
  invalid.viva_bank[0].model_answer = "Also static";
  for (let index = 1; index < invalid.viva_bank.length; index += 1) {
    invalid.viva_bank[index].uses_student_readings = false;
  }
  const invalidErrors = [];
  validateContent(invalid, spec, invalidErrors);
  assert.ok(invalidErrors.some((error) => error.includes("concept_primer must be a nonempty object")));
  assert.ok(invalidErrors.some((error) => error.includes("worked_example.steps")));
  assert.ok(invalidErrors.some((error) => error.includes("dynamic placeholder")));
});

test("sim contract accepts real actions and checks input immutability", () => {
  const errors = [];
  const warnings = [];
  const goodModule = {
    CONSTANTS: {},
    createInitialState: () => ({ length: 1, nested: { value: 2 } }),
    step(state, action) {
      if (action?.type === "set") return { ...state, length: action.value };
      return { ...state };
    },
    evaluate: (state) => ({ canLog: true }),
    captureReading: (state) => ({ length: state.length, diameter: 3 }),
    summarize: () => ({ items: [], values: {} })
  };
  assert.equal(checkReducerImmutability(goodModule, specFixture(), errors), true);
  validateSimContract(goodModule, specFixture(), errors, warnings);
  assert.deepEqual(errors, []);

  const badModule = {
    ...goodModule,
    step(state, action) {
      state.length = action?.value ?? state.length;
      return state;
    },
    summarize: () => "not a summary"
  };
  const badErrors = [];
  validateSimContract(badModule, specFixture(), badErrors, []);
  assert.ok(badErrors.some((error) => error.includes("mutated its input state")));
  assert.ok(badErrors.some((error) => error.includes("summarize([])")));
});

test("sim contract requires current exports but preserves legacy compatibility", () => {
  const module = {
    CONSTANTS: undefined,
    createInitialState: () => ({ length: 1 }),
    step: (state) => ({ ...state }),
    evaluateFaults: () => [],
    computeObservationRow: () => ({ length: 1, diameter: 2 })
  };
  const errors = [];
  validateSimContract(module, specFixture(), errors, []);
  for (const name of ["evaluate", "captureReading"]) {
    assert.ok(errors.some((error) => error.includes(`"${name}()"`)));
  }
  assert.ok(errors.some((error) => error.includes("CONSTANTS")));
});

test("manifest registration and instrument consistency are errors", () => {
  const errors = [];
  validateManifest(specFixture(), manifestFixture(), errors);
  assert.deepEqual(errors, []);

  validateManifest(specFixture(), { ...manifestFixture(), labs: [] }, errors);
  assert.ok(errors.some((error) => error.includes("not registered")));

  const inconsistent = manifestFixture();
  inconsistent.labs[0].instruments = [];
  validateManifest(specFixture(), inconsistent, errors);
  assert.ok(errors.some((error) => error.includes("missing spec instrument")));
});

test("CLI accepts robust lab paths, content-only, all and json", () => {
  assert.deepEqual(parseArgs(["physics/example", "--content-only", "--json"]), {
    all: false, json: true, contentOnly: true, full: false, target: "physics/example"
  });
  assert.equal(parseArgs(["--lab", "labs/physics/example", "--full"]).target, "labs/physics/example");
  assert.equal(parseArgs(["--lab=labs/physics/example"]).target, "labs/physics/example");
  assert.equal(parseArgs(["--all"]).all, true);
  assert.throws(() => parseArgs(["--all", "physics/example"]), /either --all or a lab path/);
  const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  assert.equal(resolveLabDir("physics/example"), path.resolve(repoRoot, "labs/physics/example"));
  assert.equal(resolveLabDir("labs\\physics\\example"), path.resolve(repoRoot, "labs/physics/example"));
});

test("all-lab discovery includes implemented labs and ignores planned placeholders", () => {
  const labs = discoverAllLabs();
  assert.ok(labs.length >= 3);
  assert.ok(labs.some((lab) => lab.endsWith(path.join("physics", "phy-12-meter-bridge"))));
  assert.ok(labs.some((lab) => lab.endsWith(path.join("physics", "phy-10-ohms-law"))));
  assert.ok(labs.some((lab) => lab.endsWith(path.join("physics", "phy-12-wire-resistivity"))));
  assert.ok(labs.some((lab) => lab.endsWith(path.join("physics", "phy-12-meter-bridge-series"))));
  assert.ok(labs.some((lab) => lab.endsWith(path.join("physics", "phy-12-galvanometer-half-deflection"))));
  assert.ok(labs.some((lab) => lab.endsWith(path.join("physics", "phy-10-glass-slab-refraction"))));
  assert.equal(labs.length, 47);
  assert.ok(labs.some((lab) => lab.endsWith(path.join("biology", "bio-09-onion-cheek-cells"))));
  assert.ok(!labs.some((lab) => lab.endsWith(path.join("biology", "bio-99-nonexistent-placeholder"))));
});

function createMiniRepo(files) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "openschool-qa-repo-"));
  for (const [rel, content] of Object.entries(files)) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content, "utf8");
  }
  return root;
}

test("check_imports strips comments and parses recursive re-exports cleanly", () => {
  const stripped = stripComments('// export const fake = 1;\n/* export const ghost = 2; */\nexport const real = "/* not comment */";\n');
  assert.ok(!stripped.includes("fake"));
  assert.ok(!stripped.includes("ghost"));
  assert.ok(stripped.includes("/* not comment */"));

  const parsed = parseModuleSyntax('import { a as b } from "./x.js";\nexport { b as c } from "./x.js";\nexport * from "./y.js";\n');
  assert.deepEqual(parsed.imports[0].named, ["a"]);
  assert.deepEqual(parsed.reExports[0], { spec: "./x.js", items: [{ localName: "b", exportedName: "c" }] });
  assert.deepEqual(parsed.starExports, ["./y.js"]);
});

test("check_imports passes on a valid repo fixture with star and list re-exports", () => {
  const root = createMiniRepo({
    "core/a.js": "export const alpha = 1;\n",
    "instruments/base.js": "export function tool() { return 1; }\nexport const extra = 2;\n",
    "instruments/reexport.js": 'export { tool } from "./base.js";\nexport * from "./base.js";\n',
    "labs/physics/phy-11-ok/sim.js": "export const CONSTANTS = {};\n",
    "labs/physics/phy-11-ok/view.js": 'import { tool, extra } from "../../../instruments/reexport.js";\nexport { tool, extra };\n',
    "labs/physics/phy-11-ok/spec.json": "{}",
    "labs/physics/phy-11-ok/content.json": "{}",
    "docs/SYLLABUS_MANIFEST.json": JSON.stringify({
      labs: [{ id: "phy-11-ok", subject: "physics", status: "implemented" }]
    }),
    "sw.js": `const CORE_PRECACHE = [
      "./",
      "./core/a.js",
      "./labs/physics/phy-11-ok/spec.json",
      "./labs/physics/phy-11-ok/content.json",
      "./labs/physics/phy-11-ok/sim.js",
      "./labs/physics/phy-11-ok/view.js"
    ];`
  });
  try {
    const res = checkImports({ repoRoot: root });
    assert.equal(res.passed, true, JSON.stringify(res.errors));
    assert.equal(res.error_count, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("check_imports catches syntax errors, broken imports, missing exports, and SW precache gaps", () => {
  const root = createMiniRepo({
    "core/bad_syntax.js": "export function broken( { return 1;\n",
    "core/target.js": "export const present = 1;\n",
    "core/caller.js": 'import { missingFile } from "./nope.js";\nimport { missingSym } from "./target.js";\nexport const x = [missingFile, missingSym];\n',
    "instruments/re.js": 'export { nopeSym } from "../core/target.js";\n',
    "labs/physics/phy-11-gap/sim.js": "export const ok = true;\n",
    "labs/physics/phy-11-gap/view.js": "export const ok = true;\n",
    "labs/physics/phy-11-gap/spec.json": "{}",
    "labs/physics/phy-11-gap/content.json": "{}",
    "docs/SYLLABUS_MANIFEST.json": JSON.stringify({
      labs: [{ id: "phy-11-gap", subject: "physics", status: "implemented" }]
    }),
    "sw.js": `const CORE_PRECACHE = ["./", "./does-not-exist.js"];`
  });
  try {
    const res = checkImports({ repoRoot: root });
    assert.equal(res.passed, false);
    const types = new Set(res.errors.map((e) => e.type));
    assert.ok(types.has("SYNTAX_ERROR"), "expected SYNTAX_ERROR");
    assert.ok(types.has("ERR_MODULE_NOT_FOUND"), "expected ERR_MODULE_NOT_FOUND");
    assert.ok(types.has("MISSING_EXPORT"), "expected MISSING_EXPORT");
    assert.ok(types.has("SW_MISSING_FILE"), "expected SW_MISSING_FILE");
    assert.ok(types.has("SW_MISSING_LAB_FILE"), "expected SW_MISSING_LAB_FILE");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function validVisionFixture(overrides = {}) {
  return {
    target_id: "phy-12-meter-bridge",
    captured_at: "2026-12-27T05:00:00Z",
    reviewer: "Multimodal QA Agent",
    scores: {
      visual_craft: 9.0,
      scientific_accuracy: 9.0,
      interaction_clarity: 8.5,
      zero_collision: 9.0,
      bench_fidelity: 8.5
    },
    overall_score: 8.8,
    pass_threshold: 8.5,
    passed: true,
    defects: [
      { severity: "minor", area: "legend", description: "Slightly tight spacing near edge." }
    ],
    ...overrides
  };
}

test("validate_vision_report enforces schema, thresholds (8.5 vs 9.0), and critical defects", () => {
  assert.equal(expectedThresholdForTarget("phy-12-meter-bridge"), 8.5);
  assert.equal(expectedThresholdForTarget("instrument-kit-v1"), 9.0);
  assert.equal(expectedThresholdForTarget("gallery"), 9.0);

  assert.equal(validateVisionReport(validVisionFixture()).valid, true);

  const galleryOk = validVisionFixture({
    target_id: "instrument-gallery",
    overall_score: 9.2,
    pass_threshold: 9.0,
    passed: true
  });
  assert.equal(validateVisionReport(galleryOk).valid, true);

  const galleryWrongThreshold = validateVisionReport({ ...galleryOk, pass_threshold: 8.5 });
  assert.equal(galleryWrongThreshold.valid, false);
  assert.ok(galleryWrongThreshold.errors.some((e) => e.includes("pass_threshold must be 9")));

  const criticalMismatch = validateVisionReport(validVisionFixture({
    defects: [{ severity: "critical", area: "optics", description: "Inverted image wrong." }],
    passed: true
  }));
  assert.equal(criticalMismatch.valid, false);
  assert.ok(criticalMismatch.errors.some((e) => e.includes("does not match expected value (false)")));

  const badScores = validateVisionReport(validVisionFixture({
    captured_at: "not-a-date",
    scores: {
      visual_craft: 11,
      scientific_accuracy: 8,
      interaction_clarity: 8,
      zero_collision: 8,
      bench_fidelity: 8
    }
  }));
  assert.equal(badScores.valid, false);
  assert.ok(badScores.errors.some((e) => e.includes("captured_at")));
  assert.ok(badScores.errors.some((e) => e.includes("scores.visual_craft")));
});

test("validateVisionReports discovers reports in qa/reports and qa/artifacts", () => {
  const root = createMiniRepo({
    "qa/reports/phy-12-demo.vision.json": JSON.stringify(validVisionFixture({ target_id: "phy-12-demo" })),
    "qa/artifacts/phy-12-demo/vision_critic_report.json": JSON.stringify(validVisionFixture({ target_id: "phy-12-demo" }))
  });
  try {
    const res = validateVisionReports({ repoRoot: root, targetId: "phy-12-demo" });
    assert.equal(res.passed, true);
    assert.equal(res.total, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
