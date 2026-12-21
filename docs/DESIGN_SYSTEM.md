# DESIGN_SYSTEM.md — OpenSchool-online Visual & Instrument Craft Standard

> **Aesthetic Identity:** *Tactile Lab Bench* — matte dark slate workspaces paired with warm off-white precision instrument faces, brushed metallic bezels, surgical copper/amber/teal accents, and crisp monospace telemetry.
> **Enforcement:** Every `view.js` and `/instruments/*` module is graded against this specification by `qa/vision_critic.py`. Any violation of color tokens, HiDPI scaling, or label clearance is an automatic visual QA failure.

---

## 1. Color System (`core/tokens.css`)

All UI chrome, SVG instruments, and Canvas 2D scenes MUST derive colors from these exact CSS custom properties (or read them via `getComputedStyle(document.documentElement)` inside Canvas renderers). Never hardcode random neon hex values.

```css
:root {
  /* === Surfaces (Matte Dark Slate Workspace) === */
  --bg-app:            #0B0F14;   /* Outer page background */
  --bg-bench:          #111720;   /* Primary 2D lab bench canvas/SVG surface */
  --bg-panel:          #161E29;   /* Docked control drawer & cards */
  --bg-panel-elevated: #1D2735;   /* Hover states, active tabs, tooltips */
  --border-subtle:     #263244;   /* Panel dividers & subtle frames */
  --border-strong:     #3B4C66;   /* Interactive borders & focus rings */

  /* === Tactile Instrument Surfaces (High-Contrast Physical Apparatus) === */
  --inst-face:         #F4F1EA;   /* Warm off-white analog meter & scale face */
  --inst-face-dim:     #E5E0D5;   /* Secondary scale background / recessed dial */
  --inst-ink:          #1A1E24;   /* Crisp scale graduations & dial numerals */
  --inst-bezel:        #2C3542;   /* Brushed dark aluminum meter housing */
  --inst-bezel-light:  #4A586E;   /* Metallic specular edge highlight */
  --inst-wood:         #6E4F3A;   /* Meter bridge / optical bench wooden base */
  --inst-brass:        #C99A45;   /* Binding posts, terminals, vernier accents */
  --inst-copper:       #D47448;   /* Resistance wire, positive leads, coils */
  --inst-glass-stroke: rgba(210, 232, 255, 0.55); /* Glassware outer contour */
  --inst-glass-fill:   rgba(190, 224, 255, 0.08); /* Subtle glass translucency */

  /* === Typography === */
  --text-primary:      #F0F4F8;   /* Primary headings & body copy */
  --text-secondary:    #9FB0C7;   /* Labels, units, captions */
  --text-muted:        #6B7E99;   /* Disabled states, placeholders */

  /* === Functional & Scientific Accents === */
  --accent-primary:    #2DD4BF;   /* Primary action, active focus, teal highlight */
  --accent-amber:      #F59E0B;   /* Warning, caution, active selection, light ray */
  --accent-positive:   #EF4444;   /* Positive (+) electrical terminal, red lead */
  --accent-negative:   #3B82F6;   /* Negative (-) electrical terminal, black/blue lead */
  --accent-success:    #22C55E;   /* Null point achieved, verified reading, pass */
  --accent-fault:      #F43F5E;   /* Blown fuse, overload, short circuit, error */

  /* === Typography Families (Zero External CDN — Local System Stacks) === */
  --font-sans: system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  --font-mono: ui-monospace, "SFMono-Regular", "JetBrains Mono", Consolas, "Liberation Mono", monospace;

  /* === Spacing & Radii === */
  --space-1: 4px;
  --space-2: 8px;
  --space-3: 12px;
  --space-4: 16px;
  --space-5: 24px;
  --space-6: 32px;
  --radius-sm: 4px;
  --radius-md: 8px;
  --radius-lg: 12px;
}
```

### Print Theme Override (`@media print` in `core/pdf_record.js`)
When exporting the **CBSE Practical Record PDF**, all dark surfaces invert cleanly to ink-on-paper (`#FFFFFF` background, `#111111` text, `#CCCCCC` table borders) so students never waste toner printing dark backgrounds.

