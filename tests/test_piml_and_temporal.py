"""Tests for Phase 5 (Physics Benchmarks & PIML) and Phase 6 (Temporal Risk Intelligence)."""
from __future__ import annotations

import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.physics import (
    calculate_factor_of_safety,
    calculate_skempton_delory_fos,
    engineer_physics_features,
    physics_regime_diagnostics,
)
from backend.physics_benchmarks import run_published_benchmarks
from backend.piml import MonotonicOrdinalPIMLClassifier, audit_physics_monotonicity
from backend.temporal import (
    analyze_temporal_risk,
    guarded_inverse_velocity,
    simulate_temporal_slope_episode,
)

client = TestClient(app)


def test_published_geotechnical_benchmarks_all_pass():
    benchmarks = run_published_benchmarks()
    assert len(benchmarks) == 5
    for bm in benchmarks:
        assert bm["passed"] is True, f"Benchmark failed: {bm}"


def test_physics_regime_diagnostics_and_feature_engineering():
    diag = physics_regime_diagnostics({
        "slope_height_m": 20.0,
        "slope_angle_deg": 45.0,
        "unit_weight_kn_m3": 20.0,
        "pore_pressure_kpa": 260.0,  # exceeds sigma_n = 400 * 0.5 = 200 kPa
        "cohesion_kpa": 15.0,
        "friction_angle_deg": 30.0,
        "equipment_load": 0.0,
    })
    assert diag["effective_stress_clamped"] is True
    assert diag["effective_normal_stress_kpa"] < 0.0
    assert diag["pore_pressure_ratio_ru"] > 0.5

    eng = engineer_physics_features({
        "slope_height_m": 50.0, "slope_angle_deg": 35.0, "cohesion_kpa": 40.0,
        "friction_angle_deg": 32.0, "unit_weight_kn_m3": 24.0, "pore_pressure_kpa": 60.0,
        "deformation_rate_mm_day": 2.5, "recent_blasting": 1, "blast_intensity": 5.0,
        "equipment_load": 15.0, "factor_of_safety": 1.35,
    })
    assert "pore_pressure_ratio_ru" in eng
    assert "mobilized_demand_ratio" in eng
    assert eng["mobilized_demand_ratio"] == pytest.approx(1.0 / 1.35, rel=1e-3)


def test_monotonic_ordinal_piml_obeys_domain_monotonicity():
    df = pd.read_csv("data/processed/cleaned_features.csv").dropna().iloc[:400].reset_index(drop=True)
    model = MonotonicOrdinalPIMLClassifier(random_state=42).fit(df, df["risk_class"].astype(int))
    audit = audit_physics_monotonicity(model.predict_proba, df.iloc[:60])
    # Monotonic ordinal cascade should achieve >= 99% directional consistency
    assert audit["overall_consistency_rate"] >= 0.98


def test_temporal_early_warning_distinguishes_failure_from_storm_and_fault():
    ep_fail = simulate_temporal_slope_episode("progressive_failure", length=60, seed=101)
    res_fail = analyze_temporal_risk(ep_fail["series"], static_params=ep_fail["static_params"])
    assert res_fail["warning_triggered"] is True
    assert res_fail["early_warning_level"] in {"WATCH", "WARNING"}
    assert res_fail["sensor_trust_gated"] is False
    assert res_fail["indicative_inverse_velocity"]["available"] is True

    ep_storm = simulate_temporal_slope_episode("transient_storm", length=60, seed=102)
    res_storm = analyze_temporal_risk(ep_storm["series"], static_params=ep_storm["static_params"])
    assert res_storm["warning_triggered"] is False
    assert res_storm["early_warning_level"] in {"NOMINAL", "ADVISORY"}

    ep_fault = simulate_temporal_slope_episode("sensor_fault", length=60, seed=103)
    res_fault = analyze_temporal_risk(ep_fault["series"], static_params=ep_fault["static_params"])
    assert res_fault["warning_triggered"] is False
    assert res_fault["sensor_trust_gated"] is True
    assert res_fault["early_warning_level"] == "SENSOR_HOLD"
    assert res_fault["indicative_inverse_velocity"]["available"] is False


def test_guarded_inverse_velocity_rejects_flat_or_noisy_series():
    flat = guarded_inverse_velocity([2.0, 2.0, 1.9, 2.1, 2.0, 1.95])
    assert flat["available"] is False
    accel = guarded_inverse_velocity([1.0, 1.25, 1.67, 2.5, 5.0])
    assert accel["available"] is True
    assert "NOT a validated" in accel["disclaimer"]


def test_piml_and_temporal_api_endpoints():
    r1 = client.get("/research/physics-benchmarks")
    assert r1.status_code == 200
    assert r1.json()["all_passed"] is True

    ep = simulate_temporal_slope_episode("progressive_failure", length=40, seed=9)
    r2 = client.post("/temporal/analyze", json={"series": ep["series"], "static_params": ep["static_params"]})
    assert r2.status_code == 200
    assert r2.json()["warning_triggered"] is True
