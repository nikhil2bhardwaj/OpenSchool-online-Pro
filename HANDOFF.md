# OpenSchool-online — Google AI Studio Build Handoff Brief

> **READ FIRST.** This repository is a **zero-build, offline-first vanilla ES-module PWA** covering NCERT/CBSE Class 9–12 virtual science practicals (**47/47 implemented** — 16 verified `[x]` + 31 Waves 2–5 built & Chromium-verified at `[R]`, **0 remaining to implement**; `S4-34` release audit pending). Always read `AGENTS.md`, `SPRINT_BOARD.md`, and `docs/SYLLABUS_MANIFEST.json` before modifying code.

---

## 1. Architecture Constraints (CRITICAL)

- **Zero-build vanilla ES modules ONLY:** Pure HTML5, CSS3, and browser-native ES6 modules (`type="module"`).
- **STRICTLY FORBIDDEN in runtime (`index.html`, `sw.js`, `manifest.webmanifest`, `core/*`, `instruments/*`, `labs/*`):**
  - NO React, Vue, Svelte, Tailwind CDN, Vite, Webpack, Rollup, TypeScript compilation, npm packages, or Node built-ins (`fs`, `path`, `process`).
  - NO external CDN or network URLs (Google Fonts, Chart.js, MathJax, etc.). The **only** permitted `http://` string in runtime code is the SVG XML namespace `http://www.w3.org/2000/svg`.
  - NO `.env` files or API keys required.
- **How the runtime connects:**
  - `index.html` loads `core/tokens.css`, `core/app.css`, and `core/app.js` (zero build step), and registers `sw.js`.
  - `core/app.js` dynamically reads `docs/SYLLABUS_MANIFEST.json` (47 labs across Physics/Chemistry/Biology), renders the Curriculum Explorer hub, and lazy-loads `labs/<subject>/<lab-id>/{spec.json,content.json,sim.js,view.js}` on demand across the 5-stage pedagogy workflow (Primer → Pre-Lab → Lab Bench → Practical Record → Viva & Exam).
  - `sw.js` uses a **cache-first** strategy (`CACHE_NAME = "openschool-runtime-v13"`, **218** precached entries). Every new implemented lab must add its 4 runtime files to `CORE_PRECACHE` and bump `CACHE_NAME`.
  - `instruments/<domain>/instruments.js` exports shared parametric `960×560` hardware mounts reused directly by labs and showcased in `instruments/gallery.html` (**55/55** cards).
  - `qa/` is strictly isolated Node.js + Playwright verification tooling (never imported by runtime code).

---

## 2. Verified Baseline (`v1.0-sprint1` → `v3.0-sprint3` + `S4-01` & `S4-02`)

### Latest Verification Totals (Wave 5 `S4-26`–`S4-33` at `[R]`, verified 2026-12-31)

| Gate | Command | Result |
| :--- | :--- | :--- |
| Imports & SW Precache | `npm --prefix qa run check:imports` | PASS — `160` files, `265` edges, `218` precache entries, `47` implemented labs, `0` errors |
| Lab Contracts | `npm --prefix qa run check:contracts` | PASS — **`47/47`** labs |
| Core & Behavioral Tests | `npm --prefix qa run test:core` | PASS — **`505/505`** |
| Simulation Unit Tests | `npm --prefix qa run test:sims` | PASS — **`423/423`** |
| Pre-Review Gates (`S4-26`–`S4-33`) | `node qa/pre_review_gate.mjs --lab <id>` | PASS — **`22/0`** on all 8 Wave 5 labs |
| Full 55-Card Gallery Gate | `node qa/check_upgrade_standard.mjs --gallery` | PASS (baseline) — `55/55` `960×560` SVGs, `19/19` aligned canvases (`0 px` drift) |

*(Git tags present: `v1.0-sprint1`, `v2.0-sprint2`, `v3.0-sprint3`. Wave 2 labs `S4-01` `phy-10-ohms-law` (**9.25/10**) and `S4-02` `phy-12-wire-resistivity` (**9.31/10**) are `[x]`; `S4-03`–`S4-07` (Wave 2), `S4-08`–`S4-15` (Wave 3), `S4-16`–`S4-25` (Wave 4), and `S4-26`–`S4-33` (Wave 5) are built, Node-gated, and live-Chromium verified at `[R]` awaiting local Antigravity vision sign-off. Root instrument fixes applied in `instruments/mechanics/instruments.js` (`mountDigitalStopwatch`: `btnCleanups`) and `instruments/biology/instruments.js` (`mountCompoundMicroscope`, `mountSlidePrepTray`, `mountPotatoOsmometer`: handle listener cleanup on re-render and `destroy()`).)*

