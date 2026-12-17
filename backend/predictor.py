"""
TALUS Predictor Module
======================
Loads persisted model & preprocessor, performs trust-aware physics + ML inference,
uncertainty quantification & abstention, computes explainability feature contributions,
and persists prediction records.
"""

import os
import sys
import json
import joblib
import numpy as np
import pandas as pd
from datetime import datetime
from typing import Dict, Any, List, Optional

ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT_DIR not in sys.path:
    sys.path.append(ROOT_DIR)

from backend.physics import run_physics_assessment
from backend.ml_engine import ModelExplainer, PreprocessingPipeline
from backend.database import save_prediction
from backend.trust_predictor import predict_trust_aware, load_trust_bundle

MODEL_PATH = os.path.join(ROOT_DIR, "models", "model.joblib")
PREP_PATH = os.path.join(ROOT_DIR, "models", "preprocessor.joblib")
META_PATH = os.path.join(ROOT_DIR, "models", "model_metadata.json")
CLEANED_DATA_PATH = os.path.join(ROOT_DIR, "data", "processed", "cleaned_features.csv")

# Global cached predictor state
_MODEL = None
_PREPROCESSOR = None
_METADATA = None
_EXPLAINER = None
_BACKGROUND_X = None


def load_predictor():
    global _MODEL, _PREPROCESSOR, _METADATA, _EXPLAINER, _BACKGROUND_X
    if _MODEL is not None and _PREPROCESSOR is not None:
        return

    if not os.path.exists(MODEL_PATH) or not os.path.exists(PREP_PATH):
        raise FileNotFoundError("Model or preprocessor artifact not found! Run generate_data_and_train.py first.")

    _MODEL = joblib.load(MODEL_PATH)
    _PREPROCESSOR = joblib.load(PREP_PATH)

    with open(META_PATH, "r") as f:
        _METADATA = json.load(f)

    if os.path.exists(CLEANED_DATA_PATH):
        df_bg = pd.read_csv(CLEANED_DATA_PATH)
        _BACKGROUND_X = _PREPROCESSOR.transform(df_bg)
    else:
        _BACKGROUND_X = np.zeros((10, len(_PREPROCESSOR.feature_names)))

    _EXPLAINER = ModelExplainer(
        model=_MODEL,
        preprocessor=_PREPROCESSOR,
        feature_names=_PREPROCESSOR.feature_names,
        background_X=_BACKGROUND_X
    )
    # Pre-warm trust-aware UQ bundle
    load_trust_bundle()


def get_decision_recommendation(ml_risk_label: str, fos: float) -> str:
    if ml_risk_label == "ABSTAIN":
        return "ABSTAIN: Request sensor verification and additional geotechnical inspection before acting on risk classification."
    if ml_risk_label == "Critical" or fos < 1.0:
        return "CRITICAL: Restrict unnecessary access to sector immediately. Activate site-specific geotechnical emergency protocol and initiate slope displacement radar review."
    elif ml_risk_label == "High" or fos < 1.3:
        return "HIGH RISK: Engineering inspection and access review recommended. Increase automated piezometer & Prism monitoring frequency to 15-minute intervals."
    elif ml_risk_label == "Moderate" or fos < 1.5:
        return "MODERATE RISK: Increase observation frequency. Verify pit-wall drainage channels and record post-blast displacement trends."
    else:
        return "LOW RISK: Standard slope monitoring regimen active. Routine visual inspection & daily sensor telemetry."


def predict_sector_risk(input_data: Dict[str, Any]) -> Dict[str, Any]:
    load_predictor()

    history = input_data.get("telemetry_history")
    comm_status = input_data.get("comm_status")

    # Run Trust-Aware Physics + Calibrated ML + UQ + Abstention Pipeline
    trust_res = predict_trust_aware(
        input_data,
        history=history,
        comm_status=comm_status,
    )
    cleaned = trust_res["cleaned_inputs"]
    timestamp_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

    output_record = {
        "sector_id": str(input_data.get("sector_id", "S1")),
        "timestamp": timestamp_str,
        "slope_height_m": float(cleaned["slope_height_m"]),
        "slope_angle_deg": float(cleaned["slope_angle_deg"]),
        "cohesion_kpa": float(cleaned["cohesion_kpa"]),
        "friction_angle_deg": float(cleaned["friction_angle_deg"]),
        "unit_weight_kn_m3": float(cleaned["unit_weight_kn_m3"]),
        "rainfall_mm": float(cleaned["rainfall_mm"]),
        "groundwater_level": float(cleaned["groundwater_level"]),
        "pore_pressure_kpa": float(cleaned["pore_pressure_kpa"]),
        "deformation_rate_mm_day": float(cleaned["deformation_rate_mm_day"]),
        "displacement_mm": float(cleaned["displacement_mm"]),
        "recent_blasting": int(round(cleaned["recent_blasting"])),
        "blast_intensity": float(cleaned["blast_intensity"]),
        "equipment_load": float(cleaned["equipment_load"]),
        "factor_of_safety": float(trust_res["factor_of_safety"]),
        "physics_category": trust_res["physics_category"],
        "physics_description": trust_res["physics_description"],
        "ml_risk_label": trust_res["predicted_risk_category"],
        "predicted_risk_category": trust_res["predicted_risk_category"],
        "candidate_risk_category": trust_res["candidate_risk_category"],
        "ml_risk_probability": round(float(trust_res["top_probability"]), 4),
        "class_probabilities": trust_res["class_probabilities"],
        "decision_recommendation": trust_res["recommended_action"],
        "top_contributors": trust_res["important_contributing_features"],
        "scenario_name": str(input_data.get("scenario_name", "User Prediction")),
        "idempotency_key": input_data.get("idempotency_key"),
        "formulation": "Trust-Aware Limit Equilibrium Infinite Slope + Calibrated Reliability-Aware ML & Conformal UQ",
        "disclaimer": trust_res["disclaimer"],
        # TALUS 3.0 Trust & Uncertainty fields
        "overall_data_reliability": trust_res["overall_data_reliability"],
        "network_trust_status": trust_res["network_trust_status"],
        "individual_sensor_reliability": trust_res["individual_sensor_reliability"],
        "detected_issues": trust_res["detected_issues"],
        "environmental_events_detected": trust_res["environmental_events_detected"],
        "prediction_confidence_level": trust_res["prediction_confidence_level"],
        "prediction_sufficiently_reliable": trust_res["prediction_sufficiently_reliable"],
        "abstained": trust_res["abstained"],
        "abstention_reasons": trust_res["abstention_reasons"],
        "uncertainty": trust_res["uncertainty"],
    }

    db_id = save_prediction(output_record)
    output_record["saved_db_id"] = db_id

    return output_record


def get_model_info() -> Dict[str, Any]:
    load_predictor()
    return _METADATA
