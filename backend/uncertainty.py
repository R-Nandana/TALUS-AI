"""TALUS 3.0 — Uncertainty Quantification, Calibration & Abstention Module.

Implements:
  - Multiclass Brier Score and Expected Calibration Error (ECE)
  - Split-conformal prediction sets with marginal coverage guarantees
  - Bootstrap ensemble epistemic (model) vs. aleatoric (data) uncertainty
  - Monte Carlo sensor-reliability propagation through physics FoS + ML
  - Confidence- and reliability-aware abstention mechanism
"""
from __future__ import annotations

import math
from typing import Any, Callable, Dict, List, Mapping, Optional, Sequence, Tuple

import numpy as np


CLASS_LABELS = ("Low", "Moderate", "High", "Critical")


def multiclass_brier_score(y_true: Sequence[int], y_probs: Sequence[Sequence[float]]) -> float:
    """Mean per-sample squared probability error across K classes (lower is better)."""
    y = np.asarray(y_true, dtype=int)
    p = np.asarray(y_probs, dtype=float)
    if p.ndim != 2 or len(y) != len(p) or len(y) == 0:
        raise ValueError("y_true and y_probs must align and be non-empty.")
    one_hot = np.zeros_like(p)
    one_hot[np.arange(len(y)), y] = 1.0
    return float(np.mean(np.sum((p - one_hot) ** 2, axis=1)))


def expected_calibration_error(
    y_true: Sequence[int],
    y_probs: Sequence[Sequence[float]],
    *,
    n_bins: int = 10,
) -> float:
    """Compute top-label Expected Calibration Error (ECE) over equal-width bins."""
    y = np.asarray(y_true, dtype=int)
    p = np.asarray(y_probs, dtype=float)
    if p.ndim != 2 or len(y) != len(p) or len(y) == 0:
        raise ValueError("y_true and y_probs must align and be non-empty.")
    confidences = np.max(p, axis=1)
    predictions = np.argmax(p, axis=1)
    accuracies = (predictions == y).astype(float)

    bins = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    n = len(y)
    for b in range(n_bins):
        lo, hi = bins[b], bins[b + 1]
        if b == 0:
            mask = (confidences >= lo) & (confidences <= hi)
        else:
            mask = (confidences > lo) & (confidences <= hi)
        count = int(np.sum(mask))
        if count > 0:
            bin_acc = float(np.mean(accuracies[mask]))
            bin_conf = float(np.mean(confidences[mask]))
            ece += (count / n) * abs(bin_acc - bin_conf)
    return float(ece)


def fit_split_conformal_quantile(
    cal_probs: Sequence[Sequence[float]],
    cal_labels: Sequence[int],
    *,
    alpha: float = 0.10,
) -> float:
    """Compute split-conformal nonconformity quantile q_hat for 1 - p_true scores."""
    p = np.asarray(cal_probs, dtype=float)
    y = np.asarray(cal_labels, dtype=int)
    if p.ndim != 2 or len(y) != len(p) or len(y) == 0:
        raise ValueError("Calibration probabilities and labels must align and be non-empty.")
    if not 0.0 < alpha < 1.0:
        raise ValueError("alpha must lie in (0, 1).")
    scores = 1.0 - p[np.arange(len(y)), y]
    n = len(scores)
    rank = min(n, max(1, math.ceil((n + 1) * (1.0 - alpha))))
    return float(np.sort(scores)[rank - 1])


def conformal_predict_sets_from_quantile(
    probs: Sequence[Sequence[float]],
    quantile: float,
    *,
    class_labels: Sequence[str] = CLASS_LABELS,
) -> List[List[str]]:
    """Build conformal prediction label sets {k : 1 - p_k <= q_hat}."""
    p = np.asarray(probs, dtype=float)
    if p.ndim == 1:
        p = p.reshape(1, -1)
    sets: List[List[str]] = []
    for row in p:
        chosen = [str(class_labels[k]) for k, pk in enumerate(row) if (1.0 - float(pk)) <= quantile]
        sets.append(chosen)
    return sets


def normalized_entropy(probs: Sequence[float]) -> float:
    """Shannon entropy normalized to [0, 1] by ln(K)."""
    p = np.clip(np.asarray(probs, dtype=float), 1e-12, 1.0)
    p = p / np.sum(p)
    k = len(p)
    if k <= 1:
        return 0.0
    return float(-np.sum(p * np.log(p)) / math.log(k))


