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
2. Open the HTTPS address in Chrome on your phone.
3. Use Chrome's menu (⋮) > Install app / Add to Home screen.
4. Open it from the home screen. After the first successful load, the app shell works offline.

## Analysis
- Accepts GPX files with timestamped `<trkpt>` points.
- Uses great-circle (Haversine) distance between points; implausible jumps above 12 m/s are ignored.
- Interval length and recovery length can each be set independently in metres (`m`) or minutes (`min`).
- The approximate first interval start can be entered as elapsed minutes (`min`) or cumulative kilometres (`km`). The search window around that start is always measured in minutes.
- Recoveries are searched within the entered tolerance (defaults: `± 75 m` with `5 m` step for distance; `± 10 sec` with `1 sec` step for time). Standing recoveries (0 m covered) are supported for timed recoveries.
- Search priority: (1) keep recoveries as close as possible to the target, (2) among equally close options, maximise fast-interval performance (minimum time for distance intervals, maximum distance for timed intervals) while favouring the approximate start time and applying the selected slow-recovery preference as a small bonus.
- Subdivision choices adapt automatically to the interval unit: metres (`200–500 m` or automatic `250 / 500 m`) for distance intervals, and minutes (`0.5–5 min` or automatic `0.5 / 1 min`) for timed intervals.
- Exports detailed CSV. The pace chart is drawn locally.
- No GPX data is uploaded or sent anywhere.

## Updating an existing installation
The service-worker cache version has been incremented (`v3`). Once the updated site has been published, reopen it online; the new files should replace the cached app shell.
