# RESEARCH PROBLEM — Trust-Aware Physics-Informed Mine Slope Risk Intelligence

## 1. Engineering & Scientific Problem Statement

Open-pit mine slope monitoring integrates multi-source instrumentation—vibrating-wire piezometers ($u$), groundwater standpipes ($h_w$), slope stability / ground-based SAR radar ($\dot{\delta}$), wire or prism displacement ($\delta$), rain gauges ($R$), and blast vibration monitors ($B_I$)—alongside bench geometry and Mohr-Coulomb rock-mass estimates to classify operational Trigger-Action-Response Plan (TARP) risk (`Low`, `Moderate`, `High`, `Critical`).

Standard geotechnical machine-learning pipelines share a critical architectural flaw: **they implicitly assume every incoming sensor stream is healthy, aligned, and identically reliable.** In active open-pit operations, blasting shock, dust, lightning, battery dropouts, thermal drift, transducer freeze, and unverified maintenance resets routinely corrupt incoming channels. Consequently, conventional classifiers suffer three safety failures:

1. **Silent Catastrophic Probability Distortion:** Physically implausible or drifting inputs (e.g., sentinel `-999`, negative pore pressures, noise bursts) silently shift Factor of Safety (FoS) calculations and push black-box classifiers (such as unguarded RBF-SVMs) into misclassifying unstable benches or collapsing macro-F1.
2. **Environmental vs. Fault Conflation:** Univariate statistical outlier filters (e.g., global/rolling MAD, unsupervised Isolation Forests) cannot distinguish a **genuine hydrological/kinematic event** (monsoon rainfall infiltration driving coherent pore-pressure rise and slope creep) from a **single-sensor fault** (an uncorroborated piezometer drift or stuck radar pixel), producing high false-fault rates during storms.
3. **Forced Decisions Without Uncertainty or Abstention:** Deterministic risk models output a confident class label even when critical sensors have failed or epistemic/sensor uncertainty makes class boundaries ambiguous.

---

## 2. Four Core Questions Addressed by TALUS 3.0

1. **What is the current slope risk?** Evaluated via calibrated probability estimates over ordered TARP classes (`Low < Moderate < High < Critical`) anchored in Limit-Equilibrium mechanics and domain-monotonic constraints.
2. **Can the incoming sensor data be trusted?** Evaluated via a deterministic, explainable per-sensor dynamic reliability score $r_s \in [0, 1]$ and network-level trust assessment separating instrumentation faults from corroborated environmental transitions.
3. **How uncertain is the prediction?** Quantified via explicit tri-source decomposition into **Model (Epistemic)**, **Data (Aleatoric)**, and **Sensor Reliability** uncertainties alongside finite-sample **Split-Conformal Prediction Sets**.
4. **Should the system warn, verify, or abstain?** Enforced through a confidence- and reliability-aware abstention gate (`ABSTAIN / SENSOR_HOLD`) that withholds confident autonomous risk classification whenever sensor evidence or predictive certainty falls below explicit safety bounds, keeping every critical decision under qualified human geotechnical review.
