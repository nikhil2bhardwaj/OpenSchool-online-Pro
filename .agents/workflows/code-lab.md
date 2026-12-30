# OpenCode Lab Engineering Workflow (`code-lab`)

Use this checklist for every `S1-XX` / `S4-XX` lab ticket in `OpenSchool-online`. Stop at `[R]` — **never** write vision reports (`qa/reports/*.vision.json` or `qa/artifacts/*/vision_critic_report.json`) and **never** mark `[x]` in `SPRINT_BOARD.md`.

## 1. Non-Negotiable Architecture & Science Rules
- **Zero-dependency runtime:** Pure vanilla ES6 modules, HTML5, CSS3. No React/Vite/Tailwind/CDN/Node built-ins. Only allowed `http://` string is `http://www.w3.org/2000/svg`.
- **SI units internally** in `sim.js` (`m`, `kg`, `s`, `A`, `K`, `mol`, `cd`, `V`, `Ω`, `Hz`). Convert (`cm`, `mm`, `mA`, `µA`) at presentation only.
- **Fault sync:** Every fault code emitted by `sim.js` must be declared in `spec.json.faults` **AND** synced into `docs/SYLLABUS_MANIFEST.json` (`fault_modes`) for that lab.
- **Worked examples & content:** `spec.json.worked_examples.length >= 2` with zero `?` draft placeholders. Every `viva_bank` entry with `uses_student_readings: true` must include valid `{{latest.*}}` / `{{result.*}}` / `{{mean.*}}` placeholders in **both** `question` and `model_answer`, matching keys supported by `core/app.js` `resolvePlaceholders()`.

## 2. `sim.js` Hard Standards
- Export all 6 contracts: `CONSTANTS`, `createInitialState`, `step`, `evaluate`, `captureReading`, `summarize`.
- `evaluate({})` must succeed with `faults: []` and `canLog: true`.
- `step(null, { type: "reset" })` must safely return a fresh default state object (immutable reducer).
- `summarize([])`, `summarize(null)`, `summarize(undefined)`, and `summarize(singleObj)` must never throw.
- Symmetric `NUMBER_BOUNDS.step` snapping (no negative half-step bias from `+ 1e-9` before `Math.round`; snap signed fields like `zeroErrorMm` consistently in both `step()` and `evaluate()`).
- Verify `resetFaults` clears every fault cleanly without clobbering unrelated student parameters.

## 3. `view.js` & Instrument Craft Standards
- **Bench coordinate frame:** `viewBox="0 0 960 560"` (`preserveAspectRatio="xMidYMid meet"`).
- **`hostTwoUp` rule:** Do **not** set `hostTwoUp: true` unless `setup(host, ...)` appends **2** children to `host` (e.g. a canonical companion instrument from `instruments/<domain>/instruments.js` + the `960×560` bench board).
- **Grounded apparatus:** Support frames/stands rest cleanly on the wooden base (`y = 470`) — no floating apparatus. Keep `faultBadge` below the wood base (`y = 542`), clearly above the `900 px` desktop fold.
- **Lockstep interactive handle:**
  - Bind `[data-interactive-handle]` directly on real moving hardware (`tabindex="0"`, `role="slider"`, ARIA value attributes).
  - Guard `onPointerMove` with a `dragging` boolean flag so stray hover never mutates state.
  - Use `e.currentTarget` for `setPointerCapture` / `releasePointerCapture`.
  - Translate moving parts (jaws/thimble/spindle/bob/stage/pointer) in lockstep with sim state.
  - `destroy()` must remove all listeners (`listeners.splice(0)`), disconnect `ResizeObserver`, and destroy the Canvas lifecycle.
- **Optical precision loupe (`[data-loupe]`):**
  - SVG `r = 115` (rendered `>= 110 × 110 px`), cream face (`var(--inst-face)`), clear of all bench labels (keep bench labels left of loupe rim).
  - Orientation of hairline and ticks must match the physical instrument (horizontal datum line for vertical circular scales; vertical crosshair for horizontal vernier/ruler scales).
  - Show real moving scale/meniscus/specimen geometry — never static fake ticks or clipped readouts.
- **HiDPI HTML5 Canvas 2D (`core/canvas_utils.js`):**
  - Overlay at `z-index: 2`, `pointer-events: none`, `xMidYMid meet` transform (`Math.min(cssW / 960, cssH / 560)`).
  - Wrap drawing inside `ctx.clip()`.
  - Resolve **all** Canvas colors via `getCssVar(token, "")` — **zero** raw `#hex` or `rgba()` literals or fallbacks.
  - **Zero** `ctx.fillText(...)` calls. Gate fault overlays per active fault code.
- **No DOM/toast anti-patterns:** Zero `innerHTML`, zero unused `getDpr` imports, zero repeated `api.showToast(...)` inside `render()`.

## 4. Behavioral Test Standards (`sim.test.mjs` & `qa/<lab>.test.mjs`)
- **Zero UTF-8 BOM** (`EF BB BF`) in any `qa/*.test.mjs`.
- **Zero hollow tests:** No `assert.ok(true)`, no `src.includes(...)`, no `readFileSync(...).includes(...)` on `.js`/`.mjs` sources, no unbounded `while (queue.length)`.
- **Required real assertions:**
  - `sim.test.mjs`: initial state immutability, exact physics math (including `2 × |ZE|` flip / rollovers / edge clamps), `evaluate({})`, `step(null)`, `summarize(singleObj)`, `summarize([])`, every fault triggers & clears via `resetFaults`.
  - `qa/<lab>.test.mjs`: mounted DOM/SVG checks (no `readFileSync` on JS), real `content.json` placeholder validation against `core/app.js`, Canvas color setter spy (reject raw hex/`rgba`/`var(--`/"token" fallback bugs), recorded `moveTo`/`lineTo` rAF coordinate diff (`t0+100` vs `t0+600`), runtime non-16:9 (`1000×400`) `ctx.scale`/`ctx.translate` scaling, per-fault Canvas gating, loupe shift on interaction, lockstep handle/apparatus motion, and `destroy()` asserting `listeners === 0`, `roDisconnects > 0`, and `rafCanceled > 0`.

## 5. Mandatory Pre-Commit Gate Sequence
Run from repo root (`d:\Downloads\OpenSchool-online`) and paste the **exact** stdout summary lines into your handoff:
```powershell
node qa/pre_review_gate.mjs --lab <lab-id>
node --test labs/<subj>/<lab-id>/sim.test.mjs
node --test qa/<lab-test>.test.mjs
npm --prefix qa run verify
node qa/check_upgrade_standard.mjs --lab <lab-id>
node qa/capture_visuals.mjs --lab-id <lab-id> --lab-path labs/<subj>/<lab-id>
```
Then:
1. Update the ticket checkbox in `SPRINT_BOARD.md` from `[~]` to **`[R]`** (never `[x]`).
2. Verify `git status -s` shows zero stray temp files.
3. Make **one atomic commit** keyed to the ticket ID (`feat(S1-XX): ...` or `fix(S1-XX): ...`).
4. Stop and report exact gate counts + commit SHA for Antigravity review.
