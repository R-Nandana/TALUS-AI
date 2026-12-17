"""TALUS 3.0 — Trust-Aware Physics-Informed Prediction Engine.

Implements and serves reliability-aware, uncertainty-quantified mine-slope risk
prediction, strictly separating:
  - Sensor cleaning & reliability scoring (Phase 2: backend/sensor_trust.py)
  - Calibrated base inference & bootstrap epistemic ensemble
  - Monte Carlo sensor-uncertainty propagation through physics FoS + ML
  - Reliability-augmented calibrated classifier (Model C)
  - Split-conformal prediction sets & confidence-aware abstention (Model D)

Zero preprocessing leakage: all imputers, scalers, and probability calibrators
are encapsulated inside scikit-learn Pipelines fitted strictly per training fold.
"""
from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Dict, List, Mapping, Optional, Sequence, Tuple

import joblib
import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.calibration import CalibratedClassifierCV
from sklearn.ensemble import RandomForestClassifier
from sklearn.impute import SimpleImputer
from sklearn.model_selection import StratifiedKFold, cross_val_predict, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

from backend.physics import calculate_factor_of_safety, run_physics_assessment
from backend.sensor_trust import SENSOR_SPECS, evaluate_snapshot_trust
from backend.uncertainty import (
    CLASS_LABELS,
    decompose_prediction_uncertainty,
    fit_split_conformal_quantile,
    propagate_sensor_uncertainty_mc,
)

ROOT = Path(__file__).resolve().parents[1]
CLEANED_DATA_PATH = ROOT / "data" / "processed" / "cleaned_features.csv"
TRUST_BUNDLE_PATH = ROOT / "models" / "trust_aware_bundle.joblib"

CORE_FEATURES: Tuple[str, ...] = (
    "slope_height_m",
    "slope_angle_deg",
    "cohesion_kpa",
    "friction_angle_deg",
    "unit_weight_kn_m3",
    "rainfall_mm",
    "groundwater_level",
    "pore_pressure_kpa",
    "deformation_rate_mm_day",
    "displacement_mm",
    "recent_blasting",
    "blast_intensity",
    "equipment_load",
    "factor_of_safety",
)

RELIABILITY_CHANNELS: Tuple[str, ...] = (
    "rainfall_mm",
    "groundwater_level",
    "pore_pressure_kpa",
    "deformation_rate_mm_day",
    "displacement_mm",
)

RELIABILITY_FEATURES: Tuple[str, ...] = (
    "rel_rainfall_mm",
    "rel_groundwater_level",
    "rel_pore_pressure_kpa",
    "rel_deformation_rate_mm_day",
    "rel_displacement_mm",
    "rel_overall",
)

_TRUST_BUNDLE: Optional[Dict[str, Any]] = None


def make_calibrated_svc_pipeline(random_state: int = 42) -> Pipeline:
    """Leak-free pipeline: median imputer + scaler + Platt-calibrated RBF SVC."""
    base_svc = SVC(
        C=2.0,
        kernel="rbf",
        class_weight="balanced",
        probability=False,
        random_state=random_state,
    )
    calibrated = CalibratedClassifierCV(
        estimator=base_svc,
        method="sigmoid",
        cv=5,
        ensemble=False,
    )
    return Pipeline(
        [
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            ("clf", calibrated),
        ]
    )


def make_raw_svc_pipeline(random_state: int = 42) -> Pipeline:
    """Baseline Model A/B pipeline with internal probability=True (Platt scaling)."""
    return Pipeline(
        [
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            (
                "clf",
                SVC(
                    C=2.0,
                    kernel="rbf",
                    probability=True,
                    class_weight="balanced",
                    random_state=random_state,
                ),
            ),
        ]
    )


def make_reliability_aware_pipeline(random_state: int = 42) -> Pipeline:
    """Model C pipeline taking 14 cleaned physical/telemetry features + 6 reliability features."""
    base_rf = RandomForestClassifier(
        n_estimators=100,
        max_depth=10,
        min_samples_leaf=2,
        class_weight="balanced",
        random_state=random_state,
        n_jobs=1,
    )
    calibrated = CalibratedClassifierCV(
        estimator=base_rf,
        method="sigmoid",
        cv=3,
        ensemble=False,
    )
    return Pipeline(
        [
            ("imputer", SimpleImputer(strategy="median")),
            ("scaler", StandardScaler()),
            ("clf", calibrated),
        ]
    )


