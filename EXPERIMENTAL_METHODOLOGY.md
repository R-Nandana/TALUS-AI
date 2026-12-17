# EXPERIMENTAL METHODOLOGY (`EXPERIMENTAL_METHODOLOGY.md`)

All experiments use fixed random seeds (`42`, `2026`), scikit-learn `Pipeline` encapsulation inside every CV fold (eliminating pre-split normalization/imputation leakage), and persisted JSON/CSV artifacts generated directly by executable scripts.

---

## 1. Reproducible Experiment Scripts & Outputs

| Benchmark Track | Script | Outputs Persisted |
|---|---|---|
| Synthetic Circularity Audit | `scripts/audit_synthetic_labels.py` | `results/synthetic_label_audit.json` |
| Sensor Trust Fault-vs-Storm Benchmark (135 scenarios) | `scripts/evaluate_sensor_trust.py` | `results/sensor_trust_benchmark.json`, `results/sensor_trust_benchmark.csv` |
| Trust-Aware Prediction & UQ Benchmark (5-fold CV) | `scripts/evaluate_trust_prediction.py` | `results/trust_prediction_benchmark.json`, `results/trust_prediction_benchmark.csv` |
| Published Physics + PIML + Temporal Early Warning | `scripts/evaluate_piml_and_temporal.py` | `results/piml_and_temporal_benchmark.json`, `results/piml_model_comparison.csv`, `results/temporal_early_warning_benchmark.csv` |
| Real-World CC-BY-4.0 Gradenbach Validation | `scripts/evaluate_real_world_gradenbach.py` | `results/gradenbach_real_world_validation.json` |
| Full 10-Condition Stress, Ablation, Sensitivity & Significance | `scripts/evaluate_rigorous_suite.py` | `results/rigorous_evaluation_suite.json`, `results/condition_comparison_10x4.csv`, `results/ablation_study.csv`, `results/sensitivity_analysis.csv` |
| Computer Vision Leakage & Morphological Screen Audit | `scripts/evaluate_cv_validation.py` | `results/cv_validation_benchmark.json` |

---

## 2. Ten Experimental Evaluation Conditions (Phase 8)

Evaluated strictly out-of-fold (`scripts/evaluate_rigorous_suite.py`):
- **Conditions 1–8 (5-fold Stratified CV, all `1,200` OOF rows per condition):**
  1. `normal`: clean local context window.
  2. `random_missing`: 2 random dynamic sensors corrupted (`50%` trailing dropout + missing current sample).
  3. `burst_missing`: 6 consecutive trailing dropouts on `pore_pressure_kpa` or `deformation_rate_mm_day`.
  4. `gaussian_noise`: severe trailing random shocks ($\pm 1.8 \sigma_{\text{col}}$).
  5. `sudden_drift`: linear ramp `+12 kPa/step` ending at `+120 kPa` on `pore_pressure_kpa`.
  6. `stuck_sensor`: frozen pore-pressure reading across trailing 8 steps (`+45 kPa` offset).
  7. `implausible_values`: `-999 kPa` pore pressure and `-30 mm` rainfall.
  8. `multi_sensor_failure`: simultaneous burst dropout + `-999` sentinel + constant `12.3456` radar rate + negative rainfall.
- **Condition 9 (`unseen_sectors_group_cv`):** 5-fold `GroupKFold` partitioned by `sector_id` (`S1`–`S10`, 1,200 OOF rows), verifying zero shared sectors across train and test.
- **Condition 10 (`unseen_env_storm_regime`):** Hydrological OOD holdout training strictly on `rainfall_mm <= 28.0` and evaluating on unseen storm records `rainfall_mm > 28.0` (`283` test rows).

---

## 3. Models Compared & Metrics Tracked

- **Model A (`A_Ordinary_Baseline`):** Calibrated RBF-SVC fitted inside each fold, fed raw corrupted inputs and raw FoS.
- **Model B (`B_Cleaned_Data_Baseline`):** Identical calibrated RBF-SVC fed Kalman/trust-cleaned inputs + recomputed FoS (no reliability features or abstention).
- **Model C (`C_Trust_Aware_Classifier`):** Fault-augmented calibrated classifier over `14` cleaned features + `6` reliability features marginalized over Monte Carlo sensor uncertainty draws.
- **Model D (`D_TALUS3_Trust_UQ_Abstain`):** Model C + bootstrap epistemic ensemble + tri-source uncertainty decomposition + split-conformal prediction sets ($\alpha = 0.10$) + `ABSTAIN / SENSOR_HOLD` safety gate.

**Metrics Reported:** Accuracy, Macro Precision, Macro F1, Critical Recall (`y==3`), Critical FNR (`1 - Critical Recall`), Critical Precision, Multiclass Brier Score, Expected Calibration Error (ECE), Prediction-Set Coverage, Mean Set Size, Abstention Rate, Accepted-Only Accuracy / Macro-F1 / Critical Recall, Degradation Delta ($\Delta$ vs. Condition 1 Normal), Fault Detection Precision & Recall, Temporal Mean Warning Lead Steps & Detection Delay, Paired Wilcoxon Signed-Rank Test ($p$ on per-sample Brier), Exact Binomial McNemar Test ($p$ on paired correctness), and Bootstrap 95% CIs.
