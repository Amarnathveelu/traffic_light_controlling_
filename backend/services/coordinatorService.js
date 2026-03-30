/**
 * services/coordinatorService.js
 * Central logic for coordinated traffic signals (J1-J4).
 */

const mqttClient = require("../mqtt/client");

class CoordinatorService {
  constructor() {
    this.io = null;
    this.junctions = {
      1: { phase: "red", timeLeft: 0, density: 0 },
      2: { phase: "red", timeLeft: 0, density: 0 },
      3: { phase: "red", timeLeft: 0, density: 0 },
      4: { phase: "red", timeLeft: 0, density: 0 },
    };
    this.activeJid = 1;
    this.currentPhase = "green"; // green, yellow, red
    this.phaseTimeLeft = 30;
    
    this.BASE_GREEN = 15;
    this.MAX_EXTRA_GREEN = 45;
    this.YELLOW_TIME = 5;
  }

  init(io) {
    this.io = io;
    console.log("[SIGNAL] Coordinated Signal Service Initiated.");
    this.junctions[this.activeJid].phase = "green";
    this.junctions[this.activeJid].timeLeft = this.phaseTimeLeft;

    // Tick every second
    setInterval(() => this.tick(), 1000);
  }

  updateDensity(jid, density) {
    if (this.junctions[jid]) {
      this.junctions[jid].density = density;
    }
  }

  tick() {
    this.phaseTimeLeft--;

    if (this.phaseTimeLeft <= 0) {
      this.advanceState();
    }

    // Sync all junction objects and publish to MQTT
    [1, 2, 3, 4].forEach(id => {
      if (id === this.activeJid) {
        this.junctions[id].phase = this.currentPhase;
        this.junctions[id].timeLeft = this.phaseTimeLeft;
      } else {
        this.junctions[id].phase = "red";
        this.junctions[id].timeLeft = 0;
      }

      // Publish coordinated signal to MQTT for hardware (e.g., ESP32)
      mqttClient.publishSignal({
        phase: this.junctions[id].phase,
        timeLeft: this.junctions[id].timeLeft,
        junction_id: id
      }, id);
    });

    // Broadcast update
    if (this.io) {
      this.io.emit("signal_update", {
        junction_states: this.junctions,
        active_junction: this.activeJid
      });
    }
  }

  advanceState() {
    if (this.currentPhase === "green") {
      // Transition to Yellow
      this.currentPhase = "yellow";
      this.phaseTimeLeft = this.YELLOW_TIME;
    } else if (this.currentPhase === "yellow") {
      // Transition to next Junction Green
      this.activeJid = this.activeJid >= 4 ? 1 : this.activeJid + 1;
      this.currentPhase = "green";
      
      // Calculate adaptive green time based on density
      const density = this.junctions[this.activeJid].density || 0;
      this.phaseTimeLeft = Math.round(this.BASE_GREEN + (density * this.MAX_EXTRA_GREEN));
      console.log(`[COORD] Switching to J${this.activeJid} for ${this.phaseTimeLeft}s (Density: ${density.toFixed(2)})`);
    }
  }

  getGlobalState() {
    return {
      junction_states: this.junctions,
      active_junction: this.activeJid,
      current_phase: this.currentPhase,
      time_left: this.phaseTimeLeft
    };
  }
}

module.exports = new CoordinatorService();
