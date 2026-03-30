// src/App.jsx
import { useState } from "react";
import { BrowserRouter, Routes, Route, NavLink } from "react-router-dom";
import Dashboard from "./pages/Dashboard";
import Analytics from "./pages/Analytics";
import ControlPanel from "./pages/ControlPanel";
import LiveFeed from "./pages/LiveFeed";
import { useSocket } from "./hooks/useSocket";
import {
  LayoutDashboard, BarChart2, Settings2,
  Radio, AlertTriangle, Menu, X, Zap, Video,
} from "lucide-react";

const NAV = [
  { to: "/",          label: "Dashboard",     Icon: LayoutDashboard },
  { to: "/live",      label: "Live Feed",     Icon: Video },
  { to: "/analytics", label: "Analytics",     Icon: BarChart2 },
  { to: "/control",   label: "Control Panel", Icon: Settings2 },
];

export default function App() {
  const { socket, connected, liveData } = useSocket();
  const [sidebarOpen, setSidebarOpen] = useState(true);

  return (
    <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <div className="app-shell">
        {/* ── Sidebar ───────────────────────────────────────────── */}
        <aside className={`sidebar ${sidebarOpen ? "open" : "closed"}`}>
          <div className="sidebar-header">
            <div className="logo">
              <Zap size={22} className="logo-icon" />
              {sidebarOpen && <span className="logo-text">TrafficAI</span>}
            </div>
            <button className="toggle-btn" onClick={() => setSidebarOpen(!sidebarOpen)}>
              {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
            </button>
          </div>

          <nav className="sidebar-nav">
            {NAV.map(({ to, label, Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === "/"}
                className={({ isActive }) => `nav-item ${isActive ? "active" : ""}`}
              >
                <Icon size={20} className="nav-icon" />
                {sidebarOpen && <span>{label}</span>}
              </NavLink>
            ))}
          </nav>

          <div className="sidebar-footer">
            <div className={`conn-badge ${connected ? "online" : "offline"}`}>
              <Radio size={14} />
              {sidebarOpen && <span>{connected ? "Live" : "Offline"}</span>}
            </div>
          </div>
        </aside>

        {/* ── Main content ──────────────────────────────────────── */}
        <main className="main-content">
          {/* Emergency Banner */}
          {liveData?.emergency && (
            <div className="emergency-banner">
              <AlertTriangle size={18} />
              <span>⚠ EMERGENCY VEHICLE DETECTED — Signal Override Active</span>
            </div>
          )}

          <Routes>
            <Route path="/"          element={<Dashboard   socket={socket} liveData={liveData} connected={connected} />} />
            <Route path="/live"      element={<LiveFeed />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/control"   element={<ControlPanel connected={connected} />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