---

## 2. Typography & Readout Hierarchy

| Element | Font Family | Size | Weight | Rules |
| :--- | :--- | :--- | :--- | :--- |
| **Lab Title** | `--font-sans` | `20px` (mobile `17px`) | `600` | Single line with ellipsis if needed |
| **Section / Card Heading** | `--font-sans` | `15px` | `600` | High contrast (`--text-primary`) |
| **Body & Primer Copy** | `--font-sans` | `14px` | `400` | Line height `1.55`, max measure `65ch` |
| **Control Labels** | `--font-sans` | `12px` | `500` | Uppercase tracking `0.04em`, `--text-secondary` |
| **Live Telemetry / Digital Readouts** | `--font-mono` | `14px–18px` | `600` | `font-variant-numeric: tabular-nums` (prevents jitter) |
| **SVG Instrument Scale Numerals** | `--font-mono` | `10px–12px` | `500` | Always `--inst-ink` on `--inst-face` |

---

## 3. Pure 2D SVG vs. HTML5 Canvas Division of Labor

Every lab bench (`view.js`) may layer an **HTML5 Canvas** beneath an interactive **SVG overlay** inside a shared positioned container, using each technology strictly where it excels:

| Visual Layer | Technology | Examples |
| :--- | :--- | :--- |
| **Precision Apparatus & Scales** | **SVG** | Analog meter faces, graduated rulers, vernier/screw-gauge scales, circuit wires, binding posts, optical benches, ray arrows, interactive drag handles |
| **Continuous Physics / Chemistry / Bio** | **HTML5 Canvas (2D)** | Burette liquid column & concave meniscus, conical flask swirling color diffusion, Bunsen flame spectra, wave interference fringes, compound microscope focus blur & cellular histology |
| **Magnifier / Precision Loupe** | **SVG or Canvas** | Circular `110px` diameter zoom inset (`3×–5×` magnification) with crosshair hairline for reading meniscus, vernier coincidence, or galvanometer zero |

---

## 4. Mandatory HiDPI Canvas 2D Rules (`core/canvas_utils.js`)

Blurry canvas rendering is an automatic visual QA failure. Every Canvas renderer MUST use `core/canvas_utils.js`:

1. **Backing Store Scaling:** Always size `canvas.width = Math.round(cssWidth * dpr)` and `canvas.height = Math.round(cssHeight * dpr)` where `dpr = Math.min(window.devicePixelRatio || 1, 2)`.
2. **Coordinate Transform:** Apply `ctx.setTransform(dpr, 0, 0, dpr, 0, 0)` at the start of every frame so all drawing logic operates in logical CSS pixels.
3. **Crisp 1px Lines:** Offset orthogonal 1px hairlines by `+0.5` CSS pixels so strokes snap cleanly to physical pixels.
4. **Idle Frame Gating:** Only run `requestAnimationFrame` when an animation is active (pouring liquid, damped needle settling, oscillating pendulum). Stop the loop once settled to keep CPU usage at `0%`.

---

## 5. SVG Instrument Geometry & Tactile Craft Standards

Instruments in `/instruments/` must look like real, calibrated laboratory hardware—not flat wireframe rectangles:

1. **Layered Depth (Without Heavy Shadows):**
   * Use a 3-layer stack: outer dark housing (`--inst-bezel`) $\rightarrow$ subtle `1px` top-left highlight (`--inst-bezel-light`) $\rightarrow$ recessed warm scale face (`--inst-face`).
2. **Graduated Scale Precision:**
   * Major ticks: `1.5px` stroke, `10px` length, labeled with tabular monospace numerals.
   * Half-major ticks (5th division): `1.2px` stroke, `7px` length.
   * Minor ticks: `0.8px` stroke, `4.5px` length.
3. **Analog Needles & Damping:**
   * Needles taper from a brass pivot cap (`4px` radius) to a razor tip (`0.8px`) in `--accent-fault` or `--inst-ink`.
   * Include a subtle anti-parallax mirror arc on precision galvanometers/ammeters.
