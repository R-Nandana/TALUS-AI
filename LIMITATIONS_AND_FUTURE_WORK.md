# LIMITATIONS AND FUTURE WORK (`LIMITATIONS_AND_FUTURE_WORK.md`)

## 1. Documented Scientific & Engineering Limitations

1. **Synthetic Tabular Circularity & Absence of Real Open-Pit Failure Truth:**
   - All ML classification (`cleaned_features.csv`) and 10-condition stress benchmarks evaluate synthetic telemetry whose labels were generated via a known linear score over five input features (`90.42%` noise-free agreement, `results/synthetic_label_audit.json`).
   - True sim-to-real operational accuracy, false-negative rates, and economic TARP utility on real operating open-pit mines remain **unvalidated**.
2. **Domain Shift Found on Real Gradenbach Telemetry (`results/gradenbach_real_world_validation.json`):**
   - While TALUS 3.0 cleanly detected documented `9999` sentinels and the `1999-02-09` extensometer reset (`UNTRUSTED`, `0.1629`), running open-pit daily hyperparameters zero-shot on 24 multi-year weekly/biweekly Gradenbach alpine windows lacking a `rainfall_mm` channel produced a **`0.9583` false-fault rate on clean real seasonal swings**. Cross-domain deployment requires cadence-normalized rates (`timestamps`), snowmelt/seasonality models, and site-calibrated `expected_noise` baselines.
3. **Gradual Piezometer Drift Vulnerability (`sudden_drift`):**
   - Under `sudden_drift` in Phase 8 (`+120 kPa` over 9 steps), `Model D` achieved `0.7317` accuracy, `82.83%` conformal coverage (below nominal `90%`), and only `3.67%` abstention because early-stage uncorroborated drift over short 12-step histories remained near the abstention gate. Multi-week baseline comparison (`t_ref = 30..60` steps) or paired-piezometer spatial redundancy is required to catch slow drift sooner.
4. **Temporal Detection Delay Tradeoff:**
   - Eliminating storm and fault false alarms (`0.0000`) raised `TALUS3_Trust_Gated_Temporal` mean detection delay on synthetic failure episodes from `5.67` steps (`Raw_CUSUM`) / `19.33` steps (`Static_Threshold`) to **`21.20` steps** (leaving `13.80` steps mean warning lead). Furthermore, real-mine time-to-failure forecasting (`guarded_inverse_velocity`) is unvalidated on actual pit collapses.
5. **Computer Vision Domain & Morphological Overlap Boundaries:**
   - Pretrained COCO `yolov8n.pt` detects only everyday objects (`person`, `truck`, `car`). Material classification (`0.9531` held-out accuracy) was trained on procedural textures (`data/raw/images`), and morphological crack screening (`0.4651` precision on procedural test cases) still experiences border overlap with sharp moisture-stain rims. Real annotated open-pit photography was not available.
6. **Simplified Physics Assumptions:**
   - Production `calculate_factor_of_safety` uses an infinite planar slip geometry and illustrative seismic coefficient (`0.015`); simplified 2D limit equilibrium is a screening tool only and cannot substitute for 3D finite-element or discontinuous rock-mechanics modeling.
7. **Frontend Browser Execution Coverage:**
   - TypeScript typechecking (`tsc --noEmit`), production Vite bundling, `oxlint`, and all 76 backend/API/endpoint checks pass; full headless Playwright end-to-end UI click-through remain unexecuted.

---

## 2. Prioritized Future Work

1. **Partner Mine Multi-Sensor Calibration Study:** Acquire site-specific historical piezometer, SSR/IBIS radar, weather station, and verified TARP/failure logs from an operating pit to calibrate `SENSOR_SPECS`, assess true sim-to-real conformal shift, and validate multi-week drift detection.
2. **Spatial Sensor Redundancy & Adaptive Baselines:** Add timestamp cadence normalization (`dt_days`) and cross-borehole spatial kriging residuals inside `sensor_trust.py` so regional alpine/seasonal water-table changes are corroborated even without precipitation telemetry.
3. **Domain-Annotated Geotechnical CV Corpus:** Fine-tune lightweight segmentation/detection heads strictly on geo-expert labelled highwall cracks, rockfalls, and seepage zones under calibrated out-of-domain lighting.
4. **3D Limit Equilibrium / Finite-Element Integration:** Couple TALUS 3.0's sensor reliability priors directly to automated probabilistic slice/FEM batch runs for critical bench sectors.
