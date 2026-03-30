# 🚦 Edge AI Based Adaptive Traffic Light System
### YOLOv8 + IoT | Full-Stack Production System

---

## 📐 Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                        DATA FLOW                            │
│                                                             │
│  📷 Camera                                                  │
│      │                                                      │
│      ▼                                                      │
│  🧠 AI Layer (Python/YOLOv8)                                │
│      │  Detects vehicles, calculates density & green time  │
│      │                                                      │
│      ├──── POST /api/traffic ────► 🗄️ Node.js + MongoDB    │
│      │                                   │                  │
│      │                            Socket.io │ MQTT          │
│      │                                   │    │             │
│      │                            🖥️ React  📡 ESP32       │
│      │                           Dashboard  Traffic Lights  │
└─────────────────────────────────────────────────────────────┘
```

---

## 📁 Project Structure

```
smart-traffic-system/
├── ai/                         # Python AI processing
│   ├── video_capture.py        # Thread-safe video input
│   ├── detection.py            # YOLOv8 inference wrapper
│   ├── counting.py             # Vehicle classification & counting
│   ├── density.py              # Traffic density calculator
│   ├── signal_logic.py         # Adaptive green time algorithm
│   ├── emergency.py            # Emergency vehicle detection
│   ├── main.py                 # Pipeline orchestrator
│   └── requirements.txt
│
├── backend/                    # Node.js API server
│   ├── server.js               # Express + Socket.io boot
│   ├── config/db.js            # MongoDB connection
│   ├── models/Traffic.js       # Mongoose schema
│   ├── routes/trafficRoutes.js # Route definitions
│   ├── controllers/            # Business logic
│   ├── mqtt/client.js          # MQTT broker client
│   └── package.json
│
├── frontend/                   # React + Vite dashboard
│   ├── src/
│   │   ├── App.jsx             # Root + routing
│   │   ├── index.css           # Design system + tokens
│   │   ├── pages/
│   │   │   ├── Dashboard.jsx   # Live stats & signal
│   │   │   ├── Analytics.jsx   # Charts & history
│   │   │   └── ControlPanel.jsx# Manual override
│   │   ├── hooks/
│   │   │   └── useSocket.js    # Socket.io hook
│   │   └── services/api.js     # Axios API calls
│   ├── vite.config.js
│   └── package.json
│
└── esp32/
    └── traffic_control.ino     # Arduino firmware
```

---

## ⚡ Quick Start

### Prerequisites
- Python 3.9+
- Node.js 18+
- MongoDB (local or Atlas)
- Mosquitto MQTT broker
- Arduino IDE (for ESP32)

---

## 1️⃣ AI Module Setup

```bash
cd ai

# Create virtual environment
python -m venv .venv
source .venv/bin/activate      # Windows: .venv\Scripts\activate

# Install dependencies
pip install -r requirements.txt

# Run pipeline (webcam)
python main.py --source 0 --lanes 2 --preview

# Run with video file
python main.py --source traffic.mp4 --backend http://localhost:5000/api/traffic

# Run with RTSP stream
python main.py --source rtsp://192.168.1.50:554/stream1
```

**CLI Options:**
| Flag | Default | Description |
|------|---------|-------------|
| `--source` | `0` | Webcam index, video path, or RTSP URL |
| `--model` | `yolov8n.pt` | YOLO model file |
| `--confidence` | `0.45` | Detection threshold |
| `--lanes` | `2` | Number of traffic lanes |
| `--backend` | `localhost:5000` | Backend API URL |
| `--preview` | off | Show OpenCV window |

---

## 2️⃣ Backend Setup

```bash
cd backend

# Install dependencies
npm install

# Copy and configure environment
cp .env.example .env
# Edit .env with your MongoDB URI and MQTT broker

# Start MongoDB (local)
mongod --dbpath ./data

# Start Mosquitto MQTT broker
mosquitto

# Development (auto-reload)
npm run dev

# Production
npm start
```

**Environment Variables (`.env`):**
```env
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/smart_traffic
MQTT_BROKER=mqtt://localhost:1883
MQTT_USER=
MQTT_PASS=
FRONTEND_URL=http://localhost:5173
```

**API Endpoints:**
| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/traffic` | Receive AI data |
| `GET`  | `/api/traffic?limit=1` | Latest snapshot |
| `GET`  | `/api/traffic/history` | Paginated history |
| `GET`  | `/api/traffic/stats` | Aggregated statistics |
| `GET`  | `/health` | Health check |

---

## 3️⃣ Frontend Setup

```bash
cd frontend

# Install dependencies
npm install

# Create env file
echo "VITE_API_URL=http://localhost:5000" > .env
echo "VITE_SOCKET_URL=http://localhost:5000" >> .env

# Development server
npm run dev
# Opens at http://localhost:5173

# Production build
npm run build
npm run preview
```

---

## 4️⃣ ESP32 Firmware

### Hardware Wiring

```
ESP32 GPIO → LED (with 220Ω resistor)

Lane 1:
  GPIO 25 → RED    LED → GND
  GPIO 26 → YELLOW LED → GND
  GPIO 27 → GREEN  LED → GND

Lane 2:
  GPIO 14 → RED    LED → GND
  GPIO 12 → YELLOW LED → GND
  GPIO 13 → GREEN  LED → GND
```

### Arduino IDE Setup

