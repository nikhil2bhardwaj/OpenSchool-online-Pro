#!/usr/bin/env node
/**
 * OpenSchool-online Vision Report Schema Validator
 * Zero external dependencies — Node built-ins only.
 *
 * Usage:
 *   node qa/validate_vision_report.mjs --target phy-12-meter-bridge
 *   node qa/validate_vision_report.mjs --all
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCORE_KEYS = [
  "visual_craft",
  "scientific_accuracy",
  "interaction_clarity",
  "zero_collision",
  "bench_fidelity"
];
const SEVERITIES = new Set(["critical", "major", "minor"]);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function expectedThresholdForTarget(targetId) {
  if (typeof targetId === "string" && /(gallery|instrument)/i.test(targetId)) {
    return 9.0;
  }
  return 8.5;
}

export function validateVisionReport(report, { source = "report" } = {}) {
  const errors = [];
  if (!report || typeof report !== "object" || Array.isArray(report)) {
    return { valid: false, errors: [`${source}: report must be a JSON object`] };
  }

  // target_id
  if (typeof report.target_id !== "string" || report.target_id.trim().length === 0) {
    errors.push(`${source}: target_id must be a non-empty string`);
  }

  // captured_at (ISO string)
  if (
    typeof report.captured_at !== "string" ||
    !ISO_DATE_RE.test(report.captured_at) ||
    Number.isNaN(Date.parse(report.captured_at))
  ) {
    errors.push(`${source}: captured_at must be a valid ISO 8601 timestamp string`);
  }

  // reviewer
  if (typeof report.reviewer !== "string" || report.reviewer.trim().length === 0) {
    errors.push(`${source}: reviewer must be a non-empty string`);
  }

  // scores
  if (!report.scores || typeof report.scores !== "object" || Array.isArray(report.scores)) {
    errors.push(`${source}: scores must be an object`);
  } else {
    for (const key of SCORE_KEYS) {
      const val = report.scores[key];
      if (typeof val !== "number" || !Number.isFinite(val) || val < 0 || val > 10) {
        errors.push(`${source}: scores.${key} must be a finite number between 0 and 10`);
      }
    }
    for (const key of Object.keys(report.scores)) {
      if (!SCORE_KEYS.includes(key)) {
        errors.push(`${source}: unexpected score axis "${key}"`);
      }
    }
  }

  // overall_score
  const hasOverall = typeof report.overall_score === "number" && Number.isFinite(report.overall_score);
  if (!hasOverall || report.overall_score < 0 || report.overall_score > 10) {
    errors.push(`${source}: overall_score must be a finite number between 0 and 10`);
  }

  // pass_threshold
  const expectedThreshold = expectedThresholdForTarget(report.target_id);
  const hasThreshold = typeof report.pass_threshold === "number" && Number.isFinite(report.pass_threshold);
  if (!hasThreshold) {
    errors.push(`${source}: pass_threshold must be a finite number`);
  } else if (report.pass_threshold !== expectedThreshold) {
    errors.push(
      `${source}: pass_threshold must be ${expectedThreshold} for target "${report.target_id}" (got ${report.pass_threshold})`
    );
  }

  // defects
  let hasCritical = false;
  if (!Array.isArray(report.defects)) {
    errors.push(`${source}: defects must be an array`);
  } else {
    report.defects.forEach((defect, index) => {
      const ctx = `${source}: defects[${index}]`;
      if (!defect || typeof defect !== "object" || Array.isArray(defect)) {
        errors.push(`${ctx} must be an object`);
        return;
      }
      if (!SEVERITIES.has(defect.severity)) {
        errors.push(`${ctx}.severity must be "critical", "major", or "minor"`);
      } else if (defect.severity === "critical") {
        hasCritical = true;
      }
      if (typeof defect.area !== "string" || defect.area.trim().length === 0) {
        errors.push(`${ctx}.area must be a non-empty string`);
      }
      if (typeof defect.description !== "string" || defect.description.trim().length === 0) {
        errors.push(`${ctx}.description must be a non-empty string`);
      }
    });
  }

  // passed
  if (typeof report.passed !== "boolean") {
    errors.push(`${source}: passed must be a boolean`);
  } else if (hasOverall && hasThreshold && Array.isArray(report.defects)) {
    const expectedPassed = report.overall_score >= report.pass_threshold && !hasCritical;
    if (report.passed !== expectedPassed) {
      errors.push(
        `${source}: passed (${report.passed}) does not match expected value (${expectedPassed}) ` +
        `for overall_score=${report.overall_score}, pass_threshold=${report.pass_threshold}, has_critical=${hasCritical}`
      );
    }
  }

  return { valid: errors.length === 0, errors };
}

function collectReportPaths(repoRoot, targetId) {
  const paths = [];
  if (targetId) {
    const p1 = path.join(repoRoot, "qa", "reports", `${targetId}.vision.json`);
    const p2 = path.join(repoRoot, "qa", "artifacts", targetId, "vision_critic_report.json");
    if (fs.existsSync(p1)) paths.push(p1);
    if (fs.existsSync(p2)) paths.push(p2);
    return paths;
  }

  const reportsDir = path.join(repoRoot, "qa", "reports");
  if (fs.existsSync(reportsDir)) {
    for (const name of fs.readdirSync(reportsDir).sort()) {
      if (name.endsWith(".vision.json")) paths.push(path.join(reportsDir, name));
    }
  }

  const artifactsDir = path.join(repoRoot, "qa", "artifacts");
  if (fs.existsSync(artifactsDir)) {
    for (const entry of fs.readdirSync(artifactsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const candidate = path.join(artifactsDir, entry.name, "vision_critic_report.json");
      if (fs.existsSync(candidate)) paths.push(candidate);
    }
  }
  return paths.sort();
}

export function validateVisionReports({ repoRoot = DEFAULT_REPO_ROOT, targetId = null } = {}) {
  const files = collectReportPaths(repoRoot, targetId);
  if (files.length === 0) {
    return {
      passed: false,
      total: 0,
      valid_count: 0,
      invalid_count: 0,
      results: [],
      error: targetId ? `No vision reports found for target "${targetId}"` : "No vision reports found"
    };
  }

  const results = files.map((filePath) => {
    const rel = path.relative(repoRoot, filePath).split(path.sep).join("/");
    let parsed;
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch (err) {
      return { file: rel, valid: false, errors: [`${rel}: invalid JSON (${err.message})`] };
    }
    const { valid, errors } = validateVisionReport(parsed, { source: rel });
    return { file: rel, valid, errors };
  });

  const invalidCount = results.filter((r) => !r.valid).length;
  return {
    passed: invalidCount === 0,
    total: results.length,
    valid_count: results.length - invalidCount,
    invalid_count: invalidCount,
    results
  };
}

function parseCliArgs(argv) {
  let targetId = null;
  let all = false;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--all") all = true;
    else if (arg === "--target") {
      targetId = argv[i + 1] || null;
      i += 1;
    } else if (arg.startsWith("--target=")) {
      targetId = arg.slice("--target=".length) || null;
    }
  }
  if (!all && !targetId) {
    throw new Error("Usage: node qa/validate_vision_report.mjs --all | --target <id>");
  }
  return { targetId: all ? null : targetId };
}

function main() {
  const { targetId } = parseCliArgs(process.argv.slice(2));
  const summary = validateVisionReports({ targetId });
  console.log(JSON.stringify(summary, null, 2));
  process.exit(summary.passed ? 0 : 1);
}

const isCli = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isCli) main();
