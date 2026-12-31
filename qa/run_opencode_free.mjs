#!/usr/bin/env node
/**
 * OpenSchool-online Free-Model OpenCode Autopilot Wrapper
 *
 * Strictly enforces an allowlist of verified zero-cost models, automatically
 * falls back across free providers on rate-limit/quota/provider failures, and
 * runs a zero-Helium self-heal loop over pre_review_gate, verify, and
 * check_upgrade_standard before returning control to Antigravity.
 *
 * Usage:
 *   node qa/run_opencode_free.mjs --lab <lab-id> --ticket <S1-XX> --prompt-file <os-temp-file> [--max-self-heal 2] [--model <free-model>] [--dry-run]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Verified live on 2026-12-31 (`stdio: ignore`, `--archived`):
//   nvidia/thinkingmachines/inkling-2-small#max -> primary per user preference (no image reading)
//   nvidia/thinkingmachines/inkling-2-mini#max  -> OK (23.6s, fallback)
//   freeai/auto/coding:free                     -> fallback FreeAI explicit :free coding router
//   opencode/deepseek-v4.1-flash-free           -> fallback OpenCode built-in free tier (completed S3-05)
//   freeai/cheaperinference/beam-contributor    -> fallback FreeAI contributor free tier (completed S3-03/S3-04)
// Excluded:
//   nararouter/glm-5.3-flash-free -> "Insufficient credits. Please top up your balance."
//   nararouter/gpt-6-luna-free    -> "not available on your usage tier. Top up..."
export const FREE_MODELS = Object.freeze([
  "nvidia/thinkingmachines/inkling-2-small#max",
  "nvidia/thinkingmachines/inkling-2-mini#max",
  "freeai/auto/coding:free",
  "opencode/deepseek-v4.1-flash-free",
  "freeai/cheaperinference/beam-contributor"
]);

const PROVIDER_FALLBACK_RE = /(rate[\s_-]?limit|too many requests|\b429\b|\b502\b|\b503\b|\b504\b|quota|usage tier|top up|insufficient credits?|billing|capacity|overloaded|temporarily unavailable|provider error|upstream error|econnreset|etimedout|timed out|fetch failed|model.*unavailable)/i;
const MAX_CAPTURE_BYTES = 32 * 1024 * 1024;
const OPENCODE_BIN_RE = /^opencode(-cli|-pty)?(\.exe|\.cmd)?$/i;
const OPENCODE_CLI_RUN_RE = /(?:^|[\s"'\\/])opencode(-cli)?(?:\.exe|\.cmd)?["']?(?:\s+.*)?\s+(?:run\b|--auto\b)/i;

let activeChild = null;
let shuttingDown = false;
let activeTempFiles = [];

function parseArgs(argv) {
  const opts = {
    lab: null,
    ticket: null,
    promptFile: null,
    model: null,
    maxSelfHeal: 2,
    timeoutMs: 25 * 60 * 1000,
    dryRun: false,
    skipLabGate: false
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--lab") opts.lab = argv[++i] || null;
    else if (arg.startsWith("--lab=")) opts.lab = arg.slice(6) || null;
    else if (arg === "--ticket") opts.ticket = argv[++i] || null;
    else if (arg.startsWith("--ticket=")) opts.ticket = arg.slice(9) || null;
    else if (arg === "--prompt-file") opts.promptFile = argv[++i] || null;
    else if (arg.startsWith("--prompt-file=")) opts.promptFile = arg.slice(14) || null;
    else if (arg === "--model") opts.model = argv[++i] || null;
    else if (arg.startsWith("--model=")) opts.model = arg.slice(8) || null;
    else if (arg === "--max-self-heal") opts.maxSelfHeal = Number(argv[++i]);
    else if (arg.startsWith("--max-self-heal=")) opts.maxSelfHeal = Number(arg.slice(16));
    else if (arg === "--timeout-min") opts.timeoutMs = Number(argv[++i]) * 60 * 1000;
    else if (arg === "--dry-run") opts.dryRun = true;
    else if (arg === "--skip-lab-gate") opts.skipLabGate = true;
    else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function assertAllowedModel(model) {
  if (!FREE_MODELS.includes(model)) {
    throw new Error(
      `BLOCKED: Model "${model}" is not in FREE_MODELS allowlist. Allowed: ${FREE_MODELS.join(", ")}`
    );
  }
}

function quoteWinArg(value) {
  const s = String(value);
  if (!/[\s"&|<>^()]/.test(s)) return s;
  return `"${s.replace(/"/g, '\\"')}"`;
}

function runCommandCapture(cmd, args, { cwd = REPO_ROOT, timeoutMs = 5 * 60 * 1000, useShell = false } = {}) {
  const started = Date.now();
  const res = useShell && process.platform === "win32"
    ? spawnSync(`${cmd} ${args.map(quoteWinArg).join(" ")}`, {
        cwd,
        encoding: "utf8",
        timeout: timeoutMs,
        maxBuffer: 32 * 1024 * 1024,
        shell: true
      })
    : spawnSync(cmd, args, {
        cwd,
        encoding: "utf8",
        timeout: timeoutMs,
        maxBuffer: 32 * 1024 * 1024,
        shell: false
      });

  const elapsedSec = ((Date.now() - started) / 1000).toFixed(1);
  return {
    status: res.status ?? (res.error ? 1 : 0),
    stdout: res.stdout || "",
    stderr: res.stderr || "",
    error: res.error || null,
    elapsedSec
  };
}

function tailText(text, maxChars = 6000) {
  const clean = String(text || "").trim();
  if (clean.length <= maxChars) return clean;
  return `...[truncated ${clean.length - maxChars} chars]...\n${clean.slice(-maxChars)}`;
}

function snapshotVisionReports() {
  const map = new Map();
  const reportsDir = path.join(REPO_ROOT, "qa", "reports");
  if (fs.existsSync(reportsDir)) {
    for (const name of fs.readdirSync(reportsDir)) {
      if (name.endsWith(".vision.json")) {
        const full = path.join(reportsDir, name);
        map.set(path.relative(REPO_ROOT, full).replace(/\\/g, "/"), fs.statSync(full).mtimeMs);
      }
    }
  }
  const artifactsDir = path.join(REPO_ROOT, "qa", "artifacts");
  if (fs.existsSync(artifactsDir)) {
    for (const sub of fs.readdirSync(artifactsDir)) {
      const full = path.join(artifactsDir, sub, "vision_critic_report.json");
      if (fs.existsSync(full)) {
        map.set(path.relative(REPO_ROOT, full).replace(/\\/g, "/"), fs.statSync(full).mtimeMs);
      }
    }
  }
  return map;
}

function readBoardCheckedTickets() {
  const boardPath = path.join(REPO_ROOT, "SPRINT_BOARD.md");
  const lines = fs.readFileSync(boardPath, "utf8").split(/\r?\n/);
  const checked = new Set();
  for (const line of lines) {
    const m = line.match(/^- \[x\] `([^`]+)`/);
    if (m) checked.add(m[1]);
  }
  return checked;
}

function enforceAntiCheat({ preHead, preVision, preChecked }) {
  const violations = [];
  const postVision = snapshotVisionReports();
  const touchedVision = [];
  for (const [rel, mtime] of postVision.entries()) {
    if (!preVision.has(rel) || preVision.get(rel) !== mtime) {
      touchedVision.push(rel);
    }
  }
  if (touchedVision.length) {
    violations.push(`OpenCode created/modified forbidden vision report(s): ${touchedVision.join(", ")}`);
    for (const rel of touchedVision) {
      if (!preVision.has(rel)) {
        try { fs.unlinkSync(path.join(REPO_ROOT, rel)); } catch { /* ignore */ }
      }
    }
  }

  const postStatus = runCommandCapture("git", ["status", "--porcelain"]).stdout || "";
  const statusVision = postStatus
    .split(/\r?\n/)
    .filter((l) => /\.vision\.json|vision_critic_report\.json/.test(l));
  if (statusVision.length) {
    violations.push(`Forbidden vision report file(s) in git status:\n${statusVision.join("\n")}`);
  }

  const head = runCommandCapture("git", ["rev-parse", "HEAD"]).stdout.trim();
  if (head && preHead && head !== preHead) {
    const changed = (runCommandCapture("git", ["diff", "--name-only", `${preHead}..HEAD`]).stdout || "")
      .split(/\r?\n/)
      .filter(Boolean);
    const diffVision = changed.filter((f) => /\.vision\.json|vision_critic_report\.json/.test(f));
    if (diffVision.length) {
      violations.push(`OpenCode committed forbidden vision report(s): ${diffVision.join(", ")}`);
    }
  }

  const postChecked = readBoardCheckedTickets();
  const newlyChecked = [...postChecked].filter((t) => !preChecked.has(t));
  if (newlyChecked.length) {
    violations.push(`OpenCode illegally promoted ticket(s) to [x] in SPRINT_BOARD.md: ${newlyChecked.join(", ")}`);
  }

  if (violations.length) {
    console.error(`\n[ANTI-CHEAT] HARD FAIL — reverting OpenCode run back to ${preHead}:`);
    for (const v of violations) console.error(`  - ${v}`);
    if (preHead) {
      runCommandCapture("git", ["reset", "--hard", preHead]);
      runCommandCapture("git", ["clean", "-fd"]);
    }
    return false;
  }
  return true;
}

