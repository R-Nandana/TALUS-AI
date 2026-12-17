"""TALUS 3.0 — Physics-Informed Machine Learning (PIML) & Monotonicity Audit.

Provides:
  1. Physics-engineered feature pipeline (effective normal stress, pore-pressure
     ratio r_u, mobilized demand 1/FoS, blast demand, hydro-kinematic coupling).
  2. Monotonic Physics-Informed GBDT / Ensemble Classifier with sklearn
     monotonic_cst (+1/-1 domain sign constraints on geotechnical drivers).
  3. Geotechnical monotonicity consistency auditor (measures % of counterfactual
     perturbations where risk predictions obey physical monotonicity laws).
"""
from __future__ import annotations

from typing import Any, Dict, List, Mapping, Sequence, Tuple

import numpy as np
import pandas as pd
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import HistGradientBoostingClassifier
from sklearn.impute import SimpleImputer
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

from backend.physics import calculate_factor_of_safety, engineer_physics_features
from backend.trust_predictor import CORE_FEATURES


RAW_NON_FOS_FEATURES: Tuple[str, ...] = tuple(c for c in CORE_FEATURES if c != "factor_of_safety")

PIML_FEATURES: Tuple[str, ...] = CORE_FEATURES + (
    "effective_normal_stress_kpa",
    "pore_pressure_ratio_ru",
    "mobilized_demand_ratio",
    "blast_seismic_demand",
    "hydro_kinematic_coupling",
)

# Domain-justified monotonic constraints for HistGradientBoostingClassifier (+1 increases risk class, -1 decreases, 0 unconstrained)
# Note: in multi-class HGBDT, monotonic_cst must be 0 or only supported for binary/pairwise;
# for ordinal 4-class risk, we train a monotonic ordinal cumulative-link cascade:
#   P(Y >= 1), P(Y >= 2), P(Y >= 3) using three binary monotonic HistGradientBoostingClassifiers!
PIML_MONOTONIC_CONSTRAINTS: Tuple[int, ...] = (
    0,   # slope_height_m (ambiguous: increases weight & normal stress simultaneously)
    1,   # slope_angle_deg (+ angle -> + risk)
    -1,  # cohesion_kpa (+ cohesion -> - risk)
    -1,  # friction_angle_deg (+ friction -> - risk)
    0,   # unit_weight_kn_m3
    1,   # rainfall_mm (+ rain -> + risk)
    0,   # groundwater_level (coupled via pore pressure)
    1,   # pore_pressure_kpa (+ pore pressure -> + risk)
    1,   # deformation_rate_mm_day (+ velocity -> + risk)
    0,   # displacement_mm
    0,   # recent_blasting
    1,   # blast_intensity (+ blast -> + risk)
    1,   # equipment_load (+ load -> + risk)
    -1,  # factor_of_safety (+ FoS -> - risk)
    -1,  # effective_normal_stress_kpa (+ sigma_n' -> - risk)
    1,   # pore_pressure_ratio_ru (+ r_u -> + risk)
    1,   # mobilized_demand_ratio (+ 1/FoS -> + risk)
    1,   # blast_seismic_demand (+ seismic demand -> + risk)
    1,   # hydro_kinematic_coupling (+ hydro*velocity -> + risk)
)


