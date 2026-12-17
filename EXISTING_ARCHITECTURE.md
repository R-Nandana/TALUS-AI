# TALUS — Existing System Architecture (Phase 1)

This document describes the **as-built architecture** of `TALUS-AI-main` verified from source inspection.

---

## 1. High-Level Topology

```text
  [Synthetic Data Scripts]
    scripts/generate_data_and_train.py ──▶ data/raw/slope_monitoring_synthetic.csv
    scripts/generate_raw_data.py       ──▶ data/raw/slope_monitoring_raw_field.csv, rock_soil_properties.csv
    scripts/generate_images.py         ──▶ data/raw/images/* (320 procedural 128x128 JPGs)
    scripts/preprocessing.py           ──▶ data/processed/{cleaned_features.csv, rock_soil_clean.csv, image_*.csv}
    scripts/train_ml_rigor.py          ──▶ models/model.joblib (SVC), models/model_metadata.json, results/*
                                              │
                                              ▼
  [FastAPI Backend: backend/main.py (v3.0.0)]
    ├── Core Inference:   backend/predictor.py ─▶ backend/physics.py + models/{model,preprocessor}.joblib + ModelExplainer
    ├── Persistence:      backend/database.py  ─▶ SQLite (database/talus.db) or PostgreSQL (DATABASE_URL)
    ├── Auth & Audit:     backend/auth.py      ─▶ PBKDF2-HMAC-SHA256 + HS256 JWT + talus_users / audit_log
    ├── Auxiliary Demos:  backend/advanced.py  ─▶ alerts, rule-based assistant, MC PoF, tornado, drift, material RF
    ├── Research Prims:   backend/research.py  ─▶ Bishop/Janbu, Hoek-Brown, Green-Ampt, FORM, conformal, CUSUM, MAD filter
    ├── Domain/Vision:    backend/tta_engine.py, backend/yolo_detector.py, backend/whisper_engine.py
    └── Streaming/MQTT:   backend/streaming.py (WebSocket hub), backend/mqtt.py, backend/ingestor.py
                                              │
            ┌─────────────────────────────────┴─────────────────────────────────┐
            ▼                                                                   ▼
  [React + Vite UI: web/]                                          [Legacy Streamlit UI: frontend/app.py]
    ├── web/src/services/api.js (REST client)                        └── Direct HTTP calls to FastAPI
    ├── web/src/services/risk.mjs + public/classifier.json
    │   (duplicated client-side FoS + RBF-SVM inference)
    └── Deployed via Dockerfile.backend / render.yaml / vercel.json
```

---

## 2. Backend Module Map (`backend/`)