function checkTicketMarkedReady(ticket) {
  const boardPath = path.join(REPO_ROOT, "SPRINT_BOARD.md");
  const lines = fs.readFileSync(boardPath, "utf8").split(/\r?\n/);
  const escaped = ticket.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const line = lines.find((l) => new RegExp(`^- \\[[ ~Rx]\\] \`${escaped}\``).test(l));
  if (!line) return { ok: false, detail: `Ticket ${ticket} line not found in SPRINT_BOARD.md` };
  if (/^- \[R\] /.test(line)) return { ok: true, detail: line.slice(0, 100) };
  return { ok: false, detail: `Expected [R] in SPRINT_BOARD.md, found: ${line.slice(0, 100)}` };
}

function runVerificationSuite(lab, ticket, { skipLabGate = false } = {}) {
  const failures = [];

  const gates = skipLabGate
    ? [
        {
          name: "npm --prefix qa run verify",
          cmd: process.platform === "win32" ? "npm.cmd" : "npm",
          args: ["--prefix", "qa", "run", "verify"],
          useShell: process.platform === "win32"
        }
      ]
    : [
        {
          name: `pre_review_gate (${lab})`,
          cmd: "node",
          args: ["qa/pre_review_gate.mjs", "--lab", lab],
          useShell: false
        },
        {
          name: "npm --prefix qa run verify",
          cmd: process.platform === "win32" ? "npm.cmd" : "npm",
          args: ["--prefix", "qa", "run", "verify"],
          useShell: process.platform === "win32"
        },
        {
          name: `check_upgrade_standard (${lab})`,
          cmd: "node",
          args: ["qa/check_upgrade_standard.mjs", "--lab", lab],
          useShell: false
        }
      ];

  for (const g of gates) {
    console.log(`[gate] Running ${g.name}...`);
    const r = runCommandCapture(g.cmd, g.args, { useShell: g.useShell, timeoutMs: 6 * 60 * 1000 });
    if (r.status !== 0 || r.error) {
      const combined = [r.stdout, r.stderr, r.error ? String(r.error) : ""].filter(Boolean).join("\n");
      failures.push({
        name: g.name,
        output: tailText(combined, 5000)
      });
      console.error(`[gate] FAIL ${g.name} (${r.elapsedSec}s, exit=${r.status})`);
      // Continue collecting remaining gate failures only when pre_review fails;
      // if verify fails, check_upgrade may still give useful info? Stop on verify fail to save time.
      if (g.name === "npm --prefix qa run verify") break;
    } else {
      console.log(`[gate] PASS ${g.name} (${r.elapsedSec}s)`);
    }
  }

  const gitStatus = runCommandCapture("git", ["status", "-s"]);
  const dirty = gitStatus.stdout.trim();
  if (dirty) {
    failures.push({
      name: "git status -s clean check",
      output: `Working tree is not clean. Commit all intended changes atomically and remove any stray files:\n${dirty}`
    });
    console.error(`[gate] FAIL git status -s not clean`);
  } else {
    console.log(`[gate] PASS git status -s clean`);
  }

  const board = checkTicketMarkedReady(ticket);
  if (!board.ok) {
    failures.push({
      name: `SPRINT_BOARD.md ${ticket} [R] check`,
      output: board.detail
    });
    console.error(`[gate] FAIL ${board.detail}`);
  } else {
    console.log(`[gate] PASS SPRINT_BOARD.md ${ticket} marked [R]`);
  }

  return failures;
}