### 47 Implemented Labs (16 `[x]` + 31 `[R]`)

- **Wave 0 (Golden Slices — 3 `[x]`):** `phy-12-meter-bridge`, `chem-12-kmno4-titration`, `bio-12-onion-mitosis`
- **Wave 1 (Physics Mechanics & Fluids — 11 `[x]`):** `phy-11-vernier-calipers`, `phy-11-screw-gauge`, `phy-11-spherometer`, `phy-11-simple-pendulum`, `phy-11-friction-inclined`, `phy-11-hookes-law-spring`, `phy-11-surface-tension-capillary`, `phy-11-stokes-viscosity`, `phy-11-resonance-tube`, `phy-09-archimedes-buoyancy`, `phy-09-sound-reflection`
- **Wave 2 (Electricity & Magnetism — 7: 2 `[x]`, 5 `[R]`):** `phy-10-ohms-law` (`S4-01` `[x]`), `phy-12-wire-resistivity` (`S4-02` `[x]`), `phy-12-meter-bridge-series` (`S4-03` `[R]`), `phy-12-galvanometer-half-deflection` (`S4-04` `[R]`), `phy-12-galvanometer-conversion` (`S4-05` `[R]`), `phy-12-ac-sonometer` (`S4-06` `[R]`), `phy-12-pn-junction-diode` (`S4-07` `[R]`)
- **Wave 3 (Optics & Waves — 8 `[R]`):** `phy-10-glass-slab-refraction` (`S4-08` `[R]`), `phy-12-concave-mirror-uv` (`S4-09` `[R]`), `phy-12-convex-lens-uv` (`S4-10` `[R]`), `phy-12-convex-mirror-via-lens` (`S4-11` `[R]`), `phy-12-concave-lens-via-lens` (`S4-12` `[R]`), `phy-12-prism-deviation` (`S4-13` `[R]`), `phy-12-travelling-microscope-ri` (`S4-14` `[R]`), `phy-12-single-slit-diffraction` (`S4-15` `[R]`)
- **Wave 4 (Chemistry — 10 `[R]`):** `chem-09-true-colloid-suspension` (`S4-16` `[R]`), `chem-10-ph-universal-indicator` (`S4-17` `[R]`), `chem-10-chemical-reactions-types` (`S4-18` `[R]`), `chem-11-acid-base-titration` (`S4-19` `[R]`), `chem-11-chemical-equilibrium` (`S4-20` `[R]`), `chem-12-kinetics-thiosulphate` (`S4-21` `[R]`), `chem-12-enthalpy-dissolution` (`S4-22` `[R]`), `chem-12-salt-analysis` (`S4-23` `[R]`), `chem-12-organic-functional-groups` (`S4-24` `[R]`), `chem-12-paper-chromatography` (`S4-25` `[R]`)
- **Wave 5 (Biology — 8 `[R]`):** `bio-09-onion-cheek-cells` (`S4-26` `[R]`), `bio-10-stomata-mount` (`S4-27` `[R]`), `bio-10-respiration-co2` (`S4-28` `[R]`), `bio-11-potato-osmometer` (`S4-29` `[R]`), `bio-11-biomolecules-food-test` (`S4-30` `[R]`), `bio-12-pollen-germination` (`S4-31` `[R]`), `bio-12-dna-isolation` (`S4-32` `[R]`), `bio-12-mendelian-pedigree` (`S4-33` `[R]`)

### Sprint 2 Core Platform (`core/`)

