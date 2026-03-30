// pages/LiveFeed.jsx
import { useState, useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { Video, VideoOff, Maximize2, Radio } from "lucide-react";

export default function LiveFeed() {
  const location = useLocation();
  const queryParams = new URLSearchParams(location.search);
  const initialJid = parseInt(queryParams.get("junction") || "1");

  const [junctionId, setJunctionId] = useState(initialJid);
  const [online, setOnline]     = useState(false);
  const [checking, setChecking] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const imgRef  = useRef(null);
  const pollRef = useRef(null);

  const streamUrl = `http://localhost:${8764 + junctionId}/feed`;
  const healthUrl = `http://localhost:${8764 + junctionId}/health`;

  // Poll /health every 3 s to update connection badge
  useEffect(() => {
    setChecking(true);
    const check = () => {
      fetch(healthUrl, { signal: AbortSignal.timeout(2000) })
        .then((r) => { setOnline(r.ok); setChecking(false); })
        .catch(() => { setOnline(false); setChecking(false); });
    };
    check();
    if (pollRef.current) clearInterval(pollRef.current);
    pollRef.current = setInterval(check, 3000);
    return () => clearInterval(pollRef.current);
  }, [junctionId, healthUrl]);

  // Handle img load/error to update status
  const handleLoad  = () => setOnline(true);
  const handleError = () => setOnline(false);

  const toggleFullscreen = () => {
    if (!fullscreen) {
      imgRef.current?.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
    setFullscreen(!fullscreen);
  };

  return (
    <div className="page">
      {/* Header */}
      <div className="page-header fade-in-up">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div>
            <h1 className="page-title">Live Tracking: Junction {junctionId}</h1>
            <p className="page-subtitle">Real-time annotated video feed from AI detection pipeline</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
            {/* Junction Selector */}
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
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <div className={`pulse-dot ${online ? "green" : "red"}`} />
              <span style={{ fontSize: "0.8rem", color: "var(--text-muted)" }}>
                {checking ? "Checking…" : online ? "AI Online" : "AI Offline"}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main feed card */}
      <div className="card feed-card fade-in-up delay-1">
        <div className="feed-card-header">
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Video size={16} color="var(--primary)" />
            <span className="chart-title" style={{ margin: 0 }}>Detection Feed - Junction {junctionId}</span>
            {online && (
              <span className="badge badge-green" style={{ fontSize: "0.65rem" }}>
                <Radio size={8} /> LIVE
              </span>
            )}
          </div>
          <button
            className="btn btn-ghost"
            onClick={toggleFullscreen}
            style={{ padding: "6px 12px", fontSize: "0.75rem", gap: 6 }}
            title="Fullscreen"
          >
            <Maximize2 size={14} /> Fullscreen
          </button>
        </div>

        {/* Stream or offline placeholder */}
        <div className="feed-viewport">
          {online ? (
            <img
              ref={imgRef}
              src={streamUrl}
              alt={`Live AI feed junction ${junctionId}`}
              className="feed-img"
              onLoad={handleLoad}
              onError={handleError}
            />
          ) : (
            <div className="feed-offline">
              <VideoOff size={48} color="var(--text-dim)" />
              <div className="feed-offline-title">Junction {junctionId} AI Not Running</div>
              <div className="feed-offline-sub">
                Start the AI pipeline for this junction:
              </div>
              <code className="feed-offline-cmd">python main.py --junction {junctionId} --port {8764 + junctionId}</code>
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="feed-footer">
          <span style={{ color: "var(--text-dim)", fontSize: "0.75rem" }}>
            Stream: <code style={{ color: "var(--secondary)" }}>{streamUrl}</code>
          </span>
          <span style={{ color: "var(--text-dim)", fontSize: "0.75rem" }}>
            MJPEG · Port {8764 + junctionId}
          </span>
        </div>
      </div>

      {/* Legend */}
      <div className="grid-4 fade-in-up delay-2" style={{ marginTop: 20 }}>
        {[
          { label: "Cars",   color: "#00FF9F" },
          { label: "Bikes",  color: "#00C2FF" },
          { label: "Buses",  color: "#FF8C00" },
          { label: "Trucks", color: "#FF3366" },
        ].map(({ label, color }) => (
          <div key={label} className="card" style={{ padding: "14px 18px", display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{ width: 14, height: 14, borderRadius: 3, background: color, flexShrink: 0 }} />
            <span style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>{label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
