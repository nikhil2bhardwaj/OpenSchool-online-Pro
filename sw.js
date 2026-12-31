// OpenSchool-online — cache-first offline service worker.
// The application is a static, zero-dependency ES-module site. Precache every
// runtime module, manifest, icon, and implemented lab file so the hub,
// instrument gallery, and any implemented lab work reliably offline.
const CACHE_NAME = "openschool-runtime-v15";
const CORE_PRECACHE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./docs/SYLLABUS_MANIFEST.json",
  "./assets/icons/icon-192.png",
  "./assets/icons/icon-512.png",
  "./assets/icons/icon-maskable-512.png",
  "./assets/icons/apple-touch-icon-180.png",
  "./core/tokens.css",
  "./core/gallery.css",
  "./core/app.css",
  "./core/app.js",
  "./core/shell.js",
  "./core/store.js",
  "./core/audio.js",
  "./core/grapher.js",
  "./core/pdf_record.js",
  "./core/tutor_bridge.js",
  "./core/canvas_utils.js",
  "./instruments/gallery.html",
  "./instruments/gallery.js",
  "./instruments/instrument_math.js",
  "./instruments/instrument_utils.js",
  "./instruments/chemistry/instruments.js",
  "./instruments/biology/instruments.js",
  "./instruments/electrical/instruments.js",
  "./instruments/optics/instruments.js",
  "./instruments/mechanics/instruments.js",
  "./instruments/physics/primers.js",
  "./instruments/physics/view.js",
  "./labs/physics/phy-12-meter-bridge/spec.json",
  "./labs/physics/phy-12-meter-bridge/sim.js",
  "./labs/physics/phy-12-meter-bridge/view.js",
  "./labs/physics/phy-12-meter-bridge/content.json",
  "./labs/chemistry/chem-12-kmno4-titration/spec.json",
  "./labs/chemistry/chem-12-kmno4-titration/sim.js",
  "./labs/chemistry/chem-12-kmno4-titration/view.js",
  "./labs/chemistry/chem-12-kmno4-titration/content.json",
  "./labs/biology/bio-12-onion-mitosis/spec.json",
  "./labs/biology/bio-12-onion-mitosis/sim.js",
  "./labs/biology/bio-12-onion-mitosis/view.js",
  "./labs/biology/bio-12-onion-mitosis/content.json",
  "./labs/physics/phy-11-vernier-calipers/spec.json",
  "./labs/physics/phy-11-vernier-calipers/sim.js",
  "./labs/physics/phy-11-vernier-calipers/view.js",
  "./labs/physics/phy-11-vernier-calipers/content.json",
  "./labs/physics/phy-11-screw-gauge/spec.json",
  "./labs/physics/phy-11-screw-gauge/sim.js",
  "./labs/physics/phy-11-screw-gauge/view.js",
  "./labs/physics/phy-11-screw-gauge/content.json",
  "./labs/physics/phy-11-spherometer/spec.json",
  "./labs/physics/phy-11-spherometer/sim.js",
  "./labs/physics/phy-11-spherometer/view.js",
  "./labs/physics/phy-11-spherometer/content.json",
  "./labs/physics/phy-11-simple-pendulum/spec.json",
  "./labs/physics/phy-11-simple-pendulum/sim.js",
  "./labs/physics/phy-11-simple-pendulum/view.js",
  "./labs/physics/phy-11-simple-pendulum/content.json",
  "./labs/physics/phy-11-hookes-law-spring/spec.json",
  "./labs/physics/phy-11-hookes-law-spring/sim.js",
  "./labs/physics/phy-11-hookes-law-spring/view.js",
  "./labs/physics/phy-11-hookes-law-spring/content.json",
  "./labs/physics/phy-11-surface-tension-capillary/spec.json",
  "./labs/physics/phy-11-surface-tension-capillary/sim.js",
  "./labs/physics/phy-11-surface-tension-capillary/view.js",
  "./labs/physics/phy-11-surface-tension-capillary/content.json",
  "./labs/physics/phy-11-stokes-viscosity/spec.json",
  "./labs/physics/phy-11-stokes-viscosity/sim.js",
  "./labs/physics/phy-11-stokes-viscosity/view.js",
  "./labs/physics/phy-11-stokes-viscosity/content.json",
  "./labs/physics/phy-11-resonance-tube/spec.json",
  "./labs/physics/phy-11-resonance-tube/sim.js",
  "./labs/physics/phy-11-resonance-tube/view.js",
  "./labs/physics/phy-11-resonance-tube/content.json",
  "./labs/physics/phy-11-friction-inclined/spec.json",
  "./labs/physics/phy-11-friction-inclined/sim.js",
  "./labs/physics/phy-11-friction-inclined/view.js",
  "./labs/physics/phy-11-friction-inclined/content.json",
  "./labs/physics/phy-09-archimedes-buoyancy/spec.json",
  "./labs/physics/phy-09-archimedes-buoyancy/sim.js",
  "./labs/physics/phy-09-archimedes-buoyancy/view.js",
  "./labs/physics/phy-09-archimedes-buoyancy/content.json",
  "./labs/physics/phy-09-sound-reflection/spec.json",
  "./labs/physics/phy-09-sound-reflection/sim.js",
  "./labs/physics/phy-09-sound-reflection/view.js",
  "./labs/physics/phy-09-sound-reflection/content.json",
  "./labs/physics/phy-10-ohms-law/spec.json",
  "./labs/physics/phy-10-ohms-law/sim.js",
  "./labs/physics/phy-10-ohms-law/view.js",
  "./labs/physics/phy-10-ohms-law/content.json",
  "./labs/physics/phy-12-wire-resistivity/spec.json",
  "./labs/physics/phy-12-wire-resistivity/sim.js",
  "./labs/physics/phy-12-wire-resistivity/view.js",
  "./labs/physics/phy-12-wire-resistivity/content.json",
  "./labs/physics/phy-12-meter-bridge-series/spec.json",
  "./labs/physics/phy-12-meter-bridge-series/sim.js",
  "./labs/physics/phy-12-meter-bridge-series/view.js",
  "./labs/physics/phy-12-meter-bridge-series/content.json",
  "./labs/physics/phy-12-galvanometer-half-deflection/spec.json",
  "./labs/physics/phy-12-galvanometer-half-deflection/sim.js",
  "./labs/physics/phy-12-galvanometer-half-deflection/view.js",
  "./labs/physics/phy-12-galvanometer-half-deflection/content.json",
  "./labs/physics/phy-12-galvanometer-conversion/spec.json",
  "./labs/physics/phy-12-galvanometer-conversion/sim.js",
  "./labs/physics/phy-12-galvanometer-conversion/view.js",
  "./labs/physics/phy-12-galvanometer-conversion/content.json",
  "./labs/physics/phy-12-ac-sonometer/spec.json",
  "./labs/physics/phy-12-ac-sonometer/sim.js",
  "./labs/physics/phy-12-ac-sonometer/view.js",
  "./labs/physics/phy-12-ac-sonometer/content.json",
  "./labs/physics/phy-12-pn-junction-diode/spec.json",
  "./labs/physics/phy-12-pn-junction-diode/sim.js",
  "./labs/physics/phy-12-pn-junction-diode/view.js",
  "./labs/physics/phy-12-pn-junction-diode/content.json",
  "./labs/physics/phy-10-glass-slab-refraction/spec.json",
  "./labs/physics/phy-10-glass-slab-refraction/sim.js",
  "./labs/physics/phy-10-glass-slab-refraction/view.js",
  "./labs/physics/phy-10-glass-slab-refraction/content.json",
  "./labs/physics/phy-12-concave-mirror-uv/spec.json",
  "./labs/physics/phy-12-concave-mirror-uv/sim.js",
  "./labs/physics/phy-12-concave-mirror-uv/view.js",
  "./labs/physics/phy-12-concave-mirror-uv/content.json",
  "./labs/physics/phy-12-convex-lens-uv/spec.json",
  "./labs/physics/phy-12-convex-lens-uv/sim.js",
  "./labs/physics/phy-12-convex-lens-uv/view.js",
  "./labs/physics/phy-12-convex-lens-uv/content.json",
  "./labs/physics/phy-12-convex-mirror-via-lens/spec.json",
  "./labs/physics/phy-12-convex-mirror-via-lens/sim.js",
  "./labs/physics/phy-12-convex-mirror-via-lens/view.js",
  "./labs/physics/phy-12-convex-mirror-via-lens/content.json",
  "./labs/physics/phy-12-concave-lens-via-lens/spec.json",
  "./labs/physics/phy-12-concave-lens-via-lens/sim.js",
  "./labs/physics/phy-12-concave-lens-via-lens/view.js",
  "./labs/physics/phy-12-concave-lens-via-lens/content.json",
  "./labs/physics/phy-12-prism-deviation/spec.json",
  "./labs/physics/phy-12-prism-deviation/sim.js",
  "./labs/physics/phy-12-prism-deviation/view.js",
  "./labs/physics/phy-12-prism-deviation/content.json",
  "./labs/physics/phy-12-travelling-microscope-ri/spec.json",
  "./labs/physics/phy-12-travelling-microscope-ri/sim.js",
  "./labs/physics/phy-12-travelling-microscope-ri/view.js",
  "./labs/physics/phy-12-travelling-microscope-ri/content.json",
  "./labs/physics/phy-12-single-slit-diffraction/spec.json",
  "./labs/physics/phy-12-single-slit-diffraction/sim.js",
  "./labs/physics/phy-12-single-slit-diffraction/view.js",
  "./labs/physics/phy-12-single-slit-diffraction/content.json",
  "./labs/chemistry/chem-09-true-colloid-suspension/spec.json",
  "./labs/chemistry/chem-09-true-colloid-suspension/sim.js",
  "./labs/chemistry/chem-09-true-colloid-suspension/view.js",
  "./labs/chemistry/chem-09-true-colloid-suspension/content.json",
  "./labs/chemistry/chem-10-ph-universal-indicator/spec.json",
  "./labs/chemistry/chem-10-ph-universal-indicator/sim.js",
  "./labs/chemistry/chem-10-ph-universal-indicator/view.js",
  "./labs/chemistry/chem-10-ph-universal-indicator/content.json",
  "./labs/chemistry/chem-10-chemical-reactions-types/spec.json",
  "./labs/chemistry/chem-10-chemical-reactions-types/sim.js",
  "./labs/chemistry/chem-10-chemical-reactions-types/view.js",
  "./labs/chemistry/chem-10-chemical-reactions-types/content.json",
  "./labs/chemistry/chem-11-acid-base-titration/spec.json",
  "./labs/chemistry/chem-11-acid-base-titration/sim.js",
  "./labs/chemistry/chem-11-acid-base-titration/view.js",
  "./labs/chemistry/chem-11-acid-base-titration/content.json",
  "./labs/chemistry/chem-11-chemical-equilibrium/spec.json",
  "./labs/chemistry/chem-11-chemical-equilibrium/sim.js",
  "./labs/chemistry/chem-11-chemical-equilibrium/view.js",
  "./labs/chemistry/chem-11-chemical-equilibrium/content.json",
  "./labs/chemistry/chem-12-kinetics-thiosulphate/spec.json",
  "./labs/chemistry/chem-12-kinetics-thiosulphate/sim.js",
  "./labs/chemistry/chem-12-kinetics-thiosulphate/view.js",
  "./labs/chemistry/chem-12-kinetics-thiosulphate/content.json",
  "./labs/chemistry/chem-12-enthalpy-dissolution/spec.json",
  "./labs/chemistry/chem-12-enthalpy-dissolution/sim.js",
  "./labs/chemistry/chem-12-enthalpy-dissolution/view.js",
  "./labs/chemistry/chem-12-enthalpy-dissolution/content.json",
  "./labs/chemistry/chem-12-salt-analysis/spec.json",
  "./labs/chemistry/chem-12-salt-analysis/sim.js",
  "./labs/chemistry/chem-12-salt-analysis/view.js",
  "./labs/chemistry/chem-12-salt-analysis/content.json",
  "./labs/chemistry/chem-12-organic-functional-groups/spec.json",
  "./labs/chemistry/chem-12-organic-functional-groups/sim.js",
  "./labs/chemistry/chem-12-organic-functional-groups/view.js",
  "./labs/chemistry/chem-12-organic-functional-groups/content.json",
  "./labs/chemistry/chem-12-paper-chromatography/spec.json",
  "./labs/chemistry/chem-12-paper-chromatography/sim.js",
  "./labs/chemistry/chem-12-paper-chromatography/view.js",
  "./labs/chemistry/chem-12-paper-chromatography/content.json",
  "./labs/biology/bio-09-onion-cheek-cells/spec.json",
  "./labs/biology/bio-09-onion-cheek-cells/sim.js",
  "./labs/biology/bio-09-onion-cheek-cells/view.js",
  "./labs/biology/bio-09-onion-cheek-cells/content.json",
  "./labs/biology/bio-10-stomata-mount/spec.json",
  "./labs/biology/bio-10-stomata-mount/sim.js",
  "./labs/biology/bio-10-stomata-mount/view.js",
  "./labs/biology/bio-10-stomata-mount/content.json",
  "./labs/biology/bio-10-respiration-co2/spec.json",
  "./labs/biology/bio-10-respiration-co2/sim.js",
  "./labs/biology/bio-10-respiration-co2/view.js",
  "./labs/biology/bio-10-respiration-co2/content.json",
  "./labs/biology/bio-11-potato-osmometer/spec.json",
  "./labs/biology/bio-11-potato-osmometer/sim.js",
  "./labs/biology/bio-11-potato-osmometer/view.js",
  "./labs/biology/bio-11-potato-osmometer/content.json",
  "./labs/biology/bio-11-biomolecules-food-test/spec.json",
  "./labs/biology/bio-11-biomolecules-food-test/sim.js",
  "./labs/biology/bio-11-biomolecules-food-test/view.js",
  "./labs/biology/bio-11-biomolecules-food-test/content.json",
  "./labs/biology/bio-12-pollen-germination/spec.json",
  "./labs/biology/bio-12-pollen-germination/sim.js",
  "./labs/biology/bio-12-pollen-germination/view.js",
  "./labs/biology/bio-12-pollen-germination/content.json",
  "./labs/biology/bio-12-dna-isolation/spec.json",
  "./labs/biology/bio-12-dna-isolation/sim.js",
  "./labs/biology/bio-12-dna-isolation/view.js",
  "./labs/biology/bio-12-dna-isolation/content.json",
  "./labs/biology/bio-12-mendelian-pedigree/spec.json",
  "./labs/biology/bio-12-mendelian-pedigree/sim.js",
  "./labs/biology/bio-12-mendelian-pedigree/view.js",
  "./labs/biology/bio-12-mendelian-pedigree/content.json"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(CORE_PRECACHE))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

async function refreshCache(cache, request) {
  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === "basic") {
      await cache.put(request, response.clone());
    }
    return response;
  } catch {
    return null;
  }
}

async function cacheFirst(request, event) {
  const cache = await caches.open(CACHE_NAME);
  const isNav = request.mode === "navigate";
  const cached = await cache.match(request, { ignoreSearch: isNav });

  if (cached) {
    // Stale-while-revalidate refresh in background without delaying cached response
    const refreshPromise = refreshCache(cache, request);
    if (event && typeof event.waitUntil === "function") {
      event.waitUntil(refreshPromise);
    }
    return cached;
  }

  const live = await refreshCache(cache, request);
  if (live) return live;

  if (isNav) {
    const fallback = await cache.match("./index.html");
    if (fallback) return fallback;
  }

  return new Response("Offline: resource not cached yet.", {
    status: 503,
    statusText: "Offline",
    headers: { "Content-Type": "text/plain; charset=utf-8" }
  });
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(cacheFirst(request, event));
});
