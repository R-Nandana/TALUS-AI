# SENSOR TRUST METHODOLOGY (`backend/sensor_trust.py`)

## 1. Objective & Design Principle

`backend/sensor_trust.py` evaluates incoming multi-sensor telemetry (`rainfall_mm`, `groundwater_level`, `pore_pressure_kpa`, `deformation_rate_mm_day`, `displacement_mm`, plus blast/load channels and quasi-static rock inputs) to:
1. Detect **7 instrumentation fault classes** plus communication failures.
2. Separate **genuine coherent environmental/geomechanical transitions** (monsoon storms, pore-pressure response, progressive creep) from instrumentation faults.
3. Produce an explainable, bounded **per-sensor dynamic reliability score** $r_s \in [0, 1]$ and aggregate network trust assessment—explicitly avoiding invalid probabilistic multiplication (`r_s * P(Y|x)`).

---

## 2. Six-Axis Per-Sensor Reliability Formulation

For every channel $s$ over trailing window $W = (x_1, \dots, x_n)$:

1. **Data Completeness ($C_s \in [0, 1]$):**  
   Penalizes overall missing/non-finite/sentinel fraction (`SENTINEL_VALUES = {-999, -9999, 9999, -999.9}`) and consecutive dropout gap length $g_{\max} \ge 3$:
   $$C_s = \text{clip}\Big(1 - \frac{n_{\text{miss}}}{n} - \mathbf{1}_{g_{\max}\ge 3}\min(0.40,\; 0.07(g_{\max}-2)),\; 0,\; 1\Big)$$
2. **Physical Plausibility ($P_s \in [0, 1]$):**  
   Enforces hard domain intervals $[L_s, U_s]$ (e.g., `pore_pressure_kpa` $\in [0, 600]\text{ kPa}$, `deformation_rate_mm_day` $\in [0, 150]\text{ mm/day}$, `rainfall_mm` $\in [0, 500]\text{ mm}$). Latest-sample bounds violations cap $P_s \le 0.15$.
3. **Communication Status ($M_s \in [0, 1]$):**  
   Incorporates explicit packet-health flags `comm_ok`, irregular timestamp stalls, and continuous tail dropouts.
4. **Temporal Stability ($S_s \in [0, 1]$):**  
   Skipped for zero-weight quasi-static rock/geometry inputs (`slope_height_m`, `slope_angle_deg`, `cohesion_kpa`, `friction_angle_deg`, `unit_weight_kn_m3`) so constant lithology never triggers stuck-sensor false alarms. For dynamic channels:
   - *Stuck Detection:* Flags runs of $\ge 5$ identical values (`std ≈ 0`), explicitly exempting zero-inflated channels (`rainfall_mm = 0` during dry days, `blast_intensity = 0` with no blasting).
   - *High-Frequency Noise Burst:* Uses second-difference robust MAD scale ($\hat{\sigma}_{\Delta^2} = \text{MAD}(\Delta^2 x) / (\sqrt{6}\cdot 0.6745)$) on recent tail segments vs. channel baseline noise floor `expected_noise`.
5. **Kalman Local-Trend Filtering & Standardized CUSUM Drift ($A_s \in [0, 1]$):**  
   A 2-state local-linear-trend Kalman filter $[x_t,\; \dot{x}_t]^T$ tracks level and velocity over valid observations, producing cleaned values $\hat{x}_t$ and normalized innovations $z_t = \nu_t / \sqrt{S_t}$:
   - Outliers with $|z_t| > 4.2$ indicate spikes.
   - Bidirectional upward/downward CUSUM over $z_t$ detects gradual uncorroborated drift (`CUSUM > threshold`) while subtracting sustained drift biases when corroborated physical shifts occur.
6. **Cross-Sensor Hydro-Mechanical & Kinematic Coherence ($K_s \in [0, 1]$):**  
   Checks physical conservation/coupling laws before penalizing anomalies:
   - *Hydrological Coupling:* Corroborates pore-pressure rises when backed by heavy rainfall (`rainfall_mm`) or rising groundwater head (`groundwater_level`)—detecting coherent storms (`coherent_hydrological_storm`) and transient decaying storm pulses (`transient_storm_coherent`) vs. isolated piezometer drift.
   - *Kinematic Continuity:* Verifies cumulative surface displacement increments ($\Delta \delta$) against integrated velocity ($\dot{\delta}$) and checks multi-channel onset of tertiary creep.
   - *Operational Blasting:* Flags mismatch between `recent_blasting` indicator and `blast_intensity`.

### Weighted Channel & Network Aggregation
For dynamic sensors:
$$r_s = \text{clip}\big(0.20 C_s + 0.22 P_s + 0.12 M_s + 0.16 S_s + 0.16 A_s + 0.14 K_s,\; 0,\; 1\big)$$
capped when any individual failure axis collapses (`r_s <= min_axis + 0.20`, and missing latest reading penalty). Network reliability blends weighted channel mean ($0.50$), minimum critical hazard sensor ($0.30$ across `pore_pressure_kpa`, `deformation_rate_mm_day`, `groundwater_level`, `displacement_mm`), and worst-any dynamic sensor ($0.20$), mapping to `TRUSTED` ($\ge 0.75$), `DEGRADED` ($[0.45, 0.75)$), or `UNTRUSTED` ($< 0.45$).

---

## 3. Why Environmental Changes Are Not Misclassified as Faults

Univariate thresholds evaluate each channel independently; when a monsoon storm triggers simultaneous `rainfall_mm = 70 mm`, groundwater head rise `+4 m`, and `pore_pressure_kpa = +45 kPa`, univariate MAD treats the tail as an outlier (`1.000` environmental-event false-fault rate across Global MAD, Rolling MAD, and Isolation Forest in `results/sensor_trust_benchmark.json`). By evaluating `corroborated_shift` across hydrological (`rain` $\leftrightarrow$ `groundwater` $\leftrightarrow$ `pore_pressure`) and kinematic (`rate` $\leftrightarrow$ `displacement`) links first, TALUS 3.0 accepts genuine storm/creep dynamics (`0.000` false faults on coherent storms) while flagging uncorroborated single-channel drift (`1.000` F1 overall on synthetic benchmark).
