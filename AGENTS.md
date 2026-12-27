# AGENTS.md — OpenSchool-online Autonomous Engineering Constitution

> **READ THIS FIRST.** Every autonomous AI agent operating on `OpenSchool-online` (in OpenCode, Antigravity, or any other harness) must read and strictly obey this file and `SPRINT_BOARD.md` before reading, creating, or modifying any code.

## 1. Architecture & Non-Negotiable Rules

1. **Zero-Dependency Static Runtime (Cache-First Offline PWA):**
   - All browser-executed code (`/core`, `/instruments`, `/labs`, `index.html`, `sw.js`, `manifest.webmanifest`) MUST be pure vanilla ES6 modules (`type="module"`), HTML5, and CSS3.
   - **FORBIDDEN in runtime:** React, Vue, Svelte, Tailwind CDN, Vite, Webpack, Rollup, npm packages, TypeScript compilation steps, Node built-ins (`fs`, `path`, `process`), or any external CDN/network URLs (Google Fonts, Chart.js, MathJax, etc.). The only permitted `http://` string in runtime code is the SVG XML namespace URI `http://www.w3.org/2000/svg`.
   - All math rendering uses semantic HTML (`<sup>`, `<sub>`, Unicode symbols, or lightweight local CSS fractions).
   - `sw.js` MUST use a **cache-first strategy** for static runtime assets and precache all implemented labs' runtime files (`spec.json`, `content.json`, `sim.js`, `view.js`), verified by `npm --prefix qa run check:imports`.

2. **Strict Runtime vs. QA Isolation:**
   - Node.js scripts, Playwright tests, and JSON validation tooling live **exclusively** inside `/qa`.
   - **Zero root-level scratch scripts or log dumps.** Temporary scripts/output must never be written to the repo root; `.opencode/cache/`, `tmpout.txt`, and `*.log` are gitignored.
   - Runtime files must NEVER import from `/qa`.
   - **Zero Python dependency** in QA — visual grading is performed directly by multimodal agents following `docs/VISION_RUBRIC.md` and validated via `qa/validate_vision_report.mjs`.

3. **Full Visual & Interaction Standard (Pure 2D SVG + HiDPI Canvas 2D):**
   - No WebGL or Three.js in v1.
   - **Standard bench coordinate frame:** Primary SVG lab benches target `viewBox="0 0 960 560"` (`preserveAspectRatio="xMidYMid meet"`) with responsive scaling down to `390×844` mobile portrait (zero horizontal overflow).
   - **Direct manipulation + keyboard accessibility:** Interactive hardware MUST support direct pointer/touch dragging on the apparatus *plus* keyboard-accessible fine-tuning (arrows/sliders): jockey on meter bridge wire, Vernier jaws, screw-gauge/spherometer micrometer thimbles, burette stopcock, pendulum bob, optical bench carriages, and microscope stage/focus knobs.
   - **Precision optical loupe:** Fine-scale measurement instruments (burette meniscus, vernier coincidence, screw gauge circular scale, spherometer, travelling microscope) MUST provide a `110px` diameter `3×–5×` optical loupe with crosshair hairline.
   - **HiDPI HTML5 Canvas 2D (`core/canvas_utils.js`):** Use Canvas 2D (DPR-capped via `prepareCanvasFrame` / `withCanvasLifecycle` / `observeCanvasResize`) for continuous physical/chemical/biological phenomena: liquids/meniscus/swirling diffusion, Bunsen flames, optical rays/waves/diffraction fringes, microscope continuous focus blur & cellular histology, and falling bodies.
   - **Toast & DOM safety:** Never use `innerHTML` for dynamic strings (use `textContent` / DOM helpers). Never emit repeated `api.showToast(...)` spam inside `render()` — gate fault toasts and audio on state transitions.

4. **Strict Engine / View / Content Separation:**
   - `sim.js`: 100% pure deterministic ES6 math & state machine. Zero DOM, zero `window`, zero `document`, zero `canvas`. Must run natively in Node.js (`node --test`).
   - `view.js`: Pure 2D SVG/Canvas rendering, pointer/touch/keyboard handlers, and Web Audio foley consuming `sim.js` and `/instruments/*`.
   - `content.json`: Structured NCERT/CBSE concept primer, worked examples, viva rubric, and exam traps.

