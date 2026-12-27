# SPRINT_BOARD.md — OpenSchool-online Execution Tracker

> **Single living checkbox tracker** for autonomous agents (OpenCode / Antigravity). Work **one ticket at a time** strictly in order with **one atomic commit per ticket** (`feat(S1-XX): ...` or `fix(S1-XX): ...`). **OpenCode (Builder) stops at `[R]`** after `npm --prefix qa run verify` and `node qa/check_upgrade_standard.mjs` exit `0` — OpenCode may **NEVER** write vision reports or mark `[x]`. Only independent review (Antigravity) promotes `[R]` → `[x]` after diff review + real visual inspection of all 4 Playwright PNGs (`docs/VISION_RUBRIC.md` + `node qa/validate_vision_report.mjs --target <id>`).

## Status Legend
- `[ ]` **Todo** — Not started
- `[~]` **In Progress** — Actively being worked on (max 1 ticket at a time)
- `[R]` **Ready for Antigravity Visual/Diff Review** — OpenCode stops here; OpenCode may NEVER mark `[x]`
- `[x]` **Verified Done** — ONLY set after independent review + real visual inspection (`— commit: <sha> | vision: <score>/10` or `n/a` for non-UI tickets)

---

## Sprint 0 — Hygiene, Verification Hardening & Governance
- [x] `S0-01` Repo hygiene cleanup: delete root scratch scripts/logs, retire Python vision critic & `qa/__pycache__`, remove empty `qa/schemas/` & stale `qa/artifacts/physics/`, add `.gitattributes`, update `.gitignore` — *(included in Sprint 0 commit)*
- [x] `S0-02` Build pure-Node + Playwright verification suite: `qa/check_imports.mjs`, `qa/smoke_playwright.mjs`, `qa/validate_vision_report.mjs`, `qa/package.json` scripts, unit tests in `qa/tests/validate_lab.test.mjs` — *(included in Sprint 0 commit)*
- [x] `S0-03` Rewrite `AGENTS.md`, replace `docs/ANTIGRAVITY_VISION_PROMPT.md` with `docs/VISION_RUBRIC.md`, update `docs/QA_AND_VERIFICATION.md` & `MASTER_PLAN.md`, create `SPRINT_BOARD.md` — *(included in Sprint 0 commit)*

---

## Sprint 1 — Unblock & Full-Upgrade Wave 0 + Wave 1 (14 Labs)

> **Reopened (anti-cheat audit):** Commit `97aa8d9` only completed the minimal import unblock and committed pre-existing Wave 1 files in one batch — it did **not** complete the P0/P1 scientific fixes, Wave 0 polish, or the full upgrade standard (`960×560` SVG bench, drag+keyboard handles, `110px` precision loupe, HiDPI Canvas). Fabricated Sprint 1 vision reports have been deleted; every ticket below must be completed atomically (`feat(S1-XX): ...` / `fix(S1-XX): ...`), pass `verify` + `check:upgrade`, stop at `[R]`, and earn a fresh independent review before `[x]`.

