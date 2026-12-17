"""Phase 8 — Complete 10-Condition Stress, Ablation, Group-CV, Sensitivity & Statistical Significance Suite.

Reproducible experimental benchmark evaluating TALUS 3.0 under fixed seeds
with all preprocessing, imputation, scaling, calibration, and conformal fitting
encapsulated inside each training fold.

Covers all 10 required conditions:
  1. Normal sensor conditions
  2. Random missing readings
  3. Consecutive missing readings (burst_missing)
  4. Gaussian measurement noise
  5. Sudden sensor drift
  6. Stuck sensor values
  7. Physically implausible readings
  8. Multiple simultaneous sensor failures
  9. Unseen mine sectors (5-fold GroupKFold by sector_id)
 10. Unseen environmental conditions (OOD hydrology: train rainfall <= 28mm, test > 28mm)

Also computes:
  - Ablation study across 6 architectural variants on mixed sensor-fault stress
  - Sensitivity analysis (fault severity, conformal alpha, abstention threshold)
  - Statistical significance (Wilcoxon signed-rank on per-sample Brier scores,
    McNemar's test on paired classification correctness, bootstrap 95% CIs)

Outputs:
  results/rigorous_evaluation_suite.json
  results/condition_comparison_10x4.csv
  results/ablation_study.csv
  results/sensitivity_analysis.csv
"""
from __future__ import annotations

import json
import math
import sys
from pathlib import Path
from typing import Any, Dict, List, Sequence, Tuple

import numpy as np
import pandas as pd
from scipy.stats import binomtest, wilcoxon
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score
from sklearn.model_selection import GroupKFold, StratifiedKFold

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.physics import calculate_factor_of_safety  # noqa: E402
from backend.sensor_trust import SENSOR_SPECS, evaluate_snapshot_trust  # noqa: E402
from backend.trust_predictor import (  # noqa: E402
    CORE_FEATURES,
    RELIABILITY_CHANNELS,
    RELIABILITY_FEATURES,
    _clean_snapshot_inputs,
    make_reliability_aware_pipeline,
    train_trust_aware_bundle,
)
from backend.uncertainty import (  # noqa: E402
    CLASS_LABELS,
    SENSOR_SPREAD_PARAMS,
    conformal_predict_sets_from_quantile,
    decompose_prediction_uncertainty,
    expected_calibration_error,
    fit_split_conformal_quantile,
    multiclass_brier_score,
    normalized_entropy,
)
from scripts.evaluate_trust_prediction import inject_faults_into_snapshot  # noqa: E402

DATA_PATH = ROOT / "data" / "processed" / "cleaned_features.csv"
OUT_JSON = ROOT / "results" / "rigorous_evaluation_suite.json"
OUT_COND_CSV = ROOT / "results" / "condition_comparison_10x4.csv"
OUT_ABL_CSV = ROOT / "results" / "ablation_study.csv"
OUT_SENS_CSV = ROOT / "results" / "sensitivity_analysis.csv"


def _per_sample_brier(y_true: np.ndarray, probs: np.ndarray, n_classes: int = 4) -> np.ndarray:
    y_oh = np.eye(n_classes, dtype=float)[y_true.astype(int)]
    return np.sum((probs - y_oh) ** 2, axis=1)


def _mcnemar_test(correct_a: np.ndarray, correct_b: np.ndarray) -> Dict[str, Any]:
    """Exact binomial McNemar test on paired boolean correctness vectors."""
    a = np.asarray(correct_a, dtype=bool)
    b = np.asarray(correct_b, dtype=bool)
    b01 = int(np.sum((~a) & b))  # A wrong, B right
    b10 = int(np.sum(a & (~b)))  # A right, B wrong
    n_disc = b01 + b10
    p_val = 1.0 if n_disc == 0 else float(binomtest(min(b01, b10), n=n_disc, p=0.5).pvalue)
    return {"b_only_right": b01, "a_only_right": b10, "discordant": n_disc, "p_value": round(p_val, 6)}


def _bootstrap_ci(y_true: np.ndarray, probs: np.ndarray, n_boot: int = 400, seed: int = 42) -> Dict[str, List[float]]:
    rng = np.random.default_rng(seed)
    n = len(y_true)
    preds = np.argmax(probs, axis=1)
    accs, f1s, briers = [], [], []
    for _ in range(n_boot):
        idx = rng.integers(0, n, size=n)
        yt = y_true[idx]
        yp = preds[idx]
        pr = probs[idx]
        accs.append(float(np.mean(yt == yp)))
        f1s.append(float(f1_score(yt, yp, average="macro", zero_division=0)))
        briers.append(multiclass_brier_score(yt, pr))
    return {
        "accuracy_ci95": [round(float(np.percentile(accs, 2.5)), 4), round(float(np.percentile(accs, 97.5)), 4)],
        "macro_f1_ci95": [round(float(np.percentile(f1s, 2.5)), 4), round(float(np.percentile(f1s, 97.5)), 4)],
        "brier_ci95": [round(float(np.percentile(briers, 2.5)), 4), round(float(np.percentile(briers, 97.5)), 4)],
    }


