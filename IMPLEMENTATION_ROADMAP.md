# TALUS 3.0 — Phased Implementation Roadmap (Phase 1)

This roadmap translates the Phase 1 audit and gap analysis into a controlled, verifiable execution plan. No subsequent phase will begin until the current phase passes its verification gates.

---

## Phase Sequence & Dependencies

```text
Phase 1: Audit & Roadmap (COMPLETE)
   │
   ▼
Phase 2: Sensor Trust Intelligence Engine
   │  (Completeness, physical bounds, drift, stuck, noise, Kalman/CUSUM, cross-sensor coherence,
   │   environmental event vs. instrumentation fault separation, explainable reliability r_s in [0,1])
   ▼
Phase 3 & Phase 4: Trust-Aware Risk Prediction + Uncertainty Quantification & Abstention
   │  (Leak-free CV pipelines, 4-way model comparison A/B/C/D, calibrated probabilities,
   │   conformal prediction sets, epistemic/aleatoric/sensor-reliability uncertainty decomposition,
   │   confidence-aware abstention gate)
   ▼
Phase 5 & Phase 6: Physics-Informed ML & Published Benchmarks + Temporal Risk Intelligence
   │  (Reproduce published slope benchmarks, MC uncertainty propagation, physics-consistency &
   │   monotonicity checks, temporal sequence engine, change-point/velocity/infiltration lag,
   │   lead-time vs. false-alarm evaluation)
   ▼
Phase 7 & Phase 8: Real-World Validation Audit + Rigorous Fault-Injection Experimental Suite
   │  (Public dataset survey/provenance, 10-condition stress suite, ablations, group/sector CV,
   │   statistical significance tests, fixed seeds, honest reporting)
   ▼
Phase 9: Computer Vision Audit & Geological Hazard Module
   │  (Fix material classifier train/test leakage, remove misleading YOLO metrics, evaluate real vs.
   │   synthetic image capabilities for crack/surface/material indicators)
   ▼
Phase 10: Control Room Application Integration (FastAPI + React + TypeScript)
   │  (Integrate trust-aware + abstention response contract, sensor health panel, uncertainty breakdown,
   │   fault simulator, real EnterprisePages charts/logs, fix AdaptiveML/VisionYolo schemas, clean dead UI)
   ▼
Phase 11 & Phase 12: Literature Review & Reproducible Research Package
      (Verified bibliography & comparison table, 12 final research markdown deliverables,
       reproducible experiment runner & artifacts)
```

---

## Detailed Phase Plan & Verification Gates

### Phase 2 — Sensor Trust Intelligence Engine
- **Modules to create/update:** `backend/sensor_trust.py` (new), unit/fault-injection tests `tests/test_sensor_trust.py`.
- **Technical design:**
  - Per-sensor diagnostics across 6 axes: (1) Completeness & communication status (dropout/gap length), (2) Physical plausibility bounds, (3) Temporal stability (rolling variance, stuck/constant-run detection, noise burst via robust MAD / EWMA), (4) Drift & step-shift detection (Kalman filter innovation residuals + Page–Hinkley / two-sided CUSUM), (5) Cross-sensor physical coherence (e.g., `pore_pressure_kpa` vs. `groundwater_level` + `rainfall_mm`; `displacement_mm` vs. integral of `deformation_rate_mm_day`), (6) **Event vs. Fault disambiguation** (corroborated multi-sensor shift = genuine environmental/geotechnical change; isolated uncorroborated anomaly or physical impossibility = instrumentation fault).
  - Transparent, decomposable reliability score $r_s \in [0, 1]$ per sensor and aggregate system reliability, plus human-readable issue explanations.
- **Gate:** Fault-detection precision/recall benchmark on controlled fault injections (missing, consecutive missing, noise, drift, stuck, spike, cross-sensor conflict, genuine storm/creep event) passes with zero false fault flags on genuine coherent environmental transitions.

### Phase 3 & Phase 4 — Trust-Aware Risk Prediction, Uncertainty & Abstention
- **Modules to create/update:** `backend/trust_predictor.py` (or clean extension of `backend/predictor.py`), `backend/uncertainty.py`, `backend/schemas.py`, tests.
- **Technical design:**
  - Fix preprocessing leakage: fit imputer + scaler + probability calibrator **strictly inside each CV fold** (`sklearn.pipeline.Pipeline`).
  - Compare 4 architectures: (A) baseline raw-input model, (B) cleaned/Kalman-imputed input model, (C) reliability-aware model (reliability features + covariance/uncertainty-aware weighting without invalid naive probability multiplication), (D) uncertainty-aware model with conformal prediction sets and multi-source abstention.
  - Decompose uncertainty into: **Model (epistemic)** (bootstrap/ensemble variance), **Data (aleatoric)** (predictive entropy / margin), and **Sensor reliability** (propagated input uncertainty from untrusted sensors via Monte Carlo over degraded channels).
  - Implement abstention gate returning explicit `ABSTAIN / REQUEST_INSPECTION` when reliability or conformal/confidence criteria fail.
