"""
Smart Parking AI - FastAPI Backend Server
Kết nối ESP32 <-> Phone Camera (YOLOv8 + EasyOCR) <-> SQLite <-> Web Dashboard
"""
import os
import time
from typing import List, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import config
import database
from alpr_engine import ALPREngine

app = FastAPI(title="Smart Parking AI Server", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount thư mục ảnh chụp & giao diện tĩnh
app.mount("/captures", StaticFiles(directory=config.CAPTURE_DIR), name="captures")
STATIC_DIR = os.path.join(config.BASE_DIR, "static")
os.makedirs(STATIC_DIR, exist_ok=True)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

# Khởi tạo Database & AI Engine
database.init_db()
alpr = ALPREngine(config.CAMERA_SOURCE)

# Trạng thái thời gian thực của bãi xe
state = {
    "slots": [False] * config.TOTAL_SLOTS,  # False = Trống, True = Có xe
    "gate_open": False,
    "safe_blocked": False,
    "esp32_last_seen": 0.0,
    "pending_command": "NONE",   # NONE | OPEN | CLOSE
    "pending_message": "",
    "last_event": {
        "action": "READY",
        "plate": "---",
        "assigned_slot": "---",
        "fee_vnd": 0,
        "inference_ms": 0,
        "confidence": 0.0,
        "lcd_message": "He thong san sang",
        "image_path": "",
        "timestamp": "",
    },
}


@app.on_event("startup")
def on_startup():
    alpr.start()


@app.on_event("shutdown")
def on_shutdown():
    alpr.stop()


# ======================== SCHEMA DỮ LIỆU ========================

class SyncRequest(BaseModel):
    slots: List[bool]
    gate_open: bool = False
    safe_blocked: bool = False


class GateTriggerRequest(BaseModel):
    slots: Optional[List[bool]] = None
    gate_sensor: bool = True
    manual_plate: Optional[str] = None  # Tùy chọn nhập biển số test nhanh


class ManualGateRequest(BaseModel):
    command: str  # "OPEN" hoặc "CLOSE"
    message: str = "WEB CONTROL"


class CameraConfigRequest(BaseModel):
    source: str   # VD: "http://192.168.1.50:8080/video" hoặc "0"


# ======================== HÀM XỬ LÝ NGHIỆP VỤ ========================

def pick_nearest_empty_slot(slots: List[bool]) -> Optional[str]:
    for idx, occupied in enumerate(slots):
        if not occupied and idx < len(config.SLOT_NAMES):
            return config.SLOT_NAMES[idx]
    return None


def process_vehicle_at_gate(manual_plate: Optional[str] = None) -> dict:
    """
    Quy trình Decision Making (Sense -> Perceive -> Plan -> Act):
    - Nếu nhận diện được biển số đã có trong bãi -> CHECK_OUT (tính phí & mở cổng)
    - Nếu là xe mới -> kiểm tra chỗ trống -> CHECK_IN (phân ô gần nhất & mở cổng) hoặc FULL
    """
    if manual_plate and manual_plate.strip():
        ai_res = {
            "success": True,
            "plate": manual_plate.strip().upper(),
            "confidence": 1.0,
            "inference_ms": 1,
            "image_path": "",
            "vehicle_detected": True,
        }
    else:
        ai_res = alpr.recognize_plate()

    plate = ai_res.get("plate") or ""
    if not plate:
        # Không đọc được biển số rõ ràng
        result = {
            "open_gate": False,
            "action": "DENIED",
            "plate": "KHONG DOC DUOC",
            "assigned_slot": "",
            "fee_vnd": 0,
            "lcd_message": "CHINH LAI BIEN SO",
            "inference_ms": ai_res.get("inference_ms", 0),
            "confidence": ai_res.get("confidence", 0.0),
            "image_path": ai_res.get("image_path", ""),
        }
        state["last_event"] = {**result, "timestamp": time.strftime("%H:%M:%S")}
        return result

    # Kiểm tra xem xe này đang ở trong bãi chưa
    active = database.find_active_vehicle(plate)
    if active:
        checkout = database.check_out_vehicle(active["id"])
        fee = checkout.get("fee_vnd", config.BASE_FEE_VND)
        result = {
            "open_gate": True,
            "action": "CHECK_OUT",
            "plate": plate,
            "assigned_slot": active.get("assigned_slot", ""),
            "fee_vnd": fee,
            "lcd_message": f"PHI: {fee} VND",
            "inference_ms": ai_res.get("inference_ms", 0),
            "confidence": ai_res.get("confidence", 0.0),
            "image_path": ai_res.get("image_path", ""),
        }
        state["pending_command"] = "OPEN"
        state["pending_message"] = f"RA: {fee}d"
        state["last_event"] = {**result, "timestamp": time.strftime("%H:%M:%S")}
        return result

    # Xe mới vào -> kiểm tra chỗ trống
    empty_slot = pick_nearest_empty_slot(state["slots"])
    if not empty_slot:
        result = {
            "open_gate": False,
            "action": "FULL",
            "plate": plate,
            "assigned_slot": "",
            "fee_vnd": 0,
            "lcd_message": "BAI XE DA DAY!",
            "inference_ms": ai_res.get("inference_ms", 0),
            "confidence": ai_res.get("confidence", 0.0),
            "image_path": ai_res.get("image_path", ""),
        }
        state["last_event"] = {**result, "timestamp": time.strftime("%H:%M:%S")}
        return result

    database.check_in_vehicle(plate, empty_slot, ai_res.get("image_path", ""))
    result = {
        "open_gate": True,
        "action": "CHECK_IN",
        "plate": plate,
        "assigned_slot": empty_slot,
        "fee_vnd": 0,
        "lcd_message": f"MOI VAO O {empty_slot}",
        "inference_ms": ai_res.get("inference_ms", 0),
        "confidence": ai_res.get("confidence", 0.0),
        "image_path": ai_res.get("image_path", ""),
    }
    state["pending_command"] = "OPEN"
    state["pending_message"] = f"VAO -> O {empty_slot}"
    state["last_event"] = {**result, "timestamp": time.strftime("%H:%M:%S")}
    return result


# ======================== API ENDPOINTS ========================

@app.get("/")
def serve_dashboard():
    return FileResponse(os.path.join(STATIC_DIR, "index.html"))


@app.get("/video_feed")
def video_feed():
    return StreamingResponse(
        alpr.generate_mjpeg(),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )


@app.post("/api/esp32/sync")
def esp32_sync(req: SyncRequest):
    if len(req.slots) == config.TOTAL_SLOTS:
        state["slots"] = req.slots
    state["gate_open"] = req.gate_open
    state["safe_blocked"] = req.safe_blocked
    state["esp32_last_seen"] = time.time()

    cmd = state["pending_command"]
    msg = state["pending_message"]
    state["pending_command"] = "NONE"
    state["pending_message"] = ""
    return {"command": cmd, "message": msg}


@app.post("/api/gate/trigger")
def gate_trigger(req: GateTriggerRequest):
    if req.slots and len(req.slots) == config.TOTAL_SLOTS:
        state["slots"] = req.slots
    state["esp32_last_seen"] = time.time()
    result = process_vehicle_at_gate(manual_plate=req.manual_plate)
    # Vì ESP32 nhận lệnh trực tiếp qua response của /api/gate/trigger nên xóa pending_command
    state["pending_command"] = "NONE"
    return result


@app.post("/api/gate/scan_now")
def web_scan_now(req: GateTriggerRequest = GateTriggerRequest()):
    """Cho phép bấm nút Quét AI ngay trên Web Dashboard (tiện test & demo)."""
    return process_vehicle_at_gate(manual_plate=req.manual_plate)


@app.post("/api/gate/manual")
def manual_gate(req: ManualGateRequest):
    cmd = req.command.upper()
    if cmd in ("OPEN", "CLOSE"):
        state["pending_command"] = cmd
        state["pending_message"] = req.message
        if time.time() - state["esp32_last_seen"] > 5:
            # Nếu chưa nối ESP32 thật, cập nhật trạng thái mô phỏng trên UI
            state["gate_open"] = (cmd == "OPEN")
    return {"ok": True, "command": cmd}


@app.post("/api/simulate/slot/{slot_index}")
def toggle_slot_sim(slot_index: int):
    """Mô phỏng xe vào/ra từng ô ngay trên Web khi chưa cắm cảm biến ESP32."""
    if 0 <= slot_index < config.TOTAL_SLOTS:
        state["slots"][slot_index] = not state["slots"][slot_index]
    return {"slots": state["slots"]}


@app.post("/api/camera/config")
def update_camera_source(req: CameraConfigRequest):
    alpr.set_camera_source(req.source.strip())
    return {"ok": True, "source": str(alpr.camera_source)}


@app.get("/api/status")
def get_status():
    esp32_online = (time.time() - state["esp32_last_seen"]) < 4.0
    empty_count = sum(1 for s in state["slots"] if not s)
    return {
        "slots": [
            {"id": i, "name": config.SLOT_NAMES[i], "occupied": state["slots"][i]}
            for i in range(config.TOTAL_SLOTS)
        ],
        "empty_count": empty_count,
        "total_slots": config.TOTAL_SLOTS,
        "gate_open": state["gate_open"],
        "safe_blocked": state["safe_blocked"],
        "esp32_online": esp32_online,
        "camera_connected": alpr.camera_connected,
        "camera_source": str(alpr.camera_source),
        "ai_ready": alpr.ai_ready,
        "last_event": state["last_event"],
        "active_vehicles": database.get_active_vehicles(),
        "logs": database.get_recent_logs(15),
        "total_revenue": database.get_total_revenue(),
    }


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host=config.SERVER_HOST, port=config.SERVER_PORT)
