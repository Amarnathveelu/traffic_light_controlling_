// pages/Analytics.jsx
import { useEffect, useState } from "react";
import { fetchHistory } from "../services/api";
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, ResponsiveContainer,
  AreaChart, Area, PieChart, Pie, Cell,
} from "recharts";
import { RefreshCw, TrendingUp } from "lucide-react";

const COLORS = {
  car:   "#00FF9F",
  bike:  "#00C2FF",
  bus:   "#FFD700",
  truck: "#FF8C00",
};

const CHART_STYLE = {
  tooltip: {
    contentStyle: { background: "#1e293b", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 8, fontSize: 12 },
    labelStyle: { color: "#94a3b8" },
  },
  grid: { stroke: "rgba(255,255,255,0.05)", strokeDasharray: "3 3" },
  axis: { stroke: "#334155", tick: { fill: "#64748b", fontSize: 11 } },
};

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: "#1e293b", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 8, padding: "10px 14px" }}>
      <p style={{ color: "#94a3b8", fontSize: 11, marginBottom: 6 }}>{label}</p>
      {payload.map((p) => (
        <div key={p.dataKey} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, marginBottom: 4 }}>
          <span style={{ width: 8, height: 8, borderRadius: "50%", background: p.color, flexShrink: 0 }} />
          <span style={{ color: "#94a3b8", textTransform: "capitalize" }}>{p.dataKey}:</span>
          <span style={{ color: "#fff", fontWeight: 600 }}>{p.value}</span>
        </div>
      ))}
    </div>
  );
}

