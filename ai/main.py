"""
main.py
AI processing pipeline orchestrator.
Captures frames → detects → counts → density → signal → sends to backend.
"""

import os
import sys
import time
import json
import logging
import asyncio
import argparse
import threading
import multiprocessing
import requests
import cv2
import numpy as np
from typing import Optional
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# Local modules
from video_capture import VideoCapture, MultiCameraCapture
from detection import VehicleDetector
from counting import VehicleCounter, VehicleCount
from density import DensityCalculator
from signal_logic import SignalController
from emergency import EmergencyDetector


# ─────────────────────────────────────────────────────────────────────────────
# MJPEG Stream Server
# Serves annotated frames as a live video stream at http://localhost:8765/feed
# ─────────────────────────────────────────────────────────────────────────────
_stream_lock  = threading.Lock()
_stream_frame = None          # latest JPEG bytes
_stream_clients: list = []    # list of response wfile handles


def push_frame_to_stream(frame, quality: int = 70):
    """JPEG-encode a frame and broadcast to all connected MJPEG clients."""
    global _stream_frame
    ret, buf = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, quality])
    if not ret:
        logger.warning("Failed to encode frame to JPEG for MJPEG stream.")
        return
    jpg_bytes = buf.tobytes()
    boundary  = b"--frame\r\nContent-Type: image/jpeg\r\nContent-Length: "
    payload   = boundary + str(len(jpg_bytes)).encode() + b"\r\n\r\n" + jpg_bytes + b"\r\n"

    with _stream_lock:
        _stream_frame = payload
        dead = []
        for wfile in _stream_clients:
            try:
                wfile.write(payload)
                wfile.flush()
            except Exception:
                dead.append(wfile)
        for d in dead:
            _stream_clients.remove(d)


class _MJPEGHandler(BaseHTTPRequestHandler):
    def log_message(self, *args):  # silence access logs
        pass

    def do_GET(self):
        if self.path == "/feed":
            self.send_response(200)
            self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
            self.send_header("Cache-Control", "no-cache, no-store")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            # Register this client
            with _stream_lock:
                _stream_clients.append(self.wfile)
                # Send the latest frame immediately if available
                if _stream_frame:
                    try:
                        self.wfile.write(_stream_frame)
                        self.wfile.flush()
                    except Exception:
                        pass
            # Keep connection open until client disconnects
            try:
                while True:
                    time.sleep(1)
            except Exception:
                pass
            finally:
                with _stream_lock:
                    if self.wfile in _stream_clients:
                        _stream_clients.remove(self.wfile)
        elif self.path == "/health":
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(b'{"status":"ok"}')
        else:
            self.send_response(404)
            self.end_headers()


def start_mjpeg_server(port: int = 8765):
    """Start the MJPEG HTTP server in a daemon thread."""
    try:
        srv = ThreadingHTTPServer(("", port), _MJPEGHandler)
        thread = threading.Thread(target=srv.serve_forever, daemon=True)
        thread.start()
        logger.info(f"[OK] MJPEG stream server successfully started at http://localhost:{port}/feed")
        print(f"\n[INFO] MJPEG Stream Server: http://localhost:{port}/feed (ACTIVE)")
        return srv
    except Exception as e:
        logger.error(f" Failed to start MJPEG server on port {port}: {e}")
        print(f"\n[ERROR] MJPEG Server failed on port {port}: {e}")
        return None

# ─────────────────────────────────────────────────────────────────────────────
# Logging
# ─────────────────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[
        logging.StreamHandler(sys.stdout),
        logging.FileHandler("traffic_ai.log"),
    ],
)
logger = logging.getLogger("main")


# ─────────────────────────────────────────────────────────────────────────────
# Configuration & Junction Mapping
# ─────────────────────────────────────────────────────────────────────────────
BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VIDEO_DIR = os.path.join(BASE_DIR, "video_footages")

# Mapping of junction IDs to their respective video footages
JUNCTION_MAPPING = {
    1: os.path.join(VIDEO_DIR, "junction1.mp4"),
    2: os.path.join(VIDEO_DIR, "junction2.mp4"),
    3: os.path.join(VIDEO_DIR, "junction3.mp4"),
    4: os.path.join(VIDEO_DIR, "junction4.mp4"),
}