class MonotonicOrdinalPIMLClassifier:
    """Ordinal cumulative-link physics-informed classifier.

    Decomposes K=4 ordered slope risk classes (Low < Moderate < High < Critical)
    into K-1 binary monotonic HistGradientBoosting models P(Y >= k | x) for k in {1,2,3},
    enforcing monotonic_cst along domain geotechnical drivers (slope angle, pore pressure,
    cohesion, friction, FoS, r_u, 1/FoS, deformation rate).
    Reconstructs valid calibrated class probabilities P(Y = k) summing to 1.
    """

    def __init__(self, random_state: int = 42, l2_regularization: float = 0.5) -> None:
        self.random_state = random_state
        self.l2_regularization = l2_regularization
        self.binary_models: List[Pipeline] = []
        self.classes_ = np.array([0, 1, 2, 3], dtype=int)

    def fit(self, X_df: pd.DataFrame, y: Sequence[int]) -> "MonotonicOrdinalPIMLClassifier":
        X_eng = engineer_physics_features(X_df)[list(PIML_FEATURES)].astype(float)
        y_arr = np.asarray(y, dtype=int)
        self.binary_models = []

        for threshold in (1, 2, 3):
            y_bin = (y_arr >= threshold).astype(int)
            hgb = HistGradientBoostingClassifier(
                max_iter=120,
                learning_rate=0.06,
                max_depth=5,
                min_samples_leaf=12,
                l2_regularization=self.l2_regularization,
                monotonic_cst=list(PIML_MONOTONIC_CONSTRAINTS),
                class_weight="balanced",
                random_state=self.random_state + threshold,
            )
            cal = CalibratedClassifierCV(hgb, method="sigmoid", cv=3, ensemble=False)
            pipe = Pipeline([("imputer", SimpleImputer(strategy="median")), ("clf", cal)])
            pipe.fit(X_eng, y_bin)
            self.binary_models.append(pipe)
        return self

    def predict_proba(self, X_df: pd.DataFrame) -> np.ndarray:
        X_eng = engineer_physics_features(X_df)[list(PIML_FEATURES)].astype(float)
        # Cumulative exceedance probabilities P(Y >= 1), P(Y >= 2), P(Y >= 3)
        ge_probs = [m.predict_proba(X_eng)[:, 1] for m in self.binary_models]
        # Enforce cumulative non-increasing ordering: P(Y>=1) >= P(Y>=2) >= P(Y>=3)
        p_ge1 = np.clip(ge_probs[0], 0.0, 1.0)
        p_ge2 = np.minimum(p_ge1, np.clip(ge_probs[1], 0.0, 1.0))
        p_ge3 = np.minimum(p_ge2, np.clip(ge_probs[2], 0.0, 1.0))

        p0 = 1.0 - p_ge1
        p1 = p_ge1 - p_ge2
        p2 = p_ge2 - p_ge3
        p3 = p_ge3
        probs = np.column_stack([p0, p1, p2, p3])
        probs = np.clip(probs, 1e-9, 1.0)
        return probs / np.sum(probs, axis=1, keepdims=True)

    def predict(self, X_df: pd.DataFrame) -> np.ndarray:
        return np.argmax(self.predict_proba(X_df), axis=1)


def audit_physics_monotonicity(
    predict_proba_fn: Any,
    df_sample: pd.DataFrame,
    *,
    recompute_fos: bool = True,
) -> Dict[str, Any]:
    """Check whether model expected risk score E[Y] obeys geotechnical principles.

    Tests four directional physical perturbations on every sample:
      1. Pore pressure +40 kPa -> expected risk must NOT decrease
      2. Slope angle +6 deg    -> expected risk must NOT decrease
      3. Cohesion +25 kPa      -> expected risk must NOT increase
      4. Friction angle +6 deg -> expected risk must NOT increase
    """
    weights = np.array([0.0, 1.0, 2.0, 3.0])
    base_df = df_sample.copy()
    if recompute_fos and "factor_of_safety" in base_df.columns:
        base_df["factor_of_safety"] = [
            calculate_factor_of_safety(
                r.slope_height_m, r.slope_angle_deg, r.cohesion_kpa,
                r.friction_angle_deg, r.unit_weight_kn_m3, r.pore_pressure_kpa,
                int(r.recent_blasting), r.blast_intensity, r.equipment_load,
            )
            for r in base_df.itertuples(index=False)
        ]
    base_probs = np.asarray(predict_proba_fn(base_df), dtype=float)
    base_risk = base_probs @ weights

    checks = [
        ("pore_pressure_kpa", +40.0, "non_decreasing"),
        ("slope_angle_deg", +6.0, "non_decreasing"),
        ("cohesion_kpa", +25.0, "non_increasing"),
        ("friction_angle_deg", +6.0, "non_increasing"),
    ]
    total_tests = 0
    violations = 0
    per_check: Dict[str, float] = {}

    for col, delta, direction in checks:
        pert = base_df.copy()
        pert[col] = np.clip(pert[col].astype(float) + delta, 1.0, 500.0)
        if col == "slope_angle_deg":
            pert[col] = np.clip(pert[col], 5.0, 85.0)
        if col == "friction_angle_deg":
            pert[col] = np.clip(pert[col], 1.0, 75.0)
        if recompute_fos and "factor_of_safety" in pert.columns:
            pert["factor_of_safety"] = [
                calculate_factor_of_safety(
                    r.slope_height_m, r.slope_angle_deg, r.cohesion_kpa,
                    r.friction_angle_deg, r.unit_weight_kn_m3, r.pore_pressure_kpa,
                    int(r.recent_blasting), r.blast_intensity, r.equipment_load,
                )
                for r in pert.itertuples(index=False)
            ]
        pert_risk = np.asarray(predict_proba_fn(pert), dtype=float) @ weights
        diff = pert_risk - base_risk
        eps = 1e-4
        if direction == "non_decreasing":
            viol = diff < -eps
        else:
            viol = diff > eps
        n_v = int(np.sum(viol))
        violations += n_v
        total_tests += len(pert)
        per_check[col] = round(1.0 - (n_v / max(1, len(pert))), 4)

    return {
        "overall_consistency_rate": round(1.0 - (violations / max(1, total_tests)), 4),
        "total_checks": total_tests,
        "total_violations": violations,
        "per_perturbation_consistency": per_check,
    }