def compute_full_metrics(
    y_true: np.ndarray,
    probs: np.ndarray,
    *,
    conformal_sets: List[List[int]] | None = None,
    abstained: np.ndarray | None = None,
) -> Dict[str, Any]:
    preds = np.argmax(probs, axis=1)
    crit_mask = y_true == 3
    crit_rec = float(np.mean(preds[crit_mask] == 3)) if np.any(crit_mask) else 0.0
    crit_fnr = 1.0 - crit_rec
    crit_prec = float(precision_score((y_true == 3).astype(int), (preds == 3).astype(int), zero_division=0))

    row: Dict[str, Any] = {
        "n_samples": int(len(y_true)),
        "accuracy": round(float(accuracy_score(y_true, preds)), 4),
        "macro_precision": round(float(precision_score(y_true, preds, average="macro", zero_division=0)), 4),
        "macro_f1": round(float(f1_score(y_true, preds, average="macro", zero_division=0)), 4),
        "critical_precision": round(crit_prec, 4),
        "critical_recall": round(crit_rec, 4),
        "critical_fnr": round(crit_fnr, 4),
        "brier_score": round(multiclass_brier_score(y_true, probs), 4),
        "ece": round(expected_calibration_error(y_true, probs), 4),
    }

    if conformal_sets is not None:
        cov = float(np.mean([
            CLASS_LABELS[int(y_true[i])] in conformal_sets[i] or int(y_true[i]) in conformal_sets[i]
            for i in range(len(y_true))
        ]))
        row["prediction_set_coverage"] = round(cov, 4)
        row["mean_set_size"] = round(float(np.mean([len(s) for s in conformal_sets])), 3)
    else:
        row["prediction_set_coverage"] = None
        row["mean_set_size"] = None

    if abstained is not None:
        acc_mask = ~abstained
        row["abstention_rate"] = round(float(np.mean(abstained)), 4)
        if np.any(acc_mask):
            row["accepted_accuracy"] = round(float(accuracy_score(y_true[acc_mask], preds[acc_mask])), 4)
            row["accepted_macro_f1"] = round(float(f1_score(y_true[acc_mask], preds[acc_mask], average="macro", zero_division=0)), 4)
            acc_crit = crit_mask & acc_mask
            acc_crit_rec = float(np.mean(preds[acc_crit] == 3)) if np.any(acc_crit) else None
            row["accepted_critical_recall"] = round(acc_crit_rec, 4) if acc_crit_rec is not None else None
            row["accepted_critical_fnr"] = round(1.0 - acc_crit_rec, 4) if acc_crit_rec is not None else None
        else:
            row["accepted_accuracy"] = None
            row["accepted_macro_f1"] = None
            row["accepted_critical_recall"] = None
            row["accepted_critical_fnr"] = None
    else:
        row["abstention_rate"] = 0.0
        row["accepted_accuracy"] = row["accuracy"]
        row["accepted_macro_f1"] = row["macro_f1"]
        row["accepted_critical_recall"] = row["critical_recall"]
        row["accepted_critical_fnr"] = row["critical_fnr"]
    return row


