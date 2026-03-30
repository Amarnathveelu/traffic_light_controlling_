// pages/Dashboard.jsx
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { fetchLatest, fetchStats } from "../services/api";
import {
  Car, Bike, Bus, Truck, Activity,
  Clock, AlertCircle, Video,
} from "lucide-react";
import {
  LineChart, Line, ResponsiveContainer, Tooltip, XAxis
} from "recharts";

const STREAM_URL = "http://localhost:8765/feed";
const HEALTH_URL = "http://localhost:8765/health";

// ── Helpers ──────────────────────────────────────────────────────────────────
function congestionColor(c) {
  return { free: "#00FF9F", moderate: "#FFD700", heavy: "#FF8C00", jam: "#FF3366" }[c] || "#94a3b8";
}

function StatCard({ label, value, icon: Icon, color, pct, delta, delay = 0 }) {
  return (
    <div className={`card stat-card fade-in-up delay-${delay}`}>
      <div className="stat-card-header">
        <span className="stat-label">{label}</span>
        <div className="stat-icon" style={{ background: `${color}18` }}>
          <Icon size={18} color={color} />
        </div>
      </div>
      <div className="stat-value" style={{ color }}>{value}</div>
      {delta !== undefined && (
        <div className="stat-delta">{delta}</div>
      )}
      {pct !== undefined && (
        <div className="stat-bar">
          <div className="stat-bar-fill" style={{ width: `${pct}%`, background: color }} />
        </div>
      )}
    </div>
  );
}

function TrafficLight({ phase }) {
  const phases = ["red", "yellow", "green"];
  return (
    <div className="traffic-light">
      {phases.map((p) => (
        <div
          key={p}
          className={`light-bulb ${p} ${phase === p ? "active" : "inactive"}`}
        />
      ))}
    </div>
  );
}

function LaneDensityRow({ lane }) {
  const color = congestionColor(lane.congestion);
  return (
    <div className="density-row">
      <span className="density-label">Lane {lane.lane_id + 1}</span>
      <div className="density-track">
        <div className="density-fill" style={{ width: `${lane.density * 100}%`, background: color }} />
      </div>
      <span className="density-pct" style={{ color }}>{Math.round(lane.density * 100)}%</span>
      <span className="badge" style={{ background: `${color}18`, color }}>{lane.congestion}</span>
    </div>
  );
}

// ── Mini sparkline chart ─────────────────────────────────────────────────────
function Sparkline({ data, color }) {
  if (!data || data.length < 2) return null;
  return (
    <ResponsiveContainer width="100%" height={60}>
      <LineChart data={data}>
        <Line type="monotone" dataKey="v" stroke={color} strokeWidth={2} dot={false} />
        <Tooltip
          contentStyle={{ background: "#1e293b", border: "none", fontSize: 11 }}
          formatter={(v) => [v.toFixed(2), "density"]}
        />
      </LineChart>
    </ResponsiveContainer>
  );
}

// ── Live Feed Preview ────────────────────────────────────────────────────────
// Note: Live feed preview is now integrated into the main dashboard render loop

