# Wave Atlas

Wave Atlas is a modern browser workstation for inspecting WAV and MP3 files. It now ships as a denser monitoring suite with a quad-style preview wall, fullscreen stage mode, a new Preview 2.0 panoramic deck, an orbit-controlled mech bay for interactive sound inspection, waveform and peak-history views, live spectrum, offline spectrogram, vectorscope, loudness meters, and a compact analysis board covering dynamics, tonal balance, codec data, and embedded tags.

## Stack

- React 19 + TypeScript + Vite
- Web Audio API for playback, waveform, and live analyzer rendering
- music-metadata for in-browser WAV/MP3 metadata parsing

## What it shows

- Full-track waveform overview with peak-history overlay and live playhead
- Fullscreen quad monitor wall for second-screen style previewing
- Preview 2.0 mode that brings monitor wall, mastering summary, metadata, and analytics into one panoramic surface
- Orbit-controlled mech bay that maps width, density, low-end weight, and loudness into a navigable 3D sound body
- Oscilloscope, FFT spectrum, spectrogram, and vectorscope panels
- Loudness rack with integrated, short-term, momentary, and dynamic-range style reads
- Peak, RMS, crest factor, zero-crossing rate, stereo correlation, centroid, rolloff, spread, and balance
- Container, codec, bit rate, sample rate, channels, and common tag fields
- Low / mid / high energy split from decoded PCM windows

## Run it

```bash
npm install
npm run dev
```

## Build it

```bash
npm run build
```

## Deploy to GitHub Pages

This repo is now configured for GitHub Pages deployment.

1. Push the project to a GitHub repository.
2. In the repository settings, open `Settings > Pages`.
3. Set the source to `GitHub Actions`.
4. Push to `main` and GitHub will build and publish the app automatically.

The Vite build uses a relative base path, so the app works both on:

- `https://<username>.github.io/<repo>/`
- a future custom domain attached to GitHub Pages

If you attach a custom domain later, add a `CNAME` file under `public/` with your domain name before deploying.

## Notes

- The app is fully client-side. Files stay in the browser.
- WAV and MP3 are the intended formats for this version.
- The offline tone profile uses a small deterministic spectral pass to keep the UI responsive without adding a heavyweight DSP dependency.
- The orbit lab can use a custom STL as the shared centerpiece for the 3D rigs. Place your file at `public/models/orbit-centerpiece.stl` and reload the app.

## Custom 3D Centerpiece

1. Copy your STL file into `public/models/orbit-centerpiece.stl`.
2. Reload the app or restart `npm run dev` if the file was added while the dev server was already running.
3. Open Preview 2.0 and the orbit scene will swap from the procedural core to your STL automatically.

GitHub note:

- Very large STL files should stay local and should not be committed to this repository.
- GitHub rejects single files larger than 100 MB, and GitHub Pages is better served by smaller public assets.
- If `public/models/orbit-centerpiece.stl` is absent, the app automatically falls back to its built-in centerpiece.
