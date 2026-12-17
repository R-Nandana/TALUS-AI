"""Controlled benchmark comparing sensor fault-detection approaches.

Compares:
  1. Global Robust MAD (existing baseline in backend/research.py)
  2. Rolling-Window MAD z-score
  3. Unsupervised Isolation Forest (multivariate rolling features)
  4. TALUS 3.0 Sensor Trust Engine (Kalman innovations + CUSUM + cross-sensor physics coherence)

Evaluates both fault-detection accuracy (precision, recall, F1) and false-fault
rate on genuine coherent environmental transitions (storms & creep acceleration).
"""
from __future__ import annotations

import json
from pathlib import Path
import sys
from typing import Any, Dict, List

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.sensor_trust import evaluate_sensor_network

RESULTS_JSON = ROOT / "results" / "sensor_trust_benchmark.json"
RESULTS_CSV = ROOT / "results" / "sensor_trust_benchmark.csv"


def _make_base_series(n: int = 36, seed: int = 0) -> Dict[str, np.ndarray]:
    rng = np.random.default_rng(seed)
    rain = np.clip(rng.normal(2.5, 0.7, n), 0.0, None)
    gw = 10.0 + rng.normal(0.0, 0.25, n)
    u = 9.81 * gw + 0.85 * rain + rng.normal(0.0, 2.5, n)
    rate = np.clip(2.0 + rng.normal(0.0, 0.2, n), 0.1, None)
    disp = 25.0 + np.cumsum(rate) + rng.normal(0.0, 0.8, n)
    return {
        "rainfall_mm": rain,
        "groundwater_level": gw,
        "pore_pressure_kpa": u,
        "deformation_rate_mm_day": rate,
        "displacement_mm": disp,
    }


def generate_benchmark_cases(n_per_type: int = 12, seed: int = 2026) -> List[Dict[str, Any]]:
    cases: List[Dict[str, Any]] = []
    idx = 0
    for k in range(n_per_type):
        # 1. Normal clean telemetry (negative)
        s = _make_base_series(seed=seed + idx); idx += 1
        cases.append({"scenario": "normal", "is_fault": False, "is_env_event": False, "data": s})

        # 2. Genuine coherent storm & creep surge (negative for fault! environmental change)
        s = _make_base_series(seed=seed + idx); idx += 1
        for t_i, t in enumerate(range(18, 36)):
            ramp = (t_i + 1) / 18.0
            s["rainfall_mm"][t] += 55.0 * ramp
            s["groundwater_level"][t] += 5.0 * ramp
            s["pore_pressure_kpa"][t] += 5.0 * 9.81 * ramp + 55.0 * 0.85 * ramp
            s["deformation_rate_mm_day"][t] += 7.5 * ramp
        s["displacement_mm"] = 25.0 + np.cumsum(s["deformation_rate_mm_day"])
        cases.append({"scenario": "genuine_storm_creep", "is_fault": False, "is_env_event": True, "data": s})

        # 3. Missing / burst dropout (positive)
        s = _make_base_series(seed=seed + idx); idx += 1
        arr = s["pore_pressure_kpa"].astype(object)
        for t in range(22, 29):
            arr[t] = None
        s["pore_pressure_kpa"] = arr
        cases.append({"scenario": "burst_missing", "is_fault": True, "is_env_event": False, "data": s})

        # 4. Sudden abnormal spike (positive)
        s = _make_base_series(seed=seed + idx); idx += 1
        s["pore_pressure_kpa"][26] += 165.0
        cases.append({"scenario": "sudden_spike", "is_fault": True, "is_env_event": False, "data": s})

        # 5. Uncorroborated sensor drift (positive)
        s = _make_base_series(seed=seed + idx); idx += 1
        for t_i, t in enumerate(range(16, 36)):
            s["pore_pressure_kpa"][t] += 3.5 * (t_i + 1)
        cases.append({"scenario": "sensor_drift", "is_fault": True, "is_env_event": False, "data": s})

        # 6. Noise burst (positive)
        s = _make_base_series(seed=seed + idx); idx += 1
        rng = np.random.default_rng(seed + idx + 500)
        for t in range(22, 36):
            s["deformation_rate_mm_day"][t] += float(rng.choice([-1, 1]) * 16.0)
        cases.append({"scenario": "noise_burst", "is_fault": True, "is_env_event": False, "data": s})

        # 7. Stuck sensor (positive)
        s = _make_base_series(seed=seed + idx); idx += 1
        s["pore_pressure_kpa"][24:36] = float(s["pore_pressure_kpa"][23])
        cases.append({"scenario": "stuck_sensor", "is_fault": True, "is_env_event": False, "data": s})

        # 8. Physically implausible reading (positive)
        s = _make_base_series(seed=seed + idx); idx += 1
        s["rainfall_mm"][30] = -25.0
        cases.append({"scenario": "implausible_value", "is_fault": True, "is_env_event": False, "data": s})

        # 9. Cross-sensor kinematic conflict (positive)
        s = _make_base_series(seed=seed + idx); idx += 1
        s["deformation_rate_mm_day"][26:36] = 22.0
        s["displacement_mm"][26:36] = float(s["displacement_mm"][25])
        cases.append({"scenario": "cross_sensor_conflict", "is_fault": True, "is_env_event": False, "data": s})

    return cases