DEFAULT_CONFIG = {
    "video_source": JUNCTION_MAPPING[1],           # Default to Junction 1
    "model":           "yolov8n.pt",
    "confidence":      0.30,
    "num_lanes":       2,
    "lane_capacities": [20, 20],
    "process_every_n": 3,           # process every Nth frame (skip for speed)
    "backend_url":     "http://localhost:5000/api/traffic",
    "backend_token":   "",
    "show_preview":    False,       # set True to show OpenCV window
    "fps_target":      25,
    "junction_id":     1,
    "stream_port":     8765,        # Base port: 8764 + junction_id
}


def parse_args():
    p = argparse.ArgumentParser(description="Smart Traffic AI Pipeline")
    p.add_argument("--source",      default=DEFAULT_CONFIG["video_source"])
    p.add_argument("--model",       default=DEFAULT_CONFIG["model"])
    p.add_argument("--confidence",  type=float, default=DEFAULT_CONFIG["confidence"])
    p.add_argument("--lanes",       type=int, default=DEFAULT_CONFIG["num_lanes"])
    p.add_argument("--backend",     default=DEFAULT_CONFIG["backend_url"])
    p.add_argument("--preview",     action="store_true")
    p.add_argument("--headless",    action="store_true", help="No display output")
    p.add_argument("--junction",    type=int, default=DEFAULT_CONFIG["junction_id"])
    p.add_argument("--port",        type=int, default=DEFAULT_CONFIG["stream_port"])
    p.add_argument("--all",         action="store_true", help="Run all 4 junctions simultaneously using multiprocessing")
    return p.parse_args()


# ─────────────────────────────────────────────────────────────────────────────
# Visualization helpers
# ─────────────────────────────────────────────────────────────────────────────
CATEGORY_COLORS = {
    "car":   (0, 255, 159),
    "bike":  (0, 194, 255),
    "bus":   (255, 140, 0),
    "truck": (255, 51, 102),
}
EMERGENCY_COLOR = (255, 0, 255)


def draw_detections(frame, detections, lane_densities=None):
    """Draw bounding boxes, labels, and density overlay on frame."""
    for det in detections:
        x1, y1, x2, y2 = det.bbox
        color = EMERGENCY_COLOR if det.is_emergency else CATEGORY_COLORS.get(det.category, (200, 200, 200))
        cv2.rectangle(frame, (x1, y1), (x2, y2), color, 2)
        label = f"{det.category} {det.confidence:.2f}"
        cv2.putText(frame, label, (x1, y1 - 6), cv2.FONT_HERSHEY_SIMPLEX, 0.55, color, 1)

    # Density sidebar
    if lane_densities:
        for ld in lane_densities:
            y = 30 + ld.lane_id * 25
            text = f"Lane{ld.lane_id+1}: {ld.congestion} ({ld.density:.2f})"
            cv2.putText(frame, text, (10, y), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1)

    return frame


# ─────────────────────────────────────────────────────────────────────────────
# Backend Communication
# ─────────────────────────────────────────────────────────────────────────────
class BackendClient:
    def __init__(self, url: str, token: str = ""):
        self.url = url
        self.headers = {"Content-Type": "application/json"}
        if token:
            self.headers["Authorization"] = f"Bearer {token}"
        self._session = requests.Session()
        self._session.headers.update(self.headers)

    def send(self, payload: dict) -> bool:
        try:
            resp = self._session.post(self.url, json=payload, timeout=3)
            if resp.status_code not in (200, 201):
                logger.warning(f"Backend returned {resp.status_code}: {resp.text[:200]}")
                return False
            return True
        except requests.exceptions.ConnectionError:
            logger.warning("Backend unreachable – skipping this update.")
            return False
        except Exception as e:
            logger.error(f"Backend send error: {e}")
            return False