export default function Analytics() {
  const [rawData, setRawData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [range, setRange] = useState("1h");
  const [junctionId, setJunctionId] = useState(1);

  const load = async () => {
    setLoading(true);
    try {
      const now  = new Date();
      const from = new Date(now - { "1h": 3600000, "6h": 21600000, "24h": 86400000 }[range]);
      const res  = await fetchHistory({ 
        limit: 200, 
        from: from.toISOString(),
        junction_id: junctionId 
      });
      setRawData((res.data || []).reverse());
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [range, junctionId]);

  // Format data for charts
  const trendData = rawData.map((d, i) => ({
    t: new Date(d.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    density:    parseFloat((d.density * 100).toFixed(1)),
    total:      d.total,
    green_time: d.green_time,
  }));

  const vehicleData = rawData.slice(-20).map((d) => ({
    t:     new Date(d.createdAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    car:   d.car,
    bike:  d.bike,
    bus:   d.bus,
    truck: d.truck,
  }));

  // Aggregate totals for pie
  const totals = rawData.reduce((acc, d) => ({
    car:   acc.car   + (d.car   || 0),
    bike:  acc.bike  + (d.bike  || 0),
    bus:   acc.bus   + (d.bus   || 0),
    truck: acc.truck + (d.truck || 0),
  }), { car: 0, bike: 0, bus: 0, truck: 0 });

  const pieData = Object.entries(totals)
    .filter(([, v]) => v > 0)
    .map(([k, v]) => ({ name: k, value: v }));

  // Density distribution
  const densityBuckets = [0, 0, 0, 0]; // free, moderate, heavy, jam
  rawData.forEach((d) => {
    const v = d.density;
    if      (v < 0.25) densityBuckets[0]++;
    else if (v < 0.5)  densityBuckets[1]++;
    else if (v < 0.75) densityBuckets[2]++;
    else               densityBuckets[3]++;
  });
  const distData = [
    { label: "Free",     count: densityBuckets[0], color: "#00FF9F" },
    { label: "Moderate", count: densityBuckets[1], color: "#FFD700" },
    { label: "Heavy",    count: densityBuckets[2], color: "#FF8C00" },
    { label: "Jam",      count: densityBuckets[3], color: "#FF3366" },
  ];

  return (
    <div className="page">
      <div className="page-header fade-in-up" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div>
          <h1 className="page-title">Analytics: Junction {junctionId}</h1>
          <p className="page-subtitle">Traffic trends and vehicle distribution</p>
        </div>
        <div style={{ display: "flex", gap: 20, alignItems: "center" }}>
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
          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
          {["1h", "6h", "24h"].map((r) => (
            <button
              key={r}
              onClick={() => setRange(r)}
              className={`btn ${range === r ? "btn-primary" : "btn-ghost"}`}
              style={{ padding: "6px 14px", fontSize: "0.8rem" }}
            >
              {r}
            </button>
          ))}
          <button className="btn btn-ghost" onClick={load} disabled={loading}>
            <RefreshCw size={14} className={loading ? "spin" : ""} />
          </button>
        </div>
      </div>
    </div>

      {loading && (
        <div style={{ textAlign: "center", padding: "60px", color: "var(--text-muted)" }}>
          Loading analytics…
        </div>
      )}

      {!loading && (
        <>
          {/* Traffic Trend – Density + Total */}
          <div className="card chart-card fade-in-up delay-1" style={{ marginBottom: 20 }}>
            <div className="chart-title" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <TrendingUp size={16} color="var(--primary)" />
              Traffic Density Trend
            </div>
            <ResponsiveContainer width="100%" height={220}>
              <AreaChart data={trendData}>
                <defs>
                  <linearGradient id="densityGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor="#00FF9F" stopOpacity={0.25} />
                    <stop offset="95%" stopColor="#00FF9F" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="totalGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%"  stopColor="#00C2FF" stopOpacity={0.2} />
                    <stop offset="95%" stopColor="#00C2FF" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid {...CHART_STYLE.grid} />
                <XAxis dataKey="t" {...CHART_STYLE.axis} interval="preserveStartEnd" />
                <YAxis yAxisId="left"  {...CHART_STYLE.axis} />
                <YAxis yAxisId="right" orientation="right" {...CHART_STYLE.axis} />
                <Tooltip content={<CustomTooltip />} />
                <Legend wrapperStyle={{ fontSize: 12, color: "#94a3b8" }} />
                <Area yAxisId="left"  type="monotone" dataKey="density"    stroke="#00FF9F" fill="url(#densityGrad)" strokeWidth={2} name="Density %" dot={false} />
                <Area yAxisId="right" type="monotone" dataKey="total"      stroke="#00C2FF" fill="url(#totalGrad)"   strokeWidth={2} name="Total Vehicles" dot={false} />
              </AreaChart>
            </ResponsiveContainer>
          </div>

          {/* Vehicle Distribution + Congestion dist */}
          <div className="grid-2" style={{ marginBottom: 20 }}>
            {/* Stacked bar */}
            <div className="card chart-card fade-in-up delay-2">
              <div className="chart-title">Vehicle Type Distribution</div>
              <ResponsiveContainer width="100%" height={220}>
                <BarChart data={vehicleData}>
                  <CartesianGrid {...CHART_STYLE.grid} />
                  <XAxis dataKey="t" {...CHART_STYLE.axis} interval={4} />
                  <YAxis {...CHART_STYLE.axis} />
                  <Tooltip content={<CustomTooltip />} />
                  <Legend wrapperStyle={{ fontSize: 12, color: "#94a3b8" }} />
                  <Bar dataKey="car"   stackId="a" fill={COLORS.car}   name="Car" />
                  <Bar dataKey="bike"  stackId="a" fill={COLORS.bike}  name="Bike" />
                  <Bar dataKey="bus"   stackId="a" fill={COLORS.bus}   name="Bus" />
                  <Bar dataKey="truck" stackId="a" fill={COLORS.truck} name="Truck" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>

            {/* Congestion distribution */}
            <div className="card fade-in-up delay-3" style={{ display: "flex", flexDirection: "column" }}>
              <div className="chart-title">Congestion Distribution</div>
              <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "space-around", gap: 16 }}>
                {/* Pie chart */}
                <PieChart width={140} height={140}>
                  <Pie data={distData} cx={65} cy={65} innerRadius={40} outerRadius={65} dataKey="count" paddingAngle={3}>
                    {distData.map((d) => <Cell key={d.label} fill={d.color} />)}
                  </Pie>
                  <Tooltip formatter={(v) => [v, "snapshots"]} contentStyle={{ background: "#1e293b", border: "none", fontSize: 11 }} />
                </PieChart>
                {/* Legend */}
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {distData.map((d) => (
                    <div key={d.label} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: "0.8rem" }}>
                      <span style={{ width: 10, height: 10, borderRadius: "50%", background: d.color, flexShrink: 0 }} />
                      <span style={{ color: "var(--text-muted)" }}>{d.label}</span>
                      <span style={{ marginLeft: "auto", fontWeight: 700, fontFamily: "'Space Mono', monospace", color: d.color }}>{d.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Green Time Trend */}
          <div className="card chart-card fade-in-up delay-4" style={{ marginBottom: 20 }}>
            <div className="chart-title">Adaptive Green Time (seconds)</div>
            <ResponsiveContainer width="100%" height={180}>
              <LineChart data={trendData}>
                <CartesianGrid {...CHART_STYLE.grid} />
                <XAxis dataKey="t" {...CHART_STYLE.axis} interval="preserveStartEnd" />
                <YAxis {...CHART_STYLE.axis} domain={[0, 65]} />
                <Tooltip content={<CustomTooltip />} />
                <Line type="monotone" dataKey="green_time" stroke="#FFD700" strokeWidth={2} dot={false} name="Green Time (s)" />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </>
      )}

      <style>{`@keyframes spin { to { transform: rotate(360deg); } } .spin { animation: spin 1s linear infinite; }`}</style>
    </div>
  );
}
