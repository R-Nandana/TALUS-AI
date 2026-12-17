# TALUS AI 4.0 Architecture

## Runtime topology

- React 19 + TypeScript/JSX + Vite frontend in `web/`
- FastAPI backend in `backend/main.py`
- SQLite for local development and configurable PostgreSQL for production
- Three.js mine visualisation and procedural simulation components
- Serving trust-aware SVM pipeline and persisted research artifacts
- ReportLab PDF and CSV report endpoints

## Request flow

1. The frontend calls `web/src/services/api.js`.
2. FastAPI validates Pydantic contracts and applies role checks.
3. Trust-aware assessment uses `backend/predictor.py` and
   `backend/trust_predictor.py`.
4. Physics, sensor trust, uncertainty, and temporal analysis are combined.
5. Persisted assessments are written through `backend/database.py`.
6. Reports retrieve the exact persisted assessment ID.

## Data boundaries

- Browser-side `risk.mjs` is an explicitly labelled offline research fallback.
- `/predict/trust-aware` is the authoritative server-side assessment path.
- Synthetic telemetry and procedural terrain are never presented as measured
  mine-site evidence.
- Research experiments remain separate from the serving pipeline unless
  explicitly connected.

## Deployment

- Vercel serves the React build and a serverless FastAPI demonstration entry.
- Render serves the React build and FastAPI together through
  `backend/render_app.py`.
- Production persistence requires `TALUS_DATABASE_URL` with PostgreSQL.

