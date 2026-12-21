# Product Requirements Document (PRD) — OpenSchool-online

**Version:** 1.0  
**Target Scope:** NCERT / CBSE Class 9–12 Science (Physics, Chemistry, Biology)  
**Runtime Stack:** Zero-dependency ES6 Modules, HTML5, CSS3, Pure 2D SVG + HiDPI Canvas, IndexedDB, PWA Service Worker  

---

## 1. Product Overview & Goals

**OpenSchool-online** is an offline-first virtual STEM laboratory and interactive study platform designed to replace passive textbook reading and under-equipped physical labs for Indian Class 9–12 students and schools.

### Primary Product Goals
1. **Conceptual Mastery Before Execution:** Students understand *why* an experiment works via concise, diagram-first primers before manipulating controls.
2. **Authentic Tactile Experimentation:** Virtual apparatus behaves like real lab equipment—including least count, zero error, parallax, meniscus curvature, and realistic fault states (blown fuses, overloaded meters, overshot titration endpoints).
3. **Exam-Ready Practical Output:** Every lab produces a structured, auto-verified observation table, interactive slope/error-bar graph, and a print-ready **CBSE Practical Record PDF**.
4. **Zero-Friction Deployment:** Runs 100% client-side with zero backend, zero login walls, and full offline PWA capability on laptops, school lab desktops, and tablets.

---

## 2. Target Personas & Use Cases

| Persona | Primary Need | Key Product Flow |
| :--- | :--- | :--- |
| **Class 9–12 Student (Self-Study)** | Practice CBSE practicals at home, understand Board/JEE/NEET conceptual traps, prepare for Viva Voce. | Browse by Class/Chapter $\rightarrow$ Complete 5-Stage Mastery Loop $\rightarrow$ Export Practical Record PDF. |
| **School Science Teacher** | Demonstrate experiments on a classroom projector or assign virtual practicals when physical apparatus is scarce. | Launch Lab Bench in Fullscreen $\rightarrow$ Trigger intentional fault states to teach safety/accuracy $\rightarrow$ Collect student `.openschool.json` or PDF records. |
| **Offline / Low-Bandwidth Learner** | Reliable study tool without continuous internet or paid cloud subscriptions. | Install PWA once $\rightarrow$ Run all labs, graphs, PDF exports, and offline rubric-based Viva with zero network. |

---

## 3. Core Information Architecture

### 3.1 Curriculum Explorer (`index.html`)
The home screen provides instant, low-friction navigation without nested menus:
* **Filter Bar:**
  * **Class:** `All` | `Class 9` | `Class 10` | `Class 11` | `Class 12`
  * **Subject:** `All` | `Physics` | `Chemistry` | `Biology`
  * **Type:** `All` | `CBSE Practical` | `Visual Concept Lab`
  * **Search:** Instant client-side search by title, chapter name, apparatus, or keyword.
* **Progress Dashboard (IndexedDB-backed):**
  * Compact mastery progress rings per Class/Subject showing `% Labs Completed` (defined as: logged minimum required readings + passed Viva).
  * Quick actions: **Export Progress (`.openschool.json`)**, **Import Progress**, and **Offline Status Indicator**.
* **Lab Cards:**
  * Display Lab Title, Class/Subject badge, Chapter tag, estimated duration, and a 5-dot completion indicator representing the 5 mastery stages.

---

## 4. The 5-Stage Mastery Loop (`core/shell.js`)

Every lab opens inside a unified, responsive shell (`core/shell.js`) with a top stage stepper and persistent state stored in IndexedDB (`core/store.js`).

### Stage 1: Concept Primer
* **Purpose:** Build rapid visual intuition without textbook walls of text.
* **Required Elements:**
  * **Aim & Principle:** 2–3 concise sentences maximum.
  * **Interactive Schematic / Diagram:** Inline SVG illustrating key variables, sign conventions (e.g., New Cartesian signs, current direction), and apparatus relationships.
  * **Formula Breakdown Card:** Displays governing equation(s) with symbol definitions and SI units.
  * **Worked Micro-Example:** 1–2 short numerical examples matching the lab's exact math.

### Stage 2: Pre-Lab & Apparatus Setup
* **Purpose:** Reinforce experimental planning and instrument calibration before touching the bench.
* **Required Elements:**
  * **Apparatus Checklist / Selection:** Student verifies or selects required instruments (e.g., choosing the right ammeter range or indicator).
  * **Calibration Check:** Explicit Least Count (LC) and Zero Error (ZE) inspection where applicable.
  * **Fault Preview / Safety Gate:** Selecting an invalid setup (e.g., wrong indicator or insufficient meter range) explains *why* it fails and lets the student correct it—or carry the misconfiguration onto the bench to observe the fault firsthand.

### Stage 3: Tactile Lab Bench (Primary Workspace)
* **Purpose:** Hands-on 2D SVG + HiDPI Canvas experimentation.
* **Layout:**
  * **Desktop ($\ge 1024\text{px}$):** 70% interactive Lab Bench Canvas/SVG stage on the left; 30% docked Instrument Controls & Live Telemetry Drawer on the right.
  * **Mobile / Tablet ($< 1024\text{px}$):** Stacked layout—Lab Bench stage on top (minimum `320px` height), collapsible control drawer below, zero horizontal overflow.
