import { mountShell } from "../core/shell.js";
import { addObservation, getObservations } from "../core/store.js";
import { mountGrapher } from "../core/grapher.js";
import {
  mountAnalogAmmeter, mountAnalogVoltmeter, mountCenterZeroGalvanometer,
  mountSlidingRheostat, mountResistanceBox, mountWireRouter, mountMeterBridge,
  mountBatteryEliminator, mountPlugKey, mountDiodeTestRig, mountACSonometer
} from "./electrical/instruments.js";
import {
  mountOpticalBench, mountRayTracer2D, mountConvexLens, mountConcaveLens,
  mountConcaveMirror, mountConvexMirror, mountGlassPrism, mountGlassSlab,
  mountOpticalPin, mountScreen, mountSlitDiffractionRig
} from "./optics/instruments.js";
import {
  mountVernierCaliper, mountScrewGauge, mountSpherometer, mountSimplePendulum,
  mountDigitalStopwatch, mountHelicalSpring, mountCapillaryTubeRig,
  mountStokesViscosityTube, mountResonanceTube, mountFrictionBlockRamp,
  mountSpringBalance, mountArchimedesRig, mountSoundReflectionRig,
  mountTravellingMicroscope
} from "./mechanics/instruments.js";
import {
  mountGraduatedBurette, mountConicalFlask, mountVolumetricPipette,
  mountBunsenBurner, mountTestTubeRack, mountDropperBottle,
  mountpHStripComparator, mountDigitalBalance, mountThermometerCalorimeter,
  mountChromatographyJar, mountBeakerCrossRig
} from "./chemistry/instruments.js";
import {
  mountCompoundMicroscope, mountSlidePrepTray, mountPotatoOsmometer,
  mountGanongPotometer, mountRespirometer, mountPetriDish,
  mountTestTubeBioAssay, mountPunnettSimCanvas
} from "./biology/instruments.js";

