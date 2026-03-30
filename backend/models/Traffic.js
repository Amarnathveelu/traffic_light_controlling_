/**
 * models/Traffic.js
 * Mongoose schema for traffic data snapshots.
 */

const mongoose = require("mongoose");

const LaneSchema = new mongoose.Schema(
  {
    lane_id:         { type: Number, required: true },
    vehicle_count:   { type: Number, default: 0 },
    weighted_count:  { type: Number, default: 0 },
    lane_capacity:   { type: Number, default: 20 },
    density:         { type: Number, default: 0, min: 0, max: 1 },
    congestion:      { type: String, enum: ["free", "moderate", "heavy", "jam"], default: "free" },
    congestion_color:{ type: String, default: "#00FF9F" },
    emergency:       { type: Boolean, default: false },
  },
  { _id: false }
);

const SignalLaneSchema = new mongoose.Schema(
  {
    lane_id:           { type: Number },
    green_time:        { type: Number },
    yellow_time:       { type: Number, default: 3 },
    all_red_time:      { type: Number, default: 2 },
    cycle_time:        { type: Number },
    phase:             { type: String, default: "red" },
    emergency_override:{ type: Boolean, default: false },
  },
  { _id: false }
);

const SignalPlanSchema = new mongoose.Schema(
  {
    lanes:            [SignalLaneSchema],
    total_cycle:      { type: Number },
    emergency_active: { type: Boolean, default: false },
    emergency_lane:   { type: Number, default: -1 },
  },
  { _id: false }
);

const TrafficSchema = new mongoose.Schema(
  {
    // Primary lane aggregate counts (backward-compat with simple clients)
    car:       { type: Number, default: 0 },
    bike:      { type: Number, default: 0 },
    bus:       { type: Number, default: 0 },
    truck:     { type: Number, default: 0 },
    total:     { type: Number, default: 0 },
    density:   { type: Number, default: 0, min: 0, max: 1 },
    green_time:{ type: Number, default: 10 },
    emergency: { type: Boolean, default: false },

    // Multi-lane detail
    lanes:        { type: [LaneSchema], default: [] },
    signal_plan:  { type: SignalPlanSchema, default: null },

    // Metadata
    junction_id:  { type: Number, default: 1, index: true },
    source:       { type: String, default: "ai" },   // ai | manual | mqtt
    camera_id:    { type: Number, default: 0 },
  },
  {
    timestamps: true,   // createdAt, updatedAt
    versionKey: false,
  }
);

// Indexes for efficient querying
TrafficSchema.index({ junction_id: 1, createdAt: -1 });
TrafficSchema.index({ createdAt: -1 });
TrafficSchema.index({ emergency: 1, createdAt: -1 });
TrafficSchema.index({ junction_id: 1, "lanes.lane_id": 1, createdAt: -1 });

module.exports = mongoose.model("TrafficData", TrafficSchema);
