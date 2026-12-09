import math
from datetime import timedelta

from app.core.exceptions import DomainError
from app.integrations.device_gateway import SimulatedDeviceGateway
from app.models.entities import (
    ActivityLog,
    DeviceState,
    GateEvent,
    ParkingSession,
    ParkingSlot,
    Payment,
    PricingRule,
    RecognitionLog,
    User,
    Vehicle,
    now,
)
from app.schemas.parking import ManualReviewRequest, PassageConfirmationRequest, normalize_plate
from app.services.serializers import device_online, utc


class ParkingService:
    def __init__(self, repo, settings, vision=None, actor: User | None = None, gateway: SimulatedDeviceGateway | None = None):
        self.repo = repo
        self.settings = settings
        self.vision = vision
        self.actor = actor
        self.gateway = gateway or SimulatedDeviceGateway()
        self.events_to_broadcast: list[tuple[str, dict]] = []

    def emit(self, event_type: str, **payload) -> None:
        self.events_to_broadcast.append((event_type, payload))

    def require(self, model, key):
        obj = self.repo.get(model, key)
        if obj is None:
            raise DomainError('NOT_FOUND', 'Không tìm thấy dữ liệu.', 404)
        return obj

    def log(self, kind: str, title: str, description: str = '', status: str = 'INFO', is_demo: bool = False, **details):
        self.repo.add(
            ActivityLog(
                actor_id=self.actor.id if self.actor else None,
                type=kind,
                title=title,
                description=description or title,
                status=status,
                is_demo=is_demo,
                details=details,
            )
        )

    def require_devices(self) -> None:
        missing = [
            d.name
            for d in self.repo.all(DeviceState)
            if d.required_for_gate and not device_online(d, self.settings)
        ]
        if missing:
            raise DomainError('DEVICE_OFFLINE', 'Thiết bị chưa sẵn sàng: ' + ', '.join(missing), 503)

    def simulation_only(self) -> None:
        if not self.settings.simulation_mode:
            raise DomainError('SIMULATION_DISABLED', 'Thao tác mô phỏng chỉ khả dụng khi SIMULATION_MODE=true.', 403)

    def add_vehicle(self, request) -> Vehicle:
        if self.repo.vehicle(request.license_plate):
            raise DomainError('DUPLICATE_VEHICLE', 'Biển số đã được đăng ký.')
        vehicle = self.repo.add(Vehicle(**request.model_dump()))
        self.log('VEHICLE_REGISTERED', f'Đăng ký phương tiện {vehicle.license_plate}', licensePlate=vehicle.license_plate)
        self.emit('dashboard_stats_updated', reason='vehicle_registered', vehicleId=vehicle.id)
        return vehicle

    @staticmethod
    def event_result(event: GateEvent) -> dict:
        return {
            'ok': event.status != 'REJECTED',
            'code': event.result_code,
            'message': event.result_message,
            'eventId': event.id,
            'recognitionId': event.recognition_id,
            'status': event.status,
            'needsManualReview': event.status == 'NEEDS_REVIEW',
        }

    def _assign_gate_target(self, event: GateEvent, plate: str, vehicle_color: str = '#334155') -> Vehicle:
        vehicle = self.repo.vehicle(plate)
        active = self.repo.active_session(vehicle.id) if vehicle else None
        if event.direction == 'ENTRY':
            if active:
                raise DomainError('DUPLICATE_ACTIVE_SESSION', 'Xe đã có phiên gửi đang hoạt động.')
            reserved = {s.slot_id for s in self.repo.active_sessions()}
            slot = next(
                (
                    s
                    for s in sorted(self.repo.all(ParkingSlot), key=lambda s: s.id)
                    if s.id not in reserved and not s.occupied
                ),
                None,
            )
            if slot is None:
                raise DomainError('PARKING_FULL', 'Bãi đỗ xe đã đầy (4/4 vị trí không còn trống).')
            if vehicle is None:
                vehicle = self.repo.add(Vehicle(license_plate=plate, color=vehicle_color))
            event.slot_id = slot.id
        else:
            if active is None:
                raise DomainError('ACTIVE_SESSION_NOT_FOUND', 'Xe ra phải có phiên gửi đang hoạt động.')
            event.slot_id = active.slot_id
            event.session_id = active.id
        event.vehicle_id = vehicle.id
        return vehicle

    def recognize(self, request) -> dict:
        payload = request.model_dump(exclude={'request_key'})
        previous = self.repo.one(GateEvent, GateEvent.request_key == request.request_key)
        if previous:
            if previous.request_payload != payload:
                raise DomainError('IDEMPOTENCY_CONFLICT', 'Request key đã được dùng cho nội dung khác.')
            return self.event_result(previous)

        if self.repo.pending_gate():
            raise DomainError('GATE_BUSY', 'Cổng chung đang xử lý một phương tiện khác.')

        self.require_devices()

        if request.plate_input or request.force_fail or request.simulated_confidence is not None:
            self.simulation_only()
            sim_conf = (
                0.22
                if request.force_fail
                else (request.simulated_confidence if request.simulated_confidence is not None else 0.99)
            )
            result = {
                'success': not request.force_fail,
                'plate': request.plate_input,
                'confidence': sim_conf,
                'inference_ms': 42,
            }
        else:
            result = self.vision.recognize() if self.vision else {'success': False, 'confidence': 0.0}

        confidence = max(0.0, min(1.0, float(result.get('confidence', 0.0))))
        try:
            plate = normalize_plate(result.get('plate') or '')
        except ValueError:
            plate = None

        needs_review = (
            not request.force_fail
            and bool(result.get('success'))
            and self.settings.min_review_confidence <= confidence < self.settings.low_confidence_threshold
        )
        high_confidence = (
            not request.force_fail
            and bool(result.get('success'))
            and plate is not None
            and confidence >= self.settings.low_confidence_threshold
        )

        rec_status = 'SUCCESS' if high_confidence else ('NEEDS_REVIEW' if needs_review else 'FAILED')
        error_reason = None
        if rec_status == 'NEEDS_REVIEW':
            error_reason = f'Độ tin cậy nhận diện thấp ({round(confidence * 100)}%). Cần kiểm tra thủ công.'
        elif rec_status == 'FAILED':
            error_reason = 'Không đọc được biển số hợp lệ với độ tin cậy đạt ngưỡng an toàn.'

        recognition = self.repo.add(
            RecognitionLog(
                license_plate=plate,
                direction=request.direction,
                confidence=confidence,
                processing_ms=max(0, int(result.get('inference_ms', 0))),
                status=rec_status,
                error_reason=error_reason,
                is_simulated=self.settings.simulation_mode,
            )
        )

        event = GateEvent(
            recognition_id=recognition.id,
            direction=request.direction,
            status='NEEDS_REVIEW' if needs_review else 'PENDING',
            request_key=request.request_key,
            request_payload=payload,
        )

        try:
            if rec_status == 'FAILED':
                raise DomainError('PLATE_RECOGNITION_FAILED', recognition.error_reason)

            if rec_status == 'NEEDS_REVIEW':
                event.result_code = 'MANUAL_REVIEW_REQUIRED'
                event.result_message = recognition.error_reason or 'Cần xác minh biển số thủ công.'
                self.log(
                    'RECOGNITION_REVIEW_REQUIRED',
                    event.result_message,
                    status='WARNING',
                    recognitionId=recognition.id,
                    **({'licensePlate': plate} if plate else {}),
                )
            else:
                self._assign_gate_target(event, plate, request.vehicle_color)
                event.safety_blocked = self.settings.simulation_mode
                event.passage_seen = self.settings.simulation_mode
                event.result_message = 'Đã nhận diện. Chờ xác nhận phương tiện qua cổng.'
                self.log('PLATE_RECOGNIZED', event.result_message, licensePlate=plate)
        except DomainError as exc:
            event.status = 'REJECTED'
            event.result_code = exc.code
            event.result_message = exc.message
            event.finished_at = now()
            self.log(
                'RECOGNITION_FAILED' if rec_status == 'FAILED' else 'PLATE_RECOGNIZED',
                exc.message,
                status='WARNING',
                **({'licensePlate': plate} if plate else {}),
            )

        self.repo.add(event)
        self.emit(
            'recognition_event',
            recognitionId=recognition.id,
            eventId=event.id,
            direction=event.direction,
            licensePlate=plate,
            confidence=confidence,
            status=event.status,
        )
        return self.event_result(event)

    def manual_review(self, recognition_id: str, request: ManualReviewRequest) -> dict:
        recognition = self.require(RecognitionLog, recognition_id)
        event = self.repo.one(GateEvent, GateEvent.recognition_id == recognition.id)
        if not event or event.status != 'NEEDS_REVIEW' or recognition.status != 'NEEDS_REVIEW':
            raise DomainError('REVIEW_NOT_APPLICABLE', 'Bản ghi nhận diện không ở trạng thái chờ duyệt thủ công.')

        self.require_devices()
        recognition.reviewed_by = self.actor.id if self.actor else None
        recognition.reviewed_at = now()

        if request.decision == 'REJECT':
            recognition.status = 'FAILED'
            recognition.error_reason = request.notes or 'Nhân viên từ chối kết quả nhận diện độ tin cậy thấp.'
            event.status = 'REJECTED'
            event.result_code = 'MANUAL_REVIEW_REJECTED'
            event.result_message = recognition.error_reason
            event.finished_at = now()
            self.log('RECOGNITION_FAILED', event.result_message, status='WARNING', recognitionId=recognition.id)
            self.emit('recognition_event', recognitionId=recognition.id, eventId=event.id, status='REJECTED')
            return self.event_result(event)

        raw_plate = request.license_plate or recognition.license_plate or ''
        try:
            plate = normalize_plate(raw_plate)
        except ValueError as exc:
            raise DomainError('INVALID_PLATE', str(exc), 422)

        recognition.license_plate = plate
        recognition.status = 'SUCCESS'
        recognition.error_reason = None

        try:
            color = event.request_payload.get('vehicle_color', '#334155')
            self._assign_gate_target(event, plate, color)
            event.status = 'PENDING'
            event.result_code = None
            event.safety_blocked = self.settings.simulation_mode
            event.passage_seen = self.settings.simulation_mode
            event.result_message = f'Đã duyệt thủ công biển số {plate}. Chờ xác nhận phương tiện qua cổng.'
            self.log('PLATE_RECOGNIZED', event.result_message, licensePlate=plate, reviewed=True)
        except DomainError as exc:
            event.status = 'REJECTED'
            event.result_code = exc.code
            event.result_message = exc.message
            event.finished_at = now()
            self.log('PLATE_RECOGNIZED', exc.message, status='WARNING', licensePlate=plate, reviewed=True)

        self.emit(
            'recognition_event',
            recognitionId=recognition.id,
            eventId=event.id,
            licensePlate=plate,
            status=event.status,
        )
        return self.event_result(event)

    def safety(self, event_id: str, blocked: bool) -> None:
        event = self.require(GateEvent, event_id)
        if event.status != 'PENDING':
            raise DomainError('NO_PENDING_GATE_ACTION', 'Lượt qua cổng không ở trạng thái chờ xe đi qua.')
        event.safety_blocked = blocked
        if blocked:
            event.passage_seen = True
        self.emit('device_status_updated', eventId=event.id, safetyBlocked=blocked)

    def confirm(self, event_id: str, request: PassageConfirmationRequest, from_device: bool = False) -> dict:
        event = self.require(GateEvent, event_id)
        if event.status == 'CONFIRMED':
            if event.confirmation_key != request.confirmation_key:
                raise DomainError('ALREADY_CONFIRMED', 'Lượt qua cổng này đã được xác nhận trước đó.')
            return self.event_result(event)
        if event.status == 'NEEDS_REVIEW':
            raise DomainError('MANUAL_REVIEW_REQUIRED', 'Cần duyệt thủ công biển số độ tin cậy thấp trước khi cho xe qua cổng.')
        if event.status != 'PENDING':
            raise DomainError('NO_PENDING_GATE_ACTION', 'Không có lượt qua cổng chờ xác nhận.')
        if not self.settings.simulation_mode and not from_device:
            raise DomainError('PASSAGE_EVIDENCE_REQUIRED', 'Live mode chỉ nhận xác nhận di chuyển từ telemetry ESP32.', 403)

        self.require_devices()
        if event.safety_blocked or not event.passage_seen:
            raise DomainError('PASSAGE_NOT_CLEAR', 'Cần ghi nhận xe qua cảm biến và vùng an toàn IR-G2 thông thoáng.')

        vehicle = self.require(Vehicle, event.vehicle_id)
        recognition = self.require(RecognitionLog, event.recognition_id)

        if event.direction == 'ENTRY':
            if self.repo.active_session(vehicle.id):
                raise DomainError('DUPLICATE_ACTIVE_SESSION', 'Xe đã có phiên đang hoạt động.')
            pricing = self.repo.pricing()
            if not pricing:
                raise DomainError('PRICING_NOT_CONFIGURED', 'Chưa cấu hình biểu phí đang hoạt động.', 503)
            session = self.repo.add(
                ParkingSession(
                    vehicle_id=vehicle.id,
                    slot_id=event.slot_id,
                    pricing_rule_id=pricing.id,
                    entry_confidence=recognition.confidence,
                    is_demo=vehicle.is_demo,
                )
            )
            event.session_id = session.id
            self.log('VEHICLE_ENTRY', 'Đã xác nhận xe vào bãi', licensePlate=vehicle.license_plate, slotId=event.slot_id)
        else:
            session = self.require(ParkingSession, event.session_id)
            if session.status != 'ACTIVE':
                raise DomainError('ACTIVE_SESSION_NOT_FOUND', 'Phiên gửi không còn hoạt động.')
            rule = self.require(PricingRule, session.pricing_rule_id)
            ended = now()
            duration = max(1, math.ceil((ended - utc(session.entry_time)).total_seconds() / 60))
            monthly_free = vehicle.ticket_type == 'MONTHLY' and rule.monthly_free_exit
            fee = 0 if monthly_free else rule.base_fee_vnd + max(0, math.ceil(duration / 60) - 1) * rule.hourly_fee_vnd

            if request.payment_method == 'MONTHLY_PASS' and not monthly_free:
                raise DomainError('INVALID_PAYMENT_METHOD', 'Phương tiện không thuộc diện miễn phí vé tháng.')
            if request.payment_method == 'SIMULATED_QR' and not self.settings.simulation_mode:
                raise DomainError('SIMULATION_DISABLED', 'Không chấp nhận thanh toán QR mô phỏng ở live mode.', 403)

            session.exit_time = ended
            session.duration_minutes = duration
            session.fee_vnd = fee
            session.status = 'COMPLETED'
            session.exit_confidence = recognition.confidence

            paid = monthly_free or (self.settings.simulation_mode and request.payment_method == 'SIMULATED_QR')
            self.repo.add(
                Payment(
                    session_id=session.id,
                    amount_vnd=fee,
                    method='MONTHLY_PASS' if monthly_free else request.payment_method,
                    status='PAID' if paid else 'PENDING',
                    paid_at=ended if paid else None,
                    is_demo=session.is_demo,
                )
            )
            self.log('VEHICLE_EXIT', 'Đã xác nhận xe rời bãi', licensePlate=vehicle.license_plate, slotId=event.slot_id)

        recognition.session_id = session.id
        event.status = 'CONFIRMED'
        event.finished_at = now()
        event.confirmation_key = request.confirmation_key
        event.result_message = 'Đã xác nhận phương tiện qua cổng.'
        self.repo.db.flush()

        self.emit('parking_session_updated', sessionId=session.id, slotId=event.slot_id, status=session.status)
        self.emit('parking_slot_updated', slotId=event.slot_id, activeSessionId=session.id if session.status == 'ACTIVE' else None)
        self.emit('dashboard_stats_updated', reason=f'gate_{event.direction.lower()}_confirmed')
        return self.event_result(event)

    def cancel(self, event_id: str) -> dict:
        event = self.require(GateEvent, event_id)
        if event.status not in ('PENDING', 'NEEDS_REVIEW'):
            raise DomainError('NO_PENDING_GATE_ACTION', 'Không có lượt qua cổng chờ xử lý.')
        if event.safety_blocked:
            raise DomainError('PASSAGE_NOT_CLEAR', 'Vùng an toàn đang có vật cản; không thể đóng cổng.')
        event.status = 'CANCELLED'
        event.finished_at = now()
        event.result_message = 'Đã hủy lượt qua cổng.'
        self.log('GATE_CLOSED', event.result_message)
        self.emit('recognition_event', eventId=event.id, status='CANCELLED')
        return self.event_result(event)

    def toggle_slot_sensor(self, slot_id: str) -> ParkingSlot:
        self.simulation_only()
        slot = self.require(ParkingSlot, slot_id)
        slot.occupied = not slot.occupied
        slot.updated_at = now()
        self.log('SLOT_CHANGED', f'Cập nhật mô phỏng cảm biến {slot.id}: {"CÓ VẬT CẢN" if slot.occupied else "TRỐNG"}', slotId=slot.id)
        self.emit('parking_slot_updated', slotId=slot.id, occupied=slot.occupied)
        self.emit('dashboard_stats_updated', reason='slot_sensor_toggled')
        return slot

    def update_device_status(self, device_id: str, status: str) -> DeviceState:
        self.simulation_only()
        device = self.require(DeviceState, device_id)
        device.status = status
        device.last_seen = now()
        self.log(
            'DEVICE_DISCONNECTED' if status == 'OFFLINE' else 'DEVICE_UPDATED',
            f'{device.name}: {status}',
            status='WARNING' if status != 'ONLINE' else 'INFO',
        )
        self.emit('device_status_updated', deviceId=device.id, status=status)
        return device

    def pay(self, payment_id: str) -> dict:
        payment = self.require(Payment, payment_id)
        if payment.status != 'PAID':
            payment.status = 'PAID'
            payment.paid_at = now()
            self.log('PAYMENT_COMPLETED', 'Đã xác nhận thu tiền', paymentId=payment.id, amountVnd=payment.amount_vnd)
            self.emit('dashboard_stats_updated', reason='payment_completed', paymentId=payment.id)
        return {'ok': True, 'paymentId': payment.id, 'status': payment.status}

    def pricing(self, request) -> PricingRule:
        current = self.repo.pricing()
        if current:
            current.active = False
            self.repo.db.flush()
        created = self.repo.add(PricingRule(**request.model_dump()))
        self.log('PRICING_UPDATED', 'Đã cập nhật biểu phí; các phiên cũ giữ nguyên biểu phí lúc vào bãi.')
        self.emit('dashboard_stats_updated', reason='pricing_updated')
        return created

    def set_role(self, user_id: str, role: str) -> User:
        user = self.require(User, user_id)
        if user.role == 'ADMIN' and role != 'ADMIN':
            admins = [u for u in self.repo.all(User) if u.active and u.role == 'ADMIN']
            if len(admins) == 1:
                raise DomainError('LAST_ADMIN', 'Hệ thống phải có ít nhất một tài khoản ADMIN đang hoạt động.')
        user.role = role
        self.log('USER_ROLE_UPDATED', f'Cập nhật vai trò {user.email} thành {role}')
        return user

    def sync(self, request) -> dict:
        for slot, occupied in zip(sorted(self.repo.all(ParkingSlot), key=lambda s: s.id), request.slots):
            if slot.occupied != occupied:
                self.log('SLOT_CHANGED', f'Cảm biến {slot.id}: {occupied}', slotId=slot.id)
                self.emit('parking_slot_updated', slotId=slot.id, occupied=occupied)
            slot.occupied = occupied
            slot.updated_at = now()

        for key in ('esp32', 'ir_slots', 'ir_gate', 'servo_barrier', 'lcd_1602'):
            device = self.require(DeviceState, key)
            device.last_seen = now()
            device.status = 'ONLINE'
            device.is_simulated = self.settings.simulation_mode
        self.emit('device_status_updated', deviceId='esp32', status='ONLINE')

        if request.event_id:
            event = self.require(GateEvent, request.event_id)
            if event.status == 'PENDING':
                self.safety(event.id, request.safe_blocked)
            if request.passage_confirmed:
                if not request.confirmation_key:
                    raise DomainError('CONFIRMATION_KEY_REQUIRED', 'Cần confirmationKey khi xác nhận qua cổng.', 422)
                self.confirm(
                    event.id,
                    PassageConfirmationRequest(confirmation_key=request.confirmation_key),
                    from_device=True,
                )
        elif request.passage_confirmed:
            raise DomainError('EVENT_ID_REQUIRED', 'Cần eventId để gắn xác nhận lượt qua cổng.', 422)

        return self.gateway.build_esp32_sync_response()

    def seed_explicit_demo_data(self) -> dict:
        """Create explicitly flagged is_demo=True sample records in simulation mode only."""
        self.simulation_only()
        pricing = self.repo.pricing()
        if not pricing:
            raise DomainError('PRICING_NOT_CONFIGURED', 'Chưa cấu hình biểu phí.', 503)

        created_sessions = 0
        demo_plate = '51G-999.88'
        vehicle = self.repo.vehicle(demo_plate)
        if not vehicle:
            vehicle = self.repo.add(
                Vehicle(
                    license_plate=demo_plate,
                    owner_name='[DEMO] Khách tham quan',
                    vehicle_type='CAR',
                    ticket_type='VISITOR',
                    color='#059669',
                    notes='Bản ghi demo tách biệt (is_demo=true)',
                    is_demo=True,
                )
            )
        existing_demo = self.repo.all(ParkingSession, ParkingSession.is_demo.is_(True))
        if not existing_demo:
            entry_dt = now() - timedelta(hours=2)
            exit_dt = now() - timedelta(hours=1)
            session = self.repo.add(
                ParkingSession(
                    vehicle_id=vehicle.id,
                    slot_id='A04',
                    pricing_rule_id=pricing.id,
                    entry_time=entry_dt,
                    exit_time=exit_dt,
                    status='COMPLETED',
                    duration_minutes=60,
                    fee_vnd=pricing.base_fee_vnd,
                    entry_confidence=0.96,
                    exit_confidence=0.95,
                    is_demo=True,
                )
            )
            self.repo.add(
                Payment(
                    session_id=session.id,
                    amount_vnd=pricing.base_fee_vnd,
                    method='SIMULATED_QR',
                    status='PAID',
                    created_at=exit_dt,
                    paid_at=exit_dt,
                    is_demo=True,
                )
            )
            self.repo.add(
                RecognitionLog(
                    license_plate=demo_plate,
                    direction='ENTRY',
                    confidence=0.96,
                    processing_ms=38,
                    status='SUCCESS',
                    session_id=session.id,
                    is_simulated=True,
                    is_demo=True,
                    created_at=entry_dt,
                )
            )
            created_sessions = 1
            self.log(
                'DEMO_DATA_SEEDED',
                'Đã tạo dữ liệu mẫu được gắn cờ is_demo=true tách biệt khỏi dữ liệu vận hành.',
                is_demo=True,
                licensePlate=demo_plate,
            )
            self.emit('dashboard_stats_updated', reason='demo_data_seeded')
        return {'ok': True, 'createdDemoSessions': created_sessions, 'isDemo': True}

    def clear_explicit_demo_data(self) -> dict:
        """Delete only is_demo=True rows while preserving all real operational records."""
        self.simulation_only()
        deleted = self.repo.delete_demo_records()
        self.emit('dashboard_stats_updated', reason='demo_data_cleared')
        return {'ok': True, 'deletedDemoRecords': deleted}
