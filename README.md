<div align="center">

<img src="./showcase/02_github_readme_banner.png" alt="OpenSchool-online — Offline-First Virtual Science Laboratory for NCERT/CBSE Class 9–12" width="100%" />

# OpenSchool-online

**Tactile, offline-first virtual science laboratory for NCERT/CBSE Class 9–12 (Physics, Chemistry & Biology).**

*47 interactive practicals · 55 parametric instruments · Zero build step · Zero runtime dependencies · 100% offline PWA*

[![Labs](https://img.shields.io/badge/NCERT%20Labs-47%2F47%20Implemented-D9A441?style=flat-square&labelColor=111716)](#curriculum-coverage)
[![Instruments](https://img.shields.io/badge/Shared%20Instruments-55%20Parametric-43B3A1?style=flat-square&labelColor=111716)](#shared-instrument-kit)
[![Dependencies](https://img.shields.io/badge/Runtime%20Deps-0%20(Pure%20ES6)-4BB883?style=flat-square&labelColor=111716)](#architecture)
[![Offline PWA](https://img.shields.io/badge/PWA-Cache--First%20Offline-E8C06E?style=flat-square&labelColor=111716)](#quick-start)

[Explore Labs](#curriculum-coverage) · [Showcase](#lab-bench-gallery) · [Architecture](#architecture) · [Quick Start](#quick-start) · [Verification](#verification--qa)

</div>

---

## Why OpenSchool-online?

Millions of students learn science from static textbook diagrams because physical labs are expensive, time-constrained, or inaccessible offline. **OpenSchool-online** brings realistic, tactile Class 9–12 practicals into **any modern browser** — with zero frameworks, zero servers, and zero internet required after first load.

- **Pure Vanilla Web Stack:** HTML5, CSS3, and native ES6 modules (`type="module"`). No React, Vue, Svelte, Vite, Webpack, TypeScript compilation, runtime npm packages, or external CDNs.
- **Tactile Apparatus (`960×560` SVG + HiDPI Canvas 2D):** Direct pointer/touch dragging *plus* keyboard fine-tuning (`Arrow`, `Shift`, `Home`/`End`), `110px` optical loupes (`3×–5×`), Web Audio foley, and animated physics/chemistry/biology phenomena.
- **Scientific Honesty & Real Faults:** Strict SI units internally, authentic NCERT sign conventions (New Cartesian optics, Physics vs. IUPAC thermo signs, lower vs. upper meniscus readings), and realistic student mistake modes (pegged meters, reversed polarity, missing acid, parallax, backlash, coarse-focus cracks).
- **Offline-First & Private:** Cache-first Service Worker (`sw.js`, 219 precached entries), local IndexedDB persistence (`OpenSchoolDB`), one-click `.openschool.json` backup/restore, and print-ready A4 CBSE Practical Record PDF export.

---

## Lab Bench Gallery

<img src="./showcase/03_all_subjects_3x3_collage.png" alt="OpenSchool-online 3x3 cross-subject lab bench gallery" width="100%" />

<table>
  <tr>
    <td width="50%">
      <img src="./showcase/04_x_physics_spotlight.png" alt="Physics spotlight — 27 labs" width="100%" />
      <p align="center"><sub><b>Physics Suite (27 Labs)</b> — Electricity, Mechanics, Optics, AC Waves &amp; Semiconductors</sub></p>
    </td>
    <td width="50%">
      <img src="./showcase/05_x_chem_bio_spotlight.png" alt="Chemistry and Biology spotlight — 20 labs" width="100%" />
      <p align="center"><sub><b>Chemistry (11) &amp; Biology (9)</b> — Volumetric Glassware, Flame Tests &amp; Microscopy</sub></p>
    </td>
  </tr>
</table>

---

## The 5-Stage Mastery Loop

Every single lab follows a consistent, exam-ready pedagogy workflow:

| Stage | Student Experience | Under the Hood |
| :--- | :--- | :--- |
| **1. Concept Primer** | Diagram-first intuition, equations, worked numerical examples, NCERT sign conventions | `content.json` + inline `primerDiagram()` SVG |
| **2. Pre-Lab & Setup** | Apparatus checklist, least-count/zero-error calibration, safety & fault preview | Persisted checklist & `spec.json` rules |
| **3. Tactile Lab Bench** | `960×560` SVG + HiDPI Canvas bench, direct drag + keyboard controls, optical loupe, foley audio | Shared `/instruments/<domain>/instruments.js` |
| **4. Practical Record** | Observation table, OLS regression plotter (error bars, outlier flags), % error, A4 PDF export | IndexedDB via `core/store.js` + `core/pdf_record.js` |
| **5. Socratic Viva** | Exam traps & ≥ 6 viva questions dynamically referencing the student's actual readings | Offline rubric + optional timeout-guarded local AI (`core/tutor_bridge.js`) |

---

## Curriculum Coverage

**47 / 47 NCERT/CBSE Class 9–12 Labs Implemented**

| Subject | Count | Highlights |
| :--- | :---: | :--- |
| **Physics** | **27** | Meter Bridge, Wire Resistivity, Ohm's Law, Galvanometer Conversion, AC Sonometer, P-N Junction Diode, Glass Prism `i–δ`, Convex Lens / Concave Mirror `u–v`, Glass Slab, Single-Slit Diffraction, Travelling Microscope, Vernier Calipers, Screw Gauge, Spherometer, Simple Pendulum, Hooke's Law, Surface Tension, Stokes Viscosity, Resonance Tube, Archimedes Buoyancy |
| **Chemistry** | **11** | Acid-Base Titration, KMnO₄ Redox Titration, Paper Chromatography, Qualitative Salt Analysis, Organic Functional Groups, Chemical Equilibrium, Thiosulphate Kinetics, Enthalpy of Dissolution, pH Universal Indicator, Chemical Reaction Types, True Solution / Colloid / Suspension |
| **Biology** | **9** | Onion Root Tip Mitosis (400×), DNA Isolation, Pollen Germination, Mendelian Pedigree, Leaf Peel Stomata, Potato Osmometer, Biomolecules Food Test, Onion & Cheek Cells, Respiration CO₂ |

---

## Shared Instrument Kit

55 reusable parametric hardware modules under `/instruments/` — each adhering to a clean `{ element, render, resize, destroy, getState }` lifecycle and showcased live in [`instruments/gallery.html`](./instruments/gallery.html):

- **Mechanics & Acoustics (14):** Vernier Caliper, Screw Gauge, Spherometer, Simple Pendulum, Digital Stopwatch, Helical Spring, Capillary Rig, Stokes Tube, Resonance Tube, Friction Ramp, Spring Balance, Archimedes Rig, Sound Reflection Rig, Travelling Microscope
- **Electrical (11):** Analog Ammeter, Analog Voltmeter, Center-Zero Galvanometer, Sliding Rheostat, Wire Router, Resistance Box, Meter Bridge, Battery Eliminator, Plug Key, Diode Test Rig, AC Sonometer
- **Optics & Waves (11):** Optical Bench, 2D Ray Tracer, Convex/Concave Lens, Concave/Convex Mirror, Optical Pin, Screen, Glass Prism, Glass Slab, Slit Diffraction Rig
- **Chemistry (11):** Graduated Burette (`4×` meniscus loupe), Conical Flask, Dropper Bottle, Volumetric Pipette, Test Tube Rack, Bunsen Burner, pH Strip Comparator, Digital Balance, Thermometer Calorimeter, Chromatography Jar, Beaker Cross Rig
- **Biology (8):** Compound Microscope, Slide Prep Tray, Potato Osmometer, Ganong Potometer, Respirometer, Petri Dish, Bio-Assay Test Tube, Punnett Simulator

---

## Architecture

Every lab enforces strict **Engine / View / Content** separation:

```text
OpenSchool-online/
├── index.html                  # Zero-build entry point & Curriculum Explorer hub
├── sw.js                       # Cache-first offline Service Worker (219 precached assets)
├── manifest.webmanifest        # Installable PWA metadata & icons
├── core/                       # Shell, IndexedDB store, grapher, PDF record, audio, Canvas utils
├── instruments/                # 55 reusable parametric SVG + Canvas instruments & gallery.html
├── labs/
│   ├── physics/<lab-id>/       # { spec.json, sim.js, view.js, content.json, sim.test.mjs }
│   ├── chemistry/<lab-id>/
│   └── biology/<lab-id>/
├── docs/                       # PRD, Design System, Syllabus Manifest, Vision Rubric
└── qa/                         # Strictly isolated Node.js + Playwright verification pipeline
```

- **`sim.js`** — 100% pure deterministic ES6 math (zero DOM, zero `window`, runs natively in `node --test`).
- **`view.js`** — Pure 2D SVG + HiDPI Canvas 2D rendering, direct manipulation, keyboard accessibility, Web Audio foley.
- **`content.json`** — Concept primer, apparatus checklist, worked examples, exam traps, dynamic viva rubric.

---

## Quick Start

No build step or `npm install` is required to run the app! Serve the repository root with any static HTTP server (needed for ES modules and Service Worker registration):

```bash
# Option 1: Node (npx)
npx serve .

# Option 2: Python
python -m http.server 8080
```

Then open `http://localhost:8080` in your browser. After initial load, the app works **100% offline** (airplane-mode ready). You can also inspect every standalone hardware component at `http://localhost:8080/instruments/gallery.html`.

---

## Verification & QA

All automated QA tooling lives exclusively in `/qa` (pure Node.js + Playwright — zero Python runtime required):

```bash
npm --prefix qa run verify            # Full gate: imports + contracts + core + sim tests + Playwright smoke
npm --prefix qa run check:imports     # ESM import/export resolution & SW precache parity
npm --prefix qa run check:contracts   # Schema & contract checks across all 47 labs
npm --prefix qa run test:core         # Core platform & behavioral test suite
npm --prefix qa run test:sims         # Pure simulation unit tests (node --test)
npm --prefix qa run smoke             # Zero-CDN headless Chromium smoke test
```

> **Note:** For detailed developer governance, contracts, and autonomous multi-agent workflow rules, see [`AGENTS.md`](./AGENTS.md), [`MASTER_PLAN.md`](./MASTER_PLAN.md), and [`SPRINT_BOARD.md`](./SPRINT_BOARD.md).

---

## Contributing & License

Contributions, bug reports, curriculum accuracy reviews, and translations are welcome! Please follow the zero-dependency runtime rules in [`AGENTS.md`](./AGENTS.md) and run `npm --prefix qa run verify` before opening a pull request.

*(Add your chosen license here — e.g., MIT License.)*
