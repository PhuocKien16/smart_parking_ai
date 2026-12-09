"""
Quản lý cơ sở dữ liệu SQLite cho Smart Parking AI:
- Lưu lịch sử xe vào/ra (biển số, thời gian vào/ra, ô đỗ gợi ý, cước phí, ảnh chụp)
- Tính phí gửi xe tự động khi check-out
"""
import math
import sqlite3
from datetime import datetime
from typing import Dict, List, Optional

import config


def get_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(config.DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        """
        CREATE TABLE IF NOT EXISTS parking_logs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            plate TEXT NOT NULL,
            assigned_slot TEXT,
            entry_time TEXT NOT NULL,
            exit_time TEXT,
            duration_minutes REAL DEFAULT 0,
            fee_vnd INTEGER DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'IN',
            image_path TEXT
        )
        """
    )
    conn.commit()
    conn.close()


def find_active_vehicle(plate: str) -> Optional[Dict]:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        "SELECT * FROM parking_logs WHERE plate = ? AND status = 'IN' ORDER BY id DESC LIMIT 1",
        (plate,),
    )
    row = cur.fetchone()
    conn.close()
    return dict(row) if row else None


def check_in_vehicle(plate: str, assigned_slot: str, image_path: str = "") -> Dict:
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO parking_logs (plate, assigned_slot, entry_time, status, image_path)
        VALUES (?, ?, ?, 'IN', ?)
        """,
        (plate, assigned_slot, now_str, image_path),
    )
    log_id = cur.lastrowid
    conn.commit()
    conn.close()
    return {
        "id": log_id,
        "plate": plate,
        "assigned_slot": assigned_slot,
        "entry_time": now_str,
        "status": "IN",
        "image_path": image_path,
    }


def check_out_vehicle(log_id: int) -> Dict:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT * FROM parking_logs WHERE id = ?", (log_id,))
    row = cur.fetchone()
    if not row:
        conn.close()
        return {}

    entry_dt = datetime.strptime(row["entry_time"], "%Y-%m-%d %H:%M:%S")
    exit_dt = datetime.now()
    duration_min = max(0.1, (exit_dt - entry_dt).total_seconds() / 60.0)
    # Phí = phí cơ bản + (số phút làm tròn lên - 1) * đơn giá/phút
    extra_minutes = max(0, math.ceil(duration_min) - 1)
    fee_vnd = config.BASE_FEE_VND + extra_minutes * config.FEE_PER_MINUTE_VND

    exit_str = exit_dt.strftime("%Y-%m-%d %H:%M:%S")
    cur.execute(
        """
        UPDATE parking_logs
        SET exit_time = ?, duration_minutes = ?, fee_vnd = ?, status = 'OUT'
        WHERE id = ?
        """,
        (exit_str, round(duration_min, 2), fee_vnd, log_id),
    )
    conn.commit()
    conn.close()
    return {
        "id": log_id,
        "plate": row["plate"],
        "assigned_slot": row["assigned_slot"],
        "entry_time": row["entry_time"],
        "exit_time": exit_str,
        "duration_minutes": round(duration_min, 2),
        "fee_vnd": fee_vnd,
        "status": "OUT",
    }


def get_recent_logs(limit: int = 20) -> List[Dict]:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute(
        "SELECT * FROM parking_logs ORDER BY id DESC LIMIT ?",
        (limit,),
    )
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


def get_active_vehicles() -> List[Dict]:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT * FROM parking_logs WHERE status = 'IN' ORDER BY id DESC")
    rows = [dict(r) for r in cur.fetchall()]
    conn.close()
    return rows


def get_total_revenue() -> int:
    conn = get_conn()
    cur = conn.cursor()
    cur.execute("SELECT COALESCE(SUM(fee_vnd), 0) AS total FROM parking_logs WHERE status = 'OUT'")
    total = cur.fetchone()["total"]
    conn.close()
    return int(total)