- `core/store.js` — IndexedDB persistence (`OpenSchoolDB`), backup export/import validation, `onversionchange` reset.
- `sw.js` + `manifest.webmanifest` + `assets/icons/*` — Cache-first offline PWA (`openschool-runtime-v13`, `218` entries).
- `core/grapher.js` — Regression plotting with error bars/T-caps, outlier highlighting, clamped hover tooltips, print contrast.
- `core/pdf_record.js` — Batch A4 Practical Record print export (`display: none` print isolation, persisted student name).
- `core/audio.js` — Web Audio foley (`click` burst, fault tones) with persisted mute toggle.
- `core/tutor_bridge.js` — Offline rubric viva evaluator + optional timeout-guarded local Ollama endpoint (configured in Stage 5 UI).
- `core/shell.js` + `core/app.css` + `core/tokens.css` — Responsive shell, online/offline indicator, mute/fullscreen, keyboard nav, 47-lab Curriculum Explorer.
- `core/canvas_utils.js` — HiDPI DPR-capped Canvas 2D lifecycle (`prepareCanvasFrame`, `withCanvasLifecycle`, `observeCanvasResize`).

### 55 Verified Parametric Instruments (`960×560`, Reuse Directly!)

Every exported `mount<Name>(container, initialState)` returns `{ element, render, resize, destroy, getState }`. **Import directly from `/instruments/<domain>/instruments.js` — NEVER rebuild bespoke instruments inside lab `view.js`.**

- **`instruments/mechanics/instruments.js` (14):** `mountVernierCaliper`, `mountScrewGauge`, `mountSpherometer`, `mountSimplePendulum`, `mountDigitalStopwatch`, `mountHelicalSpring`, `mountCapillaryTubeRig`, `mountStokesViscosityTube`, `mountResonanceTube`, `mountFrictionBlockRamp`, `mountSpringBalance`, `mountArchimedesRig`, `mountSoundReflectionRig`, `mountTravellingMicroscope`
- **`instruments/electrical/instruments.js` (11):** `mountAnalogAmmeter`, `mountAnalogVoltmeter`, `mountCenterZeroGalvanometer`, `mountSlidingRheostat`, `mountWireRouter`, `mountResistanceBox`, `mountMeterBridge`, `mountBatteryEliminator`, `mountPlugKey`, `mountDiodeTestRig`, `mountACSonometer`
- **`instruments/optics/instruments.js` (11):** `mountOpticalBench`, `mountRayTracer2D`, `mountConvexLens`, `mountConcaveLens`, `mountConcaveMirror`, `mountConvexMirror`, `mountOpticalPin`, `mountScreen`, `mountGlassPrism`, `mountGlassSlab`, `mountSlitDiffractionRig`
- **`instruments/chemistry/instruments.js` (11):** `mountGraduatedBurette`, `mountConicalFlask`, `mountDropperBottle`, `mountVolumetricPipette`, `mountTestTubeRack`, `mountBunsenBurner`, `mountpHStripComparator`, `mountDigitalBalance`, `mountThermometerCalorimeter`, `mountChromatographyJar`, `mountBeakerCrossRig`
- **`instruments/biology/instruments.js` (8):** `mountCompoundMicroscope`, `mountSlidePrepTray`, `mountPotatoOsmometer`, `mountGanongPotometer`, `mountRespirometer`, `mountPetriDish`, `mountTestTubeBioAssay`, `mountPunnettSimCanvas`

*(Note: `SYLLABUS_MANIFEST.json` keeps the alias `"HelicalSpringRig"` for `mountHelicalSpring` and lists `"TravellingMicroscope"` under `optics` while exported from `instruments/mechanics/instruments.js`. Keep this intact for `spec.json` parity.)*

---

## 3. Non-Negotiable Lab Implementation Contract

### Required Files Per New Lab

1. `labs/<subject>/<lab-id>/spec.json`
2. `labs/<subject>/<lab-id>/sim.js`
3. `labs/<subject>/<lab-id>/sim.test.mjs`
4. `labs/<subject>/<lab-id>/view.js`
5. `labs/<subject>/<lab-id>/content.json`
6. `qa/<lab_short_name>.test.mjs` *(plain UTF-8, NO BOM `EF BB BF`)*

### Mandatory Registrations Per New Lab

1. `docs/SYLLABUS_MANIFEST.json` — flip `"status"` from `"planned"` to `"implemented"`; keep `instruments` and `fault_modes` **100% synced** with `spec.json` and `sim.js`.
2. `sw.js` — append `./labs/<subject>/<lab-id>/{spec.json,sim.js,view.js,content.json}` to `CORE_PRECACHE` and bump `CACHE_NAME` (`v8` → `v9` → …).
3. `qa/core.test.mjs` — update the expected `CACHE_NAME` string (`openschool-runtime-v8` → `v9` → …).
4. `qa/package.json` — append `<lab_short_name>.test.mjs` to `test:core` (`test:sims` globs automatically).
5. `qa/tests/validate_lab.test.mjs` — if the new lab is the one currently asserted as absent (`!labs.some(...)` for `phy-12-meter-bridge-series`), swap that assertion to the next still-planned lab.

