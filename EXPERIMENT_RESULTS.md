# EXPERIMENT RESULTS (`EXPERIMENT_RESULTS.md`)

All metrics below are reproduced verbatim from persisted experiment JSON/CSV outputs executed under Python 3.13.3 (`results/*.json`, `results/*.csv`).

---

## 1. Sensor Trust Engine — Synthetic Fault vs. Environmental Event Benchmark
*(Source: `results/sensor_trust_benchmark.json`, `N = 135` windows across 9 scenarios)*

| Detector | Accuracy | Precision | Recall | F1 Score | Env-Event False-Fault Rate |
|---|---:|---:|---:|---:|---:|
| Global MAD Baseline | 0.7704 | 0.8491 | 0.8571 | 0.8531 | **1.0000** |
| Rolling-Window MAD | 0.6815 | 0.8229 | 0.7524 | 0.7861 | **1.0000** |
| Isolation Forest (Unsupervised) | 0.4370 | 0.7377 | 0.4286 | 0.5422 | **1.0000** |
| **TALUS 3.0 Sensor Trust Engine** | **1.0000** | **1.0000** | **1.0000** | **1.0000** | **0.0000** |

Per-scenario mean reliability under TALUS 3.0: `normal = 1.0000`, `genuine_storm_creep = 1.0000`, `burst_missing = 0.5822`, `sudden_spike = 0.6948`, `sensor_drift = 0.7704`, `noise_burst = 0.4961`, `stuck_sensor = 0.6655`, `implausible_value = 0.8730` (`min = 0.5400`), `cross_sensor_conflict = 0.4193`.

---

## 2. Ten-Condition Stress, Group-CV & Storm-OOD Evaluation
*(Source: `results/condition_comparison_10x4.csv` & `results/rigorous_evaluation_suite.json`, full OOF `1,200` rows for Conds 1–9; `283` OOD rows for Cond 10. Snapshot fault detection across Conds 1–8: **Precision `0.9879`, Recall `1.0000`, Normal FPR `0.0858`**)*

| Condition | Model A (Raw) Acc / Brier / CritRec | Model B (Cleaned) Acc / Brier / CritRec | Model C/D (Trust+UQ) Acc / Brier / CritRec / FNR | Model D Abstain / Accepted Acc / Cov | Wilcoxon $p$ (D vs A / B) |
|---|---:|---:|---:|---:|---|
| 1. `normal` | 0.8442 / 0.2517 / 0.8953 | 0.8442 / 0.2517 / 0.8953 | **0.8608 / 0.2064 / 0.9260 / 0.0740** | 0.42% / 0.8628 / 93.25% | 4.08e-38 / 4.08e-38 |
| 2. `random_missing` | 0.8033 / 0.3099 / 0.8917 | 0.8425 / 0.2546 / 0.8953 | **0.8550 / 0.2076 / 0.9242 / 0.0758** | 10.42% / 0.8577 / 93.58% | 1.82e-44 / 1.23e-34 |
| 3. `burst_missing` | 0.8042 / 0.3053 / 0.8773 | 0.8342 / 0.2641 / 0.8881 | **0.8550 / 0.2134 / 0.9332 / 0.0668** | 100.0% / — / 94.33% | 1.55e-32 / 1.27e-24 |
| 4. `gaussian_noise` | 0.6425 / 0.5455 / 0.7906 | 0.8025 / 0.3092 / 0.8664 | **0.8367 / 0.2360 / 0.9152 / 0.0848** | 95.42% / **0.9273** / 94.67% | 4.77e-46 / 2.13e-18 |
| 5. `sudden_drift` | 0.7092 / 0.4657 / 0.9856 | 0.7092 / 0.4657 / 0.9856 | **0.7317 / 0.4094 / 0.9874 / 0.0126** | 3.67% / 0.7258 / 82.83% | 1.40e-17 / 1.40e-17 |
| 6. `stuck_sensor` | **0.8358** / 0.2723 / 0.9477 | 0.8325 / 0.2772 / 0.9477 | 0.8350 / **0.2500 / 0.9603 / 0.0397** | 100.0% / — / 91.75% | 2.35e-20 / 6.72e-22 |
| 7. `implausible_values` | 0.4617 / 0.9243 / 1.0000 | 0.8433 / 0.2529 / 0.8935 | **0.8642 / 0.2073 / 0.9278 / 0.0722** | 0.50% / 0.8643 / 93.50% | 2.73e-125 / 3.59e-35 |
| 8. `multi_sensor_failure` | 0.4617 / 0.9243 / 1.0000 | 0.7608 / 0.3930 / 0.9747 | **0.8117 / 0.2798 / 0.9639 / 0.0361** | 100.0% / — / 91.75% | 2.00e-125 / 1.12e-24 |
| 9. `unseen_sectors_group_cv` | 0.8433 / 0.2546 / 0.9025 | 0.8433 / 0.2546 / 0.9025 | **0.8650 / 0.2022 / 0.9152 / 0.0848** | 0.17% / 0.8656 / 93.17% | 2.37e-40 / 2.37e-40 |
| 10. `unseen_env_storm_regime` | 0.7527 / 0.4198 / 0.9714 | 0.7527 / 0.4198 / 0.9714 | **0.8657 / 0.2077 / 0.9429 / 0.0571** | 2.47% / 0.8659 / 94.35% | 5.12e-12 / 5.12e-12 |

