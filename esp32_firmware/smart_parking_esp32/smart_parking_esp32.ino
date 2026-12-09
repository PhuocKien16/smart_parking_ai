/*
 * ============================================================================
 *  SMART PARKING AI - ESP32 FIRMWARE (Arduino IDE)
 *  Môn học: AI & Robotics (Nova Square)
 *  Chức năng:
 *    - Đọc 4 cảm biến hồng ngoại IR cho 4 ô đỗ xe (A1, A2, A3, A4)
 *    - Đọc 2 cảm biến cổng: IR cổng vào (phát hiện xe đến) & IR an toàn (sau barrier)
 *    - Điều khiển Servo SG90/MG90S đóng/mở thanh chắn (có Safe Motion Monitoring)
 *    - Hiển thị LCD 16x2 I2C, LED báo trạng thái ô, Buzzer cảnh báo
 *    - Giao tiếp WiFi (HTTP JSON) với Python AI Server (YOLOv8 + EasyOCR)
 *
 *  Thư viện cần cài trong Arduino IDE (Library Manager):
 *    1. ESP32Servo (by Kevin Harrington)
 *    2. LiquidCrystal I2C (by Frank de Brabander)
 *    3. ArduinoJson (by Benoit Blanchon - bản v6 hoặc v7)
 * ============================================================================
 */

#include <WiFi.h>
#include <HTTPClient.h>
#include <ArduinoJson.h>
#include <Wire.h>
#include <LiquidCrystal_I2C.h>
#include <ESP32Servo.h>

// ======================= CẤU HÌNH WIFI & SERVER =============================
const char* WIFI_SSID     = "TEN_WIFI_CUA_BAN";      // <-- Đổi tên WiFi (2.4GHz)
const char* WIFI_PASSWORD = "MAT_KHAU_WIFI";         // <-- Đổi mật khẩu WiFi

// Địa chỉ IP LAN máy tính chạy Backend FastAPI cổng 8888 (xem bằng lệnh `ipconfig` trên Windows)
const String SERVER_URL   = "http://192.168.1.100:8888"; // <-- Đổi IP LAN máy tính của bạn

// ======================= CẤU HÌNH CHÂN GPIO ESP32 ===========================
// LCD 16x2 I2C: SDA = GPIO 21, SCL = GPIO 22 (mặc định ESP32)
LiquidCrystal_I2C lcd(0x27, 16, 2); // Nếu không lên chữ, đổi 0x27 thành 0x3F

// Servo Barrier
const int PIN_SERVO       = 13;
const int SERVO_CLOSED    = 0;    // Góc đóng thanh chắn (tinh chỉnh theo cơ khí thực tế)
const int SERVO_OPEN      = 90;   // Góc mở thanh chắn

// Cảm biến cổng (Module IR vật cản: LOW = có xe, HIGH = không có xe)
const int PIN_IR_GATE_IN  = 32;   // Trước barrier: kích hoạt AI đọc biển số
const int PIN_IR_SAFE     = 33;   // Ngay dưới/sau barrier: chống kẹt xe (Safe Motion)

// 4 Cảm biến ô đỗ xe A1, A2, A3, A4
const int NUM_SLOTS = 4;
const int PIN_IR_SLOTS[NUM_SLOTS]  = {25, 26, 27, 14};
const int PIN_LED_SLOTS[NUM_SLOTS] = {16, 17, 18, 19}; // LED sáng = Có xe (Đỏ), tắt = Trống

// Còi Buzzer 5V (Active Buzzer)
const int PIN_BUZZER      = 23;

// ======================= BIẾN TRẠNG THÁI HỆ THỐNG ===========================
Servo barrierServo;

bool slotOccupied[NUM_SLOTS] = {false, false, false, false};
bool gateIsOpen              = false;
bool waitingCarToPass        = false;
bool carSeenAtSafeSensor     = false;

unsigned long gateOpenTime     = 0;
unsigned long lastSyncTime     = 0;
unsigned long lastGateTrigger  = 0;
unsigned long lastLcdRefresh   = 0;

