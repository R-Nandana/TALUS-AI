"""Automated tests for Phase 10 — Control Room Endpoints, TTA Fix & Fault Simulator."""
from __future__ import annotations

from fastapi.testclient import TestClient

from backend.main import app

client = TestClient(app)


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

    tta = client.post("/simulate/tta?mine_key=mine_alpha")
    assert tta.status_code == 200
    tb = tta.json()
    assert tb["dataset_type"] == "DEMO/SYNTHETIC"
    assert "unadapted" in tb and "adapted_tta" in tb