# Nominal sensor noise floors & degraded-sensor uncertainty spreads (physical units)
SENSOR_SPREAD_PARAMS: Dict[str, Tuple[float, float, float, float]] = {
    # feature: (base_std, fault_std, phys_min, phys_max)
    "rainfall_mm": (1.0, 35.0, 0.0, 500.0),
    "groundwater_level": (0.3, 8.0, 0.0, 100.0),
    "pore_pressure_kpa": (3.5, 65.0, 0.0, 600.0),
    "deformation_rate_mm_day": (0.3, 10.0, 0.0, 150.0),
    "displacement_mm": (1.5, 45.0, 0.0, 2000.0),
    "blast_intensity": (0.2, 3.0, 0.0, 10.0),
    "equipment_load": (2.0, 25.0, 0.0, 300.0),
    "slope_height_m": (0.5, 10.0, 1.0, 300.0),
    "slope_angle_deg": (0.2, 5.0, 5.0, 85.0),
    "cohesion_kpa": (1.0, 15.0, 0.0, 500.0),
    "friction_angle_deg": (0.3, 4.0, 1.0, 75.0),
    "unit_weight_kn_m3": (0.2, 2.0, 10.0, 40.0),
}


def propagate_sensor_uncertainty_mc(
    cleaned_features: Mapping[str, float],
    sensor_reliabilities: Mapping[str, float],
    predict_proba_fn: Callable[[List[Dict[str, float]]], np.ndarray],
    fos_fn: Callable[[Dict[str, float]], float],
    *,
    n_samples: int = 64,
    seed: int = 42,
) -> Dict[str, Any]:
    """Propagate per-sensor reliability uncertainty through physics FoS and ML classifier.

    For each MC draw m:
      x_s^(m) ~ Normal(cleaned_x_s, sigma_s(r_s)^2) clipped to physical bounds,
      FoS^(m) = fos_fn(x^(m)),
      p^(m)   = classifier(x^(m), FoS^(m)).

    Returns mean MC probability vector (a valid probability distribution summing to 1),
    FoS uncertainty interval, and normalized sensor-induced epistemic spread.
    """
    rng = np.random.default_rng(seed)
    draws: List[Dict[str, float]] = []
    fos_draws: List[float] = []

    for _ in range(n_samples):
        sample = dict(cleaned_features)
        for feat, (base_std, fault_std, lo, hi) in SENSOR_SPREAD_PARAMS.items():
            if feat in sample:
                rel = float(np.clip(sensor_reliabilities.get(feat, 1.0), 0.0, 1.0))
                # Reliability-modulated standard deviation: smooth monotonic rise as reliability drops
                sigma = base_std + fault_std * ((1.0 - rel) ** 1.35)
                val = float(sample[feat]) + float(rng.normal(0.0, sigma))
                sample[feat] = float(np.clip(val, lo, hi))
        if int(round(sample.get("recent_blasting", 0))) == 0:
            sample["blast_intensity"] = 0.0
        fos_val = float(fos_fn(sample))
        sample["factor_of_safety"] = fos_val
        fos_draws.append(fos_val)
        draws.append(sample)

    prob_matrix = np.asarray(predict_proba_fn(draws), dtype=float)
    prob_matrix = np.clip(prob_matrix, 1e-12, 1.0)
    prob_matrix = prob_matrix / np.sum(prob_matrix, axis=1, keepdims=True)

    mean_probs = np.mean(prob_matrix, axis=0)
    mean_probs = mean_probs / np.sum(mean_probs)

    # Jensen-Shannon divergence across MC sensor perturbations: H(mean_p) - mean(H(p_m))
    k = prob_matrix.shape[1]
    h_mean = normalized_entropy(mean_probs)
    mean_h = float(np.mean([normalized_entropy(row) for row in prob_matrix]))
    js_sensor = max(0.0, h_mean - mean_h)

    # Probability standard deviation on the top predicted class
    top_idx = int(np.argmax(mean_probs))
    top_class_std = float(np.std(prob_matrix[:, top_idx]))

    fos_arr = np.asarray(fos_draws, dtype=float)
    return {
        "mc_probabilities": mean_probs.tolist(),
        "mc_top_class_std": round(top_class_std, 4),
        "mc_js_divergence": round(js_sensor, 4),
        "fos_mean": round(float(np.mean(fos_arr)), 3),
        "fos_std": round(float(np.std(fos_arr)), 3),
        "fos_ci_90": [
            round(float(np.percentile(fos_arr, 5)), 3),
            round(float(np.percentile(fos_arr, 95)), 3),
        ],
        "p_fos_below_1": round(float(np.mean(fos_arr < 1.0)), 4),
    }


