"""
counting.py
Classifies detected vehicles and counts them per type per lane.
Supports counting-line based tracking to avoid double-counting.
"""

import logging
import numpy as np
from collections import defaultdict
from typing import Dict, List, Tuple, Optional
from detection import Detection, DetectionResult

logger = logging.getLogger(__name__)

# Vehicle type weights for density calculation (larger = heavier traffic impact)
VEHICLE_WEIGHTS = {
    "car":   1.0,
    "bike":  0.5,
    "bus":   2.5,
    "truck": 2.0,
}


class VehicleCount:
    """Snapshot of vehicle counts for one lane."""

    def __init__(self):
        self.car = 0
        self.bike = 0
        self.bus = 0
        self.truck = 0
        self.emergency = 0

    @property
    def total(self):
        return self.car + self.bike + self.bus + self.truck

    @property
    def weighted_total(self):
        return (
            self.car   * VEHICLE_WEIGHTS["car"]
            + self.bike  * VEHICLE_WEIGHTS["bike"]
            + self.bus   * VEHICLE_WEIGHTS["bus"]
            + self.truck * VEHICLE_WEIGHTS["truck"]
        )

    def to_dict(self):
        return {
            "car":       self.car,
            "bike":      self.bike,
            "bus":       self.bus,
            "truck":     self.truck,
            "total":     self.total,
            "weighted":  round(self.weighted_total, 2),
            "emergency": self.emergency > 0,
        }

    def reset(self):
        self.car = self.bike = self.bus = self.truck = self.emergency = 0


class CountingLine:
    """
    A virtual counting line: vehicles crossing this line are counted once.
    Prevents double-counting on the same frame repeatedly.
    """

    def __init__(self, pt1: Tuple[int, int], pt2: Tuple[int, int], direction="vertical"):
        """
        pt1, pt2: endpoints of the line
        direction: 'vertical' (cross from left/right) or 'horizontal' (top/bottom)
        """
        self.pt1 = pt1
        self.pt2 = pt2
        self.direction = direction
        self._tracked: Dict[int, Tuple[int, int]] = {}  # id → last center
        self._counted_ids = set()

    def _side(self, point: Tuple[int, int]) -> int:
        """Determine which side of the line a point is on (+1 / -1)."""
        x, y = point
        x1, y1 = self.pt1
        x2, y2 = self.pt2
        # Cross product sign
        val = (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1)
        return 1 if val >= 0 else -1

    def check_crossing(self, obj_id: int, center: Tuple[int, int]) -> bool:
        """Returns True if this object crossed the line since last call."""
        if obj_id in self._counted_ids:
            return False
        if obj_id in self._tracked:
            prev_side = self._side(self._tracked[obj_id])
            curr_side = self._side(center)
            if prev_side != curr_side:
                self._counted_ids.add(obj_id)
                self._tracked[obj_id] = center
                return True
        self._tracked[obj_id] = center
        return False

    def reset_counts(self):
        self._counted_ids.clear()
        self._tracked.clear()


class VehicleCounter:
    """
    Converts DetectionResult objects into per-lane VehicleCount snapshots.

    Two modes:
      1. instant_count  – count whatever is visible in the current frame (simple)
      2. line_count     – count vehicles as they cross a virtual line (accurate)
    """

    def __init__(self, num_lanes: int = 1, counting_lines: Optional[List[CountingLine]] = None):
        """
        Args:
            num_lanes: number of traffic lanes
            counting_lines: one CountingLine per lane (optional, enables line_count mode)
        """
        self.num_lanes = num_lanes
        self.counting_lines = counting_lines  # None → use instant mode
        self.lane_counts: List[VehicleCount] = [VehicleCount() for _ in range(num_lanes)]
        self.cumulative: List[VehicleCount] = [VehicleCount() for _ in range(num_lanes)]

    def _assign_lane(self, detection: Detection, frame_width: int) -> int:
        """Simple lane assignment based on x-coordinate (vertical lanes)."""
        if self.num_lanes == 1:
            return 0
        lane_width = frame_width / self.num_lanes
        lane = int(detection.center[0] / lane_width)
        return min(lane, self.num_lanes - 1)

    def instant_count(self, result: DetectionResult, frame_width: int = 1280) -> List[VehicleCount]:
        """
        Count vehicles visible in a single frame.
        Resets each call – use for per-frame density.
        """
        for vc in self.lane_counts:
            vc.reset()

        for det in result.vehicle_detections:
            lane = self._assign_lane(det, frame_width)
            vc = self.lane_counts[lane]
            if det.is_emergency:
                vc.emergency += 1
            elif det.category == "car":
                vc.car += 1
            elif det.category == "bike":
                vc.bike += 1
            elif det.category == "bus":
                vc.bus += 1
            elif det.category == "truck":
                vc.truck += 1

        return self.lane_counts

    def line_count(
        self,
        result: DetectionResult,
        obj_ids: List[int],
        frame_width: int = 1280,
    ) -> List[VehicleCount]:
        """
        Count vehicles as they cross counting lines.
        Requires object tracking IDs aligned with detections.
        Updates cumulative counts.
        """
        if not self.counting_lines:
            logger.warning("line_count called without counting_lines defined; falling back to instant_count")
            return self.instant_count(result, frame_width)

        for det, obj_id in zip(result.vehicle_detections, obj_ids):
            lane = self._assign_lane(det, frame_width)
            if lane >= len(self.counting_lines):
                continue
            line = self.counting_lines[lane]
            if line.check_crossing(obj_id, det.center):
                vc = self.cumulative[lane]
                if det.is_emergency:
                    vc.emergency += 1
                elif det.category == "car":
                    vc.car += 1
                elif det.category == "bike":
                    vc.bike += 1
                elif det.category == "bus":
                    vc.bus += 1
                elif det.category == "truck":
                    vc.truck += 1

        return self.cumulative

    def get_summary(self) -> List[Dict]:
        return [vc.to_dict() for vc in self.lane_counts]