def augment_training_with_faults(
    df_train: pd.DataFrame,
    *,
    seed: int = 42,
    copies_per_clean: int = 2,
) -> Tuple[pd.DataFrame, np.ndarray]:
    """Create fault-augmented reliability training rows strictly from a training fold.

    Clean rows get rel_* = 1.0. Augmented copies inject missingness, noise, drift,
    or spikes on 1-2 dynamic sensors, replace corrupted inputs with noisy/imputed
    estimates (simulating imperfect recovery), recompute FoS, and assign realistic
    reliability scores r_s in [0.15, 0.75] so Model C learns when to down-weight
    degraded channels and rely on redundant physics/coupled sensors.
    """
    rng = np.random.default_rng(seed)
    clean_part = df_train[list(CORE_FEATURES)].copy()
    for ch in RELIABILITY_CHANNELS:
        clean_part[f"rel_{ch}"] = 1.0
    clean_part["rel_overall"] = 1.0
    y_clean = df_train["risk_class"].astype(int).to_numpy()

    aug_frames = [clean_part]
    aug_labels = [y_clean]

    medians = df_train[list(CORE_FEATURES)].median()
    stds = df_train[list(CORE_FEATURES)].std().replace(0, 1.0)

    for _copy in range(copies_per_clean):
        part = df_train[list(CORE_FEATURES)].copy().reset_index(drop=True)
        for ch in RELIABILITY_CHANNELS:
            part[f"rel_{ch}"] = 1.0
        part["rel_overall"] = 1.0

        for idx in range(len(part)):
            n_faults = int(rng.choice([1, 1, 2]))
            faulted_chs = rng.choice(RELIABILITY_CHANNELS, size=n_faults, replace=False)
            rels = []
            for ch in faulted_chs:
                rel = float(rng.uniform(0.15, 0.65))
                rels.append(rel)
                part.at[idx, f"rel_{ch}"] = rel
                # Perturb input in proportion to unreliability (imperfect cleaning residual)
                fault_kind = rng.choice(["missing_impute", "noise_residual", "drift_residual"])
                if fault_kind == "missing_impute":
                    # Blend toward median (missing sensor fallback)
                    alpha = 1.0 - rel
                    part.at[idx, ch] = float((1.0 - alpha) * part.at[idx, ch] + alpha * medians[ch])
                elif fault_kind == "noise_residual":
                    part.at[idx, ch] = float(
                        max(0.0, part.at[idx, ch] + rng.normal(0.0, (1.0 - rel) * 1.4 * stds[ch]))
                    )
                else:
                    part.at[idx, ch] = float(
                        max(0.0, part.at[idx, ch] + rng.choice([-1, 1]) * (1.0 - rel) * 1.2 * stds[ch])
                    )

            # Recompute FoS from perturbed physical inputs
            part.at[idx, "factor_of_safety"] = calculate_factor_of_safety(
                part.at[idx, "slope_height_m"],
                part.at[idx, "slope_angle_deg"],
                part.at[idx, "cohesion_kpa"],
                part.at[idx, "friction_angle_deg"],
                part.at[idx, "unit_weight_kn_m3"],
                part.at[idx, "pore_pressure_kpa"],
                int(round(part.at[idx, "recent_blasting"])),
                part.at[idx, "blast_intensity"],
                part.at[idx, "equipment_load"],
            )
            min_r = min(rels)
            mean_r = float(np.mean([part.at[idx, f"rel_{c}"] for c in RELIABILITY_CHANNELS]))
            part.at[idx, "rel_overall"] = float(0.60 * mean_r + 0.40 * min_r)

        aug_frames.append(part)
        aug_labels.append(y_clean)

    X_aug = pd.concat(aug_frames, ignore_index=True)
    y_aug = np.concatenate(aug_labels)
    return X_aug, y_aug


