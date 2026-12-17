# TALUS — Complete Repository & Scientific Audit (Phase 1)

**Audit Scope:** Complete static inspection and runtime test verification of `TALUS-AI-main` prior to TALUS 3.0 upgrades.  
**Repository Root:** `C:\Users\nallu\Downloads\TALUS-AI-main\TALUS-AI-main`  
**Audit Date:** 2026-12-16  

---

## 1. Executive Summary

TALUS is an academic decision-support prototype combining a simplified Limit-Equilibrium infinite-slope Factor of Safety (FoS) calculation, classical ML risk classification (`Low`, `Moderate`, `High`, `Critical`), local perturbation explainability, SQLite/PostgreSQL persistence, a FastAPI backend (`backend/main.py`, `VERSION = "3.0.0"`), a React + TypeScript/JSX web control room (`web/`), and a legacy Streamlit dashboard (`frontend/app.py`).

The codebase already includes honest Phase A provenance documentation (`docs/DATA_CARD.md`, `scripts/audit_synthetic_labels.py`) and initial screening primitives in `backend/research.py`. However, a full engineering and scientific audit reveals **critical methodological, architectural, and correctness gaps** that must be addressed before TALUS can serve as a defensible research prototype for **Trust-Aware Physics-Informed Mine Slope Risk Intelligence**:

1. **Preprocessing leakage across CV folds and holdouts** (`scripts/train_ml_rigor.py` transforms the entire dataset with the pre-fitted `models/preprocessor.joblib` before 5-fold CV, train/test split, and sector holdout).
2. **Severe target-construction circularity in the synthetic benchmark** (5 of the 14 model features are direct inputs to the synthetic `risk_score` rule, which reproduces 90.42% of stored labels without noise).
3. **Lack of temporal continuity in sector telemetry** (`scripts/generate_data_and_train.py` samples 1,200 i.i.d. rows with random timestamps and random sector geometry; `database.py` stores these as "Historical Telemetry", making `time_to_failure` and trend charts operate on non-sequential random draws).
4. **Disconnected / non-functional research and UI modules**:
   - `backend/tta_engine.py` performs an algebraic identity no-op (`source_mean = np.mean(X_std, axis=0); target_mean = np.mean(X_std, axis=0)`) and labels synthetic domain shifts using strict FoS thresholds rather than the original label distribution.
   - `web/src/components/AdaptiveML.jsx` and `web/src/components/VisionYolo.jsx` expect different JSON field names than the backend returns, rendering blank table cells when live API calls succeed and falling back to hardcoded mock data on errors.
   - `web/src/services/risk.mjs` duplicates both the physics FoS equation and the RBF-SVM decision boundary in browser JavaScript using `web/public/classifier.json`, contradicting `README.md`'s claim that the dashboard contains no hidden copy of prediction logic.
   - At least 8 React components under `web/src/components/` (`MineControlRoom.jsx`, `SectorAnalysis.jsx`, `MohrCoulomb3D.jsx`, `PitMesh3D.jsx`, `Navigation.jsx`, `Sidebar.jsx`, `StreamlitHeader.jsx`, `TopBar.jsx`) are unreferenced/orphaned.
5. **Computer vision conflation**: `backend/yolo_detector.py` runs COCO-pretrained `yolov8n.pt` (which lacks mining/geological classes such as `excavator`) paired with a naive gradient-threshold bounding box (`edges > 90`, hardcoded `0.88` confidence) labeled `"Tension Crack Joint"`.
6. **Runtime & dependency drift**: `requirements.txt` pins `scikit-learn==1.9.1`, whereas local Python 3.13 has `scikit-learn 1.6.1` (producing `InconsistentVersionWarning` when unpickling `models/model.joblib` [1.9.1] and `models/material_classifier.joblib` [1.8.0]), and local Python 3.11 has older packages (`sklearn 1.3.2`, `fastapi 0.104.1`) where `faster_whisper` triggers a Windows access violation and WebSocket tests hang. `web/node_modules` is not installed locally.

---

## 2. Inventory of Models, Datasets, Preprocessing & APIs

