"""TALUS 3.0 — Sensor Trust Intelligence Engine.

Detects instrumentation faults, communication failures, physical implausibility,
drift, noise bursts, stuck readings, and cross-sensor conflicts while separating
genuine coherent environmental/geotechnical changes from sensor faults.

Computes an explainable dynamic reliability score r_s in [0, 1] per sensor and
an aggregate reliability assessment for downstream trust-aware risk prediction.
"""
from __future__ import annotations

from dataclasses import dataclass, field
import math
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

import numpy as np


SENTINEL_VALUES = (-999.0, -9999.0, 9999.0, -999.9)

# Domain physical bounds and expected baseline noise floor for mine-slope telemetry
SENSOR_SPECS: Dict[str, Dict[str, Any]] = {
    "rainfall_mm": {
        "min": 0.0,
        "max": 500.0,
        "expected_noise": 1.0,
        "zero_inflated": True,
        "weight": 0.14,
        "unit": "mm",
        "label": "Rainfall Gauge",
    },
    "groundwater_level": {
        "min": 0.0,
        "max": 100.0,
        "expected_noise": 0.3,
        "zero_inflated": False,
        "weight": 0.16,
        "unit": "m",
        "label": "Groundwater Piezometric Head",
    },
    "pore_pressure_kpa": {
        "min": 0.0,
        "max": 600.0,
        "expected_noise": 3.5,
        "zero_inflated": False,
        "weight": 0.24,
        "unit": "kPa",
        "label": "Pore-Water Pressure Sensor",
    },
    "deformation_rate_mm_day": {
        "min": 0.0,
        "max": 150.0,
        "expected_noise": 0.25,
        "zero_inflated": False,
        "weight": 0.24,
        "unit": "mm/day",
        "label": "Slope Radar Velocity",
    },
    "displacement_mm": {
        "min": 0.0,
        "max": 2000.0,
        "expected_noise": 1.5,
        "zero_inflated": False,
        "weight": 0.14,
        "unit": "mm",
        "label": "Cumulative Surface Displacement",
    },
    "blast_intensity": {
        "min": 0.0,
        "max": 10.0,
        "expected_noise": 0.2,
        "zero_inflated": True,
        "weight": 0.04,
        "unit": "scale",
        "label": "Blast Vibration Monitor",
    },
    "equipment_load": {
        "min": 0.0,
        "max": 300.0,
        "expected_noise": 2.0,
        "zero_inflated": True,
        "weight": 0.04,
        "unit": "kPa",
        "label": "Crest Equipment Load Cell",
    },
    # Quasi-static geotechnical inputs checked for physical plausibility if provided
    "slope_height_m": {
        "min": 1.0,
        "max": 300.0,
        "expected_noise": 0.5,
        "zero_inflated": False,
        "weight": 0.0,
        "unit": "m",
        "label": "Bench Slope Height",
    },
    "slope_angle_deg": {
        "min": 5.0,
        "max": 85.0,
        "expected_noise": 0.2,
        "zero_inflated": False,
        "weight": 0.0,
        "unit": "deg",
        "label": "Slope Face Angle",
    },
    "cohesion_kpa": {
        "min": 0.0,
        "max": 500.0,
        "expected_noise": 1.0,
        "zero_inflated": False,
        "weight": 0.0,
        "unit": "kPa",
        "label": "Effective Cohesion",
    },
    "friction_angle_deg": {
        "min": 1.0,
        "max": 75.0,
        "expected_noise": 0.3,
        "zero_inflated": False,
        "weight": 0.0,
        "unit": "deg",
        "label": "Effective Friction Angle",
    },
    "unit_weight_kn_m3": {
        "min": 10.0,
        "max": 40.0,
        "expected_noise": 0.2,
        "zero_inflated": False,
        "weight": 0.0,
        "unit": "kN/m^3",
        "label": "Rock Mass Unit Weight",
    },
}


@dataclass
class SensorTrustResult:
    """Explainable trust assessment for a single sensor channel."""

    sensor_name: str
    reliability_score: float
    trust_status: str  # TRUSTED | DEGRADED | UNTRUSTED
    subscores: Dict[str, float]
    detected_faults: List[str] = field(default_factory=list)
    environmental_signals: List[str] = field(default_factory=list)
    cleaned_series: List[Optional[float]] = field(default_factory=list)
    latest_raw_value: Optional[float] = None
    latest_cleaned_value: Optional[float] = None
    explanation: str = ""

    def to_dict(self) -> Dict[str, Any]:
        return {
            "sensor_name": self.sensor_name,
            "reliability_score": round(float(self.reliability_score), 4),
            "trust_status": self.trust_status,
            "subscores": {k: round(float(v), 4) for k, v in self.subscores.items()},
            "detected_faults": list(self.detected_faults),
            "environmental_signals": list(self.environmental_signals),
            "latest_raw_value": self.latest_raw_value,
            "latest_cleaned_value": self.latest_cleaned_value,
            "explanation": self.explanation,
        }


