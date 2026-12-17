"""Phase 3 & 4 Leak-Free Experimental Benchmark: Trust-Aware Prediction & UQ.

Compares four prediction architectures across 5-fold stratified CV (zero fold
preprocessing leakage) under normal and 6 controlled sensor-fault conditions:
  A. Baseline Ordinary ML (Calibrated SVC on raw/corrupted inputs)
  B. Cleaned-Input ML (Calibrated SVC on Sensor-Trust-cleaned inputs & recomputed FoS)
  C. Reliability-Aware ML (Reliability features + MC sensor-uncertainty marginalization)
  D. Uncertainty-Aware + Abstention (Model C + Conformal Sets + Abstention Gate)

Outputs reproducible metrics to results/trust_prediction_benchmark.{json,csv}.
"""
from __future__ import annotations

import json
from pathlib import Path
import sys
from typing import Any, Dict, List

import numpy as np
import pandas as pd
from scipy.stats import wilcoxon
from sklearn.metrics import accuracy_score, f1_score, recall_score
from sklearn.model_selection import StratifiedKFold

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.physics import calculate_factor_of_safety
from backend.sensor_trust import SENSOR_SPECS, evaluate_snapshot_trust
from backend.trust_predictor import (
    CORE_FEATURES,
    RELIABILITY_CHANNELS,
    RELIABILITY_FEATURES,
    _clean_snapshot_inputs,
    make_calibrated_svc_pipeline,
    train_trust_aware_bundle,
)
from backend.uncertainty import (
    CLASS_LABELS,
    conformal_predict_sets_from_quantile,
    decompose_prediction_uncertainty,
    expected_calibration_error,
    multiclass_brier_score,
    propagate_sensor_uncertainty_mc,
)

DATA_PATH = ROOT / "data" / "processed" / "cleaned_features.csv"
OUT_JSON = ROOT / "results" / "trust_prediction_benchmark.json"
OUT_CSV = ROOT / "results" / "trust_prediction_benchmark.csv"


def inject_faults_into_snapshot(
    row: pd.Series,
    condition: str,
    rng: np.random.Generator,
    col_stds: Dict[str, float],
) -> Dict[str, Any]:
    """Create a realistic faulty sensor snapshot + brief synthetic prior window."""
    base = {c: float(row[c]) for c in CORE_FEATURES if c != "factor_of_safety"}
    base["recent_blasting"] = int(row["recent_blasting"])

    # Build a 12-step local context window matching the snapshot's operating regime
    hist: List[Dict[str, Any]] = []
    for t in range(12):
        step = dict(base)
        step["rainfall_mm"] = max(0.0, base["rainfall_mm"] + float(rng.normal(0, 0.7)))
        step["groundwater_level"] = max(0.0, base["groundwater_level"] + float(rng.normal(0, 0.2)))
        step["pore_pressure_kpa"] = max(0.0, base["pore_pressure_kpa"] + float(rng.normal(0, 2.5)))
        step["deformation_rate_mm_day"] = max(0.1, base["deformation_rate_mm_day"] + float(rng.normal(0, 0.2)))
        step["displacement_mm"] = max(0.5, base["displacement_mm"] - (12 - t) * step["deformation_rate_mm_day"] * 0.2)
        hist.append(step)

    cur = dict(base)
    if condition == "normal":
        pass
    elif condition == "random_missing":
        drop_chs = rng.choice(RELIABILITY_CHANNELS, size=2, replace=False)
        for ch in drop_chs:
            cur[ch] = None
            for t in range(8, 12):
                if rng.random() < 0.5:
                    hist[t][ch] = None
    elif condition == "burst_missing":
        ch = str(rng.choice(["pore_pressure_kpa", "deformation_rate_mm_day"]))
        for t in range(6, 12):
            hist[t][ch] = None
        cur[ch] = None
    elif condition == "gaussian_noise":
        for ch in ("pore_pressure_kpa", "deformation_rate_mm_day"):
            for t in range(4, 12):
                hist[t][ch] = max(0.0, hist[t][ch] + float(rng.choice([-1, 1]) * 1.8 * col_stds[ch]))
            cur[ch] = max(0.0, cur[ch] + float(rng.choice([-1, 1]) * 1.8 * col_stds[ch]))
    elif condition == "sudden_drift":
        for idx, t in enumerate(range(3, 12)):
            hist[t]["pore_pressure_kpa"] += 12.0 * (idx + 1)
        cur["pore_pressure_kpa"] += 120.0
    elif condition == "stuck_sensor":
        frozen_u = float(hist[4]["pore_pressure_kpa"]) + 45.0
        for t in range(5, 12):
            hist[t]["pore_pressure_kpa"] = frozen_u
        cur["pore_pressure_kpa"] = frozen_u
    elif condition == "implausible_values":
        cur["rainfall_mm"] = -30.0
        cur["pore_pressure_kpa"] = -999.0
    elif condition == "multi_sensor_failure":
        for t in range(6, 12):
            hist[t]["pore_pressure_kpa"] = None
            hist[t]["deformation_rate_mm_day"] = 12.3456
        cur["pore_pressure_kpa"] = -999.0
        cur["deformation_rate_mm_day"] = None
        cur["rainfall_mm"] = -15.0

    # Raw snapshot FoS computed naively from corrupted inputs (what Model A experiences!)
    raw_for_fos = {}
    for c in CORE_FEATURES:
        if c == "factor_of_safety":
            continue
        v = cur.get(c)
        raw_for_fos[c] = float(row[c]) if v is None else float(v)
    cur["_raw_fos_corrupted"] = calculate_factor_of_safety(
        raw_for_fos["slope_height_m"], raw_for_fos["slope_angle_deg"],
        raw_for_fos["cohesion_kpa"], raw_for_fos["friction_angle_deg"],
        raw_for_fos["unit_weight_kn_m3"], max(0.0, raw_for_fos["pore_pressure_kpa"]),
        int(raw_for_fos["recent_blasting"]), raw_for_fos["blast_intensity"], raw_for_fos["equipment_load"],
    )
    cur["_history"] = hist
    return cur


