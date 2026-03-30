/**
 * controllers/trafficController.js
 * Business logic for traffic data endpoints.
 */

const TrafficData = require("../models/Traffic");

let lastSumoUpdate = 0;
const SUMO_TIMEOUT = 15000; // 15 seconds

// ─── POST /api/traffic ───────────────────────────────────────────────────────
exports.receiveData = async (req, res) => {
  try {
    const body = req.body;
    const now = Date.now();

    // Source Switching Logic
    if (body.source === "sumo") {
      lastSumoUpdate = now;
    } else if (body.source === "ai") {
      // If sumo was recently active, ignore AI data
      if (now - lastSumoUpdate < SUMO_TIMEOUT) {
        return res.status(200).json({ success: true, message: "Ignored (SUMO active)" });
      }
    }

    // Basic validation
    const total = Number(body.total ?? 0);
    const density = Math.min(1, Math.max(0, Number(body.density ?? 0)));
    const green_time = Math.max(5, Math.min(60, Number(body.green_time ?? 10)));

    const doc = await TrafficData.create({
      car:        Number(body.car   ?? 0),
      bike:       Number(body.bike  ?? 0),
      bus:        Number(body.bus   ?? 0),
      truck:      Number(body.truck ?? 0),
      total,
      density,
      green_time,
      emergency:  Boolean(body.emergency),
      lanes:      Array.isArray(body.lanes) ? body.lanes : [],
      signal_plan:body.signal_plan ?? null,
      source:     body.source ?? "ai",
      camera_id:  Number(body.camera_id ?? 0),
      junction_id:Number(body.junction_id ?? 1),
    });

    // Update central coordinator
    const coordinator = require("../services/coordinatorService");
    coordinator.updateDensity(doc.junction_id, doc.density);

    // Broadcast real-time update via Socket.io
    const io = req.app.get("io");
    if (io) {
      io.emit("traffic_update", doc.toObject());
    }

    return res.status(201).json({ success: true, id: doc._id });
  } catch (err) {
    console.error("receiveData error:", err);
    return res.status(500).json({ success: false, error: err.message });
  }
};

// ─── GET /api/traffic ────────────────────────────────────────────────────────
exports.getLatest = async (req, res) => {
  try {
    const limit = Math.min(Number(req.query.limit ?? 1), 100);
    const query = {};
    if (req.query.junction_id) {
      query.junction_id = Number(req.query.junction_id);
    }

    const data = await TrafficData.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return res.json({ success: true, data });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

// ─── GET /api/history ────────────────────────────────────────────────────────
exports.getHistory = async (req, res) => {
  try {
    const {
      limit = 100,
      page  = 1,
      from,
      to,
      emergency,
    } = req.query;

    const pageNum  = Math.max(1, Number(page));
    const limitNum = Math.min(500, Math.max(1, Number(limit)));
    const skip     = (pageNum - 1) * limitNum;

    const query = {};
    if (from || to) {
      query.createdAt = {};
      if (from) query.createdAt.$gte = new Date(from);
      if (to)   query.createdAt.$lte = new Date(to);
    }
    if (emergency !== undefined) {
      query.emergency = emergency === "true";
    }

    const [data, total] = await Promise.all([
      TrafficData.find(query)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limitNum)
        .lean(),
      TrafficData.countDocuments(query),
    ]);

    return res.json({
      success: true,
      data,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
};

// ─── GET /api/stats ─────────────────────────────────────────────────────────
exports.getStats = async (req, res) => {
  try {
    const since = new Date(Date.now() - 60 * 60 * 1000); // last hour
    const junction_id = req.query.junction_id ? Number(req.query.junction_id) : null;

    const matchQuery = { createdAt: { $gte: since } };
    if (junction_id) {
      matchQuery.junction_id = junction_id;
    }

    const [aggResult, emergencyCount, total] = await Promise.all([
      TrafficData.aggregate([
        { $match: matchQuery },
        {
          $group: {
            _id: null,
            avgDensity:    { $avg: "$density" },
            avgGreenTime:  { $avg: "$green_time" },
            avgTotal:      { $avg: "$total" },
            maxTotal:      { $max: "$total" },
            totalCar:      { $sum: "$car" },
            totalBike:     { $sum: "$bike" },
            totalBus:      { $sum: "$bus" },
            totalTruck:    { $sum: "$truck" },
            count:         { $sum: 1 },
          },
        },
      ]),
      TrafficData.countDocuments({ ...matchQuery, emergency: true }),
      TrafficData.countDocuments(matchQuery),
    ]);

    const agg = aggResult[0] ?? {};
    return res.json({
      success: true,
      period:  "last_hour",
      stats: {
        avgDensity:    Math.round((agg.avgDensity ?? 0) * 1000) / 1000,
        avgGreenTime:  Math.round(agg.avgGreenTime ?? 0),
        avgVehicles:   Math.round(agg.avgTotal ?? 0),
        maxVehicles:   agg.maxTotal ?? 0,
        vehicleTypes:  {
          car:   agg.totalCar   ?? 0,
          bike:  agg.totalBike  ?? 0,
          bus:   agg.totalBus   ?? 0,
          truck: agg.totalTruck ?? 0,
        },
        emergencyCount,
        totalSnapshots: total,
      },
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: err.message });
  }
};