def _global_mad_flags(data: Dict[str, Any]) -> bool:
    for name in ("rainfall_mm", "groundwater_level", "pore_pressure_kpa", "deformation_rate_mm_day"):
        arr = np.array([np.nan if v is None else float(v) for v in data[name]], dtype=float)
        if np.mean(~np.isfinite(arr)) > 0.10:
            return True
        fin = arr[np.isfinite(arr)]
        med = np.median(fin)
        scale = 1.4826 * np.median(np.abs(fin - med))
        if scale > 0 and np.any(np.abs(fin - med) > 4.0 * scale):
            return True
    return False


def _rolling_mad_flags(data: Dict[str, Any], window: int = 10) -> bool:
    for name in ("rainfall_mm", "groundwater_level", "pore_pressure_kpa", "deformation_rate_mm_day"):
        arr = np.array([np.nan if v is None else float(v) for v in data[name]], dtype=float)
        if np.mean(~np.isfinite(arr)) > 0.10:
            return True
        for i in range(window, len(arr)):
            win = arr[i - window:i]
            win = win[np.isfinite(win)]
            if len(win) < 5 or not np.isfinite(arr[i]):
                continue
            med = np.median(win)
            scale = max(0.5, 1.4826 * np.median(np.abs(win - med)))
            if abs(arr[i] - med) > 5.0 * scale:
                return True
    return False


def _extract_iforest_features(data: Dict[str, Any]) -> np.ndarray:
    feats = []
    for name in ("rainfall_mm", "groundwater_level", "pore_pressure_kpa", "deformation_rate_mm_day", "displacement_mm"):
        arr = np.array([np.nan if v is None else float(v) for v in data[name]], dtype=float)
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


def main() -> None:
    cases = generate_benchmark_cases(n_per_type=15, seed=2026)

    # Fit Isolation Forest strictly on normal clean baseline cases (unsupervised one-class)
    normal_train = [_extract_iforest_features(_make_base_series(seed=5000 + i)) for i in range(60)]
    iforest = IsolationForest(contamination=0.05, random_state=42).fit(np.vstack(normal_train))

    detectors = {
        "Global MAD Baseline": lambda c: _global_mad_flags(c["data"]),
        "Rolling-Window MAD": lambda c: _rolling_mad_flags(c["data"]),
        "Isolation Forest (Unsupervised)": lambda c: bool(iforest.predict(_extract_iforest_features(c["data"]).reshape(1, -1))[0] == -1),
        "TALUS 3.0 Sensor Trust Engine": lambda c: (
            len(evaluate_sensor_network({k: list(v) for k, v in c["data"].items()})["detected_issues"]) > 0
        ),
    }

    rows = []
    for det_name, fn in detectors.items():
        y_true = []
        y_pred = []
        env_total = 0
        env_false_alarms = 0
        for case in cases:
            pred = bool(fn(case))
            y_true.append(bool(case["is_fault"]))
            y_pred.append(pred)
            if case["is_env_event"]:
                env_total += 1
                if pred:
                    env_false_alarms += 1
        yt = np.asarray(y_true, dtype=bool)
        yp = np.asarray(y_pred, dtype=bool)
        tp = int(np.sum(yt & yp))
        fp = int(np.sum(~yt & yp))
        fn_cnt = int(np.sum(yt & ~yp))
        tn = int(np.sum(~yt & ~yp))
        prec = tp / max(1, tp + fp)
        rec = tp / max(1, tp + fn_cnt)
        f1 = (2 * prec * rec) / max(1e-9, prec + rec) if (prec + rec) > 0 else 0.0
        rows.append({
            "detector": det_name,
            "accuracy": round((tp + tn) / len(yt), 4),
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1_score": round(f1, 4),
            "env_event_false_fault_rate": round(env_false_alarms / max(1, env_total), 4),
            "tp": tp, "fp": fp, "fn": fn_cnt, "tn": tn,
        })

    # Per-scenario recall and reliability stats for TALUS 3.0 Sensor Trust Engine
    per_scenario: Dict[str, Dict[str, Any]] = {}
    for case in cases:
        sc = case["scenario"]
        res = evaluate_sensor_network({k: list(v) for k, v in case["data"].items()})
        flagged = len(res["detected_issues"]) > 0
        min_sensor_rel = min(res["sensor_reliabilities"].values())
        slot = per_scenario.setdefault(
            sc,
            {"count": 0, "flagged": 0, "mean_reliability": [], "min_sensor_reliability": []},
        )
        slot["count"] += 1
        slot["flagged"] += int(flagged)
        slot["mean_reliability"].append(res["overall_reliability"])
        slot["min_sensor_reliability"].append(min_sensor_rel)

    for sc, slot in per_scenario.items():
        slot["flag_rate"] = round(slot["flagged"] / slot["count"], 4)
        slot["mean_reliability"] = round(float(np.mean(slot["mean_reliability"])), 4)
        slot["mean_min_sensor_reliability"] = round(float(np.mean(slot["min_sensor_reliability"])), 4)
        del slot["min_sensor_reliability"]

    summary = {
        "experiment": "Phase 2 Sensor Fault Detection Benchmark (Synthetic Fault Injection)",
        "total_cases": len(cases),
        "detector_comparison": rows,
        "talus_3_per_scenario": per_scenario,
    }
    RESULTS_JSON.parent.mkdir(parents=True, exist_ok=True)
    RESULTS_JSON.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    pd.DataFrame(rows).to_csv(RESULTS_CSV, index=False)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
