# Antigravity Independent Review Workflow (`review-lab`)

Run this 4-step independent review only after OpenCode stops at `[R]` for a ticket (`S1-XX` / `S4-XX`). Do **not** rewrite the lab yourself — bounce defects cleanly back to OpenCode with exact file paths and line numbers.

## Step 1 — Automated Pre-Review, Git, BOM & Diff Audit
1. Check `git status -s` (must be clean, zero stray root files) and `git show --stat HEAD` (single atomic ticket commit, no vision reports written by OpenCode).
2. Run:
   ```powershell
   node qa/pre_review_gate.mjs --lab <lab-id>
   ```
3. Audit the diff (`git diff <prev>..HEAD -- ':!SPRINT_BOARD.md'`) for:
   - Exact ticket requirement coverage (physics math, SI units, rounding symmetry, fault toggles, `spec.json` + `SYLLABUS_MANIFEST.json` sync).
   - `view.js` craft (`hostTwoUp`, grounded wood base, lockstep handle with `dragging` guard & `e.currentTarget`, `r = 115` cream loupe orientation & ticks, `ctx.clip()`, `getCssVar(token, "")`, zero `ctx.fillText`, `destroy()` cleanup).
   - Real behavioral tests in `sim.test.mjs` and `qa/<lab>.test.mjs` (no hollow assertions, no `readFileSync` JS checks, no unbounded rAF loops).

## Step 2 — Fresh 4-PNG Multimodal Visual Inspection
1. Confirm timestamps of all 4 PNGs under `qa/artifacts/<lab-id>/` are fresh (captured after the code edits):
   - `01_desktop_initial.png` (`1440×900`)
   - `02_desktop_active.png` (`1440×900`)
   - `03_desktop_fault_or_graph.png` (`1440×900`)
   - `04_mobile_layout.png` (`390×844`)
2. Read all 4 PNGs directly with `read_file` and verify against `docs/VISION_RUBRIC.md`:
   - Grounded bench composition (no floating apparatus, no dead half-width empty card).
   - Lockstep visual state changes from `01` → `02` (handle, moving hardware, loupe reading/ticks).
   - Active fault visibility in `03` (`faultBadge` at `y = 542` inside `900 px` fold, clipped Canvas fault overlay).
   - Zero overlapping/clipped text, legible loupe hairline & readout, clean `390×844` mobile stacking with zero horizontal overflow.

## Step 3 — Exact Gate Stdout Verification
Run and verify exit `0` with exact counts recorded:
```powershell
node --test labs/<subj>/<lab-id>/sim.test.mjs
node --test qa/<lab-test>.test.mjs
npm --prefix qa run verify
node qa/check_upgrade_standard.mjs --lab <lab-id>
```
Check `check_upgrade_standard.mjs` output for rendered `[data-loupe]` `>= 110 × 110 px` (when required), drag+keyboard handle mutation, and Canvas `dprOk: true`.

## Step 4 — Verdict, `SPRINT_BOARD.md` Commit & Next Prompt
- **If PASS (zero blocking defects):**
  1. Mark ticket `[x]` in `SPRINT_BOARD.md` with commit SHA, exact gate counts, and concise credited summary (note any minor non-blocking polish for `S1-19`).
  2. Commit: `chore(review): verify S1-XX`
  3. In **Hands-Free Autopilot** mode, write the next `[ ]` ticket's prompt to `os.tmpdir()` and invoke `node qa/run_opencode_free.mjs` (never paid models, max 2 self-heal rounds).
- **If BOUNCE (any defect found):**
  1. Mark ticket `[ ]` in `SPRINT_BOARD.md` with credited fixes (do not regress) and exact numbered Round `N` defects with file paths & line numbers.
  2. Commit: `chore(review): bounce S1-XX round N`
  3. Write a surgical Round `N+1` remediation prompt to `os.tmpdir()` and invoke `node qa/run_opencode_free.mjs` (or output it if running manually).

## Free-Model Autopilot Wrapper (`qa/run_opencode_free.mjs`)
Always dispatch OpenCode exclusively via:
```powershell
node qa/run_opencode_free.mjs --lab <lab-id> --ticket <S1-XX> --prompt-file <os-temp-file> --max-self-heal 2
```
- Hard-locked to the verified `FREE_MODELS` allowlist inside `qa/run_opencode_free.mjs` (refuses any non-allowlisted model).
- Refuses prompt files inside the repo working tree (always write prompts to `os.tmpdir()` and delete afterward).
- Automatically falls back across free providers on rate-limit / quota / usage-tier / timeout errors.
- Runs `qa/pre_review_gate.mjs`, `npm --prefix qa run verify`, `qa/check_upgrade_standard.mjs`, `git status -s` clean check, and `SPRINT_BOARD.md` `[R]` check in a self-heal loop before returning control to Antigravity.

### Autopilot Circuit Breakers (STOP Immediately If Any Trigger)
- Same ticket bounces **more than 2 times** in autopilot.
- Every model in `FREE_MODELS` fails or rate-limits.
- `git status` shows merge conflicts or unexpected edits outside the active ticket scope.
- `S1-19` is verified `[x]`.
