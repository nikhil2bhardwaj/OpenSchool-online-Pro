#!/usr/bin/env node
/**
 * OpenSchool-online Automated Gate Runner (Zero External Dependencies)
 * Usage:
 *   node qa/validate_lab.mjs --lab labs/physics/phy-12-meter-bridge
 *   node qa/validate_lab.mjs physics/phy-12-meter-bridge --content-only
 *   node qa/validate_lab.mjs --all --json
 *
 * The validator deliberately uses only Node built-ins. In addition to the
 * original structural checks it verifies JSON duplicate keys, the sim.js
 * contract from AGENTS.md, observation/graph keys, and dynamic viva scopes.
 */

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FULL_REQUIRED_FILES = ["spec.json", "sim.js", "view.js", "content.json", "sim.test.mjs"];
const CONTENT_REQUIRED_FILES = ["spec.json", "content.json"];
const REQUIRED_SIM_EXPORTS = ["createInitialState", "step", "evaluate", "captureReading"];
const LEGACY_SIM_EXPORTS = ["evaluateFaults", "computeObservationRow"];
const PLACEHOLDER_SCOPES = new Set(["latest", "result", "mean"]);

const FORBIDDEN_RUNTIME_PATTERNS = [
  { name: "External CDN/HTTP import", regex: /https?:\/\/(cdn|unpkg|jsdelivr|cdnjs|esm\.sh)/i },
  { name: "Bare npm import", regex: /^\s*import\s+.*from\s+["'](?![./]|node:)/m },
  { name: "React/Framework artifact", regex: /\b(from\s+["']react|ReactDOM|createRoot|Vue\.createApp)\b/ }
];

const FORBIDDEN_SIM_PATTERNS = [
  { name: "DOM window access in sim.js", regex: /\bwindow\b/ },
  { name: "DOM document access in sim.js", regex: /\bdocument\b/ },
  { name: "Canvas API in sim.js", regex: /\bgetContext\s*\(/ },
  { name: "AudioContext in sim.js", regex: /\bAudioContext\b/ }
];

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function posixPath(value) {
  return value.split(path.sep).join("/");
}

function displayPath(filePath, repoRoot = REPO_ROOT) {
  return posixPath(path.relative(repoRoot, filePath));
}

/**
 * A small recursive JSON scanner. JSON.parse keeps the last duplicate key;
 * this scanner retains every duplicate and its JSONPath-like location.
 */
export function findDuplicateJsonKeys(source) {
  if (typeof source !== "string") throw new TypeError("JSON source must be a string");

  const duplicates = [];
  let index = 0;

  function fail(message) {
    throw new SyntaxError(`${message} at offset ${index}`);
  }

  function skipWhitespace() {
    while (index < source.length && /\s/.test(source[index])) index += 1;
  }

  function parseString() {
    const start = index;
    if (source[index] !== '"') fail("Expected a JSON string");
    index += 1;

    while (index < source.length) {
      const char = source[index];
      if (char === '"') {
        index += 1;
        const raw = source.slice(start, index);
        try {
          return JSON.parse(raw);
        } catch {
          fail("Invalid JSON string escape");
        }
      }

      if (char === "\\") {
        index += 1;
        if (index >= source.length) fail("Unterminated string escape");
        const escape = source[index];
        if (escape === "u") {
          if (!/^[0-9a-fA-F]{4}$/.test(source.slice(index + 1, index + 5))) {
            fail("Invalid Unicode escape");
          }
          index += 5; // u plus four hexadecimal digits
        } else {
          if (!'"\\/bfnrt'.includes(escape)) fail("Invalid string escape");
          index += 1;
        }
      } else {
        if (char.charCodeAt(0) < 0x20) fail("Control character in string");
        index += 1;
      }
    }
    fail("Unterminated string");
  }

  function parsePrimitive() {
    const start = index;
    while (index < source.length && !/[\s,\]\}]/.test(source[index])) index += 1;
    const token = source.slice(start, index);
    if (!token) fail("Expected a JSON value");
    try {
      JSON.parse(token);
    } catch {
      fail("Invalid JSON value");
    }
  }

  function parseObject(objectPath) {
    index += 1; // {
    skipWhitespace();
    const seen = new Set();
    if (source[index] === "}") {
      index += 1;
      return;
    }

    while (index < source.length) {
      skipWhitespace();
      const keyOffset = index;
      const key = parseString();
      const keyPath = `${objectPath}.${key}`;
      if (seen.has(key)) {
        duplicates.push({ key, path: keyPath, offset: keyOffset });
      } else {
        seen.add(key);
      }

      skipWhitespace();
      if (source[index] !== ":") fail("Expected ':' after object key");
      index += 1;
      parseValue(keyPath);
      skipWhitespace();

      if (source[index] === ",") {
        index += 1;
        continue;
      }
      if (source[index] === "}") {
        index += 1;
        return;
      }
      fail("Expected ',' or '}' in object");
    }
    fail("Unterminated object");
  }

  function parseArray(arrayPath) {
    index += 1; // [
    skipWhitespace();
    let itemIndex = 0;
    if (source[index] === "]") {
      index += 1;
      return;
    }

    while (index < source.length) {
      parseValue(`${arrayPath}[${itemIndex}]`);
      itemIndex += 1;
      skipWhitespace();
      if (source[index] === ",") {
        index += 1;
        continue;
      }
      if (source[index] === "]") {
        index += 1;
        return;
      }
      fail("Expected ',' or ']' in array");
    }
    fail("Unterminated array");
  }

  function parseValue(valuePath) {
    skipWhitespace();
    const char = source[index];
    if (char === "{") return parseObject(valuePath);
    if (char === "[") return parseArray(valuePath);
    if (char === '"') {
      parseString();
      return;
    }
    parsePrimitive();
  }

  parseValue("$");
  skipWhitespace();
  if (index !== source.length) fail("Unexpected content after JSON value");
  return duplicates;
}

function sourceLocation(source, offset) {
  const before = source.slice(0, offset);
  const line = (before.match(/\n/g) || []).length + 1;
  const lastNewline = before.lastIndexOf("\n");
  return { line, column: offset - lastNewline };
}

export function readJson(filePath, errors = [], repoRoot = REPO_ROOT) {
  const relative = displayPath(filePath, repoRoot);
  let source;
  try {
    source = fs.readFileSync(filePath, "utf8");
  } catch (err) {
    errors.push(`Unable to read ${relative}: ${err.message}`);
    return null;
  }

  let value;
  try {
    value = JSON.parse(source);
  } catch (err) {
    errors.push(`Invalid JSON in ${relative}: ${err.message}`);
    return null;
  }

  try {
    for (const duplicate of findDuplicateJsonKeys(source)) {
      const location = sourceLocation(source, duplicate.offset);
      errors.push(
        `Duplicate JSON key "${duplicate.key}" in ${relative} at ${duplicate.path} ` +
        `(line ${location.line}, column ${location.column})`
      );
    }
  } catch (err) {
    errors.push(`Could not scan JSON keys in ${relative}: ${err.message}`);
  }
  return value;
}

function assertFields(obj, requiredFields, contextName, errors) {
  if (!isRecord(obj)) {
    errors.push(`${contextName} must be a JSON object.`);
    return;
  }
  for (const field of requiredFields) {
    if (!(field in obj) || obj[field] === undefined || obj[field] === null) {
      errors.push(`${contextName} missing required field: "${field}"`);
    }
  }
}

function checkForbiddenPatterns(filePath, patterns, errors, repoRoot = REPO_ROOT) {
  let source;
  try {
    source = fs.readFileSync(filePath, "utf8");
  } catch (err) {
    errors.push(`Unable to read ${displayPath(filePath, repoRoot)}: ${err.message}`);
    return;
  }
  for (const rule of patterns) {
    if (rule.regex.test(source)) {
      errors.push(`Purity violation (${rule.name}) in ${displayPath(filePath, repoRoot)}`);
    }
  }
}

export function validateSpecStructure(spec, errors) {
  if (!isRecord(spec)) return;

  const columns = asArray(spec.observation_table?.columns);
  const columnKeys = new Set();
  columns.forEach((column, index) => {
    if (!isRecord(column) || !isNonEmptyString(column.key)) {
      errors.push(`spec.json observation_table.columns[${index}] must have a nonempty key`);
      return;
    }
    if (columnKeys.has(column.key)) {
      errors.push(`spec.json duplicate observation_table column key "${column.key}" at index ${index}`);
    }
    columnKeys.add(column.key);
  });

  const parameterKeys = new Set();
  asArray(spec.parameters).forEach((parameter, index) => {
    if (!isRecord(parameter) || !isNonEmptyString(parameter.key)) {
      errors.push(`spec.json parameters[${index}] must have a nonempty key`);
      return;
    }
    if (parameterKeys.has(parameter.key)) {
      errors.push(`spec.json duplicate parameter key "${parameter.key}" at index ${index}`);
    }
    parameterKeys.add(parameter.key);
  });

  if (isRecord(spec.graph) && spec.graph.enabled === true) {
    for (const axis of ["x_key", "y_key"]) {
      const key = spec.graph[axis];
      if (!isNonEmptyString(key)) {
        errors.push(`spec.json graph.${axis} must be a nonempty observation column key when graphing is enabled`);
      } else if (!columnKeys.has(key)) {
        errors.push(`spec.json graph.${axis}="${key}" is not an observation_table column`);
      }
    }
  }
}

export function scanVivaValue(value, context, errors) {
  if (Array.isArray(value)) {
    return value.reduce((count, item, index) =>
      count + scanVivaValue(item, `${context}[${index}]`, errors), 0);
  }
  if (isRecord(value)) {
    return Object.entries(value).reduce((count, [key, item]) =>
      count + scanVivaValue(item, `${context}.${key}`, errors), 0);
  }
  if (typeof value !== "string") return 0;
  let validCount = 0;
  // Mirror the runtime placeholder grammar: {{scope.key}} with an optional
  // amount of whitespace. Arbitrary expressions are not resolved by app.js.
  const placeholderPattern = /\{\{[^{}]*\}\}/g;
  for (const match of value.matchAll(placeholderPattern)) {
    const inner = match[0].slice(2, -2).trim();
    const parts = inner.split(".");
    const scope = parts[0]?.trim() || "";
    const key = parts[1]?.trim() || "";
    if (!PLACEHOLDER_SCOPES.has(scope) || parts.length !== 2 || !/^[A-Za-z0-9_]+$/.test(key)) {
      errors.push(
        `${context}: placeholder "${match[0]}" is unsupported; use {{latest.key}}, ` +
        "{{result.key}}, or {{mean.key}} with a simple key"
      );
    } else {
      validCount += 1;
    }
  }

  // Catch unclosed or stray double braces without scoring the prose itself.
  const withoutPlaceholders = value.replace(placeholderPattern, "");
  if (withoutPlaceholders.includes("{{") || withoutPlaceholders.includes("}}")) {
    errors.push(`${context}: contains a malformed dynamic placeholder`);
  }
  return validCount;
}

function validateStringList(value, context, errors, minItems, maxItems = Infinity) {
  if (!Array.isArray(value)) {
    errors.push(`${context} must be an array`);
    return;
  }
  if (value.length < minItems || value.length > maxItems) {
    const range = maxItems === Infinity ? `at least ${minItems}` : `${minItems}-${maxItems}`;
    errors.push(`${context} must contain ${range} items (found ${value.length})`);
  }
  value.forEach((item, index) => {
    if (!isNonEmptyString(item)) errors.push(`${context}[${index}] must be a nonempty string`);
  });
}

function validateObjectList(value, context, errors, minItems, maxItems, requiredFields) {
  if (!Array.isArray(value)) {
    errors.push(`${context} must be an array`);
    return;
  }
  if (value.length < minItems || value.length > maxItems) {
    errors.push(`${context} must contain ${minItems}-${maxItems} items (found ${value.length})`);
  }
  value.forEach((item, index) => {
    if (!isRecord(item)) {
      errors.push(`${context}[${index}] must be an object`);
      return;
    }
    for (const field of requiredFields) {
      if (!isNonEmptyString(item[field])) errors.push(`${context}[${index}].${field} must be a nonempty string`);
    }
  });
}

export function validateContent(content, spec, errors) {
  if (!isRecord(content)) return;

  if (!isNonEmptyString(content.lab_id)) errors.push("content.json lab_id must be a nonempty string");
  if (isRecord(spec) && spec.id !== content.lab_id) {
    errors.push(`ID mismatch: spec.id="${spec.id}" !== content.lab_id="${content.lab_id}"`);
  }

  const ncert = content.ncert_reference;
  if (!isRecord(ncert)) {
    errors.push("content.json ncert_reference must be an object");
  } else {
    if (![9, 10, 11, 12].includes(ncert.class)) {
      errors.push("content.json ncert_reference.class must be 9, 10, 11, or 12");
    }
    if (!isNonEmptyString(ncert.chapter)) errors.push("content.json ncert_reference.chapter must be nonempty");
    if (ncert.rationalized_2026_verified !== true) {
      errors.push("content.json must explicitly set ncert_reference.rationalized_2026_verified = true");
    }
  }

  const specEqIds = isRecord(spec) ? new Set(asArray(spec.equations).map((equation) => equation?.id)) : null;
  const primer = content.concept_primer;
  if (!isRecord(primer) || Object.keys(primer).length === 0) {
    errors.push("content.json concept_primer must be a nonempty object");
  } else {
    for (const field of ["hook", "core_intuition", "sign_convention_note"]) {
      if (!isNonEmptyString(primer[field])) {
        errors.push(`content.json concept_primer.${field} must be nonempty`);
      }
    }
    validateStringList(primer.equation_ids, "content.json concept_primer.equation_ids", errors, 1);
    validateStringList(primer.key_takeaways, "content.json concept_primer.key_takeaways", errors, 3, 5);
    if (specEqIds) {
      for (const equationId of asArray(primer.equation_ids)) {
        if (!specEqIds.has(equationId)) {
          errors.push(`content.json references unknown equation_id "${equationId}" not found in spec.json`);
        }
      }
    }
  }

  validateObjectList(
    content.apparatus_checklist,
    "content.json apparatus_checklist",
    errors,
    2,
    Infinity,
    ["name", "role", "range_or_spec"]
  );
  validateStringList(content.procedure_steps, "content.json procedure_steps", errors, 4, 10);
  validateStringList(content.precautions, "content.json precautions", errors, 3);
  validateStringList(content.sources_of_error, "content.json sources_of_error", errors, 2);

  const example = content.worked_example;
  if (!isRecord(example) || Object.keys(example).length === 0) {
    errors.push("content.json worked_example must be a nonempty object");
  } else {
    if (!isRecord(example.given) || Object.keys(example.given).length === 0) {
      errors.push("content.json worked_example.given must be a nonempty object");
    }
    validateStringList(example.steps, "content.json worked_example.steps", errors, 2);
    if (typeof example.final_answer !== "number" || !Number.isFinite(example.final_answer)) {
      errors.push("content.json worked_example.final_answer must be a finite number");
    }
    if (!isNonEmptyString(example.unit)) errors.push("content.json worked_example.unit must be nonempty");
  }

  const vivaBank = content.viva_bank;
  if (!Array.isArray(vivaBank)) {
    errors.push("content.json viva_bank must be an array");
  } else {
    if (vivaBank.length < 6 || vivaBank.length > 12) {
      errors.push(`content.json viva_bank must contain 6-12 questions (found ${vivaBank.length})`);
    }
    let usesReadings = false;
    vivaBank.forEach((question, index) => {
      const context = `content.json viva_bank[${index}] (${isRecord(question) ? question.id || "no id" : "no id"})`;
      if (!isRecord(question)) {
        errors.push(`${context} must be an object`);
        return;
      }
      for (const field of ["id", "question", "model_answer"]) {
        if (!isNonEmptyString(question[field])) errors.push(`${context}.${field} must be a nonempty string`);
      }
      validateStringList(question.expected_concepts, `${context}.expected_concepts`, errors, 2);
      if (!["foundation", "board", "olympiad_jee_neet"].includes(question.difficulty)) {
        errors.push(`${context}.difficulty must be foundation, board, or olympiad_jee_neet`);
      }
      if (typeof question.uses_student_readings !== "boolean") {
        errors.push(`${context}.uses_student_readings must be a boolean`);
      }

      // Check every viva string for unsupported placeholders, but require the
      // reading-based question itself (question/model_answer) to use one when
      // the author marked it as depending on student readings.
      const textPlaceholders = scanVivaValue(
        { question: question.question, model_answer: question.model_answer },
        `${context}.text`,
        errors
      );
      const otherFields = { ...question };
      delete otherFields.question;
      delete otherFields.model_answer;
      scanVivaValue(otherFields, `${context}.other`, errors);
      if (question.uses_student_readings === true) {
        usesReadings = true;
        if (textPlaceholders === 0) {
          errors.push(
            `${context} uses_student_readings=true must include a dynamic placeholder ` +
            "using latest, result, or mean in question or model_answer"
          );
        }
      }
    });
    if (!usesReadings) {
      errors.push("content.json viva_bank must include at least 1 question with uses_student_readings: true");
    }
  }

  validateObjectList(
    content.exam_traps,
    "content.json exam_traps",
    errors,
    3,
    5,
    ["misconception", "correction", "quick_check"]
  );
  if (Array.isArray(content.exam_traps)) {
    content.exam_traps.forEach((trap, index) => {
      if (isRecord(trap) && !["CBSE Board", "JEE Main", "NEET", "Practical Viva"].includes(trap.exam_tag)) {
        errors.push(`content.json exam_traps[${index}].exam_tag must be a supported exam tag`);
      }
    });
  }
}

export function validateManifest(spec, manifest, errors) {
  if (!isRecord(spec)) return;
  if (!isRecord(manifest)) {
    errors.push("docs/SYLLABUS_MANIFEST.json is unavailable; implemented lab registration cannot be verified");
    return;
  }

  const entries = asArray(manifest.labs);
  const entry = entries.find((candidate) => candidate?.id === spec.id);
  if (!entry) {
    // A lab with a spec/sim implementation is implemented even if its manifest
    // entry is still planned. Planned manifest-only entries must not be turned
    // into failures by this per-lab check.
    errors.push(`Lab "${spec.id}" is not registered in docs/SYLLABUS_MANIFEST.json (implemented labs must be registered)`);
  }

  const allowedInstruments = new Set(
    Object.values(manifest.instrument_registry || {}).flatMap((group) => asArray(group))
  );
  const specInstruments = asArray(spec.instruments);
  for (const instrument of specInstruments) {
    if (!allowedInstruments.has(instrument)) {
      errors.push(`Unregistered instrument "${instrument}" in spec.json. Register it in docs/SYLLABUS_MANIFEST.json first.`);
    }
  }

  if (entry) {
    const manifestInstruments = asArray(entry.instruments);
    const specSet = new Set(specInstruments);
    const manifestSet = new Set(manifestInstruments);
    for (const instrument of specSet) {
      if (!manifestSet.has(instrument)) {
        errors.push(`Manifest instruments for "${spec.id}" are missing spec instrument "${instrument}"`);
      }
    }
    for (const instrument of manifestSet) {
      if (!specSet.has(instrument)) {
        errors.push(`Manifest instruments for "${spec.id}" contain extra instrument "${instrument}" not in spec.json`);
      }
      if (!allowedInstruments.has(instrument)) {
        errors.push(`Manifest instrument "${instrument}" for "${spec.id}" is absent from instrument_registry`);
      }
    }
  }
}

function jsonSnapshot(value) {
  try {
    return JSON.stringify(value);
  } catch {
    return null;
  }
}

function alternateValue(parameter, current) {
  if (typeof current === "boolean") return !current;
  if (typeof current === "number" && Number.isFinite(current)) {
    const min = parameter?.min;
    const max = parameter?.max;
    if (Number.isFinite(min) && Number.isFinite(max)) {
      return current === max ? min : max;
    }
    return current + 1;
  }
  if (typeof current === "string") return `${current}__qa_probe__`;
  return current;
}

/** Test real actions and verify that neither the state nor its nested data changes. */
export function checkReducerImmutability(simModule, spec, errors) {
  let initial;
  try {
    initial = simModule.createInitialState();
  } catch (err) {
    errors.push(`sim.js createInitialState() failed: ${err.message}`);
    return false;
  }
  if (!isRecord(initial)) {
    errors.push("sim.js createInitialState() must return a state object");
    return false;
  }
  const snapshot = jsonSnapshot(initial);
  if (snapshot === null || snapshot === undefined) {
    errors.push("sim.js initial state must be JSON-serializable");
    return false;
  }

  const parameters = asArray(spec?.parameters).filter((parameter) => isRecord(parameter) && isNonEmptyString(parameter.key));
  const actions = parameters.slice(0, 12).map((parameter) => ({
    type: "set",
    key: parameter.key,
    value: alternateValue(parameter, initial[parameter.key])
  }));
  if (actions.length === 0) actions.push({ type: "__qa_noop__" });
  actions.push({ type: "__qa_noop__" });

  let safe = true;
  for (const action of actions) {
    const before = jsonSnapshot(initial);
    let next;
    try {
      next = simModule.step(initial, action);
    } catch (err) {
      errors.push(`sim.js step() failed for action "${action.type}": ${err.message}`);
      safe = false;
      continue;
    }
    if (jsonSnapshot(initial) !== before) {
      errors.push(`sim.js step() mutated its input state for action "${action.type}" (key "${action.key || "none"}")`);
      safe = false;
      break;
    }
    if (!isRecord(next)) {
      errors.push(`sim.js step() must return a state object for action "${action.type}"`);
      safe = false;
    }
  }
  return safe;
}

function collectNumericValues(value, output = [], depth = 0) {
  if (output.length >= 80 || depth > 3) return output;
  if (typeof value === "number" && Number.isFinite(value)) {
    output.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) collectNumericValues(item, output, depth + 1);
  } else if (isRecord(value)) {
    for (const item of Object.values(value)) collectNumericValues(item, output, depth + 1);
  }
  return output;
}

function observationRowFrom(simModule, state) {
  try {
    const row = simModule.captureReading(state);
    if (row && typeof row.then === "function") {
      return { error: "captureReading() must be synchronous" };
    }
    if (row !== null && row !== undefined && !isRecord(row)) {
      return { error: "captureReading() must return an observation row object or null" };
    }
    return { row: row || null };
  } catch (err) {
    return { error: `captureReading() failed: ${err.message}` };
  }
}

/**
 * Find a loggable state without assuming a lab-specific UI action. Most labs
 * can log initially; chemistry and other blocked benches are probed with the
 * generic set/toggle actions and values already exposed by evaluate().
 */
function findObservationState(simModule, spec, initial, derived) {
  const initialResult = observationRowFrom(simModule, initial);
  if (initialResult.row) return { state: initial, row: initialResult.row, result: initialResult };
  if (initialResult.error) return { result: initialResult };

  const candidates = [];
  const seen = new Set();
  function addState(state) {
    if (!isRecord(state) || candidates.length >= 120) return;
    const key = jsonSnapshot(state);
    if (key === null || key === undefined || seen.has(key)) return;
    seen.add(key);
    candidates.push(state);
  }
  function addAction(action) {
    try {
      const before = jsonSnapshot(initial);
      const next = simModule.step(initial, action);
      if (jsonSnapshot(initial) === before && isRecord(next)) addState(next);
    } catch {
      // The reducer contract check reports action errors separately.
    }
  }

  addAction({ type: "resetFaults" });
  const parameters = asArray(spec?.parameters).filter((parameter) => isRecord(parameter) && isNonEmptyString(parameter.key));
  const numericValues = collectNumericValues(derived);

  // Derived values are useful for benches whose initial state is deliberately
  // not loggable (for example, a burette before its endpoint).
  for (const parameter of parameters) {
    const min = parameter.min;
    const max = parameter.max;
    for (const value of numericValues) {
      if ((!Number.isFinite(min) || value >= min) && (!Number.isFinite(max) || value <= max)) {
        addAction({ type: "set", key: parameter.key, value });
      }
    }
  }
  for (const parameter of parameters) {
    const values = [parameter.default, parameter.min, parameter.max];
    if (Number.isFinite(parameter.min) && Number.isFinite(parameter.max)) {
      values.push((parameter.min + parameter.max) / 2);
    }
    for (const value of values) {
      if (value !== undefined && value !== null) addAction({ type: "set", key: parameter.key, value });
    }
    addAction({ type: "toggle", key: parameter.key });
  }

  let lastResult = initialResult;
  for (const state of candidates) {
    const result = observationRowFrom(simModule, state);
    if (result.row) return { state, row: result.row, result };
    if (result.error) lastResult = result;
  }
  return { result: lastResult, candidates: candidates.length };
}

export function checkObservationRow(row, spec, label, errors) {
  if (row === null || row === undefined) return;
  if (!isRecord(row)) {
    errors.push(`${label} must return an observation row object or null`);
    return;
  }
  const required = new Set();
  for (const column of asArray(spec?.observation_table?.columns)) {
    if (isRecord(column) && isNonEmptyString(column.key)) required.add(column.key);
  }
  if (isRecord(spec?.graph) && spec.graph.enabled === true) {
    for (const axis of ["x_key", "y_key"]) {
      if (isNonEmptyString(spec.graph[axis])) required.add(spec.graph[axis]);
    }
  }
  for (const key of required) {
    if (!Object.hasOwn(row, key)) {
      errors.push(`${label} is missing observation key "${key}" required by spec.json`);
    }
  }
}

/** Validate the actual AGENTS.md API and any legacy aliases still exported. */
export function validateSimContract(simModule, spec, errors, warnings = []) {
  for (const name of REQUIRED_SIM_EXPORTS) {
    if (typeof simModule[name] !== "function") {
      errors.push(`sim.js must export function "${name}()"`);
    }
  }
  if (!isRecord(simModule.CONSTANTS)) {
    errors.push("sim.js must export CONSTANTS as an object");
  }
  for (const name of LEGACY_SIM_EXPORTS) {
    if (name in simModule && typeof simModule[name] !== "function") {
      errors.push(`sim.js legacy export "${name}" must be a function when present`);
    }
  }

  if (typeof simModule.createInitialState !== "function" || typeof simModule.step !== "function") return;
  const reducerSafe = checkReducerImmutability(simModule, spec, errors);
  let initial;
  try {
    initial = simModule.createInitialState();
  } catch {
    return; // The initial-state error was already reported above.
  }
  if (!isRecord(initial)) return;

  let derived = null;
  if (typeof simModule.evaluate === "function") {
    try {
      derived = simModule.evaluate(initial);
      if (!isRecord(derived)) errors.push("sim.js evaluate(initialState) must return a derived-values object");
    } catch (err) {
      errors.push(`sim.js evaluate(initialState) failed: ${err.message}`);
    }
  }

  let observation = null;
  if (typeof simModule.captureReading === "function") {
    observation = findObservationState(simModule, spec, initial, derived);
    if (observation.result?.error) {
      errors.push(`sim.js ${observation.result.error}`);
    } else if (!observation.row) {
      if (derived?.canLog === true) {
        errors.push("sim.js captureReading() returned null even though evaluate() allows logging");
      } else {
        warnings.push("Could not obtain a loggable observation row; observation keys were not executable-checked");
      }
    } else {
      checkObservationRow(observation.row, spec, "sim.js captureReading()", errors);
    }
  }

  const compatibilityState = observation?.state || initial;
  if (typeof simModule.evaluateFaults === "function") {
    try {
      const faults = simModule.evaluateFaults(compatibilityState);
      if (!Array.isArray(faults)) errors.push("sim.js legacy evaluateFaults() must return an array");
    } catch (err) {
      errors.push(`sim.js legacy evaluateFaults() failed: ${err.message}`);
    }
  }
  if (typeof simModule.computeObservationRow === "function") {
    try {
      const row = simModule.computeObservationRow(compatibilityState);
      if (row !== null && row !== undefined && !isRecord(row)) {
        errors.push("sim.js legacy computeObservationRow() must return a row object or null");
      } else if (observation?.row && !row) {
        errors.push("sim.js legacy computeObservationRow() returned null while captureReading() returned a row");
      } else if (row) {
        checkObservationRow(row, spec, "sim.js computeObservationRow()", errors);
      }
    } catch (err) {
      errors.push(`sim.js legacy computeObservationRow() failed: ${err.message}`);
    }
  }

  if (typeof simModule.summarize === "function") {
    try {
      const summary = simModule.summarize([]);
      if (!isRecord(summary) || !Array.isArray(summary.items) || !isRecord(summary.values)) {
        errors.push("sim.js summarize([]) must return { items: Array, values: Object }");
      }
    } catch (err) {
      errors.push(`sim.js summarize([]) failed: ${err.message}`);
    }
  }

  // Keep this flag meaningful to callers without changing the public report.
  void reducerSafe;
}

function runUnitTests(testPath, errors, repoRoot = REPO_ROOT) {
  const testRun = spawnSync(process.execPath, ["--test", testPath], {
    cwd: repoRoot,
    encoding: "utf8",
    timeout: 30000,
    maxBuffer: 10 * 1024 * 1024
  });
  if (testRun.error) {
    errors.push(`Unable to execute sim.test.mjs: ${testRun.error.message}`);
  } else if (testRun.status !== 0) {
    const output = `${testRun.stdout || ""}\n${testRun.stderr || ""}`.trim();
    errors.push(`Unit tests failed in sim.test.mjs${output ? `:\n${output}` : ""}`);
  }
}

export function resolveLabDir(labDir, repoRoot = REPO_ROOT) {
  const input = String(labDir).trim();
  if (path.isAbsolute(input)) return path.resolve(input);
  const normalized = input.replace(/\\/g, "/").replace(/^\.\//, "");
  if (normalized === "labs" || normalized.startsWith("labs/")) {
    return path.resolve(repoRoot, normalized);
  }
  return path.resolve(repoRoot, "labs", normalized);
}

export async function validateSingleLab(labDir, manifest, options = {}) {
  const repoRoot = options.repoRoot || REPO_ROOT;
  const contentOnly = options.contentOnly === true;
  const absDir = resolveLabDir(labDir, repoRoot);
  const errors = [];
  const warnings = [];
  const requiredFiles = contentOnly ? CONTENT_REQUIRED_FILES : FULL_REQUIRED_FILES;

  for (const file of requiredFiles) {
    const full = path.join(absDir, file);
    if (!fs.existsSync(full)) {
      errors.push(`Missing required file: ${displayPath(full, repoRoot)}`);
    }
  }

  const specPath = path.join(absDir, "spec.json");
  const contentPath = path.join(absDir, "content.json");
  const simPath = path.join(absDir, "sim.js");
  const viewPath = path.join(absDir, "view.js");
  const testPath = path.join(absDir, "sim.test.mjs");
  const spec = fs.existsSync(specPath) ? readJson(specPath, errors, repoRoot) : null;
  const content = fs.existsSync(contentPath) ? readJson(contentPath, errors, repoRoot) : null;

  assertFields(
    spec,
    ["id", "title", "class", "subject", "chapter", "aim", "instruments", "constants", "parameters", "outputs", "equations", "sign_convention", "faults", "observation_table", "graph"],
    "spec.json",
    errors
  );
  assertFields(
    content,
    ["lab_id", "ncert_reference", "concept_primer", "apparatus_checklist", "procedure_steps", "precautions", "sources_of_error", "worked_example", "viva_bank", "exam_traps"],
    "content.json",
    errors
  );
  validateSpecStructure(spec, errors);
  validateContent(content, spec, errors);
  validateManifest(spec, manifest, errors);

  if (!contentOnly) {
    if (fs.existsSync(simPath)) {
      checkForbiddenPatterns(simPath, [...FORBIDDEN_RUNTIME_PATTERNS, ...FORBIDDEN_SIM_PATTERNS], errors, repoRoot);
    }
    if (fs.existsSync(viewPath)) {
      checkForbiddenPatterns(viewPath, FORBIDDEN_RUNTIME_PATTERNS, errors, repoRoot);
    }

    if (fs.existsSync(simPath)) {
      try {
        const simModule = await import(pathToFileURL(simPath).href);
        validateSimContract(simModule, spec, errors, warnings);
      } catch (err) {
        errors.push(`Failed to import/execute sim.js in Node: ${err.message}`);
      }
    }
    if (fs.existsSync(testPath)) runUnitTests(testPath, errors, repoRoot);
  }

  return {
    labDir: displayPath(absDir, repoRoot),
    labId: spec?.id || path.basename(absDir),
    passed: errors.length === 0,
    errors,
    warnings
  };
}

export function discoverAllLabs(repoRoot = REPO_ROOT) {
  const labsRoot = path.join(repoRoot, "labs");
  if (!fs.existsSync(labsRoot)) return [];
  const results = [];
  for (const subject of fs.readdirSync(labsRoot, { withFileTypes: true })) {
    if (!subject.isDirectory() || subject.name.startsWith(".")) continue;
    const subjectDir = path.join(labsRoot, subject.name);
    for (const lab of fs.readdirSync(subjectDir, { withFileTypes: true })) {
      if (!lab.isDirectory() || lab.name.startsWith(".")) continue;
      const labDir = path.join(subjectDir, lab.name);
      // A directory with lab source files is an implemented target even when
      // some required files are missing; missing files are reported below.
      if (FULL_REQUIRED_FILES.some((file) => fs.existsSync(path.join(labDir, file)))) {
        results.push(labDir);
      }
    }
  }
  return results.sort();
}

export function loadManifest(repoRoot = REPO_ROOT) {
  const manifestPath = path.join(repoRoot, "docs", "SYLLABUS_MANIFEST.json");
  const errors = [];
  if (!fs.existsSync(manifestPath)) {
    errors.push(`Missing required file: ${displayPath(manifestPath, repoRoot)}`);
    return { manifest: null, errors };
  }
  return { manifest: readJson(manifestPath, errors, repoRoot), errors };
}

export function parseArgs(args) {
  const options = { all: false, json: false, contentOnly: false, full: false, target: null };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === "--all") options.all = true;
    else if (arg === "--json") options.json = true;
    else if (arg === "--content-only") options.contentOnly = true;
    else if (arg === "--full") options.full = true;
    else if (arg === "--lab") {
      if (!args[index + 1]) throw new Error("--lab requires a path");
      if (options.target) throw new Error("Specify only one lab target");
      options.target = args[index + 1];
      index += 1;
    } else if (arg.startsWith("--lab=")) {
      if (options.target) throw new Error("Specify only one lab target");
      options.target = arg.slice("--lab=".length);
      if (!options.target) throw new Error("--lab requires a path");
    } else if (arg.startsWith("-")) {
      throw new Error(`Unknown option: ${arg}`);
    } else {
      if (options.target) throw new Error("Specify only one lab target");
      options.target = arg;
    }
  }
  if (options.all && options.target) throw new Error("Use either --all or a lab path, not both");
  if (!options.all && !options.target) throw new Error("Usage: node qa/validate_lab.mjs --lab <path> | --all [--content-only] [--json]");
  return options;
}

export async function main(args = process.argv.slice(2)) {
  let options;
  try {
    options = parseArgs(args);
  } catch (err) {
    console.error(err.message);
    return 2;
  }

  const manifestLoad = loadManifest(REPO_ROOT);
  const targets = options.all ? discoverAllLabs(REPO_ROOT) : [options.target];
  const report = [];
  for (const target of targets) {
    report.push(await validateSingleLab(target, manifestLoad.manifest, {
      contentOnly: options.contentOnly,
      repoRoot: REPO_ROOT
    }));
  }

  const passed = report.every((result) => result.passed) && manifestLoad.errors.length === 0;
  if (options.json) {
    console.log(JSON.stringify({
      passed,
      contentOnly: options.contentOnly,
      results: report,
      manifestErrors: manifestLoad.errors
    }, null, 2));
  } else {
    for (const result of report) {
      console.log(`${result.passed ? "[PASS]" : "[FAIL]"} ${result.labId} (${result.labDir})`);
      for (const warning of result.warnings) console.log(`  WARN: ${warning}`);
      for (const error of result.errors) console.log(`  ERR : ${error}`);
    }
    for (const error of manifestLoad.errors) console.log(`  ERR : ${error}`);
  }
  return passed ? 0 : 1;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().then((code) => {
    process.exitCode = code;
  }).catch((err) => {
    console.error(err.stack || err.message);
    process.exitCode = 1;
  });
}