def train_trust_aware_bundle(
    df_train: Optional[pd.DataFrame] = None,
    *,
    n_bootstrap: int = 11,
    alpha: float = 0.10,
    seed: int = 42,
    save_path: Optional[Path] = TRUST_BUNDLE_PATH,
) -> Dict[str, Any]:
    """Fit the complete leak-free trust-aware prediction & UQ bundle."""
    if df_train is None:
        df = pd.read_csv(CLEANED_DATA_PATH).dropna(subset=list(CORE_FEATURES) + ["risk_class"])
        df_train, _ = train_test_split(df, test_size=0.20, stratify=df["risk_class"], random_state=seed)

    X_core = df_train[list(CORE_FEATURES)].astype(float).reset_index(drop=True)
    y = df_train["risk_class"].astype(int).to_numpy()

    # 1. Calibrated base pipeline + OOF probabilities for split-conformal quantile
    base_pipe = make_calibrated_svc_pipeline(random_state=seed)
    cv = StratifiedKFold(n_splits=5, shuffle=True, random_state=seed)
    oof_probs = cross_val_predict(clone(base_pipe), X_core, y, cv=cv, method="predict_proba", n_jobs=1)
    conformal_q = fit_split_conformal_quantile(oof_probs, y, alpha=alpha)
    base_pipe.fit(X_core, y)

    # 2. Bootstrap ensemble for epistemic (model) uncertainty
    rng = np.random.default_rng(seed)
    ensemble: List[Pipeline] = []
    n_rows = len(X_core)
    for b in range(n_bootstrap):
        boot_idx = rng.choice(n_rows, size=n_rows, replace=True)
        # Ensure all classes appear in bootstrap sample
        for cls_id in np.unique(y):
            if cls_id not in y[boot_idx]:
                cls_positions = np.flatnonzero(y == cls_id)
                boot_idx[0] = cls_positions[0]
        m = make_raw_svc_pipeline(random_state=seed + b + 1)
        m.fit(X_core.iloc[boot_idx], y[boot_idx])
        ensemble.append(m)

    # 3. Reliability-augmented calibrated classifier (Model C)
    X_aug, y_aug = augment_training_with_faults(df_train, seed=seed)
    rel_pipe = make_reliability_aware_pipeline(random_state=seed)
    rel_pipe.fit(X_aug, y_aug)

    # Reference medians & stds strictly from df_train
    train_medians = {col: float(X_core[col].median()) for col in CORE_FEATURES}
    train_stds = {col: float(max(1e-6, X_core[col].std())) for col in CORE_FEATURES}

    bundle = {
        "version": "3.0.0",
        "class_labels": list(CLASS_LABELS),
        "core_features": list(CORE_FEATURES),
        "reliability_features": list(RELIABILITY_FEATURES),
        "base_pipeline": base_pipe,
        "bootstrap_ensemble": ensemble,
        "reliability_pipeline": rel_pipe,
        "conformal_quantile": float(conformal_q),
        "conformal_alpha": float(alpha),
        "train_medians": train_medians,
        "train_stds": train_stds,
        "train_rows": int(len(df_train)),
    }

    if save_path is not None:
        save_path.parent.mkdir(parents=True, exist_ok=True)
        joblib.dump(bundle, save_path)

    return bundle


def load_trust_bundle() -> Dict[str, Any]:
    global _TRUST_BUNDLE
    if _TRUST_BUNDLE is not None:
        return _TRUST_BUNDLE
    if TRUST_BUNDLE_PATH.exists():
        _TRUST_BUNDLE = joblib.load(TRUST_BUNDLE_PATH)
    else:
        _TRUST_BUNDLE = train_trust_aware_bundle(save_path=TRUST_BUNDLE_PATH)
    return _TRUST_BUNDLE