*McNemar Accuracy Significance (D vs A):* $p \le 2 \times 10^{-6}$ on `random_missing`, `burst_missing`, `gaussian_noise`, `implausible_values`, `multi_sensor_failure`, and `unseen_env_storm_regime` ($p = 9 \times 10^{-6}$); $p = 0.0086$ on `sudden_drift`; $p = 0.0221$ on `unseen_sectors_group_cv`; non-significant on `normal` ($0.0901$) and `stuck_sensor` ($1.0$).

---

## 3. Monotonic PIML & Walk-Forward Temporal Early Warning
*(Source: `results/piml_and_temporal_benchmark.json`)*

- **5-Fold OOF PIML Comparison:** `1_Physics_Only_FoS` (Acc `0.7417`, Brier `0.4168`, Monotonicity `0.9983`), `2_Conventional_ML_No_FoS` (`0.8250`, `0.2794`, `0.9183`), `3_Existing_Physics_Plus_ML` (`0.8567`, `0.2339`, `0.9358`), **`4_TALUS3_Monotonic_PIML` (Acc `0.8725`, Macro-F1 `0.8156`, Critical Recall `0.9386`, Brier `0.1802`, ECE `0.0132`, Monotonicity `1.0000`)**.
- **Walk-Forward Temporal Benchmark (`60` synthetic episodes):**
  - `Static_Velocity_Threshold`: Recall `1.0000`, Precision `0.5000`, F1 `0.6667`, Sensor-Fault FA `1.0000`, Mean Lead `15.67` steps, Delay `19.33` steps.
  - `Raw_CUSUM_Velocity`: Recall `1.0000`, Precision `0.3409`, F1 `0.5085`, Storm FA `1.0000`, Sensor-Fault FA `0.9333`, Mean Lead `29.33` steps, Delay `5.67` steps.
  - **`TALUS3_Trust_Gated_Temporal`:** Recall **`1.0000`**, Precision **`1.0000`**, F1 **`1.0000`**, Storm FA **`0.0000`**, Fault FA **`0.0000`**, Mean Lead **`13.80` steps**, Delay **`21.20` steps**.

---

## 4. Real-World Gradenbach Telemetry & Computer Vision Audits
- **Gradenbach CC-BY-4.0 (`results/gradenbach_real_world_validation.json`):** Detected real `9999` sentinels (`0.9287`), classified the `1999-02-09` `-288.1 cm` extensometer reset as **`UNTRUSTED` (`0.1629`)**, and scored clean 2005 borehole series **`TRUSTED` (`1.0000`)**. On 24 non-stationary weekly/biweekly snowmelt windows without rain sensors (`168` total cases), TALUS 3.0 flagged `1.0000` recall (`0.9260` F1) but `0.9583` clean FP (zero-shot domain mismatch).
- **Computer Vision (`results/cv_validation_benchmark.json`):** Eliminating GLCM train-serve mismatch & split leakage raised held-out synthetic material test accuracy from `0.7188 -> 0.9531` (`256 train / 64 test`). Morphological structural screening (`N=80` procedural images) achieved `1.0000` recall on linear cracks (`0.0000` intact rock FP, `0.4651` crack precision due to moist weathering edge overlap) vs. `0.0000` recall for the legacy `edges > 90` rule.