def _is_sentinel(val: float) -> bool:
    return any(abs(val - s) <= 1e-4 for s in SENTINEL_VALUES)


def _to_float_array(values: Sequence[Any]) -> np.ndarray:
    out = np.empty(len(values), dtype=float)
    for idx, v in enumerate(values):
        if v is None:
            out[idx] = np.nan
            continue
        try:
            fv = float(v)
        except (TypeError, ValueError):
            out[idx] = np.nan
            continue
        if not math.isfinite(fv) or _is_sentinel(fv):
            out[idx] = np.nan
        else:
            out[idx] = fv
    return out


def _kalman_local_trend(
    values: np.ndarray,
    expected_noise: float,
) -> Tuple[np.ndarray, np.ndarray, np.ndarray]:
    """2-state local linear trend Kalman filter (level, slope) over 1D telemetry.

    Tracks smooth legitimate trends (such as storm infiltration or creep
    acceleration) while yielding standardized one-step innovations to catch
    sudden spikes and sustained uncorroborated drift.
    """
    n = len(values)
    filtered = np.copy(values)
    innovations = np.zeros(n, dtype=float)
    std_innovations = np.zeros(n, dtype=float)

    finite_idx = np.flatnonzero(np.isfinite(values))
    if len(finite_idx) == 0:
        return filtered, innovations, std_innovations

    r_var = max(1e-4, float(expected_noise) ** 2)
    q_level = 0.15 * r_var
    q_slope = 0.03 * r_var

    x = np.array([float(values[finite_idx[0]]), 0.0], dtype=float)
    p = np.diag([4.0 * r_var, 0.5 * r_var])
    F = np.array([[1.0, 1.0], [0.0, 1.0]], dtype=float)
    H = np.array([[1.0, 0.0]], dtype=float)
    Q = np.diag([q_level, q_slope])

    for t in range(n):
        x_pred = F @ x
        p_pred = F @ p @ F.T + Q
        z = values[t]
        if np.isfinite(z):
            y = float(z - (H @ x_pred)[0])
            s_var = float((H @ p_pred @ H.T)[0, 0] + r_var)
            z_norm = y / math.sqrt(max(1e-9, s_var))
            innovations[t] = y
            std_innovations[t] = z_norm

            # Robust Huber-style gain damping when innovation is extreme (>4 sigma)
            # so a single wild spike does not corrupt the filter state.
            scale = 1.0 if abs(z_norm) <= 4.0 else 4.0 / abs(z_norm)
            k_gain = (p_pred @ H.T) / max(1e-9, s_var)
            x = x_pred + (k_gain[:, 0] * y * scale)
            p = (np.eye(2) - scale * (k_gain @ H)) @ p_pred
            filtered[t] = float(x[0]) if abs(z_norm) > 4.0 else float(z)
        else:
            x = x_pred
            p = p_pred
            filtered[t] = float(x[0])

    return filtered, innovations, std_innovations


def _max_missing_run(missing_mask: np.ndarray) -> int:
    max_run = 0
    cur = 0
    for m in missing_mask:
        if m:
            cur += 1
            if cur > max_run:
                max_run = cur
        else:
            cur = 0
    return max_run


def _detect_stuck_run(
    raw_arr: np.ndarray,
    *,
    zero_inflated: bool,
    min_run: int = 5,
    tol: float = 1e-6,
) -> Tuple[bool, int]:
    """Detect frozen/latched sensor outputs without penalizing dry zero baselines."""
    n = len(raw_arr)
    if n < min_run:
        return False, 0

    best_run = 1
    cur_run = 1
    stuck_detected = False
    for i in range(1, n):
        a, b = raw_arr[i - 1], raw_arr[i]
        if np.isfinite(a) and np.isfinite(b) and abs(a - b) <= tol:
            if zero_inflated and abs(b) <= tol:
                cur_run = 1
                continue
            cur_run += 1
            if cur_run > best_run:
                best_run = cur_run
            if cur_run >= min_run:
                stuck_detected = True
        else:
            cur_run = 1
    return stuck_detected, best_run


