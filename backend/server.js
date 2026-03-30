/**
 * server.js
 * Express + Socket.io + MQTT backend for Smart Traffic Management System
 */

require("dotenv").config();
const express    = require("express");
const http       = require("http");
const { Server } = require("socket.io");
const cors       = require("cors");
const bodyParser = require("body-parser");

const connectDB      = require("./config/db");
const trafficRoutes  = require("./routes/trafficRoutes");
const mqttClient     = require("./mqtt/client");
const coordinator    = require("./services/coordinatorService");

// ─────────────────────────────────────────────────────────────────────────────
// App Setup
// ─────────────────────────────────────────────────────────────────────────────
const app    = express();
const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: process.env.FRONTEND_URL || "http://localhost:5173",
    methods: ["GET", "POST"],
  },
});

// ─────────────────────────────────────────────────────────────────────────────
// Middleware
// ─────────────────────────────────────────────────────────────────────────────
app.use(cors({ origin: process.env.FRONTEND_URL || "http://localhost:5173" }));
app.use(bodyParser.json({ limit: "1mb" }));
app.use(bodyParser.urlencoded({ extended: true }));

// Request logger
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
  next();
});

// ─────────────────────────────────────────────────────────────────────────────
// Attach socket.io to app for use in controllers
// ─────────────────────────────────────────────────────────────────────────────
app.set("io", io);

// ─────────────────────────────────────────────────────────────────────────────
// Routes
// ─────────────────────────────────────────────────────────────────────────────
app.use("/api/traffic", trafficRoutes);

app.get("/health", (_req, res) => res.json({
  status: "ok",
  uptime: Math.floor(process.uptime()),
  timestamp: new Date().toISOString(),
}));

// ─────────────────────────────────────────────────────────────────────────────
// Socket.io connection
// ─────────────────────────────────────────────────────────────────────────────
io.on("connection", (socket) => {
  console.log(`🔌 Client connected: ${socket.id}`);

  socket.on("disconnect", () => {
    console.log(`🔌 Client disconnected: ${socket.id}`);
  });

  // Manual override from dashboard
  socket.on("manual_override", (data) => {
    const jid = data.junction_id || 1;
    console.log(`Manual override received for Junction ${jid}:`, data);
    mqttClient.publishSignal(data, jid);
    io.emit("override_applied", data);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 404 / Error handlers
// ─────────────────────────────────────────────────────────────────────────────
app.use((_req, res) => res.status(404).json({ error: "Not found" }));

app.use((err, _req, res, _next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Internal server error", message: err.message });
});

// ─────────────────────────────────────────────────────────────────────────────
// Boot
// ─────────────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 5000;

(async () => {
  await connectDB();
  mqttClient.connect(io);
  coordinator.init(io);
  server.listen(PORT, () => {
    console.log(`\n[SIGNAL] Smart Traffic Backend running on http://localhost:${PORT}`);
    console.log(`   Environment : ${process.env.NODE_ENV || "development"}`);
  });
})();
