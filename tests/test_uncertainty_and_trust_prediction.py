"""Tests for TALUS 3.0 Uncertainty Quantification, Calibration, and Trust-Aware Prediction."""
from __future__ import annotations

import numpy as np
import pytest
from fastapi.testclient import TestClient

from backend.main import app
from backend.trust_predictor import predict_trust_aware, train_trust_aware_bundle
from backend.uncertainty import (
    conformal_predict_sets_from_quantile,
    decompose_prediction_uncertainty,
    expected_calibration_error,
    fit_split_conformal_quantile,
    multiclass_brier_score,
)

client = TestClient(app)


def test_brier_and_ece_calibration_metrics():
    y_true = [0, 1, 2, 3]
    perfect = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]]
    assert multiclass_brier_score(y_true, perfect) == pytest.approx(0.0)
    assert expected_calibration_error(y_true, perfect) == pytest.approx(0.0)

    overconfident_wrong = [[0.0, 0.9, 0.05, 0.05]] * 4
    assert multiclass_brier_score(y_true, overconfident_wrong) > 1.0
    assert expected_calibration_error(y_true, overconfident_wrong) > 0.5


def test_split_conformal_quantile_and_prediction_sets():
    rng = np.random.default_rng(42)
    cal_probs = []
    cal_labels = []
    for _ in range(100):
        c = int(rng.integers(0, 4))
        p = np.full(4, 0.04)
        p[c] = 0.88
        cal_probs.append(p.tolist())
        cal_labels.append(c)

    q = fit_split_conformal_quantile(cal_probs, cal_labels, alpha=0.10)
    assert 0.0 <= q <= 0.20
    sets = conformal_predict_sets_from_quantile([[0.89, 0.05, 0.03, 0.03], [0.40, 0.35, 0.15, 0.10]], q)
    assert sets[0] == ["Low"]
    assert sets[1] == []  # uncertain OOD sample -> empty conformal set triggers abstention


def test_uncertainty_decomposition_distinguishes_sources_and_abstains():
    # Case 1: Trusted sensors, low epistemic disagreement -> HIGH confidence, no abstention
    ens_agreed = [[0.02, 0.03, 0.10, 0.85]] * 5
    mc_clean = {
        "mc_probabilities": [0.02, 0.03, 0.10, 0.85],
        "mc_top_class_std": 0.01,
        "mc_js_divergence": 0.005,
        "fos_mean": 0.72,
        "fos_std": 0.02,
        "fos_ci_90": [0.69, 0.75],
        "p_fos_below_1": 1.0,
    }
    res_clean = decompose_prediction_uncertainty(
        ens_agreed, mc_clean, overall_reliability=0.96, min_critical_reliability=0.92, conformal_quantile=0.35
    )
    assert res_clean["abstained"] is False
    assert res_clean["prediction_sufficiently_reliable"] is True
    assert res_clean["predicted_risk_category"] == "Critical"
    assert res_clean["prediction_confidence_level"] == "HIGH"
    assert res_clean["uncertainty"]["sensor_reliability_uncertainty"] < 0.10

    # Case 2: Severe sensor degradation -> high sensor_reliability_uncertainty -> ABSTAIN
    mc_noisy = {
        "mc_probabilities": [0.15, 0.35, 0.30, 0.20],
        "mc_top_class_std": 0.18,
        "mc_js_divergence": 0.15,
        "fos_mean": 1.15,
        "fos_std": 0.35,
        "fos_ci_90": [0.65, 1.75],
        "p_fos_below_1": 0.38,
    }
    res_bad = decompose_prediction_uncertainty(
        ens_agreed, mc_noisy, overall_reliability=0.38, min_critical_reliability=0.22, conformal_quantile=0.35
    )
    assert res_bad["abstained"] is True
    assert res_bad["prediction_sufficiently_reliable"] is False
    assert res_bad["predicted_risk_category"] == "ABSTAIN"
    assert res_bad["prediction_confidence_level"] == "LOW"
    assert res_bad["uncertainty"]["sensor_reliability_uncertainty"] > res_clean["uncertainty"]["sensor_reliability_uncertainty"]
    assert len(res_bad["abstention_reasons"]) >= 2


