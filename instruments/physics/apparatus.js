// Parametric, dependency-free SVG apparatus for the physics labs and gallery.
// Geometry is kept in SVG view-box units; the containing SVG scales responsively.
// This file re-exports from the per-domain instrument modules below.

// Mechanics domain
export { mountVernierCaliper, mountScrewGauge, mountSpherometer, mountSimplePendulum, mountDigitalStopwatch, mountHelicalSpring, mountCapillaryTubeRig, mountStokesViscosityTube, mountResonanceTube, mountFrictionBlockRamp, mountSpringBalance, mountArchimedesRig, mountSoundReflectionRig, mountTravellingMicroscope } from "../mechanics/instruments.js";

// Electrical domain
export { /* electrical mounts re-exported from instruments/electrical/instruments.js */ } from "./../electrical/instruments.js";

// Optics domain
export { /* optics mounts re-exported from instruments/optics/instruments.js */ } from "./../optics/instruments.js";

// ============================================================
// Legacy compatibility: the following names are kept for existing imports.
// All actual implementations live in the per-domain modules above.
// ============================================================

// === Vernier Caliper ===
// export const mountVernierCaliper = ...; // defined in mechanics/instruments.js

// === Screw Gauge ===
// export const mountScrewGauge = ...; // defined in mechanics/instruments.js

// === Spherometer ===
// export function mountSpherometer(container, initialState = {}) { ... } // defined in mechanics/instruments.js

// === Simple Pendulum ===
// export function mountSimplePendulum(container, initialState = {}) { ... } // defined in mechanics/instruments.js

// === Helical Spring ===
// export function mountHelicalSpring(container, initialState = {}) { ... } // defined in mechanics/instruments.js

// === Capillary Tube Rig ===
// export function mountCapillaryTubeRig(container, initialState = {}) { ... } // defined in mechanics/instruments.js

// === Stokes Viscosity Tube ===
// export function mountStokesViscosityTube(container, initialState = {}) { ... } // defined in mechanics/instruments.js

// === Resonance Tube ===
// export function mountResonanceTube(container, initialState = {}) { ... } // defined in mechanics/instruments.js

// === Friction Block Ramp ===
// export function mountFrictionBlockRamp(container, initialState = {}) { ... } // defined in mechanics/instruments.js

// === Spring Balance ===
// export function mountSpringBalance(container, initialState = {}) { ... } // defined in mechanics/instruments.js

// === Archimedes Rig ===
// export function mountArchimedesRig(container, initialState = {}) { ... } // defined in mechanics/instruments.js

// === Sound Reflection Rig ===
// export function mountSoundReflectionRig(container, initialState = {}) { ... } // defined in mechanics/instruments.js

// === Travelling Microscope ===
// export function mountTravellingMicroscope(container, initialState = {}) { ... } // defined in mechanics/instruments.js