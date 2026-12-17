"""Unit and fault-injection tests for TALUS 3.0 Sensor Trust Intelligence Engine."""
from __future__ import annotations

import numpy as np
import pytest

from backend.sensor_trust import (
    evaluate_sensor_channel,
    evaluate_sensor_network,
    evaluate_snapshot_trust,
)


def _healthy_network(n: int = 30, seed: int = 42) -> dict[str, list[float]]:
    rng = np.random.default_rng(seed)
    rain = np.clip(rng.normal(2.0, 0.8, n), 0.0, None)
    gw = 10.0 + rng.normal(0.0, 0.25, n)
    u = 9.81 * gw + 0.85 * rain + rng.normal(0.0, 2.5, n)
    rate = np.clip(2.0 + rng.normal(0.0, 0.2, n), 0.1, None)
    disp = 20.0 + np.cumsum(rate) + rng.normal(0.0, 0.8, n)
    return {
        "rainfall_mm": rain.tolist(),
        "groundwater_level": gw.tolist(),
        "pore_pressure_kpa": u.tolist(),
        "deformation_rate_mm_day": rate.tolist(),
        "displacement_mm": disp.tolist(),
    }


def test_healthy_network_scores_high_and_trusted():
    net = evaluate_sensor_network(_healthy_network())
    assert net["overall_reliability"] >= 0.85
    assert net["network_status"] == "TRUSTED"
    assert net["sufficient_for_confident_prediction"] is True
    assert net["detected_issues"] == []
    for score in net["sensor_reliabilities"].values():
        assert 0.80 <= score <= 1.0


def test_detects_missing_and_consecutive_dropouts():
    data = _healthy_network()
    # Inject a 6-sample consecutive communication/missingness gap in pore_pressure_kpa
    for i in range(18, 24):
        data["pore_pressure_kpa"][i] = None
    net = evaluate_sensor_network(data)
    pp = net["sensor_details"]["pore_pressure_kpa"]
    assert pp["subscores"]["completeness"] < 0.80
    assert pp["subscores"]["communication"] < 0.70
    assert pp["reliability_score"] < 0.65
    assert any("Missing/sentinel" in f for f in pp["detected_faults"])
    assert any("Consecutive communication" in f for f in pp["detected_faults"])


def test_detects_physically_implausible_and_sentinel_values():
    data = _healthy_network()
    data["rainfall_mm"][-1] = -18.5
    data["groundwater_level"][10] = -999.0
    net = evaluate_sensor_network(data)
    rain_d = net["sensor_details"]["rainfall_mm"]
    gw_d = net["sensor_details"]["groundwater_level"]
    assert rain_d["subscores"]["plausibility"] <= 0.25
    assert rain_d["reliability_score"] <= 0.25
    assert any("Physically implausible" in f for f in rain_d["detected_faults"])
    assert any("Missing/sentinel" in f for f in gw_d["detected_faults"])


def test_detects_stuck_sensor_without_penalizing_dry_zero_rainfall():
    data = _healthy_network()
    # Dry period: rainfall = 0.0 for 20 steps -> should NOT be flagged as stuck
    data["rainfall_mm"] = [0.0] * 30
    # Adjust pore pressure to match dry baseline
    gw = np.array(data["groundwater_level"])
    rng = np.random.default_rng(7)
    data["pore_pressure_kpa"] = (9.81 * gw + rng.normal(0, 2.0, 30)).tolist()
    # Stuck piezometer: frozen non-zero constant for last 10 readings
    for i in range(20, 30):
        data["pore_pressure_kpa"][i] = 98.1234

    net = evaluate_sensor_network(data)
    assert not any("Stuck" in f for f in net["sensor_details"]["rainfall_mm"]["detected_faults"])
    pp = net["sensor_details"]["pore_pressure_kpa"]
    assert pp["subscores"]["temporal_stability"] < 0.70
    assert any("Stuck sensor" in f for f in pp["detected_faults"])


def test_detects_noise_burst_and_sudden_abnormal_spike():
    data = _healthy_network()
    rng = np.random.default_rng(99)
    # High-frequency erratic jitter on deformation_rate_mm_day
    for i in range(18, 30):
        data["deformation_rate_mm_day"][i] += float(rng.choice([-1, 1]) * 18.0)
    # Sudden isolated spike on pore_pressure_kpa
    data["pore_pressure_kpa"][15] += 180.0

    net = evaluate_sensor_network(data)
    rate_d = net["sensor_details"]["deformation_rate_mm_day"]
    pp_d = net["sensor_details"]["pore_pressure_kpa"]
    assert any("Excessive measurement noise" in f for f in rate_d["detected_faults"])
    assert rate_d["reliability_score"] < 0.75
    assert any("Sudden abnormal spike" in f for f in pp_d["detected_faults"])
    # Kalman filter should keep cleaned series close to baseline at spike index
    assert abs(pp_d["latest_cleaned_value"] - pp_d["latest_raw_value"]) < 20.0