const definitions = [
  {
    id: "analog-ammeter", group: "Physics · Electrical", name: "Analog Ammeter", mount: mountAnalogAmmeter,
    initial: { range: 2, value: 1.2 },
    controls: [
      { key: "range", label: "Full-scale range", min: 0.5, max: 5, step: 0.5, unit: "A" },
      { key: "value", label: "Current", min: 0, max: 6, step: 0.05, unit: "A" }
    ],
    note: "Needle pegging beyond the selected range is shown in fault red."
  },
  {
    id: "analog-voltmeter", group: "Physics · Electrical", name: "Analog Voltmeter", mount: mountAnalogVoltmeter,
    initial: { range: 10, value: 6.4 },
    controls: [
      { key: "range", label: "Full-scale range", min: 5, max: 50, step: 5, unit: "V" },
      { key: "value", label: "Potential difference", min: 0, max: 55, step: 0.1, unit: "V" }
    ],
    note: "The mirror arc and brass pivot reinforce the analog instrument face."
  },
  {
    id: "center-zero-galvanometer", group: "Physics · Electrical", name: "Centre-zero Galvanometer", mount: mountCenterZeroGalvanometer,
    initial: { range: 10, value: 0 },
    controls: [
      { key: "range", label: "Deflection range", min: 5, max: 20, step: 1, unit: "div" },
      { key: "value", label: "Deflection", min: -20, max: 20, step: 0.1, unit: "div" }
    ],
    note: "Zero is centred; negative and positive deflections use the same calibrated arc."
  },
  {
    id: "sliding-rheostat", group: "Physics · Electrical", name: "Sliding Rheostat", mount: mountSlidingRheostat,
    initial: { resistance: 12, maxResistance: 20 },
    controls: [{ key: "resistance", label: "Included resistance", min: 0, max: 20, step: 0.1, unit: "Ω" }],
    note: "The sliding contact moves along a porcelain core and copper resistance wire."
  },
  {
    id: "resistance-box", group: "Physics · Electrical", name: "Decade Resistance Box", mount: mountResistanceBox,
    initial: { hundreds: 0, tens: 1, units: 2, tenths: 5 },
    controls: [
      { key: "hundreds", label: "100 Ω dial", min: 0, max: 9, step: 1 },
      { key: "tens", label: "10 Ω dial", min: 0, max: 9, step: 1 },
      { key: "units", label: "1 Ω dial", min: 0, max: 9, step: 1 },
      { key: "tenths", label: "0.1 Ω dial", min: 0, max: 9, step: 1 }
    ],
    note: "Four decade dials produce a total resistance from 0 to 999.9 Ω."
  },
  {
    id: "wire-router", group: "Physics · Electrical", name: "Wire Router", mount: mountWireRouter,
    initial: { sag: 35, polarity: true },
    controls: [
      { key: "sag", label: "Lead sag", min: 0, max: 70, step: 1, unit: "px" },
      { key: "polarity", label: "Positive lead orientation", type: "checkbox" }
    ],
    note: "Smooth Bézier leads preserve natural gravity sag and terminal polarity colours."
  },
  {
    id: "meter-bridge", group: "Physics · Electrical", name: "Meter Bridge", mount: mountMeterBridge,
    initial: { knownResistance: 10, unknownResistance: 15, balanceLength: 40 },
    controls: [
      { key: "knownResistance", label: "Known resistance R", min: 1, max: 20, step: 0.5, unit: "Ω" },
      { key: "unknownResistance", label: "Unknown resistance X", min: 1, max: 30, step: 0.5, unit: "Ω" },
      { key: "balanceLength", label: "Jockey position l", min: 0, max: 100, step: 0.1, unit: "cm" }
    ],
    note: "X = R(100 − l)/l; the null estimate updates with the known and unknown gaps."
  },
  {
    id: "battery-eliminator", group: "Physics · Electrical", name: "Battery Eliminator", mount: mountBatteryEliminator,
    initial: { voltage: 2, on: true, reversed: false },
    controls: [
      { key: "voltage", label: "Regulated output", min: 0.5, max: 12, step: 0.5, unit: "V" },
      { key: "on", label: "Output on", type: "checkbox" },
      { key: "reversed", label: "Reverse polarity", type: "checkbox" }
    ],
    note: "Regulated 2 V / 1 A DC supply with red and black terminals; reversed polarity flips the binding posts."
  },
  {
    id: "plug-key", group: "Physics · Electrical", name: "Plug Key", mount: mountPlugKey,
    initial: { closed: true },
    controls: [{ key: "closed", label: "Plug inserted (closed)", type: "checkbox" }],
    note: "One-way tapping key; lifting the plug breaks the circuit completely."
  },
  {
    id: "diode-test-rig", group: "Physics · Electrical", name: "P–N Junction Diode Test Rig", mount: mountDiodeTestRig,
    initial: { biasMode: "forward", voltageV: 0.72, kneeVoltageV: 0.7 },
    controls: [
      { key: "biasMode", label: "Bias mode", type: "select", options: [["forward", "Forward bias"], ["reverse", "Reverse bias"]] },
      { key: "voltageV", label: "Applied voltage", min: 0, max: 1.5, step: 0.02, unit: "V" }
    ],
    note: "Plots live I–V characteristics with depletion-layer width and breakdown knee."
  },
  {
    id: "ac-sonometer", group: "Physics · Electrical", name: "AC Sonometer", mount: mountACSonometer,
    initial: { frequencyHz: 50, bridgeDistanceCm: 47.4, tensionN: 18, linearMassKgM: 0.002, magnetPresent: true },
    controls: [
      { key: "frequencyHz", label: "AC frequency", min: 30, max: 100, step: 1, unit: "Hz" },
      { key: "bridgeDistanceCm", label: "Bridge distance l", min: 10, max: 85, step: 0.5, unit: "cm" },
      { key: "tensionN", label: "Tension T", min: 5, max: 40, step: 1, unit: "N" },
      { key: "magnetPresent", label: "Horseshoe magnet present", type: "checkbox" }
    ],
    note: "Resonates at 2f with HiDPI Canvas standing wave and flying paper rider."
  },
  {
    id: "optical-bench", group: "Physics · Optics", name: "Optical Bench & Convex Lens", mount: mountOpticalBench,
    initial: { objectDistance: 30, focalLength: 15 },
    controls: [
      { key: "objectDistance", label: "Object distance |u|", min: 5, max: 45, step: 0.5, unit: "cm" },
      { key: "focalLength", label: "Focal length f", min: 5, max: 30, step: 0.5, unit: "cm" }
    ],
    note: "Light travels left to right; u is negative and the lens equation is 1/v − 1/u = 1/f."
  },
  {
    id: "ray-tracer", group: "Physics · Optics", name: "Ray Tracer 2D", mount: mountRayTracer2D,
    initial: { angle: 35, refractiveIndex: 1.5 },
    controls: [
      { key: "angle", label: "Angle of incidence i", min: 0, max: 89, step: 1, unit: "°" },
      { key: "refractiveIndex", label: "Refractive index n₂", min: 1, max: 3, step: 0.01 }
    ],
    note: "Snell’s law determines the refracted ray; the normal is dash-dot."
  },
  {
    id: "convex-lens", group: "Physics · Optics", name: "Convex Lens", mount: mountConvexLens,
    initial: { focalLength: 15, objectDistance: 30, objectHeight: 4, showRays: true, showFocalMarkers: true },
    controls: [
      { key: "focalLength", label: "Focal length f", min: 5, max: 30, step: 0.5, unit: "cm" },
      { key: "objectDistance", label: "Object distance |u|", min: 5, max: 50, step: 0.5, unit: "cm" },
      { key: "showRays", label: "Show principal rays", type: "checkbox" }
    ],
    note: "Three principal rays follow New Cartesian sign convention (1/v − 1/u = 1/f)."
  },
  {
    id: "concave-lens", group: "Physics · Optics", name: "Concave Lens", mount: mountConcaveLens,
    initial: { focalLength: -15, objectDistance: 30, objectHeight: 4, showRays: true },
    controls: [
      { key: "focalLength", label: "Focal length f", min: -30, max: -5, step: 0.5, unit: "cm" },
      { key: "objectDistance", label: "Object distance |u|", min: 5, max: 50, step: 0.5, unit: "cm" }
    ],
    note: "Always forms a virtual, erect, diminished image on the object side."
  },
  {
    id: "concave-mirror", group: "Physics · Optics", name: "Concave Mirror", mount: mountConcaveMirror,
    initial: { focalLength: -15, objectDistance: 30, objectHeight: 4, showRays: true },
    controls: [
      { key: "focalLength", label: "Focal length f", min: -30, max: -5, step: 0.5, unit: "cm" },
      { key: "objectDistance", label: "Object distance |u|", min: 5, max: 50, step: 0.5, unit: "cm" }
    ],
    note: "Mirror formula 1/v + 1/u = 1/f with solid real and dashed virtual rays."
  },
  {
    id: "convex-mirror", group: "Physics · Optics", name: "Convex Mirror", mount: mountConvexMirror,
    initial: { focalLength: 15, objectDistance: 30, objectHeight: 4, showRays: true },
    controls: [
      { key: "focalLength", label: "Focal length f", min: 5, max: 30, step: 0.5, unit: "cm" },
      { key: "objectDistance", label: "Object distance |u|", min: 5, max: 50, step: 0.5, unit: "cm" }
    ],
    note: "Diverging mirror forming a virtual, erect, diminished image behind the pole."
  },
  {
    id: "glass-prism", group: "Physics · Optics", name: "Glass Prism", mount: mountGlassPrism,
    initial: { prismAngleDeg: 60, refractiveIndex: 1.5, angleIncidenceDeg: 45, dispersion: true },
    controls: [
      { key: "angleIncidenceDeg", label: "Angle of incidence i", min: 15, max: 80, step: 1, unit: "°" },
      { key: "refractiveIndex", label: "Refractive index n", min: 1.3, max: 1.8, step: 0.01 },
      { key: "dispersion", label: "White-light dispersion", type: "checkbox" }
    ],
    note: "Models Snell refraction, minimum deviation, TIR, and ROYGBV dispersion."
  },
  {
    id: "glass-slab", group: "Physics · Optics", name: "Glass Slab", mount: mountGlassSlab,
    initial: { thicknessCm: 6, refractiveIndex: 1.5, angleIncidenceDeg: 40 },
    controls: [
      { key: "thicknessCm", label: "Slab thickness t", min: 2, max: 12, step: 0.5, unit: "cm" },
      { key: "angleIncidenceDeg", label: "Angle of incidence i", min: 0, max: 80, step: 1, unit: "°" },
      { key: "refractiveIndex", label: "Refractive index n", min: 1.2, max: 2.0, step: 0.01 }
    ],
    note: "Emergent ray stays parallel to the incident ray with lateral shift d."
  },
  {
    id: "optical-pin", group: "Physics · Optics", name: "Optical Pin", mount: mountOpticalPin,
    initial: { positionCm: -25, heightCm: 8, isImagePin: false, parallaxOffsetPx: 0 },
    controls: [
      { key: "positionCm", label: "Position", min: -45, max: 45, step: 0.5, unit: "cm" },
      { key: "parallaxOffsetPx", label: "Parallax error", min: -30, max: 30, step: 1, unit: "px" },
      { key: "isImagePin", label: "Image-finding pin", type: "checkbox" }
    ],
    note: "Parallax indicator aligns tip-to-tip with the aerial image pin."
  },
  {
    id: "optical-screen", group: "Physics · Optics", name: "Optical Screen", mount: mountScreen,
    initial: { positionCm: 30, focusSharpness: 0.9, imageHeightCm: 4, inverted: true, brightness: 0.9 },
    controls: [
      { key: "positionCm", label: "Screen position", min: 5, max: 60, step: 0.5, unit: "cm" },
      { key: "focusSharpness", label: "Focus sharpness", min: 0, max: 1, step: 0.05 },
      { key: "inverted", label: "Inverted real image", type: "checkbox" }
    ],
    note: "Matte white screen showing real-image blur and inversion at the focal plane."
  },
  {
    id: "slit-diffraction-rig", group: "Physics · Optics", name: "Single-Slit Diffraction Rig", mount: mountSlitDiffractionRig,
    initial: { slitWidthMm: 0.2, wavelengthNm: 633, screenDistanceM: 1.0 },
    controls: [
      { key: "slitWidthMm", label: "Slit width a", min: 0.05, max: 0.6, step: 0.01, unit: "mm" },
      { key: "wavelengthNm", label: "Wavelength λ", min: 400, max: 700, step: 1, unit: "nm" },
      { key: "screenDistanceM", label: "Screen distance D", min: 0.4, max: 2.0, step: 0.1, unit: "m" }
    ],
    note: "HiDPI Canvas single-slit fringe band and (sin β / β)² intensity envelope."
  },
  {
    id: "vernier-caliper", group: "Physics · Mechanics", name: "Vernier Caliper", mount: mountVernierCaliper,
    initial: { mainScale: 4.2, vernierDivision: 18, zeroError: 0 },
    controls: [
      { key: "mainScale", label: "Main scale reading", min: 0, max: 10, step: 0.1, unit: "cm" },
      { key: "vernierDivision", label: "Vernier coincidence", min: 0, max: 49, step: 1 },
      { key: "zeroError", label: "Signed zero error", min: -0.1, max: 0.1, step: 0.01, unit: "cm" }
    ],
    note: "50 VSD span 49 MSD; LC = 1 MSD − 1 VSD = 0.002 cm; corrected TR = observed − signed ZE."
  },
  {
    id: "screw-gauge", group: "Physics · Mechanics", name: "Screw Gauge", mount: mountScrewGauge,
    initial: { pitchReading: 10, circularDivision: 32, zeroError: 0 },
    controls: [
      { key: "pitchReading", label: "0.5 mm pitch divisions", min: 0, max: 20, step: 1, unit: "divisions" },
      { key: "circularDivision", label: "Circular scale division", min: 0, max: 49, step: 1 },
      { key: "zeroError", label: "Signed zero error", min: -0.01, max: 0.01, step: 0.001, unit: "mm" }
    ],
    note: "LC = pitch / circular divisions = 0.5 mm / 50 = 0.01 mm."
  },
  {
    id: "spherometer", group: "Physics · Mechanics", name: "Spherometer", mount: mountSpherometer,
    initial: { legSpacing: 50, height: 5, unevenBase: false },
    controls: [
      { key: "legSpacing", label: "Leg spacing", min: 20, max: 80, step: 1, unit: "mm" },
      { key: "height", label: "Sagitta", min: 0.1, max: 10, step: 0.1, unit: "mm" },
      { key: "unevenBase", label: "Uneven base", type: "checkbox" }
    ],
    note: "R = l^2/(6h) + h/2; level the base before reading h."
  },
  {
    id: "simple-pendulum", group: "Physics · Mechanics", name: "Simple Pendulum", mount: mountSimplePendulum,
    initial: { lengthCm: 80, amplitudeDeg: 10, conical: false, bobRadiusCm: 1.2 },
    controls: [
      { key: "lengthCm", label: "Effective length", min: 20, max: 120, step: 1, unit: "cm" },
      { key: "amplitudeDeg", label: "Amplitude", min: -30, max: 30, step: 1, unit: "°" },
      { key: "bobRadiusCm", label: "Bob radius", min: 0.5, max: 3, step: 0.1, unit: "cm" },
      { key: "conical", label: "Conical swing fault", type: "checkbox" }
    ],
    note: "The string and bob move with amplitude; effective length is measured to the bob centre."
  },
  {
    id: "digital-stopwatch", group: "Physics · Mechanics", name: "Digital Stopwatch", mount: mountDigitalStopwatch,
    initial: { timeS: 36, running: false },
    controls: [
      { key: "timeS", label: "Elapsed time", min: 0, max: 120, step: 0.01, unit: "s" },
      { key: "running", label: "Running", type: "checkbox" }
    ],
    note: "Displays elapsed time to 0.01 s; start and stop controls are shown separately from the reading."
  },
  {
    id: "helical-spring", group: "Physics · Mechanics", name: "Helical Spring Rig", mount: mountHelicalSpring,
    initial: { loadN: 2, extensionCm: 4, elasticLimitN: 8, exceeded: false },
    controls: [
      { key: "loadN", label: "Applied load", min: 0, max: 20, step: 0.1, unit: "N" },
      { key: "extensionCm", label: "Extension", min: 0, max: 30, step: 0.1, unit: "cm" },
      { key: "elasticLimitN", label: "Elastic limit", min: 5, max: 10, step: 0.5, unit: "N" },
      { key: "exceeded", label: "Permanent-set fault", type: "checkbox" }
    ],
    note: "Coil spacing follows extension; exceeding the elastic limit produces a visible warning."
  },
  {
    id: "capillary-tube", group: "Physics · Mechanics", name: "Capillary Tube Rig", mount: mountCapillaryTubeRig,
    initial: { radiusMm: 1, riseCm: 5, contactAngleDeg: 0, greasy: false, airBubble: false },
    controls: [
      { key: "radiusMm", label: "Tube radius", min: 0.2, max: 3, step: 0.1, unit: "mm" },
      { key: "riseCm", label: "Capillary rise", min: 0, max: 15, step: 0.1, unit: "cm" },
      { key: "contactAngleDeg", label: "Contact angle", min: 0, max: 40, step: 1, unit: "°" },
      { key: "greasy", label: "Greasy tube", type: "checkbox" },
      { key: "airBubble", label: "Trapped air bubble", type: "checkbox" }
    ],
    note: "Water in clean glass has a concave meniscus; grease and trapped bubbles remain visible faults."
  },
  {
    id: "stokes-viscosity-tube", group: "Physics · Mechanics", name: "Stokes Viscosity Tube", mount: mountStokesViscosityTube,
    initial: { ballRadiusMm: 2, terminalVelocityCmS: 5, wallEffect: false, tooEarly: false },
    controls: [
      { key: "ballRadiusMm", label: "Ball radius", min: 0.5, max: 5, step: 0.1, unit: "mm" },
      { key: "terminalVelocityCmS", label: "Terminal velocity", min: 0.1, max: 20, step: 0.1, unit: "cm/s" },
      { key: "wallEffect", label: "Near-wall fall", type: "checkbox" },
      { key: "tooEarly", label: "Before terminal velocity", type: "checkbox" }
    ],
    note: "A spherical ball falls through a tall liquid column; wall proximity and premature timing are visible."
  },
  {
    id: "resonance-tube", group: "Physics · Mechanics", name: "Resonance Tube", mount: mountResonanceTube,
    initial: { frequencyHz: 512, l1Cm: 16, l2Cm: 50 },
    controls: [
      { key: "frequencyHz", label: "Tuning-fork frequency", min: 100, max: 1000, step: 1, unit: "Hz" },
      { key: "l1Cm", label: "First resonance length", min: 1, max: 80, step: 0.1, unit: "cm" },
      { key: "l2Cm", label: "Second resonance length", min: 1, max: 120, step: 0.1, unit: "cm" }
    ],
    note: "Two air-column lengths are marked from the tube mouth; the speed uses their separation."
  },
  {
    id: "friction-block-ramp", group: "Physics · Mechanics", name: "Friction Block and Ramp", mount: mountFrictionBlockRamp,
    initial: { massKg: 2, angleDeg: 30, appliedForceN: 5, coefficient: 0.4 },
    controls: [
      { key: "massKg", label: "Block mass", min: 0.5, max: 10, step: 0.1, unit: "kg" },
      { key: "angleDeg", label: "Incline angle", min: 0, max: 60, step: 1, unit: "°" },
      { key: "appliedForceN", label: "Applied force", min: 0, max: 50, step: 0.5, unit: "N" },
      { key: "coefficient", label: "Static friction coefficient", min: 0.1, max: 1, step: 0.01 }
    ],
    note: "The block rotates with the plane and the applied force acts parallel to its surface."
  },
  {
    id: "spring-balance", group: "Physics · Mechanics", name: "Spring Balance", mount: mountSpringBalance,
    initial: { loadN: 5, rangeN: 10 },
    controls: [
      { key: "loadN", label: "Load", min: 0, max: 20, step: 0.1, unit: "N" },
      { key: "rangeN", label: "Full-scale range", min: 1, max: 20, step: 1, unit: "N" }
    ],
    note: "The extension indicator and numerical load respond to the applied force and selected range."
  },
  {
    id: "archimedes-rig", group: "Physics · Mechanics", name: "Archimedes Buoyancy Rig", mount: mountArchimedesRig,
    initial: { weightAirN: 10, weightWaterN: 6, liquidDensityKgM3: 1000, touchingBottom: false, spoutNotPrimed: false },
    controls: [
      { key: "weightAirN", label: "Weight in air", min: 0, max: 20, step: 0.1, unit: "N" },
      { key: "weightWaterN", label: "Weight in liquid", min: 0, max: 20, step: 0.1, unit: "N" },
      { key: "liquidDensityKgM3", label: "Liquid density", min: 800, max: 1300, step: 10, unit: "kg/m³" },
      { key: "touchingBottom", label: "Solid touches bottom", type: "checkbox" },
      { key: "spoutNotPrimed", label: "Overflow spout not primed", type: "checkbox" }
    ],
    note: "The suspended solid and liquid level make the buoyant-force measurement physically explicit."
  },
  {
    id: "sound-reflection-rig", group: "Physics · Acoustics", name: "Sound Reflection Rig", mount: mountSoundReflectionRig,
    initial: { angleIncidenceDeg: 45, angleReflectionDeg: 45, bafflePresent: true, directLeakage: false },
    controls: [
      { key: "angleIncidenceDeg", label: "Angle of incidence", min: 0, max: 90, step: 1, unit: "°" },
      { key: "angleReflectionDeg", label: "Angle of reflection", min: 0, max: 90, step: 1, unit: "°" },
      { key: "bafflePresent", label: "Baffle present", type: "checkbox" },
      { key: "directLeakage", label: "Direct sound leakage", type: "checkbox" }
    ],
    note: "Incident and reflected paths are measured from the normal; the baffle blocks the direct path."
  },
  {
    id: "travelling-microscope", group: "Physics · Mechanics", name: "Travelling Microscope", mount: mountTravellingMicroscope,
    initial: { magnification: 40, focus: 0 },
    controls: [
      { key: "focus", label: "Fine focus", min: -50, max: 50, step: 0.1, unit: "mm" },
      { key: "magnification", label: "Magnification", min: 10, max: 100, step: 5, unit: "×" }
    ],
    note: "Vernier-equipped vertical/horizontal microscope with 110 px optical loupe."
  },
  {
    id: "graduated-burette", group: "Chemistry · Volumetric", name: "Graduated Burette", mount: mountGraduatedBurette,
    initial: { volume: 32.45, capacity: 50, colored: false },
    controls: [
      { key: "volume", label: "Burette volume", min: 0, max: 50, step: 0.05, unit: "mL" },
      { key: "colored", label: "Deeply colored solution (KMnO₄)", type: "checkbox" }
    ],
    note: "Colorless aqueous liquid uses the lower meniscus; deeply colored liquid uses the upper edge."
  },
  {
    id: "conical-flask", group: "Chemistry · Glassware", name: "Conical Flask", mount: mountConicalFlask,
    initial: { fillLevel: 0.45, swirl: 0.4, solutionColor: "#3b82f6" },
    controls: [
      { key: "fillLevel", label: "Fill level", min: 0, max: 1, step: 0.01, unit: "fraction" },
      { key: "swirl", label: "Swirl", min: -1, max: 1, step: 0.05 }
    ],
    note: "Specular glass highlights and a curved liquid surface keep the glassware tactile."
  },
  {
    id: "volumetric-pipette", group: "Chemistry · Volumetric", name: "Volumetric Pipette", mount: mountVolumetricPipette,
    initial: { volume: 25, delivered: false },
    controls: [
      { key: "volume", label: "Nominal volume", min: 1, max: 100, step: 1, unit: "mL" },
      { key: "delivered", label: "Delivered", type: "checkbox" }
    ],
    note: "Single-mark pipettes are to deliver; free drainage is required, not blowing out."
  },
  {
    id: "bunsen-burner", group: "Chemistry · Heating", name: "Bunsen Burner", mount: mountBunsenBurner,
    initial: { flame: true, airOpening: 0.65 },
    controls: [
      { key: "flame", label: "Flame on", type: "checkbox" },
      { key: "airOpening", label: "Air opening", min: 0, max: 1, step: 0.01, unit: "fraction" }
    ],
    note: "Canvas 2D flame colour responds to the air opening; no image assets are used."
  },
  {
    id: "test-tube-rack", group: "Chemistry · Glassware", name: "Test Tube Rack", mount: mountTestTubeRack,
    initial: { tubes: 3, fillColors: ["#60a5fa", "#f59e0b", "#22c55e"] },
    controls: [{ key: "tubes", label: "Number of tubes", min: 1, max: 6, step: 1 }],
    note: "Independent glass tubes sit in a wooden rack with visible sample colours."
  },
  {
    id: "dropper-bottle", group: "Chemistry · Glassware", name: "Dropper Bottle", mount: mountDropperBottle,
    initial: { label: "DIL. H₂SO₄", fillLevel: 0.72, liquidColor: "#cfe8ff", lifted: false },
    controls: [
      { key: "fillLevel", label: "Fill level", min: 0, max: 1, step: 0.01, unit: "fraction" },
      { key: "lifted", label: "Dropper lifted", type: "checkbox" }
    ],
    note: "Reagent bottle with boro-silicate pipette and rubber teat; used for acids, stains, and indicators."
  },
  {
    id: "ph-strip-comparator", group: "Chemistry · Analysis", name: "pH Strip Comparator", mount: mountpHStripComparator,
    initial: { ph: 7, sampleLabel: "Unknown Solution" },
    controls: [{ key: "ph", label: "Solution pH", min: 0, max: 14, step: 0.1 }],
    note: "Universal indicator strip matched against the 0–14 colorimetric pH chart."
  },
  {
    id: "digital-balance", group: "Chemistry · Measurement", name: "Digital Analytical Balance", mount: mountDigitalBalance,
    initial: { massG: 12.45, tareOffsetG: 0, maxCapacityG: 500 },
    controls: [
      { key: "massG", label: "Gross mass", min: 0, max: 500, step: 0.05, unit: "g" },
      { key: "tareOffsetG", label: "Tare offset", min: 0, max: 100, step: 0.05, unit: "g" }
    ],
    note: "0.01 g readout with integrated TARE button and stainless weighing pan."
  },
  {
    id: "thermometer-calorimeter", group: "Chemistry · Thermochemistry", name: "Thermometer & Calorimeter", mount: mountThermometerCalorimeter,
    initial: { temperatureC: 34.5, initialTempC: 25.0, massG: 100, specificHeatJGC: 4.184 },
    controls: [
      { key: "temperatureC", label: "Temperature T", min: 0, max: 100, step: 0.5, unit: "°C" },
      { key: "initialTempC", label: "Initial temp T₀", min: 0, max: 60, step: 0.5, unit: "°C" }
    ],
    note: "Insulated calorimeter with mercury bulb loupe and HiDPI Canvas thermal shimmer."
  },
  {
    id: "chromatography-jar", group: "Chemistry · Separation", name: "Chromatography Jar", mount: mountChromatographyJar,
    initial: { progress: 0.78 },
    controls: [{ key: "progress", label: "Solvent front progress", min: 0, max: 1, step: 0.01 }],
    note: "Ascending paper chromatography separating plant pigments with Rf labels."
  },
  {
    id: "beaker-cross-rig", group: "Chemistry · Kinetics", name: "Beaker & Cross Kinetics Rig", mount: mountBeakerCrossRig,
    initial: { turbidity: 0.45, elapsedS: 28 },
    controls: [
      { key: "turbidity", label: "Sulfur turbidity", min: 0, max: 1, step: 0.01 },
      { key: "elapsedS", label: "Elapsed time", min: 0, max: 120, step: 1, unit: "s" }
    ],
    note: "Canvas colloidal turbidity gradually obscures the X mark underneath the flask."
  },
  {
    id: "compound-microscope", group: "Biology · Microscopy", name: "Compound Microscope", mount: mountCompoundMicroscope,
    initial: { eyepiece: 10, objective: 40, focus: 0.5, stageX: 0, stageY: 0, specimen: "onion", overstained: false, bubble: false, cracked: false },
    controls: [
      { key: "eyepiece", label: "Eyepiece magnification", min: 1, max: 20, step: 1, unit: "×" },
      { key: "objective", label: "Objective magnification", min: 1, max: 100, step: 1, unit: "×" },
      { key: "focus", label: "Fine focus", min: 0, max: 1, step: 0.001, unit: "plane" },
      { key: "stageX", label: "Stage X", min: -10, max: 10, step: 0.1, unit: "mm" },
      { key: "stageY", label: "Stage Y", min: -10, max: 10, step: 0.1, unit: "mm" },
      { key: "specimen", label: "Specimen", type: "select", options: [["onion", "Onion epidermis"], ["mitosis", "Onion root tip • mitosis"]] },
      { key: "coverslipMode", label: "Coverslip placement", type: "select", options: [["angled", "Angled at 45°"], ["dropped", "Dropped flat"]] },
      { key: "stainMinutes", label: "Acetocarmine staining time", min: 1, max: 10, step: 0.5, unit: "min" },
      { key: "slideCracked", label: "Slide cracked", type: "checkbox" }
    ],
    note: "Total magnification = eyepiece × objective; focus blur is continuous around the focal plane. Stain >6 min collapses contrast; coarse knob at 40× cracks the slide."
  },
  {
    id: "slide-prep-tray", group: "Biology · Specimens", name: "Slide Prep Tray", mount: mountSlidePrepTray,
    initial: { stain: "acetocarmine", coverslip: true, bubble: false },
    controls: [
      { key: "stain", label: "Stain", type: "select", options: [["acetocarmine", "Acetocarmine"], ["safranin", "Safranin"], ["methylene", "Methylene blue"], ["iodine", "Iodine"]] },
      { key: "coverslip", label: "Coverslip placed", type: "checkbox" },
      { key: "bubble", label: "Air bubble artifact", type: "checkbox" }
    ],
    note: "Acetocarmine for chromosomes, safranin for plant walls, methylene blue for cheek cells, iodine for starch."
  },
  {
    id: "potato-osmometer", group: "Biology · Physiology", name: "Potato Osmometer", mount: mountPotatoOsmometer,
    initial: { solutionConcentration: 0.4, time: 30 },
    controls: [
      { key: "solutionConcentration", label: "Solution concentration", min: 0, max: 2, step: 0.05, unit: "mol/L" },
      { key: "time", label: "Elapsed time", min: 0, max: 120, step: 1, unit: "min" }
    ],
    note: "Solution rise is shown against the initial level with a concave meniscus."
  },
  {
    id: "ganong-potometer", group: "Biology · Physiology", name: "Ganong Potometer", mount: mountGanongPotometer,
    initial: { lightIntensity: 0.65, humidityPct: 45, timeMin: 10 },
    controls: [
      { key: "lightIntensity", label: "Light intensity", min: 0, max: 1, step: 0.05 },
      { key: "humidityPct", label: "Humidity", min: 10, max: 95, step: 1, unit: "%" }
    ],
    note: "Animated air bubble inside a graduated capillary measures transpiration rate."
  },
  {
    id: "respirometer", group: "Biology · Physiology", name: "Respirometer (CO₂ Release)", mount: mountRespirometer,
    initial: { timeMin: 28, kohPresent: true, germinating: true },
    controls: [
      { key: "timeMin", label: "Elapsed time", min: 0, max: 60, step: 1, unit: "min" },
      { key: "kohPresent", label: "KOH pellet present", type: "checkbox" },
      { key: "germinating", label: "Germinating seeds", type: "checkbox" }
    ],
    note: "Water rises in the delivery tube as KOH absorbs CO₂ released by seeds."
  },
  {
    id: "petri-dish", group: "Biology · Specimens", name: "Petri Dish", mount: mountPetriDish,
    initial: { mode: "pollen", elapsedMin: 40, count: 9 },
    controls: [
      { key: "mode", label: "Specimen mode", type: "select", options: [["pollen", "Pollen germination"], ["colonies", "Culture colonies"]] },
      { key: "elapsedMin", label: "Incubation time", min: 0, max: 90, step: 5, unit: "min" },
      { key: "count", label: "Specimen count", min: 1, max: 16, step: 1 }
    ],
    note: "Tracks pollen tube elongation in sucrose/boric acid or bacterial colony growth."
  },
  {
    id: "test-tube-bioassay", group: "Biology · Biochemistry", name: "Biochemical Food Tests", mount: mountTestTubeBioAssay,
    initial: { starchPositive: true, sugarPositive: true, proteinPositive: false, fatPositive: true },
    controls: [
      { key: "starchPositive", label: "Starch (Iodine)", type: "checkbox" },
      { key: "sugarPositive", label: "Reducing sugar (Benedict)", type: "checkbox" },
      { key: "proteinPositive", label: "Protein (Biuret)", type: "checkbox" },
      { key: "fatPositive", label: "Fat / Lipid (Sudan III)", type: "checkbox" }
    ],
    note: "Colorimetric assays toggle positive vs. negative food-group reactions."
  },
  {
    id: "punnett-sim-canvas", group: "Biology · Genetics", name: "Punnett Square Simulator", mount: mountPunnettSimCanvas,
    initial: { mode: "dihybrid" },
    controls: [
      { key: "mode", label: "Cross mode", type: "select", options: [["dihybrid", "Dihybrid (9:3:3:1)"], ["monohybrid", "Monohybrid (3:1)"]] }
    ],
    note: "HiDPI Canvas genotype grid and phenotype distribution bar chart."
  }
];