def decompose_prediction_uncertainty(
    ensemble_probs: Sequence[Sequence[float]],
    mc_sensor_result: Mapping[str, Any],
    overall_reliability: float,
    min_critical_reliability: float,
    conformal_quantile: float,
    *,
    class_labels: Sequence[str] = CLASS_LABELS,
    reliability_threshold: float = 0.55,
    critical_sensor_floor: float = 0.35,
    confidence_threshold: float = 0.50,
    max_uncertainty_threshold: float = 0.62,
) -> Dict[str, Any]:
    """Decompose total uncertainty into Model, Data, and Sensor Reliability components
    and execute the confidence-aware abstention decision gate.
    """
    ens = np.asarray(ensemble_probs, dtype=float)
    if ens.ndim == 1:
        ens = ens.reshape(1, -1)
    ens = np.clip(ens, 1e-12, 1.0)
    ens = ens / np.sum(ens, axis=1, keepdims=True)

    ens_mean = np.mean(ens, axis=0)
    ens_mean = ens_mean / np.sum(ens_mean)

    # 1. Data (Aleatoric) Uncertainty: average predictive entropy across ensemble members
    data_uncertainty = float(np.mean([normalized_entropy(row) for row in ens]))

    # 2. Model (Epistemic) Uncertainty: Jensen-Shannon disagreement across bootstrap models
    h_ens = normalized_entropy(ens_mean)
    model_uncertainty = float(np.clip(max(0.0, h_ens - data_uncertainty) * 2.5, 0.0, 1.0))

    # 3. Sensor Reliability Uncertainty: combines MC propagation spread + unreliability deficit
    mc_js = float(mc_sensor_result.get("mc_js_divergence", 0.0))
    mc_std = float(mc_sensor_result.get("mc_top_class_std", 0.0))
    unrel_deficit = float(np.clip(1.0 - overall_reliability, 0.0, 1.0))
    crit_deficit = float(np.clip(1.0 - min_critical_reliability, 0.0, 1.0))
    sensor_uncertainty = float(
        np.clip(0.45 * unrel_deficit + 0.25 * crit_deficit + 0.30 * min(1.0, 2.5 * mc_std + 3.0 * mc_js), 0.0, 1.0)
    )

    # Final predictive probabilities use MC-marginalized distribution blended with ensemble mean
    mc_probs = np.asarray(mc_sensor_result.get("mc_probabilities", ens_mean), dtype=float)
    mc_probs = mc_probs / np.sum(mc_probs)
    final_probs = 0.70 * mc_probs + 0.30 * ens_mean
    final_probs = final_probs / np.sum(final_probs)

    max_prob = float(np.max(final_probs))
    pred_idx = int(np.argmax(final_probs))
    conformal_set = conformal_predict_sets_from_quantile(
        final_probs, conformal_quantile, class_labels=class_labels
    )[0]

    total_uncertainty = float(
        np.clip(0.40 * sensor_uncertainty + 0.35 * data_uncertainty + 0.25 * model_uncertainty, 0.0, 1.0)
    )

    # Abstention Gate: never force a confident risk class when evidence is inadequate
    abstention_reasons: List[str] = []
    if overall_reliability < reliability_threshold:
        abstention_reasons.append(
            f"Overall sensor reliability ({overall_reliability:.0%}) is below minimum threshold ({reliability_threshold:.0%})"
        )
    if min_critical_reliability < critical_sensor_floor:
        abstention_reasons.append(
            f"A critical hazard sensor has degraded below safe floor ({min_critical_reliability:.0%} < {critical_sensor_floor:.0%})"
        )
    if max_prob < confidence_threshold:
        abstention_reasons.append(
            f"Maximum class probability ({max_prob:.0%}) is below confidence threshold ({confidence_threshold:.0%})"
        )
    if total_uncertainty > max_uncertainty_threshold:
        abstention_reasons.append(
            f"Combined predictive uncertainty ({total_uncertainty:.2f}) exceeds safety gate ({max_uncertainty_threshold:.2f})"
        )
    if len(conformal_set) == 0 or len(conformal_set) >= 3:
        abstention_reasons.append(
            f"Conformal prediction set is ambiguous/unusual (set size={len(conformal_set)}: {conformal_set})"
        )

    abstained = len(abstention_reasons) > 0
    sufficiently_reliable = not abstained

    if abstained:
        confidence_level = "LOW"
    elif total_uncertainty <= 0.30 and max_prob >= 0.72 and overall_reliability >= 0.80:
        confidence_level = "HIGH"
    else:
        confidence_level = "MODERATE"

    return {
        "final_probabilities": {str(class_labels[i]): round(float(final_probs[i]), 6) for i in range(len(class_labels))},
        "candidate_risk_category": str(class_labels[pred_idx]),
        "candidate_probability": round(max_prob, 4),
        "predicted_risk_category": "ABSTAIN" if abstained else str(class_labels[pred_idx]),
        "abstained": abstained,
        "prediction_sufficiently_reliable": sufficiently_reliable,
        "prediction_confidence_level": confidence_level,
        "abstention_reasons": abstention_reasons,
        "uncertainty": {
            "model_uncertainty": round(model_uncertainty, 4),
            "data_uncertainty": round(data_uncertainty, 4),
            "sensor_reliability_uncertainty": round(sensor_uncertainty, 4),
            "total_uncertainty": round(total_uncertainty, 4),
            "conformal_prediction_set": conformal_set,
            "conformal_alpha": 0.10,
            "conformal_quantile": round(float(conformal_quantile), 4),
            "fos_mean": mc_sensor_result.get("fos_mean"),
            "fos_std": mc_sensor_result.get("fos_std"),
            "fos_ci_90": mc_sensor_result.get("fos_ci_90"),
            "p_fos_below_1": mc_sensor_result.get("p_fos_below_1"),
        },
    }