### 2.1 Models & Persisted Artifacts

| Artifact | Actual Implementation | Training Script | Status / Findings |
|---|---|---|---|
| `models/model.joblib` | `sklearn.svm.SVC(C=2.0, kernel="rbf", probability=True, class_weight="balanced")` | `scripts/train_ml_rigor.py` | **Serving model** (replaced custom `SupportVectorMachineOvR` from `backend/ml_engine.py`). Pickled in sklearn `1.9.1`. |
| `models/preprocessor.joblib` | Custom `backend.ml_engine.PreprocessingPipeline` (median imputer + z-score scaler) | `scripts/generate_data_and_train.py` | Fitted on a shuffled 80% split (`random_state=42`), then reused globally in `train_ml_rigor.py` (**leakage**). |
| `models/model_metadata.json` | JSON recording `Support Vector Machine`, CV macro-F1 selection, held-out metrics | `scripts/train_ml_rigor.py` | Reports Accuracy `0.8417`, Macro-F1 `0.7940`, Weighted-F1 `0.8447`, Macro OVR ROC-AUC `0.9668`. |
| `models/material_classifier.joblib` | `sklearn.ensemble.RandomForestClassifier(n_estimators=120, class_weight="balanced")` | `backend/advanced.py` (`train_material_classifier`) | Trained on all 320 rows of `data/processed/image_features.csv` (ignoring `image_split.csv` train/test split!). Pickled in sklearn `1.8.0`. |
| `web/public/classifier.json` | Exported RBF SVM support vectors, dual coefficients, scaler means/stds | `scripts/export_browser_model.py` | Reproduces SVC majority-vote label in `web/src/services/risk.mjs` (no calibrated probabilities, no XAI). |
| `yolov8n.pt` | Stock Ultralytics YOLOv8 Nano (COCO 80 classes) | Pretrained external weights | Disabled by default (`TALUS_YOLO_ENABLED=false`); falls back to `texture_screen`. |
| `backend/ml_engine.py` custom models | `MultiClassLogisticRegression`, `SupportVectorMachineOvR`, `DecisionTreeClassifier`, `RandomForestClassifierModel`, `GradientBoostingClassifierModel` | `scripts/generate_data_and_train.py` | **Unused at serving time** (superseded by `sklearn.svm.SVC` via `train_ml_rigor.py`), though `PreprocessingPipeline` and `ModelExplainer` are still used in production. |

### 2.2 Datasets & Data Provenance (Synthetic vs. Real-World)

**Real-world geotechnical data bundled:** **None (0 records).**

| File | Rows | Origin | Ground-Truth / Limitations |
|---|---|---|---|
| `data/raw/slope_monitoring_synthetic.csv` | 1,200 | **Synthetic** (`scripts/generate_data_and_train.py`) | 10 sectors (`S1`–`S10`), 14 features + `risk_class`/`risk_label`. Heavy class imbalance: Critical `554`, High `405`, Moderate `211`, Low `30`. Mean FoS in processed data is `0.53` (most generated slopes are physically unstable). Records are i.i.d. random draws, not continuous time series. |
| `data/raw/slope_monitoring_raw_field.csv` | 1,245 | **Synthetic** (`scripts/generate_raw_data.py`) | Derived from `slope_monitoring_synthetic.csv` with injected faults (~3% random missingness, 45 duplicates, `-999` sentinel, negative rainfall, `10x` angle typos, `12x` deformation spikes, mixed date/text formats). **Not real field telemetry.** |
| `data/processed/cleaned_features.csv` | 1,200 | **Synthetic** (`scripts/preprocessing.py` or `generate_data_and_train.py`) | Cleaned 1,200-row copy. Note: `preprocessing.py` imputes `pore_pressure_kpa` via OLS on complete rows of the full table and `deformation_rate_mm_day` via global median ratio before any CV split. |
| `data/raw/rock_soil_properties.csv` / `data/processed/rock_soil_clean.csv` | 488 raw / 480 clean | **Synthetic** (`scripts/generate_raw_data.py`) | 8 material classes (60 samples each) drawn from illustrative normal distributions, plus injected unit/typo/missingness faults. |
| `data/raw/images/*` & `data/processed/image_features.csv` | 320 images (40 × 8 classes) | **Procedural Synthetic** (`scripts/generate_images.py`) | 128×128 NumPy/SciPy procedural textures (fBm noise, Voronoi polygons, sinusoids), NOT real rock/bench photographs. |
| NASA Global Landslide Catalog (`scripts/download_nasa_glc.py`) | 0 bundled | External candidate inventory | Event inventory only (lat/lon/date); lacks mine FoS/risk labels. Historical export URL returned HTTP 404 per `docs/DATA_CARD.md`; license unverified. |

