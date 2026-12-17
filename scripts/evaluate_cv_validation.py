"""Phase 9 — Computer Vision Audit & Geological Hazard Screening Benchmark.

Evaluates:
  Part A: Material Classifier (256 train / 64 held-out test procedural textures):
          Quantifies the impact of fixing train-vs-serve feature extraction mismatch
          (8-level vs 32-level GLCM, gradient vs Sobel/Laplacian) and removing
          train/test leakage.
  Part B: Structural Hazard Screening (80 controlled procedural images: intact textured
          rock, linear tension crack, rockfall debris blocks, wet weathering zone):
          Compares Legacy YOLO Naive Edge Heuristic (edges > 90) vs. TALUS 3.0
          Morphological Geological Surface Screener.

Strict Honesty Notice:
  Both datasets evaluate synthetic/procedural imagery, NOT real open-pit highwall
  field photographs. Real mine-site visual hazard detection precision/recall remains
  unvalidated without annotated site photography.
"""
from __future__ import annotations

import io
import json
import sys
from pathlib import Path
from typing import Any, Dict, List

import numpy as np
import pandas as pd
from PIL import Image
from scipy import ndimage as ndi
from sklearn.metrics import accuracy_score, f1_score, precision_score, recall_score

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from backend.advanced import classify_material, train_material_classifier  # noqa: E402
from backend.geological_cv import MATERIAL_FEATURES, screen_geological_hazards  # noqa: E402

OUT_JSON = ROOT / "results" / "cv_validation_benchmark.json"