5. **Shared Parametric Instrument Policy:**
   - NEVER hand-code a bespoke ammeter, voltmeter, galvanometer, rheostat, burette, conical flask, optical bench, vernier caliper, screw gauge, stopwatch, or microscope inside `labs/<subj>/<id>/view.js`.
   - Always import directly from `/instruments/<domain>/instruments.js` (avoid fragile multi-hop re-export shims). When modifying any shared module under `instruments/*`, run `npm --prefix qa run check:imports` AND `node qa/smoke_playwright.mjs` to catch regressions across every dependent lab and `instruments/gallery.html`.

6. **Offline-First Persistence:**
   - All student observation tables, progress, settings (audio mute, parallax, optional AI endpoint), and viva scores persist locally via `core/store.js` (IndexedDB `OpenSchoolDB`).
   - Never require network access, authentication, or backend servers for any lab feature. Optional AI tutor mode (`core/tutor_bridge.js`) must always enforce a timeout and fall back cleanly to the offline rubric.

---

## 2. File Ownership Matrix

| Role | Read Access | Allowed Write Paths | Forbidden Paths |
| :--- | :--- | :--- | :--- |
| **Platform Engineer (Core/PWA/QA)** | Entire repository | `core/*`, `sw.js`, `manifest.webmanifest`, `index.html`, `docs/SYLLABUS_MANIFEST.json`, `qa/*`, `SPRINT_BOARD.md` | — |
| **A1. Architect & Spec** | `MASTER_PLAN.md`, `AGENTS.md`, `docs/*` | `labs/<subj>/<id>/spec.json` | `core/*`, `instruments/*`, `sim.js`, `view.js` |
| **A2. Simulation Engine** | `spec.json`, `AGENTS.md` | `labs/<subj>/<id>/sim.js`, `labs/<subj>/<id>/sim.test.mjs` | `view.js`, `content.json`, `core/*` |
| **A3. Instrument & Visual** | `spec.json`, `sim.js`, `docs/DESIGN_SYSTEM.md`, `instruments/*` | `labs/<subj>/<id>/view.js`, `instruments/<domain>/*` *(must run full `check:imports` + `smoke`)* | `sim.js`, `content.json`, `qa/*` |
| **A4. Pedagogy & Content** | `spec.json`, `sim.js`, `docs/SYLLABUS_MANIFEST.json` | `labs/<subj>/<id>/content.json` | `sim.js`, `view.js`, `core/*` |
| **A5. QA & Visual Critic** | Entire repository | `qa/reports/<id>.vision.json`, `qa/artifacts/<id>/*`, `qa/tests/*` *(Antigravity / independent reviewer only — OpenCode MUST NOT write vision reports)* | `labs/*`, `core/*`, `instruments/*` |

---

## 3. Authoritative NCERT / CBSE Class 9–12 Scientific Conventions

Every `sim.js`, `view.js`, and `content.json` MUST obey these conventions with zero contradiction between code and textbook theory:

### Physics
- **Units:** Strict SI units internally (`m`, `kg`, `s`, `A`, `K`, `mol`, `cd`, `V`, `Ω`, `Hz`). Display conversions (`cm`, `mm`, `mA`, `µA`) happen only at the presentation layer.
- **Ray Optics (New Cartesian Sign Convention):** Light travels left → right; Pole (`P`) or Optical Centre (`O`) is `(0, 0)`; distances right of origin are positive, left are negative; heights above principal axis are positive, below are negative. Mirror: `1/v + 1/u = 1/f`, `m = -v/u`. Lens: `1/v - 1/u = 1/f`, `m = +v/u`.
- **Thermodynamics (Physics Convention):** `ΔQ = ΔU + ΔW`, where `ΔW = PΔV` is work done **by** the system.
- **Electricity & Circuits:** Conventional current flows `+` → `-` externally. Meter over-range pegs needle and triggers `FAULT_OVERLOAD`; zero-resistance short triggers `FAULT_SHORT_CIRCUIT` / blown fuse.
- **Measurement & Error:** Model Least Count (`LC`) and signed Zero Error (`ZE`) explicitly: `Corrected Reading = Observed Reading − Zero Error`.
- **Inclined Plane Friction:** Pull string/spring balance **parallel to the inclined plane** (not horizontal).
- **Archimedes Relative Density:** Distinguish `RD (water reference) = ρ_solid / ρ_water = (W_air · ρ_liquid) / (F_b · ρ_water)` from `ρ_solid / ρ_liquid = W_air / F_b`.