### 2.3 Preprocessing Pipeline Audit

- `scripts/preprocessing.py`:
  - Good practices: logs cell-level edits to `data/processed/slope_cleaning_audit_log.csv`, retains statistical `3*IQR` outliers instead of clipping extreme hazards, preserves structural `NaN` for soil RQD/GSI.
  - Leakage risks: fits OLS regression (`pore_pressure_kpa ~ groundwater_level + rainfall_mm`), global medians, and kinematic ratio (`displacement_mm / deformation_rate_mm_day`) across the **entire 1,200-row dataset** before train/test splitting.
- `backend/ml_engine.py` (`PreprocessingPipeline`):
  - Fits per-feature medians, means, and stds on `fit()` and applies them in `transform()`.
  - **Critical bug in evaluation (`scripts/train_ml_rigor.py`):** Loads the single globally persisted `models/preprocessor.joblib` and calls `Xs = oldprep.transform(df)` *before* 5-fold StratifiedKFold CV, 80/20 holdout, and `S9`/`S10` sector holdout. Consequently, fold-level validation and sector holdouts leak normalization/imputation statistics from held-out splits.

### 2.4 Physics Calculations Audit

- **Production Physics (`backend/physics.py`):**
  - Extended infinite-slope Mohr-Coulomb limit-equilibrium model:
    - $\sigma_n = (\gamma H + q)\cos^2\beta$, $\sigma_n' = \max(0.1,\; \sigma_n - u)$
    - $\tau_f = c' + \sigma_n' \tan\phi'$, $\tau_m = (\gamma H + q)(\sin\beta\cos\beta + k_c)$, where $k_c = 0.015 \cdot \text{blast\_intensity}$ if `recent_blasting == 1` else `0`.
  - **Limitations:** Assumes an infinite planar failure surface at vertical depth $H$ parallel to the slope face; uses `max(0.1, sigma_n - u)` clamping (which prevents negative effective stress but masks liquefaction/tension regimes); uses an uncalibrated empirical blast constant (`0.015`); does not propagate sensor/parameter uncertainty.
- **Research Physics (`backend/research.py`):**
  - Implements `bishop_simplified`, `janbu_simplified` (uncorrected), `hoek_brown_equivalent_mc`, `kinematic_planar_feasible`, `green_ampt_infiltration_mm`, `monte_carlo_probability_of_failure`, `form_hlrf`, `sample_correlated_random_field`.
  - **Status:** Unit tests verify monotonicity and boundary checks, but **zero published geotechnical benchmark problems** (e.g., ACADS, Duncan & Wright, Fredlund & Krahn) have been reproduced or verified (`docs/PHYSICS_VALIDATION.md`). Furthermore, `backend/main.py` `/research/*` endpoints are completely disconnected from the production `/predict` workflow and the React frontend.

### 2.5 Research Modules & Explainability Audit

1. **Target Leakage / Circularity (`scripts/audit_synthetic_labels.py`):**
   - Synthetic `risk_score` is a linear combination of `1.5/max(0.4, FoS)`, `deformation_rate_mm_day`, `pore_pressure_kpa`, and `blast_intensity * recent_blasting`, plus `Normal(0, 0.08)` noise.
   - All 5 inputs are direct ML features (`direct_input_overlap_count = 5`), giving 90.42% accuracy (macro-F1 0.8557) for the noise-free rule alone.
