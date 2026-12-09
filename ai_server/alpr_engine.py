"""
AI Computer Vision & ALPR Engine (YOLOv8 + OpenCV + EasyOCR)
Pipeline 4 bước theo bài giảng AI & Robotics #4:
  1. Image Acquisition  : Đọc luồng video từ Camera điện thoại (IP Webcam / DroidCam) hoặc Webcam
  2. Data Preprocessing : CLAHE cân bằng sáng, lọc nhiễu Bilateral, cắt vùng quan tâm (ROI)
  3. Feature Extraction : YOLOv8n phát hiện xe/vật thể + EasyOCR trích xuất ký tự biển số
  4. High-Level Output  : Chuẩn hóa định dạng biển số Việt Nam (VD: 51F-123.45)
"""
import os
import re
import threading
import time
from datetime import datetime
from typing import Dict, Optional, Tuple

import cv2
import numpy as np

import config

# Import tùy chọn để server vẫn chạy tốt kể cả khi đang cài thư viện
try:
    from ultralytics import YOLO
except ImportError:
    YOLO = None

try:
    import easyocr
except ImportError:
    easyocr = None


# Ánh xạ sửa lỗi nhầm lẫn OCR phổ biến ở vị trí chữ số
DIGIT_CORRECTIONS = {
    "O": "0",
    "Q": "0",
    "D": "0",
    "I": "1",
    "L": "1",
    "Z": "2",
    "S": "5",
    "G": "6",
    "B": "8",
}

LETTER_CORRECTIONS = {
    "0": "D",
    "1": "I",
    "2": "Z",
    "5": "S",
    "8": "B",
}


def normalize_vn_plate(raw_text: str) -> str:
    """
    Làm sạch và chuẩn hóa chuỗi OCR thành định dạng biển số Việt Nam.
    Ví dụ: '51F 12345' -> '51F-123.45', '30A9999' -> '30A-9999'
    """
    cleaned = re.sub(r"[^A-Z0-9]", "", raw_text.upper())
    if len(cleaned) < 5:
        return cleaned

    chars = list(cleaned)
    # 2 ký tự đầu luôn là mã tỉnh (số)
    for i in range(min(2, len(chars))):
        if chars[i] in DIGIT_CORRECTIONS:
            chars[i] = DIGIT_CORRECTIONS[chars[i]]

    # Ký tự thứ 3 thường là chữ cái seri (VD: 51F, 30A, 29B)
    if len(chars) >= 3 and chars[2] in LETTER_CORRECTIONS:
        chars[2] = LETTER_CORRECTIONS[chars[2]]

    # 4 hoặc 5 ký tự cuối là dãy số
    tail_start = 4 if (len(chars) >= 8 and chars[3].isalnum()) else 3
    for i in range(tail_start, len(chars)):
        if chars[i] in DIGIT_CORRECTIONS:
            chars[i] = DIGIT_CORRECTIONS[chars[i]]

    fixed = "".join(chars)

    # Format chuẩn ô tô 8 ký tự (VD: 51F12345 -> 51F-123.45)
    m_car5 = re.match(r"^(\d{2}[A-Z])(\d{3})(\d{2})$", fixed)
    if m_car5:
        return f"{m_car5.group(1)}-{m_car5.group(2)}.{m_car5.group(3)}"

    # Format chuẩn ô tô 7 ký tự (VD: 51F1234 -> 51F-1234)
    m_car4 = re.match(r"^(\d{2}[A-Z])(\d{4})$", fixed)
    if m_car4:
        return f"{m_car4.group(1)}-{m_car4.group(2)}"

    # Format chuẩn xe máy 9 ký tự (VD: 59B112345 -> 59B1-123.45)
    m_moto = re.match(r"^(\d{2}[A-Z][A-Z0-9])(\d{3})(\d{2})$", fixed)
    if m_moto:
        return f"{m_moto.group(1)}-{m_moto.group(2)}.{m_moto.group(3)}"

    return fixed