### Hard-Won Engineering Rules (Enforced by `qa/pre_review_gate.mjs`)

- **`sim.js` (Pure ES6, zero DOM/`window`/`document`/`canvas`):**
  - Export all 6 contracts: `CONSTANTS`, `createInitialState`, `step`, `evaluate`, `captureReading`, `summarize`.
  - Strict **SI units internally** (`m`, `kg`, `s`, `A`, `K`, `mol`, `V`, `Ω`, `Hz`); convert (`cm`, `mm`, `mA`, `µA`) at presentation only.
  - Symmetric half-away-from-zero `snapToStep()` (no `+ 1e-9` negative half-step bias).
  - `evaluate({})` must return `faults: []` and `canLog: true` (except pre-endpoint titrations allowlisted in `pre_review_gate.mjs`).
  - `step(null, { type: "reset" })` returns a fresh valid default state; reducer is strictly immutable.
  - `summarize([])`, `summarize(null)`, `summarize(undefined)`, `summarize(singleObj)`, and `{ values }` envelopes never throw.
  - `resetFaults` clears every fault toggle without clobbering unrelated student parameters.
  - 100% fault code parity across `sim.js`, `spec.json.faults`, and `docs/SYLLABUS_MANIFEST.json`. Zero `\uFFFD`.
- **`view.js` (Pure 2D SVG + HiDPI Canvas 2D):**
  - Export `primerDiagram()` (inline SVG strictly inside its `viewBox`) and `mount(container, api)` returning `{ render, resize, destroy }`.
  - Standard bench frame: `viewBox="0 0 960 560"` (`preserveAspectRatio="xMidYMid meet"`), grounded wooden bench base (`y = 470`).
  - **1:1 SVG/Canvas alignment (`mountACSonometer` pattern):** wrapper `position: relative; width: 100%; max-width: 960px; margin: 0 auto;`, SVG `display: block; width: 100%; height: auto;` at `z-index: 1`, Canvas `position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; z-index: 2; display: block;`. **NEVER use `aspect-ratio: 960/560` CSS.**
  - Canvas 2D: wrap all normal & fault draws in `ctx.clip()` with uniform `Math.min(width / 960, height / 560)` + centered `(ox, oy)`; resolve **every** Canvas color via `getCssVar(token, "")` (**zero** raw `#hex`, `rgb(a)(`, or `"var(--"` literals/fallbacks); **zero** `ctx.fillText(...)`.
  - **Zero** `innerHTML` for dynamic strings; **zero** unused `getDpr`; **zero** toast/audio spam inside `render()` (gate on state-transition signature only).
  - **Direct manipulation + keyboard:** bind `[data-interactive-handle]` directly on real moving SVG hardware (`tabindex="0"`, `role="slider"`, ARIA attrs), guard `onPointerMove` with a `dragging` boolean flag, use `e.currentTarget` for `setPointerCapture`/`releasePointerCapture`, support `Arrow*`/`Shift`/`Home`/`End`.
  - **Precision optical loupe (`[data-loupe]`):** cream face (`var(--inst-face)`), `r ≈ 105–115` (rendered `>= 110×110 px`), inside the `960×560` bench & above the `900 px` desktop fold, showing real moving geometry/scale ticks; keep hairline strictly inside the tick band (never crossing title, numerals, or readout).
  - **Visual clearance:** dial unit/range strictly below pivot + shortened tail; readouts clear of return leads; feed leads arch above specimen boards; ruler `cm` inside board; `faultBadge` cleanly below wood base (`y ≈ 542`) above the `900 px` desktop fold.
  - **`hostTwoUp` rule:** never set `hostTwoUp: true` unless appending 2+ children to `host`.
  - **Leak-free `destroy()`:** remove all listeners (`listeners.splice(0)`), disconnect `ResizeObserver`, cancel/destroy Canvas lifecycle, and `.destroy()` every mounted shared instrument.