def _clean_snapshot_inputs(
    snapshot: Mapping[str, Any],
    trust_report: Mapping[str, Any],
    train_medians: Mapping[str, float],
) -> Dict[str, float]:
    """Build a physically valid, Kalman-cleaned input dictionary for inference."""
    cleaned_latest = trust_report.get("cleaned_latest_values", {})
    cleaned: Dict[str, float] = {}

    for col in CORE_FEATURES:
        if col == "factor_of_safety":
            continue
        if col == "recent_blasting":
            val = snapshot.get("recent_blasting", 0)
            try:
                cleaned[col] = float(1 if int(round(float(val or 0))) == 1 else 0)
            except (TypeError, ValueError):
                cleaned[col] = 0.0
            continue

        # Prefer Kalman-cleaned latest value from sensor trust engine if finite and plausible
        val = cleaned_latest.get(col, snapshot.get(col))
        fv: Optional[float] = None
        if val is not None:
            try:
                cand = float(val)
                if math.isfinite(cand):
                    spec = SENSOR_SPECS.get(col)
                    if spec is None or (spec["min"] <= cand <= spec["max"]):
                        fv = cand
            except (TypeError, ValueError):
                fv = None

        if fv is None:
            fv = float(train_medians.get(col, 0.0))
        cleaned[col] = fv

    # Hydrological physics fallback if pore_pressure_kpa was completely dead/implausible
    pp_rel = float(trust_report.get("sensor_reliabilities", {}).get("pore_pressure_kpa", 1.0))
    gw_rel = float(trust_report.get("sensor_reliabilities", {}).get("groundwater_level", 1.0))
    if pp_rel < 0.25 and gw_rel >= 0.60:
        cleaned["pore_pressure_kpa"] = float(
            np.clip(9.81 * cleaned["groundwater_level"] + 0.85 * cleaned["rainfall_mm"], 0.0, 600.0)
        )

    if int(round(cleaned.get("recent_blasting", 0))) == 0:
        cleaned["blast_intensity"] = 0.0

    # Recompute Factor of Safety from cleaned physical parameters
    cleaned["factor_of_safety"] = calculate_factor_of_safety(
        slope_height_m=cleaned["slope_height_m"],
        slope_angle_deg=cleaned["slope_angle_deg"],
        cohesion_kpa=cleaned["cohesion_kpa"],
        friction_angle_deg=cleaned["friction_angle_deg"],
        unit_weight_kn_m3=cleaned["unit_weight_kn_m3"],
        pore_pressure_kpa=cleaned["pore_pressure_kpa"],
        recent_blasting=int(round(cleaned["recent_blasting"])),
        blast_intensity=cleaned["blast_intensity"],
        equipment_load=cleaned["equipment_load"],
    )
    return cleaned


def _explain_serving_prediction(
    base_pipe: Pipeline,
    cleaned: Mapping[str, float],
    train_medians: Mapping[str, float],
    target_class_idx: int,
) -> List[Dict[str, Any]]:
    """Compute local single-feature perturbation impact directly on the serving pipeline."""
    x_df = pd.DataFrame([[cleaned[c] for c in CORE_FEATURES]], columns=list(CORE_FEATURES))
    base_prob = float(base_pipe.predict_proba(x_df)[0, target_class_idx])

    contributors: List[Dict[str, Any]] = []
    for col in CORE_FEATURES:
        x_pert = x_df.copy()
        x_pert[col] = float(train_medians[col])
        pert_prob = float(base_pipe.predict_proba(x_pert)[0, target_class_idx])
        delta = base_prob - pert_prob
        contributors.append(
            {
                "feature": col,
                "value": round(float(cleaned[col]), 3),
                "impact_score": round(float(delta), 4),
                "direction": "increases_risk" if delta > 0 else "decreases_risk",
            }
        )
    contributors.sort(key=lambda item: abs(item["impact_score"]), reverse=True)
    return contributors


