"""
signal_logic.py
Adaptive traffic signal timing calculator with multi-lane support.
"""

import math
import logging
from dataclasses import dataclass, field
from typing import List, Dict
from density import LaneDensity

logger = logging.getLogger(__name__)

# ─────────────────────────────────────────────────────────────────────────────
# Default timing constants (seconds)
# ─────────────────────────────────────────────────────────────────────────────
MIN_GREEN    = 5
MAX_GREEN    = 60
BASE_GREEN   = 10
EXTRA_TIME   = 30    # additional seconds at max density
YELLOW_TIME  = 3
ALL_RED_TIME = 2     # safety all-red clearance
EMERGENCY_GREEN = 60  # override duration for emergency
MIN_CYCLE    = 30
MAX_CYCLE    = 180


@dataclass
class LaneSignal:
    lane_id: int
    green_time: int       # seconds
    yellow_time: int = YELLOW_TIME
    all_red_time: int = ALL_RED_TIME
    phase: str = "red"    # red / green / yellow
    emergency_override: bool = False

    @property
    def cycle_time(self):
        return self.green_time + self.yellow_time + self.all_red_time

    def to_dict(self):
        return {
            "lane_id":           self.lane_id,
            "green_time":        self.green_time,
            "yellow_time":       self.yellow_time,
            "all_red_time":      self.all_red_time,
            "cycle_time":        self.cycle_time,
            "phase":             self.phase,
            "emergency_override": self.emergency_override,
        }


@dataclass
class SignalPlan:
    """Complete signal plan for all lanes in one cycle."""
    lanes: List[LaneSignal] = field(default_factory=list)
    total_cycle: int = 0
    emergency_active: bool = False
    emergency_lane: int = -1

    def to_dict(self):
        return {
            "lanes":            [ls.to_dict() for ls in self.lanes],
            "total_cycle":      self.total_cycle,
            "emergency_active": self.emergency_active,
            "emergency_lane":   self.emergency_lane,
        }


class SignalController:
    """
    Calculates adaptive green times based on lane densities.

    Formula:
        green_time = clamp(BASE_GREEN + density × EXTRA_TIME, MIN_GREEN, MAX_GREEN)

    Emergency override:
        If any lane has emergency=True, that lane gets EMERGENCY_GREEN
        and all other lanes get MIN_GREEN immediately.
    """

    def __init__(
        self,
        num_lanes: int = 1,
        base_green: int = BASE_GREEN,
        extra_time: int = EXTRA_TIME,
        min_green: int = MIN_GREEN,
        max_green: int = MAX_GREEN,
    ):
        self.num_lanes = num_lanes
        self.base_green = base_green
        self.extra_time = extra_time
        self.min_green = min_green
        self.max_green = max_green
        self._history: List[SignalPlan] = []

    def compute(self, lane_densities: List[LaneDensity]) -> SignalPlan:
        """
        Compute signal plan from density data.
        Returns SignalPlan.
        """
        plan = SignalPlan()

        # Check for emergency in any lane
        emergency_lane = next(
            (ld.lane_id for ld in lane_densities if ld.emergency), -1
        )
        plan.emergency_active = emergency_lane >= 0
        plan.emergency_lane = emergency_lane

        signals = []
        for ld in lane_densities:
            if plan.emergency_active:
                if ld.lane_id == emergency_lane:
                    green = EMERGENCY_GREEN
                    is_override = True
                else:
                    green = self.min_green
                    is_override = False
            else:
                green = self.base_green + ld.density * self.extra_time
                green = int(round(green))
                green = max(self.min_green, min(self.max_green, green))
                is_override = False

            signals.append(LaneSignal(
                lane_id=ld.lane_id,
                green_time=green,
                emergency_override=is_override,
            ))

        plan.lanes = signals
        plan.total_cycle = sum(s.cycle_time for s in signals)
        self._history.append(plan)
        return plan

    def get_mqtt_payload(self, plan: SignalPlan) -> Dict:
        """Format for MQTT publishing to ESP32."""
        payload = {}
        for ls in plan.lanes:
            payload[f"lane{ls.lane_id + 1}"] = ls.green_time
        payload["emergency"] = plan.emergency_active
        payload["emergency_lane"] = plan.emergency_lane
        return payload

    def get_api_payload(
        self,
        lane_densities: List[LaneDensity],
        plan: SignalPlan,
    ) -> Dict:
        """Format for REST API response / MongoDB storage."""
        # Aggregate across all lanes for single-lane compatibility
        total_vehicles = sum(ld.vehicle_count for ld in lane_densities)
        overall_density = (
            sum(ld.density * ld.lane_capacity for ld in lane_densities)
            / max(sum(ld.lane_capacity for ld in lane_densities), 1)
        )

        primary_lane = lane_densities[0] if lane_densities else None
        primary_signal = plan.lanes[0] if plan.lanes else None

        return {
            # Per-type counts from primary lane (index 0)
            "car":        primary_lane.vehicle_count if primary_lane else 0,
            "bike":       0,
            "bus":        0,
            "truck":      0,
            "total":      total_vehicles,
            "density":    round(overall_density, 4),
            "green_time": primary_signal.green_time if primary_signal else BASE_GREEN,
            "emergency":  plan.emergency_active,
            "lanes":      [ld.to_dict() for ld in lane_densities],
            "signal_plan": plan.to_dict(),
        }