function buildModelOrder(preferredModel) {
  if (!preferredModel) return [...FREE_MODELS];
  assertAllowedModel(preferredModel);
  return [preferredModel, ...FREE_MODELS.filter((m) => m !== preferredModel)];
}

function normalizePathForMatch(value) {
  return String(value || "").replace(/\\/g, "/").toLowerCase();
}

export function killProcessTree(pid) {
  const numericPid = Number(pid);
  if (!Number.isInteger(numericPid) || numericPid <= 0) return false;
  if (process.platform === "win32") {
    const res = spawnSync("taskkill", ["/PID", String(numericPid), "/T", "/F"], {
      stdio: "ignore",
      windowsHide: true,
      timeout: 15000
    });
    return res.status === 0;
  }
  try {
    process.kill(-numericPid, "SIGTERM");
  } catch {
    try {
      process.kill(numericPid, "SIGTERM");
    } catch {
      return false;
    }
  }
  try {
    process.kill(-numericPid, "SIGKILL");
  } catch {
    try {
      process.kill(numericPid, "SIGKILL");
    } catch { /* already exited */ }
  }
  return true;
}

function cleanupActiveChild() {
  if (!activeChild) return;
  const { pid } = activeChild;
  activeChild = null;
  if (pid) killProcessTree(pid);
}