const unsigned long SYNC_INTERVAL_MS    = 600;   // Đồng bộ server mỗi 0.6s
const unsigned long GATE_COOLDOWN_MS    = 4000;  // Chống kích hoạt liên tục 4s
const unsigned long GATE_AUTO_CLOSE_MS  = 6000;  // Tự đóng tối đa sau 6s nếu xe không vào
const unsigned long SAFE_CLEAR_DELAY_MS = 1500;  // Đợi 1.5s sau khi xe qua hẳn cảm biến an toàn

unsigned long safeClearTimestamp = 0;

String currentLcdLine1 = "SMART PARKING AI";
String currentLcdLine2 = "Dang ket noi...";

// ======================= HÀM TIỆN ÍCH PHẦN CỨNG =============================

// Đọc cảm biến IR có chống nhiễu (Active LOW = có vật cản)
bool isCarDetected(int pin) {
  int hits = 0;
  for (int i = 0; i < 3; i++) {
    if (digitalRead(pin) == LOW) hits++;
    delay(5);
  }
  return (hits >= 2);
}

void beep(int times, int durationMs = 100) {
  for (int i = 0; i < times; i++) {
    digitalWrite(PIN_BUZZER, HIGH);
    delay(durationMs);
    digitalWrite(PIN_BUZZER, LOW);
    if (i < times - 1) delay(80);
  }
}

void updateLcd(const String& line1, const String& line2) {
  if (line1 == currentLcdLine1 && line2 == currentLcdLine2) return;
  currentLcdLine1 = line1;
  currentLcdLine2 = line2;
  lcd.clear();
  lcd.setCursor(0, 0);
  lcd.print(line1.substring(0, 16));
  lcd.setCursor(0, 1);
  lcd.print(line2.substring(0, 16));
}

int countEmptySlots() {
  int empty = 0;
  for (int i = 0; i < NUM_SLOTS; i++) {
    if (!slotOccupied[i]) empty++;
  }
  return empty;
}

void showIdleLcd() {
  int empty = countEmptySlots();
  String l1 = "TRONG: " + String(empty) + "/" + String(NUM_SLOTS) + " O";
  String l2 = "O:";
  for (int i = 0; i < NUM_SLOTS; i++) {
    l2 += " A" + String(i + 1) + (slotOccupied[i] ? "X" : "O"); // O = Trong, X = Co xe
  }
  updateLcd(l1, l2);
}

void openBarrier(const String& line1, const String& line2) {
  barrierServo.write(SERVO_OPEN);
  gateIsOpen = true;
  waitingCarToPass = true;
  carSeenAtSafeSensor = false;
  safeClearTimestamp = 0;
  gateOpenTime = millis();
  updateLcd(line1, line2);
  beep(1, 120);
  Serial.println("[GATE] Barrier OPENED");
}

void closeBarrier() {
  barrierServo.write(SERVO_CLOSED);
  gateIsOpen = false;
  waitingCarToPass = false;
  carSeenAtSafeSensor = false;
  safeClearTimestamp = 0;
  Serial.println("[GATE] Barrier CLOSED");
  showIdleLcd();
}

// ======================= GIAO TIẾP PYTHON AI SERVER =========================

void connectWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("Dang ket noi WiFi");
  updateLcd("SMART PARKING AI", "Connecting WiFi");

  int retry = 0;
  while (WiFi.status() != WL_CONNECTED && retry < 30) {
    delay(500);
    Serial.print(".");
    retry++;
  }

  if (WiFi.status() == WL_CONNECTED) {
    Serial.println("\nWiFi OK! IP ESP32: " + WiFi.localIP().toString());
    updateLcd("WiFi OK!", WiFi.localIP().toString());
    beep(2, 80);
    delay(1200);
    showIdleLcd();
  } else {
    Serial.println("\n[WARN] Khong ket noi duoc WiFi! Chay che do Offline.");
    updateLcd("WiFi Loi!", "Che do Offline");
    beep(3, 150);
    delay(1500);
    showIdleLcd();
  }
}