2. **Explainability Correspondence (`backend/ml_engine.py`, `scripts/generate_shap_explanations.py`):**
   - **Serving API (`/predict`):** `ModelExplainer.explain_instance()` perturbs the *actual serving model* (`models/model.joblib`, SVC) one feature at a time by replacing `x[idx]` with `background_X` mean (`bg_mean[idx]`), computing `current_prob - perturbed_prob`. Note: `importance_weight` falls back to uniform `1/14` because `sklearn.svm.SVC(kernel="rbf")` has neither `coef_` nor `feature_importances_`. Single-feature mean replacement ignores feature correlations (e.g., changing `pore_pressure_kpa` without recomputing `factor_of_safety`).
   - **Offline SHAP (`scripts/generate_shap_explanations.py` & `train_ml_rigor.py`):** Fits a *separate* `RandomForestClassifier` for `TreeExplainer` SHAP plots (`ml_rigor_shap_*.png`), because SVC is non-tree. Thus, the SHAP charts do **not** explain the serving RBF-SVM.
3. **Sensor Health & Cleaning (`backend/research.py`):**
   - `score_sensor_health` and `filter_sensor_series` exist as standalone research endpoints (`/research/sensor-health`, `/research/sensor-clean`) using simple range bounds and global MAD + linear interpolation. They are **not** integrated into `/predict`, do not detect drift, stuck sensors, noise bursts, cross-sensor conflicts, or communication failures, and cannot distinguish environmental events from sensor faults.
4. **Uncertainty & Abstention (`backend/research.py`):**
   - `conformal_prediction_sets` and `abstention_curve` exist as standalone offline functions/endpoints (`/research/conformal`, `/research/abstention-curve`). They are **not** integrated into `/predict`, and no Brier score, ECE, temperature scaling, or epistemic/aleatoric/reliability decomposition is computed during inference.

---

## 3. Incomplete, Duplicated, Disconnected & Unused Modules

| Category | Module / File | Issue |
|---|---|---|
| **Broken / No-op logic** | `backend/tta_engine.py` (L111–118) | `source_mean` and `target_mean` are both computed on `X_std`, making covariate alignment an exact identity no-op (`X_adapted == X_std`). Also labels unseen mine classes using only `FoS` thresholds instead of the multi-factor label rule. |
| **Schema mismatch + fake fallback** | `web/src/components/AdaptiveML.jsx` | Reads `s.baseline_pred`, `s.adapted_pred`, `s.actual`, `s.status`, `s.bench`; backend returns `unadapted_pred`, `tta_adapted_pred`, `true_label`, `tta_corrected`. Hardcoded fake metrics (`68.4% -> 84.6%`) on catch. |
| **Schema mismatch + fake fallback** | `web/src/components/VisionYolo.jsx` | Reads `det.class_name` and `det.bbox`; backend returns `det.label` and `det.box`. Static hardcoded lithology table (Quartzite/Saprolite/Sandstone) unrelated to the 8 trained classes (`Granite`, `Basalt`, etc.). |
| **Duplicated prediction logic** | `web/src/services/risk.mjs` + `web/public/classifier.json` + `Investigation.jsx` | Duplicates FoS equation and RBF-SVM pairwise voting in client-side JS despite `README.md` stating prediction logic is backend-only. |
| **Unused / Orphaned React files** | `MineControlRoom.jsx`, `SectorAnalysis.jsx`, `MohrCoulomb3D.jsx`, `PitMesh3D.jsx`, `Navigation.jsx`, `Sidebar.jsx`, `StreamlitHeader.jsx`, `TopBar.jsx` | Present in `web/src/components/` but never imported or rendered by `web/src/App.tsx`. |
| **Stub / Generic React pages** | `web/src/components/EnterprisePages.jsx` | 10 routes (`Data Intelligence`, `Risk Timeline`, `Model Performance`, `Explainable AI`, `ML Rigor`, `Research Documentation`, `Reports`, `Activity History`, `Settings`, `System Health`) all render the same 4 summary cards + sector list; no charts, SHAP/rigor tables, PDF links, or audit log table are rendered. |
| **Unreachable via sidebar** | `web/src/App.tsx` | 5 routes in `APP_MODULES` (`Sector Analysis`, `Emergency & TARP`, `Adaptive ML & TTA`, `Worker Safety & Risk Zones`, `AI Vision & YOLO`) are omitted from sidebar `groups`. |
| **Dual frontends** | `frontend/app.py` (111 KB Streamlit) vs. `web/` (React) | Both coexist; `docker-compose.yml` builds Streamlit (`Dockerfile.frontend`), while `Dockerfile.backend` and `render.yaml`/`vercel.json` serve React (`web/dist`). |
| **Data leakage in material model** | `backend/advanced.py` (`train_material_classifier`) | Fits on 100% of `image_features.csv` rather than `split == 'train'` from `image_split.csv`. |
| **Unverified CV / Whisper crash** | `backend/whisper_engine.py`, `backend/yolo_detector.py` | `faster_whisper` segfaults (`access violation`) on local Python 3.11; YOLO crack detection is a naive edge-count bounding box with hardcoded `0.88` confidence. |

