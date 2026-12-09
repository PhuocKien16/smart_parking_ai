"""
Cấu hình hệ thống Smart Parking AI.
Chỉnh sửa CAMERA_SOURCE theo điện thoại của bạn (IP Webcam / DroidCam) hoặc webcam laptop.
"""
import os

# ======================== NGUỒN CAMERA (CÁCH 1: ĐIỆN THOẠI) ========================
# 1. Nếu dùng app "IP Webcam" (Android): nhập URL hiển thị trên app + "/video"
#    Ví dụ: "http://192.168.1.50:8080/video"
# 2. Nếu dùng app "DroidCam" (iOS/Android) qua WiFi:
#    Ví dụ: "http://192.168.1.50:4747/video"
# 3. Nếu dùng DroidCam Client cài trên PC hoặc Webcam Laptop: đặt là số nguyên 0 (hoặc 1)
CAMERA_SOURCE = os.getenv("PARKING_CAMERA", "0")

# Chuyển sang int nếu người dùng nhập "0", "1"...
if isinstance(CAMERA_SOURCE, str) and CAMERA_SOURCE.isdigit():
    CAMERA_SOURCE = int(CAMERA_SOURCE)

# ======================== CẤU HÌNH BÃI ĐỖ XE ========================
TOTAL_SLOTS = 4
SLOT_NAMES = ["A1", "A2", "A3", "A4"]

# Phí gửi xe (VNĐ)
BASE_FEE_VND = 5000        # Phí cơ bản (lượt / giờ đầu)
FEE_PER_MINUTE_VND = 1000  # Tính theo phút để dễ thấy tiền tăng khi demo nhanh

# ======================== CẤU HÌNH AI ========================
ENABLE_YOLO = True          # Bật YOLOv8n phát hiện xe / vật thể
YOLO_MODEL_PATH = "yolov8n.pt"
OCR_LANGUAGES = ["en"]      # Biển số xe dùng chữ Latinh & số
OCR_MIN_CONFIDENCE = 0.25

# ======================== CƠ SỞ DỮ LIỆU & SERVER ========================
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.path.join(BASE_DIR, "parking.db")
CAPTURE_DIR = os.path.join(BASE_DIR, "captures")
os.makedirs(CAPTURE_DIR, exist_ok=True)

SERVER_HOST = "127.0.0.1"
SERVER_PORT = int(os.getenv("APP_PORT", "8888"))