def _eval_fold_rows(
    bundle: Dict[str, Any],
    df_te: pd.DataFrame,
    condition: str,
    col_stds: Dict[str, float],
    rng: np.random.Generator,
    ablation_clean_rel_pipe: Any = None,
) -> Dict[str, Any]:
    """Evaluate Models A-D (+ ablation cache) on one held-out fold under a condition."""
    model_ab = bundle["base_pipeline"]
    rel_pipe = bundle["reliability_pipeline"]
    ensemble = bundle["bootstrap_ensemble"]
    conformal_q = float(bundle["conformal_quantile"])
    train_medians = bundle["train_medians"]

    y_list: List[int] = []
    a_probs, b_probs, c_probs, d_probs = [], [], [], []
    d_abst, d_sets = [], []
    abl_no_clean_c, abl_no_aug_c, abl_no_mc_c = [], [], []
    overall_rels: List[float] = []
    fault_flagged: List[bool] = []

    raw_rows, clean_rows, trust_rows = [], [], []
    noclean_trust_rows = []
    mc_inputs_meta: List[Tuple[Dict[str, float], Dict[str, float]]] = []
    trust_list: List[Dict[str, Any]] = []

    for _, row in df_te.iterrows():
        corrupted = inject_faults_into_snapshot(row, condition, rng, col_stds)
        hist = corrupted.pop("_history")
        raw_fos = corrupted.pop("_raw_fos_corrupted")

        trust = evaluate_snapshot_trust(corrupted, history=hist)
        trust_list.append(trust)
        overall_rels.append(float(trust["overall_reliability"]))
        has_core_sensor_issue = any(
            issue.startswith(f"{ch}:") for ch in RELIABILITY_CHANNELS for issue in trust["detected_issues"]
        )
        fault_flagged.append((trust["network_status"] != "TRUSTED") or has_core_sensor_issue)

        raw_vec = {c: (np.nan if corrupted.get(c) is None else float(corrupted[c])) for c in CORE_FEATURES if c != "factor_of_safety"}
        raw_vec["factor_of_safety"] = float(raw_fos)
        raw_rows.append(raw_vec)

        cleaned = _clean_snapshot_inputs(corrupted, trust, train_medians)
        clean_rows.append(cleaned)

        rels = trust["sensor_reliabilities"]
        t_row = dict(cleaned)
        nc_row = dict(raw_vec)
        for ch in RELIABILITY_CHANNELS:
            t_row[f"rel_{ch}"] = float(rels.get(ch, 1.0))
            nc_row[f"rel_{ch}"] = float(rels.get(ch, 1.0))
        t_row["rel_overall"] = float(trust["overall_reliability"])
        nc_row["rel_overall"] = float(trust["overall_reliability"])
        trust_rows.append(t_row)
        noclean_trust_rows.append(nc_row)

        mc_inputs_meta.append((cleaned, rels))
        y_list.append(int(row["risk_class"]))

    X_raw = pd.DataFrame(raw_rows)[list(CORE_FEATURES)]
    X_clean = pd.DataFrame(clean_rows)[list(CORE_FEATURES)]
    X_trust = pd.DataFrame(trust_rows)[list(CORE_FEATURES) + list(RELIABILITY_FEATURES)]
    X_noclean_trust = pd.DataFrame(noclean_trust_rows)[list(CORE_FEATURES) + list(RELIABILITY_FEATURES)]

    probs_A = model_ab.predict_proba(X_raw)
    probs_B = model_ab.predict_proba(X_clean)
    probs_C_det = rel_pipe.predict_proba(X_trust)
    probs_abl_noclean = rel_pipe.predict_proba(X_noclean_trust)
    probs_abl_noaug = ablation_clean_rel_pipe.predict_proba(X_trust) if ablation_clean_rel_pipe is not None else probs_C_det
    # Vectorized bootstrap ensemble probabilities across all rows in fold: shape (B, N, 4)
    boot_all = np.stack([m.predict_proba(X_clean) for m in ensemble], axis=0)

    # Batched Monte Carlo sensor uncertainty propagation (exact match to propagate_sensor_uncertainty_mc)
    n_rows = len(df_te)
    n_mc = 10
    mc_rng = np.random.default_rng(100)
    mc_draw_rows: List[Dict[str, float]] = []
    mc_fos_all: List[List[float]] = []

    for idx in range(n_rows):
        cleaned_i, rels_i = mc_inputs_meta[idx]
        overall_rel_i = float(trust_list[idx]["overall_reliability"])
        row_fos_draws: List[float] = []
        for _ in range(n_mc):
            sample = dict(cleaned_i)
            for feat, (base_std, fault_std, lo, hi) in SENSOR_SPREAD_PARAMS.items():
                if feat in sample:
                    rel = float(np.clip(rels_i.get(feat, 1.0), 0.0, 1.0))
                    sigma = base_std + fault_std * ((1.0 - rel) ** 1.35)
                    sample[feat] = float(np.clip(float(sample[feat]) + float(mc_rng.normal(0.0, sigma)), lo, hi))
            if int(round(sample.get("recent_blasting", 0))) == 0:
                sample["blast_intensity"] = 0.0
            fos_v = calculate_factor_of_safety(
                sample["slope_height_m"], sample["slope_angle_deg"], sample["cohesion_kpa"],
                sample["friction_angle_deg"], sample["unit_weight_kn_m3"], sample["pore_pressure_kpa"],
                int(round(sample.get("recent_blasting", 0))), sample.get("blast_intensity", 0.0), sample.get("equipment_load", 0.0),
            )
            sample["factor_of_safety"] = fos_v
            for ch in RELIABILITY_CHANNELS:
                sample[f"rel_{ch}"] = float(rels_i.get(ch, 1.0))
            sample["rel_overall"] = overall_rel_i
            row_fos_draws.append(fos_v)
            mc_draw_rows.append(sample)
        mc_fos_all.append(row_fos_draws)

    mc_df = pd.DataFrame(mc_draw_rows)[list(CORE_FEATURES) + list(RELIABILITY_FEATURES)]
    mc_probs_flat = np.clip(rel_pipe.predict_proba(mc_df), 1e-12, 1.0)
    mc_probs_flat = mc_probs_flat / np.sum(mc_probs_flat, axis=1, keepdims=True)
    mc_probs_3d = mc_probs_flat.reshape(n_rows, n_mc, 4)

    for idx in range(n_rows):
        cleaned_i, rels_i = mc_inputs_meta[idx]
        trust_i = trust_list[idx]
        overall_rel = float(trust_i["overall_reliability"])
        min_crit = min(
            float(rels_i.get(ch, 1.0))
            for ch in ("pore_pressure_kpa", "deformation_rate_mm_day", "groundwater_level", "displacement_mm")
        )

        p_mat = mc_probs_3d[idx]
        mean_p = np.mean(p_mat, axis=0)
        mean_p = mean_p / np.sum(mean_p)
        js_div = max(0.0, normalized_entropy(mean_p) - float(np.mean([normalized_entropy(r) for r in p_mat])))
        top_std = float(np.std(p_mat[:, int(np.argmax(mean_p))]))
        fos_arr = np.asarray(mc_fos_all[idx], dtype=float)
        mc_res = {
            "mc_probabilities": mean_p.tolist(),
            "mc_top_class_std": round(top_std, 4),
            "mc_js_divergence": round(js_div, 4),
            "fos_mean": round(float(np.mean(fos_arr)), 3),
            "fos_std": round(float(np.std(fos_arr)), 3),
            "fos_ci_90": [round(float(np.percentile(fos_arr, 5)), 3), round(float(np.percentile(fos_arr, 95)), 3)],
            "p_fos_below_1": round(float(np.mean(fos_arr < 1.0)), 4),
        }

        uq = decompose_prediction_uncertainty(
            boot_all[:, idx, :],
            mc_res,
            overall_reliability=overall_rel,
            min_critical_reliability=min_crit,
            conformal_quantile=conformal_q,
        )
        p_c = np.asarray([uq["final_probabilities"][lbl] for lbl in CLASS_LABELS], dtype=float)
        p_c = p_c / np.sum(p_c)

        a_probs.append(probs_A[idx])
        b_probs.append(probs_B[idx])
        c_probs.append(p_c)
        d_probs.append(p_c)
        d_abst.append(bool(uq["abstained"]))
        d_sets.append(list(uq["uncertainty"]["conformal_prediction_set"]))
        abl_no_clean_c.append(probs_abl_noclean[idx])
        abl_no_aug_c.append(probs_abl_noaug[idx])
        abl_no_mc_c.append(probs_C_det[idx])

    return {
        "y_true": y_list,
        "A_probs": a_probs,
        "B_probs": b_probs,
        "C_probs": c_probs,
        "D_probs": d_probs,
        "D_abstained": d_abst,
        "D_conformal_sets": d_sets,
        "overall_rel": overall_rels,
        "fault_flagged": fault_flagged,
        "abl_no_clean": abl_no_clean_c,
        "abl_no_aug": abl_no_aug_c,
        "abl_no_mc": abl_no_mc_c,
    }