### 1A. Critical Import & Mechanics Unblock
- [ ] `S1-01` Rebuild `instruments/mechanics/instruments.js` cleanly: fix SyntaxErrors (L232 missing `]`, L254 missing `)`), remove undefined `svgMount`/`arc` & broken `rootFor()`, fix `--font-sanson` / `--background-secondary`, convert all 12 mechanics mounts + `TravellingMicroscope` to `{ element, render, resize, destroy, getState }` lifecycle, fix prop mappings, fix `mountSimplePendulum` unit mix (`T=20.07s`), fix `mountResonanceTube` `"Node: open mouth Antinode: open mouth"`, fix `mountArchimedesRig` brown wood beaker, fix `mountSoundReflectionRig` `font-size: 8`, fix `mountScrewGauge` inverted `ratchetUsed && overtightened` & stale `initialState.zeroCorrectionApplied`. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
  - **Bounced — independent review of `8301e80` (2026-12-27):**
    - `instruments/mechanics/instruments.js:43-61,116` — `makeMount` appends a generic brass `↔` handle and fake `[data-loupe]` outside the SVG; loupe only shows `value.toFixed(2)` (no magnified scale/crosshair) and no direct drag exists on caliper jaws/thimble/spherometer/microscope. `qa/artifacts/phy-11-vernier-calipers/04_mobile_layout.png` shows a detached brass coin + cream `18.00` circle; desktop `01`–`03` clip the handle at the 900px bottom fold and never show the loupe.
    - `instruments/mechanics/instruments.js:170,188,219,229` — scale labels (`1.5…6.0`) and `VERNIER 0` are dark `--inst-ink` on the dark bezel (near-invisible), and vernier ticks spill past the cream strip's right edge (`phy-11-vernier-calipers/01_desktop_initial.png`, `04_mobile_layout.png`).
    - Physics/prop mismatches: `mountResonanceTube` end correction is inverted vs NCERT/sim (`instruments.js:570` `(3l1−l2)/2` vs `labs/physics/phy-11-resonance-tube/sim.js:90` `(l2−3l1)/2`; `:584` warning contradicts displayed sign); `mountHelicalSpring` ignores `extensionCm` and hardcodes `k=1.0` (`:441-443`) vs `labs/physics/phy-11-hookes-law-spring/view.js:20,30`; `mountVernierCaliper`/`mountScrewGauge` ignore `zeroCorrectionApplied` and always subtract ZE (`:151,189,208,239` vs `sim.js:57-58`/`44-52`); `mountSoundReflectionRig` ignores angles/baffle in all geometry (`:711-749`).
    - Lifecycle/Canvas: `destroy()` omits the anonymous pointercancel/mousedown/keydown handle listeners (`:100-109,133-141`); `withCanvasLifecycle(..., { animate:false })` is never started and `render()` duplicates `prepareCanvasFrame` (`:37,117-125`), with no animation/`observeCanvasResize`; 120px canvases render as disjoint strips duplicating the SVG pendulum/tube (`phy-11-simple-pendulum/01_desktop_initial.png`, `phy-11-stokes-viscosity/01_desktop_initial.png`). Mobile stacks floating brass coins, a detached `0.00` loupe, tiny `START/RESET/LAP` buttons and large blank gaps; `CONICAL SWING FAULT` overlaps the pendulum pivot (`simple-pendulum/03`), `WALL EFFECT` overlaps the tube mouth and `BEFORE TERMINAL v` is clipped below the 900px fold (`stokes-viscosity/03`). `mountDigitalStopwatch` SVG controls are unfocusable rects with no ARIA/keyboard Reset/Lap and initial `running:true` is ignored (`:350,401-408,427`).
    - Gates/tests: `node qa/check_upgrade_standard.mjs --lab` exits `1` for `phy-11-surface-tension-capillary` and `phy-11-simple-pendulum` (missing `[data-loupe]`); 9/11 labs pass (`verify` exits `0`). No tests were added in `8301e80` and no `qa` test covers mechanics mounts. Unused `resizeCanvas` (`:9`), `SANS` (`:12`), `stateWithReading` (`:152`).
