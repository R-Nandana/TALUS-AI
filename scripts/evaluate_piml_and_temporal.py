"""Phase 5 & 6 Benchmarks: Physics Validation, PIML Comparison, and Temporal Early Warning.

Runs:
  1. Published Geotechnical Benchmark Suite (Skempton & DeLory 1957; ACADS EX1a; Bishop/Janbu).
  2. 4-Way Leak-Free 5-Fold CV PIML Comparison (Physics-only vs. Raw ML vs. Physics+ML vs. Monotonic PIML)
     including geotechnical monotonicity consistency audit.
  3. Walk-Forward Temporal Early-Warning Evaluation (60 multi-sensor episodes across
     stable, transient_storm, progressive_failure, and sensor_fault regimes).

Outputs results/piml_and_temporal_benchmark.json and CSVs.
"""
from __future__ import annotations

import json
from pathlib import Path
import sys
from typing import Any, Dict, List

import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, f1_score
from sklearn.model_selection import StratifiedKFold

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.physics_benchmarks import run_published_benchmarks
from backend.piml import (
    MonotonicOrdinalPIMLClassifier,
    RAW_NON_FOS_FEATURES,
    audit_physics_monotonicity,
)
from backend.research import cusum_change_points
from backend.temporal import analyze_temporal_risk, simulate_temporal_slope_episode
from backend.trust_predictor import CORE_FEATURES, make_calibrated_svc_pipeline
from backend.uncertainty import expected_calibration_error, multiclass_brier_score

DATA_PATH = ROOT / "data" / "processed" / "cleaned_features.csv"
OUT_JSON = ROOT / "results" / "piml_and_temporal_benchmark.json"
OUT_PIML_CSV = ROOT / "results" / "piml_model_comparison.csv"
OUT_TEMPORAL_CSV = ROOT / "results" / "temporal_early_warning_benchmark.csv"


def run_piml_comparison() -> List[Dict[str, Any]]:
    df = pd.read_csv(DATA_PATH).dropna(subset=list(CORE_FEATURES) + ["risk_class"]).reset_index(drop=True)
    y = df["risk_class"].astype(int).to_numpy()
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)

    oof = {
        "1_Physics_Only_FoS": np.zeros((len(df), 4)),
        "2_Conventional_ML_No_FoS": np.zeros((len(df), 4)),
        "3_Existing_Physics_Plus_ML": np.zeros((len(df), 4)),
        "4_TALUS3_Monotonic_PIML": np.zeros((len(df), 4)),
    }
    consistency_acc: Dict[str, List[float]] = {k: [] for k in oof}

    for fold, (tr_idx, te_idx) in enumerate(skf.split(df, y)):
        df_tr = df.iloc[tr_idx].reset_index(drop=True)
        df_te = df.iloc[te_idx].reset_index(drop=True)
        y_tr = y[tr_idx]

        # 1. Physics-only baseline: ordinal logistic regression calibrated on FoS alone
        m_phys = LogisticRegression(class_weight="balanced", random_state=42).fit(df_tr[["factor_of_safety"]], y_tr)
        oof["1_Physics_Only_FoS"][te_idx] = m_phys.predict_proba(df_te[["factor_of_safety"]])
        consistency_acc["1_Physics_Only_FoS"].append(
            audit_physics_monotonicity(lambda d: m_phys.predict_proba(d[["factor_of_safety"]]), df_te.iloc[:60])["overall_consistency_rate"]
        )

        # 2. Conventional ML (No FoS / no physics features)
        m_raw = make_calibrated_svc_pipeline(random_state=42 + fold).fit(df_tr[list(RAW_NON_FOS_FEATURES)], y_tr)
        oof["2_Conventional_ML_No_FoS"][te_idx] = m_raw.predict_proba(df_te[list(RAW_NON_FOS_FEATURES)])
        consistency_acc["2_Conventional_ML_No_FoS"].append(
            audit_physics_monotonicity(lambda d: m_raw.predict_proba(d[list(RAW_NON_FOS_FEATURES)]), df_te.iloc[:60], recompute_fos=False)["overall_consistency_rate"]
        )

        # 3. Existing Physics + ML (14 features, unconstrained RBF-SVC)
        m_phys_ml = make_calibrated_svc_pipeline(random_state=42 + fold).fit(df_tr[list(CORE_FEATURES)], y_tr)
        oof["3_Existing_Physics_Plus_ML"][te_idx] = m_phys_ml.predict_proba(df_te[list(CORE_FEATURES)])
        consistency_acc["3_Existing_Physics_Plus_ML"].append(
            audit_physics_monotonicity(lambda d: m_phys_ml.predict_proba(d[list(CORE_FEATURES)]), df_te.iloc[:60])["overall_consistency_rate"]
        )

        # 4. Improved TALUS 3.0 Monotonic Ordinal Physics-Informed ML
        m_piml = MonotonicOrdinalPIMLClassifier(random_state=42 + fold).fit(df_tr, y_tr)
        oof["4_TALUS3_Monotonic_PIML"][te_idx] = m_piml.predict_proba(df_te)
        consistency_acc["4_TALUS3_Monotonic_PIML"].append(
            audit_physics_monotonicity(m_piml.predict_proba, df_te.iloc[:60])["overall_consistency_rate"]
        )

    rows = []
    for name, probs in oof.items():
        preds = np.argmax(probs, axis=1)
        crit_mask = y == 3
        rows.append({
            "model": name,
            "accuracy": round(float(accuracy_score(y, preds)), 4),
            "macro_f1": round(float(f1_score(y, preds, average="macro")), 4),
            "weighted_f1": round(float(f1_score(y, preds, average="weighted")), 4),
            "critical_recall": round(float(np.mean(preds[crit_mask] == 3)), 4),
            "brier_score": round(multiclass_brier_score(y, probs), 4),
            "ece": round(expected_calibration_error(y, probs), 4),
            "physics_monotonicity_consistency": round(float(np.mean(consistency_acc[name])), 4),
        })
    return rows