// ── Dashboard ────────────────────────────────────────────────────────────────
export default function Dashboard({ socket, liveData, connected }) {
  const [data, setData]       = useState(null);
  const [stats, setStats]     = useState(null);
  const [history, setHistory] = useState([]);
  const [signalPhase, setSignalPhase] = useState("red");
  const [junctionId, setJunctionId]   = useState(1);
  const [autoSwitch, setAutoSwitch]   = useState(true);
  const [junctionCounts, setJunctionCounts] = useState({ 1: 0, 2: 0, 3: 0, 4: 0 });

  // Load initial data for selected junction
  useEffect(() => {
    fetchLatest(1, junctionId).then((d) => d?.[0] && setData(d[0])).catch(() => {});
    fetchStats(junctionId).then(setStats).catch(() => {});
    setHistory([]);
  }, [junctionId]);

  // Merge live socket data (and handle auto-switching)
  useEffect(() => {
    if (liveData) {
      const { junction_id, total } = liveData;

      // 1. Update global tracked counts for all junctions
      setJunctionCounts((prev) => ({ ...prev, [junction_id]: total }));

      // 2. If it's the active junction, update dashboard state
      if (junction_id === junctionId) {
        setData(liveData);
        setHistory((h) => [...h.slice(-29), { v: liveData.density, t: new Date().toLocaleTimeString() }]);
      }

      // 3. Handle Auto-Switching logic
      if (autoSwitch) {
        setJunctionCounts((current) => {
          const updated = { ...current, [junction_id]: total };
          // Find junction with max vehicles
          let maxId = junctionId;
          let maxVal = updated[junctionId] || 0;

          [1, 2, 3, 4].forEach((id) => {
            if (updated[id] > maxVal) {
              maxVal = updated[id];
              maxId = id;
            }
          });

          if (maxId !== junctionId) {
            setJunctionId(maxId);
          }
          return updated;
        });
      }
    }
  }, [liveData, junctionId, autoSwitch]);

  // Signal phase cycling simulation
  // Coordinated signal phases from backend
  useEffect(() => {
    if (!socket) return;
    const handleSignalUpdate = (payload) => {
      const { junction_states } = payload;
      if (junction_states[junctionId]) {
        setSignalPhase(junction_states[junctionId].phase);
      }
      setJunctionCounts(prev => {
        const next = { ...prev };
        [1,2,3,4].forEach(id => {
          if (junction_states[id]) {
            next[`j${id}_phase`] = junction_states[id].phase;
            if (id === junctionId) {
              setData(d => d ? { ...d, green_time: junction_states[id].timeLeft } : d);
            }
          }
        });
        return next;
      });
    };
    socket.on("signal_update", handleSignalUpdate);
    return () => socket.off("signal_update", handleSignalUpdate);
  }, [socket, junctionId]);

  const d = data || {};
  const vehicles = [
    { label: "Cars",   key: "car",   Icon: Car,   color: "#00FF9F" },
    { label: "Bikes",  key: "bike",  Icon: Bike,  color: "#00C2FF" },
    { label: "Buses",  key: "bus",   Icon: Bus,   color: "#FFD700" },
    { label: "Trucks", key: "truck", Icon: Truck, color: "#FF8C00" },
  ];

  return (
    <div className="page">
      {/* Header */}
      <div className="page-header fade-in-up">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <h1 className="page-title">Traffic Dashboard</h1>
            <p className="page-subtitle">Real-time vehicle monitoring &amp; signal control</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            {/* Junction Selector */}
            <div className="junction-selector">
              <button
                className={`junction-btn auto-btn ${autoSwitch ? "active" : ""}`}
                onClick={() => setAutoSwitch(!autoSwitch)}
                title="Auto-switch to junction with highest traffic"
              >
                Auto {autoSwitch ? "ON" : "OFF"}
              </button>
              <div className="divider-v" />
              {[1, 2, 3, 4].map(id => (
                <button
                  key={id}
                  className={`junction-btn ${junctionId === id ? "active" : ""}`}
                  onClick={() => {
                    setJunctionId(id);
                    setAutoSwitch(false); // Manual override pauses auto
                  }}
                >
                  J{id}
                </button>
              ))}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div className={`pulse-dot ${connected ? "green" : "red"}`} />
              <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                {connected ? "Live" : "Offline"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Vehicle Counts */}
      <div className="grid-4" style={{ marginBottom: 20 }}>
        {vehicles.map(({ label, key, Icon, color }, i) => (
          <StatCard
            key={key}
            label={label}
            value={d[key] ?? "--"}
            icon={Icon}
            color={color}
            delay={i + 1}
          />
        ))}
      </div>

      {/* Middle row: Signal + Density + Stats */}
      <div className="grid-3" style={{ marginBottom: 20 }}>
        {/* Traffic Light + Timing */}
        <div className="card fade-in-up delay-2">
          <div className="chart-title">Signal Status</div>
          <div style={{ display: "flex", alignItems: "center", gap: 24 }}>
            <TrafficLight phase={signalPhase} />
            <div style={{ flex: 1 }}>
              <div style={{ marginBottom: 12 }}>
                <div className="stat-label">Phase</div>
                <div style={{ fontSize: "1.3rem", fontWeight: 700, textTransform: "capitalize",
                  color: { red: "#FF3366", yellow: "#FFD700", green: "#00FF9F" }[signalPhase] }}>
                  {signalPhase}
                </div>
              </div>
              <div style={{ marginBottom: 12 }}>
                <div className="stat-label">Green Time</div>
                <div style={{ fontSize: "1.3rem", fontWeight: 700, fontFamily: "'Space Mono', monospace", color: "#00FF9F" }}>
                  {d.green_time ?? "--"}s
                </div>
              </div>
              {d.emergency && (
                <span className="badge badge-red">
                  <AlertCircle size={10} /> Emergency
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Lane Densities */}
        <div className="card fade-in-up delay-3">
          <div className="chart-title">Lane Density</div>
          {d.lanes?.length > 0 ? (
            d.lanes.map((lane) => <LaneDensityRow key={lane.lane_id} lane={lane} />)
          ) : (
            <div>
              <div className="density-row">
                <span className="density-label">Overall</span>
                <div className="density-track">
                  <div className="density-fill" style={{
                    width: `${(d.density || 0) * 100}%`,
                    background: congestionColor("moderate")
                  }} />
                </div>
                <span className="density-pct">{Math.round((d.density || 0) * 100)}%</span>
              </div>
            </div>
          )}
          <Sparkline data={history} color="#00C2FF" />
        </div>

        {/* Stats summary */}
        <div className="card fade-in-up delay-4">
          <div className="chart-title">Last Hour Stats</div>
          {stats ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {[
                { label: "Avg Density",    val: `${(stats.avgDensity * 100).toFixed(1)}%`, icon: Activity },
                { label: "Avg Green Time", val: `${stats.avgGreenTime}s`,                  icon: Clock },
                { label: "Avg Vehicles",   val: stats.avgVehicles,                          icon: Car },
                { label: "Emergencies",    val: stats.emergencyCount,                       icon: AlertCircle },
              ].map(({ label, val, icon: Icon }) => (
                <div key={label} style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-muted)", fontSize: "0.8rem" }}>
                    <Icon size={14} /> {label}
                  </div>
                  <span style={{ fontFamily: "'Space Mono', monospace", fontSize: "0.9rem", fontWeight: 700 }}>{val}</span>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ color: "var(--text-dim)", fontSize: "0.85rem" }}>Loading stats…</div>
          )}
        </div>
      </div>

      {/* Total vehicles stat card */}
      <div className="card fade-in-up delay-3">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
          <div>
            <div className="stat-label">Total Vehicles Detected</div>
            <div className="stat-value" style={{ color: "#00FF9F", fontSize: "2.8rem" }}>{d.total ?? "--"}</div>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            {vehicles.map(({ label, key, color }) => (
              <div key={key} style={{ textAlign: "center" }}>
                <div style={{ fontSize: "1.4rem", fontWeight: 700, color, fontFamily: "'Space Mono', monospace" }}>{d[key] ?? 0}</div>
                <div style={{ fontSize: "0.7rem", color: "var(--text-dim)" }}>{label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Multi-Junction Monitor */}
      <div className="card fade-in-up delay-4" style={{ marginTop: 20 }}>
        <div className="chart-title" style={{ marginBottom: 15 }}>Multi-Junction Monitor (Live)</div>
        <div className="grid-4">
          {[1, 2, 3, 4].map((id) => (
            <div 
              key={id} 
              className={`mini-feed-card ${junctionId === id ? "active" : ""}`}
              style={{ borderTop: `4px solid ${
                { green: "#00FF9F", yellow: "#FFD700", red: "#FF3366" }[junctionCounts[`j${id}_phase`] || "red"]
              }` }}
              onClick={() => { setJunctionId(id); setAutoSwitch(false); }}
            >
              <div className="mini-feed-viewport">
                <img src={`http://localhost:${8764 + id}/feed`} alt={`J${id}`} className="mini-feed-img" />
                <div className="mini-feed-overlay">
                  <span>J{id}</span>
                  <span className="mini-count">{junctionCounts[id] || 0} veh</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