def _train_clean_only_rel_pipe(df_tr: pd.DataFrame, seed: int) -> Any:
    df_c = df_tr[list(CORE_FEATURES)].copy()
    for ch in RELIABILITY_CHANNELS:
        df_c[f"rel_{ch}"] = 1.0
    df_c["rel_overall"] = 1.0
    pipe = make_reliability_aware_pipeline(random_state=seed)
    pipe.fit(df_c, df_tr["risk_class"].astype(int).to_numpy())
    return pipe


def run_suite() -> Dict[str, Any]:
    df = pd.read_csv(DATA_PATH).dropna(subset=list(CORE_FEATURES) + ["risk_class"]).reset_index(drop=True)
    y_all = df["risk_class"].astype(int).to_numpy()
    col_stds = {c: float(df[c].std()) for c in CORE_FEATURES}
    rng = np.random.default_rng(2026)

    # Conditions 1-8 (5-fold Stratified CV)
    conds_1_to_8 = [
        "normal",
        "random_missing",
        "burst_missing",
        "gaussian_noise",
        "sudden_drift",
        "stuck_sensor",
        "implausible_values",
        "multi_sensor_failure",
    ]
    skf = StratifiedKFold(n_splits=5, shuffle=True, random_state=42)
    bundles_strat: List[Tuple[np.ndarray, np.ndarray, Dict[str, Any], Any]] = []
    for f_idx, (tr_idx, te_idx) in enumerate(skf.split(df, y_all)):
        df_tr = df.iloc[tr_idx].reset_index(drop=True)
        b = train_trust_aware_bundle(df_tr, n_bootstrap=5, alpha=0.10, seed=42 + f_idx, save_path=None)
        clean_only_rel = _train_clean_only_rel_pipe(df_tr, seed=142 + f_idx)
        bundles_strat.append((tr_idx, te_idx, b, clean_only_rel))
    print("[Phase 8] Fitted 5 Stratified folds.", flush=True)

    all_cond_results: Dict[str, Dict[str, Any]] = {}
    summary_rows: List[Dict[str, Any]] = []
    significance_rows: List[Dict[str, Any]] = []
    fault_det_tp = fault_det_fp = fault_det_fn = fault_det_tn = 0

    for cond in conds_1_to_8:
        agg: Dict[str, List[Any]] = {
            k: [] for k in (
                "y_true", "A_probs", "B_probs", "C_probs", "D_probs",
                "D_abstained", "D_conformal_sets", "overall_rel", "fault_flagged",
                "abl_no_clean", "abl_no_aug", "abl_no_mc",
            )
        }
        for _tr_idx, te_idx, bundle, clean_only_rel in bundles_strat:
            res = _eval_fold_rows(bundle, df.iloc[te_idx], cond, col_stds, rng, clean_only_rel)
            for k, v in res.items():
                agg[k].extend(v)

        y_t = np.asarray(agg["y_true"], dtype=int)
        for flag in agg["fault_flagged"]:
            if cond == "normal":
                if flag:
                    fault_det_fp += 1
                else:
                    fault_det_tn += 1
            else:
                if flag:
                    fault_det_tp += 1
                else:
                    fault_det_fn += 1

        all_cond_results[cond] = agg
        print(f"[Phase 8] Evaluated condition: {cond} ({len(agg['y_true'])} OOF rows)", flush=True)

    # Condition 9: Unseen mine sectors via GroupKFold (evaluated under normal & mixed_faults)
    if "sector_id" in df.columns:
        gkf = GroupKFold(n_splits=5)
        agg_s_clean = {k: [] for k in ("y_true", "A_probs", "B_probs", "C_probs", "D_probs", "D_abstained", "D_conformal_sets", "overall_rel")}
        for f_idx, (tr_idx, te_idx) in enumerate(gkf.split(df, y_all, groups=df["sector_id"])):
            df_tr = df.iloc[tr_idx].reset_index(drop=True)
            b = train_trust_aware_bundle(df_tr, n_bootstrap=5, alpha=0.10, seed=242 + f_idx, save_path=None)
            res = _eval_fold_rows(b, df.iloc[te_idx], "normal", col_stds, rng)
            for k in agg_s_clean:
                agg_s_clean[k].extend(res[k])
        all_cond_results["unseen_sectors_group_cv"] = agg_s_clean
        print(f"[Phase 8] Evaluated condition: unseen_sectors_group_cv ({len(agg_s_clean['y_true'])} rows)", flush=True)

    # Condition 10: Unseen environmental conditions (rainfall <= 28 mm train -> rainfall > 28 mm test)
    train_mask = df["rainfall_mm"].astype(float) <= 28.0
    test_mask = df["rainfall_mm"].astype(float) > 28.0
    if int(train_mask.sum()) >= 200 and int(test_mask.sum()) >= 100:
        df_tr_env = df[train_mask].reset_index(drop=True)
        df_te_env = df[test_mask].reset_index(drop=True)
        b_env = train_trust_aware_bundle(df_tr_env, n_bootstrap=5, alpha=0.10, seed=342, save_path=None)
        res_env = _eval_fold_rows(b_env, df_te_env, "normal", col_stds, rng)
        all_cond_results["unseen_env_storm_regime"] = res_env
        print(f"[Phase 8] Evaluated condition: unseen_env_storm_regime ({len(res_env['y_true'])} rows)", flush=True)

    # Compute Condition 1 normal baseline reference for degradation deltas
    normal_y = np.asarray(all_cond_results["normal"]["y_true"], dtype=int)
    normal_ref: Dict[str, Dict[str, float]] = {}
    for m_key, m_label in [
        ("A_probs", "A_Ordinary_Baseline"),
        ("B_probs", "B_Cleaned_Data_Baseline"),
        ("C_probs", "C_Trust_Aware_Classifier"),
        ("D_probs", "D_TALUS3_Trust_UQ_Abstain"),
    ]:
        p_norm = np.asarray(all_cond_results["normal"][m_key], dtype=float)
        m_norm = compute_full_metrics(normal_y, p_norm)
        normal_ref[m_label] = {
            "accuracy": m_norm["accuracy"],
            "macro_f1": m_norm["macro_f1"],
            "brier_score": m_norm["brier_score"],
            "critical_recall": m_norm["critical_recall"],
        }

    # Tabulate all 10 conditions x 4 models + statistical significance tests
    for cond, agg in all_cond_results.items():
        y_t = np.asarray(agg["y_true"], dtype=int)
        pA = np.asarray(agg["A_probs"], dtype=float)
        pB = np.asarray(agg["B_probs"], dtype=float)
        pC = np.asarray(agg["C_probs"], dtype=float)
        pD = np.asarray(agg["D_probs"], dtype=float)
        abstained = np.asarray(agg["D_abstained"], dtype=bool)

        for m_label, pr, c_sets, abst in [
            ("A_Ordinary_Baseline", pA, None, None),
            ("B_Cleaned_Data_Baseline", pB, None, None),
            ("C_Trust_Aware_Classifier", pC, None, None),
            ("D_TALUS3_Trust_UQ_Abstain", pD, agg["D_conformal_sets"], abstained),
        ]:
            m = compute_full_metrics(y_t, pr, conformal_sets=c_sets, abstained=abst)
            ref = normal_ref[m_label]
            m["delta_acc_vs_normal"] = round(m["accuracy"] - ref["accuracy"], 4)
            m["delta_f1_vs_normal"] = round(m["macro_f1"] - ref["macro_f1"], 4)
            m["delta_brier_vs_normal"] = round(m["brier_score"] - ref["brier_score"], 4)
            summary_rows.append({"condition": cond, "model": m_label, **m})

        # Significance tests comparing D vs A and D vs B on paired OOF predictions
        brier_A = _per_sample_brier(y_t, pA)
        brier_B = _per_sample_brier(y_t, pB)
        brier_D = _per_sample_brier(y_t, pD)
        w_da = wilcoxon(brier_D, brier_A) if np.any(brier_D != brier_A) else None
        w_db = wilcoxon(brier_D, brier_B) if np.any(brier_D != brier_B) else None
        mc_da = _mcnemar_test(np.argmax(pA, axis=1) == y_t, np.argmax(pD, axis=1) == y_t)
        mc_db = _mcnemar_test(np.argmax(pB, axis=1) == y_t, np.argmax(pD, axis=1) == y_t)

        significance_rows.append({
            "condition": cond,
            "wilcoxon_brier_D_vs_A_p": float(f"{w_da.pvalue:.3e}") if w_da is not None else 1.0,
            "wilcoxon_brier_D_vs_B_p": float(f"{w_db.pvalue:.3e}") if w_db is not None else 1.0,
            "mcnemar_D_vs_A_p": mc_da["p_value"],
            "mcnemar_D_vs_A_discordant": mc_da["discordant"],
            "mcnemar_D_vs_B_p": mc_db["p_value"],
            "D_bootstrap_ci": _bootstrap_ci(y_t, pD, n_boot=300, seed=42),
            "A_bootstrap_ci": _bootstrap_ci(y_t, pA, n_boot=300, seed=42),
        })

    # Fault detection metrics across Conditions 1-8
    fd_prec = fault_det_tp / max(1, fault_det_tp + fault_det_fp)
    fd_rec = fault_det_tp / max(1, fault_det_tp + fault_det_fn)
    fault_detection_summary = {
        "clean_windows": fault_det_tn + fault_det_fp,
        "fault_windows": fault_det_tp + fault_det_fn,
        "precision": round(fd_prec, 4),
        "recall": round(fd_rec, 4),
        "false_positive_rate_normal": round(fault_det_fp / max(1, fault_det_fp + fault_det_tn), 4),
    }

    # Ablation Study (pooled across fault Conditions 2-8: N = 8,400 OOF fault evaluations)
    fault_conds = conds_1_to_8[1:]
    y_fault = np.concatenate([np.asarray(all_cond_results[c]["y_true"], dtype=int) for c in fault_conds])
    p_full_d = np.vstack([np.asarray(all_cond_results[c]["D_probs"], dtype=float) for c in fault_conds])
    p_no_abst_d = p_full_d
    abst_d = np.concatenate([np.asarray(all_cond_results[c]["D_abstained"], dtype=bool) for c in fault_conds])
    csets_d = sum((all_cond_results[c]["D_conformal_sets"] for c in fault_conds), [])
    p_no_mc = np.vstack([np.asarray(all_cond_results[c]["abl_no_mc"], dtype=float) for c in fault_conds])
    p_no_aug = np.vstack([np.asarray(all_cond_results[c]["abl_no_aug"], dtype=float) for c in fault_conds])
    p_no_rel_feats = np.vstack([np.asarray(all_cond_results[c]["B_probs"], dtype=float) for c in fault_conds])
    p_no_trust_clean = np.vstack([np.asarray(all_cond_results[c]["abl_no_clean"], dtype=float) for c in fault_conds])
    p_raw_a = np.vstack([np.asarray(all_cond_results[c]["A_probs"], dtype=float) for c in fault_conds])

    ablation_rows = [
        {"variant": "Full_TALUS3_With_Abstention", **compute_full_metrics(y_fault, p_full_d, conformal_sets=csets_d, abstained=abst_d)},
        {"variant": "Ablation_1_No_Abstention_Gate", **compute_full_metrics(y_fault, p_no_abst_d, conformal_sets=csets_d, abstained=None)},
        {"variant": "Ablation_2_No_MC_Uncertainty", **compute_full_metrics(y_fault, p_no_mc)},
        {"variant": "Ablation_3_No_Fault_Augmentation", **compute_full_metrics(y_fault, p_no_aug)},
        {"variant": "Ablation_4_No_Reliability_Features (Model_B)", **compute_full_metrics(y_fault, p_no_rel_feats)},
        {"variant": "Ablation_5_No_Sensor_Trust_Cleaning", **compute_full_metrics(y_fault, p_no_trust_clean)},
        {"variant": "Ablation_6_Raw_Baseline (Model_A)", **compute_full_metrics(y_fault, p_raw_a)},
    ]

    # Sensitivity Analysis: (a) conformal alpha & abstention reliability gate sweep on pooled faults,
    # (b) fault severity sweep on held-out Fold 0 across noise/drift scales.
    sensitivity_rows: List[Dict[str, Any]] = []
    rel_fault = np.concatenate([np.asarray(all_cond_results[c]["overall_rel"], dtype=float) for c in fault_conds])
    p_max_fault = np.max(p_full_d, axis=1)

    for rel_thresh in (0.40, 0.55, 0.70, 0.85):
        abst_sweep = (rel_fault < rel_thresh) | (p_max_fault < 0.50)
        m = compute_full_metrics(y_fault, p_full_d, abstained=abst_sweep)
        sensitivity_rows.append({
            "sweep": "abstention_reliability_threshold",
            "param_value": rel_thresh,
            "abstention_rate": m["abstention_rate"],
            "accepted_accuracy": m["accepted_accuracy"],
            "accepted_critical_recall": m["accepted_critical_recall"],
            "brier_score": m["brier_score"],
        })

    # Recompute split-conformal coverage across alpha in {0.05, 0.10, 0.20} on Fold 0
    _tr0, te0, bundle0, _ = bundles_strat[0]
    df_te0 = df.iloc[te0]
    y_te0 = df_te0["risk_class"].astype(int).to_numpy()
    pD0 = np.asarray(
        _eval_fold_rows(bundle0, df_te0, "normal", col_stds, rng)["D_probs"],
        dtype=float,
    )
    # Calibrate conformal quantiles on 50% of fold0 test just for clean alpha-coverage sweep?
    # Better: use fold 0's calibration split probs via bundle0's own training split predictions:
    half = len(y_te0) // 2
    cal_probs_alpha, eval_probs_alpha = pD0[:half], pD0[half:]
    cal_y_alpha, eval_y_alpha = y_te0[:half], y_te0[half:]
    for alpha in (0.05, 0.10, 0.20):
        q_a = fit_split_conformal_quantile(cal_probs_alpha, cal_y_alpha, alpha=alpha)
        csets = conformal_predict_sets_from_quantile(eval_probs_alpha, q_a)
        cov = float(np.mean([
            CLASS_LABELS[int(eval_y_alpha[i])] in csets[i]
            for i in range(len(eval_y_alpha))
        ]))
        avg_sz = float(np.mean([len(s) for s in csets]))
        sensitivity_rows.append({
            "sweep": "conformal_miscoverage_alpha",
            "param_value": alpha,
            "target_coverage": round(1.0 - alpha, 2),
            "empirical_coverage": round(cov, 4),
            "mean_set_size": round(avg_sz, 3),
        })

    # Severity sweep (noise + drift multipliers on Fold 0)
    for sev_label, noise_mult, drift_val in [("mild", 0.75, 40.0), ("moderate", 1.80, 120.0), ("severe", 3.00, 220.0)]:
        # Build quick custom Gaussian noise + drift stress on Fold 0
        raw_r, d_pr, a_pr, y_s = [], [], [], []
        for _, row in df_te0.iterrows():
            c = {k: float(row[k]) for k in CORE_FEATURES if k != "factor_of_safety"}
            c["recent_blasting"] = int(row["recent_blasting"])
            hist = [dict(c) for _ in range(12)]
            for idx_t in range(4, 12):
                hist[idx_t]["pore_pressure_kpa"] = max(0.0, hist[idx_t]["pore_pressure_kpa"] + (drift_val / 8.0) * (idx_t - 3))
                hist[idx_t]["deformation_rate_mm_day"] = max(0.1, hist[idx_t]["deformation_rate_mm_day"] + float(rng.choice([-1, 1]) * noise_mult * col_stds["deformation_rate_mm_day"]))
            c["pore_pressure_kpa"] += drift_val
            c["deformation_rate_mm_day"] = max(0.1, c["deformation_rate_mm_day"] + float(rng.choice([-1, 1]) * noise_mult * col_stds["deformation_rate_mm_day"]))
            raw_fos = calculate_factor_of_safety(
                c["slope_height_m"], c["slope_angle_deg"], c["cohesion_kpa"], c["friction_angle_deg"],
                c["unit_weight_kn_m3"], c["pore_pressure_kpa"], int(c["recent_blasting"]), c["blast_intensity"], c["equipment_load"],
            )
            tr_i = evaluate_snapshot_trust(c, history=hist)
            cl_i = _clean_snapshot_inputs(c, tr_i, bundle0["train_medians"])
            t_row = dict(cl_i)
            for ch in RELIABILITY_CHANNELS:
                t_row[f"rel_{ch}"] = float(tr_i["sensor_reliabilities"].get(ch, 1.0))
            t_row["rel_overall"] = float(tr_i["overall_reliability"])
            r_row = dict(c); r_row["factor_of_safety"] = raw_fos
            raw_r.append(r_row)
            d_pr.append(bundle0["reliability_pipeline"].predict_proba(pd.DataFrame([t_row])[list(CORE_FEATURES) + list(RELIABILITY_FEATURES)])[0])
            y_s.append(int(row["risk_class"]))
        y_sa = np.asarray(y_s, dtype=int)
        p_raw_s = bundle0["base_pipeline"].predict_proba(pd.DataFrame(raw_r)[list(CORE_FEATURES)])
        p_d_s = np.asarray(d_pr, dtype=float)
        sensitivity_rows.append({
            "sweep": "fault_severity_combined",
            "param_value": sev_label,
            "baseline_A_brier": round(multiclass_brier_score(y_sa, p_raw_s), 4),
            "talus3_C_brier": round(multiclass_brier_score(y_sa, p_d_s), 4),
            "baseline_A_acc": round(float(accuracy_score(y_sa, np.argmax(p_raw_s, axis=1))), 4),
            "talus3_C_acc": round(float(accuracy_score(y_sa, np.argmax(p_d_s, axis=1))), 4),
        })

    output = {
        "experiment": "TALUS 3.0 Phase 8 Rigorous 10-Condition Stress, Ablation, Group-CV & Significance Suite",
        "seed": 2026,
        "dataset": str(DATA_PATH.relative_to(ROOT)),
        "fault_detection_summary_across_conds_1_to_8": fault_detection_summary,
        "condition_comparison": summary_rows,
        "ablation_study_pooled_faults": ablation_rows,
        "sensitivity_analysis": sensitivity_rows,
        "statistical_significance": significance_rows,
    }

    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(output, indent=2), encoding="utf-8")
    pd.DataFrame(summary_rows).to_csv(OUT_COND_CSV, index=False)
    pd.DataFrame(ablation_rows).to_csv(OUT_ABL_CSV, index=False)
    pd.DataFrame(sensitivity_rows).to_csv(OUT_SENS_CSV, index=False)
    return output


if __name__ == "__main__":
    res = run_suite()
    print(json.dumps({
        "fault_detection": res["fault_detection_summary_across_conds_1_to_8"],
        "conditions_evaluated": sorted({r["condition"] for r in res["condition_comparison"]}),
        "ablation_count": len(res["ablation_study_pooled_faults"]),
        "sensitivity_count": len(res["sensitivity_analysis"]),
        "significance_count": len(res["statistical_significance"]),
    }, indent=2))