- **`spec.json` & `content.json`:**
  - Conform to `qa/schema/content.schema.json`.
  - `spec.json.worked_examples.length >= 2` with verified NCERT math (clean UTF-8 symbols, **zero `?` drafts**).
  - Every `viva_bank` entry with `uses_student_readings: true` must have valid `{{latest.*}}`, `{{result.*}}`, or `{{mean.*}}` placeholders in **both** `question` and `model_answer` matching keys resolved by `core/app.js` `resolvePlaceholders()`.
  - `spec.json.qa_script_actions.active_state` must visibly move apparatus + log readings; `fault_state` must trigger a visible active fault.
- **Tests (`sim.test.mjs` & `qa/<lab>.test.mjs`):**
  - Plain UTF-8, **NO BOM**. Zero hollow tests (`assert.ok(true)`, `src.includes()`, `readFileSync` on `.js`/`.mjs`, unbounded `while (queue.length)`).
  - Must include: strict Canvas `#hex`/`rgba(`/`var(` color setter spy, bounded single-frame rAF with recorded `t0+100` vs `t0+600` coordinate diff, runtime `1000×400` non-16:9 Canvas scaling, per-fault Canvas gating, hover `pointermove` drag guard, loupe/handle/readout/lead clearance checks, `content.json` placeholder key checks, and `destroy()` asserting active listeners `=== 0`, `roDisconnects > 0`, and `rafCanceled > 0`.

*(Reference exemplars: `labs/physics/phy-10-ohms-law/` and `labs/physics/phy-12-wire-resistivity/`.)*

---

## 4. Roadmap Reference (All 47/47 Labs Implemented; `S4-34` Release Audit Pending)

*(Starting right after verified `S4-01` & `S4-02` in `SPRINT_BOARD.md`. Mount the listed Sprint 3 instruments from `/instruments/<domain>/instruments.js`.)*

### Wave 2 — Electricity & Magnetism (5 Remaining)

| Ticket | Lab ID | Required Registered Instruments |
| :--- | :--- | :--- |
| `S4-03` | `phy-12-meter-bridge-series` | `MeterBridge`, `CenterZeroGalvanometer`, `ResistanceBox`, `BatteryEliminator`, `PlugKey`, `WireRouter` |
| `S4-04` | `phy-12-galvanometer-half-deflection` | `CenterZeroGalvanometer`, `ResistanceBox`, `BatteryEliminator`, `PlugKey`, `WireRouter` |
| `S4-05` | `phy-12-galvanometer-conversion` | `CenterZeroGalvanometer`, `AnalogVoltmeter`, `AnalogAmmeter`, `ResistanceBox`, `SlidingRheostat`, `BatteryEliminator`, `WireRouter` |
| `S4-06` | `phy-12-ac-sonometer` | `ACSonometer` |
| `S4-07` | `phy-12-pn-junction-diode` | `DiodeTestRig`, `AnalogVoltmeter`, `AnalogAmmeter`, `WireRouter` |

### Wave 3 — Optics & Waves (8)

| Ticket | Lab ID | Required Registered Instruments |
| :--- | :--- | :--- |
| `S4-08` | `phy-10-glass-slab-refraction` | `GlassSlab`, `OpticalPin`, `RayTracer2D` |
| `S4-09` | `phy-12-concave-mirror-uv` | `OpticalBench`, `ConcaveMirror`, `OpticalPin`, `RayTracer2D` |
| `S4-10` | `phy-12-convex-lens-uv` | `OpticalBench`, `ConvexLens`, `OpticalPin`, `Screen`, `RayTracer2D` |
| `S4-11` | `phy-12-convex-mirror-via-lens` | `OpticalBench`, `ConvexLens`, `ConvexMirror`, `OpticalPin`, `RayTracer2D` |
| `S4-12` | `phy-12-concave-lens-via-lens` | `OpticalBench`, `ConvexLens`, `ConcaveLens`, `OpticalPin`, `RayTracer2D` |
| `S4-13` | `phy-12-prism-deviation` | `GlassPrism`, `OpticalPin`, `RayTracer2D` |
| `S4-14` | `phy-12-travelling-microscope-ri` | `TravellingMicroscope`, `GlassSlab` |
| `S4-15` | `phy-12-single-slit-diffraction` | `SlitDiffractionRig`, `Screen` |

### Wave 4 — Chemistry (10)