def test_predict_trust_aware_handles_healthy_and_corrupted_histories():
    healthy_hist = []
    rng = np.random.default_rng(7)
    for t in range(15):
        gw = 6.0 + rng.normal(0, 0.15)
        rain = max(0.0, 4.0 + rng.normal(0, 0.5))
        u = 9.81 * gw + 0.85 * rain + rng.normal(0, 1.5)
        rate = max(0.1, 1.2 + rng.normal(0, 0.1))
        healthy_hist.append({
            "slope_height_m": 45.0, "slope_angle_deg": 32.0, "cohesion_kpa": 55.0,
            "friction_angle_deg": 34.0, "unit_weight_kn_m3": 24.0, "rainfall_mm": rain,
            "groundwater_level": gw, "pore_pressure_kpa": u,
            "deformation_rate_mm_day": rate, "displacement_mm": 10.0 + rate * (t + 1),
            "recent_blasting": 0, "blast_intensity": 0.0, "equipment_load": 15.0,
        })

    out_ok = predict_trust_aware(healthy_hist[-1], history=healthy_hist[:-1], mc_samples=24)
    assert out_ok["overall_data_reliability"] >= 0.80
    assert out_ok["abstained"] is False
    assert out_ok["predicted_risk_category"] in {"Low", "Moderate", "High", "Critical"}
    assert sum(out_ok["class_probabilities"].values()) == pytest.approx(1.0, abs=1e-4)

    # Corrupt latest 7 readings of pore pressure (missing/implausible) + stuck deformation rate
    corrupted = [dict(r) for r in healthy_hist]
    for i in range(8, 15):
        corrupted[i]["pore_pressure_kpa"] = -999.0 if i % 2 == 0 else None
        corrupted[i]["deformation_rate_mm_day"] = 12.3456
    corrupted[-1]["rainfall_mm"] = -15.0

    out_bad = predict_trust_aware(corrupted[-1], history=corrupted[:-1], mc_samples=24)
    assert out_bad["overall_data_reliability"] < 0.55
    assert out_bad["abstained"] is True
    assert out_bad["predicted_risk_category"] == "ABSTAIN"
    assert out_bad["prediction_sufficiently_reliable"] is False
    assert "sensor verification" in out_bad["recommended_action"].lower()


def test_api_predict_and_trust_aware_endpoints():
    payload = {
        "sector_id": "S2",
        "slope_height_m": 55, "slope_angle_deg": 35, "cohesion_kpa": 50,
        "friction_angle_deg": 32, "unit_weight_kn_m3": 24,
        "rainfall_mm": 10, "groundwater_level": 7, "pore_pressure_kpa": 75,
        "deformation_rate_mm_day": 1.8, "displacement_mm": 14,
        "recent_blasting": 0, "blast_intensity": 0, "equipment_load": 15,
        "scenario_name": "Trust-aware API test",
    }
    r1 = client.post("/predict", json=payload)
    assert r1.status_code == 200
    d1 = r1.json()
    assert "overall_data_reliability" in d1
    assert "uncertainty" in d1
    assert "model_uncertainty" in d1["uncertainty"]
    assert "data_uncertainty" in d1["uncertainty"]
    assert "sensor_reliability_uncertainty" in d1["uncertainty"]
    assert sum(d1["class_probabilities"].values()) == pytest.approx(1.0, abs=1e-3)

    # Permissive raw telemetry endpoint accepts missing & implausible sensor inputs and abstains
    raw_bad = {
        "sector_id": "S4",
        "slope_height_m": 70, "slope_angle_deg": 45, "cohesion_kpa": 30,
        "friction_angle_deg": 28, "unit_weight_kn_m3": 25,
        "rainfall_mm": -25.0, "groundwater_level": None, "pore_pressure_kpa": -999.0,
        "deformation_rate_mm_day": None, "displacement_mm": None,
        "recent_blasting": 0, "blast_intensity": 4.0, "equipment_load": 20,
    }
    r2 = client.post("/predict/trust-aware", json=raw_bad)
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["abstained"] is True
    assert d2["ml_risk_label"] == "ABSTAIN"
    assert d2["prediction_sufficiently_reliable"] is False
    assert len(d2["detected_issues"]) >= 2
