// services/api.js
import axios from "axios";

const BASE = import.meta.env.VITE_API_URL || "http://localhost:5000";

const api = axios.create({
  baseURL: BASE,
  timeout: 8000,
});

export const fetchLatest = (limit = 1, junctionId = null) => {
  let url = `/api/traffic?limit=${limit}`;
  if (junctionId) url += `&junction_id=${junctionId}`;
  return api.get(url).then((r) => r.data.data);
};

export const fetchHistory = (params = {}) =>
  api.get("/api/traffic/history", { params }).then((r) => r.data);

export const fetchStats = (junctionId = null) => {
  let url = "/api/traffic/stats";
  if (junctionId) url += `?junction_id=${junctionId}`;
  return api.get(url).then((r) => r.data.stats);
};

export const postTrafficData = (payload) =>
  api.post("/api/traffic", payload).then((r) => r.data);

export default api;
