(() => {
  const GPS_OPTS = { enableHighAccuracy: true, maximumAge: 0, timeout: 5000 };
  const G = 9.80665;

  const el = {
    speed: document.getElementById("speed"),
    accel: document.getElementById("accel"),
    accuracy: document.getElementById("accuracy"),
    heading: document.getElementById("heading"),
    max: document.getElementById("max"),
    status: document.getElementById("status"),
    start: document.getElementById("start"),
    stop: document.getElementById("stop"),
    hint: document.getElementById("install-hint"),
  };

  const state = {
    running: false,
    watchId: null,
    wakeLock: null,
    lastFix: null,
    gpsKmh: null,
    gpsAt: 0,
    displayKmh: 0,
    alongAccel: 0,
    motionAt: 0,
    maxKmh: 0,
    raf: 0,
  };

  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true;
  if (standalone) el.hint.classList.add("is-hidden");

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  }

  function haversineMeters(a, b) {
    const R = 6371000;
    const toRad = (d) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLon = toRad(b.lon - a.lon);
    const x =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
  }

  function kmhFromCoords(coords, timestamp) {
    if (coords.speed != null && Number.isFinite(coords.speed) && coords.speed >= 0) {
      return coords.speed * 3.6;
    }
    const curr = {
      lat: coords.latitude,
      lon: coords.longitude,
      accuracy: coords.accuracy,
      t: timestamp,
    };
    const prev = state.lastFix;
    state.lastFix = curr;
    if (!prev) return null;
    const dt = (curr.t - prev.t) / 1000;
    if (dt < 0.25 || dt > 8) return null;
    const meters = haversineMeters(prev, curr);
    const noise = Math.max(prev.accuracy || 0, curr.accuracy || 0, 4);
    if (meters < noise * 0.35) return 0;
    return (meters / dt) * 3.6;
  }

  function formatSpeed(kmh) {
    if (kmh == null || !Number.isFinite(kmh)) return "--";
    if (kmh < 10) return kmh.toFixed(1);
    return String(Math.round(kmh));
  }

  function setStatus(text, kind) {
    el.status.textContent = text;
    el.status.classList.toggle("is-live", kind === "live");
    el.status.classList.toggle("is-error", kind === "error");
  }

  function applyGps(kmh, coords) {
    const now = performance.now();
    if (kmh != null && Number.isFinite(kmh)) {
      state.gpsKmh = Math.max(0, kmh);
      state.gpsAt = now;
      state.displayKmh =
        state.displayKmh === 0
          ? state.gpsKmh
          : state.displayKmh * 0.15 + state.gpsKmh * 0.85;
      if (state.gpsKmh > state.maxKmh) {
        state.maxKmh = state.gpsKmh;
        el.max.textContent = formatSpeed(state.maxKmh);
      }
    }
    if (coords.accuracy != null) {
      el.accuracy.textContent = `±${Math.round(coords.accuracy)} m`;
    }
    const heading = coords.heading;
    el.heading.textContent =
      heading != null && Number.isFinite(heading) && heading >= 0
        ? `${Math.round(heading)}°`
        : "—°";
    setStatus("GPS live", "live");
  }

  function onPosition(pos) {
    const { coords, timestamp } = pos;
    const kmh = kmhFromCoords(coords, timestamp || Date.now());
    applyGps(kmh, coords);
  }

  function onPositionError(err) {
    const messages = {
      1: "Location denied",
      2: "GPS unavailable",
      3: "GPS timeout",
    };
    setStatus(messages[err.code] || "GPS error", "error");
  }

  function onMotion(event) {
    const acc = event.acceleration;
    const gacc = event.accelerationIncludingGravity;
    const ax = (acc && acc.x) || 0;
    const ay = (acc && acc.y) || 0;
    const az = (acc && acc.z) || 0;
    const gx = (gacc && gacc.x) || 0;
    const gy = (gacc && gacc.y) || 0;
    const gz = (gacc && gacc.z) || 0;
    const userG = Math.hypot(ax, ay, az) / G;
    const absG = gacc ? Math.hypot(gx, gy, gz) / G : userG;
    el.accel.textContent = `${(gacc ? absG : userG).toFixed(2)} g`;

    const now = performance.now();
    const dt = state.motionAt ? (now - state.motionAt) / 1000 : 0;
    state.motionAt = now;
    if (!state.running || dt <= 0 || dt > 0.4) return;

    // Portrait-ish along-track guess; GPS remains source of truth.
    const forward = ay || az * 0.35;
    state.alongAccel = state.alongAccel * 0.82 + forward * 0.18;
    if (state.gpsKmh == null || now - state.gpsAt > 2500) return;
    const drifted = state.displayKmh + state.alongAccel * dt * 3.6 * 0.35;
    const lo = Math.max(0, state.gpsKmh - 4);
    const hi = state.gpsKmh + 4;
    state.displayKmh = Math.min(hi, Math.max(lo, drifted));
  }

  function tick() {
    if (!state.running) return;
    if (state.gpsKmh != null) {
      const age = performance.now() - state.gpsAt;
      if (age > 400) {
        state.displayKmh += (state.gpsKmh - state.displayKmh) * 0.12;
      }
      el.speed.textContent = formatSpeed(state.displayKmh);
    }
    state.raf = requestAnimationFrame(tick);
  }

  async function requestMotionPermission() {
    const motion = window.DeviceMotionEvent;
    if (motion && typeof motion.requestPermission === "function") {
      try {
        await motion.requestPermission();
      } catch (_) {
        /* iOS may deny; GPS still works */
      }
    }
  }

  async function requestWakeLock() {
    if (!("wakeLock" in navigator)) return;
    try {
      state.wakeLock = await navigator.wakeLock.request("screen");
      state.wakeLock.addEventListener("release", () => {
        if (state.running) requestWakeLock();
      });
    } catch (_) {
      /* fail quietly */
    }
  }

  async function start() {
    if (state.running) return;
    setStatus("Requesting sensors…");
    el.start.disabled = true;

    await requestMotionPermission();
    await requestWakeLock();

    window.addEventListener("devicemotion", onMotion, { passive: true });

    if (!("geolocation" in navigator)) {
      setStatus("No geolocation", "error");
      el.start.disabled = false;
      return;
    }

    state.running = true;
    el.stop.disabled = false;
    setStatus("Waiting for GPS…");
    state.watchId = navigator.geolocation.watchPosition(
      onPosition,
      onPositionError,
      GPS_OPTS
    );
    state.raf = requestAnimationFrame(tick);
  }

  function stop() {
    state.running = false;
    if (state.watchId != null) {
      navigator.geolocation.clearWatch(state.watchId);
      state.watchId = null;
    }
    window.removeEventListener("devicemotion", onMotion);
    cancelAnimationFrame(state.raf);
    if (state.wakeLock) {
      state.wakeLock.release().catch(() => {});
      state.wakeLock = null;
    }
    el.start.disabled = false;
    el.stop.disabled = true;
    setStatus("Stopped");
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && state.running) {
      requestWakeLock();
    }
  });

  el.start.addEventListener("click", start);
  el.stop.addEventListener("click", stop);
})();
