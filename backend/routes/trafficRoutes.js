/**
 * routes/trafficRoutes.js
 */

const express = require("express");
const router  = express.Router();
const ctrl    = require("../controllers/trafficController");

// POST  /api/traffic         → receive AI data
router.post("/", ctrl.receiveData);

// GET   /api/traffic         → latest snapshot(s)
router.get("/", ctrl.getLatest);

// GET   /api/traffic/history → paginated historical data
router.get("/history", ctrl.getHistory);

// GET   /api/traffic/stats   → aggregated stats
router.get("/stats", ctrl.getStats);

module.exports = router;
