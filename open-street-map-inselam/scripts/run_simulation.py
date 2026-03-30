import traci
import requests
import time
import threading
import os
import paho.mqtt.client as mqtt
from junction_vehicle_analyzer import analyze_all_junctions, junction_map
from traffic_control import control_traffic

# Configuration
API_URL = "http://localhost:5000/api/traffic"
# Updated with user-provided path
SUMO_HOME = r'E:\sumo_gui'
sumo_binary = os.path.join(SUMO_HOME, 'bin', 'sumo-gui.exe') # Using gui version for better visualization

# Fallback if gui is not there, use sumo.exe
if not os.path.exists(sumo_binary):
    sumo_binary = os.path.join(SUMO_HOME, 'bin', 'sumo.exe')

# If the binary doesn't exist, just use the command name and hope it's in PATH
if not os.path.exists(sumo_binary):
    sumo_binary = "sumo-gui"

SUMO_CMD = [sumo_binary, "-c", "../map/osm.sumocfg"]
MQTT_BROKER = "localhost" 

# Global override state
overrides = {}

def on_message(client, userdata, msg):
    try:
        topic = msg.topic 
        junction_id = int(topic.split('/')[2])
        command = msg.payload.decode() 
        
        sumo_id = None
        for sid, mapped_id in junction_map.items():
            if mapped_id == junction_id:
                sumo_id = sid
                break
        
        if sumo_id:
            overrides[sumo_id] = {
                "command": command,
                "timestamp": time.time()
            }
            print(f"🎮 Manual Override received for Junction {junction_id}: {command}")
    except Exception as e:
        print(f" MQTT Callback Error: {e}")

# Global state for rotational mode
rotational_idx = 0
last_rotation_time = 0

def run():
    global rotational_idx, last_rotation_time
    print("🚀 Starting Salem SUMO Simulation with Dashboard Sync...")
    
    # Start MQTT Subscriber Thread (Non-blocking)
    client = mqtt.Client(mqtt.CallbackAPIVersion.VERSION2)
    client.on_message = on_message
    try:
        client.connect(MQTT_BROKER, 1883, 60)
        client.subscribe("traffic/junction/+/signal")
        client.loop_start()
        print(f"📡 Connected to MQTT Broker: {MQTT_BROKER}")
    except Exception as e:
        print(f"⚠️ MQTT connection failed: {e}")

    try:
        print(f"🛠️ Using SUMO binary: {sumo_binary}")
        traci.start(SUMO_CMD)
    except Exception as e:
        print(f"❌ Error starting SUMO: {e}")
        return

    step = 0
    while traci.simulation.getMinExpectedNumber() > 0:
        traci.simulationStep()
        step += 1

        # 1. Apply Manual Overrides (Highest Priority)
        for sumo_id, ovr in list(overrides.items()):
            if time.time() - ovr["timestamp"] > 60:
                del overrides[sumo_id]
                continue
            if ovr["command"] == "GREEN":
                traci.trafficlight.setPhase(sumo_id, 0)
            elif ovr["command"] == "RED":
                traci.trafficlight.setPhase(sumo_id, 2)

        # 2. Dynamic Control Logic (Every ~1 second)
        if step % 10 == 0:
            data = analyze_all_junctions()
            all_low = True
            
            # Check for high traffic first
            max_j_id = None
            max_val = -1
            
            for sid, j_info in data.items():
                if sid in junction_map:
                    if j_info["total"] >= 2: all_low = False
                    if j_info["total"] > max_val:
                        max_val = j_info["total"]
                        max_j_id = sid

            # DECISION MODE
            if all_low:
                # ROTATIONAL MODE
                if time.time() - last_rotation_time > 15:
                    rotational_idx = (rotational_idx + 1) % 4
                    last_rotation_time = time.time()
                
                print(f"🔄 Rotational Mode: Junction {rotational_idx + 1} is Active")
                for sid, mapped_id in junction_map.items():
                    if mapped_id == rotational_idx + 1:
                        traci.trafficlight.setPhase(sid, 0) # Green
                    else:
                        traci.trafficlight.setPhase(sid, 2) # Red
            elif max_j_id:
                # PRIORITY MODE (Dynamic Green Time)
                count = data[max_j_id]["total"]
                green_time = 15
                if count > 20: green_time = 60
                elif count > 5: green_time = 30
                
                print(f"⚡ Priority Mode: Junction {junction_map[max_j_id]} Green for {green_time}s (Count: {count})")
                traci.trafficlight.setPhase(max_j_id, 0)
                traci.trafficlight.setPhaseDuration(max_j_id, green_time)

            # 3. Synchronize with Dashboard API
            for sid, j_info in data.items():
                if sid in junction_map:
                    mapped_id = junction_map[sid]
                    total = j_info["total"]
                    
                    # Calculate green time for dashboard display
                    g_time = 15
                    if total > 20: g_time = 60
                    elif total > 5: g_time = 30
                    if all_low: g_time = 15

                    payload = {
                        "junction_id": mapped_id,
                        "car":   j_info["types"]["car"],
                        "bike":  j_info["types"]["motorcycle"],
                        "bus":   j_info["types"]["bus"],
                        "truck": j_info["types"]["truck"],
                        "total": total,
                        "density": min(1.0, total / 25.0),
                        "green_time": g_time,
                        "source": "sumo",
                        "signal_plan": {
                            "lanes": [{"lane_id": 0, "green_time": g_time}]
                        }
                    }
                    try:
                        requests.post(API_URL, json=payload, timeout=0.2)
                    except: pass

        if step % 100 == 0:
            print(f"⏱️ Step {step} | Simulating Salem Traffic...")

    traci.close()
    print("🏁 Simulation finished.")

if __name__ == "__main__":
    run()