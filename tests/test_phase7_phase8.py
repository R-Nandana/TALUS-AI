"""Automated tests for Phase 7 (Real-World Validation) and Phase 8 (Rigorous Evaluation)."""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.model_selection import GroupKFold

from backend.uncertainty import CLASS_LABELS
from scripts.download_gradenbach_data import (
    EXTERNAL_DIR,
    parse_gradenbach_borehole,
    parse_gradenbach_extensometer,
)
from scripts.evaluate_real_world_gradenbach import (
    build_real_clean_windows,
    run_real_field_anomaly_audit,
)
from scripts.evaluate_rigorous_suite import (
    _bootstrap_ci,
    _mcnemar_test,
    compute_full_metrics,
)

ROOT = Path(__file__).resolve().parents[1]


def test_gradenbach_parser_and_real_anomaly_audit():
    ext_path = EXTERNAL_DIR / "GRD_EXT.csv"
    bw8_path = EXTERNAL_DIR / "GRD-BW-8.csv"
    bw15_path = EXTERNAL_DIR / "GRD-BW-15.csv"
    assert ext_path.exists() and bw8_path.exists() and bw15_path.exists()

    ext = parse_gradenbach_extensometer(ext_path)
    bw8 = parse_gradenbach_borehole(bw8_path)
    bw15 = parse_gradenbach_borehole(bw15_path)
    assert len(ext) > 10000
    assert int(bw8["is_sentinel_9999"].sum()) > 500
    assert int(bw15["is_sentinel_9999"].sum()) > 500

    audit = run_real_field_anomaly_audit(ext, bw8)
    assert audit["real_sentinel_9999_audit"]["detected_issues"]
    assert audit["real_extensometer_reset_audit"]["network_status"] == "UNTRUSTED"
    assert audit["real_extensometer_reset_audit"]["overall_reliability"] < 0.45
    assert audit["real_clean_borehole_audit"]["network_status"] == "TRUSTED"

    windows = build_real_clean_windows(ext, bw8, bw15)
    assert len(windows) >= 20


def test_phase8_metrics_mcnemar_and_bootstrap_ci():
    y_true = np.array([0, 1, 2, 3, 3, 2, 1, 0])
    probs = np.array([
        [0.85, 0.10, 0.05, 0.00],
        [0.10, 0.80, 0.05, 0.05],
        [0.05, 0.15, 0.70, 0.10],
        [0.02, 0.03, 0.10, 0.85],
        [0.05, 0.10, 0.65, 0.20],  # critical FN here -> crit recall 0.5, fnr 0.5
        [0.05, 0.15, 0.70, 0.10],
        [0.10, 0.75, 0.10, 0.05],
        [0.90, 0.05, 0.03, 0.02],
    ])
    csets = [[CLASS_LABELS[y]] for y in y_true]
    abstained = np.array([False, False, False, False, True, False, False, False])

    m = compute_full_metrics(y_true, probs, conformal_sets=csets, abstained=abstained)
    assert m["critical_recall"] == 0.5
    assert m["critical_fnr"] == 0.5
    assert m["prediction_set_coverage"] == 1.0
    assert m["abstention_rate"] == 0.125
    assert m["accepted_accuracy"] == 1.0
    assert m["accepted_critical_recall"] == 1.0

    mc = _mcnemar_test(np.array([True, False, False, False, True]), np.array([True, True, True, True, True]))
    assert mc["discordant"] == 3
    assert 0.0 < mc["p_value"] <= 1.0

    ci = _bootstrap_ci(y_true, probs, n_boot=50, seed=7)
    assert ci["accuracy_ci95"][0] <= m["accuracy"] <= ci["accuracy_ci95"][1]


def test_group_and_environmental_splits_have_zero_leakage():
    df = pd.read_csv(ROOT / "data" / "processed" / "cleaned_features.csv").dropna().reset_index(drop=True)
    gkf = GroupKFold(n_splits=5)
    for tr_idx, te_idx in gkf.split(df, df["risk_class"], groups=df["sector_id"]):
        tr_sectors = set(df.iloc[tr_idx]["sector_id"])
        te_sectors = set(df.iloc[te_idx]["sector_id"])
        assert tr_sectors.isdisjoint(te_sectors)

    train_mask = df["rainfall_mm"].astype(float) <= 28.0
    test_mask = df["rainfall_mm"].astype(float) > 28.0
    assert int(train_mask.sum()) >= 500
    assert int(test_mask.sum()) >= 200
    assert float(df.loc[train_mask, "rainfall_mm"].max()) <= 28.0
    assert float(df.loc[test_mask, "rainfall_mm"].min()) > 28.0


def test_phase7_and_phase8_benchmark_artifacts_valid():
    grad = json.loads((ROOT / "results" / "gradenbach_real_world_validation.json").read_text(encoding="utf-8"))
    assert grad["license"] == "CC-BY-4.0"
    assert grad["unvalidated_gaps"]

    suite = json.loads((ROOT / "results" / "rigorous_evaluation_suite.json").read_text(encoding="utf-8"))
    conds = {r["condition"] for r in suite["condition_comparison"]}
    assert len(conds) == 10
    assert len(suite["ablation_study_pooled_faults"]) == 7
    assert len(suite["sensitivity_analysis"]) == 10
    assert len(suite["statistical_significance"]) == 10
