import traci

def get_lane_vehicle_count(lane_id):

    count = traci.lane.getLastStepVehicleNumber(lane_id)

    return count


def get_all_lane_data():

    lanes = traci.lane.getIDList()

    data = {}

    for lane in lanes:

        data[lane] = traci.lane.getLastStepVehicleNumber(lane)

    return data