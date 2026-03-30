"""
density.py
Calculates traffic density and congestion level per lane.
"""

import math
import logging
from dataclasses import dataclass
from typing import List, Optional
from counting import VehicleCount

logger = logging.getLogger(__name__)

# Congestion thresholds
CONGESTION_LEVELS = [
    (0.00, 0.25, "free",       "#00FF9F"),
    (0.25, 0.50, "moderate",   "#FFD700"),
    (0.50, 0.75, "heavy",      "#FF8C00"),
    (0.75, 1.00, "jam",        "#FF3366"),
]


def _congestion_level(density: float):
    for low, high, label, color in CONGESTION_LEVELS:
        if low <= density < high:
            return label, color
    return "jam", "#FF3366"


@dataclass
class LaneDensity:
    lane_id: int
    vehicle_count: int
    weighted_count: float
    lane_capacity: int
    density: float           # 0.0 – 1.0
    congestion: str          # free / moderate / heavy / jam
    congestion_color: str
    emergency: bool

    def to_dict(self):
        return {
            "lane_id":          self.lane_id,
            "vehicle_count":    self.vehicle_count,
            "weighted_count":   self.weighted_count,
            "lane_capacity":    self.lane_capacity,
            "density":          round(self.density, 4),
            "congestion":       self.congestion,
            "congestion_color": self.congestion_color,
            "emergency":        self.emergency,
        }


class DensityCalculator:
    """
    Computes traffic density for each lane from VehicleCount objects.

    density = weighted_vehicle_count / lane_capacity
    Clamped to [0, 1].
    """

    def __init__(
        self,
        lane_capacities: List[int],
        smoothing_alpha: float = 0.3,
    ):
        """
        Args:
            lane_capacities: max vehicle capacity per lane (weighted units)
            smoothing_alpha: EMA smoothing factor (0 = no smoothing, 1 = instant)
        """
        self.lane_capacities = lane_capacities
        self.alpha = smoothing_alpha
        self._smoothed: List[Optional[float]] = [None] * len(lane_capacities)

    def calculate(self, counts: List[VehicleCount]) -> List[LaneDensity]:
        """
        Compute density for each lane.
        Returns list of LaneDensity objects.
        """
        results = []
        for i, vc in enumerate(counts):
            capacity = self.lane_capacities[i] if i < len(self.lane_capacities) else 20
            raw_density = min(vc.weighted_total / max(capacity, 1), 1.0)

            # Exponential Moving Average smoothing
            if self._smoothed[i] is None:
                self._smoothed[i] = raw_density
            else:
                self._smoothed[i] = self.alpha * raw_density + (1 - self.alpha) * self._smoothed[i]

            density = round(self._smoothed[i], 4)
            congestion, color = _congestion_level(density)

            results.append(LaneDensity(
                lane_id=i,
                vehicle_count=vc.total,
                weighted_count=vc.weighted_total,
                lane_capacity=capacity,
                density=density,
                congestion=congestion,
                congestion_color=color,
                emergency=vc.emergency > 0,
            ))

        return results

    def reset_smoothing(self):
        self._smoothed = [None] * len(self.lane_capacities)

    def overall_density(self, lane_densities: List[LaneDensity]) -> float:
        """Weighted average density across all lanes."""
        if not lane_densities:
            return 0.0
        total_weighted = sum(ld.density * ld.lane_capacity for ld in lane_densities)
        total_capacity = sum(ld.lane_capacity for ld in lane_densities)
        return round(total_weighted / max(total_capacity, 1), 4)