| File | Responsibility | Key Symbols & Dependencies |
|---|---|---|
| `backend/main.py` | FastAPI app (`lifespan`, CORS, observability middleware, 33+ HTTP routes, 1 WebSocket `/ws/telemetry`) | `app`, `/predict`, `/mine/overview`, `/sector/{id}/history`, `/research/*`, `/simulate/*`, `/yolo/detect`, `/auth/*` |
| `backend/schemas.py` | Pydantic v2 request/response schemas for `/predict` | `SectorPredictRequest` (14 numeric/int inputs + bounds), `SectorPredictResponse`, `FeatureContributor` |
| `backend/physics.py` | Extended infinite-slope Mohr-Coulomb FoS | `calculate_factor_of_safety`, `categorize_physics_stability`, `run_physics_assessment` |
| `backend/predictor.py` | Serving inference orchestration & SQLite logging | `load_predictor`, `predict_sector_risk`, `get_decision_recommendation`, `get_model_info` |
| `backend/ml_engine.py` | Custom preprocessing, metrics, 4 scratch ML classes (unused at serve), local perturbation explainer | `PreprocessingPipeline`, `ModelExplainer`, `compute_metrics`, `SupportVectorMachineOvR` |
| `backend/database.py` | Dual SQLite/PostgreSQL adapter (`DatabaseConnection`), schema v2 (`mine_sectors`, `prediction_history`, `talus_users`, `audit_log`, `sensor_readings`), data-driven seeding of last 60 rows per sector (`S1`–`S10`) | `get_db_connection`, `init_db`, `save_prediction`, `save_sensor_readings`, `get_latest_mine_overview`, `get_sector_history` |
| `backend/auth.py` | Optional RBAC (`Viewer`, `Engineer`, `Admin`), disabled by default (`TALUS_AUTH_ENABLED=false`) | `hash_password`, `create_access_token`, `get_current_user`, `require_roles`, `record_audit_event` |
| `backend/advanced.py` | Alerts CRUD, rule-based voice/chat intent parser, hardcoded 6-worker geofence, tornado sensitivity, remediation ranking, PSI/KS drift, 5,000-sample MC PoF, linear `1/v` TTF, GLCM Random Forest material classifier | `parse_assistant`, `get_simulated_workers`, `model_drift_analysis`, `monte_carlo_pof`, `time_to_failure`, `classify_material` |
| `backend/research.py` | Standalone geotechnical, uncertainty, sensor-health, and change-point research primitives | `bishop_simplified`, `janbu_simplified`, `hoek_brown_equivalent_mc`, `kinematic_planar_feasible`, `green_ampt_infiltration_mm`, `form_hlrf`, `MonotonicLogisticModel`, `conformal_prediction_sets`, `abstention_curve`, `fit_physics_residual`, `cusum_change_points`, `score_sensor_health`, `filter_sensor_series`, `simulate_sensor_series`, `alarm_metrics` |
| `backend/tta_engine.py` | Synthetic out-of-distribution mine simulator + broken TTA routine | `MINE_PROFILES`, `simulate_unseen_mine_data`, `run_test_time_adaptation` |
| `backend/yolo_detector.py` | YOLOv8n (COCO) + edge-diff crack heuristic (`TALUS_YOLO_ENABLED=false` default) | `get_yolo_model`, `detect_mine_hazards` |
| `backend/whisper_engine.py` | Audio transcription via OpenAI API, local `faster_whisper`, or static fallback | `transcribe_audio_bytes` |
| `backend/streaming.py` | In-process asyncio queue fan-out for `/ws/telemetry` | `TelemetryHub`, `telemetry_hub` |
| `backend/mqtt.py` & `backend/ingestor.py` | Optional Mosquitto MQTT publisher & async subscriber worker (`talus/telemetry`) | `publish_sensor_events`, `run_ingestor` |
| `backend/render_app.py` & `api/index.py` | Single-origin ASGI wrappers mounting `backend.main:app` at `/api` and serving `web/dist` | `app` |

---

## 3. API Contract Overview

- **Core Operations:** `GET /`, `GET /health`, `GET /metrics` (Prometheus), `GET /system/health-detail`, `GET /model-info`, `GET /data-summary`, `GET /mine/overview`, `GET /sector/{sector_id}/history`, `POST /predict` (requires `Engineer`/`Admin` when auth enabled).
- **Simulation & Analytics:** `POST /simulate/pof`, `POST /simulate/sensitivity`, `POST /simulate/recommendations`, `POST /physics/response-surfaces`, `GET /sector/{sector_id}/ttf`, `GET /model/drift`, `GET /scenario/{scenario_type}`, `POST /simulate/telemetry`, `WS /ws/telemetry`.
- **Alerts, Workers & Copilot:** `GET /alerts/active`, `GET /alerts/history`, `POST /alerts/test`, `POST /alerts/{id}/ack`, `POST /alerts/{id}/resolve`, `POST /demo/critical`, `GET /workers/status`, `POST /assistant/query`, `POST /assistant/whisper`.
- **Vision & TTA:** `POST /image/classify`, `POST /yolo/detect`, `POST /simulate/tta`, `GET /tta/profiles`.
- **Reports & Auth:** `GET /report/{sector_id}.pdf`, `GET /shift-report.pdf`, `POST /auth/login`, `GET /auth/me`, `POST /auth/users`, `GET /auth/users`, `GET /auth/audit`.
- **Standalone Research (`/research/*`):** `limit-equilibrium`, `hoek-brown`, `kinematics/planar`, `infiltration`, `reliability`, `random-field`, `cost-threshold`, `conformal`, `abstention-curve`, `monotonic-classifier`, `physics-residual`, `inverse-velocity`, `sensor-health`, `sensor-clean`, `cusum`, `alarm-metrics`.

