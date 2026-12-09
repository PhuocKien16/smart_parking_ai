from app.core.config import get_settings
from app.core.database import make_engine, make_session_factory
from app.core.security import hash_password
from app.models.entities import DeviceState, ParkingSlot, PricingRule, Role, User, now
from app.repositories.parking_repository import ParkingRepository


DEVICE_DEFINITIONS = [
    ('esp32', 'ESP32', 'CONTROLLER', True, 'WiFi 2.4GHz'),
    ('camera_ai', 'Camera AI', 'VISION', True, 'USB webcam'),
    ('ir_slots', '4 cảm biến vị trí (A01–A04)', 'SENSOR', True, 'GPIO 25,26,27,14'),
    ('ir_gate', '2 cảm biến cổng (IR-G1, IR-G2)', 'SENSOR', True, 'GPIO 32,33'),
    ('servo_barrier', 'Thanh chắn Servo SG90', 'ACTUATOR', True, 'GPIO 13'),
    ('lcd_1602', 'Màn hình LCD 1602 I2C', 'DISPLAY', False, 'I2C 0x27 GPIO 21,22'),
    ('backend_api', 'Backend FastAPI (:8888)', 'NETWORK', False, 'http://localhost:8888'),
    ('websocket', 'Kết nối WebSocket', 'NETWORK', False, 'ws://localhost:8888/ws'),
]


def seed(db, settings) -> None:
    repo = ParkingRepository(db)
    repo.lock_gate()

    for role_name in ('ADMIN', 'STAFF', 'OPERATOR', 'VIEWER'):
        if not repo.get(Role, role_name):
            repo.add(Role(name=role_name))

    for index in range(1, 5):
        slot_id = f'A0{index}'
        if not repo.get(ParkingSlot, slot_id):
            repo.add(ParkingSlot(id=slot_id, sensor_id=f'IR-S{index}'))

    if not repo.pricing():
        repo.add(PricingRule())

    if not repo.one(User, User.email == settings.admin_email.lower()):
        repo.add(
            User(
                email=settings.admin_email.lower(),
                full_name='Quản trị viên Hệ thống',
                role='ADMIN',
                password_hash=hash_password(settings.admin_password),
            )
        )

    if settings.staff_password and not repo.one(User, User.email == settings.staff_email.lower()):
        repo.add(
            User(
                email=settings.staff_email.lower(),
                full_name='Nhân viên Vận hành Bãi xe',
                role='STAFF',
                password_hash=hash_password(settings.staff_password),
            )
        )

    for device_id, name, category, required, endpoint in DEVICE_DEFINITIONS:
        existing_device = repo.get(DeviceState, device_id)
        if not existing_device:
            simulated = settings.simulation_mode
            repo.add(
                DeviceState(
                    id=device_id,
                    name=name,
                    category=category,
                    required_for_gate=required,
                    endpoint=endpoint,
                    status='ONLINE' if simulated else 'OFFLINE',
                    detail='Backend simulation' if simulated else 'Chưa có heartbeat thiết bị',
                    last_seen=now() if simulated else None,
                    is_simulated=simulated,
                )
            )
        elif device_id in ('backend_api', 'websocket'):
            existing_device.name = name
            existing_device.endpoint = endpoint


def main() -> None:
    settings = get_settings()
    engine = make_engine(settings.database_url)
    with make_session_factory(engine).begin() as db:
        seed(db, settings)
    engine.dispose()
    print('Seed complete: four slots (A01-A04), roles (ADMIN/STAFF/OPERATOR/VIEWER), pricing, devices, users.')


if __name__ == '__main__':
    main()
