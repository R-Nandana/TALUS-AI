"""Phase 7 — Real-World Field Telemetry Validation on CC-BY-4.0 Gradenbach Data.

Evaluates TALUS 3.0 Sensor Trust Intelligence against real field measurements
from the Gradenbach / Eggerberg landslide (BFW, Zenodo 10.5281/zenodo.21033260):
  Part A: Real documented instrumentation issues (9999 missing sentinels in
          GRD-BW-8 & extensometer zero-reset discontinuity on 1999-02-09).
  Part B: Controlled fault-injection benchmark built directly on REAL clean
          multi-sensor Gradenbach telemetry baselines (1,114 clean aligned
          borehole + extensometer observations), comparing TALUS 3.0 Sensor
          Trust Engine vs. Global MAD, Rolling MAD, and Isolation Forest.

Strict Scientific Honesty:
  Gradenbach is a natural alpine rock slide with weekly/biweekly boreholes and
  daily extensometer readings. It validates sensor fault vs. clean field behavior
  and hydro-kinematic consistency checks, NOT open-pit mine blasting or 4-class
  mine TARP classification labels.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
import pandas as pd

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from sklearn.ensemble import IsolationForest

from backend.sensor_trust import evaluate_sensor_network  # noqa: E402
from scripts.download_gradenbach_data import (  # noqa: E402
    EXTERNAL_DIR,
    download_gradenbach_dataset,
    parse_gradenbach_borehole,
    parse_gradenbach_extensometer,
)

OUT_JSON = ROOT / "results" / "gradenbach_real_world_validation.json"
GRADENBACH_CHANNELS = (
    "groundwater_level",
    "pore_pressure_kpa",
    "displacement_mm",
    "deformation_rate_mm_day",
)


def _global_mad_channels(series: Dict[str, List[Any]]) -> bool:
    for vals in series.values():
        arr = np.array([np.nan if v is None else float(v) for v in vals], dtype=float)
        if np.any(~np.isfinite(arr)):
            return True
        med = np.median(arr)
        mad = np.median(np.abs(arr - med))
        scale = max(0.5, 1.4826 * mad)
        if np.any(np.abs(arr - med) > 4.0 * scale):
            return True
    return False


def _rolling_mad_channels(series: Dict[str, List[Any]], win_len: int = 8) -> bool:
    for vals in series.values():
        arr = np.array([np.nan if v is None else float(v) for v in vals], dtype=float)
        if np.any(~np.isfinite(arr)):
            return True
        for i in range(win_len, len(arr)):
            win = arr[i - win_len: i]
            med = np.median(win)
            scale = max(0.5, 1.4826 * np.median(np.abs(win - med)))
            if abs(arr[i] - med) > 5.0 * scale:
                return True
    return False


def _binary_metrics(y_true: List[bool], y_pred: List[bool]) -> Dict[str, Any]:
    yt = np.asarray(y_true, dtype=bool)
    yp = np.asarray(y_pred, dtype=bool)
    tp = int(np.sum(yt & yp))
    fp = int(np.sum(~yt & yp))
    fn_cnt = int(np.sum(yt & ~yp))
    tn = int(np.sum(~yt & ~yp))
    prec = tp / max(1, tp + fp)
    rec = tp / max(1, tp + fn_cnt)
    f1 = (2 * prec * rec) / max(1e-9, prec + rec) if (prec + rec) > 0 else 0.0
    return {
        "accuracy": round((tp + tn) / max(1, len(yt)), 4),
        "precision": round(prec, 4),
        "recall": round(rec, 4),
        "f1_score": round(f1, 4),
        "tp": tp,
        "fp": fp,
        "fn": fn_cnt,
        "tn": tn,
    }


def _extract_gradenbach_iforest_features(series: Dict[str, List[Any]]) -> np.ndarray:
    feats: List[float] = []
    for name in GRADENBACH_CHANNELS:
        arr = np.array([np.nan if v is None else float(v) for v in series[name]], dtype=float)
        miss = float(np.mean(~np.isfinite(arr)))
        fin = arr[np.isfinite(arr)]
        tail = fin[-min(10, len(fin)):]
        feats.extend([
            miss,
            float(np.std(tail)) if len(tail) > 1 else 0.0,
            float(np.max(np.abs(np.diff(tail)))) if len(tail) > 1 else 0.0,
            float(np.median(tail[-5:]) - np.median(fin[:8])) if len(fin) >= 8 else 0.0,
        ])
    return np.asarray(feats, dtype=float)


def _load_aligned_gradenbach() -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    if not (EXTERNAL_DIR / "GRD_EXT.csv").exists():
        download_gradenbach_dataset()
    ext = parse_gradenbach_extensometer(EXTERNAL_DIR / "GRD_EXT.csv")
    bw8 = parse_gradenbach_borehole(EXTERNAL_DIR / "GRD-BW-8.csv")
    bw15 = parse_gradenbach_borehole(EXTERNAL_DIR / "GRD-BW-15.csv")
    return ext, bw8, bw15


def run_real_field_anomaly_audit(ext: pd.DataFrame, bw8: pd.DataFrame) -> Dict[str, Any]:
    """Verify Sensor Trust detection on genuine Gradenbach field data anomalies."""
    # 1. Real 9999 sentinel burst window in GRD-BW-8
    sentinel_idx = bw8.index[bw8["is_sentinel_9999"]].to_numpy()
    first_sent = int(sentinel_idx[0]) if len(sentinel_idx) else 0
    lo = max(0, first_sent - 16)
    hi = min(len(bw8), first_sent + 8)
    bw8_slice = bw8.iloc[lo:hi]
    # Shift valid borehole depths above -50m datum; leave 9999 sentinels raw
    gw_raw_window = [
        9999.0 if bool(r.is_sentinel_9999) else round(50.0 + float(r.depth_raw_m), 3)
        for r in bw8_slice.itertuples(index=False)
    ]
    res_sentinel = evaluate_sensor_network({"groundwater_level": gw_raw_window})

    # 2. Real extensometer zero-reset discontinuity around 1999-02-09
    ext_diff = ext["distance_cm"].diff()
    reset_matches = ext.index[ext_diff < -100.0].to_numpy()
    reset_idx = int(reset_matches[0]) if len(reset_matches) else len(ext) // 2
    ext_win = ext.iloc[max(0, reset_idx - 16): min(len(ext), reset_idx + 8)]
    disp_reset_mm = ext_win["displacement_mm"].astype(float).tolist()
    rate_reset = np.maximum(0.0, np.diff(disp_reset_mm, prepend=disp_reset_mm[0])).tolist()
    res_reset = evaluate_sensor_network({
        "displacement_mm": disp_reset_mm,
        "deformation_rate_mm_day": rate_reset,
    })

    # 3. Real clean uninterrupted baseline period (BW-8 valid run in 2005)
    clean_bw8 = bw8[(~bw8["is_sentinel_9999"]) & (bw8["date"] >= "2005-01-01")].iloc[:24]
    gw_clean = (50.0 + clean_bw8["depth_clean_m"].astype(float)).tolist()
    res_clean_gw = evaluate_sensor_network({"groundwater_level": gw_clean})

    return {
        "real_sentinel_9999_audit": {
            "window_start": str(bw8_slice["date"].iloc[0].date()),
            "window_end": str(bw8_slice["date"].iloc[-1].date()),
            "sentinel_rows_in_window": int(bw8_slice["is_sentinel_9999"].sum()),
            "trusted": bool(res_sentinel["network_status"] == "TRUSTED"),
            "network_status": res_sentinel["network_status"],
            "overall_reliability": res_sentinel["overall_reliability"],
            "detected_issues": res_sentinel["detected_issues"],
        },
        "real_extensometer_reset_audit": {
            "reset_date": str(ext.loc[reset_idx, "date"].date()),
            "raw_jump_cm": round(float(ext_diff.loc[reset_idx]), 2),
            "trusted": bool(res_reset["network_status"] == "TRUSTED"),
            "network_status": res_reset["network_status"],
            "overall_reliability": res_reset["overall_reliability"],
            "detected_issues": res_reset["detected_issues"],
        },
        "real_clean_borehole_audit": {
            "window_start": str(clean_bw8["date"].iloc[0].date()),
            "window_end": str(clean_bw8["date"].iloc[-1].date()),
            "trusted": bool(res_clean_gw["network_status"] == "TRUSTED"),
            "network_status": res_clean_gw["network_status"],
            "overall_reliability": res_clean_gw["overall_reliability"],
            "detected_issues": res_clean_gw["detected_issues"],
        },
    }


def build_real_clean_windows(ext: pd.DataFrame, bw8: pd.DataFrame, bw15: pd.DataFrame, window_len: int = 24) -> List[Dict[str, List[float]]]:
    """Extract clean non-overlapping multi-sensor windows from real Gradenbach records."""
    merged = pd.merge(bw8, bw15, on="date", suffixes=("_8", "_15")).sort_values("date")
    merged = pd.merge_asof(
        merged, ext.sort_values("date"), on="date", direction="nearest", tolerance=pd.Timedelta("7D")
    )
    clean = merged[
        (~merged["is_sentinel_9999_8"])
        & (~merged["is_sentinel_9999_15"])
        & merged["displacement_mm"].notna()
    ].copy().reset_index(drop=True)

    # Split across the 1995-1999 reset gap so no window bridges the zero reset
    clean["dt_days"] = clean["date"].diff().dt.days.fillna(7.0).clip(lower=1.0)
    clean["delta_disp"] = clean["displacement_mm"].diff().fillna(0.0)
    clean["rate_mm_day"] = np.clip(clean["delta_disp"] / clean["dt_days"], 0.05, 80.0)

    windows: List[Dict[str, List[float]]] = []
    idx = 1  # skip initial diff row
    while idx + window_len <= len(clean) and len(windows) < 35:
        sub = clean.iloc[idx: idx + window_len]
        # Reject window if bridge spans > 45 days gap or negative displacement reset
        if float(sub["dt_days"].max()) > 45.0 or float(sub["delta_disp"].min()) < -10.0:
            idx += window_len
            continue
        gw_head = (50.0 + sub["depth_clean_m_8"].astype(float)).to_numpy()
        # Paired piezometer head from BW-15 mapped onto pore pressure scale (kPa)
        u_proxy = np.maximum(5.0, 9.81 * (45.0 + sub["depth_clean_m_15"].astype(float)))
        disp = sub["displacement_mm"].astype(float).to_numpy()
        rate = sub["rate_mm_day"].astype(float).to_numpy()
        windows.append({
            "groundwater_level": np.round(gw_head, 3).tolist(),
            "pore_pressure_kpa": np.round(u_proxy, 3).tolist(),
            "displacement_mm": np.round(disp, 3).tolist(),
            "deformation_rate_mm_day": np.round(rate, 3).tolist(),
        })
        idx += window_len
    return windows


def run_real_baseline_fault_benchmark(windows: List[Dict[str, List[float]]], seed: int = 2026) -> Dict[str, Any]:
    """Inject controlled instrumentation faults onto REAL Gradenbach field windows."""
    rng = np.random.default_rng(seed)
    train_clean = windows[: min(10, len(windows) // 3)]
    eval_windows = windows[len(train_clean):]

    # Fit Isolation Forest strictly on separate clean real windows (no eval overlap)
    iforest = IsolationForest(contamination=0.05, random_state=42).fit(
        np.vstack([_extract_gradenbach_iforest_features(w) for w in train_clean])
    )

    fault_modes = [
        "clean_real",
        "burst_missing",
        "sudden_spike",
        "sensor_drift",
        "noise_burst",
        "stuck_sensor",
        "cross_sensor_conflict",
    ]
    cases: List[Dict[str, Any]] = []

    for w_idx, base in enumerate(eval_windows):
        for mode in fault_modes:
            s = {k: list(v) for k, v in base.items()}
            n = len(s["pore_pressure_kpa"])
            if mode == "clean_real":
                is_fault = False
            elif mode == "burst_missing":
                is_fault = True
                for k in range(n - 6, n - 1):
                    s["pore_pressure_kpa"][k] = None
            elif mode == "sudden_spike":
                is_fault = True
                s["pore_pressure_kpa"][-2] += 130.0
            elif mode == "sensor_drift":
                is_fault = True
                for i, k in enumerate(range(n - 8, n)):
                    s["pore_pressure_kpa"][k] += 7.5 * (i + 1)
            elif mode == "noise_burst":
                is_fault = True
                for k in range(n - 7, n):
                    s["deformation_rate_mm_day"][k] += float(rng.choice([-1, 1]) * 18.0)
            elif mode == "stuck_sensor":
                is_fault = True
                stuck_v = float(s["groundwater_level"][n - 9])
                for k in range(n - 8, n):
                    s["groundwater_level"][k] = stuck_v
            else:  # cross_sensor_conflict
                is_fault = True
                # Large apparent radar rate spike while real extensometer displacement stays flat
                for k in range(n - 5, n):
                    s["deformation_rate_mm_day"][k] = 28.0 + float(rng.normal(0.0, 0.8))
                    s["displacement_mm"][k] = float(s["displacement_mm"][n - 6])
            cases.append({"window_idx": w_idx, "mode": mode, "is_fault": is_fault, "series": s})

    y_true = [bool(c["is_fault"]) for c in cases]
    clean_idx = [i for i, c in enumerate(cases) if not c["is_fault"]]

    detectors = {
        "Global MAD Baseline": _global_mad_channels,
        "Rolling-Window MAD": _rolling_mad_channels,
        "Isolation Forest (Unsupervised)": lambda s: bool(
            iforest.predict(_extract_gradenbach_iforest_features(s).reshape(1, -1))[0] == -1
        ),
    }

    rows: List[Dict[str, Any]] = []
    for name, fn in detectors.items():
        preds = [bool(fn(c["series"])) for c in cases]
        m = _binary_metrics(y_true, preds)
        clean_fp = sum(1 for i in clean_idx if preds[i]) / max(1, len(clean_idx))
        rows.append({"detector": name, **m, "clean_real_false_fault_rate": round(clean_fp, 4)})

    talus_preds: List[bool] = []
    per_mode: Dict[str, List[float]] = {m: [] for m in fault_modes}
    for c in cases:
        res = evaluate_sensor_network(c["series"])
        flagged = (res["network_status"] != "TRUSTED") or (float(res["overall_reliability"]) < 0.85) or bool(res["detected_issues"])
        talus_preds.append(flagged)
        per_mode[c["mode"]].append(float(res["overall_reliability"]))

    talus_m = _binary_metrics(y_true, talus_preds)
    talus_clean_fp = sum(1 for i in clean_idx if talus_preds[i]) / max(1, len(clean_idx))
    rows.append({
        "detector": "TALUS 3.0 Sensor Trust Engine",
        **talus_m,
        "clean_real_false_fault_rate": round(talus_clean_fp, 4),
    })

    return {
        "train_clean_windows": len(train_clean),
        "eval_windows_count": len(eval_windows),
        "total_cases": len(cases),
        "detector_comparison": rows,
        "talus3_mean_reliability_by_mode": {
            m: round(float(np.mean(vals)), 4) for m, vals in per_mode.items()
        },
    }


def main() -> None:
    ext, bw8, bw15 = _load_aligned_gradenbach()
    audit = run_real_field_anomaly_audit(ext, bw8)
    windows = build_real_clean_windows(ext, bw8, bw15)
    benchmark = run_real_baseline_fault_benchmark(windows)

    output = {
        "dataset_doi": "10.5281/zenodo.21033260",
        "license": "CC-BY-4.0",
        "dataset_role": "Real-world alpine landslide borehole + extensometer validation (Sensor Trust & Hydro-Kinematic Consistency)",
        "unvalidated_gaps": [
            "Open-pit mine 4-class TARP risk labels and Factor of Safety classification remain unvalidated on external mine ground truth.",
            "Dynamic blasting vibration (recent_blasting / blast_intensity) does not exist in natural alpine Gradenbach telemetry.",
        ],
        "part_a_real_anomaly_audit": audit,
        "part_b_real_baseline_fault_injection": benchmark,
    }
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(output, indent=2), encoding="utf-8")
    print(json.dumps(output, indent=2))


if __name__ == "__main__":
    main()