def _recommended_next_action(
    *,
    abstained: bool,
    candidate_label: str,
    fos: float,
    overall_reliability: float,
    detected_issues: Sequence[str],
    abstention_reasons: Sequence[str],
) -> str:
    if abstained:
        issue_note = f" Detected issues: {'; '.join(detected_issues[:3])}." if detected_issues else ""
        if fos < 1.0:
            return (
                "ABSTAIN / PRECAUTIONARY HOLD: Input evidence is insufficient for confident ML classification, "
                f"while physics screening indicates FoS={fos:.2f} (< 1.0). Restrict non-essential access, "
                f"request immediate sensor verification and qualified geotechnical inspection.{issue_note}"
            )
        return (
            "ABSTAIN: Request sensor verification and additional geotechnical inspection before acting on risk classification."
            f"{issue_note}"
        )

    degraded_prefix = ""
    if overall_reliability < 0.75:
        degraded_prefix = f"SENSOR ADVISORY (reliability {overall_reliability:.0%}): Verify degraded telemetry channels. "

    if candidate_label == "Critical" or fos < 1.0:
        return (
            f"{degraded_prefix}CRITICAL: Restrict unnecessary access to sector immediately. "
            "Activate site-specific geotechnical emergency protocol and initiate slope displacement radar review."
        )
    if candidate_label == "High" or fos < 1.3:
        return (
            f"{degraded_prefix}HIGH RISK: Engineering inspection and access review recommended. "
            "Increase automated piezometer & prism monitoring frequency to 15-minute intervals."
        )
    if candidate_label == "Moderate" or fos < 1.5:
        return (
            f"{degraded_prefix}MODERATE RISK: Increase observation frequency. "
            "Verify pit-wall drainage channels and record post-blast displacement trends."
        )
    return (
        f"{degraded_prefix}LOW RISK: Standard slope monitoring regimen active. "
        "Routine visual inspection & daily sensor telemetry."
    )


