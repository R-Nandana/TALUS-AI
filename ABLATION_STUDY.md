# ABLATION AND SENSITIVITY STUDY (`ABLATION_STUDY.md`)

*(Reproduced verbatim from `results/ablation_study.csv` and `results/sensitivity_analysis.csv` across `N = 8,400` pooled out-of-fold faulted evaluations from Conditions 2–8.)*

---

## 1. Component-by-Component Ablation Study (`N = 8,400`)

| Variant | Accuracy | Macro Precision | Macro F1 | Critical Recall | Critical FNR | Brier Score | ECE | Abstain Rate | Accepted Acc | Conformal Cov |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **`Full_TALUS3_With_Abstention`** | 0.8270 | 0.7884 | 0.7343 | **0.9446** | **0.0554** | **0.2577** | **0.0414** | 58.57% | 0.8172 | **0.9177** |
| `Ablation_1_No_Abstention_Gate` | 0.8270 | 0.7884 | 0.7343 | 0.9446 | 0.0554 | 0.2577 | 0.0414 | 0.00% | 0.8270 | 0.9177 |
| `Ablation_2_No_MC_Uncertainty` | **0.8287** | **0.7975** | **0.7493** | 0.9330 | 0.0670 | 0.2767 | 0.0955 | 0.00% | 0.8287 | — |
| `Ablation_3_No_Fault_Augmentation` | 0.8157 | 0.7946 | 0.7234 | 0.9229 | 0.0771 | 0.2672 | 0.0435 | 0.00% | 0.8157 | — |
| `Ablation_4_No_Rel_Features (Model_B)` | 0.8036 | 0.7548 | 0.7395 | 0.9216 | 0.0784 | 0.3167 | 0.0571 | 0.00% | 0.8036 | — |
| `Ablation_5_No_Sensor_Trust_Cleaning` | 0.7246 | 0.6732 | 0.6466 | 0.7891 | 0.2109 | 0.4412 | 0.1795 | 0.00% | 0.7246 | — |
| `Ablation_6_Raw_Baseline (Model_A)` | 0.6740 | 0.6811 | 0.5848 | 0.9275 | 0.0725 | 0.5353 | 0.1909 | 0.00% | 0.6740 | — |

### Key Ablation Takeaways
1. **Sensor Trust Cleaning (`Ablation_5 -> Full`)** is the single largest determinant of safety under faulty inputs: without trust cleaning, accuracy drops `0.8270 -> 0.7246`, Critical FNR jumps nearly 4× (`0.0554 -> 0.2109`), and Brier worsens `0.2577 -> 0.4412`.
2. **Reliability Features & Fault Augmentation (`Ablation_4 -> Ablation_3 -> Full`)** improve Critical Recall (`0.9216 -> 0.9446`), probability error (`0.3167 -> 0.2577`), and ECE (`0.0571 -> 0.0414`).
3. **MC Sensor Uncertainty Propagation Tradeoff (`Ablation_2 vs. Full`):** Removing MC marginalization preserves slightly higher argmax accuracy (`0.8287` vs. `0.8270`) and Macro-F1 (`0.7493` vs. `0.7343`), but harms probability calibration substantially (ECE **more than doubles** from `0.0414 -> 0.0955`, Brier rises `0.2577 -> 0.2767`) and drops Critical Recall (`0.9446 -> 0.9330`).
4. **Why `Full_TALUS3` accepted accuracy (`0.8172`) dips slightly below overall (`0.8270`) on pooled faults:** Under heavy `gaussian_noise`, `burst_missing`, `stuck_sensor`, and `multi_sensor_failure`, the gate abstains nearly 100%, leaving `sudden_drift` (where drift passes snapshot reliability gates more often) over-represented in the remaining accepted pool (`41.4%`). Under `gaussian_noise` alone, accepted accuracy reaches `0.9273` vs `0.8367` un-abstained.

---

## 2. Sensitivity Analysis (`results/sensitivity_analysis.csv`)

### A. Abstention Reliability Gate Sweep ($\tau_{\text{rel}}$, pooled faults)
| $\tau_{\text{rel}}$ | Abstention Rate | Accepted Accuracy | Accepted Critical Recall |
|---:|---:|---:|---:|
| `0.40` | 20.71% | 0.8285 | 0.9431 |
| `0.55` | 44.11% | 0.8219 | **0.9508** |
| `0.70` | 75.96% | 0.8623 | 0.9351 |
| `0.85` | 99.94% | 1.0000 | 1.0000 |

### B. Split-Conformal Miscoverage Sweep ($\alpha$, Fold 0 holdout)
| Target Miscoverage $\alpha$ | Target Coverage ($1-\alpha$) | Empirical Coverage | Mean Prediction Set Size |
|---:|---:|---:|---:|
| `0.05` | `0.95` | **0.9917** | `1.467` |
| `0.10` | `0.90` | **0.9333** | `1.100` |
| `0.20` | `0.80` | **0.9000** | `0.967` |

### C. Combined Noise + Drift Severity Sweep (Fold 0)
| Severity | Baseline A Acc / Brier | TALUS 3.0 Acc / Brier |
|---|---|---|
| `mild` ($\pm 0.75\sigma$ + 40 kPa drift) | 0.7917 / 0.3429 | **0.8125 / 0.2988** |
| `moderate` ($\pm 1.80\sigma$ + 120 kPa drift) | 0.6333 / 0.5964 | **0.7083 / 0.4862** |
| `severe` ($\pm 3.00\sigma$ + 220 kPa drift) | 0.5250 / 0.7810 | **0.6083 / 0.6698** |