- [ ] `S1-02` Implement `mountDigitalStopwatch` in `instruments/mechanics/instruments.js` (0.01 s resolution, start/stop/reset/lap, HiDPI crisp face, keyboard Space toggle, clean lifecycle). *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-03` Remove fragile re-export shims: update `instruments/gallery.js` and all 12 `labs/physics/*/view.js` to import mechanics mounts directly from `instruments/mechanics/instruments.js`, remove empty/commented stubs in `instruments/physics/apparatus.js` (or fix path `../mechanics/instruments.js` and retire cleanly), restore `n₁`/`n₂` subscripts in `instruments/optics/instruments.js`, verify `npm --prefix qa run check:imports` exits `0`. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-04` Fix `instruments/physics/primers.js` defects: `vernier()` L72–L73 text overlap, `stokes()` missing viscous drag vector `F_v`, `friction()` `mg` parallel to `-N`, `buoyancy()` string cutting beaker wall & `W` arrow shorter than `F_b`. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*

### 1B. Wave 0 Golden-Slice Fixes & Upgrades (3 Labs)
- [ ] `S1-05` `phy-12-meter-bridge`: move `sim.js` internal state to SI (`m`), add 4 boolean toggles to `spec.json`, fix `spec.json` `fault_state` to trigger real fault, add `model_answer` placeholders on `v6`/`v7` + 2nd worked example, fix `view.js` toast spam inside `render()` & remove unused `innerHTML` branch, replace deterministic `looseContact` chatter, render live connected Bézier wiring between bridge components, add draggable jockey + `110px` scale/screw-gauge loupe, align `viewBox="0 0 960 560"`. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-06` `chem-12-kmno4-titration`: rename `KMN04_` digit-`0` typo to `KMNO4_` across `spec.json`/`sim.js`/tests, add `standard`/`acidAdded`/`readingMode` to `spec.json`, fix `fault_state`, remove dead `if` (`sim.js:263`), add `model_answer` placeholder on `v8` + 2nd worked example, fix `v5`/`v8` hardcoded oxalic text for Mohr's salt trials, fix `view.js` flask `fillLevel` (+20 mL `H₂SO₄`), toast spam, `data-control="readLowerMeniscus"` mismatch, add HiDPI Canvas swirling liquid/drops + `110px` upper-meniscus loupe + interactive stopcock drag; fix `sim.test.mjs:20` `solve()` helper. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-07` `bio-12-onion-mitosis`: fix `view.js:56` `primerDiagram()` clipping (`cx=740` in `720px` viewBox) and draw distinct interphase/prophase/metaphase/anaphase/telophase diagrams, reuse `instruments/instrument_utils.js` SVG helpers (remove duplicated swapped-signature helpers), add `api.playSound("fault")`, stop toast spam in `render()`, add `model_answer` placeholder on `v8` + 2nd worked example, fix `v7` slope vs pooled MI wording & `v8` hardcoded `"10× eyepiece"`, add elongation-zone warning, add canvas drag-to-pan + stain animation, add tests for `stainMinutes < 2.5` & `100×` crash. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*

### 1C. Wave 1 Physics Lab Fixes & Upgrades (11 Labs)
- [ ] `S1-08` `phy-11-stokes-viscosity`: fix critical `view.js:45` (velocity passed as stopwatch `timeS`!) and `view.js:44` (broken screw-gauge radius→PSR/CSR math), enforce `NUMBER_BOUNDS.step`, reconcile undeclared unreachable faults, add real falling-ball timing animation on HiDPI Canvas, add 2nd worked example, remove unused `finiteNumber`. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-09` `phy-11-surface-tension-capillary`: fix **3.4× unphysical water default** (`r=1 mm, h=5 cm` → `T=0.2466 N/m`! Set realistic water default ≈ `0.0728 N/m`), mount `TravellingMicroscope` with `110px` meniscus loupe, reconcile undeclared fault, add 2nd worked example, remove unused `finiteNumber`. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-10` `phy-09-archimedes-buoyancy`: fix RD-vs-water conflation (`sim.js` `RHO_W` unused; separate `relativeDensityWater` from `relativeDensityToLiquid`, update `content.json:13` & assert in `sim.test.mjs`), mount `SpringBalance`, clamp `createInitialState(config)`, add 2nd worked example, remove unused `finiteNumber`/`getDpr()`. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-11` `phy-11-friction-inclined`: fix NCERT `"horizontal"` string error → **parallel to inclined plane**, wire `appliedForceN` into net force / static friction direction / slip model, mount `SpringBalance`, guard `step(null, ...)` & `summarize(singleObj)`, fix `sim.test.mjs:33–42` `"90-degree"` test & tolerance, add 2nd worked example, remove unused `getDpr()`. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-12` `phy-11-hookes-law-spring`: reconcile `CONSTANTS` (`spec.json` CGS vs `sim.js` SI), declare/document `invalid_zero_extension`, fix `resetFaults` (`sim.js:53–55` clobbering `loadN: 2` & leaving `extensionCm=0` stuck), unify `N/cm` vs `N/m` units across spec/view/content/summarize, model physical spring constant `k` + permanent set, guard `step(null, ...)`, strengthen `sim.test.mjs:136` distinct points, add 2nd worked example. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-13` `phy-11-screw-gauge`: make `zeroErrorSignFlipped` actually distort `correctedReadingMm` per `spec.json:168`, widen `zeroError` range (e.g. `±0.05 mm`), sync `uncorrected_zero_error` in manifest, restore `× p` in formula label (`view.js:16` & `primers.js:107`), expand minified `sim.js`, add `110px` thimble loupe & direct drag, add 2nd worked example. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-14` `phy-11-simple-pendulum`: wire `mountDigitalStopwatch` (interactive start/stop/timing) + Canvas oscillation animation, add second's pendulum (`L = g/π²`) & `L–T²` slope fit (`4π²/g`), mount `VernierCaliper`, couple `t20` to `L` with optional timing noise/error, add finite-amplitude correction warning/delta for `>15°`, sync `GRAVITY_EQUATION` & `periodSquaredS2` item, fix `content.json:135` (`pend-viva-6`) `model_answer` placeholder, add 2nd worked example, move internal state to SI `m`. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-15` `phy-11-spherometer`: upgrade from 53-line minified stub to full pitch, circular scale, LC (`0.01 mm`), flat-glass zero reading, leg-impression geometry, and `110px` loupe; fix `spec.json:176–187` `fault_state` to unset `backlashCompensated`; expand `sim.test.mjs` (`CONSTANTS`, `resetFaults`, `reset`, SI fields); add 2nd worked example. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-16` `phy-11-resonance-tube`: sync `CM_PER_M` / remove unused `PI`, declare `invalid_resonance_lengths` and handle in `resetFaults`, warn/guard negative end correction `e` (`l₂ < 3l₁`), add acoustic resonance wave Canvas visual, guard `step(null)` & `summarize(singleObj)`, add 2nd worked example. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-17` `phy-11-vernier-calipers`: fix `spec.json:285–305` `fault_state` (`zeroError != 0`), sync `invalid_corrected_diameter` in manifest, fix `mainScale` snapping mismatch between `step()` & `evaluate()`, guard negative `correctedDiameterCm` before squaring `volumeCm3`, add draggable jaws + `110px` coincidence loupe, expand `sim.test.mjs` (`CONSTANTS`, `resetFaults`, `reset`, negative ZE, invalid diameter), remove extra `CONSTANTS_LEAST_COUNT` export, add 2nd worked example. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-18` `phy-09-sound-reflection`: model acoustic intensity/loudness peak around `r = i` (warn/distinguish mismatch instead of blind `i=0°, r=90°` pass), animate wave pulses on Canvas with rotating source/detector arms & baffle toggle, add 2nd worked example, remove unused `getDpr()`. *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*
- [ ] `S1-19` Sprint 1 Exit Gate: update `docs/SYLLABUS_MANIFEST.json` fault modes to match all 14 labs, run `npm --prefix qa run verify` (`0` errors) + `check:upgrade` on gallery and all 14 labs, then hold at `[R]` for fresh independent Vision Rubric reports on `instrument-gallery` (`>= 9.0`) and all 14 labs (`>= 8.5`). *(97aa8d9 only completed minimal import unblock; still needs full 960×560, drag+keyboard, 110px loupe, Canvas upgrades & all P0/P1 fixes)*

---

## Sprint 2 — Core Shell, Curriculum Explorer & Cache-First Offline PWA

- [ ] `S2-01` `core/store.js`: reset `databasePromise = null` inside `db.onversionchange` (L42), harden `validateBackup()` (`stagesCompleted`, `trials`, `vivaScore`, `settings` shape, file size, `__proto__` guard).
- [ ] `S2-02` `sw.js` & `manifest.webmanifest`: switch `sw.js` from network-first to **cache-first** for static assets (with stale-while-revalidate or version bump), precache `docs/SYLLABUS_MANIFEST.json` & `manifest.webmanifest`, register SW on `instruments/gallery.html`, create `manifest.webmanifest` + local PNG icons, wire `<link rel="manifest">`, `theme-color`, and icons in `index.html`.
- [ ] `S2-03` `core/grapher.js`: remove unused `group` import, wire `xError`/`yError` with T-caps, add outlier detection/highlighting, add edge-clamped hover tooltips & collision-free point labels, ensure print-friendly dark regression fit `<path>`.
- [ ] `S2-04` `core/pdf_record.js`: replace `visibility: hidden` with `display: none` on `body > :not(#practical-record-print)` (no blank trailing pages), replace fragile `:nth-child` selectors with classes, add `print-color-adjust: exact` on `th`, fix axis/grid/fit-line print contrast, add fallback cleanup if `afterprint` doesn't fire, add **batch Practical Record PDF export** across logged labs, replace hardcoded student name (`core/app.js:455`) with editable persisted field.
- [ ] `S2-05` `core/audio.js` & `core/tutor_bridge.js`: implement filtered-noise `click` burst (per DESIGN_SYSTEM §7), wire `audioEnabled` mute toggle persisted via `store.saveSettings()`, clean unused exports; fix `offlineViva` raw `JSON.stringify` leak, switch `evaluateAnswer` to word-boundary/numerical-bound matching, add `AbortController` timeout + broader `isOllama` detection, wire `createTutorBridge` settings UI (`aiEndpoint`, `aiModel`, `apiKey`).
- [ ] `S2-06` `core/shell.js`, `core/app.css` & `core/tokens.css`: add Back/Home link, live online/offline indicator, mute toggle, fullscreen toggle, fix `aria-current` / `tablist` keyboard nav, fix `.stage-nav::after` fade token & mobile `.toast` horizontal overflow (`core/app.css:398`), replace hardcoded `#0B0F14` with `var(--bg-app)`, split gallery styles out of `tokens.css`.
- [ ] `S2-07` `core/app.js` Curriculum Explorer & lifecycle: drive hub dynamically from `docs/SYLLABUS_MANIFEST.json` (showing implemented + planned filterable), add Class / Subject / Type filters, live search, mastery progress rings, 5-dot stage indicators, `.openschool.json` export/import UI, live offline status badge; persist Stage 2 checklists, require actual evidence (not just visiting tabs) for stage completion, add Clear Readings confirmation dialog, persist viva `scores` using `meta.id`, remove dead code (`qaMode`, `graph`, `sim/view` params, double `cloneNode`), dispatch `openschool:destroy` on teardown.
- [ ] `S2-08` `instruments/instrument_utils.js` & `core/canvas_utils.js`: add missing HTML tags (`svg`, `canvas`, `input`, `select`, `option`, `a`, `pre`, `code`) to `HTML_TAGS`, fix `createHiDPICanvas` frozen resize closure, adopt `withCanvasLifecycle` / `observeCanvasResize` in `BunsenBurner` & `CompoundMicroscope`.

---

## Sprint 3 — Instrument Kit v2 (All 55 Registered Instruments)

### 3A. Upgrade Existing Loadable Instruments
- [ ] `S3-01` Upgrade `instruments/electrical/instruments.js` (9 existing): dynamic decimal precision on meters (L72), dynamic rheostat labels (L133), dynamic `WireRouter` lead label (L173), fix `ResistanceBox` subtitle `0–999.9 Ω` (L193), smooth Bézier leads & `balanced` flag color in `MeterBridge` (L249–L256), dynamic `BatteryEliminator` voltage/current readout (L289), direct drag interactions.
- [ ] `S3-02` Upgrade `instruments/optics/instruments.js` (2 existing): fix `mountOpticalBench` New Cartesian `P = 0` ruler, clamp vertical image `line` (L75), draw real inverted image **below** axis with principal rays & arrowheads; add reflected ray & TIR to `mountRayTracer2D`; promote **`ConvexLens`** to standalone export.
- [ ] `S3-03` Upgrade `instruments/chemistry/instruments.js` (6 existing): fix burette subtitle & liquid column centering (`298..422` vs `332..388`), fix `ConicalFlask` top width overflow at high fill, fix `DropperBottle` label/droplet collision (`y=294`), add `110px` meniscus loupe & HiDPI Canvas liquid swirl/drops, fix `calculateBuretteGeometry` upper meniscus curvature in `instrument_math.js`.
- [ ] `S3-04` Upgrade `instruments/biology/instruments.js` (3 existing): fix `CompoundMicroscope` scale-bar overlap (`268..288` vs `276`), replace ASCII `um`/`x` with `µm`/`×`, preserve explicit `overstained`/`bubble` flags on partial `render()`, stop `scope.replaceChildren()` inline-style reset, fix `SlidePrepTray` subtitle size (`20px` > `18px`), add drag-to-pan FOV.

### 3B. Build Missing 21 Registered Instruments & Verify Gallery
- [ ] `S3-05` Electrical (2 missing): `DiodeTestRig`, `ACSonometer`.
- [ ] `S3-06` Optics (8 missing): `ConcaveLens`, `ConcaveMirror`, `ConvexMirror`, `GlassPrism`, `GlassSlab`, `OpticalPin`, `Screen`, `SlitDiffractionRig`. *(Plus standalone `ConvexLens` from `S3-02` and `calculateLensImageDistance` support for concave `f < 0` in `instrument_math.js`.)*
- [ ] `S3-07` Chemistry (5 missing): `pHStripComparator`, `DigitalBalance`, `ThermometerCalorimeter`, `ChromatographyJar`, `BeakerCrossRig`.
- [ ] `S3-08` Biology (5 missing): `GanongPotometer`, `Respirometer`, `PetriDish`, `TestTubeBioAssay`, `PunnettSimCanvas`.
- [ ] `S3-09` Update `instruments/gallery.html` + `gallery.js` (include `../core/app.css`, remove static `innerHTML` L637, showcase **all 55** registered instruments with `960×560` uniformity), pass `npm --prefix qa run verify` + Vision Rubric **`>= 9.0/10`** (`instrument-gallery`).

---

## Sprint 4 — Waves 2–5 Curriculum Factory (33 Remaining Labs)

*(Each ticket delivers `spec.json`, `sim.js`, `sim.test.mjs`, `view.js`, `content.json`, `sw.js` precache, `SYLLABUS_MANIFEST.json` status update, full `verify` exit `0`, and passing Vision Rubric `>= 8.5/10`.)*

### Wave 2 — Electricity & Magnetism (7 Labs)
- [ ] `S4-01` `phy-10-ohms-law` — Ohm's Law: Dependence of V on I & Series/Parallel Resistors
- [ ] `S4-02` `phy-12-wire-resistivity` — Resistivity of Wires by Plotting Potential Difference vs Current
- [ ] `S4-03` `phy-12-meter-bridge-series` — Verification of Law of Series Combination of Resistances (Meter Bridge)
- [ ] `S4-04` `phy-12-galvanometer-half-deflection` — Galvanometer Resistance by Half-Deflection Method & Figure of Merit
- [ ] `S4-05` `phy-12-galvanometer-conversion` — Conversion of Galvanometer into Voltmeter & Ammeter of Desired Range
- [ ] `S4-06` `phy-12-ac-sonometer` — Frequency of AC Mains Using a Sonometer & Electromagnet
- [ ] `S4-07` `phy-12-pn-junction-diode` — P-N Junction Diode: Forward & Reverse Bias I-V Characteristics

### Wave 3 — Optics & Waves (8 Labs)
- [ ] `S4-08` `phy-10-glass-slab-refraction` — Refraction Through a Rectangular Glass Slab & Lateral Displacement
- [ ] `S4-09` `phy-12-concave-mirror-uv` — Concave Mirror: Finding v for Different u & Focal Length
- [ ] `S4-10` `phy-12-convex-lens-uv` — Convex Lens: Focal Length by u-v and 1/u vs 1/v Graphs
- [ ] `S4-11` `phy-12-convex-mirror-via-lens` — Focal Length of a Convex Mirror Using a Convex Lens
- [ ] `S4-12` `phy-12-concave-lens-via-lens` — Focal Length of a Concave Lens Using a Convex Lens
- [ ] `S4-13` `phy-12-prism-deviation` — Glass Prism: Angle of Minimum Deviation (i-delta Graph) & Refractive Index
- [ ] `S4-14` `phy-12-travelling-microscope-ri` — Refractive Index of a Glass Slab Using a Travelling Microscope
- [ ] `S4-15` `phy-12-single-slit-diffraction` — Wave Optics Activity: Single-Slit Diffraction Intensity Pattern

### Wave 4 — Chemistry (10 Labs)
- [ ] `S4-16` `chem-09-true-colloid-suspension` — Distinguishing True Solution, Colloid & Suspension (Tyndall Effect)
- [ ] `S4-17` `chem-10-ph-universal-indicator` — pH of Acids, Bases & Salts Using pH Paper & Universal Indicator
- [ ] `S4-18` `chem-10-chemical-reactions-types` — Types of Chemical Reactions & Metal Reactivity Series
- [ ] `S4-19` `chem-11-acid-base-titration` — Volumetric Analysis: Strength of NaOH vs Standard Oxalic Acid / HCl vs Na₂CO₃
- [ ] `S4-20` `chem-11-chemical-equilibrium` — Le Chatelier's Principle: Shift in [Fe(SCN)]²⁺ & [Co(H₂O)₆]²⁺ Equilibria
- [ ] `S4-21` `chem-12-kinetics-thiosulphate` — Chemical Kinetics: Effect of Concentration & Temperature on Na₂S₂O₃ + HCl
- [ ] `S4-22` `chem-12-enthalpy-dissolution` — Thermochemistry: Enthalpy of Dissolution (CuSO₄/KNO₃) & Neutralization
- [ ] `S4-23` `chem-12-salt-analysis` — Systematic Qualitative Salt Analysis (1 Cation + 1 Anion Wet/Dry Tests)
- [ ] `S4-24` `chem-12-organic-functional-groups` — Tests for Functional Groups in Organic Compounds
- [ ] `S4-25` `chem-12-paper-chromatography` — Paper Chromatography: Separation of Pigments & Rf Calculation

### Wave 5 — Biology (8 Labs)
- [ ] `S4-26` `bio-09-onion-cheek-cells` — Temporary Mounts: Plant (Onion Peel) vs Animal (Human Cheek) Cells
- [ ] `S4-27` `bio-10-stomata-mount` — Temporary Mount of Leaf Peel to Observe Stomata & Guard Cells
- [ ] `S4-28` `bio-10-respiration-co2` — Experimental Proof that CO₂ is Released During Respiration
- [ ] `S4-29` `bio-11-potato-osmometer` — Study of Osmosis by Potato Osmometer & Plasmolysis in Rhoeo Peel
- [ ] `S4-30` `bio-11-biomolecules-food-test` — Biochemical Tests for Starch, Reducing Sugars, Proteins & Fats
- [ ] `S4-31` `bio-12-pollen-germination` — Study of Pollen Germination on a Slide (Sucrose & Boric Acid Medium)
- [ ] `S4-32` `bio-12-dna-isolation` — Isolation of DNA from Plant Material (Spinach/Pea/Papaya)
- [ ] `S4-33` `bio-12-mendelian-pedigree` — Mendelian Inheritance Ratios & Human Pedigree Analysis Simulator

### Release Audit
- [ ] `S4-34` Full-repo release gate: 47/47 labs pass `npm --prefix qa run verify` + `check:vision`, WCAG AA contrast & keyboard navigation audit, Lighthouse check, and airplane-mode PWA reload test.
