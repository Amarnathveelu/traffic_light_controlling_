"""
emergency.py
Emergency vehicle detection using color, siren audio cues (optional),
and YOLO class labels.
"""

import logging
import numpy as np
import cv2
from typing import List, Tuple
from detection import Detection, DetectionResult

logger = logging.getLogger(__name__)

# HSV ranges for emergency vehicle colors
# Ambulance: white body + red/blue flashers
# Fire truck: red body
EMERGENCY_HSV_RANGES = {
    "red": [
        (np.array([0,   120, 70]),  np.array([10,  255, 255])),
        (np.array([170, 120, 70]),  np.array([180, 255, 255])),
    ],
    "blue": [
        (np.array([100, 150, 50]),  np.array([140, 255, 255])),
    ],
}

# Minimum pixel area of emergency-colored region
MIN_FLASH_AREA = 500


class EmergencyDetector:
    """
    Multi-strategy emergency vehicle detection:
    1. YOLO class label match (primary)
    2. Color-based flash detection in bbox region (secondary)
    3. Confidence threshold voting
    """

    def __init__(
        self,
        color_check: bool = True,
        color_weight: float = 0.3,
        label_weight: float = 1.0,
        threshold: float = 0.5,
    ):
        self.color_check = color_check
        self.color_weight = color_weight
        self.label_weight = label_weight
        self.threshold = threshold

        self._history: List[bool] = []
        self._window = 5   # frames to smooth decision

    def _check_label(self, detection: Detection) -> float:
        """Return score based on class label."""
        if detection.is_emergency:
            return 1.0
        emergency_words = {"ambulance", "fire", "police", "emergency"}
        name = detection.class_name.lower()
        if any(w in name for w in emergency_words):
            return 0.9
        return 0.0

    def _check_color(self, frame: np.ndarray, bbox: Tuple[int, int, int, int]) -> float:
        """
        Check if the bounding box region contains emergency light colors.
        Returns score 0–1.
        """
        x1, y1, x2, y2 = bbox
        h, w = frame.shape[:2]
        x1, y1 = max(0, x1), max(0, y1)
        x2, y2 = min(w, x2), min(h, y2)

        if x2 <= x1 or y2 <= y1:
            return 0.0

        roi = frame[y1:y2, x1:x2]
        hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)

        total_score = 0.0
        for color, ranges in EMERGENCY_HSV_RANGES.items():
            mask = np.zeros(hsv.shape[:2], dtype=np.uint8)
            for lower, upper in ranges:
                mask |= cv2.inRange(hsv, lower, upper)
            area = cv2.countNonZero(mask)
            if area > MIN_FLASH_AREA:
                total_score += 0.5

        return min(total_score, 1.0)

    def analyze_frame(
        self,
        frame: np.ndarray,
        result: DetectionResult,
    ) -> bool:
        """
        Determine if an emergency vehicle is present in this frame.
        Uses temporal smoothing over recent frames.
        """
        frame_emergency = False

        for det in result.detections:
            label_score = self._check_label(det)
            color_score = 0.0

            if self.color_check and frame is not None:
                color_score = self._check_color(frame, det.bbox)

            final_score = (
                label_score * self.label_weight
                + color_score * self.color_weight
            ) / (self.label_weight + self.color_weight)

            if final_score >= self.threshold:
                det.is_emergency = True
                frame_emergency = True
                logger.warning(
                    f"Emergency vehicle detected! label_score={label_score:.2f} "
                    f"color_score={color_score:.2f} bbox={det.bbox}"
                )

        # Temporal smoothing
        self._history.append(frame_emergency)
        if len(self._history) > self._window:
            self._history.pop(0)

        # True if majority of recent frames detected emergency
        return sum(self._history) > self._window // 2

    def reset(self):
        self._history.clear()