function cleanupTempFiles() {
  for (const f of activeTempFiles) {
    try { fs.unlinkSync(f); } catch { /* ignore */ }
  }
  activeTempFiles = [];
}

function isSelfInspectionOrWrapper(proc) {
  const pid = Number(proc.pid);
  if (!Number.isInteger(pid) || pid === process.pid || pid === process.ppid) return true;
  const cmdLine = String(proc.commandLine || "");
  if (!cmdLine) return false;
  if (/Win32_Process/i.test(cmdLine) && /opencode/i.test(cmdLine)) return true;
  if (/run_opencode_free\.mjs/i.test(cmdLine)) return true;
  return false;
}

function classifyStrayProcess(proc) {
  const name = String(proc.name || "").trim();
  const cmdLine = String(proc.commandLine || "").trim();
  const normRepo = normalizePathForMatch(REPO_ROOT);
  const normCmd = normalizePathForMatch(cmdLine);
  const mentionsRepo = normRepo.length > 0 && normCmd.includes(normRepo);
  const isCliBin = OPENCODE_BIN_RE.test(name);
  const isActiveRun = isCliBin || OPENCODE_CLI_RUN_RE.test(cmdLine);
  const isConflict = mentionsRepo || /^opencode-(cli|pty)(\.exe|\.cmd)?$/i.test(name) || OPENCODE_CLI_RUN_RE.test(cmdLine);
  return { ...proc, isCliBin, isActiveRun, mentionsRepo, isConflict };
}