1. Install ESP32 board package:
   - File → Preferences → Board Manager URLs:
   - `https://raw.githubusercontent.com/espressif/arduino-esp32/gh-pages/package_esp32_index.json`

2. Install libraries (Library Manager):
   - `PubSubClient` by Nick O'Leary
   - `ArduinoJson` by Benoit Blanchon

3. Edit `traffic_control.ino`:
   ```cpp
   const char* WIFI_SSID     = "YOUR_WIFI_SSID";
   const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
   const char* MQTT_BROKER   = "192.168.x.x";  // Backend server IP
   ```

4. Select **ESP32 Dev Module** → Upload

---

## 🧮 Algorithms

### Density Calculation
```
density = weighted_vehicles / lane_capacity

weights: car=1.0, bike=0.5, bus=2.5, truck=2.0
```

### Adaptive Green Time
```
green_time = BASE_GREEN + (density × EXTRA_TIME)
           = 10 + (density × 30)
           → clamped to [5, 60] seconds
```

### Emergency Override
```
IF emergency_detected:
  emergency_lane → green_time = 60s
  all_other_lanes → green_time = 5s (minimum)
```

---

## 📡 MQTT Topics

| Topic | Direction | Payload |
|-------|-----------|---------|
| `traffic/signal` | Server → ESP32 | `{"lane1": 25, "lane2": 10, "emergency": false}` |
| `traffic/data` | ESP32 → Server | Raw sensor data |
| `traffic/status` | ESP32 → Server | Device heartbeat |

---

## 🔧 MQTT Broker (Mosquitto) Setup

**Install:**
```bash
# Ubuntu/Debian
sudo apt install mosquitto mosquitto-clients

# macOS
brew install mosquitto

# Windows – download from mosquitto.org
```

**Config (`/etc/mosquitto/mosquitto.conf`):**
```conf
listener 1883
allow_anonymous true
```

**Start:**
```bash
sudo systemctl start mosquitto   # Linux
mosquitto -c /etc/mosquitto/mosquitto.conf   # Manual
```

**Test:**
```bash
# Subscribe (terminal 1)
mosquitto_sub -t traffic/signal -v

# Publish test (terminal 2)
mosquitto_pub -t traffic/signal -m '{"lane1":20,"lane2":15,"emergency":false}'
```

---

## 🌐 Running Everything Together

```bash
# Terminal 1 – MongoDB
mongod

# Terminal 2 – MQTT Broker
mosquitto

# Terminal 3 – Backend
cd backend && npm run dev

# Terminal 4 – Frontend
cd frontend && npm run dev

# Terminal 5 – AI Pipeline
cd ai && source .venv/bin/activate
python main.py --source 0 --preview

# Upload ESP32 firmware from Arduino IDE
```

---

## 🚀 Performance Tips

| Optimization | Detail |
|---|---|
| Use `yolov8n.pt` | Fastest nano model, good for CPU |
| Set `imgsz=320` | Halves inference time vs 640 |
| `process_every_n=3` | Skip 2/3 frames, keeps pipeline smooth |
| EMA smoothing | Prevents jitter in density readings |
| MongoDB indexes | `createdAt`, `emergency` indexed for fast queries |
| Socket.io | WebSocket transport only (skip polling) |

---

## 🧩 Extending the System

### Add a 3rd Camera/Lane
```python
# main.py
cfg["num_lanes"] = 3
cfg["lane_capacities"] = [20, 20, 20]
```

```javascript
// ESP32 – add Lane 3 pins
const LanePins LANES[3] = {
  { 25, 26, 27 },
  { 14, 12, 13 },
  { 32, 33, 34 },   // Lane 3
};
```

### Enable Future Traffic Prediction
```python
# Optional: install scikit-learn
# density.py – add rolling prediction
from sklearn.linear_model import LinearRegression
```

---

## 📊 API Response Examples

**POST /api/traffic** (from AI):
```json
{
  "car": 5, "bike": 3, "bus": 1, "truck": 2,
  "total": 11, "density": 0.55,
  "green_time": 26, "emergency": false,
  "lanes": [
    {"lane_id": 0, "density": 0.62, "congestion": "heavy", "vehicle_count": 7},
    {"lane_id": 1, "density": 0.32, "congestion": "moderate", "vehicle_count": 4}
  ]
}
```

**GET /api/traffic/stats**:
```json
{
  "period": "last_hour",
  "stats": {
    "avgDensity": 0.48,
    "avgGreenTime": 24,
    "avgVehicles": 9,
    "maxVehicles": 23,
    "vehicleTypes": {"car": 1240, "bike": 580, "bus": 95, "truck": 140},
    "emergencyCount": 2,
    "totalSnapshots": 3600
  }
}
```

---

## 🏗️ Production Deployment

### Docker Compose (coming soon)
```yaml
services:
  mongo:     image: mongo:7
  mosquitto: image: eclipse-mosquitto
  backend:   build: ./backend
  frontend:  build: ./frontend
```

### Environment Checklist
- [ ] MongoDB Atlas or secured local instance
- [ ] Mosquitto with authentication enabled
- [ ] CORS restricted to production domain
- [ ] `NODE_ENV=production`
- [ ] HTTPS/WSS for frontend
- [ ] PM2 for Node.js process management

---

## 📄 License
MIT License – free to use, modify, and distribute.
