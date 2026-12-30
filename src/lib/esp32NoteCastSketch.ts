export type EspPresetId = 'numbers50' | 'cards50' | 'words50';

export const ESP32_PRESET_NUMBERS_50: string[] = Array.from({ length: 50 }, (_, i) =>
  String(i + 1).padStart(2, '0')
);

export const ESP32_PRESET_CARDS_50: string[] = [
  'AS', '2S', '3S', '4S', '5S', '6S', '7S', '8S', '9S', '10S', 'JS', 'QS', 'KS',
  'AH', '2H', '3H', '4H', '5H', '6H', '7H', '8H', '9H', '10H', 'JH', 'QH', 'KH',
  'AD', '2D', '3D', '4D', '5D', '6D', '7D', '8D', '9D', '10D', 'JD', 'QD', 'KD',
  'AC', '2C', '3C', '4C', '5C', '6C', '7C', '8C', '9C', '10C', 'JC',
];

export const ESP32_PRESET_WORDS_50: string[] = [
  'LION', 'TIGER', 'ELEPHANT', 'DOG', 'CAT', 'HORSE', 'EAGLE', 'SHARK', 'PANDA', 'WOLF',
  'DELHI', 'MUMBAI', 'GOA', 'JAIPUR', 'PUNE', 'LONDON', 'PARIS', 'DUBAI', 'TOKYO', 'ROME',
  'RED', 'BLUE', 'GREEN', 'YELLOW', 'BLACK', 'WHITE', 'GOLD', 'PINK', 'ORANGE', 'PURPLE',
  'MANGO', 'APPLE', 'BANANA', 'PIZZA', 'COFFEE', 'TEA', 'PHONE', 'WATCH', 'CAR', 'BIKE',
  'HEART', 'STAR', 'SUN', 'MOON', 'TREE', 'HOUSE', 'ROSE', 'RING', 'BOOK', 'KEY',
];

export function formatEspSsid(indexZeroBased: number, value: string, prefix = ''): string {
  const clean = (s: string, maxLen: number) =>
    s
      .normalize('NFKD')
      .replace(/[^\x20-\x7E]/g, '')
      .replace(/\s+/g, '_')
      .replace(/[^a-zA-Z0-9._-]/g, '')
      .replace(/_+/g, '_')
      .replace(/^[_-]+|[_-]+$/g, '')
      .slice(0, maxLen);

  const p = clean(prefix, 8);
  const num = indexZeroBased < 0 ? '00' : String(indexZeroBased + 1).padStart(2, '0');
  const v = clean(value, 22) || (indexZeroBased < 0 ? 'WAITING' : num);
  return clean(p ? `${p}_${num}_${v}` : `${num}_${v}`, 31);
}

/**
 * Generates a complete, compilable ESP32 Arduino sketch (.ino) that:
 * 1) Polls the magician's live erased note from `<origin>/api/notecast/esp32`
 * 2) Broadcasts ALL 50 values simultaneously as visible Wi-Fi network names (SSIDs)
 *    using 802.11 raw beacon frames (esp_wifi_80211_tx) + puts the live erased note in Slot 00.
 */