// Gửi tín hiệu kích hoạt AI đọc biển số khi có xe dừng trước cổng
void triggerAiGateScan() {
  updateLcd("DANG QUET AI...", "Vui long doi...");
  Serial.println("[AI] Gui yeu cau quet bien so len Server...");

  if (WiFi.status() != WL_CONNECTED) {
    // Fallback Offline: nếu mất WiFi, vẫn mở cổng nếu còn chỗ trống
    if (countEmptySlots() > 0) {
      openBarrier("OFFLINE MODE", "MOI XE VAO BAI");
    } else {
      updateLcd("BAI XE DA DAY!", "Vui long quay lai");
      beep(3, 200);
      delay(2000);
      showIdleLcd();
    }
    return;
  }

  HTTPClient http;
  http.begin(SERVER_URL + "/api/gate/trigger");
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(5000); // Chờ AI xử lý tối đa 5 giây

  StaticJsonDocument<256> reqDoc;
  JsonArray slotsArr = reqDoc.createNestedArray("slots");
  for (int i = 0; i < NUM_SLOTS; i++) {
    slotsArr.add(slotOccupied[i]);
  }
  reqDoc["gate_sensor"] = true;

  String body;
  serializeJson(reqDoc, body);

  int httpCode = http.POST(body);
  if (httpCode == 200) {
    String resp = http.getString();
    Serial.println("[AI] Phan hoi: " + resp);

    StaticJsonDocument<512> resDoc;
    DeserializationError err = deserializeJson(resDoc, resp);
    if (!err) {
      bool allowOpen     = resDoc["open_gate"] | false;
      String plate       = resDoc["plate"] | "UNKNOWN";
      String action      = resDoc["action"] | "INFO"; // CHECK_IN, CHECK_OUT, FULL, DENIED
      String assigned    = resDoc["assigned_slot"] | "";
      String lcdMsg      = resDoc["lcd_message"] | "";

      if (allowOpen) {
        String l1 = plate;
        String l2 = (action == "CHECK_IN") ? ("VAO -> O " + assigned) : lcdMsg;
        if (l2.length() == 0) l2 = "MOI QUA CONG";
        openBarrier(l1, l2);
      } else {
        updateLcd(plate, lcdMsg.length() > 0 ? lcdMsg : "BAI XE DA DAY!");
        beep(3, 200);
        delay(2500);
        showIdleLcd();
      }
    }
  } else {
    Serial.println("[ERR] HTTP Trigger loi: " + String(httpCode));
    updateLcd("LOI KET NOI AI", "Kiem tra Server");
    beep(2, 200);
    delay(2000);
    showIdleLcd();
  }
  http.end();
}

// Đồng bộ trạng thái 4 ô đỗ & nhận lệnh mở cổng thủ công từ Web Dashboard
void syncWithServer() {
  if (WiFi.status() != WL_CONNECTED) return;

  HTTPClient http;
  http.begin(SERVER_URL + "/api/esp32/sync");
  http.addHeader("Content-Type", "application/json");
  http.setTimeout(1500);

  StaticJsonDocument<256> reqDoc;
  JsonArray slotsArr = reqDoc.createNestedArray("slots");
  for (int i = 0; i < NUM_SLOTS; i++) {
    slotsArr.add(slotOccupied[i]);
  }
  reqDoc["gate_open"] = gateIsOpen;
  reqDoc["safe_blocked"] = isCarDetected(PIN_IR_SAFE);

  String body;
  serializeJson(reqDoc, body);

  int httpCode = http.POST(body);
  if (httpCode == 200) {
    String resp = http.getString();
    StaticJsonDocument<256> resDoc;
    if (!deserializeJson(resDoc, resp)) {
      String cmd = resDoc["command"] | "NONE";
      String msg = resDoc["message"] | "WEB CONTROL";
      if (cmd == "OPEN" && !gateIsOpen) {
        openBarrier("MO CONG TU WEB", msg);
      } else if (cmd == "CLOSE" && gateIsOpen) {
        if (!isCarDetected(PIN_IR_SAFE)) {
          closeBarrier();
        }
      }
    }
  }
  http.end();
}

