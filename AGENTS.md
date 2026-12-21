# AGENTS.md — OpenSchool-online Autonomous Engineering Constitution

> **READ THIS FIRST.** Every autonomous AI agent operating on `OpenSchool-online` must read and strictly obey this file before reading, creating, or modifying any code. Violations of the Global Rules or File Ownership Matrix will result in automatic PR rejection.

## 1. Global Non-Negotiable Rules

1. **Zero-Dependency Static Runtime:**

   * All browser-executed code (`/core`, `/instruments`, `/labs`, `index.html`, `sw.js`) MUST be pure vanilla ES6 modules (`type="module"`), HTML5, and CSS3.

   * **FORBIDDEN in runtime:** React, Vue, Svelte, Tailwind CDN, Vite, Webpack, Rollup, npm packages, TypeScript compilation steps, or any external CDN links (Google Fonts, Chart.js, MathJax CDN, etc.).

   * All math rendering in runtime uses semantic HTML (`<sup>`, `<sub>`, Unicode symbols, or lightweight local CSS fractions) — never external script tags.

2. **Strict Runtime vs. QA Isolation:**

   * Node.js, Python, and Playwright scripts live **exclusively** inside `/qa`.

   * Runtime files must NEVER import from `/qa` or reference Node built-ins (`fs`, `path`, `process`).

3. **Pure 2D SVG + HTML5 Canvas Only:**

   * No WebGL or Three.js in v1.

   * Use **SVG** for crisp vector instruments, graduated scales, analog dials, circuit schematics, ray diagrams, and UI overlays.

   * Use **HTML5 Canvas (2D)** for continuous physical/chemical/biological visuals (liquids, color diffusion, flame tests, wave interference, microscope focus blur).

   * Every Canvas element MUST use `core/canvas_utils.js` for `window.devicePixelRatio` HiDPI scaling.

4. **Strict Engine / View / Content Separation:**

   * `sim.js`: 100% pure deterministic ES6 math & state machine. Zero DOM, zero `window`, zero `document`, zero `canvas`. Must run natively in Node.js (`node --test`).

   * `view.js`: Pure 2D SVG/Canvas rendering, pointer/touch/keyboard handlers, and Web Audio foley consuming `sim.js`.

   * `content.json`: Structured NCERT/CBSE concept primer, worked examples, viva rubric, and exam traps.

5. **Shared Parametric Instrument Policy:**

   * NEVER hand-code a bespoke ammeter, voltmeter, galvanometer, rheostat, burette, conical flask, optical bench, vernier caliper, screw gauge, or microscope inside `labs/<subj>/<id>/view.js`.

   * Always import from `/instruments/`. If an instrument does not exist or lacks a needed parameter, add/extend it in `/instruments/` first and verify it in `instruments/gallery.html`.

6. **Offline-First Persistence:**

   * All student observation tables, plotted graphs, and viva scores persist locally via `core/store.js` (IndexedDB).

   * Never require network access, authentication, or backend servers for any lab feature.

## 2. File Ownership Matrix (Zero-Conflict Parallelism)

Agents may ONLY write to their assigned paths. Modifying files outside your assigned path is a hard failure.

| Agent ID & Role | Read Access | Allowed Write Paths | Forbidden Paths | 
| ----- | ----- | ----- | ----- | 
| **A1. Architect & Spec** | `MASTER_PLAN.md`, `AGENTS.md`, `docs/*` | `labs/<subj>/<id>/spec.json` | `core/*`, `instruments/*`, `sim.js`, `view.js` | 
| **A2. Simulation Engine** | `spec.json`, `AGENTS.md` | `labs/<subj>/<id>/sim.js`, `labs/<subj>/<id>/sim.test.mjs` | `view.js`, `content.json`, `core/*` | 
| **A3. Instrument & Visual** | `spec.json`, `sim.js`, `docs/DESIGN_SYSTEM.md`, `instruments/*` | `labs/<subj>/<id>/view.js`, `instruments/*` (only if extending kit) | `sim.js`, `content.json`, `qa/*` | 
| **A4. Pedagogy & Content** | `spec.json`, `sim.js`, `docs/SYLLABUS_MANIFEST.json` | `labs/<subj>/<id>/content.json` | `sim.js`, `view.js`, `core/*` | 
| **A5. Red-Team QA** | Entire repository | `qa/reports/<lab-id>.json`, `qa/tests/*` | `labs/*`, `core/*`, `instruments/*` | 

## 3. Authoritative NCERT / CBSE Class 9–12 Scientific Conventions

Every simulation (`sim.js`), visual (`view.js`), and study text (`content.json`) MUST strictly obey these conventions so there is zero contradiction between code and textbook theory:

### Physics

* **Units:** Strict SI units internally (`m`, `kg`, `s`, `A`, `K`, `mol`, `cd`, `V`, $\Omega$, `Hz`). Display conversions (`cm`, `mm`, `mA`, $\mu\text{A}$) happen only at the `view.js` / observation-table presentation layer.

* **Ray Optics (New Cartesian Sign Convention):**

  * Light always travels from **left to right** by default.

  * Pole ($P$) or Optical Centre ($O$) is the origin $(0, 0)$.

  * Distances measured in the direction of incident light (right) are **positive**; against incident light (left) are **negative**.

  * Heights above the principal axis are **positive**; below are **negative**.

  * Mirror formula: $\frac{1}{v} + \frac{1}{u} = \frac{1}{f}$, magnification $m = -\frac{v}{u}$.

  * Lens formula: $\frac{1}{v} - \frac{1}{u} = \frac{1}{f}$, magnification $m = +\frac{v}{u}$.

* **Thermodynamics (Physics Convention):**

  * First Law: $\Delta Q = \Delta U + \Delta W$, where $\Delta W = P\Delta V$ is work done **by** the system.

* **Electricity & Circuits:**

  * Conventional current flows from positive ($+$) to negative ($-$) terminal externally.

  * Realistic instrument limits: Exceeding meter range pegs the needle and triggers a `FAULT_OVERLOAD` state; zero-resistance short across a cell triggers `FAULT_SHORT_CIRCUIT` / blown fuse.

* **Measurement & Error:**

  * Least Count (LC) and Zero Error (ZE) must be explicitly modeled: $\text{Corrected Reading} = \text{Observed Reading} - \text{Zero Error}$ (with sign).

### Chemistry

* **Thermodynamics (Chemistry IUPAC/NCERT Convention):**

  * First Law: $\Delta U = q + w$, where $w = -P_{\text{ext}}\Delta V$ is work done **on** the system.

* **Volumetric Analysis (Titrations):**

  * Burette readings always read to **2 decimal places** (least count $0.05\text{ mL}$ or $0.1\text{ mL}$ per CBSE apparatus).

  * Aqueous colorless solutions (e.g., $\text{NaOH}$, $\text{HCl}$, oxalic acid) are read at the **lower meniscus**; deeply colored solutions (e.g., $\text{KMnO}_4$) are read at the **upper meniscus**.

  * Indicator transitions must match realistic pH ranges (e.g., Phenolphthalein: colorless $< 8.2$, pale permanent pink at $8.3\text{–}9.0$, deep magenta $> 10.0$).

* **Qualitative Salt Analysis:**

  * Follow systematic NCERT group separation (Dry tests → Preliminary wet tests → Anion groups → Cation Groups 0–VI) with accurate precipitate colors and flame test wavelengths.

### Biology

* **Microscopy:**

  * Total magnification = $\text{Eyepiece} \times \text{Objective}$ (e.g., $10\times \times 40\times = 400\times$).

  * Focus blur must be physically continuous: coarse focus adjusts rapidly; fine focus resolves crisp cellular structures only within a narrow focal plane.

* **Staining & Specimens:**

  * Accurate NCERT stains (e.g., Safranin for plant cell walls/xylem, Acetocarmine for onion root tip chromosomes, Methylene blue for cheek cells, Iodine for starch).

## 4. Mandatory Code & Interface Contracts

### 4.1 `sim.js` Contract (Pure ES6 Module)

Every `labs/<subj>/<id>/sim.js` MUST export the following named functions:

```
// Returns the default initial state object (plain JSON-serializable object)
export function createInitialState(config = {}) {}

// Pure reducer/step function: takes (state, action) -> returns new state
// Must NEVER mutate input state directly
export function step(state, action) {}

// Pure derived-value & fault evaluator: takes (state) -> returns computed readings & active faults
export function evaluate(state) {}

// Returns a formatted observation row object ready for IndexedDB logging
export function captureReading(state) {}

// Exports exact scientific constants & formulas used (verified by QA cross-linter against content.json)
export const CONSTANTS = {};

```

### 4.2 `view.js` Contract (Pure 2D SVG + Canvas)

Every `labs/<subj>/<id>/view.js` MUST export:

```
// Mounts the interactive lab bench into `container` (HTMLElement)
// `api` provides { getState, dispatch, logReading, playSound, showToast }
export function mount(container, api) {
  // Returns lifecycle handle
  return {
    render(state, derived) {}, // Called whenever state updates
    resize() {},               // Called on viewport resize (re-scales HiDPI Canvas)
    destroy() {}               // Cleans up listeners, animation frames, and timers
  };
}

```

