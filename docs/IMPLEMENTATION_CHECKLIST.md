# TALUS Implementation Checklist

## Completed
- Audited the FastAPI, React, Streamlit, SQLite, physics, ML, report, alert and 3D modules.
- Verified model metadata and synthetic research artifacts.
- Added a public product landing page inspired by MissionMind's information hierarchy.
- Added a responsive enterprise application shell with persistent navigation.
- Connected dashboard, sector, 3D/simulator, materials, alert, voice-adjacent and research surfaces to existing components/API services.
- Added real model/data/health views with dynamic backend metadata.
- Preserved the rule-based Copilot and clearly identified it as offline and rule-based.
- Preserved synthetic/demo labeling and qualified-human-review limitations.
- Added secure backend authentication endpoints and role-aware FastAPI dependencies.
- Resolved merge-conflict markers in the FastAPI YOLO path.
- Added Vercel SPA rewrites and asset caching.
- Verified the React production build.
- Verified Python source syntax.
- Verified 46 of 47 existing backend tests, then rerun and passed both YOLO tests after the YOLO default fix.

## In progress
- Dedicated evidence citation UI for every Copilot response.
- React Router URL routes and deep-linkable pages.
- Authentication token persistence and role-aware route guards.

## Blocked or environment-dependent
- Gemini/OpenAI integration requires credentials and is intentionally not enabled.
- Google authentication requires OAuth credentials.
- Vector search for uploaded documents requires an approved embedding/provider setup.
- Browser notification sound and full speech synthesis depend on browser support.
- Real mine telemetry remains unavailable; the application uses synthetic/historical records.

## Verification notes
- Offline model metrics must be read from `models/model_metadata.json` and `results/ml_rigor_summary.json`.
- `SHAP` artifacts describe a separate research Random Forest, not the serving SVM.
- Monte Carlo, inverse-velocity and YOLO outputs are screening/illustrative features requiring qualified review.
