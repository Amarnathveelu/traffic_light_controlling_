/**
 * mqtt/client.js
 * MQTT broker client for IoT communication with ESP32.
 */

const mqtt = require("mqtt");

const BROKER_URL = process.env.MQTT_BROKER || "mqtt://localhost:1883";
const USERNAME   = process.env.MQTT_USER    || "";
const PASSWORD   = process.env.MQTT_PASS    || "";

const TOPICS = {
  DATA:   "traffic/data",
  SIGNAL: "traffic/junction/+/signal",
  STATUS: "traffic/status",
};

let client = null;
let ioRef  = null;
let connected = false;

function connect(io) {
  ioRef = io;

  const options = {
    clientId:       `smart-traffic-server-${Date.now()}`,
    clean:          true,
    reconnectPeriod: 5000,
    connectTimeout: 10000,
    ...(USERNAME && { username: USERNAME, password: PASSWORD }),
  };

  client = mqtt.connect(BROKER_URL, options);

  client.on("connect", () => {
    connected = true;
    console.log(`[NET] MQTT connected: ${BROKER_URL}`);
    client.subscribe(TOPICS.DATA, { qos: 1 }, (err) => {
      if (err) console.error("MQTT subscribe error:", err);
      else console.log(`   Subscribed to: ${TOPICS.DATA}`);
    });
  });

  client.on("message", (topic, payload) => {
    try {
      const data = JSON.parse(payload.toString());
      console.log(`[MSG] MQTT message on ${topic}:`, data);

      if (topic === TOPICS.DATA && ioRef) {
        ioRef.emit("mqtt_data", data);
      }
    } catch (e) {
      console.error("MQTT parse error:", e.message);
    }
  });

  client.on("error", (err) => {
    console.warn("MQTT error:", err.message);
  });

  client.on("reconnect", () => {
    console.log("MQTT reconnecting…");
  });

  client.on("close", () => {
    connected = false;
    console.log("MQTT disconnected.");
  });
}

/**
 * Publish signal timing to ESP32.
 * @param {Object} payload  { lane1: 25, lane2: 10, emergency: false }
 * @param {Number} junctionId  Default 1
 */
let lastMqttWarn = 0;
function publishSignal(payload, junctionId = 1) {
  if (!client || !connected) {
    const now = Date.now();
    if (now - lastMqttWarn > 30000) { // Log once every 30s
      console.warn("MQTT not connected – signal not published (throttled).");
      lastMqttWarn = now;
    }
    return;
  }
  const topic = `traffic/junction/${junctionId}/signal`;
  const msg = JSON.stringify(payload);
  client.publish(topic, msg, { qos: 1, retain: false }, (err) => {
    if (err) console.error("MQTT publish error:", err);
    else console.log(`[SEND] Published to ${topic}:`, payload);
  });
}

/**
 * Publish status update.
 */
function publishStatus(status) {
  if (!client || !connected) return;
  client.publish(TOPICS.STATUS, JSON.stringify(status), { qos: 0 });
}

module.exports = { connect, publishSignal, publishStatus, TOPICS };