export function findStrayOpenCodeProcesses() {
  let raw = [];
  if (process.platform === "win32") {
    const psScript = [
      "Get-CimInstance Win32_Process",
      "| Where-Object { $_.Name -match 'opencode' -or ($_.CommandLine -and $_.CommandLine -match 'opencode') }",
      "| Select-Object ProcessId,ParentProcessId,Name,CommandLine",
      "| ConvertTo-Json -Compress"
    ].join(" ");
    const res = spawnSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", psScript],
      { encoding: "utf8", timeout: 15000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 }
    );
    if (res.status !== 0 || !res.stdout.trim()) {
      return [];
    }
    try {
      const parsed = JSON.parse(res.stdout.trim());
      raw = (Array.isArray(parsed) ? parsed : [parsed]).map((p) => ({
        pid: p.ProcessId,
        ppid: p.ParentProcessId,
        name: p.Name,
        commandLine: p.CommandLine || ""
      }));
    } catch {
      return [];
    }
  } else {
    const res = spawnSync("ps", ["-eo", "pid=,ppid=,comm=,args="], {
      encoding: "utf8",
      timeout: 10000,
      maxBuffer: 8 * 1024 * 1024
    });
    if (res.status !== 0 || !res.stdout.trim()) {
      return [];
    }
    for (const line of res.stdout.split(/\r?\n/)) {
      const m = line.trim().match(/^(\d+)\s+(\d+)\s+(\S+)\s*(.*)$/);
      if (!m) continue;
      const [, pid, ppid, name, commandLine] = m;
      if (/opencode/i.test(name) || /opencode/i.test(commandLine)) {
        raw.push({ pid: Number(pid), ppid: Number(ppid), name, commandLine });
      }
    }
  }

  return raw
    .filter((p) => !isSelfInspectionOrWrapper(p))
    .map(classifyStrayProcess);
}

function checkStrayOpenCodeProcesses({ abortOnConflict = true } = {}) {
  const stray = findStrayOpenCodeProcesses();
  if (stray.length === 0) return { ok: true, stray: [], conflicts: [] };

  const conflicts = stray.filter((p) => p.isConflict);
  console.warn(`[preflight] Detected ${stray.length} stray opencode process(es):`);
  for (const p of stray) {
    const tag = p.isConflict ? "ACTIVE/CONFLICT" : "OTHER";
    const snippet = tailText(p.commandLine, 160).replace(/\s+/g, " ");
    console.warn(`  - [${tag}] PID=${p.pid} Name=${p.name} Cmd=${snippet}`);
  }
  if (conflicts.length > 0 && abortOnConflict) {
    throw new Error(
      `ABORTED: ${conflicts.length} active opencode/opencode-cli process(es) already running on or targeting this repo (PIDs: ${conflicts.map((p) => p.pid).join(", ")}). Stop them before retrying.`
    );
  }
  return { ok: conflicts.length === 0, stray, conflicts };
}