def _detect_noise_burst(
    valid_series: np.ndarray,
    expected_noise: float,
    *,
    tail_window: int = 10,
) -> Tuple[bool, float]:
    """Detect excessive high-frequency jitter via robust second-difference scale."""
    finite = valid_series[np.isfinite(valid_series)]
    if len(finite) < 6:
        return False, 0.0

    # Second differences cancel linear trends so smooth acceleration is not mistaken for noise
    d2 = np.diff(finite, n=2)
    recent_d2 = d2[-min(len(d2), tail_window):]
    mad_d2 = float(np.median(np.abs(recent_d2 - np.median(recent_d2))))
    # Q75(|d2|) catches bimodal switching bursts where <=50% of steps repeat the same sign
    q75_d2 = float(np.percentile(np.abs(recent_d2), 75))
    # For N(0, sigma^2), std(d2)=sqrt(6)*sigma and Q75(|N(0,1)|)~=1.1503
    sigma_mad = (1.4826 * mad_d2) / math.sqrt(6.0)
    sigma_q75 = (q75_d2 / 1.1503) / math.sqrt(6.0)
    sigma_est = max(sigma_mad, sigma_q75)
    noise_ratio = sigma_est / max(1e-6, expected_noise)
    # Require large inflation (> 4.5x expected noise floor and non-trivial magnitude)
    is_noisy = noise_ratio > 4.5 and sigma_est > 1.5 * expected_noise
    return is_noisy, float(noise_ratio)


