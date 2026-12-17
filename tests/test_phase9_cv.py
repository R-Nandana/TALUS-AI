"""Automated tests for Phase 9 — Computer Vision Validation & Leakage Fix."""
from __future__ import annotations

import io
import json
from pathlib import Path

from fastapi.testclient import TestClient

from backend.advanced import classify_material, train_material_classifier
from backend.geological_cv import MATERIAL_FEATURES, extract_image_texture_features_bytes, screen_geological_hazards
from backend.main import app
from backend.yolo_detector import detect_mine_hazards
from scripts.evaluate_cv_validation import _make_structural_test_image

ROOT = Path(__file__).resolve().parents[1]
client = TestClient(app)


def test_material_pipeline_has_zero_test_leakage_and_feature_parity():
    stats = json.loads((ROOT / "data" / "processed" / "image_channel_stats.json").read_text(encoding="utf-8"))
    assert stats.get("computed_on") == "train_split_only"

    pack = train_material_classifier()
    assert pack["split_protocol"] == "train_only_no_test_leakage"
    assert pack["train_rows"] == 256
    assert pack["test_rows"] == 64

    # Live feature extractor must match preprocessed CSV features on raw image files
    import pandas as pd

    feats_df = pd.read_csv(ROOT / "data" / "processed" / "image_features.csv")
    row = feats_df.iloc[0]
    raw = (ROOT / "data" / "raw" / row["filepath"]).read_bytes()
    live_feats = extract_image_texture_features_bytes(raw)
    for col in MATERIAL_FEATURES:
        assert abs(float(live_feats[col]) - float(row[col])) < 1e-4

    clf_out = classify_material(raw)
    assert "predicted_material" in clf_out
    assert "synthetic texture data" in clf_out["disclaimer"].lower()


def test_morphological_geological_screener_distinguishes_hazards_from_intact():
    intact = _make_structural_test_image("intact_rock", seed=101)
    cracked = _make_structural_test_image("linear_crack", seed=201)
    rockfall = _make_structural_test_image("rockfall_debris", seed=301)

    res_intact = screen_geological_hazards(intact)
    res_cracked = screen_geological_hazards(cracked)
    res_rockfall = screen_geological_hazards(rockfall)

    assert res_cracked["visible_crack_score"] > res_intact["visible_crack_score"]
    assert res_cracked["metrics"]["crack_components_detected"] >= 1
    assert res_rockfall["rockfall_indicator_score"] > res_intact["rockfall_indicator_score"]
    assert "NOT trained on site-annotated mine bench photography" in res_intact["capability_disclosure"]


def test_yolo_detector_separates_coco_from_geological_screen_and_api_endpoint():
    cracked = _make_structural_test_image("linear_crack", seed=404)
    buf = io.BytesIO()
    cracked.save(buf, format="JPEG")
    raw = buf.getvalue()

    res = detect_mine_hazards(raw, run_yolo=False)
    assert res["detection_engine"] == "texture_screen"
    assert res["equipment_and_personnel_detections"] == []
    assert "surface_screening" in res
    assert "capability_disclosure" in res
    assert "does not detect people or equipment" in res["model_notice"]

    api_res = client.post("/vision/geological-screen", files={"file": ("crack.jpg", raw, "image/jpeg")})
    assert api_res.status_code == 200
    body = api_res.json()
    assert "surface_screening" in body
    assert "material_classification" in body
    assert "capability_disclosure" in body