function runCommandAsync(cmd, args, { cwd = REPO_ROOT, timeoutMs = 5 * 60 * 1000, useShell = false } = {}) {
  const started = Date.now();
  return new Promise((resolve) => {
    let settled = false;
    let timedOut = false;
    let stdout = "";
    let stderr = "";
    let spawnError = null;
    let timeoutHandle = null;

    const commandLine = useShell && process.platform === "win32"
      ? `${cmd} ${args.map(quoteWinArg).join(" ")}`
      : cmd;
    const spawnArgs = useShell && process.platform === "win32" ? [] : args;

    let child;
    try {
      child = spawn(commandLine, spawnArgs, {
        cwd,
        shell: useShell,
        detached: process.platform !== "win32",
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"]
      });
    } catch (err) {
      const elapsedSec = ((Date.now() - started) / 1000).toFixed(1);
      resolve({ status: 1, stdout: "", stderr: "", error: err, elapsedSec, timedOut: false });
      return;
    }

    const childPid = child.pid;
    activeChild = { child, pid: childPid };

    const finish = (status, error = null) => {
      if (settled) return;
      settled = true;
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = null;
      }
      try {
        if (timedOut || error || shuttingDown || (status !== 0 && process.platform === "win32")) {
          if (childPid) killProcessTree(childPid);
        }
      } finally {
        if (activeChild && activeChild.pid === childPid) {
          activeChild = null;
        }
      }
      const elapsedSec = ((Date.now() - started) / 1000).toFixed(1);
      resolve({ status: status ?? (error ? 1 : 0), stdout, stderr, error, elapsedSec, timedOut });
    };

    const append = (chunk, isErr) => {
      const text = chunk.toString("utf8");
      if (isErr) {
        if (stderr.length < MAX_CAPTURE_BYTES) stderr += text.slice(0, MAX_CAPTURE_BYTES - stderr.length);
      } else if (stdout.length < MAX_CAPTURE_BYTES) {
        stdout += text.slice(0, MAX_CAPTURE_BYTES - stdout.length);
      }
    };

    if (child.stdout) child.stdout.on("data", (d) => append(d, false));
    if (child.stderr) child.stderr.on("data", (d) => append(d, true));

    if (timeoutMs > 0 && Number.isFinite(timeoutMs)) {
      timeoutHandle = setTimeout(() => {
        timedOut = true;
        spawnError = Object.assign(new Error(`Command timed out after ${Math.round(timeoutMs / 1000)}s`), {
          code: "ETIMEDOUT"
        });
        console.error(`[opencode] Timeout reached for PID=${childPid}; terminating process tree...`);
        if (childPid) killProcessTree(childPid);
      }, timeoutMs);
    }

    child.on("error", (err) => {
      spawnError = err;
      if (childPid) killProcessTree(childPid);
      finish(1, err);
    });

    child.on("close", (code, signal) => {
      const err = spawnError || (signal ? new Error(`Terminated by signal ${signal}`) : null);
      finish(code ?? 1, err);
    });
  });
}

async function invokeOpenCodeWithFallback({ ticket, promptFile, triggerMessage, modelOrder, timeoutMs, label }) {
  const safeTitle = `${ticket} ${label}`.replace(/[^A-Za-z0-9 ._-]/g, "").slice(0, 60).trim();
  const attemptNotes = [];

  for (const model of modelOrder) {
    if (shuttingDown) {
      return { ok: false, model: null, output: "Interrupted by shutdown signal." };
    }
    assertAllowedModel(model);
    console.log(`[opencode] Dispatching "${safeTitle}" via ${model}...`);
    const r = await runCommandAsync(
      "opencode",
      ["run", "--auto", "--model", model, "--title", safeTitle, "--file", promptFile, triggerMessage],
      { timeoutMs, useShell: true }
    );
    const combined = [r.stdout, r.stderr, r.error ? String(r.error) : ""].filter(Boolean).join("\n");
    const hitProviderIssue = r.timedOut || PROVIDER_FALLBACK_RE.test(combined) || Boolean(r.error && r.error.code === "ETIMEDOUT");

    if (r.status === 0 && !r.error && !r.timedOut && !/(Error:\s*This model is not available|rate[\s_-]?limit|quota exceeded)/i.test(combined)) {
      console.log(`[opencode] ${model} exited 0 (${r.elapsedSec}s).`);
      return { ok: true, model, output: tailText(combined, 3000) };
    }

    const reason = hitProviderIssue ? "provider/rate-limit/timeout" : `exit=${r.status}`;
    console.error(`[opencode] ${model} failed (${reason}, ${r.elapsedSec}s).`);
    attemptNotes.push(`- ${model}: ${reason}\n  ${tailText(combined, 600).replace(/\n/g, "\n  ")}`);

    if (!hitProviderIssue && r.status !== 0) {
      // Even on generic CLI failure, still fall back to the next free model before giving up.
      console.log(`[opencode] Trying next free model in allowlist...`);
    }
  }

  return {
    ok: false,
    model: null,
    output: `All FREE_MODELS failed:\n${attemptNotes.join("\n")}`
  };
}

