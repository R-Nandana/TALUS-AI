# PHYSICS VALIDATION & PHYSICS-INFORMED ML (`PHYSICS_VALIDATION.md`)

*(Reconciles `docs/PHYSICS_VALIDATION.md` with Phase 5–6 published geotechnical verification and monotonic ordinal PIML modules.)*

---

## 1. Governing Slope Stability Models & Regimes

### A. Production Screening Engine (`backend/physics.py`)
Extended infinite-slope Mohr-Coulomb limit-equilibrium model:
$$\sigma_n = (\gamma H + q)\cos^2\beta, \qquad \sigma_n' = \max(0.1,\; \sigma_n - u)$$
$$\tau_f = c' + \sigma_n'\tan\phi', \qquad \tau_m = (\gamma H + q)(\sin\beta\cos\beta + k_c), \qquad \text{FoS} = \frac{\tau_f}{\tau_m}$$
where $k_c = 0.015 \cdot \text{blast\_intensity}$ if `recent_blasting == 1` else $0$.

**Assumptions & Explicit Limitations:**
- Assumes an infinite planar failure mechanism parallel to the bench face at depth $H$—this **does not replace** 2D/3D rotational limit equilibrium (Bishop, Spencer, Morgenstern-Price) or finite-element / distinct-element rock-mass modeling (FLAC3D/RS3).
- `sigma_eff = max(0.1, sigma_n - u)` clamps tension/liquefaction regimes cleanly (`physics_regime_diagnostics` flags low-effective-stress liquefaction/tension alerts rather than hiding them).
- The pseudo-static blasting coefficient ($0.015$) is an illustrative screening parameter, not site-calibrated PPV attenuation.

### B. Multi-Slice Circular Equilibrium Solvers (`backend/research.py`)
- `bishop_simplified`: Non-linear fixed-point iteration enforcing vertical slice force equilibrium and overall moment balance on circular arcs.
- `janbu_simplified`: Force-equilibrium slice method (explicitly documented as **uncorrected**, i.e., omitting Janbu's $f_0$ depth shape factor).
- `calculate_skempton_delory_fos`: Exact analytical Skempton & DeLory (1957) parallel-seepage formulation ($m = h_w / z \in [0, 1]$).

---

## 2. Published Geotechnical Benchmark Verification (`5/5 Passed`)

Reproduced deterministically in `backend/physics_benchmarks.py` and verified via `GET /research/physics-benchmarks` (`results/piml_and_temporal_benchmark.json`):

| ID | Published Reference & Case Geometry | TALUS Solver | Reference / Expected FoS | Computed FoS | Abs Error | Status |
|---|---|---|---|---|---|---|
| **BM-1** | Skempton & DeLory (1957) — Dry cohesionless infinite slope ($c'=0, u=0$) | `backend/physics.py` | `1.2584` | `1.2580` | `0.0004` | **PASS** |
| **BM-2** | Skempton & DeLory (1957) — Saturated parallel seepage ($m=1, c'=0$) | `backend/physics.py` | `0.9442` | `0.9442` | `0.0000` | **PASS** |
| **BM-3** | Skempton & DeLory (1957) — Cohesive-frictional infinite slope ($c'=12\text{ kPa}, m=0.5$) | `backend/physics.py` | `1.0543` | `1.0543` | `0.0000` | **PASS** |
| **BM-4** | ACADS Example 1a (Donald & Giam, 1989 / 1988) — Homogeneous $2\text{H}:1\text{V}$, $H=10\text{ m}$ | `bishop_simplified` (`research.py`) | `1.0000` | `0.9964` | `0.0036` | **PASS** |
| **BM-5** | Fredlund & Krahn (1977) / Bishop (1955) — Saturated circular slope ($r_u=0.35$) vs. dry (`0.9964`) | `bishop_simplified` vs. `janbu_simplified` | `< 0.996` (dry) | Bishop `0.7475` (Janbu uncorr. `0.7556`) | — | **PASS** |

*Note on BM-5:* Uncorrected Janbu returned `0.7556` vs. Bishop `0.7475` under $r_u = 0.35$, demonstrating empirically why shape-factor correction ($f_0$) matters for deep circular arcs.

---

## 3. Monotonic Ordinal Physics-Informed ML (`backend/piml.py`)

`engineer_physics_features` appends five domain-derived quantities: `effective_normal_stress_kpa`, `pore_pressure_ratio_ru`, `mobilized_demand_ratio` ($1/\text{FoS}$), `blast_seismic_demand`, and `hydro_kinematic_coupling`.

`MonotonicOrdinalPIMLClassifier` decomposes $K=4$ ordered risk classes into three calibrated cumulative-link binary classifiers $P(Y \ge k \mid x)$ ($k \in \{1, 2, 3\}$) using `HistGradientBoostingClassifier(..., monotonic_cst=PIML_MONOTONIC_CONSTRAINTS)`:
- $+1$ constraints (risk non-decreasing): `slope_angle_deg`, `rainfall_mm`, `pore_pressure_kpa`, `deformation_rate_mm_day`, `blast_intensity`, `equipment_load`, `pore_pressure_ratio_ru`, `mobilized_demand_ratio`, `blast_seismic_demand`, `hydro_kinematic_coupling`.
- $-1$ constraints (risk non-increasing): `cohesion_kpa`, `friction_angle_deg`, `factor_of_safety`, `effective_normal_stress_kpa`.

In 5-fold OOF evaluation (`results/piml_and_temporal_benchmark.json`, `audit_physics_monotonicity`), this lifts directional physical consistency to **`1.0000`** (zero counterfactual violations across pore pressure, slope angle, cohesion, and friction perturbations), while improving Brier score (`0.2339 -> 0.1802`) and ECE (`0.0262 -> 0.0132`).