4. **Electrical Wires (`instruments/electrical/WireRouter.js`):**
   * Render connecting leads as smooth cubic Bézier curves (`<path d="M... C...">`) with slight natural gravity sag—never rigid overlapping straight lines.
   * Color code: Red (`--accent-positive`) for positive leads, Blue/Slate (`--accent-negative`) for negative/return leads, Copper (`--inst-copper`) for bare resistance wire.
5. **Glassware & Meniscus (`instruments/chemistry/`):**
   * Render glass walls with subtle vertical specular highlight strips (`rgba(255,255,255,0.18)`).
   * Aqueous colorless solutions MUST draw a **concave meniscus**; deeply colored solutions ($\text{KMnO}_4$) MUST draw an opaque meniscus read at the **upper edge**.
6. **Optical Rays (`instruments/optics/`):**
   * Real rays: solid `1.8px` lines with centered directional arrowheads.
   * Virtual rays / extensions: dashed (`stroke-dasharray="5 4"`), `1.4px`, `0.75` opacity.
   * Principal axis: thin dash-dot centerline (`stroke-dasharray="8 4 2 4"`).

---

## 6. Zero Label Collision & Layout Clearance Rules

Overlapping or clipped text is the #1 defect in AI-generated graphics and triggers an automatic Vision Critic rejection:

1. **Reserved Bounding Boxes:** Every instrument component declares its outer bounding box (`{ x, y, w, h }`). Labels must sit outside active interactive zones with at least `8px` padding.
2. **Leader Lines for Dense Apparatus:** When labeling small parts (e.g., jockey, binding post, objective lens), place the label in a clear margin and connect it with a thin `1px` `--border-strong` elbow leader line ending in a `2.5px` dot.
3. **Responsive Bench ViewBox:**
   * Primary SVG benches MUST use a fixed logical `viewBox="0 0 960 560"` with `preserveAspectRatio="xMidYMid meet"` so relative geometry never distorts across desktop (`1440px`) and mobile (`390px`).
4. **Control Drawer Hygiene:**
   * Group controls into at most **3 logical sections**: *Apparatus Setup*, *Live Controls*, and *Telemetry & Actions*.
   * Every slider MUST display its current numeric value and SI unit inline in `--font-mono`.
   * Primary action button (**Log Reading**) uses `--accent-primary` with dark `#0B0F14` text; **Reset Fault** uses `--accent-fault`.

---

## 7. Procedural Web Audio Foley (`core/audio.js`)

Sound is optional (muted/unmuted via header toggle, persisted in IndexedDB) and synthesized 100% offline via Web Audio API (`AudioContext`) with zero external `.mp3`/`.wav` files:

* `click`: Short `12ms` filtered noise burst (rheostat step, switch toggle, plug key).
* `log`: Warm dual-tone confirmation chime (`523Hz` $\rightarrow$ `659Hz`, `90ms`).
* `drop`: Soft sine pitch-drop (`800Hz` $\rightarrow$ `380Hz`, `35ms`) for burette drops.
* `fault`: Low `180Hz` sawtooth buzz (`220ms`, low gain `0.12`) for blown fuse / overload.

---

## 8. Vision Critic Visual QA Checklist (`qa/vision_critic.py`)

Agent A3 must self-verify every lab against these five axes before marking `view.js` complete:

1. **Visual Craft & Realism ($\ge 8/10$):** Tactile bezels, warm scale faces, smooth Bézier wires, realistic glassware/meniscus; zero crude default boxes.
2. **Typography & Label Clearance ($\ge 8/10$):** Zero overlapping text, zero clipped SVG labels, readable tabular numbers.
3. **Scientific Visual Accuracy ($\ge 8/10$):** Correct ray arrowheads, meniscus curvature, polarity colors, and realistic indicator/stain colors.
4. **Hierarchy & Usability ($\ge 8/10$):** Bench is the unmistakable focal point; primary controls and **Log Reading** button are immediately obvious.
5. **Responsive Integrity ($\ge 8/10$):** Clean stacking at `390×844` mobile portrait with zero horizontal scrollbar or cramped buttons.