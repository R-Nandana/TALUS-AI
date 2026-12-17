# TALUS AI 4.0 — Project Audit V4

Audit branch: `feature/talus-v4`

Audit date: 2026-12-17

## 1. Executive Summary

The current primary repository (`Rishitha2512/TALUS`) is a React + TypeScript/Vite
frontend, FastAPI backend, SQLite/PostgreSQL persistence layer, and research
prototype for physics-informed mine-slope risk assessment. It contains a
substantial TALUS 3.0 trust-aware implementation, including sensor trust,
uncertainty decomposition, temporal analysis, and research artifacts.

The repository is not yet a coherent TALUS 4.0 product. The most important
current issues are:

- The frontend exposes many repetitive modules and generic pages.
- The assistant response contract is inconsistent and the UI can render raw
  JSON.
- The sensor fault endpoint has a fragile request/response lifecycle and lacks
  focused regression coverage.
- Risk prediction can invoke different endpoints and has duplicate-write risks.
- The 3D mine, report, alert, and authentication workflows are only partially
  connected.
- Research claims are not consistently tied to persisted artifacts.
- Deployment and database configuration need stronger production validation.

## 2. Repository and Branch Inventory

### Primary repository

- Current branch: `feature/talus-v4`
- Main repository: `Rishitha2512/TALUS`
- Current primary branch: `main`
- Existing deployment branch: `render-deploy`
- Current repository contains the trust-aware backend modules and research
  artifacts that are absent from the separately maintained interactive
  repository.

### Interactive repository

- Repository: `R-Nandana/TALUS-AI`
- Available branches: `main`, `vercel`, and `feature/mission-workspace`
- `main` and `vercel` are related to the current interactive redesign.
- `vercel` contains the central interactive-mine and sector replay work.
- The two repositories have unrelated Git histories, so they cannot be compared
  with a normal merge-base diff. The primary repository currently contains
  substantially more backend, trust-aware, research, and test functionality.

## 3. Existing Architecture

### Frontend

- React 19 + TypeScript/JSX + Vite
- React Router
- Three.js for mine visualisation
- Recharts and Framer Motion
- `web/src/App.tsx` is the current application shell and route coordinator.
- `web/src/components/` contains both active and orphaned modules.
- `web/src/services/api.js` is the API client.
- `web/src/services/risk.mjs` contains browser-side risk logic and should not
  be treated as the authoritative assessment pipeline.

### Backend

- FastAPI in `backend/main.py`
- Pydantic contracts in `backend/schemas.py`
- Physics in `backend/physics.py`
- Serving model in `backend/predictor.py`
- Trust-aware prediction in `backend/trust_predictor.py`
- Sensor trust in `backend/sensor_trust.py`
- Temporal analysis in `backend/temporal.py`
- Uncertainty in `backend/uncertainty.py`
- Authentication in `backend/auth.py`
- SQLite/PostgreSQL adapter in `backend/database.py`
- Auxiliary alert, assistant, vision, and reporting logic in
  `backend/advanced.py`

### Persistence

- SQLite is the local default.
- PostgreSQL is supported through `TALUS_DATABASE_URL`.
- The database stores sectors, prediction history, users, audit events,
  sensor readings, and alert records.
- The schema version is currently `2`.

### Research

- SVM serving model and preprocessing artifacts
- Random Forest, logistic regression, gradient boosting, and PIML research
- Sensor trust, CUSUM, Kalman, Monte Carlo, bootstrap, conformal, temporal,
  abstention, and computer-vision experiments
- Persisted benchmark files under `results/`
- External Gradenbach dataset files are preserved

## 4. Working Features

The following capabilities are implemented and have existing test coverage:

- FastAPI health, metadata, overview, history, and data-summary endpoints
- Physics FoS calculation and validation
- SVM serving prediction with persisted assessment records
- Trust-aware prediction and sensor fault simulation
- Sensor reliability, uncertainty, abstention, and temporal diagnostics
- Alert creation, acknowledgement, resolution, and history
- Rule-based assistant response generation
- SQLite/PostgreSQL database adapter
- Authentication and role checks
- PDF report endpoint and CSV-oriented research outputs
- Vite production build and TypeScript checks
- Synthetic telemetry generation and WebSocket streaming
- Research benchmark and external-validation endpoints

## 5. Broken or Fragile Features

### Assistant

- `EnterprisePages.jsx` can display `answer.response || answer.answer ||
  JSON.stringify(answer)`, exposing raw JSON to ordinary users.
- Backend `parse_assistant()` returns `text`, `speak`, `intent`, and `action`,
  but the frontend is not normalised around a single human-readable contract.
- Suggested questions are not all supported by the backend.
- Assistant history, selected-sector context, and floating availability are not
  connected across the application.

### Sensor fault lifecycle

- `POST /simulate/sensor-fault` is registered and accepts a broad `dict`
  payload.
- The current local environment cannot execute `TestClient` because the
  installed Starlette requires the `httpx2` package; this is a test-environment
  dependency issue, not yet evidence of an endpoint failure.
- The route imports its trust and temporal dependencies inside the handler.
- It uses a fallback sector history and has no explicit request schema.
- The frontend request is correct at the HTTP level, but the UI does not yet
  provide a fully consistent retry and diagnostic experience.
- Nine scenario identifiers are represented in the UI, but focused API
  regression coverage is incomplete.

### Prediction workflow

- `/predict` and `/predict/trust-aware` are both exposed.
- The frontend can invoke browser-side risk logic in `risk.mjs`.
- A save operation may invoke more than one prediction endpoint.
- Prediction response fields are not consistently normalised across the UI.
- `predicted_risk_category` and `ml_risk_label` are used inconsistently.
- Idempotency protection is not implemented.