### Chemistry
- **Thermodynamics (IUPAC/NCERT Convention):** `ΔU = q + w`, where `w = -P_ext ΔV` is work done **on** the system.
- **Volumetric Analysis (Titrations):**
  - Burette readings always read to **2 decimal places** (`0.05 mL` or `0.1 mL` LC per CBSE apparatus).
  - Colorless aqueous solutions (`NaOH`, `HCl`, oxalic acid) are read at the **lower meniscus**; deeply colored solutions (`KMnO₄`) are read at the **upper meniscus**.
  - **Acid-Base (`chem-11-acid-base-titration`):** Phenolphthalein colorless `< 8.2`, pale permanent pink `8.3–9.0`, deep magenta `> 10.0`.
  - **Redox (`chem-12-kmno4-titration`):** Self-indicating `KMnO₄` (pale permanent pink endpoint); requires dilute `H₂SO₄` (missing acid → brown `MnO₂` precipitate fault); oxalic acid requires `55–60 °C` warming (`2M₁V₁ = 5M₂V₂`); Mohr's salt needs no warming (`M₁V₁ = 5M₂V₂`).
- **Qualitative Salt Analysis:** Follow systematic NCERT group separation (Dry tests → Preliminary wet tests → Anion groups → Cation Groups 0–VI) with accurate precipitate colors and flame wavelengths.

### Biology
- **Microscopy:** `Total Magnification = Eyepiece × Objective` (e.g., `10× × 40× = 400×`). Continuous physical blur; fine focus resolves crisp cellular structures only within a narrow focal plane.
- **Staining & Specimens:** Accurate NCERT stains (Safranin for plant cell walls/xylem, Acetocarmine for onion root tip chromosomes, Methylene blue for cheek cells, Iodine for starch).

---

## 4. Mandatory Code & Interface Contracts

### 4.1 `sim.js` Contract (Pure ES6 Module)

Every `labs/<subj>/<id>/sim.js` MUST export all **6** named exports:

```js
export const CONSTANTS = {};                       // Exact constants & formulas (matched against spec.json/content.json)
export function createInitialState(config = {}) {} // Plain JSON-serializable default state
export function step(state, action) {}             // Pure immutable reducer: (state, action) -> new state (guards null/invalid)
export function evaluate(state) {}                 // Pure derived values, SI intermediates, faults & canLog/logBlockReason
export function captureReading(state) {}           // Formatted observation row matching observation_table columns (or null if blocked)
export function summarize(trials = []) {}          // Returns { items: [{label, value, detail?}], values: {}, fit? } for Stage 4/5
```

### 4.2 Shared Instrument Contract (`instruments/<domain>/instruments.js`)

Every exported `mount<InstrumentName>(container, initialState = {})` MUST append to `container` and return:

```js
{
  element,                 // Root HTMLElement mounted inside container
  render(patch = {}) {},   // Merges patch into state (never resets unrelated explicit flags) & redraws
  resize() {},             // Re-scales any HiDPI Canvas backing store
  destroy() {},            // Removes element, event listeners, rAF loops, and ResizeObservers
  getState() {}            // Returns shallow copy of current instrument state
}
```

Returning raw SVG `<g>` nodes or mutating globals is strictly forbidden.

### 4.3 `view.js` Contract (Pure 2D SVG + HiDPI Canvas)

Every `labs/<subj>/<id>/view.js` MUST export:

```js
export function primerDiagram() {}   // Optional inline SVG schematic for Stage 1 (strictly within viewBox bounds)
export function mount(container, api) { // api: { getState, dispatch, logReading, playSound, showToast }
  return {
    render(state, derived) {},       // Updates SVG/Canvas; never spam showToast() or playSound() on unchanged faults
    resize() {},                     // Re-scales HiDPI Canvas layers
    destroy() {}                     // Cleans up listeners, rAF, observers, and mounted instruments
  };
}
```

### 4.4 `content.json` Contract
- Conforms strictly to `qa/schema/content.schema.json` (note singular **`qa/schema/`**).
- Must include: concise `concept_primer`, `apparatus_checklist`, `procedure_steps`, `precautions`, `sources_of_error`, **2 worked numerical examples**, ≥ 6 `viva_bank` questions, and ≥ 3 `exam_traps`.
- Every viva item with `uses_student_readings: true` MUST include valid `{{latest.*}}`, `{{result.*}}`, or `{{mean.*}}` placeholders in **both** `question` and `model_answer` (and never hardcode one mode/eyepiece when multiple exist).

