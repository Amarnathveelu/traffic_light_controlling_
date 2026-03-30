/**
 * traffic_control.ino
 * ESP32 Smart Traffic Light Controller
 * Receives MQTT signal timings → drives RGB LEDs per lane
 *
 * Hardware:
 *   Lane 1: RED=GPIO 25, YELLOW=GPIO 26, GREEN=GPIO 27
 *   Lane 2: RED=GPIO 14, YELLOW=GPIO 12, GREEN=GPIO 13
 *
 * Libraries: WiFi.h, PubSubClient, ArduinoJson
 */

#include <WiFi.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>

// ─── WiFi Credentials ────────────────────────────────────────────────────────
const char* WIFI_SSID     = "YOUR_SSID";
const char* WIFI_PASSWORD = "YOUR_PASSWORD";

// ─── MQTT Broker ─────────────────────────────────────────────────────────────
const char* MQTT_BROKER   = "192.168.1.100";   // IP of your broker
const int   MQTT_PORT     = 1883;
const char* MQTT_CLIENT   = "esp32-traffic-01";
const int   JUNCTION_ID   = 1;   // Change this for each physical junction
char topic_signal[64];
const char* TOPIC_STATUS  = "traffic/status";

// ─── Pin Definitions ─────────────────────────────────────────────────────────
#define NUM_LANES 2

struct LanePins {
  uint8_t red;
  uint8_t yellow;
  uint8_t green;
};

const LanePins LANES[NUM_LANES] = {
  { 25, 26, 27 },  // Lane 1
  { 14, 12, 13 },  // Lane 2
};

// ─── State ───────────────────────────────────────────────────────────────────
struct LaneState {
  int  greenTime  = 20;
  int  yellowTime = 3;
  int  redTime    = 5;
  bool emergency  = false;
};

LaneState laneStates[NUM_LANES];
bool     emergencyActive     = false;
int      emergencyLane       = -1;
bool     newDataAvailable    = false;

// Timing
unsigned long cycleStart = 0;
int currentLane = 0;
enum Phase { PHASE_GREEN, PHASE_YELLOW, PHASE_RED };
Phase currentPhase = PHASE_GREEN;
unsigned long phaseStart = 0;
int phaseDuration = 0;

WiFiClient   wifiClient;
PubSubClient mqttClient(wifiClient);

// ─── Helper: set all pins for a lane ─────────────────────────────────────────
void setLight(int lane, bool r, bool y, bool g) {
  digitalWrite(LANES[lane].red,    r ? HIGH : LOW);
  digitalWrite(LANES[lane].yellow, y ? HIGH : LOW);
  digitalWrite(LANES[lane].green,  g ? HIGH : LOW);
}

void allRed() {
  for (int i = 0; i < NUM_LANES; i++) setLight(i, HIGH, LOW, LOW);
}

// ─── MQTT callback ───────────────────────────────────────────────────────────
void onMqttMessage(char* topic, byte* payload, unsigned int length) {
  Serial.printf("[MQTT] %s: ", topic);

  StaticJsonDocument<512> doc;
  DeserializationError err = deserializeJson(doc, payload, length);
  if (err) {
    Serial.println("JSON parse error");
    return;
  }

  // Parse lane timings
  for (int i = 0; i < NUM_LANES; i++) {
    char key[10];
    snprintf(key, sizeof(key), "lane%d", i + 1);
    if (doc.containsKey(key)) {
      laneStates[i].greenTime = constrain((int)doc[key], 5, 60);
    }
  }

  emergencyActive = doc["emergency"] | false;
  emergencyLane   = doc["emergency_lane"] | -1;

  newDataAvailable = true;
  serializeJson(doc, Serial);
  Serial.println();
}

// ─── WiFi connect ─────────────────────────────────────────────────────────────
void connectWiFi() {
  Serial.printf("Connecting to WiFi: %s", WIFI_SSID);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  int attempts = 0;
  while (WiFi.status() != WL_CONNECTED && attempts < 20) {
    delay(500);
    Serial.print(".");
    attempts++;
  }
  if (WiFi.status() == WL_CONNECTED) {
    Serial.printf("\nWiFi connected! IP: %s\n", WiFi.localIP().toString().c_str());
  } else {
    Serial.println("\nWiFi FAILED – running in offline mode");
  }
}

