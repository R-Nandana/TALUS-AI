"""TALUS 3.0 — Temporal Risk Intelligence & Early-Warning Module.

Extends slope monitoring beyond static snapshots to continuous multi-sensor
time series:
  - Kalman-smoothed deformation velocity & acceleration (dv/dt)
  - Pore-pressure rise rate (du/dt) & rainfall antecedent precipitation index (API)
  - Green-Ampt infiltration screening coupled to rainfall sequences
  - Standardized upward CUSUM change-point detection on velocity and 1/FoS demand
  - Trust-gated early-warning decision logic (separating genuine progressive
    failure precursors from transient storms and single-sensor instrumentation faults)
  - Guarded indicative Fukuzono inverse-velocity screening (never claims exact TTF)
"""
from __future__ import annotations

import math
from typing import Any, Dict, List, Mapping, Optional, Sequence

import numpy as np

from backend.physics import calculate_factor_of_safety
from backend.research import cusum_change_points, green_ampt_infiltration_mm
from backend.sensor_trust import evaluate_sensor_network


def compute_antecedent_precipitation_index(
    rainfall_series: Sequence[float],
    *,
    decay: float = 0.85,
) -> List[float]:
    """Exponentially decayed Antecedent Precipitation Index (API_t = decay*API_{t-1} + R_t)."""
    api_vals: List[float] = []
    cur = 0.0
    for r in rainfall_series:
        rv = 0.0 if (r is None or not math.isfinite(float(r)) or float(r) < 0) else float(r)
        cur = decay * cur + rv
        api_vals.append(round(cur, 4))
    return api_vals


def _linear_slope(values: np.ndarray) -> float:
    if len(values) < 3:
        return 0.0
    x = np.arange(len(values), dtype=float)
    x_mean = float(np.mean(x))
    y_mean = float(np.mean(values))
    denom = float(np.sum((x - x_mean) ** 2))
    if denom <= 1e-12:
        return 0.0
    return float(np.sum((x - x_mean) * (values - y_mean)) / denom)


def guarded_inverse_velocity(
    velocities: Sequence[float],
    *,
    min_r2: float = 0.70,
    min_samples: int = 5,
) -> Dict[str, Any]:
    """Strictly guarded indicative Fukuzono 1/v screening.

    Only returns an indicative remaining-steps window when velocity is strictly
    positive, accelerating (dv/dt > 0), inverse velocity is strictly decreasing,
    and linear fit R^2 >= min_r2. Explicitly prohibits claiming exact failure times.
    """
    v = np.asarray(velocities, dtype=float)
    v = v[np.isfinite(v)]
    if len(v) < min_samples or np.any(v <= 0.05):
        return {"available": False, "reason": "Insufficient positive velocity samples."}

    accel = _linear_slope(v)
    if accel <= 0.05:
        return {"available": False, "reason": "Deformation velocity is not accelerating."}

    t = np.arange(len(v), dtype=float)
    inv_v = 1.0 / v
    slope, intercept = np.polyfit(t, inv_v, 1)
    if slope >= -1e-4:
        return {"available": False, "reason": "Inverse velocity is not decreasing."}

    pred = slope * t + intercept
    ss_res = float(np.sum((inv_v - pred) ** 2))
    ss_tot = float(np.sum((inv_v - np.mean(inv_v)) ** 2))
    r2 = 1.0 - (ss_res / max(1e-12, ss_tot)) if ss_tot > 1e-12 else 0.0
    if r2 < min_r2:
        return {"available": False, "reason": f"Inverse-velocity linearity too weak (R^2={r2:.2f} < {min_r2:.2f})."}

    t_cross = -intercept / slope
    steps_remaining = float(t_cross - (len(v) - 1))
    if steps_remaining <= 0.0 or steps_remaining > 500.0:
        return {"available": False, "reason": "Extrapolated intersection lies outside meaningful horizon."}

    return {
        "available": True,
        "indicative_steps_to_threshold": round(steps_remaining, 2),
        "r2": round(r2, 4),
        "inverse_velocity_slope": round(float(slope), 5),
        "disclaimer": "Indicative inverse-velocity trend only; NOT a validated or exact failure-time prediction.",
    }


