// pages/ControlPanel.jsx
import { useState } from "react";
import { useSocket } from "../hooks/useSocket";
import {
  AlertTriangle, Settings, ToggleLeft, Send, RotateCcw, Clock
} from "lucide-react";

function ControlRow({ label, children }) {
  return (
    <div style={{
      display: "flex", alignItems: "center", justifyContent: "space-between",
      padding: "14px 0", borderBottom: "1px solid var(--border)"
    }}>
      <span style={{ fontSize: "0.9rem", color: "var(--text-muted)" }}>{label}</span>
      <div>{children}</div>
    </div>
  );
}

export default function ControlPanel({ connected }) {
  const { emitOverride } = useSocket();

  const [lanes, setLanes]           = useState([
    { id: 0, green: 20, enabled: true },
    { id: 1, green: 15, enabled: true },
  ]);
  const [emergency, setEmergency]   = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [junctionId, setJunctionId] = useState(1);
  const [sending, setSending]       = useState(false);
  const [lastSent, setLastSent]     = useState(null);

  const updateLane = (id, key, val) => {
    setLanes((ls) => ls.map((l) => (l.id === id ? { ...l, [key]: val } : l)));
  };

  const handleApply = async () => {
    setSending(true);
    const payload = { 
      junction_id: junctionId,
      emergency, 
      manual: manualMode 
    };
    lanes.forEach((l) => { payload[`lane${l.id + 1}`] = l.green; });
    emitOverride(payload);
    await new Promise((r) => setTimeout(r, 600));
    setSending(false);
    setLastSent(`${new Date().toLocaleTimeString()} (Junction ${junctionId})`);
  };

  const handleReset = () => {
    setLanes([
      { id: 0, green: 20, enabled: true },
      { id: 1, green: 15, enabled: true },
    ]);
    setEmergency(false);
    setManualMode(false);
  };

  return (
    <div className="page">
      <div className="page-header fade-in-up">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <h1 className="page-title">Control Panel: Junction {junctionId}</h1>
            <p className="page-subtitle">Manual override and emergency controls</p>
          </div>
          <div className="junction-selector">
            {[1, 2, 3, 4].map(id => (
              <button
                key={id}
                className={`junction-btn ${junctionId === id ? "active" : ""}`}
                onClick={() => setJunctionId(id)}
              >
                Junction {id}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="grid-2" style={{ gap: 20 }}>
        {/* Mode Control */}
        <div className="card fade-in-up delay-1">
          <div className="chart-title" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Settings size={16} color="var(--secondary)" /> System Mode
          </div>

          <ControlRow label="Manual Override Mode">
            <label className="toggle">
              <input
                type="checkbox"
                checked={manualMode}
                onChange={(e) => setManualMode(e.target.checked)}
              />
              <span className="toggle-slider" />
            </label>
          </ControlRow>

          <ControlRow label="Emergency Vehicle Priority">
            <label className="toggle">
              <input
                type="checkbox"
                checked={emergency}
                onChange={(e) => setEmergency(e.target.checked)}
              />
              <span className="toggle-slider" />
            </label>
          </ControlRow>

          {emergency && (
            <div style={{
              marginTop: 14, padding: "12px 14px", borderRadius: "var(--radius-sm)",
              background: "rgba(255,51,102,0.1)", border: "1px solid rgba(255,51,102,0.3)",
              display: "flex", gap: 10, alignItems: "center", color: "#ff3366", fontSize: "0.85rem"
            }}>
              <AlertTriangle size={16} />
              Emergency override will set max green time for Lane 1
            </div>
          )}
        </div>

        {/* Lane Timing */}
        <div className="card fade-in-up delay-2">
          <div className="chart-title" style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <Clock size={16} color="var(--primary)" /> Lane Signal Timing
          </div>

          {lanes.map((lane) => (
            <div key={lane.id} style={{ marginBottom: 20 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                <span style={{ fontSize: "0.85rem", fontWeight: 600 }}>Lane {lane.id + 1}</span>
                <span style={{
                  fontFamily: "'Space Mono', monospace", fontSize: "0.85rem",
                  color: "var(--primary)", fontWeight: 700
                }}>{lane.green}s</span>
              </div>
              <input
                type="range" min={5} max={60} value={lane.green}
                disabled={!manualMode}
                onChange={(e) => updateLane(lane.id, "green", +e.target.value)}
                style={{
                  width: "100%", accentColor: "var(--primary)",
                  opacity: manualMode ? 1 : 0.4, cursor: manualMode ? "pointer" : "not-allowed"
                }}
              />
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.7rem", color: "var(--text-dim)" }}>
                <span>5s</span><span>60s</span>
              </div>
            </div>
          ))}

          {!manualMode && (
            <p style={{ fontSize: "0.75rem", color: "var(--text-dim)", marginTop: 4 }}>
              Enable Manual Override to adjust timing
            </p>
          )}
        </div>

        {/* Action Buttons */}
        <div className="card fade-in-up delay-3">
          <div className="chart-title">Apply Changes</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <button
              className="btn btn-primary"
              onClick={handleApply}
              disabled={sending || !connected}
              style={{ justifyContent: "center", opacity: (!connected || sending) ? 0.5 : 1 }}
            >
              <Send size={16} />
              {sending ? "Sending…" : "Apply to ESP32"}
            </button>

            <button className="btn btn-ghost" onClick={handleReset}
              style={{ justifyContent: "center" }}>
              <RotateCcw size={16} /> Reset to Defaults
            </button>

            {!connected && (
              <p style={{ fontSize: "0.75rem", color: "var(--accent)", textAlign: "center" }}>
                Backend offline – cannot send commands
              </p>
            )}
            {lastSent && (
              <p style={{ fontSize: "0.75rem", color: "var(--primary)", textAlign: "center" }}>
                ✓ Last sent at {lastSent}
              </p>
            )}
          </div>
        </div>

        {/* Status */}
        <div className="card fade-in-up delay-4">
          <div className="chart-title">Current Config</div>
          <div style={{ fontFamily: "'Space Mono', monospace", fontSize: "0.8rem", color: "var(--primary)", lineHeight: 2 }}>
            <pre style={{ whiteSpace: "pre-wrap" }}>{JSON.stringify({
              mode: manualMode ? "manual" : "auto",
              emergency,
              lanes: lanes.map((l) => ({ id: l.id, green: l.green })),
            }, null, 2)}</pre>
          </div>
        </div>
      </div>
    </div>
  );
}
