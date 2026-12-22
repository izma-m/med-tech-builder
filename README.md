# simie

A virtual lab notebook for BE Biomedical Engineering students: simulate medical devices, build circuits, log every session in a PEC-OBE lab-entry format, and watch your PLO progress grow.

> Status: v0.2 front end. Notebook and community data are saved in the browser (localStorage) until the Supabase backend is added. The live site is the static simie.io site, with this app built into its `app/` folder.

## Run it

Requires Node.js 18 or newer.

```sh
npm install
npm run dev          # http://localhost:8080
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build into `dist/` |
| `npm run build:site` | Build for simie.io into `dist-site/` (hash URLs, relative paths). Copy it into the site's `app/` folder. |
| `npm run build:demo` | Self-contained demo into `dist-demo/` (in-page routing, sample data, 30 s notebook prompt). Opens from any static host. |
| `npm run preview` | Serves the last production build |
| `npm test` | Unit tests (Vitest) |
| `npm run lint` | ESLint |

## What works today

- **Simulations**: six device categories in a bento with photo slideshows. Patient Monitor runs with five live traces, clinical scenarios, learning lenses and a fault sandbox. Other devices show an "on the bench" page until their simulations arrive.
- **Circuit builder**: real SPICE (ngspice compiled to WebAssembly, in a Web Worker). 40+ parts with datasheet models (resistors to op-amps, BJTs, MOSFETs, JFETs, an instrumentation amplifier), biosignal sources and a patient body model. Live DC values and current flow on the schematic, oscilloscope, Bode plot, DC sweep, netlist export, part-rating checks and IEC 60601-1 patient leakage checks. 17 lab circuits grouped by HEC course.
- **Notebook**: standard lab entry (header, optional CLO, readings, 12 sections, 0–4 self-assessment rubric), autosave, submit and versioning, private/link/community/public visibility.
- **"Log this session?"**: offered when you leave a simulation after 2 minutes or after your first circuit simulation, with readings and steps pre-filled.
- **Progress**: PLO attainment from submitted entries, using PEC's 12 PLOs (batches to 2024) or 11 PLOs (batch 2025 onwards).
- **Community**: Discord-style servers, channels, threads, DMs, reactions, roles, pins, search and voice rooms (presence only). Synced between tabs with BroadcastChannel; `src/community/store.ts` has a transport interface for Supabase Realtime.

## DvXR instrument station (Unity WebGL)

Blood Analyzer, Centrifuge and Spectrophotometer open Mohammad Azlaan's DvXR build from `public/dvxr/` in a frame, with `?device=<slug>` in its URL. To update it, copy a fresh Unity `Build/` folder over `public/dvxr/Build/`.

- **Backend:** the build calls `http://127.0.0.1:8000/instrument/use`, so its live features only work on a machine running the DvXR backend (with its own Groq key in `backend/.env`, never committed). Before simie.io launches, host the backend and point the build at that URL.
- **Size:** the build is about 63 MB uncompressed. Building with Brotli or Gzip plus "Decompression Fallback" makes it much smaller.

## Publishing

`.github/workflows/deploy.yml` publishes to GitHub Pages on every push to `main`: the landing page in `site/` at the root, and this app at `/app/`. It runs the tests first and stops if they fail. One-time setup: Settings → Pages → Source: **GitHub Actions**.

## Project structure

```
site/                        the simie.io landing page (published at the root)
src/
  App.tsx                    routes (/login, /signup, /app/*) + redirects from prototype URLs
  components/layout/AppShell sidebar shared by every /app page
  data/devices.ts            the one list of devices and categories
  data/plos.ts               PEC PLO sets A (12) and B (11) and conversion between them
  notebook/model.ts          entry structure, sections, rubric, scoring, attainment
  notebook/store.ts          storage layer (localStorage now, Supabase later: change only this file)
  notebook/useNotebookSession.tsx  the "Log this session?" prompt
  lib/settings.ts            student profile and preferences
  pages/                     one file per screen; pages/notebook/ for the notebook
  demo/                      sample data and banner for the demo build
  circuit/                   SPICE engine: part library, models, netlister, worker, checks, lab circuits
  pages/circuit/             circuit builder screens
  community/                 community data: types, reducer + transport, seed, markdown
  pages/community/           community screens
  index.css                  design tokens
```

## Design

Matches simie.io: beige `#F3EEE2`, sage `#5B7563`, deep green ink, clay accent. Headings in Fraunces, body in Manrope, numbers in JetBrains Mono (self-hosted through Fontsource). Dark theme in Settings.

## Roadmap

1. Supabase: accounts (email + Google), notebook and profiles in Postgres with row-level security, file storage.
2. Public landing page and `/devices/:slug` pages pre-rendered for search engines and AI search.
3. Unity WebGL simulations embedded with react-unity-webgl, sending readings into the notebook.
4. Deploy to GitHub Pages from GitHub Actions.