const qaMode = new URLSearchParams(location.search).has("qa");
const featuredOrder = ["graduated-burette", "analog-ammeter", "compound-microscope"];
const featuredIds = new Set(featuredOrder);
const visibleDefinitions = qaMode
  ? definitions
      .filter((definition) => featuredIds.has(definition.id))
      .sort((a, b) => featuredOrder.indexOf(a.id) - featuredOrder.indexOf(b.id))
  : definitions;
const mounts = new Map();
const toast = document.getElementById("toast");
let toastTimer = 0;

function showToast(message, fault = false) {
  clearTimeout(toastTimer);
  toast.textContent = message;
  toast.hidden = false;
  toast.classList.toggle("fault", fault);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 2600);
}

function makeControl(definition, control, mount) {
  const wrapper = document.createElement("label");
  wrapper.className = `control${control.type === "checkbox" ? " control-check" : ""}`;
  const label = document.createElement("span");
  label.className = "control-label";
  label.textContent = control.label;
  let input;
  let output;
  if (control.type === "checkbox") {
    input = document.createElement("input");
    input.type = "checkbox";
    input.checked = Boolean(mount.getState()[control.key]);
    input.setAttribute("aria-label", control.label);
    wrapper.append(input, label);
  } else if (control.type === "select") {
    label.className = "control-label";
    input = document.createElement("select");
    input.setAttribute("aria-label", control.label);
    for (const [value, text] of control.options) {
      const option = document.createElement("option");
      option.value = value;
      option.textContent = text;
      option.selected = String(mount.getState()[control.key]) === value;
      input.append(option);
    }
    wrapper.append(label, input);
  } else {
    input = document.createElement("input");
    input.type = "range";
    input.min = control.min;
    input.max = control.max;
    input.step = control.step;
    input.value = mount.getState()[control.key];
    input.setAttribute("aria-label", control.label);
    output = document.createElement("output");
    output.textContent = `${input.value}${control.unit ? ` ${control.unit}` : ""}`;
    label.append(output);
    wrapper.append(label, input);
  }
  const update = () => {
    const value = control.type === "checkbox" ? input.checked : control.type === "select" ? input.value : Number(input.value);
    if (output) output.textContent = `${value}${control.unit ? ` ${control.unit}` : ""}`;
    mount.render({ [control.key]: value });
  };
  input.addEventListener("input", update);
  input.addEventListener("change", update);
  return wrapper;
}

