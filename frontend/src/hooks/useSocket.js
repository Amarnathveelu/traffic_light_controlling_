// hooks/useSocket.js
import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";

const SOCKET_URL = import.meta.env.VITE_SOCKET_URL || "http://localhost:5000";

export function useSocket() {
  const socketRef = useRef(null);
  const [connected, setConnected] = useState(false);
  const [liveData, setLiveData]   = useState(null);

  useEffect(() => {
    const socket = io(SOCKET_URL, { transports: ["websocket"] });
    socketRef.current = socket;

    socket.on("connect",    () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("traffic_update", (data) => setLiveData(data));

    return () => socket.disconnect();
  }, []);

  const emitOverride = (payload) => {
    socketRef.current?.emit("manual_override", payload);
  };

  return { socket: socketRef.current, connected, liveData, emitOverride };
}