def analyze_temporal_risk(
    series: Mapping[str, Sequence[Any]],
    *,
    static_params: Optional[Mapping[str, float]] = None,
    comm_status: Optional[Mapping[str, Sequence[bool]]] = None,
    dt_hours_per_step: float = 24.0,
) -> Dict[str, Any]:
    """Analyze multi-sensor time series for progressive instability & early warning.

    Combines Sensor Trust Intelligence (Phase 2) with temporal velocity gradients,
    pore-pressure dynamics, Green-Ampt infiltration, CUSUM change points, and
    trust-gated warning rules.
    """
    if not series or "deformation_rate_mm_day" not in series:
        raise ValueError("Temporal analysis requires at least 'deformation_rate_mm_day' series.")

    n = len(series["deformation_rate_mm_day"])
    if n < 6:
        raise ValueError("At least 6 temporal observations are required.")

    # 1. Run Sensor Trust Engine first so corrupted channels do not cause blind false alarms
    trust = evaluate_sensor_network(series, comm_status=comm_status)
    overall_rel = float(trust["overall_reliability"])
    cleaned = trust["cleaned_series"]

    def _clean_arr(key: str, default_val: float = 0.0) -> np.ndarray:
        if key not in cleaned:
            return np.full(n, default_val, dtype=float)
        arr = np.array([np.nan if v is None else float(v) for v in cleaned[key]], dtype=float)
        if np.all(~np.isfinite(arr)):
            return np.full(n, default_val, dtype=float)
        # Fill any boundary NaNs cleanly with nearest finite value
        fin = np.flatnonzero(np.isfinite(arr))
        return np.interp(np.arange(n), fin, arr[fin])

    rate = _clean_arr("deformation_rate_mm_day", 1.0)
    rain = _clean_arr("rainfall_mm", 0.0)
    gw = _clean_arr("groundwater_level", 8.0)
    u = _clean_arr("pore_pressure_kpa", 50.0)

    # 2. Compute FoS trajectory over time using static slope geometry + dynamic pore pressure
    geom = dict(static_params or {})
    H = float(geom.get("slope_height_m", 55.0))
    beta = float(geom.get("slope_angle_deg", 38.0))
    c_kpa = float(geom.get("cohesion_kpa", 35.0))
    phi = float(geom.get("friction_angle_deg", 30.0))
    gamma = float(geom.get("unit_weight_kn_m3", 24.0))
    q = float(geom.get("equipment_load", 15.0))

    fos_series = np.array(
        [
            calculate_factor_of_safety(H, beta, c_kpa, phi, gamma, float(u_t), 0, 0.0, q)
            for u_t in u
        ],
        dtype=float,
    )
    demand_series = 1.0 / np.maximum(0.2, fos_series)

    # 3. Trend gradients over trailing window
    tail_k = min(8, n)
    vel_now = float(np.median(rate[-3:]))
    vel_accel = _linear_slope(rate[-tail_k:])
    u_trend = _linear_slope(u[-tail_k:])
    fos_now = float(fos_series[-1])
    fos_trend = _linear_slope(fos_series[-tail_k:])
    api_series = compute_antecedent_precipitation_index(rain.tolist())
    api_now = float(api_series[-1])

    # Green-Ampt infiltration screening over the recent 6-step storm cumulative rainfall
    recent_rain = float(np.sum(rain[-min(6, n):]))
    infiltration_est = green_ampt_infiltration_mm(
        rainfall_mm=max(0.0, recent_rain),
        duration_hours=max(1.0, min(6, n) * dt_hours_per_step),
        saturated_conductivity_mm_h=6.0,
        suction_head_mm=110.0,
        moisture_deficit=0.22,
    )

    # 4. Change-point detection on velocity and 1/FoS demand
    vel_cp = cusum_change_points(rate, drift=0.45, threshold=4.0) if float(np.std(rate)) > 1e-6 else []
    demand_cp = cusum_change_points(demand_series, drift=0.45, threshold=4.0) if float(np.std(demand_series)) > 1e-6 else []

    # 5. Trust-gated early-warning escalation logic: gate if overall network OR either
    # primary warning channel (kinematic velocity or pore pressure) is unreliable.
    rate_rel = float(trust["sensor_reliabilities"].get("deformation_rate_mm_day", 1.0))
    u_rel = float(trust["sensor_reliabilities"].get("pore_pressure_kpa", 1.0))
    sensor_trust_gated = (overall_rel < 0.55) or (rate_rel < 0.60) or (u_rel < 0.55)

    # Progressive failure precursor requires corroboration across kinematics and stability/hydrology
    accelerating = vel_accel > 0.35 and vel_now >= 4.0
    hydro_destabilizing = (u_trend > 1.5 and fos_trend < -0.01) or fos_now < 1.15
    change_point_recent = any(cp >= n - tail_k for cp in vel_cp)

    if sensor_trust_gated:
        level = "SENSOR_HOLD"
        warning_triggered = False
        rationale = (
            f"Telemetry reliability ({overall_rel:.0%}) is insufficient for automated temporal warning escalation; "
            "request sensor verification before acting on apparent trends."
        )
    elif (fos_now < 1.05 and accelerating) or (vel_now >= 12.0 and vel_accel > 0.6):
        level = "WARNING"
        warning_triggered = True
        rationale = (
            f"Accelerating deformation (v={vel_now:.1f} mm/day, dv/dt=+{vel_accel:.2f}/step) with low stability "
            f"(FoS={fos_now:.2f}, du/dt={u_trend:+.1f} kPa/step)."
        )
    elif accelerating and (hydro_destabilizing or change_point_recent):
        level = "WATCH"
        warning_triggered = True
        rationale = (
            f"Emerging tertiary-creep acceleration (dv/dt=+{vel_accel:.2f}/step) corroborated by hydro-mechanical shifts "
            f"(FoS={fos_now:.2f}, API={api_now:.1f} mm)."
        )
    elif change_point_recent or vel_now >= 5.0 or fos_now < 1.30:
        level = "ADVISORY"
        warning_triggered = False
        rationale = (
            f"Elevated slope activity or storm infiltration (v={vel_now:.1f} mm/day, FoS={fos_now:.2f}, API={api_now:.1f} mm); "
            "continue monitoring without emergency escalation."
        )
    else:
        level = "NOMINAL"
        warning_triggered = False
        rationale = "Deformation velocity, pore pressure, and FoS trajectories remain within stable bounds."

    # Guarded inverse-velocity forecast (only when trusted & accelerating)
    inv_v = (
        guarded_inverse_velocity(rate[-min(12, n):])
        if (not sensor_trust_gated and overall_rel >= 0.65)
        else {"available": False, "reason": "Sensor reliability below threshold for inverse-velocity screening."}
    )

    return {
        "early_warning_level": level,
        "warning_triggered": warning_triggered,
        "sensor_trust_gated": sensor_trust_gated,
        "overall_reliability": round(overall_rel, 4),
        "latest_velocity_mm_day": round(vel_now, 3),
        "velocity_acceleration_mm_day_step": round(vel_accel, 4),
        "pore_pressure_trend_kpa_step": round(u_trend, 4),
        "latest_fos": round(fos_now, 3),
        "fos_trend_per_step": round(fos_trend, 4),
        "antecedent_precipitation_index_mm": round(api_now, 2),
        "recent_green_ampt_infiltration_mm": round(float(infiltration_est), 2),
        "velocity_change_points": vel_cp,
        "demand_change_points": demand_cp,
        "indicative_inverse_velocity": inv_v,
        "environmental_events_detected": trust["environmental_events_detected"],
        "detected_sensor_issues": trust["detected_issues"],
        "rationale": rationale,
    }