| Ticket | Lab ID | Required Registered Instruments |
| :--- | :--- | :--- |
| `S4-16` | `chem-09-true-colloid-suspension` | `TestTubeRack`, `DropperBottle`, `RayTracer2D` |
| `S4-17` | `chem-10-ph-universal-indicator` | `pHStripComparator`, `TestTubeRack`, `DropperBottle` |
| `S4-18` | `chem-10-chemical-reactions-types` | `TestTubeRack`, `BunsenBurner`, `DropperBottle`, `ThermometerCalorimeter` |
| `S4-19` | `chem-11-acid-base-titration` | `GraduatedBurette`, `ConicalFlask`, `VolumetricPipette`, `DropperBottle`, `DigitalBalance` |
| `S4-20` | `chem-11-chemical-equilibrium` | `TestTubeRack`, `DropperBottle` |
| `S4-21` | `chem-12-kinetics-thiosulphate` | `BeakerCrossRig`, `VolumetricPipette`, `ThermometerCalorimeter`, `DigitalStopwatch`, `BunsenBurner` |
| `S4-22` | `chem-12-enthalpy-dissolution` | `ThermometerCalorimeter`, `DigitalBalance`, `VolumetricPipette` |
| `S4-23` | `chem-12-salt-analysis` | `TestTubeRack`, `BunsenBurner`, `DropperBottle` |
| `S4-24` | `chem-12-organic-functional-groups` | `TestTubeRack`, `BunsenBurner`, `DropperBottle` |
| `S4-25` | `chem-12-paper-chromatography` | `ChromatographyJar`, `DropperBottle` |

### Wave 5 — Biology (8)

| Ticket | Lab ID | Required Registered Instruments |
| :--- | :--- | :--- |
| `S4-26` | `bio-09-onion-cheek-cells` | `CompoundMicroscope`, `SlidePrepTray`, `DropperBottle` |
| `S4-27` | `bio-10-stomata-mount` | `CompoundMicroscope`, `SlidePrepTray`, `DropperBottle` |
| `S4-28` | `bio-10-respiration-co2` | `Respirometer` |
| `S4-29` | `bio-11-potato-osmometer` | `PotatoOsmometer`, `CompoundMicroscope`, `SlidePrepTray` |
| `S4-30` | `bio-11-biomolecules-food-test` | `TestTubeBioAssay`, `BunsenBurner`, `DropperBottle` |
| `S4-31` | `bio-12-pollen-germination` | `CompoundMicroscope`, `SlidePrepTray`, `DropperBottle`, `DigitalStopwatch` |
| `S4-32` | `bio-12-dna-isolation` | `TestTubeBioAssay`, `DropperBottle`, `ThermometerCalorimeter` |
| `S4-33` | `bio-12-mendelian-pedigree` | `PunnettSimCanvas` |

### Release Audit

- `S4-34` — Full-repo release gate: `47/47` labs pass `verify` + `check:vision`, WCAG AA contrast & keyboard navigation audit, Lighthouse check, and airplane-mode PWA reload test.

---

## 5. QA & Verification Split

All Node/Playwright automated gates run **locally outside AI Studio Build**:

```bash
node qa/pre_review_gate.mjs --lab <lab-id>
npm --prefix qa run verify
node qa/check_upgrade_standard.mjs --lab <lab-id>
node qa/capture_visuals.mjs --lab-id <lab-id> --lab-path labs/<subject>/<lab-id>
node qa/validate_vision_report.mjs --target <lab-id>
```

**Builder vs. Reviewer Rule:**
- AI Studio Build acts strictly as **Builder**: implement **one ticket at a time**, mark it **`[R]`** (Ready for local Playwright/Visual Review) in `SPRINT_BOARD.md`, and make **one atomic commit** per ticket (`feat(S4-XX): ...`).
- **NEVER** create or modify `qa/reports/*.vision.json` or `qa/artifacts/*/vision_critic_report.json`, and **NEVER** mark a ticket `[x]` without local Playwright capture + authentic `docs/VISION_RUBRIC.md` sign-off.

---

## 6. Environment Variables Required

**None.** This is a purely static, offline-first client-side web application. No `.env` files, API keys, auth providers, or backend servers are needed for any feature. An optional local Ollama endpoint (`aiEndpoint`, `aiModel`, `apiKey`) can be configured at runtime inside Stage 5 browser settings (`core/tutor_bridge.js`), never in `.env`.