export function generateEsp32NoteCastSketch(options: {
  serverOrigin: string;
  espSlots: string[];
  espPrefix: string;
}): string {
  const baseUrl = (options.serverOrigin || 'https://m01.in').replace(/\/+$/, '');
  const endpoint = `${baseUrl}/api/notecast/esp32`;
  const slots = Array.from({ length: 50 }, (_, i) =>
    formatEspSsid(i, options.espSlots[i] || String(i + 1).padStart(2, '0'), options.espPrefix)
  );
  const slotLines = slots.map((s) => `  "${s.replace(/"/g, '\\"')}"`).join(',\n');

  return `/*
 * NoteCast ESP32 — 50 Wi-Fi Values + Live Erased Notepad Broadcaster
 * Generated for: ${endpoint}
 *
 * Setup (Arduino IDE):
 * 1. Board: "ESP32 Dev Module" (ESP32 Arduino Core 2.x or 3.x)
 * 2. Enter your mobile hotspot Wi-Fi name & password below.
 * 3. Upload -> Open Serial Monitor @ 115200 baud.
 *
 * What it broadcasts:
 * - Slot 00 (top of Wi-Fi scan list): Live erased note from /nc
 * - Slots 01 to 50: All 50 configured Wi-Fi values simultaneously
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <WiFiClientSecure.h>
#include "esp_wifi.h"

// ---- Configure your hotspot (do NOT commit real passwords) ----
const char* WIFI_SSID     = "YOUR_WIFI_SSID";
const char* WIFI_PASSWORD = "YOUR_WIFI_PASSWORD";
const char* API_URL       = "${endpoint}";
const unsigned long POLL_INTERVAL_MS = 2000;
const uint8_t BROADCAST_CHANNEL = 6;

// Total SSIDs = 1 live erased note (Slot 00) + 50 values (Slots 01-50)
const int TOTAL_VALUES = 50;
String liveSlot0 = "${formatEspSsid(-1, 'WAITING', options.espPrefix)}";
String valueSsids[TOTAL_VALUES] = {
${slotLines}
};

// Minimal 802.11 Beacon frame template (bytes 0..37 fixed header + SSID tag 0x00)
uint8_t beaconPacket[128] = {
  0x80, 0x00, 0x00, 0x00,             // Frame control (Beacon), Duration
  0xff, 0xff, 0xff, 0xff, 0xff, 0xff, // Destination: broadcast
  0xde, 0xad, 0xbe, 0xef, 0x00, 0x01, // Source MAC (changed per slot)
  0xde, 0xad, 0xbe, 0xef, 0x00, 0x01, // BSSID (changed per slot)
  0x00, 0x00,                         // Sequence number
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, // Timestamp
  0x64, 0x00,                         // Beacon interval (100 TU)
  0x11, 0x04                          // Capabilities
};

unsigned long lastPollMs = 0;
unsigned long lastBeaconMs = 0;
int beaconIdx = -1; // -1 => liveSlot0, 0..49 => valueSsids[i]

// Tiny JSON string field extractor (no extra library needed)
String extractJsonString(const String& json, const String& key) {
  String needle = "\\"" + key + "\\":\\"";
  int start = json.indexOf(needle);
  if (start < 0) return "";
  start += needle.length();
  int end = json.indexOf("\\"", start);
  if (end < 0) return "";
  return json.substring(start, end);
}

// Parse JSON string array values into valueSsids[0..49]
void parseSsidArray(const String& json) {
  int arrKey = json.indexOf("\\"ssids\\":[");
  if (arrKey < 0) return;
  int pos = json.indexOf('[', arrKey) + 1;
  int idx = 0;
  while (idx < TOTAL_VALUES) {
    int q1 = json.indexOf('\\"', pos);
    if (q1 < 0) break;
    int q2 = json.indexOf('\\"', q1 + 1);
    if (q2 < 0) break;
    int closeBracket = json.indexOf(']', pos);
    if (closeBracket >= 0 && closeBracket < q1) break;
    String item = json.substring(q1 + 1, q2);
    if (item.length() > 31) item = item.substring(0, 31);
    valueSsids[idx++] = item;
    pos = q2 + 1;
  }
}

void sendBeaconForSsid(const String& ssidRaw, uint8_t macSlot) {
  String ssid = ssidRaw.length() > 31 ? ssidRaw.substring(0, 31) : ssidRaw;
  int ssidLen = ssid.length();
  if (ssidLen <= 0) return;

  // Unique virtual MAC for each of the 51 networks so phones list ALL 50 values
  beaconPacket[15] = macSlot;
  beaconPacket[21] = macSlot;

  int offset = 36;
  beaconPacket[offset++] = 0x00; // Tag: SSID
  beaconPacket[offset++] = (uint8_t)ssidLen;
  memcpy(&beaconPacket[offset], ssid.c_str(), ssidLen);
  offset += ssidLen;

  // Supported rates tag
  uint8_t rates[] = { 0x01, 0x08, 0x82, 0x84, 0x8b, 0x96, 0x0c, 0x12, 0x18, 0x24 };
  memcpy(&beaconPacket[offset], rates, sizeof(rates));
  offset += sizeof(rates);

  // DS Parameter Set (channel)
  beaconPacket[offset++] = 0x03;
  beaconPacket[offset++] = 0x01;
  beaconPacket[offset++] = BROADCAST_CHANNEL;

  esp_wifi_80211_tx(WIFI_IF_AP, beaconPacket, offset, false);
}

void pollLiveNoteFromServer() {
  if (WiFi.status() != WL_CONNECTED) return;

  WiFiClientSecure client;
  client.setInsecure(); // Works across TLS cert rotations on lightweight ESP32
  HTTPClient http;
  http.setTimeout(3500);

  if (http.begin(client, API_URL)) {
    int code = http.GET();
    if (code == 200) {
      String body = http.getString();
      String s0 = extractJsonString(body, "ssid0");
      if (s0.length() > 0) {
        liveSlot0 = s0.length() > 31 ? s0.substring(0, 31) : s0;
      }
      parseSsidArray(body);
      Serial.print("[NoteCast] Slot 00 => ");
      Serial.println(liveSlot0);
    }
    http.end();
  }
}

void setup() {
  Serial.begin(115200);
  delay(300);

  WiFi.mode(WIFI_AP_STA);
  WiFi.softAP("00_NOTECAST", "", BROADCAST_CHANNEL, 0, 1);

  if (String(WIFI_SSID) != "YOUR_WIFI_SSID") {
    WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
    Serial.print("Connecting to hotspot");
    unsigned long t0 = millis();
    while (WiFi.status() != WL_CONNECTED && millis() - t0 < 10000) {
      delay(300);
      Serial.print(".");
    }
    Serial.println(WiFi.status() == WL_CONNECTED ? " Connected!" : " Offline (using built-in 50 values)");
  } else {
    Serial.println("Offline demo mode — broadcasting 50 built-in Wi-Fi values.");
  }

  esp_wifi_set_channel(BROADCAST_CHANNEL, WIFI_SECOND_CHAN_NONE);
}

void loop() {
  unsigned long now = millis();

  // Broadcast rotating beacons rapidly (~2ms each -> full 51-network sweep ~100ms)
  if (now - lastBeaconMs >= 2) {
    lastBeaconMs = now;
    if (beaconIdx < 0) {
      sendBeaconForSsid(liveSlot0, 0);
    } else {
      sendBeaconForSsid(valueSsids[beaconIdx], (uint8_t)(beaconIdx + 1));
    }
    beaconIdx++;
    if (beaconIdx >= TOTAL_VALUES) beaconIdx = -1;
  }

  // Poll server for latest erased spectator note every 2 seconds
  if (now - lastPollMs >= POLL_INTERVAL_MS) {
    lastPollMs = now;
    pollLiveNoteFromServer();
  }
}
`;
}