function makeCard(definition) {
  const card = document.createElement("article");
  card.className = "instrument-card";
  card.id = definition.id;
  card.dataset.instrument = definition.id;
  const header = document.createElement("header");
  header.className = "instrument-card-header";
  const heading = document.createElement("div");
  const title = document.createElement("h2");
  title.textContent = definition.name;
  const group = document.createElement("p");
  group.textContent = definition.group;
  heading.append(title, group);
  const badge = document.createElement("span");
  badge.className = "kit-badge";
  badge.textContent = "KIT v2";
  header.append(heading, badge);
  const stage = document.createElement("div");
  stage.className = "instrument-stage";
  const controls = document.createElement("div");
  controls.className = "instrument-controls";
  const note = document.createElement("p");
  note.className = "instrument-note";
  note.textContent = definition.note;
  card.append(header, stage, controls, note);
  const mount = definition.mount(stage, { ...definition.initial });
  mounts.set(definition.id, mount);
  for (const control of definition.controls) controls.append(makeControl(definition, control, mount));
  return card;
}

function makeIndex() {
  const index = document.createElement("aside");
  index.className = "instrument-index";
  index.setAttribute("aria-label", "Instrument index");
  const heading = document.createElement("h2");
  heading.textContent = "Instrument index";
  index.append(heading);
  let currentGroup = "";
  for (const definition of definitions) {
    if (definition.group !== currentGroup) {
      currentGroup = definition.group;
      const group = document.createElement("div");
      group.className = "index-group";
      group.textContent = currentGroup;
      index.append(group);
    }
    const link = document.createElement("a");
    link.href = `#${definition.id}`;
    link.textContent = definition.name;
    link.addEventListener("click", () => {
      document.getElementById(definition.id)?.scrollIntoView({ block: "start" });
    });
    index.append(link);
  }
  return index;
}

