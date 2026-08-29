# kph

iPhone GPS + accelerometer speedometer. Live **km/h**, offline after first load, Add to Home Screen.

**Live:** https://jpthor.github.io/kph/

Enable GitHub Pages once (repo Settings → Pages → Deploy from a branch → `main` / `/` root → Save). The site is already on `main` at the repo root.

## Add to Home Screen (iPhone)

1. Open https://jpthor.github.io/kph/ in Safari.
2. Tap **Share**.
3. Tap **Add to Home Screen**.
4. Open **kph**. The first tap on **Start** requests Location and Motion.

Safari is required for Add to Home Screen. Chrome / in-app browsers will not pin a standalone icon the same way.

## What it shows

- Huge live speed in km/h (GPS is the source of truth)
- GPS accuracy (m) and heading when the phone reports them
- Session max speed
- Small accelerometer / g readout
- Start / Stop

Speed comes from `GeolocationCoordinates.speed` (m/s × 3.6). If that value is null, km/h is derived from consecutive lat/lng + timestamps (haversine). Accelerometer only nudges the displayed number between GPS ticks after iOS motion permission.

## Privacy

No accounts, backend, or analytics. Location and motion stay on the phone.
