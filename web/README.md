# TALUS React Control Room

The modern TALUS frontend is a React + TypeScript application built with Vite and Tailwind CSS. It connects to the FastAPI backend at `http://127.0.0.1:8000` by default.

## Run locally

From the repository root, install frontend dependencies once:

```powershell
Set-Location web
npm install
```

In one terminal, start FastAPI from the repository root:

```powershell
python run_backend.py
```

In a second terminal, start the frontend from the repository root:

```powershell
python run_frontend.py
```

Open `http://localhost:3000`. To start Vite directly, use `Set-Location web; npm run dev`.

The frontend supports direct navigation to `/app/executive-overview`, `/app/mine-control-room`, `/app/3d-mine-digital-twin`, and `/app/sector-intelligence`.

## Verify a production build

```powershell
Set-Location web
npm run build
```

`npm run build` runs the TypeScript check before creating the Vite production bundle.

## Data and safety scope

The current records are historical synthetic demonstration data, not live mine telemetry. The digital twin is a schematic illustration, not surveyed terrain. TALUS is a research prototype and does not replace qualified engineering review.