function makeIntro(actions = null) {
  const intro = document.createElement("section");
  intro.className = "kit-intro";
  const copy = document.createElement("div");
  const eyebrow = document.createElement("p");
  eyebrow.className = "eyebrow";
  eyebrow.textContent = "Reusable apparatus library";
  const title = document.createElement("h2");
  title.textContent = qaMode ? "Three-subject QA bench" : "Precision you can manipulate.";
  const description = document.createElement("p");
  description.textContent = qaMode
    ? "Electrical, volumetric, and microscopy apparatus — log a reading, then open the practical record."
    : `${definitions.length} parametric instruments for the NCERT/CBSE virtual laboratory. Every scale, wire, meniscus, ray, and focal plane is rendered locally with SVG or HiDPI Canvas 2D.`;
  copy.append(eyebrow, title, description);
  if (actions) copy.append(actions);
  const stats = document.createElement("div");
  stats.className = "kit-stats";
  for (const [value, label] of [[String(definitions.length), "instruments"], ["3", "subjects"], ["0", "dependencies"]]) {
    const stat = document.createElement("div");
    const strong = document.createElement("strong");
    strong.textContent = value;
    const span = document.createElement("span");
    span.textContent = label;
    stat.append(strong, span);
    stats.append(stat);
  }
  intro.append(copy, stats);
  return intro;
}

