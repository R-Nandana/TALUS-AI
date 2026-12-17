# LITERATURE REVIEW — Trustworthy Geotechnical Slope Intelligence

This systematic review surveys established literature across seven research pillars governing TALUS 3.0. Every citation listed below has been bibliographically verified; no unverified references are claimed.

---

## 1. Limit-Equilibrium Benchmarks & Empirical Slope Case Histories

- **Bishop (1955)** (*Géotechnique*, 5(1), 7–17) established the Simplified Bishop method of slices enforcing vertical force equilibrium and overall moment equilibrium on circular slip surfaces.
- **Skempton & DeLory (1957)** (*Proc. 4th Int. Conf. Soil Mechanics and Foundation Engineering*, Vol. 2, pp. 378–381) derived exact analytical infinite-slope Factor of Safety expressions for dry cohesionless, parallel-seepage ($m = h_w / z$), and cohesive-frictional slopes.
- **Fredlund & Krahn (1977)** (*Canadian Geotechnical Journal*) rigorously compared six method-of-slices formulations (Ordinary, Simplified Bishop, Janbu, Morgenstern-Price), establishing effective-stress pore-pressure sensitivity and force/moment convergence properties.
- **Donald & Giam (1989 / 1992)** (Australian National Committee on Computational Techniques in Geomechanics / ACADS) standardized benchmark reference problems such as ACADS Example 1a (homogeneous $2\text{H}:1\text{V}$, $H=10\text{ m}$ slope with referee critical $\text{FoS} = 1.00$).
- **Sah, Sheorey & Upadhyaya (1994)** (*Int. J. Rock Mech. Min. Sci. & Geomech. Abstr.*, 31(1), 47–53) compiled canonical circular and wedge failure case histories mapping geometry ($\gamma, H, \beta$), shear strength ($c', \phi'$), and pore-water ratio ($r_u$) to stability outcomes.

**Gap:** Closed-form infinite-slope and 2D slice solvers provide physical anchors, but operational monitoring generates noisy multi-sensor telemetry over time where unverified measurements invalidate deterministic $\text{FoS}$ inputs.

---

## 2. Machine Learning & Physics-Informed ML (PIML) in Slope Stability

- **Hosseinzadeh, Nowrouzi & Rafieenia (2025)** (*Journal of Geomine*, doi:`10.22077/jgm.2025.9736.1055`) evaluate tuned SVMs and Random Forests on open-pit slope stability classification, exemplifying widespread reliance on static point estimates assuming clean inputs.
- **Pei, Qiu & Shen (2023)** (*J. Geotech. Geoenviron. Eng.*, ASCE, doi:`10.1061/JGGEFK.GTENG-11053`) apply knowledge-guided machine learning to incorporate geotechnical mechanics and spatial priors into slope-stability surrogates.
- **Zhang et al. (2024)** (*Computers and Geotechnics*, doi:`10.1016/j.compgeo.2024.106801`) embed 3D mechanical physics guidance into neural slope stability models.
- **Yuan et al. (2025)** (*Geomechanics and Geoengineering*, doi:`10.1080/17486025.2025.2502029`) synthesize the geotechnical PIML landscape, emphasizing monotonicity, constitutive consistency, and data-scarcity resilience.

**Gap:** While PIML enforces physical priors (such as monotonicity w.r.t. $u, c', \phi'$), existing geotechnical PIML models typically assume sensor inputs are uncorrupted rather than modulating inference and abstention via dynamic per-sensor reliability.

---

## 3. Sensor Filtering, Anomaly Detection & Monitoring Provenance

- **Kalman (1960)** (*Trans. ASME–Journal of Basic Engineering*) introduced optimal recursive state-space filtering for separating latent physical trajectories from observation noise via innovations.
- **Hagen et al. (2026)** (*Zenodo*, doi:`10.5281/zenodo.21033260`, CC-BY-4.0) released 45-year multi-borehole groundwater and extensometer monitoring records at the Eggerberg/Gradenbach landslide (Austria), explicitly documenting real operational anomalies: missing/unreliable `9999` sentinel codes, multi-year observation gaps (`1995–1999`), and instrument zero-reset jumps (`-288.1 cm`).

**Gap:** Standard univariate anomaly detectors (global/rolling MAD, unsupervised Isolation Forests) confuse coherent storm/creep accelerations with sensor failures because they lack cross-sensor hydro-kinematic corroboration.