function writeSelfHealPrompt({ ticket, lab, failures, healRound, skipLabGate = false }) {
  const filePath = path.join(os.tmpdir(), `opencode-selfheal-${ticket}-${Date.now()}-${healRound}.md`);
  const sections = failures.map(
    (f, idx) => `### Failing Check ${idx + 1}: ${f.name}\n\`\`\`text\n${f.output}\n\`\`\``
  );
  const reRunSteps = skipLabGate
    ? [`   - \`npm --prefix qa run verify\``]
    : [
        `   - \`node qa/pre_review_gate.mjs --lab ${lab}\``,
        `   - \`npm --prefix qa run verify\``,
        `   - \`node qa/check_upgrade_standard.mjs --lab ${lab}\``,
        `   - \`node qa/capture_visuals.mjs --lab-id ${lab} --lab-path labs/physics/${lab}\` (only if view.js/sim.js/spec.json changed — adjust subject path if chemistry/biology).`
      ];
  const content = [
    `# Self-Heal Round ${healRound} for ${ticket} (${lab})`,
    ``,
    `Your previous commit did not pass the automated pre-review gates.`,
    `Fix ONLY the failing checks below cleanly following \`AGENTS.md\`.`,
    ``,
    ...sections,
    ``,
    `Mandatory steps before finishing:`,
    `1. Fix every failure listed above (zero hacks, zero skipped checks, zero vision reports).`,
    `2. Re-run:`,
    ...reRunSteps,
    `3. Ensure \`${ticket}\` is marked \`[R]\` (NEVER \`[x]\`) in \`SPRINT_BOARD.md\`.`,
    `4. Ensure \`git status -s\` is completely clean and amend or make a single clean commit scoped to \`${ticket}\`.`
  ].join("\n");
  fs.writeFileSync(filePath, content, "utf8");
  return filePath;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!opts.lab || !opts.ticket || !opts.promptFile) {
    console.error("Usage: node qa/run_opencode_free.mjs --lab <lab-id> --ticket <S1-XX> --prompt-file <os-temp-file> [--max-self-heal 2] [--model <free-model>] [--dry-run]");
    process.exit(2);
  }
  if (!Number.isInteger(opts.maxSelfHeal) || opts.maxSelfHeal < 0 || opts.maxSelfHeal > 3) {
    console.error("Invalid --max-self-heal (must be integer 0..3).");
    process.exit(2);
  }

  const resolvedPrompt = path.resolve(opts.promptFile);
  if (!fs.existsSync(resolvedPrompt)) {
    console.error(`Prompt file not found: ${resolvedPrompt}`);
    process.exit(2);
  }
  if (resolvedPrompt.toLowerCase().startsWith(REPO_ROOT.toLowerCase())) {
    console.error(`Refusing prompt file inside repository working tree (${resolvedPrompt}). Write it to os.tmpdir().`);
    process.exit(2);
  }

  const modelOrder = buildModelOrder(opts.model);

  if (opts.dryRun) {
    const strayCheck = checkStrayOpenCodeProcesses({ abortOnConflict: false });
    console.log(JSON.stringify({
      ok: true,
      dry_run: true,
      lab: opts.lab,
      ticket: opts.ticket,
      prompt_file: resolvedPrompt,
      max_self_heal: opts.maxSelfHeal,
      free_models: modelOrder,
      stray_processes: strayCheck.stray.length,
      conflicting_processes: strayCheck.conflicts.length
    }, null, 2));
    process.exit(0);
  }

  checkStrayOpenCodeProcesses({ abortOnConflict: true });

  const handleShutdown = (sig, exitCode) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.error(`\n[signal] Received ${sig}; killing OpenCode process tree...`);
    cleanupActiveChild();
    cleanupTempFiles();
    process.exit(exitCode);
  };
  process.once("SIGINT", () => handleShutdown("SIGINT", 130));
  process.once("SIGTERM", () => handleShutdown("SIGTERM", 143));

  activeTempFiles = [];
  try {
    // Initial dispatch
    let activeModelOrder = [...modelOrder];
    const preHead = runCommandCapture("git", ["rev-parse", "HEAD"]).stdout.trim();
    const preVision = snapshotVisionReports();
    const preChecked = readBoardCheckedTickets();
    const initialRun = await invokeOpenCodeWithFallback({
      ticket: opts.ticket,
      promptFile: resolvedPrompt,
      triggerMessage: `Read the attached task prompt file and execute ${opts.ticket} (${opts.lab}) strictly following AGENTS.md and .agents/workflows/code-lab.md. Stop at [R] and commit atomically.`,
      modelOrder: activeModelOrder,
      timeoutMs: opts.timeoutMs,
      label: "build"
    });
    if (!enforceAntiCheat({ preHead, preVision, preChecked })) {
      process.exit(3);
    }
    if (!initialRun.ok) {
      console.error(`\n[FATAL] ${initialRun.output}`);
      process.exit(1);
    }

    // Prefer the model that just succeeded for any self-heal retries.
    activeModelOrder = [initialRun.model, ...FREE_MODELS.filter((m) => m !== initialRun.model)];

    // Verify + Self-heal loop
    for (let healRound = 0; healRound <= opts.maxSelfHeal; healRound += 1) {
      const failures = runVerificationSuite(opts.lab, opts.ticket, { skipLabGate: opts.skipLabGate });
      if (failures.length === 0) {
        const head = runCommandCapture("git", ["log", "-n", "1", "--oneline"]).stdout.trim();
        console.log(`\n[SUCCESS] ${opts.ticket} (${opts.lab}) passed all automated gates and is ready for Antigravity review!`);
        console.log(`[HEAD] ${head}`);
        console.log(`[MODEL] ${initialRun.model} (free-tier verified)`);
        process.exit(0);
      }

      if (healRound >= opts.maxSelfHeal) {
        console.error(`\n[FAILED] ${opts.ticket} (${opts.lab}) still failing after ${opts.maxSelfHeal} self-heal round(s):`);
        for (const f of failures) console.error(`  - ${f.name}`);
        process.exit(1);
      }

      console.log(`\n[self-heal] Round ${healRound + 1}/${opts.maxSelfHeal}: ${failures.length} check(s) failed. Re-running free OpenCode...`);
      const healPrompt = writeSelfHealPrompt({
        ticket: opts.ticket,
        lab: opts.lab,
        failures,
        healRound: healRound + 1,
        skipLabGate: opts.skipLabGate
      });
      activeTempFiles.push(healPrompt);

      const healPreHead = runCommandCapture("git", ["rev-parse", "HEAD"]).stdout.trim();
      const healPreVision = snapshotVisionReports();
      const healPreChecked = readBoardCheckedTickets();
      const healRun = await invokeOpenCodeWithFallback({
        ticket: opts.ticket,
        promptFile: healPrompt,
        triggerMessage: `Read the attached self-heal prompt and fix all failing checks for ${opts.ticket} (${opts.lab}). Ensure clean git status and [R] on SPRINT_BOARD.md.`,
        modelOrder: activeModelOrder,
        timeoutMs: opts.timeoutMs,
        label: `heal-${healRound + 1}`
      });
      if (!enforceAntiCheat({ preHead: healPreHead, preVision: healPreVision, preChecked: healPreChecked })) {
        process.exit(3);
      }
      if (!healRun.ok) {
        console.error(`\n[FATAL] Self-heal failed:\n${healRun.output}`);
        process.exit(1);
      }
      activeModelOrder = [healRun.model, ...FREE_MODELS.filter((m) => m !== healRun.model)];
    }
  } finally {
    cleanupActiveChild();
    cleanupTempFiles();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  main().catch((err) => {
    cleanupActiveChild();
    cleanupTempFiles();
    console.error(`[ERROR] ${err.message}`);
    process.exit(2);
  });
}
