"""Automated tests for Phase 10 — Control Room Endpoints, TTA Fix & Fault Simulator."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)


@pytest.mark.parametrize(
    "fault_mode",
    [
        "normal",
        "genuine_storm_creep",
        "random_missing",
        "burst_missing",
        "gaussian_noise",
        "sudden_drift",
        "stuck_sensor",
        "implausible_values",
        "multi_sensor_failure",
    ],
)
def test_all_sensor_fault_scenarios_return_meaningful_results(fault_mode):
    response = client.post(
        "/simulate/sensor-fault",
        json={"sector_id": "S4", "fault_mode": fault_mode, "seed": 42},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["fault_mode"] == fault_mode
    assert body["simulation_mode"] == "DEMO / SIMULATED TELEMETRY"
    assert body["human_review_required"] is True
    assert body["trust_prediction"]["candidate_risk_category"] in {
        "Low",
        "Moderate",
        "High",
        "Critical",
    }
    assert body["trust_prediction"]["overall_data_reliability"] is not None
    assert body["temporal_analysis"]["early_warning_level"] in {
        "NORMAL",
        "ADVISORY",
        "WATCH",
        "WARNING",
        "CRITICAL",
        "SENSOR_HOLD",
    }


def test_simulate_sensor_fault_endpoint_and_abstention():
    res_clean = client.post("/simulate/sensor-fault", json={"sector_id": "S4", "fault_mode": "normal", "seed": 42})
    assert res_clean.status_code == 200
    clean = res_clean.json()
    assert clean["simulation_mode"] == "DEMO / SIMULATED TELEMETRY"
    assert clean["human_review_required"] is True
    assert clean["trust_prediction"]["network_trust_status"] == "TRUSTED"

    res_burst = client.post("/simulate/sensor-fault", json={"sector_id": "S4", "fault_mode": "burst_missing", "seed": 42})
    assert res_burst.status_code == 200
    burst = res_burst.json()
    assert burst["trust_prediction"]["abstained"] is True
    assert burst["temporal_analysis"]["early_warning_level"] == "SENSOR_HOLD"

    res_storm = client.post("/simulate/sensor-fault", json={"sector_id": "S4", "fault_mode": "genuine_storm_creep", "seed": 42})
    assert res_storm.status_code == 200
    storm = res_storm.json()
    assert storm["trust_prediction"]["overall_data_reliability"] >= 0.70

    bad = client.post("/simulate/sensor-fault", json={"sector_id": "S4", "fault_mode": "nonexistent_mode"})
    assert bad.status_code == 422


def test_research_rigor_summary_and_fixed_tta():
    rigor = client.get("/research/rigor-summary")
    assert rigor.status_code == 200
    body = rigor.json()
    assert body["human_review_required"] is True
    assert "sensor_trust" in body["benchmarks"]
    assert "rigorous_suite" in body["benchmarks"]
    assert len(body["benchmarks"]) == 6
    assert all(body["benchmarks"].values())

    tta = client.post("/simulate/tta?mine_key=mine_alpha")
    assert tta.status_code == 200
    tb = tta.json()
    assert tb["dataset_type"] == "DEMO/SYNTHETIC"
    assert "unadapted" in tb and "adapted_tta" in tb


def test_assistant_supported_questions_return_human_readable_text():
    questions = [
        "Which sector requires engineering review?",
        "Which sector has the highest predicted risk?",
        "Why is Sector S4 classified as high risk?",
        "What is the current Factor of Safety for S4?",
        "Which sensor is unreliable for S4?",
        "What evidence supports this prediction for S4?",
        "What happens if rainfall increases?",
        "Compare S2 and S4.",
        "Explain the model limitations.",
        "Show historical risk trends for S4.",
        "Open the simulation lab.",
    ]
    for question in questions:
        response = client.post("/assistant/query", json={"query": question})
        assert response.status_code == 200
        body = response.json()
        assert isinstance(body.get("text"), str)
        assert body["text"].strip()
        assert body["intent"] != "fallback"
        assert body["text"].strip().startswith("{") is False
