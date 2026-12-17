# TALUS AI 4.0 Installation

## Prerequisites

- Python 3.12 or 3.13
- Node.js 22
- npm

## Backend

```powershell
py -3.13 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements-test.txt
.venv\Scripts\python.exe run_backend.py
```

The API is available at `http://127.0.0.1:8000`.

## Frontend

```powershell
npm ci --prefix web
npm run dev --prefix web
```

The Vite development server uses port 3000.

## Configuration

Copy `.env.example` to the environment used by your shell or deployment
platform. Set `VITE_TALUS_API_URL` for the frontend. Set
`TALUS_DATABASE_URL` for PostgreSQL and `TALUS_AUTH_SECRET` for authenticated
deployment.

## Validation

```powershell
.venv\Scripts\python.exe -m pytest -q
npm run typecheck --prefix web
npm run build --prefix web
```