// ======================= SETUP & LOOP CHÍNH =================================

void setup() {
  Serial.begin(115200);
  Serial.println("\n=== SMART PARKING AI - ESP32 START ===");

  // Khởi tạo LCD I2C
  Wire.begin(21, 22);
  lcd.init();
  lcd.backlight();
  updateLcd("SMART PARKING AI", "Khoi dong...");

  // Khởi tạo chân cảm biến & LED & Buzzer
  pinMode(PIN_IR_GATE_IN, INPUT_PULLUP);
  pinMode(PIN_IR_SAFE, INPUT_PULLUP);
  pinMode(PIN_BUZZER, OUTPUT);
  digitalWrite(PIN_BUZZER, LOW);

  for (int i = 0; i < NUM_SLOTS; i++) {
    pinMode(PIN_IR_SLOTS[i], INPUT_PULLUP);
    pinMode(PIN_LED_SLOTS[i], OUTPUT);
    digitalWrite(PIN_LED_SLOTS[i], LOW);
  }

  // Khởi tạo Servo Barrier
  barrierServo.setPeriodHertz(50);
  barrierServo.attach(PIN_SERVO, 500, 2400);
  barrierServo.write(SERVO_CLOSED);

  // Kết nối WiFi
  connectWiFi();
}

void loop() {
  unsigned long now = millis();

  // 1. Đọc 4 cảm biến ô đỗ & cập nhật LED ngay lập tức
  bool slotChanged = false;
  for (int i = 0; i < NUM_SLOTS; i++) {
    bool occupied = isCarDetected(PIN_IR_SLOTS[i]);
    if (occupied != slotOccupied[i]) {
      slotOccupied[i] = occupied;
      slotChanged = true;
      Serial.printf("[SLOT] O A%d -> %s\n", i + 1, occupied ? "CO XE" : "TRONG");
    }
    digitalWrite(PIN_LED_SLOTS[i], slotOccupied[i] ? HIGH : LOW);
  }

  if (slotChanged && !gateIsOpen) {
    showIdleLcd();
  }

  // 2. Xử lý phát hiện xe tại cổng vào (khi cổng đang đóng)
  if (!gateIsOpen && (now - lastGateTrigger > GATE_COOLDOWN_MS)) {
    if (isCarDetected(PIN_IR_GATE_IN)) {
      lastGateTrigger = now;
      triggerAiGateScan();
    }
  }

  // 3. SAFE MOTION MONITORING: Quản lý tự động đóng barrier an toàn
  if (gateIsOpen) {
    bool safeBlocked = isCarDetected(PIN_IR_SAFE);
    bool gateInBlocked = isCarDetected(PIN_IR_GATE_IN);

    if (safeBlocked) {
      // Xe đang nằm ngay dưới thanh chắn -> Tuyệt đối KHÔNG đóng!
      carSeenAtSafeSensor = true;
      safeClearTimestamp = 0;
    } else if (carSeenAtSafeSensor) {
      // Xe đã bắt đầu thoát khỏi vùng an toàn -> đếm trễ 1.5s rồi mới hạ barrier
      if (safeClearTimestamp == 0) {
        safeClearTimestamp = now;
      } else if (now - safeClearTimestamp >= SAFE_CLEAR_DELAY_MS) {
        closeBarrier();
      }
    } else if (!gateInBlocked && (now - gateOpenTime >= GATE_AUTO_CLOSE_MS)) {
      // Hết thời gian chờ mà không có vật cản ở cả 2 cảm biến -> đóng lại
      closeBarrier();
    }
  }

  // 4. Đồng bộ định kỳ với Python Server
  if (now - lastSyncTime >= SYNC_INTERVAL_MS) {
    lastSyncTime = now;
    syncWithServer();
  }

  // 5. Tự kết nối lại WiFi nếu bị rớt
  if (WiFi.status() != WL_CONNECTED && (now - lastLcdRefresh > 15000)) {
    lastLcdRefresh = now;
    WiFi.reconnect();
  }
}
