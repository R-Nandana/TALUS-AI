"""TALUS 3.0 — Object Detection & Geotechnical Visual Surface Screening Module.

Explicitly separates:
  1. General COCO object detection (YOLOv8n: person, truck, car, bus) when enabled.
  2. Morphological geological surface screening (backend/geological_cv.py) for visible
     slope cracks, loose rockfall debris indicators, and moisture/weathering deterioration.

Important Capability Boundary:
  Pretrained COCO YOLOv8n weights DO NOT detect geological slope hazards (tension cracks,
  rockfalls, bedding discontinuities). Do NOT cite COCO detections or analytical texture
  heuristics as validated mine-bench hazard detection accuracy.
"""
from __future__ import annotations

import io
from pathlib import Path
from typing import Any, Dict, List

from PIL import Image, ImageDraw

from backend.geological_cv import screen_geological_hazards

ROOT = Path(__file__).resolve().parents[1]
YOLO_WEIGHTS = ROOT / "yolov8n.pt"

_yolo_model = None


def get_yolo_model():
    global _yolo_model
    if _yolo_model is None:
        import torch
        from ultralytics import YOLO

        torch.set_num_threads(1)
        if YOLO_WEIGHTS.exists():
            _yolo_model = YOLO(str(YOLO_WEIGHTS))
        else:
            _yolo_model = YOLO("yolov8n.pt")
    return _yolo_model


def detect_mine_hazards(image_bytes: bytes, run_yolo: bool = True) -> Dict[str, Any]:
    """Run COCO equipment/worker detection (when enabled) + morphological geological screening."""
    img = Image.open(io.BytesIO(image_bytes)).convert("RGB")
    img.thumbnail((640, 640))

    if run_yolo:
        import torch

        torch.set_num_threads(1)
        model = get_yolo_model()
        results = model(
            img,
            conf=0.25,
            verbose=False,
            imgsz=320,
            device="cpu",
            max_det=50,
        )
        engine = "YOLOv8n+MorphologicalScreen"
    else:
        results = ()
        engine = "texture_screen"

    equipment_boxes: List[Dict[str, Any]] = []
    detected_classes: List[str] = []

    annotated_img = img.copy()
    draw = ImageDraw.Draw(annotated_img)

    box_colors = {
        "person": "#ef4444",
        "truck": "#38bdf8",
        "bus": "#38bdf8",
        "car": "#38bdf8",
    }

    for r in results:
        for box in r.boxes:
            cls_id = int(box.cls[0])
            cls_name = model.names.get(cls_id, f"class_{cls_id}")
            conf = float(box.conf[0])
            xyxy = box.xyxy[0].tolist()

            if cls_name in ["truck", "bus"]:
                label = "Haul Truck"
                hazard_type = "Crest Equipment Load (COCO Object)"
            elif cls_name == "car":
                label = "Utility Vehicle"
                hazard_type = "Bench Traffic (COCO Object)"
            elif cls_name == "person":
                label = "Worker in Pit"
                hazard_type = "Personnel Presence (COCO Object)"
            else:
                label = cls_name.title()
                hazard_type = "General COCO Object"

            detected_classes.append(label)
            color = box_colors.get(cls_name, "#10b981")
            draw.rectangle(xyxy, outline=color, width=3)
            draw.text((xyxy[0] + 4, max(0, xyxy[1] - 14)), f"{label} ({conf*100:.0f}%)", fill=color)

            equipment_boxes.append({
                "label": label,
                "hazard_type": hazard_type,
                "confidence": round(conf, 3),
                "source": "yolov8n_coco",
                "box": [round(coord, 1) for coord in xyxy],
            })

    # Replace naive edges>90 heuristic (hardcoded 0.88) with morphological geological screening
    surface = screen_geological_hazards(img)
    geo_boxes: List[Dict[str, Any]] = []
    for hb in surface["hazard_detections"]:
        b_coords = hb["box"]
        outline_col = "#ff1744" if "Crack" in hb["label"] else ("#f97316" if "Rockfall" in hb["label"] else "#06b6d4")
        draw.rectangle(b_coords, outline=outline_col, width=2)
        draw.text((b_coords[0] + 4, max(0, b_coords[1] + 4)), f"{hb['label']} ({hb['confidence']*100:.0f}%)", fill=outline_col)
        entry = {
            "label": hb["label"],
            "hazard_type": hb["hazard_type"],
            "confidence": hb["confidence"],
            "source": "morphological_surface_screen",
            "box": [round(float(v), 1) for v in b_coords],
        }
        geo_boxes.append(entry)
        detected_classes.append(hb["label"])

    boxes_out = equipment_boxes + geo_boxes

    buf = io.BytesIO()
    annotated_img.save(buf, format="JPEG", quality=90)
    annotated_bytes = buf.getvalue()

    has_worker = any(b["label"] == "Worker in Pit" for b in equipment_boxes)
    has_crack = surface["visible_crack_score"] >= 0.42
    has_rockfall = surface["rockfall_indicator_score"] >= 0.45

    if not run_yolo:
        if has_crack:
            safety_status = (
                "TEXTURE SCREEN ONLY: Linear fracture-like discontinuities detected; "
                "verify the slope face with a qualified geotechnical engineer."
            )
        elif has_rockfall:
            safety_status = (
                "TEXTURE SCREEN ONLY: Fragmented rockfall/debris texture indicators detected; "
                "inspect slope toe/face."
            )
        else:
            safety_status = (
                "TEXTURE SCREEN ONLY: No prominent crack or rockfall indicators detected. "
                "Worker and equipment detection was not run."
            )
    elif has_worker and (has_crack or has_rockfall):
        safety_status = "CRITICAL HAZARD: Personnel detected alongside geological surface anomaly indicators!"
    elif has_crack:
        safety_status = "WARNING: Structural crack indicators screened on bench image; schedule geotechnical inspection."
    elif has_rockfall:
        safety_status = "ADVISORY: Fragmented rockfall debris indicators screened; inspect bench catch zone."
    elif has_worker:
        safety_status = "ADVISORY: Personnel detected via COCO object detector. Enforce exclusion stand-off."
    else:
        safety_status = "NOMINAL: Zero personnel or prominent structural surface anomalies screened."

    return {
        "total_detections": len(boxes_out),
        "detections": boxes_out,
        "equipment_and_personnel_detections": equipment_boxes,
        "geological_hazard_detections": geo_boxes,
        "surface_screening": {
            "screen_status": surface["screen_status"],
            "visible_crack_score": surface["visible_crack_score"],
            "rockfall_indicator_score": surface["rockfall_indicator_score"],
            "surface_deterioration_score": surface["surface_deterioration_score"],
            "metrics": surface["metrics"],
        },
        "detected_summary": sorted(set(detected_classes)),
        "safety_assessment": safety_status,
        "detection_engine": engine,
        "capability_disclosure": (
            "General COCO YOLOv8n detects equipment/people only; geological crack, rockfall, "
            "and surface deterioration outputs are analytical visual heuristics, NOT field-validated mine hazard labels."
        ),
        "model_notice": (
            "YOLOv8 is disabled for this deployment to keep the free instance responsive. "
            "This result uses morphological surface screening only; it does not detect people or equipment."
            if not run_yolo
            else None
        ),
        "annotated_image_bytes": annotated_bytes,
    }