* **Required Interactive Capabilities:**
  * Direct manipulation on the bench (dragging jockeys, sliding lenses, opening burette stopcocks, turning microscope focus knobs) **plus** precision sliders/keyboard nudges ($\leftarrow/\rightarrow$ keys) for accessibility and mobile accuracy.
  * **Precision Loupe / Magnifier:** Triggered when reading fine scales (burette meniscus, vernier scale, screw gauge pitch, galvanometer zero).
  * **Realistic Fault States:** Live diagnostic banner + visual/audio cue (e.g., blown fuse icon, needle pegged at max, over-titrated magenta flash) with a one-click **Reset Fault** action.
  * **Log Reading Button:** Captures the current verified state into the Stage 4 Observation Table with tactile audio confirmation (`core/audio.js`).

### Stage 4: Practical Record & Grapher
* **Purpose:** Transform raw readings into CBSE-compliant analysis and printable records.
* **Required Elements:**
  * **Observation Table:** Auto-populated from Stage 3 `Log Reading` actions, showing raw values, zero-error corrections, and derived columns. Students can delete aberrant trials or add remarks.
  * **Interactive SVG Grapher (`core/grapher.js`):** Plots logged data points, renders best-fit linear regression or smooth curve, displays calculated slope/intercept, and highlights outliers.
  * **Result & Percentage Error Box:** Computes final experimental result (e.g., unknown resistance $X$, focal length $f$, molarity $M$) and compares against the hidden true value to show percentage error.
  * **Export CBSE Practical Record PDF (`core/pdf_record.js`):** Triggers a dedicated `@media print` stylesheet that formats Aim, Apparatus, Formula, Observation Table, SVG Graph, Result, and Precautions onto clean A4 pages.

### Stage 5: Socratic Viva & Exam Bridge
* **Purpose:** Test genuine comprehension using the student's *own* experimental data.
* **Required Elements:**
  * **Dynamic Viva Voce (5–8 Questions):** Questions reference actual values from the student's IndexedDB observation table (e.g., *"In Trial 3, your balancing length was $48.2\text{ cm}$. What happens to the null point if you interchange the resistance box and unknown wire?"*).
  * **Dual-Mode Tutor (`core/tutor_bridge.js`):**
    * **Offline Default:** Deterministic rubric evaluator that checks conceptual keywords, numerical bounds, and provides structured Socratic hints.
    * **Optional AI Mode:** Connects to local Ollama (`http://localhost:11434`) or a user-configured OpenAI-compatible endpoint for free-form Socratic dialogue.
  * **Exam Trap Cards (3 per Lab):** High-yield CBSE Board / JEE / NEET conceptual pitfalls (e.g., *"Why is the balancing length kept between $30\text{ cm}$ and $70\text{ cm}$ in a Meter Bridge?"*).

---

## 5. Technical & Non-Functional Requirements

### 5.1 Performance
* **First Contentful Paint (Local/Cached):** $< 300\text{ ms}$.
* **Simulation Frame Rate:** Locked $60\text{ fps}$ on HTML5 Canvas during continuous interactions (titration pouring, pendulum swing, optical ray dragging) with `requestAnimationFrame` pausing automatically when the tab is hidden or idle.
* **Zero Memory Leaks:** Switching labs calls `view.destroy()` to tear down all event listeners, `ResizeObserver` instances, and animation frames.

### 5.2 Offline & Data Portability (`core/store.js` + `sw.js`)
* **IndexedDB Schema (`OpenSchoolDB`, versioned):**
  * `progress`: `{ labId, stagesCompleted: boolean[5], lastOpened, vivaScore }`
  * `observations`: `{ labId, trials: Array<Object>, updatedAt }`
  * `settings`: `{ audioEnabled, parallaxEnabled, aiEndpoint, aiModel }`
* **Portability:** One-click JSON export (`.openschool.json`) and import with schema validation so students can move records between school and home devices without accounts.
* **Service Worker (`sw.js`):** Cache-first strategy for all static assets (`/core`, `/instruments`, `/labs`, `index.html`), enabling 100% airplane-mode operation after first load.

### 5.3 Accessibility & Responsiveness
* **Viewport Range:** Full usability from `390px` (mobile portrait) to `2560px` (ultrawide desktop).
* **Keyboard Navigation:** All controls focusable; sliders and apparatus dials support arrow-key fine adjustments.
* **Contrast:** Minimum WCAG AA (`4.5:1`) for all text and scale markings.

---

## 6. Success Metrics & Release Gates (v1.0)

A lab is marked **Production-Ready** only when it passes all five automated QA gates:
1. **Deterministic Math Gate:** 100% pass rate on `sim.test.mjs` (unit tests, sign conventions, boundary/fault checks).
2. **Content Integrity Gate:** Valid `spec.json` and `content.json` schemas + 100% constant/formula match against `sim.js`.
3. **Visual Craft Gate:** Playwright 4-state screenshot capture scores $\ge 8.5/10$ overall (and $\ge 8/10$ on every axis) via `qa/vision_critic.py`.
4. **Interaction & Persistence Gate:** Playwright E2E verifies logging readings, graph rendering, reload persistence from IndexedDB, and zero console errors.
5. **Offline Gate:** Full lab execution succeeds with Playwright network offline (`offline: true`).