def predict_trust_aware(
    snapshot: Mapping[str, Any],
    *,
    history: Optional[Sequence[Mapping[str, Any]]] = None,
    comm_status: Optional[Mapping[str, Sequence[bool]]] = None,
    bundle: Optional[Dict[str, Any]] = None,
    mc_samples: int = 64,
    seed: int = 42,
) -> Dict[str, Any]:
    """Run end-to-end Sensor Trust + Physics + Calibrated Trust-Aware ML + UQ + Abstention."""
    pkg = bundle or load_trust_bundle()
    base_pipe: Pipeline = pkg["base_pipeline"]
    ensemble: List[Pipeline] = pkg["bootstrap_ensemble"]
    rel_pipe: Pipeline = pkg["reliability_pipeline"]
    conformal_q: float = float(pkg["conformal_quantile"])
    train_medians: Dict[str, float] = pkg["train_medians"]
    class_labels: List[str] = pkg["class_labels"]

    # 1. Sensor Trust Intelligence Engine (Phase 2)
    if comm_status is not None and history is not None:
        # Evaluate network directly with comm_status if provided
        from backend.sensor_trust import evaluate_sensor_network

        channels = [
            "rainfall_mm", "groundwater_level", "pore_pressure_kpa",
            "deformation_rate_mm_day", "displacement_mm", "blast_intensity",
            "equipment_load", "slope_height_m", "slope_angle_deg",
            "cohesion_kpa", "friction_angle_deg", "unit_weight_kn_m3",
        ]
        records = list(history) + [dict(snapshot)]
        series = {ch: [r.get(ch) for r in records] for ch in channels if any(ch in r for r in records)}
        rb = [int(r.get("recent_blasting", 0) or 0) for r in records]
        trust_report = evaluate_sensor_network(series, comm_status=comm_status, recent_blasting=rb)
    else:
        trust_report = evaluate_snapshot_trust(snapshot, history=history)

    sensor_reliabilities: Dict[str, float] = trust_report["sensor_reliabilities"]
    overall_reliability: float = float(trust_report["overall_reliability"])
    critical_channels = ("pore_pressure_kpa", "deformation_rate_mm_day", "groundwater_level", "displacement_mm")
    min_critical_rel = min(
        [sensor_reliabilities.get(ch, 1.0) for ch in critical_channels if ch in sensor_reliabilities] or [1.0]
    )

    # 2. Clean physical inputs & recompute physics Factor of Safety
    cleaned = _clean_snapshot_inputs(snapshot, trust_report, train_medians)
    physics_res = run_physics_assessment(cleaned)
    fos = float(physics_res["factor_of_safety"])
    cleaned["factor_of_safety"] = fos

    # 3. Bootstrap ensemble predictions on cleaned input (Model & Data uncertainty)
    x_core_df = pd.DataFrame([[cleaned[c] for c in CORE_FEATURES]], columns=list(CORE_FEATURES))
    ens_probs = np.vstack([m.predict_proba(x_core_df)[0] for m in ensemble])

    # 4. Monte Carlo sensor-reliability propagation through physics + reliability-aware model
    def _rel_predict_fn(draws: List[Dict[str, float]]) -> np.ndarray:
        rows = []
        for d in draws:
            row = [d[c] for c in CORE_FEATURES] + [
                float(sensor_reliabilities.get(ch, 1.0)) for ch in RELIABILITY_CHANNELS
            ] + [overall_reliability]
            rows.append(row)
        df_draws = pd.DataFrame(rows, columns=list(CORE_FEATURES) + list(RELIABILITY_FEATURES))
        return rel_pipe.predict_proba(df_draws)

    mc_res = propagate_sensor_uncertainty_mc(
        cleaned,
        sensor_reliabilities,
        predict_proba_fn=_rel_predict_fn,
        fos_fn=lambda d: calculate_factor_of_safety(
            d["slope_height_m"], d["slope_angle_deg"], d["cohesion_kpa"],
            d["friction_angle_deg"], d["unit_weight_kn_m3"], d["pore_pressure_kpa"],
            int(round(d.get("recent_blasting", 0))), d.get("blast_intensity", 0.0), d.get("equipment_load", 0.0),
        ),
        n_samples=mc_samples,
        seed=seed,
    )

    # 5. Three-source uncertainty decomposition & abstention gate
    uq = decompose_prediction_uncertainty(
        ens_probs,
        mc_res,
        overall_reliability=overall_reliability,
        min_critical_reliability=min_critical_rel,
        conformal_quantile=conformal_q,
        class_labels=class_labels,
    )

    cand_label = uq["candidate_risk_category"]
    cand_idx = class_labels.index(cand_label)

    # 6. Local feature contributions on actual serving model
    contributors = _explain_serving_prediction(base_pipe, cleaned, train_medians, cand_idx)

    # 7. Actionable recommendation
    recommended_action = _recommended_next_action(
        abstained=uq["abstained"],
        candidate_label=cand_label,
        fos=fos,
        overall_reliability=overall_reliability,
        detected_issues=trust_report["detected_issues"],
        abstention_reasons=uq["abstention_reasons"],
    )

    return {
        "sector_id": str(snapshot.get("sector_id", "S1")),
        "predicted_risk_category": uq["predicted_risk_category"],
        "candidate_risk_category": cand_label,
        "abstained": uq["abstained"],
        "prediction_sufficiently_reliable": uq["prediction_sufficiently_reliable"],
        "prediction_confidence_level": uq["prediction_confidence_level"],
        "class_probabilities": uq["final_probabilities"],
        "top_probability": uq["candidate_probability"],
        "factor_of_safety": fos,
        "physics_category": physics_res["physics_category"],
        "physics_description": physics_res["physics_description"],
        "overall_data_reliability": round(overall_reliability, 4),
        "network_trust_status": trust_report["network_status"],
        "individual_sensor_reliability": sensor_reliabilities,
        "sensor_details": trust_report["sensor_details"],
        "detected_issues": trust_report["detected_issues"],
        "environmental_events_detected": trust_report["environmental_events_detected"],
        "uncertainty": uq["uncertainty"],
        "abstention_reasons": uq["abstention_reasons"],
        "important_contributing_features": contributors[:5],
        "cleaned_inputs": {k: round(float(v), 4) for k, v in cleaned.items()},
        "recommended_action": recommended_action,
        "disclaimer": (
            "PROTOTYPE DECISION-SUPPORT SYSTEM: TALUS predictions are prototype analytical aids. "
            "Final slope safety actions require certified geotechnical engineering review."
        ),
    }
