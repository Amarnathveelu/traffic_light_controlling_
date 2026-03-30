import traci

# Junction IDs
junction_map = {
    'cluster_13137112998_2602360707_2602360708_320892972_#1more': 1, # J1
    'cluster_2602360712_2602360715_499346_554173859_#1more': 2,    # J2
    'cluster_11139962076_13623252237_13623252239_4291555545_#2more': 3, # J3
    '564634': 4   # J4
}


def get_vehicle_types_at_lane(lane):

    vehicles = traci.lane.getLastStepVehicleIDs(lane)

    type_count = {
        "car": 0,
        "truck": 0,
        "motorcycle": 0,
        "bus": 0
    }

    for veh in vehicles:

        vclass = traci.vehicle.getVehicleClass(veh)

        if vclass == "passenger":
            type_count["car"] += 1

        elif vclass == "truck":
            type_count["truck"] += 1

        elif vclass == "motorcycle":
            type_count["motorcycle"] += 1

        elif vclass == "bus":
            type_count["bus"] += 1

    return type_count



def analyze_junction(tls_id):

    result = {
        "car": 0,
        "truck": 0,
        "motorcycle": 0,
        "bus": 0
    }

    # Instead of junction.getIncomingEdges which crashes if ID is purely a TLS or invalid,
    # we first try to get the lanes controlled by the traffic light directly.
    lanes = set()
    try:
        links = traci.trafficlight.getControlledLinks(tls_id)
        for phase_links in links:
            if not phase_links: continue
            for link in phase_links:
                if link and len(link) > 0 and not link[0].startswith(":"):
                    lanes.add(link[0])
    except traci.exceptions.TraCIException:
        # Fallback to standard junction checking if it's not a TLS
        try:
            edges = traci.junction.getIncomingEdges(tls_id)
            for edge in edges:
                if edge.startswith(":"):
                    continue
                lane_count = traci.edge.getLaneNumber(edge)
                for i in range(lane_count):
                    lanes.add(f"{edge}_{i}")
        except traci.exceptions.TraCIException:
            # If neither TLS nor Junction exists, return 0 to ignore it quietly
            return 0, result

    for lane_id in lanes:

        vehicles = traci.lane.getLastStepVehicleIDs(lane_id)

        for veh in vehicles:

            vclass = traci.vehicle.getVehicleClass(veh)

            if vclass == "passenger":
                result["car"] += 1

            elif vclass == "truck":
                result["truck"] += 1

            elif vclass == "motorcycle":
                result["motorcycle"] += 1

            elif vclass == "bus":
                result["bus"] += 1

    total = sum(result.values())

    return total, result

def analyze_all_junctions():

    junction_results = {}

    # Automatically find all traffic lights, falling back to JUNCTIONS if needed
    try:
        tls_ids = traci.trafficlight.getIDList()
        # If no TLS, fallback to the hardcoded top ones
        junctions_to_check = tls_ids if len(tls_ids) > 0 else junction_map.keys()
    except Exception:
        junctions_to_check = junction_map

    for j in junctions_to_check:

        total, types = analyze_junction(j)

        junction_results[j] = {
            "total": total,
            "types": types
        }

    return junction_results


def find_max_junction(data):

    max_junction = None
    max_value = -1

    for j in data:

        if data[j]["total"] > max_value:
            max_value = data[j]["total"]
            max_junction = j

    return max_junction