- **Gate:** Verify Brier score, ECE, conformal coverage ($1-\alpha$), and reduced critical-class false negatives / safe abstention under sensor faults.

### Phase 5 & Phase 6 — Physics-Informed ML & Temporal Risk Intelligence
- **Modules to create/update:** `backend/physics.py`, `backend/research.py`, `backend/temporal.py`, `docs/PHYSICS_VALIDATION.md`.
- **Technical design:**
  - Validate Bishop/Janbu/infinite-slope against published textbook geotechnical benchmark problems (explicitly cited and reproduced to within numerical tolerance).
  - Propagate input/sensor uncertainty through FoS to quantify FoS confidence intervals and $P(\text{FoS} < 1.0)$.
  - Compare (1) Physics-only, (2) Conventional ML, (3) Existing Physics+ML, (4) Trust-aware Physics-Informed ML (with monotonic/consistency regularization and physics residuals).
  - Build temporal sequence generator & analysis module (Kalman state tracking, rolling velocity/acceleration, Green–Ampt rainfall-infiltration lag, CUSUM change-point, Fukuzono inverse-velocity with strict applicability guards) and evaluate detection delay, lead time, and false alarms/month.
- **Gate:** Published physics benchmarks match reference FoS; temporal early-warning benchmark runs walk-forward without future leakage.

### Phase 7 & Phase 8 — Real-World Validation & Experimental Framework
- **Modules to create/update:** `scripts/run_experiments.py`, `scripts/validate_benchmarks.py`, `data/benchmarks/`.
- **Technical design:**
  - Survey public geotechnical/slope/sensor datasets; document provenance, licenses, schemas, and limitations; evaluate any legally usable compatible dataset and explicitly state gaps where mine-specific telemetry is unavailable.
  - Run automated 10-scenario stress benchmark (normal, random missing, burst missing, Gaussian noise, drift, stuck, implausible values, multi-sensor simultaneous faults, unseen mine sectors, unseen environmental shifts), ablation study, group-by-sector CV, sensitivity analysis, and statistical significance tests with fixed seeds.
- **Gate:** All metrics in `EXPERIMENT_RESULTS.md` and `ABLATION_STUDY.md` are 100% generated by reproducible scripts.

### Phase 9 — Computer Vision Validation
- **Modules to create/update:** `backend/advanced.py`, `backend/yolo_detector.py`, `scripts/evaluate_vision.py`.
- **Technical design:**
  - Fix `train_material_classifier()` data leakage by training strictly on `image_split.csv` `train` split and reporting held-out `test` metrics.
  - Remove hardcoded/misleading YOLO mAP claims; evaluate and clearly separate COCO equipment/person detection from classical/ML crack/surface-deterioration indicators.

### Phase 10 — Professional Control Room Application
- **Modules to create/update:** `backend/main.py`, `backend/tta_engine.py`, `web/src/*`.
- **Technical design:**
  - Fix `tta_engine.py` no-op bug, `AdaptiveML.jsx` & `VisionYolo.jsx` schema mismatches, and `EnterprisePages.jsx` generic stubs.
  - Remove duplicated client-side model inference (`risk.mjs` / `classifier.json`) or route scenario evaluation through the backend API so explanations, sensor trust, uncertainty, and abstention are consistent.
  - Add Sensor Reliability & Fault Simulator panels, Uncertainty/Abstention indicators, Audit Log viewer, and explicit Synthetic Demo vs. Verified Data labeling.
  - Verify `npm run typecheck`, `npm run build`, and end-to-end API + UI tests.

### Phase 11 & Phase 12 — Literature Review & Reproducible Research Package
- **Deliverables:** All 12 required research documents (`RESEARCH_PROBLEM.md`, `LITERATURE_REVIEW.md`, `RESEARCH_HYPOTHESIS.md`, `NOVELTY_AND_CONTRIBUTIONS.md`, `DATASET_CARD.md`, `SENSOR_TRUST_METHODOLOGY.md`, `PHYSICS_VALIDATION.md`, `EXPERIMENTAL_METHODOLOGY.md`, `EXPERIMENT_RESULTS.md`, `ABLATION_STUDY.md`, `LIMITATIONS_AND_FUTURE_WORK.md`, `FINAL_RESEARCH_REPORT.md`), verified against real citations and executed experiment logs.