def simulate_temporal_slope_episode(
    regime: str,
    *,
    length: int = 60,
    seed: int = 42,
) -> Dict[str, Any]:
    """Generate an explicitly synthetic multi-sensor temporal episode for research evaluation.

    Regimes:
      - 'stable': baseline fluctuations, no failure event.
      - 'transient_storm': storm pulse raises rain/u briefly then drains; NO failure.
      - 'progressive_failure': sustained storm + pore-pressure buildup + tertiary creep
        leading to critical threshold crossing (event_index recorded).
      - 'sensor_fault': stable slope with piezometer drift & radar noise burst (NO failure).
    """
    rng = np.random.default_rng(seed)
    t = np.arange(length, dtype=float)
    rain = np.clip(rng.normal(2.0, 0.7, length), 0.0, None)
    gw = 7.5 + rng.normal(0.0, 0.2, length)
    rate = np.clip(1.6 + rng.normal(0.0, 0.15, length), 0.1, None)
    event_index: Optional[int] = None

    static = {
        "slope_height_m": 58.0,
        "slope_angle_deg": 40.0,
        "cohesion_kpa": 38.0,
        "friction_angle_deg": 30.0,
        "unit_weight_kn_m3": 24.0,
        "equipment_load": 15.0,
    }

    if regime == "stable":
        pass
    elif regime == "transient_storm":
        # Short storm peak around t=25..31 that drains back to baseline without tertiary creep
        for k in range(25, min(length, 32)):
            pulse = math.sin(math.pi * (k - 24) / 8.0)
            rain[k] += 42.0 * pulse
            gw[k] += 2.6 * pulse
            rate[k] += 1.4 * pulse
        for k in range(32, min(length, 38)):
            decay = math.exp(-(k - 31) * 0.5)
            gw[k] += 2.0 * decay
            rate[k] += 0.9 * decay
    elif regime == "progressive_failure":
        onset = max(15, length // 3)
        event_index = length - 5
        for k in range(onset, length):
            prog = (k - onset + 1) / max(1, (event_index - onset))
            rain[k] += 18.0 + 38.0 * min(1.3, prog)
            gw[k] += 11.5 * min(1.25, prog)
            # Tertiary-creep style nonlinear acceleration after midpoint
            creep = max(0.0, prog - 0.15)
            rate[k] += 1.8 * prog + 16.0 * (creep ** 2.2)
    elif regime == "sensor_fault":
        # Slope itself is completely stable, but piezometer drifts & radar has a noise burst
        u_clean = 9.81 * gw + 0.85 * rain + rng.normal(0.0, 2.0, length)
        disp_clean = 15.0 + np.cumsum(rate)
        fault_start = length // 2
        u_fault = u_clean.copy()
        rate_fault = rate.copy()
        for idx, k in enumerate(range(fault_start, length)):
            u_fault[k] += 5.0 * (idx + 1)
            rate_fault[k] += float(rng.choice([-1, 1]) * 14.0)
        return {
            "dataset_type": "DEMO/SYNTHETIC",
            "regime": regime,
            "event_index": None,
            "static_params": static,
            "series": {
                "rainfall_mm": rain.tolist(),
                "groundwater_level": gw.tolist(),
                "pore_pressure_kpa": u_fault.tolist(),
                "deformation_rate_mm_day": rate_fault.tolist(),
                "displacement_mm": disp_clean.tolist(),
            },
        }
    else:
        raise ValueError(f"Unknown temporal regime: {regime}")

    u = 9.81 * gw + 0.85 * rain + rng.normal(0.0, 2.0, length)
    disp = 15.0 + np.cumsum(rate) + rng.normal(0.0, 0.5, length)
    return {
        "dataset_type": "DEMO/SYNTHETIC",
        "regime": regime,
        "event_index": event_index,
        "static_params": static,
        "series": {
            "rainfall_mm": rain.tolist(),
            "groundwater_level": gw.tolist(),
            "pore_pressure_kpa": u.tolist(),
            "deformation_rate_mm_day": rate.tolist(),
            "displacement_mm": disp.tolist(),
        },
    }
