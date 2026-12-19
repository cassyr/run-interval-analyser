# Run Interval Analyser (PWA)

## Description
I run sometimes in intervals, but my watch doesn't allow for customized interval analyses, so I built this small interface where I can give the GPX, and get my pace by interval.
For now it is a first version so still not ideal, but kind of works enough for me.


## Contents
- `index.html`, `app.js`: app interface and GPX analysis
- `manifest.webmanifest`: installable app metadata
- `sw.js`: offline caching
- `icon.svg`: app icon

## Run locally
A PWA service worker requires HTTPS or localhost. For a quick test, serve this folder:
    python -m http.server 8000
Then open http://localhost:8000

## Install on Android
1. Host the folder on an HTTPS website (for example GitHub Pages).
2. Open the HTTPS address in Chrome on your Samsung phone.
3. Use Chrome's menu (⋮) > Install app / Add to Home screen.
4. Open it from the home screen. After the first successful load, the app shell works offline.

## Analysis
- GPX with timestamped `<trkpt>` points.
- Great-circle distance (Haversine) between points; implausible jumps above 12 m/s are ignored.
- Search for the fastest overall sequence of same-length fast intervals, with recovery distances allowed to vary inside the configured tolerance.
- Start-time search uses 2-second candidate increments; recovery distance uses the chosen metre step.
- The balanced objective minimises total fast-interval time, with small penalties for recovery distance deviation and start-time deviation. Slow recoveries are a small tie-break preference.
- Exports detailed CSV. The pace chart is drawn locally.
- No GPX data is uploaded or sent anywhere.

Note: This is an offline-first PWA, not yet published at a public HTTPS URL. The folder must be hosted over HTTPS for Chrome to install it as a PWA.
