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
- Accepts GPX files with timestamped `<trkpt>` points.
- Uses great-circle (Haversine) distance between points; implausible jumps above 12 m/s are ignored.
- Uses the same fast-interval length for each repetition.
- The approximate first interval start can be entered as elapsed minutes or cumulative kilometres. The search window around that start is still measured in minutes.
- Recovery distances are searched within the entered tolerance. The exact target distance is always included, even if it does not align with the selected search step.
- Search priority: (1) keep recovery distances as close as possible to the expected recovery, (2) among equally close options, minimise total fast-interval time while favouring the approximate start time and applying the selected slow-recovery preference as a small bonus. Recovery duration is not minimised, so shorter recoveries are no longer automatically favoured.
- Subdivision choices: automatic (250/500 m), 200 m, 250 m, 300 m, 400 m, 500 m, or none.
- Exports detailed CSV. The pace chart is drawn locally.
- No GPX data is uploaded or sent anywhere.

## Updating an existing installation
The service-worker cache version has been incremented. Once the updated site has been published, reopen it online; the new files should replace the cached app shell.

Note: This is an offline-first PWA, not yet published at a public HTTPS URL. The folder must be hosted over HTTPS for Chrome to install it as a PWA.