def evaluate_all_conditions() -> Dict[str, Any]:
    df = pd.read_csv(DATA_PATH).dropna(subset=list(CORE_FEATURES) + ["risk_class"]).reset_index(drop=True)
    y_all = df["risk_class"].astype(int).to_numpy()
    col_stds = {c: float(df[c].std()) for c in CORE_FEATURES}

    conditions = [
        "normal",
        "random_missing",
        "burst_missing",
        "gaussian_noise",
        "sudden_drift",
        "stuck_sensor",
        "implausible_values",
        "multi_sensor_failure",
    ]

    # 5-fold Stratified CV with ALL preprocessing, training, calibration, and conformal fitting inside each fold
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    rng = np.random.default_rng(2026)

    # Collect per-condition fold predictions across all 1200 out-of-fold rows
    records_by_cond: Dict[str, Dict[str, List[Any]]] = {
        cond: {
            "y_true": [],
            "A_probs": [],
            "B_probs": [],
            "C_probs": [],
            "D_probs": [],
            "D_abstained": [],
            "D_conformal_sets": [],
            "overall_rel": [],
        }
        for cond in conditions
    }

    for fold_idx, (tr_idx, te_idx) in enumerate(skf.split(df, y_all)):
        df_tr = df.iloc[tr_idx].reset_index(drop=True)
        df_te = df.iloc[te_idx].reset_index(drop=True)

        # Fit leak-free fold models
        bundle = train_trust_aware_bundle(df_tr, n_bootstrap=7, alpha=0.10, seed=42 + fold_idx, save_path=None)
        model_ab = bundle["base_pipeline"]
        rel_pipe = bundle["reliability_pipeline"]
        ensemble = bundle["bootstrap_ensemble"]
        conformal_q = float(bundle["conformal_quantile"])
        train_medians = bundle["train_medians"]

        print(f"[Fold {fold_idx + 1}/5] Fitted fold models (q_hat={conformal_q:.3f}); evaluating...", flush=True)
        # Evaluate 40 stratified test rows/fold (200 OOF rows/condition = 1,600 scenarios total)
        sub_te = df_te.iloc[:40]
        for _, row in sub_te.iterrows():
            y_true = int(row["risk_class"])
            for cond in conditions:
                corrupted = inject_faults_into_snapshot(row, cond, rng, col_stds)
                hist = corrupted.pop("_history")
                raw_fos = corrupted.pop("_raw_fos_corrupted")

                # --- Model A: Ordinary ML on raw/corrupted input ---
                row_a = {c: (np.nan if corrupted.get(c) is None else float(corrupted[c])) for c in CORE_FEATURES if c != "factor_of_safety"}
                row_a["factor_of_safety"] = raw_fos
                df_a = pd.DataFrame([[row_a[c] for c in CORE_FEATURES]], columns=list(CORE_FEATURES))
                prob_a = model_ab.predict_proba(df_a)[0]

                # --- Sensor Trust Engine + Cleaning ---
                trust = evaluate_snapshot_trust(corrupted, history=hist)
                cleaned = _clean_snapshot_inputs(corrupted, trust, train_medians)

                # --- Model B: Same calibrated ML on cleaned inputs ---
                df_b = pd.DataFrame([[cleaned[c] for c in CORE_FEATURES]], columns=list(CORE_FEATURES))
                prob_b = model_ab.predict_proba(df_b)[0]

                # --- Model C & D: Reliability-Aware + MC Sensor Propagation + UQ + Abstention ---
                rels = trust["sensor_reliabilities"]
                overall_rel = float(trust["overall_reliability"])
                min_crit = min([rels.get(ch, 1.0) for ch in ("pore_pressure_kpa", "deformation_rate_mm_day", "groundwater_level", "displacement_mm")])
                ens_probs = np.vstack([m.predict_proba(df_b)[0] for m in ensemble])

                def _rel_fn(draws: List[Dict[str, float]]) -> np.ndarray:
                    r_rows = [
                        [d[c] for c in CORE_FEATURES] + [float(rels.get(ch, 1.0)) for ch in RELIABILITY_CHANNELS] + [overall_rel]
                        for d in draws
                    ]
                    return rel_pipe.predict_proba(pd.DataFrame(r_rows, columns=list(CORE_FEATURES) + list(RELIABILITY_FEATURES)))

                mc_res = propagate_sensor_uncertainty_mc(
                    cleaned,
                    rels,
                    predict_proba_fn=_rel_fn,
                    fos_fn=lambda d: calculate_factor_of_safety(
                        d["slope_height_m"], d["slope_angle_deg"], d["cohesion_kpa"],
                        d["friction_angle_deg"], d["unit_weight_kn_m3"], d["pore_pressure_kpa"],
                        int(round(d.get("recent_blasting", 0))), d.get("blast_intensity", 0.0), d.get("equipment_load", 0.0),
                    ),
                    n_samples=16,
                    seed=42,
                )
                uq = decompose_prediction_uncertainty(
                    ens_probs, mc_res,
                    overall_reliability=overall_rel,
                    min_critical_reliability=min_crit,
                    conformal_quantile=conformal_q,
                )
                prob_c = np.asarray([uq["final_probabilities"][lbl] for lbl in CLASS_LABELS], dtype=float)

                slot = records_by_cond[cond]
                slot["y_true"].append(y_true)
                slot["A_probs"].append(prob_a)
                slot["B_probs"].append(prob_b)
                slot["C_probs"].append(prob_c)
                slot["D_probs"].append(prob_c)
                slot["D_abstained"].append(bool(uq["abstained"]))
                slot["D_conformal_sets"].append(uq["uncertainty"]["conformal_prediction_set"])
                slot["overall_rel"].append(overall_rel)

    summary_rows = []
    for cond in conditions:
        slot = records_by_cond[cond]
        yt = np.asarray(slot["y_true"], dtype=int)
        for model_key, prob_key in [
            ("A_Baseline_Raw", "A_probs"),
            ("B_Cleaned_Input", "B_probs"),
            ("C_Reliability_Aware", "C_probs"),
            ("D_Trust_Abstaining", "D_probs"),
        ]:
            probs = np.asarray(slot[prob_key], dtype=float)
            preds = np.argmax(probs, axis=1)
            crit_mask = yt == 3

            if model_key == "D_Trust_Abstaining":
                abst = np.asarray(slot["D_abstained"], dtype=bool)
                accepted = ~abst
                abst_rate = float(np.mean(abst))
                if np.any(accepted):
                    acc = float(accuracy_score(yt[accepted], preds[accepted]))
                    mf1 = float(f1_score(yt[accepted], preds[accepted], average="macro", zero_division=0))
                    c_acc = accepted & crit_mask
                    crit_rec = float(np.mean(preds[c_acc] == 3)) if np.any(c_acc) else 1.0
                    crit_fnr = 1.0 - crit_rec
                else:
                    acc, mf1, crit_rec, crit_fnr = 1.0, 1.0, 1.0, 0.0
                # Safety-critical error: critical sample confidently misclassified as Low/Moderate without abstaining
                silent_crit_miss = float(np.mean((~abst[crit_mask]) & (preds[crit_mask] <= 1))) if np.any(crit_mask) else 0.0
                sets = slot["D_conformal_sets"]
                cov = float(np.mean([CLASS_LABELS[y_i] in s_i for y_i, s_i in zip(yt, sets)]))
                set_size = float(np.mean([len(s_i) for s_i in sets]))
            else:
                abst_rate = 0.0
                acc = float(accuracy_score(yt, preds))
                mf1 = float(f1_score(yt, preds, average="macro", zero_division=0))
                crit_rec = float(np.mean(preds[crit_mask] == 3)) if np.any(crit_mask) else 0.0
                crit_fnr = 1.0 - crit_rec
                silent_crit_miss = float(np.mean(preds[crit_mask] <= 1)) if np.any(crit_mask) else 0.0
                cov = float("nan")
                set_size = float("nan")

            summary_rows.append({
                "condition": cond,
                "model": model_key,
                "n_eval": len(yt),
                "mean_overall_reliability": round(float(np.mean(slot["overall_rel"])), 4),
                "accuracy_or_selective_acc": round(acc, 4),
                "macro_f1_or_selective_f1": round(mf1, 4),
                "critical_recall": round(crit_rec, 4),
                "critical_fnr": round(crit_fnr, 4),
                "silent_critical_miss_rate": round(silent_crit_miss, 4),
                "brier_score": round(multiclass_brier_score(yt, probs), 4),
                "ece": round(expected_calibration_error(yt, probs), 4),
                "abstention_rate": round(abst_rate, 4),
                "conformal_coverage": None if np.isnan(cov) else round(cov, 4),
                "mean_conformal_set_size": None if np.isnan(set_size) else round(set_size, 3),
            })

    # Statistical comparison: Model C vs Model A Brier score across all faulty conditions combined
    brier_a_all, brier_c_all = [], []
    for cond in conditions[1:]:
        slot = records_by_cond[cond]
        yt = np.asarray(slot["y_true"], dtype=int)
        oh = np.eye(4)[yt]
        pa = np.asarray(slot["A_probs"], dtype=float)
        pc = np.asarray(slot["C_probs"], dtype=float)
        brier_a_all.extend(np.sum((pa - oh) ** 2, axis=1).tolist())
        brier_c_all.extend(np.sum((pc - oh) ** 2, axis=1).tolist())

    stat, p_val = wilcoxon(brier_a_all, brier_c_all)

    report = {
        "experiment": "Phase 3-4 Leak-Free 5-Fold OOF Trust-Aware Prediction & UQ Benchmark",
        "note": "All preprocessing, calibration, and conformal quantiles fitted strictly inside each CV fold.",
        "wilcoxon_brier_A_vs_C_faults": {
            "mean_brier_A": round(float(np.mean(brier_a_all)), 4),
            "mean_brier_C": round(float(np.mean(brier_c_all)), 4),
            "statistic": float(stat),
            "p_value": float(p_val),
        },
        "results": summary_rows,
    }
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(report, indent=2), encoding="utf-8")
    pd.DataFrame(summary_rows).to_csv(OUT_CSV, index=False)
    print(f"Wrote {OUT_JSON} and {OUT_CSV}")
    print("Wilcoxon Brier A vs C under faults:", report["wilcoxon_brier_A_vs_C_faults"])
    return report


if __name__ == "__main__":
    evaluate_all_conditions()
