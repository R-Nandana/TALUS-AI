"""TALUS 3.0 — Geotechnical Computer Vision & Surface Hazard Screening Module.

Separates:
  1. Canonical Color + GLCM Texture Feature Extraction (shared 1:1 between
     scripts/preprocessing.py and live backend inference to eliminate train-serve skew).
  2. Morphological Structural Screening for:
       - Visible linear slope cracks / tension fractures
       - Rockfall / loose angular debris clusters
       - Surface deterioration (weathering roughness + seepage darkening)
  3. Honest Capability Disclosure: clearly states that heuristic surface screening
     and synthetic-texture material classification do NOT establish real open-pit
     mine hazard detection precision/recall without site-annotated field photos.
"""
from __future__ import annotations

import io
import math
from typing import Any, Dict, List, Tuple

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
from skimage.feature import graycomatrix, graycoprops
from skimage.measure import shannon_entropy


MATERIAL_FEATURES: Tuple[str, ...] = (
    "mean_r",
    "mean_g",
    "mean_b",
    "brightness",
    "contrast",
    "saturation",
    "hue",
    "entropy",
    "edge_density",
    "sharpness",
    "glcm_contrast",
    "glcm_homogeneity",
    "glcm_energy",
    "glcm_correlation",
)


def average_hash(gray_u8: np.ndarray, size: int = 8) -> str:
    """Perceptual average hash used for duplicate/near-duplicate image filtering."""
    small = np.asarray(Image.fromarray(gray_u8).resize((size, size)), dtype=float)
    return "".join("1" if v else "0" for v in (small > small.mean()).ravel())


