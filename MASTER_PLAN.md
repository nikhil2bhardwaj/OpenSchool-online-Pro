# OpenSchool-online — Master Product & Multi-Agent Development Plan

## 1. Product Vision & Scope

**OpenSchool-online** transforms a static virtual lab demo into a commercial-grade, offline-first, zero-dependency STEM learning and practical lab platform tailored for **NCERT/CBSE Class 9–12 Science (Physics, Chemistry, Biology)**.

### Core Product Pillars
1. **Zero-Dependency Static Runtime:** 100% vanilla ES6 modules (`type="module"`), HTML5, and CSS3. No React, no build bundlers, no runtime npm packages, and no external CDNs.
2. **Pure 2D SVG + HTML5 Canvas Craft:** High-precision, tactile 2D visual apparatus rendered with crisp vector SVG instruments and 60fps HiDPI HTML5 Canvas physics/chemistry/microscopy simulations.
3. **5-Stage Mastery Loop:** Every topic pairs visual concept intuition with hands-on virtual experimentation, realistic fault mechanics, auto-graded practical records, and Socratic viva preparation.
4. **Offline-First & Portable:** Full PWA Service Worker precaching, versioned IndexedDB persistence, print-ready CBSE Practical Record PDF generation, and one-click `.openschool.json` backup/restore.
5. **Verification-First Agentic Development:** Unlimited AI token budgets are directed primarily at automated verification—deterministic math unit tests, schema/formula cross-linting, headless Playwright E2E checks, and multimodal Vision Critic scoring.

---

## 2. Non-Negotiable Architecture Rules

Every autonomous agent operating on this repository must adhere to the following constraints:

1. **Strict Runtime/QA Isolation:** Production code lives in `/core`, `/instruments`, `/labs`, `/docs`, `index.html`, and `sw.js`. Node.js, Python, and Playwright tooling live exclusively inside `/qa`. Runtime files must never import from `/qa`.
2. **Engine/View/Content Separation:** Every lab is strictly partitioned into three independent artifacts:
   * `sim.js` — Pure deterministic physics/chemistry/biology math and state machine (zero DOM, zero `window`, zero `canvas`). Must execute natively in Node.js for headless unit testing.
   * `view.js` — Pure 2D SVG + HTML5 Canvas rendering, pointer/keyboard interactions, and procedural Web Audio foley consuming `sim.js`.
   * `content.json` — Rationalized NCERT/CBSE concept primer, worked examples, viva rubric, and Board/JEE/NEET conceptual traps.
3. **Shared Parametric Instrument Policy:** Agents must not hand-code one-off apparatus (ammeters, burettes, optical benches, calipers, microscopes) inside individual lab folders. Any missing instrument must first be built and visually verified inside `/instruments/`.
4. **Single Source of Truth:** All Class 9–12 labs, chapter mappings, and sign conventions are governed by `docs/SYLLABUS_MANIFEST.json` and `AGENTS.md`. Constants and formulas in `content.json` must match `sim.js`.
5. **Graceful Offline AI Fallback:** The Socratic Viva engine (`core/tutor_bridge.js`) supports optional local Ollama or remote API endpoints, and must always fall back seamlessly to a deterministic rubric engine when offline.

---

## 3. Target Repository Architecture

The directory layout is engineered for zero-conflict parallel execution across multiple AI agents:

```text
OpenSchool-online/
├── MASTER_PLAN.md                   # This document — phased roadmap & factory overview
├── AGENTS.md                        # Global constitution, NCERT conventions, agent prompts
├── docs/
│   ├── PRD.md                       # Product requirements & 5-stage UX specification
│   ├── DESIGN_SYSTEM.md             # Tactile Lab Bench tokens, HiDPI Canvas & SVG craft rules
│   └── SYLLABUS_MANIFEST.json       # Authoritative registry of Class 9–12 labs & instruments
├── core/
│   ├── shell.js                     # Lab shell, 5-stage tab router, responsive layout
│   ├── store.js                     # Versioned IndexedDB wrapper + JSON export/import
│   ├── canvas_utils.js              # HiDPI devicePixelRatio scaling & 2D drawing helpers
│   ├── audio.js                     # Procedural Web Audio foley (clicks, hum, clinks, buzzer)
│   ├── grapher.js                   # Interactive SVG plotter (linear regression, slope, error bars)
│   ├── pdf_record.js                # Print-ready CBSE Practical Record layout (@media print)
│   ├── tutor_bridge.js              # Socratic AI connector (Ollama / API / Offline Rubric)
│   └── tokens.css                   # Visual design tokens (Tactile Lab Bench theme)
├── instruments/                     # Reusable parametric 2D SVG + Canvas apparatus library
│   ├── gallery.html                 # Visual showcase for QA verification of all instruments
│   ├── electrical/                  # Ammeter, Voltmeter, Galvanometer, Rheostat, MeterBridge, WireRouter
│   ├── optics/                      # OpticalBench, Lens, Mirror, RayTracer2D, Screen, Pins
│   ├── chemistry/                   # Burette, ConicalFlask, Pipette, BunsenBurner, Dropper, pHStrip
│   ├── mechanics/                   # VernierCaliper, ScrewGauge, Pendulum, SpringBalance, Stopwatch
│   └── biology/                     # CompoundMicroscope, SlideStage, PetriDish, Respirometer
├── labs/
│   ├── physics/<lab-id>/            # { spec.json, sim.js, view.js, content.json, sim.test.mjs }
│   ├── chemistry/<lab-id>/          # { spec.json, sim.js, view.js, content.json, sim.test.mjs }
│   └── biology/<lab-id>/            # { spec.json, sim.js, view.js, content.json, sim.test.mjs }
├── qa/
│   ├── schemas/                     # JSON Schemas for syllabus, spec.json, and content.json
│   ├── validate_lab.mjs             # Runs unit tests + schema checks + formula cross-checks
│   ├── capture_visuals.mjs          # Headless Playwright screenshotter (4 states + mobile)
│   ├── vision_critic.py             # Multimodal UI/graphics grader (5-axis rubric)
│   └── reports/                     # Auto-generated JSON pass/fail & visual critique logs
├── sw.js                            # PWA Service Worker (100% offline precaching)
├── manifest.webmanifest             # PWA install metadata
└── index.html                       # Curriculum Explorer home & progress dashboard
```