// ─── MQTT connect ─────────────────────────────────────────────────────────────
bool connectMQTT() {
  if (mqttClient.connected()) return true;
  Serial.printf("Connecting to MQTT %s:%d…", MQTT_BROKER, MQTT_PORT);
  if (mqttClient.connect(MQTT_CLIENT)) {
    Serial.println(" connected!");
    mqttClient.subscribe(topic_signal);
    // Announce online status
    mqttClient.publish(TOPIC_STATUS, "{\"status\":\"online\",\"device\":\"esp32-traffic-01\"}");
    return true;
  }
  Serial.printf(" failed, rc=%d\n", mqttClient.state());
  return false;
}

// ─── Signal cycle FSM ─────────────────────────────────────────────────────────
void runSignalCycle() {
  unsigned long now = millis();

  if (now - phaseStart < (unsigned long)phaseDuration) return;

  // Move to next phase / lane
  if (currentPhase == PHASE_GREEN) {
    // GREEN → YELLOW
    setLight(currentLane, LOW, HIGH, LOW);
    currentPhase  = PHASE_YELLOW;
    phaseDuration = laneStates[currentLane].yellowTime * 1000;
    phaseStart    = now;
  }
  else if (currentPhase == PHASE_YELLOW) {
    // YELLOW → all RED (clearance)
    allRed();
    currentPhase  = PHASE_RED;
    phaseDuration = 2000;   // 2s all-red safety
    phaseStart    = now;
  }
  else {
    // RED → next lane GREEN
    currentLane   = (currentLane + 1) % NUM_LANES;

    // Emergency override: jump to emergency lane
    if (emergencyActive && emergencyLane >= 0 && emergencyLane < NUM_LANES) {
      currentLane = emergencyLane;
    }

    allRed();
    setLight(currentLane, LOW, LOW, HIGH);
    currentPhase  = PHASE_GREEN;
    phaseDuration = laneStates[currentLane].greenTime * 1000;
    phaseStart    = now;

    Serial.printf("[Signal] Lane %d GREEN for %ds\n", currentLane + 1, laneStates[currentLane].greenTime);
  }
}

// ─── Setup ───────────────────────────────────────────────────────────────────
void setup() {
  Serial.begin(115200);
  Serial.println("\n🚦 ESP32 Smart Traffic Controller starting…");

  // Format junction specific topic
  snprintf(topic_signal, sizeof(topic_signal), "traffic/junction/%d/signal", JUNCTION_ID);
  Serial.printf("Targeting Junction: %d | Subscribing to: %s\n", JUNCTION_ID, topic_signal);

  // Init GPIO
  for (int i = 0; i < NUM_LANES; i++) {
    pinMode(LANES[i].red,    OUTPUT);
    pinMode(LANES[i].yellow, OUTPUT);
    pinMode(LANES[i].green,  OUTPUT);
  }
  allRed();

  connectWiFi();

  mqttClient.setServer(MQTT_BROKER, MQTT_PORT);
  mqttClient.setCallback(onMqttMessage);
  mqttClient.setKeepAlive(30);
  mqttClient.setBufferSize(512);

  connectMQTT();

  // Start first cycle
  phaseStart    = millis();
  phaseDuration = laneStates[0].greenTime * 1000;
  setLight(0, LOW, LOW, HIGH);   // Lane 1 green first
  currentLane  = 0;
  currentPhase = PHASE_GREEN;

  Serial.println("Setup complete.");
}

// ─── Loop ────────────────────────────────────────────────────────────────────
void loop() {
  // Reconnect if needed
  if (WiFi.status() != WL_CONNECTED) {
    connectWiFi();
  }
  if (!mqttClient.connected()) {
    static unsigned long lastRetry = 0;
    if (millis() - lastRetry > 5000) {
      lastRetry = millis();
      connectMQTT();
    }
  }

  mqttClient.loop();
  runSignalCycle();

  delay(10);
}
