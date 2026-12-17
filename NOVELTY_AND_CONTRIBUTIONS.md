# NOVELTY AND CONTRIBUTIONS — Establishing Actual Technical Scope

**Academic Integrity Commitment:** Individual building blocks in TALUS 3.0—Kalman filtering, CUSUM change points, split-conformal prediction, Platt scaling, Random Forest / GBDT monotonic constraints, Limit-Equilibrium slope stability, and Fukuzono inverse-velocity screening—are **established methods in the scientific literature**, NOT original inventions of this project.

TALUS 3.0 makes an **applied, systems-level engineering and empirical integration contribution**: designing, implementing, audit-correcting, and benchmarking a cohesive **Trust-Aware Physics-Informed Mine Slope Risk Prototype** explicitly engineered to degrade safely under unreliable sensors.

---

## 1. Established Literature vs. Actual TALUS 3.0 Contributions

| Component | Already Established in Literature | Actual TALUS 3.0 Contribution (What Was Built & Validated Here) |
|---|---|---|
| **Sensor Fault & Env-Event Disambiguation** | Kalman innovation residuals, CUSUM, MAD outlier filtering, SHM sensor validation | Integrated **6-axis explainable channel reliability** ($r_s \in [0, 1]$: completeness, communication, plausibility, stability, Kalman-CUSUM drift, cross-sensor hydro-kinematic coherence) distinguishing coherent storms/creep (`0.000` env-FP on benchmark) from uncorroborated single-sensor faults (`1.000` F1), plus a **real-world CC-BY-4.0 Gradenbach audit** revealing multi-year domain-shift limits. |
| **Reliability-Weighted Risk Prediction & Uncertainty** | Split conformal prediction, calibration/ECE, selective classification, Monte Carlo error propagation | Demonstrated mathematically unsound nature of multiplying probabilities by $r_s$, replacing it with **fault-augmented reliability conditioning + MC sensor perturbation through nonlinear FoS + bootstrap epistemic variance + tri-source decomposition + `SENSOR_HOLD` abstention**, statistically outperforming raw and cleaned-only baselines across 10 OOD/fault conditions ($p < 10^{-11}$). |
| **Physics-Informed ML & Published Benchmarks** | Skempton & DeLory (1957), ACADS EX1a Bishop (1989), Fredlund & Krahn (1977), monotonic GBDT | Reconciled repo benchmark accuracy (`5/5` published cases passed) and built **`MonotonicOrdinalPIMLClassifier`** (cumulative-link monotonic cascade $P(Y \ge k \mid x)$), lifting geotechnical directional consistency from `0.9358 -> 1.0000` after identifying and fixing an upstream CSV stale-FoS bug. |
| **Trust-Gated Temporal Early Warning** | Fukuzono (1985) $1/v$, Carlà et al. (2017), Green-Ampt infiltration, API | Combined per-channel reliability gating (`rate_rel < 0.60`, `u_rel < 0.55`, `overall_rel < 0.55`), Green-Ampt + API hydrology, and guarded $1/v$ ($R^2 \ge 0.70$), cutting causal walk-forward storm/fault false alarms to `0.0000` while explicitly exposing the `21.2`-step latency tradeoff. |
| **Repository Rigor & Honest Audit Fixes** | ML leakage prevention & honest capability reporting | Eliminated pre-split preprocessing & vision train/serve GLCM leakage (`0.7188 -> 0.9531` synthetic material test accuracy), fixed identity no-op in `tta_engine.py`, separated COCO YOLOv8 from morphological surface screening, and built an end-to-end **FastAPI + React/TS** control room with interactive fault simulation and mandatory human-review disclosures. |

---

## 2. Summary of Actual Scope

TALUS 3.0 should be cited as a **reproducible applied ML engineering & geotechnical decision-support benchmark system**, demonstrating empirically that reliability-aware sensor gating + calibrated conformal uncertainty significantly strengthens slope-risk robustness over conventional black-box pipelines—while transparently documenting unvalidated sim-to-real mining gaps.