class ALPREngine:
    def __init__(self, camera_source=config.CAMERA_SOURCE):
        self.camera_source = camera_source
        self.cap: Optional[cv2.VideoCapture] = None
        self.frame_lock = threading.Lock()
        self.latest_frame: Optional[np.ndarray] = None
        self.camera_connected = False
        self.running = False

        self.last_plate_text = ""
        self.last_plate_time = 0.0
        self.last_bbox = None

        self.yolo_model = None
        self.ocr_reader = None
        self.ai_ready = False

    def start(self) -> None:
        self.running = True
        threading.Thread(target=self._load_models, daemon=True).start()
        threading.Thread(target=self._camera_loop, daemon=True).start()

    def stop(self) -> None:
        self.running = False
        if self.cap is not None:
            self.cap.release()

    def set_camera_source(self, source) -> None:
        if isinstance(source, str) and source.isdigit():
            source = int(source)
        self.camera_source = source
        if self.cap is not None:
            self.cap.release()
            self.cap = None

    def _load_models(self) -> None:
        print("[AI] Dang tai mo hinh YOLOv8 & EasyOCR (lan dau mat ~15-30s)...")
        if config.ENABLE_YOLO and YOLO is not None:
            try:
                self.yolo_model = YOLO(config.YOLO_MODEL_PATH)
                print("[AI] Da tai thanh cong YOLOv8n!")
            except Exception as exc:
                print(f"[AI] Khong tai duoc YOLOv8: {exc}")

        if easyocr is not None:
            try:
                self.ocr_reader = easyocr.Reader(config.OCR_LANGUAGES, gpu=False, verbose=False)
                print("[AI] Da tai thanh cong EasyOCR!")
            except Exception as exc:
                print(f"[AI] Khong tai duoc EasyOCR: {exc}")

        self.ai_ready = True

    def _camera_loop(self) -> None:
        while self.running:
            if self.cap is None or not self.cap.isOpened():
                self.camera_connected = False
                self.cap = cv2.VideoCapture(self.camera_source)
                if not self.cap.isOpened():
                    time.sleep(2.0)
                    continue
                self.cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
                self.camera_connected = True
                print(f"[CAM] Da ket noi camera: {self.camera_source}")

            ret, frame = self.cap.read()
            if not ret or frame is None:
                self.camera_connected = False
                self.cap.release()
                self.cap = None
                time.sleep(1.0)
                continue

            with self.frame_lock:
                self.latest_frame = frame

            time.sleep(0.02)

    def get_latest_frame(self) -> Optional[np.ndarray]:
        with self.frame_lock:
            if self.latest_frame is None:
                return None
            return self.latest_frame.copy()

    def _preprocess_for_ocr(self, img: np.ndarray) -> np.ndarray:
        """Tiền xử lý ảnh: tăng tương phản CLAHE + lọc nhiễu giúp OCR đọc biển số rõ hơn."""
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(gray)
        filtered = cv2.bilateralFilter(enhanced, 9, 75, 75)
        return filtered

    def recognize_plate(self, frame: Optional[np.ndarray] = None) -> Dict:
        """
        Chạy nhận diện biển số trên khung hình hiện tại.
        Trả về dict gồm: plate, confidence, raw_text, inference_ms, image_path, vehicle_detected
        """
        t0 = time.time()
        if frame is None:
            frame = self.get_latest_frame()

        if frame is None:
            return {
                "success": False,
                "plate": "",
                "confidence": 0.0,
                "raw_text": "",
                "inference_ms": 0,
                "image_path": "",
                "vehicle_detected": False,
                "error": "Chua ket noi duoc Camera! Kiem tra IP Webcam / DroidCam.",
            }

        h, w = frame.shape[:2]
        roi = frame
        vehicle_detected = False
        bbox = None

        # Bước 1: Dùng YOLOv8n phát hiện xe (class 2=car, 3=motorcycle, 5=bus, 7=truck)
        if self.yolo_model is not None:
            try:
                results = self.yolo_model.predict(frame, imgsz=416, conf=0.35, verbose=False)
                best_area = 0
                for r in results:
                    for box in r.boxes:
                        cls_id = int(box.cls[0])
                        if cls_id in (2, 3, 5, 7):
                            x1, y1, x2, y2 = map(int, box.xyxy[0].tolist())
                            area = (x2 - x1) * (y2 - y1)
                            if area > best_area:
                                best_area = area
                                bbox = (max(0, x1), max(0, y1), min(w, x2), min(h, y2))
                                vehicle_detected = True
                if bbox is not None:
                    x1, y1, x2, y2 = bbox
                    # Cắt vùng xe để OCR tập trung hơn
                    roi = frame[y1:y2, x1:x2]
            except Exception as exc:
                print(f"[AI] Loi YOLO inference: {exc}")

        # Bước 2: Chạy EasyOCR trên vùng ROI (ưu tiên) và fallback toàn ảnh nếu cần
        best_plate = ""
        best_conf = 0.0
        raw_texts = []

        if self.ocr_reader is not None:
            candidates = [roi]
            if roi is not frame:
                candidates.append(frame)

            for cand in candidates:
                processed = self._preprocess_for_ocr(cand)
                ocr_results = self.ocr_reader.readtext(processed)
                # Gom các dòng chữ có độ tin cậy đạt ngưỡng (biển số 2 dòng như 51F / 123.45)
                valid_parts = []
                confs = []
                for (_, text, conf) in ocr_results:
                    if conf >= config.OCR_MIN_CONFIDENCE:
                        alnum = re.sub(r"[^A-Za-z0-9]", "", text)
                        if len(alnum) >= 2:
                            valid_parts.append(alnum)
                            confs.append(float(conf))

                if valid_parts:
                    joined = "".join(valid_parts)
                    raw_texts.append(joined)
                    normalized = normalize_vn_plate(joined)
                    avg_conf = sum(confs) / len(confs)
                    if len(normalized) >= 5 and avg_conf > best_conf:
                        best_plate = normalized
                        best_conf = avg_conf
                        break

        # Lưu ảnh chụp để hiển thị lịch sử & làm bằng chứng báo cáo
        ts = datetime.now().strftime("%Y%m%d_%H%M%S")
        safe_name = re.sub(r"[^A-Z0-9]", "", best_plate) or "UNKNOWN"
        filename = f"{ts}_{safe_name}.jpg"
        image_path = os.path.join(config.CAPTURE_DIR, filename)
        cv2.imwrite(image_path, frame)

        inference_ms = int((time.time() - t0) * 1000)

        if best_plate:
            self.last_plate_text = best_plate
            self.last_plate_time = time.time()
            self.last_bbox = bbox

        return {
            "success": bool(best_plate),
            "plate": best_plate,
            "confidence": round(best_conf, 3),
            "raw_text": " | ".join(raw_texts),
            "inference_ms": inference_ms,
            "image_path": f"/captures/{filename}",
            "vehicle_detected": vehicle_detected,
        }

    def generate_mjpeg(self):
        """Tạo luồng MJPEG trực tiếp để hiển thị lên Web Dashboard."""
        while True:
            frame = self.get_latest_frame()
            if frame is None:
                # Tạo khung hình thông báo chờ kết nối camera
                placeholder = np.zeros((360, 640, 3), dtype=np.uint8)
                cv2.putText(
                    placeholder,
                    "WAITING FOR PHONE CAMERA...",
                    (95, 165),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.9,
                    (0, 200, 255),
                    2,
                )
                cv2.putText(
                    placeholder,
                    f"Source: {self.camera_source}",
                    (115, 210),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.6,
                    (200, 200, 200),
                    1,
                )
                frame = placeholder
            else:
                frame = cv2.resize(frame, (640, 360))
                h, w = frame.shape[:2]
                # Vẽ khung hướng dẫn đặt biển số (ROI guide)
                cv2.rectangle(frame, (int(w * 0.18), int(h * 0.22)), (int(w * 0.82), int(h * 0.82)), (0, 255, 180), 2)
                cv2.putText(
                    frame,
                    "KHUNG QUET BIEN SO AI",
                    (int(w * 0.18), int(h * 0.22) - 8),
                    cv2.FONT_HERSHEY_SIMPLEX,
                    0.55,
                    (0, 255, 180),
                    2,
                )

                # Hiển thị biển số vừa nhận diện trong vòng 10 giây gần nhất
                if self.last_plate_text and (time.time() - self.last_plate_time < 10.0):
                    cv2.rectangle(frame, (12, 12), (310, 56), (15, 23, 42), -1)
                    cv2.putText(
                        frame,
                        f"PLATE: {self.last_plate_text}",
                        (22, 42),
                        cv2.FONT_HERSHEY_SIMPLEX,
                        0.85,
                        (56, 189, 248),
                        2,
                    )

            ok, buffer = cv2.imencode(".jpg", frame, [int(cv2.IMWRITE_JPEG_QUALITY), 75])
            if ok:
                yield (
                    b"--frame\r\n"
                    b"Content-Type: image/jpeg\r\n\r\n" + buffer.tobytes() + b"\r\n"
                )
            time.sleep(0.05)