def extract_image_texture_features_from_pil(im: Image.Image) -> Dict[str, Any]:
    """Canonical color + 32-level multi-angle GLCM + Sobel/Laplacian texture features.

    Used identically during dataset preprocessing and serving inference.
    """
    orig_size = im.size
    im_rgb = im.convert("RGB").resize((128, 128))
    rgb = np.asarray(im_rgb, dtype=float) / 255.0
    gray_u8 = np.asarray(im_rgb.convert("L"), dtype=np.uint8)
    hsv = np.asarray(im_rgb.convert("HSV"), dtype=float) / 255.0

    # 32-level multi-distance, multi-orientation GLCM (exact preprocessing specification)
    q = (gray_u8 // 8).astype(np.uint8)
    glcm = graycomatrix(
        q,
        distances=[1, 3],
        angles=[0, np.pi / 4, np.pi / 2, 3 * np.pi / 4],
        levels=32,
        symmetric=True,
        normed=True,
    )
    gray_f = gray_u8.astype(float) / 255.0
    gx = ndi.sobel(gray_f, axis=0)
    gy = ndi.sobel(gray_f, axis=1)
    edge = np.hypot(gx, gy)

    return {
        "orig_width": int(orig_size[0]),
        "orig_height": int(orig_size[1]),
        "mean_r": float(rgb[..., 0].mean()),
        "mean_g": float(rgb[..., 1].mean()),
        "mean_b": float(rgb[..., 2].mean()),
        "brightness": float(gray_u8.mean() / 255.0),
        "contrast": float(gray_u8.std() / 255.0),
        "saturation": float(hsv[..., 1].mean()),
        "hue": float(hsv[..., 0].mean()),
        "entropy": float(shannon_entropy(gray_u8)),
        "edge_density": float((edge > 0.35).mean()),
        "sharpness": float(ndi.laplace(gray_f).var()),
        "glcm_contrast": float(graycoprops(glcm, "contrast").mean()),
        "glcm_homogeneity": float(graycoprops(glcm, "homogeneity").mean()),
        "glcm_energy": float(graycoprops(glcm, "energy").mean()),
        "glcm_correlation": float(graycoprops(glcm, "correlation").mean()),
        "_hash": average_hash(gray_u8),
        "_rgb_sum": rgb.sum(axis=(0, 1)),
        "_rgb_sqsum": (rgb ** 2).sum(axis=(0, 1)),
    }


def extract_image_texture_features_bytes(raw: bytes) -> Dict[str, float]:
    """Serving wrapper returning only the numeric classifier feature dict."""
    with Image.open(io.BytesIO(raw)) as im:
        im.load()
        feats = extract_image_texture_features_from_pil(im)
    return {k: float(feats[k]) for k in MATERIAL_FEATURES}


def screen_geological_hazards(img: Image.Image) -> Dict[str, Any]:
    """Morphological visual screening for slope cracks, rockfall blocks, and deterioration.

    Replaces simplistic global edge-thresholding (edges > 90) with:
      1. Elongated dark-valley + high-gradient connected-component crack detection.
      2. Multi-scale dark-void / angular block cluster scoring for loose rockfall talus.
      3. Weathering roughness + dark moisture/seepage zone quantification.

    Note: Analytical CV screening heuristic (untrained on mine-site bounding boxes).
    """
    rgb_im = img.convert("RGB")
    w, h = rgb_im.size
    gray = np.asarray(rgb_im.convert("L"), dtype=np.float32) / 255.0
    hsv = np.asarray(rgb_im.convert("HSV"), dtype=np.float32) / 255.0
    n_pix = max(1, w * h)

    # 1. Visible Crack Morphology: dark valley relative to local 7px Gaussian background + gradient support
    local_bg = ndi.gaussian_filter(gray, sigma=7.0)
    dark_valley = (local_bg - gray) > 0.13
    gx = ndi.sobel(gray, axis=0)
    gy = ndi.sobel(gray, axis=1)
    grad_mag = np.hypot(gx, gy)
    crack_seed = dark_valley & (grad_mag > 0.18)
    # Connect narrow broken fracture segments with 3x3 closing
    crack_mask = ndi.binary_closing(crack_seed, structure=np.ones((3, 3), dtype=bool))
    labeled, n_comp = ndi.label(crack_mask)

    crack_boxes: List[Dict[str, Any]] = []
    crack_area_total = 0
    max_elongation = 0.0
    min_comp_area = max(14, int(0.0008 * n_pix))

    slices = ndi.find_objects(labeled)
    for comp_id, sl in enumerate(slices, start=1):
        if sl is None:
            continue
        ys, xs = sl
        bh = int(ys.stop - ys.start)
        bw = int(xs.stop - xs.start)
        sub = labeled[ys, xs] == comp_id
        area = int(np.sum(sub))
        if area < min_comp_area:
            continue
        diag = math.hypot(bw, bh)
        # Slenderness + 2D principal-axis anisotropy (separates true linear cracks from circular boulder rims)
        slenderness = (diag * diag) / max(1.0, float(area))
        py, px = np.nonzero(sub)
        if len(py) >= 6:
            cov = np.cov(np.vstack([px.astype(float), py.astype(float)]))
            eigvals = np.linalg.eigvalsh(cov)
            anisotropy = float(eigvals[-1] / max(1e-3, eigvals[0]))
        else:
            anisotropy = 1.0
        if slenderness >= 9.0 and anisotropy >= 4.5:
            crack_area_total += area
            max_elongation = max(max_elongation, slenderness)
            conf = float(np.clip(0.45 + 0.03 * min(slenderness, 15.0), 0.45, 0.92))
            crack_boxes.append({
                "label": "Potential Tension Crack / Fracture",
                "hazard_type": "Structural Discontinuity (Morphological Screen)",
                "confidence": round(conf, 3),
                "box": [float(xs.start), float(ys.start), float(xs.stop), float(ys.stop)],
                "area_px": area,
                "slenderness": round(slenderness, 2),
            })

    crack_boxes.sort(key=lambda b: b["area_px"], reverse=True)
    crack_boxes = crack_boxes[:5]
    crack_fraction = crack_area_total / n_pix
    visible_crack_score = float(np.clip(crack_fraction * 38.0 + (0.25 if crack_boxes else 0.0), 0.0, 1.0))

    # 2. Rockfall / Loose Talus Block Indicator: compact dark-bounded boulder cells (non-slender blocks)
    # Use difference-of-Gaussians void pockets & multi-scale edge roughness
    pocket_bg = ndi.gaussian_filter(gray, sigma=4.5)
    void_edges = ((pocket_bg - gray) > 0.11) & (grad_mag > 0.28)
    lbl_blk, _ = ndi.label(void_edges)
    blk_slices = ndi.find_objects(lbl_blk)
    compact_blocks = 0
    block_xs: List[int] = []
    block_ys: List[int] = []
    for comp_id, sl in enumerate(blk_slices, start=1):
        if sl is None:
            continue
        ys, xs = sl
        bh = int(ys.stop - ys.start)
        bw = int(xs.stop - xs.start)
        sub = lbl_blk[ys, xs] == comp_id
        area = int(np.sum(sub))
        diag = math.hypot(bw, bh)
        slend = (diag * diag) / max(1.0, float(area))
        # Discrete angular fragment outlines: medium size, moderate-to-high compactness (not long linear cracks)
        if 8 <= area <= max(250, int(0.03 * n_pix)) and slend < 9.0:
            compact_blocks += 1
            block_xs.extend([int(xs.start), int(xs.stop)])
            block_ys.extend([int(ys.start), int(ys.stop)])

    block_density = compact_blocks / max(1.0, n_pix / 4096.0)
    rockfall_score = float(np.clip((block_density - 1.5) / 6.0, 0.0, 1.0)) if compact_blocks >= 4 else 0.0
    rockfall_boxes: List[Dict[str, Any]] = []
    if rockfall_score >= 0.45 and block_xs:
        rockfall_boxes.append({
            "label": "Loose Rockfall / Fragmented Debris Indicator",
            "hazard_type": "Rockfall / Talus Zone (Heuristic Screen)",
            "confidence": round(float(np.clip(0.40 + 0.45 * rockfall_score, 0.40, 0.85)), 3),
            "box": [float(min(block_xs)), float(min(block_ys)), float(max(block_xs)), float(max(block_ys))],
        })

    # 3. Surface Deterioration / Weathering & Moisture Seepage
    # High moisture seepage looks dark (< 0.35 brightness) & locally blurred/wet; weathering shows high Laplacian/roughness variance
    moisture_mask = (gray < 0.36) & (hsv[..., 1] > 0.14)
    moisture_fraction = float(np.mean(moisture_mask))
    lap_var = float(ndi.laplace(gray).var())
    high_grad_frac = float(np.mean(grad_mag > 0.30))
    deterioration_score = float(
        np.clip(0.45 * min(1.0, moisture_fraction * 2.2) + 0.35 * min(1.0, high_grad_frac * 2.5) + 0.20 * min(1.0, lap_var * 35.0), 0.0, 1.0)
    )
    seepage_boxes: List[Dict[str, Any]] = []
    if moisture_fraction >= 0.22:
        ys_m, xs_m = np.where(moisture_mask)
        if len(xs_m) >= 30:
            seepage_boxes.append({
                "label": "Moisture / Weathering Deterioration Zone",
                "hazard_type": "Hydro-Weathering Surface Cue (Heuristic Screen)",
                "confidence": round(float(np.clip(0.45 + 0.40 * moisture_fraction, 0.45, 0.85)), 3),
                "box": [float(xs_m.min()), float(ys_m.min()), float(xs_m.max()), float(ys_m.max())],
            })

    hazard_detections = crack_boxes + rockfall_boxes + seepage_boxes
    if crack_boxes and visible_crack_score >= 0.42:
        screen_status = "STRUCTURAL_CRACK_INDICATION"
    elif rockfall_boxes:
        screen_status = "ROCKFALL_DEBRIS_INDICATION"
    elif deterioration_score >= 0.50:
        screen_status = "SURFACE_DETERIORATION_ADVISORY"
    else:
        screen_status = "NOMINAL_SURFACE_TEXTURE"

    return {
        "screen_status": screen_status,
        "visible_crack_score": round(visible_crack_score, 4),
        "rockfall_indicator_score": round(rockfall_score, 4),
        "surface_deterioration_score": round(deterioration_score, 4),
        "metrics": {
            "crack_components_detected": len(crack_boxes),
            "crack_area_fraction": round(crack_fraction, 5),
            "max_crack_slenderness": round(max_elongation, 2),
            "compact_fragment_clusters": compact_blocks,
            "moisture_seepage_fraction": round(moisture_fraction, 4),
            "laplacian_roughness_var": round(lap_var, 5),
        },
        "hazard_detections": hazard_detections,
        "capability_disclosure": (
            "Surface crack, rockfall debris, and weathering cues are analytical morphological heuristics. "
            "They are NOT trained on site-annotated mine bench photography and do not establish field hazard detection accuracy."
        ),
    }
