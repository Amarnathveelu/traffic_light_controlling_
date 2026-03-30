# import traci

# sumoCmd = ["sumo-gui", "-c", "osm.sumocfg"]
# traci.start(sumoCmd)

# tls_id = "cluster_1822422642_1822422645_40386708_9177065069_#1more"

# lanes = traci.trafficlight.getControlledLanes(tls_id)

# print("Controlled Lanes:")
# for lane in lanes:
#     print(lane)

# traci.close()    


import traci
traci.start(["sumo-gui", "-c", "osm.sumocfg"])

print(traci.trafficlight.getIDList())

traci.close()