### Navigation and UI

- The primary navigation contains more than nine modules.
- `TALUS AI Copilot` is embedded in individual pages.
- A permanently visible `Severe S4 Demo` button is not appropriate for a
  production navigation hierarchy.
- Several generic enterprise pages render the same dashboard shell.
- Old modules and orphaned components remain in the repository.

### Research and deployment

- Research claims may be hardcoded or stale.
- `.vercelignore` may exclude required result artifacts.
- Some Markdown documents contain local Windows paths.
- The Vercel-only serverless configuration uses temporary SQLite storage.
- Production database and secrets require explicit configuration.

## 6. Duplicate Features

- Multiple chatbot surfaces exist (`EnterprisePages.jsx`,
  `EmergencyTARP.jsx`, and possibly voice/assistant components).
- Multiple mine visualisation components exist (`MineWorkspace`,
  `MineDigitalTwin`, `MineAtlas`, `PitMesh3D`, and `MineControlRoom`).
- Browser-side risk logic duplicates backend physics and SVM behavior.
- Several legacy sidebar/navigation components are not used by the active app.
- Generic `EnterprisePages.jsx` is reused for unrelated modules.
- Prediction endpoints overlap and can produce duplicate records.

## 7. Missing Integrations

- A floating assistant is not available throughout the application.
- Selected-sector context is not shared with the assistant.
- The authoritative trust-aware pipeline is not clearly distinguished from
  browser-side offline assessment.
- Alert lifecycle UI is not fully separated between simulated drills and
  operational alerts.
- The 3D mine is not fully connected to current sector records and history.
- Reports are not yet a complete selected-assessment workflow.
- Research artifacts are not presented through a dedicated, validated
  workspace.
- Authentication roles are not fully reflected in every UI workflow.

## 8. Model and Scientific Limitations

- The serving SVM is trained on synthetic data and is not field-validated.
- Physics calculations use an extended infinite-slope screening model and
  uncalibrated blast/equipment assumptions.
- Browser-side model exports can diverge from backend model behavior.
- Trust-aware and uncertainty outputs are experimental.
- External Gradenbach validation has a clean false-fault rate near 95.83%;
  this result requires site recalibration and must not be interpreted as a
  production sensor-health guarantee.
- Research TTA, YOLO, and computer-vision outputs are experimental and not
  automatically deployed.
- Historical sector rows are derived from synthetic data and must remain
  explicitly labelled.

## 9. Deployment Issues

- `api/index.py` uses temporary `/tmp/talus/talus.db` storage for Vercel.
- Production secrets must remain outside Git.
- CORS configuration must use an explicit allowlist in production.
- Frontend API URLs must not use localhost in production.
- Render and Vercel configurations need to agree on the backend entry point.
- Required research artifacts must be included in deployment builds.
- The current test environment is missing `httpx2`, and test dependencies need
  to be pinned separately from runtime dependencies.

## 10. Proposed TALUS 4.0 Architecture

1. Keep FastAPI as the authoritative assessment and persistence service.
2. Use the trust-aware backend pipeline for authorised assessments.
3. Keep browser-side inference only as explicitly labelled offline fallback.
4. Introduce one normalized assistant response adapter.
5. Consolidate primary navigation into exactly nine modules.
6. Use the 3D mine as the central sector-selection workspace.
7. Preserve existing research modules behind a secondary Research & Validation
   entry.
8. Use SQLite locally and managed PostgreSQL in production.
9. Make report generation operate on a persisted assessment ID.
10. Validate every significant workflow with API, frontend, and browser tests.

## 11. Implementation Checklist

### Phase 1 — Audit

- [x] Inspect repository structure and tracked modules
- [x] Inspect backend routes, schemas, database adapter, models, and tests
- [x] Compare primary repository branches
- [x] Compare the external interactive repository branches
- [x] Create `PROJECT_AUDIT_V4.md`
- [ ] Finish direct reproduction of every sensor scenario

### Phase 2 — Correctness

- [ ] Normalize assistant response handling
- [ ] Add floating assistant and remove duplicate interfaces
- [ ] Reproduce and repair `/simulate/sensor-fault`
- [ ] Validate all nine sensor fault scenarios
- [ ] Standardize risk response fields
- [ ] Prevent duplicate prediction submissions
- [ ] Add idempotency protection
- [ ] Repair alert lifecycle and permissions

### Phase 3 — Navigation

- [ ] Reduce primary navigation to nine modules
- [ ] Add backward-compatible redirects
- [ ] Move settings, system health, user management, and copilot appropriately
- [ ] Move severe S4 demo into Simulation Lab

### Phase 4–7 — UX and 3D

- [ ] Apply the industrial design system
- [ ] Add accessible responsive states and reduced-motion support
- [ ] Create cinematic introduction with fallback
- [ ] Build central interactive mine
- [ ] Connect sectors to backend records
- [ ] Add historical replay, what-if, rockfall, and investigation workflows

### Phase 8–10 — Research, Auth, and Reports

- [ ] Create Research & Validation workspace
- [ ] Preserve and label experimental models
- [ ] Implement RBAC and database migrations
- [ ] Add durable PostgreSQL workflow
- [ ] Generate selected-assessment PDF and CSV reports

### Phase 11–13 — Quality and Delivery

- [ ] Add focused API, frontend, and E2E tests
- [ ] Run production frontend build
- [ ] Create `TEST_REPORT.md`
- [ ] Configure Render/Vercel/CI deployment
- [ ] Update architecture, installation, API, model, dataset, limitations,
      changelog, and research documentation