### 4.5 `sim.test.mjs` Contract (`node --test`)
Must cover: (1) initial state validity & immutability, (2) analytical equation accuracy (`≤ 10⁻⁴` tolerance where rounding permits), (3) boundary clamps & null/division-by-zero guards, (4) LC / signed ZE math, (5) every fault triggers and clears cleanly via `resetFaults`, and (6) `summarize()` on empty, single, `{values}`, raw, and mixed inputs.

---

## 5. Exact Verification CLI Commands

Run from repo root (`d:\Downloads\OpenSchool-online`). All tooling is pure Node.js + Playwright — **zero Python**:

```bash
# Full automated verification gate (imports + contracts + core tests + sim tests + Playwright smoke)
npm --prefix qa run verify

# Individual gates
npm --prefix qa run check:imports
npm --prefix qa run check:contracts
npm --prefix qa run test:core
npm --prefix qa run test:sims
npm --prefix qa run smoke
npm --prefix qa run check:vision

# Upgrade-standard anti-cheat gate (960×560 SVG, drag+keyboard handle, 110px loupe, HiDPI Canvas)
npm --prefix qa run check:upgrade -- --lab <lab-id>
npm --prefix qa run check:upgrade -- --gallery
node qa/check_upgrade_standard.mjs --lab <lab-id>
node qa/check_upgrade_standard.mjs --gallery

# Single-lab fast iteration
node qa/smoke_playwright.mjs --lab <lab-id>
node qa/validate_lab.mjs --lab labs/<subj>/<lab-id>
node qa/validate_lab.mjs --lab labs/<subj>/<lab-id> --content-only

# Visual QA capture + strict report validation (see docs/VISION_RUBRIC.md)
node qa/capture_visuals.mjs --lab-id <lab-id> --lab-path labs/<subj>/<lab-id>
node qa/validate_vision_report.mjs --target <lab-id>
```

---

## 6. Autonomous Execution Loop Rules (OpenCode & Antigravity)

1. **Builder vs. Grader separation (STRICT ANTI-CHEAT RULE):**
   - **OpenCode (Builder)** **MUST NOT** create or modify `qa/reports/*.vision.json` or `qa/artifacts/*/vision_critic_report.json` (`vision_critic_report.json`).
   - **OpenCode (Builder)** may **NEVER** mark a ticket `[x]` in `SPRINT_BOARD.md`. When a ticket's implementation and automated gates pass, OpenCode marks it `[R]` (Ready for Antigravity Visual/Diff Review) and stops.
   - **Antigravity (Independent Reviewer / Grader)** is the only role permitted to capture/grade fresh vision reports (`docs/VISION_RUBRIC.md` + `node qa/validate_vision_report.mjs --target <id>`) and promote `[R]` → `[x]` after diff review and real visual inspection.
2. **One ticket at a time & atomic commits:** Pick the next `[ ]` ticket in `SPRINT_BOARD.md`, mark it `[~]` while working, and keep diffs strictly scoped to that ticket. **OpenCode MUST make one atomic git commit per ticket** using Conventional Commits keyed to the ticket ID (`feat(S1-XX): ...` or `fix(S1-XX): ...`), never batching multiple tickets into a single commit.
3. **Hard handoff gate (`[ ]` → `[R]`):** Never mark a ticket `[R]` until:
   - `npm --prefix qa run verify` exits `0` with zero errors, **AND**
   - For every UI, instrument, or lab ticket: `node qa/check_upgrade_standard.mjs --lab <id>` (or `--gallery`) exits `0` with zero missing requirements.
4. **Hard completion gate (`[R]` → `[x]`, Antigravity only):** Never mark a ticket `[x]` until diff review confirms every ticket requirement is met **AND** all 4 PNGs (`01_desktop_initial.png`, `02_desktop_active.png`, `03_desktop_fault_or_graph.png`, `04_mobile_layout.png`) pass `docs/VISION_RUBRIC.md` + `node qa/validate_vision_report.mjs --target <id>` (`≥ 9.0` gallery/instruments, `≥ 8.5` labs, zero `critical` defects).
5. **Max 3 repair cycles** per ticket before recording the blocker on `SPRINT_BOARD.md` and escalating to the user.
