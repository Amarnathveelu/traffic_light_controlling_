"""
detection.py
YOLOv8-based vehicle detection with confidence filtering and ROI support.
"""

import logging
import numpy as np
from pathlib import Path
from dataclasses import dataclass, field
from typing import List, Optional, Tuple

logger = logging.getLogger(__name__)

# ---------------------------------------------------------------------------
# COCO class IDs that correspond to vehicles
# ---------------------------------------------------------------------------
VEHICLE_CLASS_IDS = {
    2: "car",
    3: "motorcycle",    # bike
    5: "bus",
    7: "truck",
}

# Map COCO → our internal category
COCO_TO_CATEGORY = {
    1: "bike",      # bicycle
    2: "car",
    3: "bike",      # motorcycle
    5: "bus",
    7: "truck",
}

# Emergency vehicle keywords found in detection label
EMERGENCY_KEYWORDS = {"ambulance", "fire truck", "police"}


@dataclass
class Detection:
    """Single detected object."""
    class_id: int
    class_name: str
    category: str          # car / bike / bus / truck / unknown
    confidence: float
    bbox: Tuple[int, int, int, int]   # x1, y1, x2, y2
    center: Tuple[int, int]
    is_emergency: bool = False

    @property
    def area(self):
        x1, y1, x2, y2 = self.bbox
        return max(0, x2 - x1) * max(0, y2 - y1)


@dataclass
class DetectionResult:
    """Aggregated result for one frame."""
    detections: List[Detection] = field(default_factory=list)
    frame_id: int = 0
    inference_ms: float = 0.0

    @property
    def vehicle_detections(self):
        return [d for d in self.detections if d.category != "unknown"]

    @property
    def emergency_detected(self):
        return any(d.is_emergency for d in self.detections)


class VehicleDetector:
    """
    Wraps YOLOv8 model for vehicle detection.
    Uses yolov8n (nano) by default for CPU efficiency.
    """

    def __init__(
        self,
        model_path: str = "yolov8n.pt",
        confidence: float = 0.45,
        iou_threshold: float = 0.45,
        device: str = "cpu",
        roi: Optional[Tuple[int, int, int, int]] = None,
        imgsz: int = 640,
    ):
        """
        Args:
            model_path: path to .pt file or model name (auto-downloads)
            confidence: minimum detection confidence
            iou_threshold: NMS IoU threshold
            device: 'cpu' or 'cuda'
            roi: region of interest (x1, y1, x2, y2) – None = full frame
            imgsz: inference image size (320 for faster CPU inference)
        """
        self.confidence = confidence
        self.iou_threshold = iou_threshold
        self.device = device
        self.roi = roi
        self.imgsz = imgsz
        self._frame_id = 0

        self._load_model(model_path)

    def _load_model(self, model_path: str):
        try:
            from ultralytics import YOLO
            logger.info(f"Loading YOLO model: {model_path} on {self.device}")
            self.model = YOLO(model_path)
            self.model.to(self.device)
            # Warm up
            dummy = np.zeros((640, 640, 3), dtype=np.uint8)
            self.model(dummy, verbose=False)
            logger.info("YOLO model loaded and warmed up.")
        except ImportError:
            raise RuntimeError("ultralytics package not found. Run: pip install ultralytics")

    def detect(self, frame: np.ndarray) -> DetectionResult:
        """
        Run inference on a single frame.
        Returns DetectionResult with all vehicles found.
        """
        import time

        self._frame_id += 1
        result = DetectionResult(frame_id=self._frame_id)

        # Crop to ROI if specified
        if self.roi:
            x1r, y1r, x2r, y2r = self.roi
            roi_frame = frame[y1r:y2r, x1r:x2r]
            offset = (x1r, y1r)
        else:
            roi_frame = frame
            offset = (0, 0)

        t0 = time.perf_counter()
        predictions = self.model(
            roi_frame,
            conf=self.confidence,
            iou=self.iou_threshold,
            imgsz=self.imgsz,
            verbose=False,
            device=self.device,
        )
        result.inference_ms = (time.perf_counter() - t0) * 1000

        if not predictions or len(predictions[0].boxes) == 0:
            return result

        boxes = predictions[0].boxes
        names = predictions[0].names  # id → label

        for box in boxes:
            cls_id = int(box.cls[0])
            conf = float(box.conf[0])
            x1, y1, x2, y2 = map(int, box.xyxy[0])

            # Shift back to full-frame coordinates
            x1 += offset[0]; y1 += offset[1]
            x2 += offset[0]; y2 += offset[1]

            label = names.get(cls_id, "unknown").lower()
            category = COCO_TO_CATEGORY.get(cls_id, "unknown")
            is_emergency = any(kw in label for kw in EMERGENCY_KEYWORDS)

            # Include emergency vehicles even if not in standard vehicle list
            if category == "unknown" and not is_emergency:
                continue

            cx = (x1 + x2) // 2
            cy = (y1 + y2) // 2

            det = Detection(
                class_id=cls_id,
                class_name=label,
                category=category,
                confidence=conf,
                bbox=(x1, y1, x2, y2),
                center=(cx, cy),
                is_emergency=is_emergency,
            )
            result.detections.append(det)

        return result

    def detect_batch(self, frames: List[np.ndarray]) -> List[DetectionResult]:
        """Process a list of frames (multi-camera)."""
        return [self.detect(f) for f in frames]