# ─────────────────────────────────────────────────────────────────────────────
# Main Pipeline
# ─────────────────────────────────────────────────────────────────────────────
def run_pipeline(config: dict):
    logger.info("Starting Smart Traffic AI Pipeline")
    logger.info(f"Config: {json.dumps(config, default=str, indent=2)}")

    # Initialize components
    detector      = VehicleDetector(model_path=config["model"], confidence=config["confidence"])
    counter       = VehicleCounter(num_lanes=config["num_lanes"])
    density_calc  = DensityCalculator(lane_capacities=config["lane_capacities"])
    signal_ctrl   = SignalController(num_lanes=config["num_lanes"])
    emerg_detect  = EmergencyDetector()
    backend       = BackendClient(url=config["backend_url"], token=config.get("backend_token", ""))

    print("\n[INFO] AI Pipeline Initializing...")

    frame_idx  = 0
    last_send  = time.time()
    send_interval = 1.0  # seconds between backend pushes
    junction_id   = config.get("junction_id", 1)

    with VideoCapture(config["video_source"], target_fps=config["fps_target"]) as cap:
        logger.info("Video capture started. Press Ctrl+C to stop.")
        try:
            while True:
                ret, frame = cap.read()
                if not ret:
                    # If the capture thread has stopped (file ended, non-looping), exit
                    if not cap._running:
                        logger.info("Video source finished – stopping pipeline.")
                        break
                    logger.warning("No frame received – waiting...")
                    time.sleep(0.1)
                    continue

                frame_idx += 1

                # Skip frames for CPU efficiency
                if frame_idx % config["process_every_n"] != 0:
                    continue

                frame_h, frame_w = frame.shape[:2]

                # ── Detection ──────────────────────────────────────────────
                result = detector.detect(frame)
                logger.debug(f"Frame {frame_idx}: {len(result.detections)} detections | {result.inference_ms:.1f}ms")

                # ── Emergency detection ────────────────────────────────────
                is_emergency = emerg_detect.analyze_frame(frame, result)

                # ── Counting ───────────────────────────────────────────────
                counts = counter.instant_count(result, frame_width=frame_w)

                # ── Density ────────────────────────────────────────────────
                lane_densities = density_calc.calculate(counts)

                # ── Signal timing ──────────────────────────────────────────
                # Inject emergency flag into densities
                if is_emergency:
                    # Mark the lane with most vehicles as emergency
                    max_lane = max(lane_densities, key=lambda ld: ld.vehicle_count)
                    max_lane.emergency = True

                plan = signal_ctrl.compute(lane_densities)

                # ── Annotated frame → MJPEG stream (every 3rd processed frame) ──
                if frame_idx % 3 == 0:
                    vis = draw_detections(frame.copy(), result.detections, lane_densities)
                    push_frame_to_stream(vis, quality=65)

                # ── Preview (optional local window) ────────────────────────
                if config.get("show_preview") and not config.get("headless"):
                    cv2.imshow("Smart Traffic AI", vis if 'vis' in dir() else frame)
                    if cv2.waitKey(1) & 0xFF == ord("q"):
                        break

                # ── Send to backend (rate-limited) ─────────────────────────
                now = time.time()
                if now - last_send >= send_interval:
                    payload = signal_ctrl.get_api_payload(lane_densities, plan)
                    # Fill per-type counts from counting module
                    if counts:
                        payload["car"]   = counts[0].car
                        payload["bike"]  = counts[0].bike
                        payload["bus"]   = counts[0].bus
                        payload["truck"] = counts[0].truck
                    
                    payload["junction_id"] = junction_id

                    success = backend.send(payload)
                    if success:
                        logger.info(
                            f"[AI] [J{junction_id}] Sent -> total={payload['total']} "
                            f"density={payload['density']} "
                            f"green={payload['green_time']}s "
                            f"emergency={payload['emergency']}"
                        )
                    last_send = now

        except KeyboardInterrupt:
            logger.info("Shutting down pipeline…")
        finally:
            cv2.destroyAllWindows()
            logger.info("Pipeline stopped.")
            stats = cap.get_stats()
            logger.info(f"Capture stats: {stats}")