function makeQaActions() {
  const actions = document.createElement("div");
  actions.className = "gallery-meta qa-actions";
  const log = document.createElement("button");
  log.type = "button";
  log.dataset.qa = "log-reading";
  log.className = "primary";
  log.textContent = "Log Reading";
  log.addEventListener("click", async () => {
    const reading = {
      instrument: "instrument-kit-v1",
      ammeter: mounts.get("analog-ammeter")?.getState(),
      burette: mounts.get("graduated-burette")?.getState(),
      microscope: mounts.get("compound-microscope")?.getState()
    };
    await addObservation("instrument-kit-v1", reading);
    showToast("Reading logged to the local practical record");
  });
  const record = document.createElement("button");
  record.type = "button";
  record.dataset.stage = "record";
  record.textContent = "Practical Record";
  record.addEventListener("click", async () => showRecord());
  actions.append(log, record);
  return actions;
}

async function showRecord() {
  clearTimeout(toastTimer);
  toast.hidden = true;
  const layout = document.querySelector(".gallery-layout");
  document.getElementById("qa-record")?.remove();
  if (layout) layout.hidden = true;
  const record = document.createElement("section");
  record.id = "qa-record";
  record.className = "kit-note qa-record";
  const header = document.createElement("div");
  header.className = "record-header";
  const titleWrap = document.createElement("div");
  const title = document.createElement("h2");
  title.textContent = "Practical Record · Instrument Kit v2";
  const meta = document.createElement("p");
  meta.className = "record-meta";
  titleWrap.append(title, meta);
  const back = document.createElement("button");
  back.type = "button";
  back.dataset.stage = "bench";
  back.textContent = "Back to Bench";
  back.addEventListener("click", () => {
    record.remove();
    if (layout) layout.hidden = false;
    layout?.scrollIntoView({ block: "start" });
  });
  header.append(titleWrap, back);
  const observations = await getObservations("instrument-kit-v1");
  meta.textContent = observations.trials.length
    ? `${observations.trials.length} trial${observations.trials.length === 1 ? "" : "s"} saved locally in IndexedDB`
    : "No trials saved yet";
  const table = document.createElement("div");
  table.className = "record-table-wrap";
  if (!observations.trials.length) {
    table.textContent = "No readings logged yet. Return to the bench and select Log Reading.";
  } else {
    const tableElement = document.createElement("table");
    tableElement.className = "observation-table";
    const head = document.createElement("thead");
    const headRow = document.createElement("tr");
    for (const label of ["Trial", "Ammeter current", "Burette reading", "Microscope", "Logged at"]) {
      const cell = document.createElement("th");
      cell.scope = "col";
      cell.textContent = label;
      headRow.append(cell);
    }
    head.append(headRow);
    const body = document.createElement("tbody");
    observations.trials.forEach((trial, index) => {
      const row = document.createElement("tr");
      const values = [
        String(index + 1),
        trial.ammeter?.value === undefined ? "—" : `${Number(trial.ammeter.value).toFixed(2)} A`,
        trial.burette?.volume === undefined ? "—" : `${Number(trial.burette.volume).toFixed(2)} mL`,
        trial.microscope?.totalMagnification === undefined ? "—" : `${trial.microscope.totalMagnification}× · focus ${trial.microscope.focusPercent ?? "—"}%`,
        trial.loggedAt ? new Date(trial.loggedAt).toLocaleString() : "—"
      ];
      for (const value of values) {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.append(cell);
      }
      body.append(row);
    });
    tableElement.append(head, body);
    table.replaceChildren(tableElement);
  }
  const graphHost = document.createElement("div");
  graphHost.className = "record-graph";
  const graph = mountGrapher(graphHost, { title: "Ammeter current by trial", xLabel: "Trial", yLabel: "Current", xUnit: "", yUnit: "A", xInteger: true });
  const points = observations.trials.map((trial, index) => ({
    x: index + 1,
    y: Number(trial.ammeter?.value),
    label: `T${index + 1}`
  })).filter((point) => Number.isFinite(point.y));
  graph.render(points);
  if (!points.length) {
    const empty = document.createElement("p");
    empty.className = "record-empty";
    empty.textContent = "Log an ammeter reading to plot current against trial.";
    graphHost.prepend(empty);
  }
  record.append(header, table, graphHost);
  shell.main.append(record);
  record.scrollIntoView({ block: "start" });
}