---

## 4. Documentation vs. Implementation Inconsistencies

1. **`README.md` vs. `web/src/services/risk.mjs`**: `README.md` claims *"the dashboard does not contain a hidden copy of the prediction logic"*, yet `Investigation.jsx` runs `assess()` locally in browser JS via `risk.mjs` and `classifier.json`.
2. **`backend/advanced.py` (`parse_assistant`) vs. `results/ml_rigor_summary.json`**: The assistant states *"removing FoS still achieves strong Macro-F1 (0.802)"*, whereas `results/ml_rigor_summary.json` records `"Without Factor of Safety": macro_f1 = 0.7354` (accuracy `0.7542`).
3. **`README.md` (`POST /assistant/whisper`) & `backend/advanced.py` (`get_simulated_workers`)**: `README.md` lists 15 new endpoints (omitting `/assistant/whisper`, `/yolo/detect`, `/simulate/tta`, `/tta/profiles`, `/simulate/telemetry`, `/research/*`, `/auth/*`). `WorkerSafety.jsx` fallback hardcodes different worker names (`David Kim`, `Tariq`, `Aisha`) than `backend/advanced.py` (`Priya`, `Suresh`, `Rajesh`, `Auto-HT-09`).
4. **Deployment docs vs. Docker Compose**: `README.md` and `run_frontend.py` target React on `:3000`, whereas `docker-compose.yml` still mounts `Dockerfile.frontend` (Streamlit on `:8501`).
5. **Version string**: `backend/main.py` already declares `VERSION = "3.0.0"`, even though the trust-aware, uncertainty-quantified, and temporal research architecture of TALUS 3.0 has not yet been built.

---

## 5. Baseline Verification Results (Observed)

- **Python 3.13.3 (`C:\Users\nallu\AppData\Local\Programs\Python\Python313\python.exe`)**:
  - `python -m pytest -v -k "not frontend" ...` → **44 passed** in 17.75s (5 warnings: Starlette `httpx` deprecation + `sklearn` `1.9.1`/`1.8.0` → `1.6.1` unpickle warnings).
  - `python -m pytest -v tests/test_frontend_visualizations.py` → **3 passed** in 20.08s.
  - **Total verified baseline:** **47 / 47 pytest tests passing** under Python 3.13.
- **Python 3.11.0 (default `python` on PATH)**:
  - Bare `pytest` fails collection on 4 test files (`ModuleNotFoundError: No module named 'backend'` / `'scripts'`) because `pytest.exe` omits CWD from `sys.path`.
  - `python -m pytest` crashes with a Windows access violation in `faster_whisper` (`test_whisper_assistant_endpoint`) and hangs on `test_websocket_receives_generated_synthetic_sensor_records`.
- **Node / Web (`web/`)**:
  - `npm run typecheck` and `npm run lint` failed locally because `tsc` and `oxlint` are not installed (`web/node_modules` missing).