---

## 4. The 5-Stage Mastery Loop (Per Lab)

Every lab in `docs/SYLLABUS_MANIFEST.json` is rendered inside `core/shell.js` with five standardized stages:

| Stage | Student Experience | Technical Contract |
| :--- | :--- | :--- |
| **1. Concept Primer** | Diagram-first visual intuition, formula breakdown, and SI/NCERT sign conventions | Driven by `content.json` + inline schematic SVG; concise, scannable blocks |
| **2. Pre-Lab & Setup** | Select apparatus, choose meter ranges, calibrate zero error; wrong choices trigger realistic faults (blown fuse, needle pegging, reagent spill) | Stateful component budget and fault rules defined in `sim.js` |
| **3. Tactile Lab Bench** | Interactive 2D SVG + 60fps Canvas bench with HiDPI scaling, realistic imperfections (meniscus, parallax toggle, least count), and Web Audio foley | Consumes `/instruments/*`; supports mouse, touch, and keyboard fine-tuning |
| **4. Practical Record** | Log readings into observation tables, compute derived quantities, plot live graphs with slope/error-bar analysis, and export a **CBSE Practical Record PDF** | Persisted in IndexedDB via `core/store.js`; formatted via `core/pdf_record.js` |
| **5. Socratic Viva** | 5–8 adaptive viva questions referencing the student's *actual recorded readings*, plus 3 Board/JEE/NEET conceptual trap cards | `core/tutor_bridge.js` injects IndexedDB readings into LLM or offline rubric |

---

## 5. Multi-Agent Assembly Line & Automated Gates

Development is executed by five specialized agents operating in a strict **Generate → Test → Render → Vision Critique → Fix** loop (up to 3 automated retry cycles per gate before escalating to human review):

| Agent | Inputs | Allowed Write Paths | Mandatory Exit Gate |
| :--- | :--- | :--- | :--- |
| **A1. Architect & Spec Agent** | `SYLLABUS_MANIFEST.json`, NCERT syllabus | `labs/<subj>/<id>/spec.json` | Passes `spec.schema.json` + NCERT sign-convention checklist |
| **A2. Simulation Engine Agent** | `spec.json` | `sim.js`, `sim.test.mjs` | 100% unit test pass: conservation laws, boundary values, zero-error/least-count math, fault triggers |
| **A3. Instrument & Visual Agent** | `spec.json`, `sim.js`, `DESIGN_SYSTEM.md` | `instruments/*` (if needed), `view.js` | Zero console errors in Playwright + **Vision Critic score $\ge 8.5/10$** |
| **A4. Pedagogy & Content Agent** | `spec.json`, `sim.js` | `content.json` | Valid `content.schema.json` + automated cross-linter confirms constants/equations match `sim.js` |
| **A5. Red-Team QA Agent** | Complete lab folder | `qa/reports/<lab-id>.json` | Fuzzes extreme inputs, rapid interactions, IndexedDB reload persistence, and offline Service Worker mode |

### Automated Visual QA Gate (`qa/capture_visuals.mjs` + `qa/vision_critic.py`)
1. Playwright serves the repo locally and captures **4 deterministic PNGs** per lab:
   * `01_desktop_initial.png` (1440×900 — Stage 3 default state)
   * `02_desktop_active.png` (1440×900 — mid-experiment after scripted interaction + logged reading)
   * `03_desktop_fault_or_graph.png` (1440×900 — fault diagnostic state or Stage 4 plotted graph)
   * `04_mobile_layout.png` (390×844 — portrait responsive check)