---

## 4. Prediction Data Flow (`/predict`)

1. Client sends 13 physical/telemetry scalars + `sector_id` + `scenario_name` (`SectorPredictRequest`).
2. `backend/predictor.py:predict_sector_risk()` runs `run_physics_assessment()` to compute scalar `factor_of_safety` and `physics_category`.
3. `factor_of_safety` is appended to form the 14-feature row and scaled via `models/preprocessor.joblib` (`PreprocessingPipeline.transform()`). **No sensor reliability, anomaly, drift, or missingness diagnostics are performed.**
4. `models/model.joblib` (`sklearn.svm.SVC`) returns `predict_proba` (Platt-scaled SVC probabilities) and `predict` class index (`0..3`).
5. `ModelExplainer.explain_instance()` runs 14 single-feature mean-replacement perturbations on `_MODEL` to produce `top_contributors[:5]`.
6. Rule-based `get_decision_recommendation()` picks a static template string. **No abstention or uncertainty-aware refusal exists.**
7. `save_prediction()` writes the row into `prediction_history`, and `backend/main.py` auto-triggers Level 1/2/3 alerts into `alerts` based on FoS/probability/deformation thresholds.

---

## 5. Frontend Architecture (`web/` vs `frontend/`)

- **Primary React Control Room (`web/`):**
  - Built with React 19, TypeScript/JSX, Vite 8, React Router 7, Three.js, Recharts, Lucide icons.
  - Active routes in `App.tsx`: `CommandCenter`, `MineWorkspace` (+ `quarry.js`), `SectorIntelligence`, `Investigation` (uses `risk.mjs` + `classifier.json`), `AdvancedAnalytics`, `HazardSimulator`, `VisionYolo`, `AdaptiveML`, `EmergencyTARP`, `WorkerSafety`, and `EnterprisePages` (generic shell for 10 routes).
  - Unreferenced components in `web/src/components/`: `MineControlRoom.jsx`, `SectorAnalysis.jsx`, `MohrCoulomb3D.jsx`, `PitMesh3D.jsx`, `Navigation.jsx`, `Sidebar.jsx`, `StreamlitHeader.jsx`, `TopBar.jsx`.
- **Legacy Streamlit UI (`frontend/app.py`):** 111 KB single-file dashboard containing Plotly visualizations for `Synthetic vs Real / Leakage Audit`, `Live Sensor Stream`, and `Engineering Research` (covered by `tests/test_frontend_visualizations.py`).

---

## 6. Deployment & Dependency Configuration

- `requirements.txt`: FastAPI `<1`, Pydantic `>=2,<3`, NumPy `>=2,<3`, Pandas `>=2,<3`, SciPy `>=1.13`, `scikit-learn==1.9.1`, Joblib, Pillow, ReportLab, `psycopg[binary]`, `paho-mqtt`, `scikit-image`.
- `Dockerfile.backend`: Multi-stage Node 24 (`web/dist` build) + Python 3.12 runtime serving `backend.main:app` (or `backend.render_app:app`).
- `docker-compose.yml`: Runs `broker` (`eclipse-mosquitto:2.0`), `backend`, `ingestor`, and `frontend` (Streamlit).
- `vercel.json`: Serverless Python entry point `api/index.py` with `TALUS_AUTH_ENABLED=true`, `TALUS_YOLO_ENABLED=false`, `/tmp/talus/talus.db`.