def test_detects_uncorroborated_sensor_drift():
    data = _healthy_network(n=35)
    # Gradual uncorroborated drift on pore_pressure_kpa (+3.5 kPa/step over last 20 steps = +70 kPa)
    # while rainfall and groundwater remain flat
    for idx, i in enumerate(range(15, 35)):
        data["pore_pressure_kpa"][i] += 3.5 * (idx + 1)

    net = evaluate_sensor_network(data)
    pp = net["sensor_details"]["pore_pressure_kpa"]
    assert pp["subscores"]["anomaly_free"] < 0.75
    assert pp["subscores"]["consistency"] < 0.85
    assert pp["reliability_score"] < 0.70
    assert any("drift" in f.lower() for f in pp["detected_faults"])


def test_detects_cross_sensor_conflict_and_communication_failure():
    data = _healthy_network(n=25)
    # Velocity reports high speed while cumulative displacement stays flat
    for i in range(15, 25):
        data["deformation_rate_mm_day"][i] = 24.0
        data["displacement_mm"][i] = data["displacement_mm"][14]

    comm = {"deformation_rate_mm_day": [True] * 20 + [False] * 5}
    net = evaluate_sensor_network(data, comm_status=comm)
    rate_d = net["sensor_details"]["deformation_rate_mm_day"]
    disp_d = net["sensor_details"]["displacement_mm"]
    assert rate_d["subscores"]["consistency"] < 0.75
    assert disp_d["subscores"]["consistency"] < 0.75
    assert rate_d["subscores"]["communication"] < 0.65
    assert rate_d["trust_status"] in {"DEGRADED", "UNTRUSTED"}


def test_genuine_coherent_storm_and_creep_not_flagged_as_sensor_fault():
    """Critical research requirement: coherent environmental change != sensor fault."""
    n = 35
    rng = np.random.default_rng(123)
    rain = np.clip(rng.normal(2.0, 0.7, n), 0.0, None)
    gw = 8.0 + rng.normal(0.0, 0.2, n)
    rate = np.clip(1.8 + rng.normal(0.0, 0.15, n), 0.1, None)

    # Genuine monsoon storm event starting at t=18: rain, groundwater, pore pressure,
    # and deformation rate + displacement all rise coherently in physical coupling.
    for k, t in enumerate(range(18, n)):
        ramp = (k + 1) / (n - 18)
        rain[t] += 65.0 * ramp
        gw[t] += 5.5 * ramp
        rate[t] += 8.0 * ramp

    u = 9.81 * gw + 0.85 * rain + rng.normal(0.0, 2.0, n)
    disp = 15.0 + np.cumsum(rate) + rng.normal(0.0, 0.7, n)

    net = evaluate_sensor_network(
        {
            "rainfall_mm": rain.tolist(),
            "groundwater_level": gw.tolist(),
            "pore_pressure_kpa": u.tolist(),
            "deformation_rate_mm_day": rate.tolist(),
            "displacement_mm": disp.tolist(),
        }
    )
    assert len(net["environmental_events_detected"]) >= 1
    assert net["overall_reliability"] >= 0.80
    assert net["network_status"] == "TRUSTED"
    assert net["sufficient_for_confident_prediction"] is True
    assert net["detected_issues"] == []


def test_snapshot_adapter_and_explainability_contract():
    snap = {
        "rainfall_mm": 10.0,
        "groundwater_level": 12.0,
        "pore_pressure_kpa": 126.0,
        "deformation_rate_mm_day": 2.5,
        "displacement_mm": 22.0,
        "recent_blasting": 0,
        "blast_intensity": 5.5,  # Conflict with recent_blasting=0
    }
    res = evaluate_snapshot_trust(snap)
    assert "overall_reliability" in res
    assert 0.0 <= res["overall_reliability"] <= 1.0
    assert res["sensor_details"]["blast_intensity"]["subscores"]["consistency"] < 0.90
    assert len(res["detected_issues"]) >= 1
    with pytest.raises(ValueError):
        evaluate_sensor_channel("pore_pressure_kpa", [])