---

## 4. Calibration, Uncertainty Quantification, Conformal Prediction & Abstention

- **Guo et al. (2017)** (*ICML 2017*) demonstrated systematic miscalibration in modern classifiers and formalized Expected Calibration Error (ECE) alongside Platt / temperature post-hoc scaling.
- **Geifman & El-Yaniv (2017)** (*NeurIPS 2017*) formalized selective classification (risk-coverage tradeoffs via explicit rejection/abstention thresholds).
- **Angelopoulos & Bates (2021)** codified finite-sample distribution-free split-conformal prediction sets guaranteeing coverage $\mathbb{P}(Y \in C(X)) \ge 1 - \alpha$ under exchangeability.
- **Abbaszadeh Shahri, Chunling & Larsson (2023)** (*Engineering with Computers*, doi:`10.1007/s00366-023-01852-5`) and **Trinidad & Momayez (2025)** (*Applied Sciences*, doi:`10.3390/app152011030`) highlight the urgency of epistemic/aleatoric UQ in 3D geo-models and mining slopes.

**Gap:** Prior geotechnical UQ focuses on spatial/parameter uncertainty under *clean observations*; joint decomposition of epistemic, aleatoric, and dynamic sensor-fault uncertainty feeding split-conformal abstention remains largely unintegrated in open-source slope prototypes.

---

## 5. Early-Warning Time-Series & Interpretability Governance

- **Fukuzono (1985)** (*Landslides*, 22(2), 8–13, doi:`10.3313/jls1964.22.2_8`) formulated the empirical inverse-velocity ($1/v$) asymptotic trend for rainfall-induced slope failures.
- **Rose & Hungr (2007)** (*Int. J. Rock Mech. Min. Sci.*, 44, 308–320) and **Carlà et al. (2017)** (*Landslides*, 14(2), 517–534, doi:`10.1007/s10346-016-0731-5`) formalized practical radar alarm guidelines, warning that $1/v$ extrapolation fails or misfires when velocity trends are noisy, non-accelerating, or sensor-corrupted.
- **Lundberg & Lee (2017)** (*NeurIPS 2017*) introduced SHAP for additive feature attributions, while **Rudin (2019)** (*Nature Machine Intelligence*, 1(5), 206–215) warned against relying on post-hoc surrogate explanations that diverge from the actual decision model in safety-critical domains.

---

## 6. Comparative Literature Positioning Matrix

| Research Stream / Representative Works | Core Capability | Established in Literature | Unaddressed Operational Gap | TALUS 3.0 Contribution (Engineering Integration) |
|---|---|---|---|---|
| **Limit Equilibrium & Benchmarks** — Bishop (1955); Skempton & DeLory (1957); Fredlund & Krahn (1977); Donald & Giam (1989) | Rigorous static FoS & slice mechanics | Yes | Static, deterministic; silent failure on corrupted field sensor feeds | Verifies TALUS solvers against BM-1..BM-5; couples dynamic reliability + MC FoS intervals |
| **Geotechnical PIML** — Pei et al. (2023); Zhang et al. (2024); Yuan et al. (2025) | Physics-consistent slope prediction | Yes | Assumes clean telemetry inputs; weak abstention under sensor breakdown | `MonotonicOrdinalPIMLClassifier` cumulative-link cascade achieving `1.0000` directional consistency |
| **Calibration, Selective & Conformal UQ** — Guo et al. (2017); Geifman & El-Yaniv (2017); Angelopoulos & Bates (2021) | Calibrated probabilities, coverage guarantees, abstention | Yes | Primarily model/data uncertainty; sensor fault state rarely gates conformal inference | Tri-source UQ (`Model` + `Data` + `Sensor`) + split-conformal + `SENSOR_HOLD` abstention |
| **Inverse-Velocity Early Warning** — Fukuzono (1985); Rose & Hungr (2007); Carlà et al. (2017) | Progressive creep alarm screening | Yes | High false alarms on transient storms & radar/piezometer faults | Trust-gated temporal analysis separating progressive failure from storm pulses & sensor faults |
| **High-Stakes XAI Governance** — Lundberg & Lee (2017); Rudin (2019) | Auditable model explanations | Yes | Surrogate RF SHAP plots often mismatched to serving SVC | Direct serving-model perturbation audit + elimination of CV & vision train/serve leakage |
