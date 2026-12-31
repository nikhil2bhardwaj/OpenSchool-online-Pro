// OpenSchool-online — cache-first offline service worker.
// The application is a static, zero-dependency ES-module site. Precache every
// runtime module, manifest, icon, and implemented lab file so the hub,
// instrument gallery, and any implemented lab work reliably offline.
const CACHE_NAME = "openschool-runtime-v8";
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
  "./labs/physics/phy-12-wire-resistivity/content.json"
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