### 4.3 `sim.test.mjs` Contract (Node Native Test Runner)

Every lab MUST include `sim.test.mjs` executable via `node --test labs/<subj>/<id>/sim.test.mjs` covering:

1. Initial state validity and immutability.

2. Core physics/chemistry/biology equation accuracy against known analytical values (tolerance $\le 10^{-4}$).

3. Boundary values (min/max slider positions, division-by-zero guards).

4. Zero-error / least-count calculations (where applicable).

5. Every defined fault condition triggers and clears cleanly.

## 5. Multi-Agent Handoff Prompt Templates

Use these exact prompts when delegating tasks to your AI agents. Replace bracketed `[PLACEHOLDERS]` before dispatch.

### Prompt A1 — Architect & Spec Agent

> You are **Agent A1 (Architect & Spec)** for `OpenSchool-online`.
> Read `AGENTS.md`, `docs/PRD.md`, and `docs/SYLLABUS_MANIFEST.json`.
> Your task is to author `labs/[SUBJECT]/[LAB_ID]/spec.json` conforming strictly to `qa/schemas/spec.schema.json`.
> Include: exact NCERT Class/Chapter mapping, SI constants, equations, state variables with min/max/step bounds, required `/instruments/*` components, fault conditions, observation table columns, graph axes, and 3 scripted Playwright interaction states for visual QA.
> Do NOT write any `.js` or `.html` files.

### Prompt A2 — Simulation Engine Agent

> You are **Agent A2 (Simulation Engine)** for `OpenSchool-online`.
> Read `AGENTS.md` and `labs/[SUBJECT]/[LAB_ID]/spec.json`.
> Implement `labs/[SUBJECT]/[LAB_ID]/sim.js` and `labs/[SUBJECT]/[LAB_ID]/sim.test.mjs`.
> Enforce 100% pure deterministic ES6 math with zero DOM/browser references, strict NCERT sign conventions, and immutable state updates.
> Run `node --test labs/[SUBJECT]/[LAB_ID]/sim.test.mjs` and iterate until 100% of unit tests pass.

### Prompt A3 — Instrument & Visual Agent

> You are **Agent A3 (Instrument & Visual)** for `OpenSchool-online`.
> Read `AGENTS.md`, `docs/DESIGN_SYSTEM.md`, `labs/[SUBJECT]/[LAB_ID]/spec.json`, and `labs/[SUBJECT]/[LAB_ID]/sim.js`.
> Implement `labs/[SUBJECT]/[LAB_ID]/view.js` using Pure 2D SVG + HiDPI HTML5 Canvas (`core/canvas_utils.js`) and reusable apparatus from `/instruments/`.
> Enforce the Tactile Lab Bench palette, zero label collisions, responsive layout down to 390px width, and procedural Web Audio foley via `api.playSound()`.
> After writing `view.js`, run `node qa/capture_visuals.mjs [SUBJECT]/[LAB_ID]` and `python qa/vision_critic.py [SUBJECT]/[LAB_ID]`. If any axis scores `< 8` or overall `< 8.5`, fix every reported visual defect and re-run (max 3 cycles).

### Prompt A4 — Pedagogy & Content Agent

> You are **Agent A4 (Pedagogy & Content)** for `OpenSchool-online`.
> Read `AGENTS.md`, `labs/[SUBJECT]/[LAB_ID]/spec.json`, and `labs/[SUBJECT]/[LAB_ID]/sim.js`.
> Author `labs/[SUBJECT]/[LAB_ID]/content.json` conforming to `qa/schemas/content.schema.json`.
> Include: a concise visual Concept Primer (no walls of text), step-by-step Pre-Lab & Procedure checklists, 2 worked numerical examples, 6 Socratic Viva questions with dynamic placeholders referencing student observation-table readings, and 3 CBSE Board / JEE / NEET conceptual trap cards.
> Ensure every constant and formula matches `sim.js` `CONSTANTS` exactly. Run `node qa/validate_lab.mjs [SUBJECT]/[LAB_ID] --content-only` to verify.

### Prompt A5 — Red-Team QA Agent

> You are **Agent A5 (Red-Team QA)** for `OpenSchool-online`.
> Read `AGENTS.md` and audit `labs/[SUBJECT]/[LAB_ID]/`.
> Run `node qa/validate_lab.mjs [SUBJECT]/[LAB_ID] --full`.
> Fuzz extreme slider inputs, rapid repeated clicks, IndexedDB persistence across page reloads, CBSE Practical Record print layout, and offline Service Worker mode.
> Write the structured audit report to `qa/reports/[LAB_ID].json` with status `PASS` or `FAIL` and exact reproduction steps for any defect. Do NOT modify lab source files directly.