def _detect_drift_cusum(
    valid_series: np.ndarray,
    std_innovations: np.ndarray,
    expected_noise: float,
    *,
    is_cumulative: bool = False,
    drift_slack: float = 0.6,
    threshold: float = 6.0,
) -> Tuple[bool, float, int]:
    """Detect both step-change drift (innovation CUSUM) and gradual ramp drift."""
    if len(std_innovations) < 6:
        return False, 0.0, 0
    pos = 0.0
    neg = 0.0
    max_stat = 0.0
    persistent_steps = 0
    for z in std_innovations:
        # Winsorize single-sample spikes so a single outlier does not trigger drift
        zc = float(np.clip(z, -3.5, 3.5))
        pos = max(0.0, pos + zc - drift_slack)
        neg = max(0.0, neg - zc - drift_slack)
        stat = max(pos, neg)
        if stat > max_stat:
            max_stat = stat
        if stat >= threshold:
            persistent_steps += 1

    # Also detect gradual linear ramp drift relative to initial baseline window
    # (Skip raw-level ramp check for naturally accumulating signals like cumulative displacement)
    finite = valid_series[np.isfinite(valid_series)]
    ramp_stat = 0.0
    if not is_cumulative and len(finite) >= 10:
        head_k = max(4, len(finite) // 3)
        tail_k = max(4, len(finite) // 4)
        base_med = float(np.median(finite[:head_k]))
        tail_med = float(np.median(finite[-tail_k:]))
        mid_med = float(np.median(finite[head_k:-tail_k])) if len(finite) > head_k + tail_k else (base_med + tail_med) / 2.0
        shift_sigma = abs(tail_med - base_med) / max(1e-6, expected_noise)
        monotone_progression = (tail_med - mid_med) * (mid_med - base_med) >= -0.25 * (expected_noise ** 2)
        if shift_sigma >= 5.0 and monotone_progression:
            ramp_stat = shift_sigma

    detected = (max_stat >= threshold) or (ramp_stat >= 5.0)
    combined_stat = max(max_stat, ramp_stat)
    return detected, float(combined_stat), max(persistent_steps, 4 if ramp_stat >= 5.0 else 0)


def _communication_score(
    n: int,
    missing_mask: np.ndarray,
    comm_ok: Optional[Sequence[bool]],
    timestamps: Optional[Sequence[float]],
    max_gap_hours: float = 6.0,
) -> Tuple[float, List[str]]:
    issues: List[str] = []
    score = 1.0

    if comm_ok is not None and len(comm_ok) == n:
        ok_arr = np.asarray([bool(x) for x in comm_ok], dtype=bool)
        fail_rate = float(np.mean(~ok_arr))
        if fail_rate > 0:
            score -= min(0.85, fail_rate * 1.5)
            issues.append(f"Communication status failed on {int(np.sum(~ok_arr))}/{n} packets")
        if n > 0 and not ok_arr[-1]:
            score -= 0.20
            issues.append("Latest telemetry heartbeat offline")

    if timestamps is not None and len(timestamps) == n and n >= 2:
        ts = np.asarray(timestamps, dtype=float)
        diffs = np.diff(ts)
        if np.any(diffs <= 0):
            score -= 0.20
            issues.append("Non-monotonic or duplicate telemetry timestamps")
        max_dt = float(np.max(diffs))
        if max_dt > max_gap_hours:
            score -= min(0.45, 0.15 * (max_dt / max_gap_hours))
            issues.append(f"Telemetry communication gap of {max_dt:.1f} h")

    # Burst packet dropouts (>=4 consecutive NaNs) indicate link interruption
    max_run = _max_missing_run(missing_mask)
    if max_run >= 4:
        score -= min(0.45, 0.08 * max_run)
        issues.append(f"Consecutive communication/packet outage ({max_run} samples)")

    return float(np.clip(score, 0.0, 1.0)), issues


def _cross_sensor_coherence(
    series_map: Mapping[str, np.ndarray],
    cleaned_map: Mapping[str, np.ndarray],
    recent_blasting: Optional[Sequence[int]] = None,
) -> Tuple[Dict[str, float], Dict[str, List[str]], List[str]]:
    """Evaluate physical coherence across coupled sensors and separate real events from faults.

    Returns:
      - coherence_scores: per-sensor consistency score in [0, 1]
      - conflict_messages: per-sensor conflict diagnostics
      - environmental_events: coherent multi-sensor physical changes detected
    """
    coherence = {k: 1.0 for k in series_map}
    conflicts: Dict[str, List[str]] = {k: [] for k in series_map}
    env_events: List[str] = []

    def _tail_delta(arr: np.ndarray, k: int = 5) -> float:
        fin = arr[np.isfinite(arr)]
        if len(fin) < 4:
            return 0.0
        head = float(np.median(fin[:max(2, len(fin) // 2)]))
        tail = float(np.median(fin[-min(k, len(fin)):]))
        return tail - head

    # 1. Hydrological coherence: pore_pressure_kpa vs groundwater_level + rainfall_mm
    has_u = "pore_pressure_kpa" in cleaned_map
    has_gw = "groundwater_level" in cleaned_map
    has_rain = "rainfall_mm" in cleaned_map

    if has_u and (has_gw or has_rain):
        u_arr = cleaned_map["pore_pressure_kpa"]
        gw_arr = cleaned_map.get("groundwater_level")
        r_arr = cleaned_map.get("rainfall_mm")

        # Expected hydrostatic + infiltration envelope: u_est ~ 9.81 * gw + 0.85 * rain
        if has_gw and has_rain:
            u_exp = 9.81 * gw_arr + 0.85 * r_arr
        elif has_gw:
            u_exp = 9.81 * gw_arr
        else:
            u_exp = None

        if u_exp is not None:
            valid = np.isfinite(u_arr) & np.isfinite(u_exp)
            if np.any(valid):
                residuals = np.abs(u_arr[valid] - u_exp[valid])
                tail_res = float(np.median(residuals[-min(5, len(residuals)):]))
                # Mild threshold 45 kPa allows site stratigraphy variance; > 70 kPa indicates conflict
                if tail_res > 65.0:
                    penalty = min(0.55, (tail_res - 65.0) / 140.0 + 0.15)
                    coherence["pore_pressure_kpa"] -= penalty
                    conflicts["pore_pressure_kpa"].append(
                        f"Pore pressure diverges from groundwater/rainfall hydro-model (median residual {tail_res:.1f} kPa)"
                    )
                    if has_gw:
                        coherence["groundwater_level"] -= 0.5 * penalty
                        conflicts["groundwater_level"].append(
                            f"Groundwater level conflicts with pore-pressure head (residual {tail_res:.1f} kPa)"
                        )

        # Check trend concordance (both end-of-window shift AND mid-window coherent storm pulses)
        du = _tail_delta(u_arr)
        dgw = _tail_delta(gw_arr) if has_gw else 0.0
        dr = _tail_delta(r_arr) if has_rain else 0.0

        # Detect transient mid-window storm pulses where rainfall spikes alongside groundwater/pore pressure
        transient_storm_coherent = False
        if has_rain and has_gw:
            fin_mask = np.isfinite(r_arr) & np.isfinite(gw_arr) & np.isfinite(u_arr)
            if np.sum(fin_mask) >= 10:
                rf = r_arr[fin_mask]
                gf = gw_arr[fin_mask]
                uf = u_arr[fin_mask]
                r_base = float(np.median(rf))
                g_base = float(np.median(gf))
                u_base = float(np.median(uf))
                storm_idx = np.flatnonzero(rf > r_base + 15.0)
                if len(storm_idx) >= 2:
                    g_during = float(np.max(gf[storm_idx])) - g_base
                    u_during = float(np.max(uf[storm_idx])) - u_base
                    if g_during > 1.0 and u_during > 10.0:
                        transient_storm_coherent = True

        if (dr > 15.0 or dgw > 2.0) and du > 12.0:
            env_events.append(
                "Coherent storm/hydrological infiltration signal (rainfall/groundwater and pore pressure rose together)"
            )
        elif transient_storm_coherent:
            env_events.append(
                "Coherent transient storm pulse (rainfall, groundwater head, and pore pressure peaked concurrently)"
            )
        elif has_gw and has_rain and du > 20.0 and abs(dgw) < 0.8 and abs(dr) < 3.0 and not transient_storm_coherent:
            # Isolated pore-pressure drift without hydrological support
            coherence["pore_pressure_kpa"] -= 0.35
            conflicts["pore_pressure_kpa"].append(
                "Pore pressure drifted (+{:.1f} kPa) without corroborating rainfall or groundwater rise".format(du)
            )
        elif has_gw and dgw > 4.0 and du < -5.0:
            coherence["pore_pressure_kpa"] -= 0.35
            coherence["groundwater_level"] -= 0.25
            conflicts["pore_pressure_kpa"].append("Opposing trends: groundwater rising while pore pressure dropping")
            conflicts["groundwater_level"].append("Opposing trends with pore pressure")

    # 2. Kinematic coherence: deformation_rate_mm_day vs displacement_mm
    if "deformation_rate_mm_day" in cleaned_map and "displacement_mm" in cleaned_map:
        rate = cleaned_map["deformation_rate_mm_day"]
        disp = cleaned_map["displacement_mm"]
        valid = np.isfinite(rate) & np.isfinite(disp)
        if np.sum(valid) >= 5:
            r_fin = rate[valid]
            d_fin = disp[valid]
            d_diff = np.diff(d_fin)
            # Cumulative displacement should not sharply reverse downward (-15 mm/step)
            negative_jumps = int(np.sum(d_diff < -15.0))
            if negative_jumps > 0:
                coherence["displacement_mm"] -= min(0.5, 0.2 * negative_jumps)
                conflicts["displacement_mm"].append(
                    f"Cumulative displacement reversed sharply ({negative_jumps} negative steps)"
                )

            # Compare displacement rate vs incremental displacement change
            k_tail = min(5, len(r_fin))
            tail_rate = float(np.median(r_fin[-k_tail:]))
            tail_disp_change = float(d_fin[-1] - d_fin[-k_tail])
            disp_rate_est = tail_disp_change / max(1, k_tail - 1)
            if tail_rate > 12.0 and abs(tail_disp_change) < 0.5:
                coherence["deformation_rate_mm_day"] -= 0.35
                coherence["displacement_mm"] -= 0.35
                conflicts["deformation_rate_mm_day"].append(
                    f"Velocity reports {tail_rate:.1f} mm/day while cumulative displacement remained static"
                )
                conflicts["displacement_mm"].append(
                    "Displacement static despite high radar deformation velocity"
                )
            elif disp_rate_est > max(5.0, 2.5 * tail_rate + 3.0):
                coherence["displacement_mm"] -= 0.35
                conflicts["displacement_mm"].append(
                    f"Displacement grew faster ({disp_rate_est:.1f} mm/step) than radar velocity ({tail_rate:.1f} mm/day)"
                )
            elif tail_rate > 6.0 and tail_disp_change > 5.0 and du_pos(cleaned_map):
                env_events.append(
                    "Coherent accelerating deformation coupled with pore-pressure/displacement progression"
                )

    # 3. Operational blasting coherence
    if "blast_intensity" in series_map and recent_blasting is not None and len(recent_blasting) == len(series_map["blast_intensity"]):
        b_arr = series_map["blast_intensity"]
        rb_arr = np.asarray(recent_blasting, dtype=float)
        valid = np.isfinite(b_arr) & np.isfinite(rb_arr)
        mismatch = int(np.sum(valid & (((rb_arr == 0) & (b_arr > 0.5)) | ((rb_arr == 1) & (b_arr <= 0.01)))))
        if mismatch > 0:
            coherence["blast_intensity"] -= min(0.5, 0.15 * mismatch)
            conflicts["blast_intensity"].append(
                f"Blast intensity inconsistent with recent_blasting flag in {mismatch} samples"
            )

    for k in coherence:
        coherence[k] = float(np.clip(coherence[k], 0.0, 1.0))

    return coherence, conflicts, env_events


def du_pos(cleaned_map: Mapping[str, np.ndarray]) -> bool:
    if "pore_pressure_kpa" not in cleaned_map:
        return True
    arr = cleaned_map["pore_pressure_kpa"]
    fin = arr[np.isfinite(arr)]
    if len(fin) < 4:
        return True
    return float(np.median(fin[-3:]) - np.median(fin[:3])) >= -5.0


def evaluate_sensor_channel(
    sensor_name: str,
    values: Sequence[Any],
    *,
    timestamps: Optional[Sequence[float]] = None,
    comm_ok: Optional[Sequence[bool]] = None,
    consistency_score: float = 1.0,
    consistency_issues: Optional[Sequence[str]] = None,
    corroborated_shift: bool = False,
) -> SensorTrustResult:
    """Evaluate a single sensor series and compute its explainable reliability score in [0, 1]."""
    spec = SENSOR_SPECS.get(
        sensor_name,
        {"min": -1e6, "max": 1e6, "expected_noise": 1.0, "zero_inflated": False, "label": sensor_name},
    )
    raw_arr = _to_float_array(values)
    n = len(raw_arr)
    if n == 0:
        raise ValueError(f"Sensor '{sensor_name}' sequence cannot be empty.")

    # Check raw non-numeric / sentinel / NaN values before physical range filtering
    raw_missing_mask = ~np.isfinite(raw_arr)
    missing_count = int(np.sum(raw_missing_mask))
    missing_rate = missing_count / n
    max_gap = _max_missing_run(raw_missing_mask)

    # 1. Completeness score
    completeness = 1.0 - missing_rate
    if max_gap >= 3:
        completeness -= min(0.40, 0.07 * (max_gap - 2))
    completeness = float(np.clip(completeness, 0.0, 1.0))

    faults: List[str] = []
    env_signals: List[str] = []
    if missing_count > 0:
        faults.append(f"Missing/sentinel readings: {missing_count}/{n} (max consecutive gap: {max_gap})")

    # 2. Physical plausibility score
    lo, hi = float(spec["min"]), float(spec["max"])
    finite_mask = np.isfinite(raw_arr)
    implausible_mask = finite_mask & ((raw_arr < lo) | (raw_arr > hi))
    n_implausible = int(np.sum(implausible_mask))
    if n_implausible > 0:
        faults.append(f"Physically implausible values outside [{lo}, {hi}] ({n_implausible} samples)")
    plausibility = 1.0 - (n_implausible / max(1, int(np.sum(finite_mask)))) if np.any(finite_mask) else 0.0
    # Severe penalty if the latest reading itself is physically impossible
    if n > 0 and finite_mask[-1] and implausible_mask[-1]:
        plausibility = min(plausibility, 0.15)
    plausibility = float(np.clip(plausibility, 0.0, 1.0))

    # Strip implausible values before temporal filtering
    valid_arr = raw_arr.copy()
    valid_arr[implausible_mask] = np.nan

    # 3. Communication status score
    comm_score, comm_issues = _communication_score(n, raw_missing_mask, comm_ok, timestamps)
    faults.extend(comm_issues)

    # 4. Temporal stability: stuck sensor & noise bursts (skip stuck/drift checks on quasi-static weight=0 design inputs)
    is_quasi_static = float(spec.get("weight", 0.05)) <= 0.0
    if is_quasi_static:
        stuck, stuck_run = False, 0
        noisy, noise_ratio = False, 1.0
    else:
        stuck, stuck_run = _detect_stuck_run(valid_arr, zero_inflated=bool(spec["zero_inflated"]))
        noisy, noise_ratio = _detect_noise_burst(valid_arr, expected_noise=float(spec["expected_noise"]))
        if not noisy and n_implausible >= 1:
            # Rapid oscillations crossing physical bounds also indicate high-frequency instability
            noisy_raw, raw_ratio = _detect_noise_burst(raw_arr, expected_noise=float(spec["expected_noise"]))
            if noisy_raw:
                noisy, noise_ratio = True, raw_ratio
    stability = 1.0
    if stuck:
        stability -= min(0.75, 0.45 + 0.05 * (stuck_run - 5))
        faults.append(f"Stuck sensor detected ({stuck_run} identical consecutive readings)")
    if noisy:
        stability -= min(0.65, 0.25 + 0.10 * (noise_ratio - 3.5))
        faults.append(f"Excessive measurement noise/instability ({noise_ratio:.1f}x baseline)")
    stability = float(np.clip(stability, 0.0, 1.0))

    # 5. Kalman filter for sudden abnormal spikes & drift detection
    cleaned_arr, _innov, std_innov = _kalman_local_trend(
        valid_arr, expected_noise=float(spec["expected_noise"])
    )
    spike_mask = np.isfinite(valid_arr) & (np.abs(std_innov) > 4.2)
    # Distinguish sudden isolated spikes from genuine multi-sensor transitions
    n_spikes = int(np.sum(spike_mask))
    drift_detected, cusum_max, drift_steps = _detect_drift_cusum(
        valid_arr,
        std_innov,
        float(spec["expected_noise"]),
        is_cumulative=(sensor_name == "displacement_mm"),
    )

    anomaly_score = 1.0
    if n_spikes > 0:
        # Check if spikes are isolated or occurred right at a corroborated event step
        if corroborated_shift and n_spikes <= 10 and float(np.max(np.abs(std_innov))) < 20.0:
            env_signals.append("Step/pulse transition corroborated across coupled sensors")
        elif sensor_name == "rainfall_mm" and corroborated_shift and float(np.max(np.abs(std_innov))) < 40.0:
            env_signals.append("Storm rainfall burst corroborated by groundwater/pore-pressure response")
        else:
            anomaly_score -= min(0.55, 0.18 * n_spikes)
            faults.append(f"Sudden abnormal spike(s) detected ({n_spikes} samples, max |z|={np.max(np.abs(std_innov)):.1f})")

    if drift_detected:
        if corroborated_shift:
            env_signals.append(f"Sustained shift corroborated by coupled channels (CUSUM={cusum_max:.1f}); treated as environmental change")
        else:
            anomaly_score -= min(0.55, 0.30 + 0.03 * drift_steps)
            faults.append(f"Uncorroborated sensor drift detected (CUSUM={cusum_max:.1f})")
    anomaly_score = float(np.clip(anomaly_score, 0.0, 1.0))

    # 6. Cross-sensor consistency
    consistency = float(np.clip(consistency_score, 0.0, 1.0))
    if consistency_issues:
        faults.extend(consistency_issues)

    # Explainable bottleneck-aware reliability formula in [0, 1]:
    # Hard data integrity gates (plausibility, completeness, communication) multiply
    # a bottleneck-sensitive behavioral score (so a single severe behavioral fault
    # cannot be masked by healthy scores in unrelated dimensions).
    integrity_gate = plausibility * (completeness ** 0.85) * (comm_score ** 0.70)
    weighted_behavior = 0.35 * stability + 0.35 * consistency + 0.30 * anomaly_score
    min_behavior = min(stability, consistency, anomaly_score)
    behavioral_score = 0.55 * min_behavior + 0.45 * weighted_behavior
    reliability = float(np.clip(integrity_gate * behavioral_score, 0.0, 1.0))

    if reliability >= 0.75:
        status = "TRUSTED"
    elif reliability >= 0.45:
        status = "DEGRADED"
    else:
        status = "UNTRUSTED"

    latest_raw = None if not np.isfinite(raw_arr[-1]) else round(float(raw_arr[-1]), 4)
    latest_clean = None if not np.isfinite(cleaned_arr[-1]) else round(float(cleaned_arr[-1]), 4)
    explanation = (
        "; ".join(faults)
        if faults
        else ("; ".join(env_signals) if env_signals else "All completeness, plausibility, temporal, and cross-sensor checks nominal.")
    )

    return SensorTrustResult(
        sensor_name=sensor_name,
        reliability_score=reliability,
        trust_status=status,
        subscores={
            "completeness": completeness,
            "communication": comm_score,
            "plausibility": plausibility,
            "temporal_stability": stability,
            "consistency": consistency,
            "anomaly_free": anomaly_score,
        },
        detected_faults=faults,
        environmental_signals=env_signals,
        cleaned_series=[None if not np.isfinite(v) else float(v) for v in cleaned_arr],
        latest_raw_value=latest_raw,
        latest_cleaned_value=latest_clean,
        explanation=explanation,
    )


def evaluate_sensor_network(
    telemetry_series: Mapping[str, Sequence[Any]],
    *,
    timestamps: Optional[Sequence[float]] = None,
    comm_status: Optional[Mapping[str, Sequence[bool]]] = None,
    recent_blasting: Optional[Sequence[int]] = None,
) -> Dict[str, Any]:
    """Evaluate a multi-sensor monitoring network holistically.

    Separates genuine environmental events (e.g., storm surge raising rainfall,
    groundwater, and pore pressure together; or accelerating creep across rate &
    displacement) from isolated sensor faults, returning per-sensor reliability
    scores, cleaned series, overall reliability, and actionable recommendations.
    """
    if not telemetry_series:
        raise ValueError("telemetry_series must contain at least one sensor channel.")

    raw_map: Dict[str, np.ndarray] = {}
    cleaned_pre_map: Dict[str, np.ndarray] = {}
    for name, seq in telemetry_series.items():
        arr = _to_float_array(seq)
        spec = SENSOR_SPECS.get(name, {"min": -1e6, "max": 1e6, "expected_noise": 1.0})
        valid = arr.copy()
        valid[(valid < spec["min"]) | (valid > spec["max"])] = np.nan
        kf_clean, _, _ = _kalman_local_trend(valid, expected_noise=float(spec["expected_noise"]))
        raw_map[name] = arr
        cleaned_pre_map[name] = kf_clean

    coherence_scores, conflict_msgs, env_events = _cross_sensor_coherence(
        raw_map, cleaned_pre_map, recent_blasting=recent_blasting
    )
    has_corroborated_env_change = len(env_events) > 0

    sensor_results: Dict[str, SensorTrustResult] = {}
    for name, seq in telemetry_series.items():
        # Corroborated environmental changes protect coupled hydro/kinematic channels
        # from being misclassified as sensor drift when coherence is high.
        corroborated = (
            has_corroborated_env_change
            and coherence_scores.get(name, 1.0) >= 0.80
            and name in {"rainfall_mm", "groundwater_level", "pore_pressure_kpa", "deformation_rate_mm_day", "displacement_mm"}
        )
        c_ok = comm_status.get(name) if comm_status else None
        sensor_results[name] = evaluate_sensor_channel(
            name,
            seq,
            timestamps=timestamps,
            comm_ok=c_ok,
            consistency_score=coherence_scores.get(name, 1.0),
            consistency_issues=conflict_msgs.get(name, []),
            corroborated_shift=corroborated,
        )

    # Compute weighted overall reliability with critical-sensor and worst-sensor bottleneck guards
    weighted_sum = 0.0
    total_weight = 0.0
    min_critical_rel = 1.0
    min_any_rel = 1.0
    critical_channels = {"pore_pressure_kpa", "deformation_rate_mm_day", "groundwater_level", "displacement_mm"}

    all_issues: List[str] = []
    for name, res in sensor_results.items():
        w = float(SENSOR_SPECS.get(name, {}).get("weight", 0.05))
        if w <= 0.0:
            w = 0.02
        weighted_sum += w * res.reliability_score
        total_weight += w
        min_any_rel = min(min_any_rel, res.reliability_score)
        if name in critical_channels:
            min_critical_rel = min(min_critical_rel, res.reliability_score)
        for f in res.detected_faults:
            all_issues.append(f"{name}: {f}")

    mean_rel = weighted_sum / max(1e-9, total_weight)
    overall_reliability = float(np.clip(0.50 * mean_rel + 0.30 * min_critical_rel + 0.20 * min_any_rel, 0.0, 1.0))

    if overall_reliability >= 0.75:
        network_status = "TRUSTED"
    elif overall_reliability >= 0.45:
        network_status = "DEGRADED"
    else:
        network_status = "UNTRUSTED"

    return {
        "overall_reliability": round(overall_reliability, 4),
        "network_status": network_status,
        "sufficient_for_confident_prediction": overall_reliability >= 0.55 and min_critical_rel >= 0.40,
        "sensor_reliabilities": {k: round(v.reliability_score, 4) for k, v in sensor_results.items()},
        "sensor_details": {k: v.to_dict() for k, v in sensor_results.items()},
        "cleaned_latest_values": {k: v.latest_cleaned_value for k, v in sensor_results.items()},
        "cleaned_series": {k: v.cleaned_series for k, v in sensor_results.items()},
        "detected_issues": all_issues,
        "environmental_events_detected": env_events,
    }


def evaluate_snapshot_trust(
    snapshot: Mapping[str, Any],
    history: Optional[Sequence[Mapping[str, Any]]] = None,
) -> Dict[str, Any]:
    """Convenience adapter for single-snapshot /predict calls with optional sector history."""
    channels = [
        "rainfall_mm",
        "groundwater_level",
        "pore_pressure_kpa",
        "deformation_rate_mm_day",
        "displacement_mm",
        "blast_intensity",
        "equipment_load",
        "slope_height_m",
        "slope_angle_deg",
        "cohesion_kpa",
        "friction_angle_deg",
        "unit_weight_kn_m3",
    ]
    records = list(history or []) + [dict(snapshot)]
    series: Dict[str, List[Any]] = {}
    for ch in channels:
        if any(ch in r for r in records):
            series[ch] = [r.get(ch, None) for r in records]
    rb = [int(r.get("recent_blasting", 0) or 0) for r in records] if any("recent_blasting" in r for r in records) else None
    return evaluate_sensor_network(series, recent_blasting=rb)