2. `vision_critic.py` scores all 4 screenshots (1–10) against `docs/DESIGN_SYSTEM.md` across five axes:
   * **Visual Craft & Realism**
   * **Typography & Label Clearance** (zero overlapping or clipped text)
   * **Physical/Scientific Visual Accuracy** (meniscus curvature, ray arrows, polarity, color shifts)
   * **Hierarchy & Usability**
   * **Responsive Integrity** (zero horizontal overflow at 390px)
3. **Auto-Rejection Rule:** Any single axis $< 8$ or overall score $< 8.5$ automatically returns pixel-level defect notes to **Agent A3** for patching and re-verification.

---

## 6. Phased Execution Roadmap

### Phase 0: Constitution, Syllabus Manifest & QA Harness
* Archive legacy demo code cleanly under `/legacy` (or migrate reusable utilities into `/core`).
* Commit `MASTER_PLAN.md`, `AGENTS.md`, `docs/PRD.md`, `docs/DESIGN_SYSTEM.md`, and `docs/SYLLABUS_MANIFEST.json`.
* Build `/qa` schemas, `validate_lab.mjs`, `capture_visuals.mjs`, and `vision_critic.py`.
* **Exit Gate:** Running `node qa/validate_lab.mjs --sample` executes unit tests, captures 4 screenshots, and produces a valid Vision Critic JSON report.

### Phase 1: Core Platform Shell & Instrument Kit v1
* Implement `core/shell.js`, `core/store.js`, `core/canvas_utils.js`, `core/grapher.js`, `core/audio.js`, `core/pdf_record.js`, `core/tutor_bridge.js`, and `core/tokens.css`.
* Build **Instrument Kit v1** inside `/instruments/` covering Physics (meters, rheostat, meter bridge, optical bench, vernier caliper, screw gauge), Chemistry (burette with meniscus loupe, conical flask, pipette, bunsen burner, test tube rack), and Biology (compound microscope with focus blur, slide stage, osmometer).
* **Exit Gate:** `instruments/gallery.html` scores $\ge 9.0/10$ on Vision Critic across desktop and mobile.

### Phase 2: Golden Vertical Slice (3 Flagship Labs)
Run the full 5-agent assembly line on **one flagship lab per subject** to calibrate prompts, instrument APIs, and QA thresholds before parallel scaling:
1. **Physics (Class 12):** *Meter Bridge — Unknown Resistance & Specific Resistance*
2. **Chemistry (Class 11/12):** *Acid-Base Titration — Molarity via Burette & Indicator Endpoint*
3. **Biology (Class 11/12):** *Compound Microscope — Mitosis in Onion Root Tip / Stomata & Plasmolysis*
* **Exit Gate (Human Sign-Off):** End-to-end manual verification of all 3 labs, Practical Record PDF export, and offline reload persistence. Lock agent prompt templates.

### Phase 3: Parallel Curriculum Factory (Class 9–12 Waves)
Execute parallel agent batches grouped by shared instrument dependencies to eliminate merge conflicts:
* **Wave 1 (Mechanics & Matter):** Vernier Calipers, Screw Gauge, Simple Pendulum, Spherometer, Hooke's Law, Surface Tension, Viscosity.
* **Wave 2 (Electricity & Magnetism):** Ohm's Law, Potentiometer, Half-Deflection Galvanometer, P-N Junction & Zener Diode, AC Sonometer.
* **Wave 3 (Optics & Waves):** Concave Mirror / Convex Lens Focal Length ($u$-$v$ & $1/u$-$1/v$ graphs), Glass Prism Deviation, Travelling Microscope, Young's Double Slit / Diffraction.
* **Wave 4 (Chemistry):** Systematic Salt Analysis (wet/dry tests, flame & precipitate visuals), Rate of Reaction ($\text{Na}_2\text{S}_2\text{O}_3 + \text{HCl}$), Colloidal Sols, Enthalpy of Dissolution, Organic Functional Group Tests.
* **Wave 5 (Biology):** Potato Osmometer, Photosynthesis Rate, Pollen Germination, DNA Isolation Simulation, Mendelian Inheritance & Pedigree Lab, Plant/Animal Tissue Slides.
* **Exit Gate:** 100% of labs pass all 5 automated QA gates (Unit Tests, Schema/Formula Linter, Playwright E2E, Vision Critic $\ge 8.5/10$, Red-Team Fuzzing).

### Phase 4: Productization, Offline PWA & Release Audit
* Build `index.html` Curriculum Explorer (filters by Class 9/10/11/12, Subject, Chapter, Practical vs. Concept, plus IndexedDB mastery progress rings).
* Wire `sw.js` and `manifest.webmanifest` for full offline PWA installation.
* Add one-click `.openschool.json` backup/restore and batch Practical Record PDF export for classroom/self-study workflows.
* Execute full-repo Lighthouse, accessibility, and zero-network-mode Playwright audit.