const shell = mountShell(document.getElementById("gallery"), {
  title: qaMode ? "Instrument Kit · Visual QA" : "Instrument Kit v2",
  eyebrow: "OpenSchool-online / Shared apparatus",
  stages: [{ id: "bench", label: "Instrument Bench" }, { id: "record", label: "Practical Record" }],
  activeStage: "bench",
  status: "Offline-ready · local only",
  homeHref: "../index.html"
});
// The gallery uses its own index and cards; hidden navigation must not intercept QA selectors.
shell.nav.remove();
const layout = document.createElement("div");
layout.className = "gallery-layout";
if (!qaMode) layout.append(makeIndex());
const content = document.createElement("div");
content.className = "gallery-content";
const qaActions = qaMode ? makeQaActions() : null;
content.append(makeIntro(qaActions));
if (qaMode) {
  content.classList.add("qa-mode");
  layout.classList.add("qa-layout");
}
for (const definition of visibleDefinitions) content.append(makeCard(definition));
if (!qaMode) {
  const note = document.createElement("aside");
  note.className = "kit-note";
  const strong = document.createElement("strong");
  strong.textContent = "Shared parametric policy.";
  const code = document.createElement("code");
  code.textContent = "core/canvas_utils.js";
  note.append(
    strong,
    document.createTextNode(" Labs import these apparatus modules instead of hand-coding one-off meters, glassware, optics, or microscopy. Canvas renderers use "),
    code,
    document.createTextNode(" for device-pixel-ratio scaling.")
  );
  content.append(note);
}
layout.append(content);
shell.main.append(layout);