def run_temporal_early_warning_benchmark(n_per_regime: int = 15, seed: int = 2026) -> List[Dict[str, Any]]:
    regimes = ["stable", "transient_storm", "progressive_failure", "sensor_fault"]
    episodes = []
    for r_idx, reg in enumerate(regimes):
        for k in range(n_per_regime):
            episodes.append(simulate_temporal_slope_episode(reg, length=60, seed=seed + r_idx * 100 + k))

    detectors = ["Static_Velocity_Threshold", "Raw_CUSUM_Velocity", "TALUS3_Trust_Gated_Temporal"]
    rows = []

    for det in detectors:
        tp = fp = fn = tn = 0
        lead_times: List[float] = []
        delays_from_onset: List[float] = []
        storm_fp = 0
        fault_fp = 0

        for ep in episodes:
            reg = ep["regime"]
            is_failure = reg == "progressive_failure"
            ev_t = ep["event_index"]
            onset_t = 20  # 60 // 3 in simulate_temporal_slope_episode
            series = ep["series"]
            static = ep["static_params"]

            first_alarm_t: int | None = None
            # Walk-forward evaluation from t=12..58 (strictly causal prefix [0:t+1])
            for t in range(12, 59):
                if det == "Static_Velocity_Threshold":
                    v_now = float(series["deformation_rate_mm_day"][t])
                    alarm = v_now > 5.0
                elif det == "Raw_CUSUM_Velocity":
                    sub_v = series["deformation_rate_mm_day"][: t + 1]
                    cps = cusum_change_points(sub_v, drift=0.45, threshold=4.0)
                    alarm = any(cp >= t - 2 for cp in cps)
                else:
                    sub_series = {ch: vals[: t + 1] for ch, vals in series.items()}
                    res = analyze_temporal_risk(sub_series, static_params=static)
                    alarm = bool(res["warning_triggered"])

                if alarm:
                    first_alarm_t = t
                    break

            if is_failure:
                if first_alarm_t is not None and first_alarm_t <= ev_t:
                    tp += 1
                    lead_times.append(float(ev_t - first_alarm_t))
                    delays_from_onset.append(float(max(0, first_alarm_t - onset_t)))
                else:
                    fn += 1
            else:
                if first_alarm_t is not None:
                    fp += 1
                    if reg == "transient_storm":
                        storm_fp += 1
                    elif reg == "sensor_fault":
                        fault_fp += 1
                else:
                    tn += 1

        prec = tp / max(1, tp + fp)
        rec = tp / max(1, tp + fn)
        f1 = (2 * prec * rec) / max(1e-9, prec + rec) if (prec + rec) > 0 else 0.0
        rows.append({
            "detector": det,
            "episodes_total": len(episodes),
            "event_recall": round(rec, 4),
            "precision": round(prec, 4),
            "f1_score": round(f1, 4),
            "false_alarm_rate_non_failure": round(fp / max(1, fp + tn), 4),
            "transient_storm_false_alarms": round(storm_fp / n_per_regime, 4),
            "sensor_fault_false_alarms": round(fault_fp / n_per_regime, 4),
            "mean_warning_lead_steps": round(float(np.mean(lead_times)), 2) if lead_times else 0.0,
            "mean_detection_delay_steps": round(float(np.mean(delays_from_onset)), 2) if delays_from_onset else 0.0,
        })

    return rows


def main() -> None:
    benchmarks = run_published_benchmarks()
    print(f"Published Physics Benchmarks: {sum(b['passed'] for b in benchmarks)}/{len(benchmarks)} passed")
    piml_rows = run_piml_comparison()
    print("PIML 4-Way Comparison completed")
    temporal_rows = run_temporal_early_warning_benchmark()
    print("Temporal Early-Warning Walk-Forward Benchmark completed")

    summary = {
        "published_physics_benchmarks": benchmarks,
        "piml_5fold_oof_comparison": piml_rows,
        "temporal_early_warning_walk_forward": temporal_rows,
        "disclaimer": (
            "PIML metrics come from the project's synthetic dataset (subject to synthetic label circularity). "
            "Temporal early-warning evaluation uses explicitly synthetic multi-sensor episodes; real mine time-to-failure is not claimed."
        ),
    }
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    pd.DataFrame(piml_rows).to_csv(OUT_PIML_CSV, index=False)
    pd.DataFrame(temporal_rows).to_csv(OUT_TEMPORAL_CSV, index=False)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
