import traci
import os

# Set SUMO_HOME if not set (adjust as needed for user environment)
if 'SUMO_HOME' not in os.environ:
    os.environ['SUMO_HOME'] = r'C:\Program Files (x86)\Eclipse\Sumo' # Standard path, might need adjustment

sumo_cfg = r'd:\Zhahi Clinet Projects\smart-traffic-system\open-street-map-inselam\map\osm.sumocfg'
sumo_cmd = ["sumo", "-c", sumo_cfg]

try:
    traci.start(sumo_cmd)
    tls_ids = traci.trafficlight.getIDList()
    print("Found Traffic Light IDs:")
    for tid in tls_ids:
        print(f" - {tid}")
    traci.close()
except Exception as e:
    print(f"Error: {e}")