if (qaMode) {
  const style = document.createElement("style");
  style.textContent = `
    .qa-layout { grid-template-columns: minmax(0, 1fr); }
    .qa-mode { grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; }
    .qa-mode > .kit-intro { grid-column: 1 / -1; order: -2; padding: 12px 18px; gap: 18px; }
    .qa-mode .instrument-card[data-instrument="graduated-burette"] { grid-column: 1 / -1; order: -1; }
    .qa-mode .instrument-card[data-instrument="graduated-burette"] .instrument-svg { max-height: 430px; }
    .qa-mode .instrument-card[data-instrument="graduated-burette"] .instrument-controls { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .qa-mode .qa-actions { justify-content: flex-start; margin: 12px 0 0; }
    .qa-mode .instrument-card-header { padding: 12px 16px; }
    .qa-mode .instrument-card-header h2 { font-size: 14px; }
    .qa-mode .instrument-card-header p { font-size: 10px; }
    .qa-mode .instrument-stage { min-height: 0; padding: 8px; }
    .qa-mode .instrument-stage .instrument-svg { max-height: 360px; }
    .qa-mode .instrument-controls { grid-template-columns: 1fr; padding: 10px 14px; gap: 10px; }
    .qa-mode .instrument-note { padding: 10px 14px; font-size: 11px; }
    .qa-mode .instrument-readout { padding: 8px 14px; }
    .qa-record { margin-top: 18px; }
    .record-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; margin-bottom: 16px; }
    .record-header h2 { margin: 0; color: var(--text-primary); }
    .record-meta { margin: 4px 0 0; color: var(--text-secondary); font: 12px var(--font-mono); }
    .record-table-wrap { margin: 12px 0 20px; overflow-x: auto; }
    .observation-table { width: 100%; border-collapse: collapse; font: 12px var(--font-mono); font-variant-numeric: tabular-nums; }
    .observation-table th, .observation-table td { padding: 10px 12px; border-bottom: 1px solid var(--border-subtle); text-align: left; white-space: nowrap; }
    .observation-table th { color: var(--text-secondary); font-weight: 600; }
    .observation-table td { color: var(--text-primary); }
    .record-graph { margin-top: 20px; }
    .record-empty { margin: 0 0 12px; color: var(--text-secondary); }
    .toast { position: fixed; top: auto; right: auto; left: 50%; bottom: 18px; height: auto; width: auto; z-index: 80; max-width: min(420px, calc(100vw - 28px)); padding: 10px 16px; border: 1px solid var(--accent-primary); border-radius: var(--radius-md); background: var(--bg-panel-elevated); color: var(--text-primary); box-shadow: 0 12px 35px #0008; font-size: 12px; transform: translateX(-50%); pointer-events: none; }
    .toast.fault { border-color: var(--accent-fault); }
    @media (max-width: 900px) { .qa-mode { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 600px) { .qa-mode { grid-template-columns: minmax(0, 1fr); } .qa-mode .instrument-card[data-instrument="graduated-burette"] .instrument-controls { grid-template-columns: 1fr; } .qa-mode .instrument-stage { min-height: 0; } .toast { bottom: 12px; left: 50%; right: auto; top: auto; height: auto; max-width: calc(100vw - 24px); } .record-header { align-items: flex-start; flex-direction: column; } }
    @media print {
      .app-header, .stage-nav, .qa-actions, .instrument-index, .toast, .record-header button { display: none !important; }
      body, .app-shell, .kit-note, .grapher { background: #fff !important; color: #111 !important; }
      .qa-record { border-color: #ccc !important; }
      .observation-table th, .observation-table td { border-color: #ccc !important; color: #111 !important; }
      .grapher { break-inside: avoid; }
    }
  `;
  document.head.append(style);
}

// Keep a lifecycle handle available to future shell integrations without starting Phase 2 labs.
globalThis.instrumentGallery = { mounts, shell, qaMode };

if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  document.addEventListener("openschool:themechange", () => {
    requestAnimationFrame(() => {
      for (const entry of mounts.values()) {
        try { entry?.mount?.render?.({}); } catch { /* ignore */ }
        try { entry?.mount?.resize?.(); } catch { /* ignore */ }
      }
    });
  });
}

if (!qaMode && "serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("../sw.js", { scope: "../" }).catch(() => {});
}