def _legacy_mismatched_features(raw: bytes) -> Dict[str, float]:
    """Reproduces the pre-Phase-9 broken live extractor from backend/advanced.py."""
    from skimage.feature import graycomatrix, graycoprops

    im = Image.open(io.BytesIO(raw)).convert("RGB").resize((128, 128))
    rgb = np.asarray(im, dtype=np.float32) / 255.0
    gray = np.asarray(im.convert("L"), dtype=np.float32) / 255.0
    gray8 = np.array(im.convert("L"), dtype=np.uint8, copy=True)
    gray_levels = (gray8 // 32).astype(np.uint8)
    glcm = graycomatrix(gray_levels, distances=[1], angles=[0], levels=8, symmetric=True, normed=True)
    gx, gy = np.gradient(gray)
    hsv = np.asarray(im.convert("HSV"), dtype=np.float32) / 255.0
    hist, _ = np.histogram(gray, bins=256, range=(0, 1), density=False)
    hist = hist.astype(float) / max(1, hist.sum())
    hist = hist[hist > 0]
    return {
        "mean_r": float(rgb[:, :, 0].mean()),
        "mean_g": float(rgb[:, :, 1].mean()),
        "mean_b": float(rgb[:, :, 2].mean()),
        "brightness": float(gray.mean()),
        "contrast": float(gray.std()),
        "saturation": float(hsv[:, :, 1].mean()),
        "hue": float(hsv[:, :, 0].mean()),
        "entropy": float(-(hist * np.log2(hist + 1e-12)).sum()),
        "edge_density": float(np.mean(np.sqrt(gx * gx + gy * gy) > 0.08)),
        "sharpness": float(np.var(gx) + np.var(gy)),
        "glcm_contrast": float(graycoprops(glcm, "contrast")[0, 0]),
        "glcm_homogeneity": float(graycoprops(glcm, "homogeneity")[0, 0]),
        "glcm_energy": float(graycoprops(glcm, "energy")[0, 0]),
        "glcm_correlation": float(graycoprops(glcm, "correlation")[0, 0]),
    }


def evaluate_material_pipeline_fix() -> Dict[str, Any]:
    """Compare old mismatched byte serving vs fixed canonical serving on held-out test images."""
    pack = train_material_classifier(force_retrain=True)
    model = pack["model"]
    features = pack["features"]

    split_df = pd.read_csv(ROOT / "data" / "processed" / "image_split.csv")
    test_df = split_df[split_df["split"] == "test"].reset_index(drop=True)

    y_true: List[str] = []
    legacy_preds: List[str] = []
    fixed_preds: List[str] = []

    for row in test_df.itertuples(index=False):
        img_path = ROOT / "data" / "raw" / row.filepath
        raw = img_path.read_bytes()
        y_true.append(str(row.material))

        # Old broken live extractor fed to classifier
        old_feat = _legacy_mismatched_features(raw)
        X_old = pd.DataFrame([[old_feat[c] for c in features]], columns=features)
        legacy_preds.append(str(model.classes_[int(np.argmax(model.predict_proba(X_old)[0]))]))

        # Fixed live extractor via classify_material
        res_fixed = classify_material(raw)
        fixed_preds.append(str(res_fixed["predicted_material"]))

    return {
        "dataset_type": "SYNTHETIC_PROCEDURAL_TEXTURES",
        "train_rows": int(pack["train_rows"]),
        "heldout_test_rows": int(len(test_df)),
        "legacy_mismatched_serving": {
            "accuracy": round(float(accuracy_score(y_true, legacy_preds)), 4),
            "macro_f1": round(float(f1_score(y_true, legacy_preds, average="macro", zero_division=0)), 4),
        },
        "talus3_canonical_leak_free_serving": {
            "accuracy": round(float(accuracy_score(y_true, fixed_preds)), 4),
            "macro_f1": round(float(f1_score(y_true, fixed_preds, average="macro", zero_division=0)), 4),
        },
    }


def _make_structural_test_image(kind: str, seed: int, size: int = 160) -> Image.Image:
    """Create a labelled procedural bench-face image for crack/rockfall/deterioration screening tests."""
    rng = np.random.default_rng(seed)
    base_noise = ndi.gaussian_filter(rng.standard_normal((size, size)), 2.2)
    base_noise = (base_noise - base_noise.min()) / max(1e-6, base_noise.max() - base_noise.min())
    # Warm greyish-brown rock face background (gentle natural grain, no cracks)
    img = np.stack([
        0.52 + 0.14 * base_noise,
        0.48 + 0.13 * base_noise,
        0.43 + 0.12 * base_noise,
    ], axis=-1)

    if kind == "intact_rock":
        # Add mild fine grain speckle/texture gradient so edge detector isn't trivial zero
        img += rng.normal(0.0, 0.025, img.shape)
    elif kind == "linear_crack":
        yy, xx = np.mgrid[0:size, 0:size]
        x0 = rng.uniform(30, size - 40)
        slope = rng.uniform(-0.35, 0.35)
        wiggle = 3.0 * np.sin(yy / 18.0 + rng.uniform(0, 3.14))
        dist = np.abs(xx - (x0 + slope * (yy - size / 2) + wiggle))
        crack = np.exp(-(dist ** 2) / (2.0 * 1.3 ** 2))
        mask_y = (yy >= 15) & (yy <= size - 15)
        crack = crack * mask_y
        img *= (1.0 - 0.78 * crack)[..., None]
    elif kind == "rockfall_debris":
        # Cluster of 14 dark-bounded angular fragments in lower/middle half
        yy, xx = np.mgrid[0:size, 0:size]
        for _ in range(14):
            cy = rng.uniform(size * 0.35, size - 14)
            cx = rng.uniform(14, size - 14)
            ry = rng.uniform(5.0, 9.5)
            rx = rng.uniform(5.0, 10.0)
            block = (((yy - cy) / ry) ** 2 + ((xx - cx) / rx) ** 2) <= 1.0
            rim = ((((yy - cy) / (ry + 1.8)) ** 2 + ((xx - cx) / (rx + 1.8)) ** 2) <= 1.0) & (~block)
            img[block] = rng.uniform(0.42, 0.62, 3)
            img[rim] *= 0.25
    elif kind == "wet_weathering":
        yy, xx = np.mgrid[0:size, 0:size]
        cy, cx = rng.uniform(45, size - 45, 2)
        blob = np.exp(-(((yy - cy) ** 2 + (xx - cx) ** 2) / (2.0 * 32.0 ** 2)))
        stain = blob > 0.35
        # Dark, moist, slightly higher-saturation zone + fine rough weathering speckles
        img[stain] *= np.array([0.45, 0.42, 0.35])
        rough = ndi.gaussian_filter(rng.standard_normal((size, size)), 0.8)
        img += 0.045 * np.abs(rough)[..., None]

    return Image.fromarray((np.clip(img, 0.0, 1.0) * 255).astype(np.uint8), mode="RGB")


def _legacy_naive_crack_flag(img: Image.Image) -> bool:
    """Exact reproduction of pre-Phase-9 edges > 90 naive crack detector in yolo_detector.py."""
    arr = np.array(img.convert("L"), dtype=np.float32)
    edges = np.abs(np.diff(arr, axis=0)[:, :-1]) + np.abs(np.diff(arr, axis=1)[:-1, :])
    return int(np.sum(edges > 90)) > 40


def evaluate_hazard_screening_benchmark(n_per_kind: int = 20, seed: int = 2026) -> Dict[str, Any]:
    """Compare legacy naive edge-threshold crack check vs morphological geological screening."""
    kinds = ["intact_rock", "linear_crack", "rockfall_debris", "wet_weathering"]
    rows: List[Dict[str, Any]] = []

    for k_idx, kind in enumerate(kinds):
        for i in range(n_per_kind):
            im = _make_structural_test_image(kind, seed=seed + k_idx * 100 + i)
            legacy_crack = _legacy_naive_crack_flag(im)
            res = screen_geological_hazards(im)
            rows.append({
                "kind": kind,
                "is_crack": kind == "linear_crack",
                "is_any_anomaly": kind != "intact_rock",
                "legacy_pred_crack": legacy_crack,
                "talus3_pred_crack": res["visible_crack_score"] >= 0.42,
                "talus3_pred_anomaly": res["screen_status"] != "NOMINAL_SURFACE_TEXTURE",
                "crack_score": res["visible_crack_score"],
                "rockfall_score": res["rockfall_indicator_score"],
                "deterioration_score": res["surface_deterioration_score"],
            })

    df = pd.DataFrame(rows)
    y_crack = df["is_crack"].to_numpy()
    p_leg = df["legacy_pred_crack"].to_numpy()
    p_tal = df["talus3_pred_crack"].to_numpy()

    intact_df = df[df["kind"] == "intact_rock"]
    return {
        "dataset_type": "SYNTHETIC_PROCEDURAL_STRUCTURAL_IMAGES",
        "total_images": int(len(df)),
        "crack_detection_comparison": {
            "legacy_naive_edge_threshold": {
                "precision": round(float(precision_score(y_crack, p_leg, zero_division=0)), 4),
                "recall": round(float(recall_score(y_crack, p_leg, zero_division=0)), 4),
                "f1_score": round(float(f1_score(y_crack, p_leg, zero_division=0)), 4),
                "false_positive_on_intact_rock": round(float(intact_df["legacy_pred_crack"].mean()), 4),
            },
            "talus3_morphological_screener": {
                "precision": round(float(precision_score(y_crack, p_tal, zero_division=0)), 4),
                "recall": round(float(recall_score(y_crack, p_tal, zero_division=0)), 4),
                "f1_score": round(float(f1_score(y_crack, p_tal, zero_division=0)), 4),
                "false_positive_on_intact_rock": round(float(intact_df["talus3_pred_crack"].mean()), 4),
            },
        },
        "talus3_mean_scores_by_category": {
            k: {
                "mean_crack_score": round(float(sub["crack_score"].mean()), 4),
                "mean_rockfall_score": round(float(sub["rockfall_score"].mean()), 4),
                "mean_deterioration_score": round(float(sub["deterioration_score"].mean()), 4),
                "anomaly_flag_rate": round(float(sub["talus3_pred_anomaly"].mean()), 4),
            }
            for k, sub in df.groupby("kind")
        },
    }


def main() -> None:
    part_a = evaluate_material_pipeline_fix()
    part_b = evaluate_hazard_screening_benchmark()
    summary = {
        "phase": "Phase 9 Computer Vision Validation & Leakage Audit",
        "part_a_material_classifier_audit": part_a,
        "part_b_structural_hazard_screening": part_b,
        "public_dataset_audit_summary": {
            "checked_datasets": [
                "Landslide4Sense (Zenodo 10463239, CC-BY-4.0): 3GB Sentinel-2 satellite tiles; regional landslide scars, incompatible with close-range pit bench cracks.",
                "CAS Landslide Dataset (Zenodo 10294997, CC-BY-NC-4.0): regional Planet/UAV satellite imagery; non-commercial license and regional scale mismatch.",
                "Bridge Crack Dataset (Zenodo 17905739, CC-BY-4.0): civil bridge concrete surfaces, not lithological mine benches.",
            ],
            "unvalidated_claim": "Real-world open-pit highwall crack, rockfall, and rock-mass field photography accuracy remains unvalidated.",
        },
    }
    OUT_JSON.parent.mkdir(parents=True, exist_ok=True)
    OUT_JSON.write_text(json.dumps(summary, indent=2), encoding="utf-8")
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