# ─────────────────────────────────────────────────────────────────────────────
# Entry point
# ─────────────────────────────────────────────────────────────────────────────
if __name__ == "__main__":
    args = parse_args()

    cfg = DEFAULT_CONFIG.copy()
    
    # Update junction ID first as it influences other defaults
    cfg["junction_id"] = args.junction
    
    # Auto-resolve video source if not explicitly provided
    # If the provided source is the default J1 path, and junction is not 1, update it.
    is_default_source = (args.source == DEFAULT_CONFIG["video_source"])
    if is_default_source and args.junction in JUNCTION_MAPPING:
        cfg["video_source"] = JUNCTION_MAPPING[args.junction]
    else:
        cfg["video_source"] = int(args.source) if str(args.source).isdigit() else args.source

    # Auto-resolve stream port (8764 + junction_id) if not explicitly provided
    if args.port == DEFAULT_CONFIG["stream_port"]:
        cfg["stream_port"] = 8764 + cfg["junction_id"]
    else:
        cfg["stream_port"] = args.port

    cfg.update({
        "model":        args.model,
        "confidence":   args.confidence,
        "num_lanes":    args.lanes,
        "lane_capacities": [20] * args.lanes,
        "backend_url":  args.backend,
        "show_preview": args.preview,
    })

    # Start MJPEG live stream server
    start_mjpeg_server(port=cfg["stream_port"])

    run_pipeline(cfg)


def run_single_junction(junction_id, base_args):
    """Worker function for multiprocessing."""
    cfg = DEFAULT_CONFIG.copy()
    cfg["junction_id"] = junction_id
    cfg["video_source"] = JUNCTION_MAPPING.get(junction_id, JUNCTION_MAPPING[1])
    cfg["stream_port"] = 8764 + junction_id
    
    # Overrides from base_args
    cfg.update({
        "model":        base_args.model,
        "confidence":   base_args.confidence,
        "num_lanes":    base_args.lanes,
        "lane_capacities": [20] * base_args.lanes,
        "backend_url":  base_args.backend,
        "show_preview": False, # Force headless in multi-mode
    })
    
    # Re-initialize logging for this process to avoid conflicts
    log_file = f"traffic_ai_j{junction_id}.log"
    logging.basicConfig(
        level=logging.INFO,
        format=f"%(asctime)s [J{junction_id}] %(name)s: %(message)s",
        handlers=[
            logging.StreamHandler(sys.stdout),
            logging.FileHandler(log_file),
        ],
        force=True
    )
    
    start_mjpeg_server(port=cfg["stream_port"])
    run_pipeline(cfg)


if __name__ == "__main__":
    # Support for Windows multiprocessing
    multiprocessing.freeze_support()
    
    args = parse_args()

    if args.all:
        print("\n" + "="*60)
        print("[SIGNAL] STARTING ALL 4 JUNCTIONS IN PARALLEL [SIGNAL]".center(60))
        print("="*60 + "\n")
        
        processes = []
        for jid in [1, 2, 3, 4]:
            p = multiprocessing.Process(target=run_single_junction, args=(jid, args))
            p.start()
            processes.append(p)
            print(f"[OK] Started Junction {jid} (Port {8764+jid})")
            time.sleep(1) # stagger starts slightly
            
        print("\n[INFO] All processes running. Press Ctrl+C in this window to stop all.")
        
        try:
            while True:
                time.sleep(1)
        except KeyboardInterrupt:
            print("\n[STOPPING] Stopping all junctions...")
            for p in processes:
                p.terminate()
            print("Done.")
    else:
        # Original single-junction logic
        cfg = DEFAULT_CONFIG.copy()
        cfg["junction_id"] = args.junction
        
        is_default_source = (args.source == DEFAULT_CONFIG["video_source"])
        if is_default_source and args.junction in JUNCTION_MAPPING:
            cfg["video_source"] = JUNCTION_MAPPING[args.junction]
        else:
            cfg["video_source"] = int(args.source) if str(args.source).isdigit() else args.source

        if args.port == DEFAULT_CONFIG["stream_port"]:
            cfg["stream_port"] = 8764 + cfg["junction_id"]
        else:
            cfg["stream_port"] = args.port

        cfg.update({
            "model":        args.model,
            "confidence":   args.confidence,
            "num_lanes":    args.lanes,
            "lane_capacities": [20] * args.lanes,
            "backend_url":  args.backend,
            "show_preview": args.preview,
        })

        start_mjpeg_server(port=cfg["stream_port"])
        run_pipeline(cfg)
