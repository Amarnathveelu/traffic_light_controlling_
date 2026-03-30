import traci
from vehicle_data import get_all_lane_data

def control_traffic(junction_data, max_j):

    tls_ids = traci.trafficlight.getIDList()

    if len(tls_ids) == 0:
        return

    # Look for the max_j among traffic lights
    if max_j in tls_ids:
        # Get total vehicles at the most congested junction
        total_vehicles = junction_data[max_j]["total"]
        
        # If there is significant congestion, prioritize it
        if total_vehicles > 5:
            # We set a specific phase temporarily (e.g., phase 0 is usually main green).
            # Note: Phase maps depend entirely on the specific intersection's tls logic.
            # Here we just force the phase and extend duration as an example of dynamic control.
            
            current_phase = traci.trafficlight.getPhase(max_j)
            
            # If it's already in phase 0, extend its duration dynamically
            if current_phase == 0:
                traci.trafficlight.setPhaseDuration(max_j, 30)
            else:
                # Switch to phase 0 (often main green)
                traci.trafficlight.setPhase(max_j, 0)
                traci.trafficlight.setPhaseDuration(max_j, 30)
                
            print(f">>> Dynamic Signal Control: Junction {max_j} green phase extended due to high traffic ({total_vehicles}).")