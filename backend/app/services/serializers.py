from datetime import datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo

from app.models.entities import (
    ActivityLog,
    DeviceState,
    GateEvent,
    ParkingSession,
    ParkingSlot,
    Payment,
    RecognitionLog,
    User,
    Vehicle,
    now,
)


def utc(value: datetime) -> datetime:
    return value.replace(tzinfo=timezone.utc) if value.tzinfo is None else value.astimezone(timezone.utc)


def iso(value: datetime | None) -> str | None:
    return utc(value).isoformat() if value else None


def device_online(device: DeviceState, settings) -> bool:
    if device.status != 'ONLINE':
        return False
    if device.is_simulated:
        return settings.simulation_mode
    return (
        device.last_seen is not None
        and (now() - utc(device.last_seen)).total_seconds() <= settings.device_timeout_seconds
    )


def user_json(user: User) -> dict:
    initials = ''.join(part[0] for part in user.full_name.split()[-2:] if part).upper() or 'US'
    return {
        'id': user.id,
        'fullName': user.full_name,
        'email': user.email,
        'role': user.role,
        'avatarInitials': initials,
        'status': 'ACTIVE' if user.active else 'INACTIVE',
        'lastLoginAt': iso(user.last_login_at),
    }


def vehicle_json(vehicle: Vehicle) -> dict:
    return {
        'id': vehicle.id,
        'licensePlate': vehicle.license_plate,
        'ownerName': vehicle.owner_name,
        'phone': vehicle.phone,
        'vehicleType': vehicle.vehicle_type,
        'ticketType': vehicle.ticket_type,
        'color': vehicle.color,
        'notes': vehicle.notes,
        'isDemo': vehicle.is_demo,
        'createdAt': iso(vehicle.created_at),
    }


def gate_event_json(event: GateEvent, vehicles: dict[str, Vehicle] | None = None, recognitions: dict[str, RecognitionLog] | None = None) -> dict:
    plate = None
    confidence = None
    if vehicles and event.vehicle_id and event.vehicle_id in vehicles:
        plate = vehicles[event.vehicle_id].license_plate
    if recognitions and event.recognition_id in recognitions:
        rec = recognitions[event.recognition_id]
        plate = plate or rec.license_plate
        confidence = rec.confidence
    return {
        'id': event.id,
        'gateId': event.gate_id,
        'recognitionId': event.recognition_id,
        'vehicleId': event.vehicle_id,
        'licensePlate': plate,
        'confidence': confidence,
        'direction': event.direction,
        'status': event.status,
        'resultCode': event.result_code,
        'resultMessage': event.result_message,
        'slotId': event.slot_id,
        'sessionId': event.session_id,
        'safetyBlocked': event.safety_blocked,
        'passageSeen': event.passage_seen,
        'isDemo': event.is_demo,
        'createdAt': iso(event.created_at),
        'finishedAt': iso(event.finished_at),
    }


def snapshot(repo, settings, viewer: User | None = None, exclude_demo: bool = False) -> dict:
    all_vehicles = repo.all(Vehicle)
    if exclude_demo:
        all_vehicles = [v for v in all_vehicles if not v.is_demo]
    vehicles = {v.id: v for v in repo.all(Vehicle)}

    sessions = sorted(repo.all(ParkingSession), key=lambda s: utc(s.entry_time), reverse=True)
    if exclude_demo:
        sessions = [s for s in sessions if not s.is_demo]

    payments = sorted(repo.all(Payment), key=lambda p: utc(p.created_at), reverse=True)
    if exclude_demo:
        payments = [p for p in payments if not p.is_demo]

    payment_by_session = {p.session_id: p for p in payments}
    all_sessions_by_id = {s.id: s for s in repo.all(ParkingSession)}
    active_by_slot = {s.slot_id: s for s in sessions if s.status == 'ACTIVE'}
    pending = repo.pending_gate()

    devices = []
    for d in repo.all(DeviceState):
        status = d.status if device_online(d, settings) else 'OFFLINE'
        if d.id in ('backend_api', 'websocket'):
            status = 'ONLINE'
        devices.append({
            'id': d.id,
            'name': d.name,
            'category': d.category,
            'status': status,
            'detail': d.detail,
            'gpioOrEndpoint': d.endpoint,
            'requiredForGate': d.required_for_gate,
            'lastSyncAt': iso(d.last_seen),
            'isSimulated': d.is_simulated,
        })

    slot_sensor = next((d['status'] for d in devices if d['id'] == 'ir_slots'), 'OFFLINE')
    slots = []
    for slot in sorted(repo.all(ParkingSlot), key=lambda s: s.id):
        active = active_by_slot.get(slot.id)
        slots.append({
            'id': slot.id,
            'label': f'Vị trí {slot.id}',
            'sensorId': slot.sensor_id,
            'occupied': slot.occupied,
            'sensorStatus': slot_sensor,
            'activeSessionId': active.id if active else None,
            'vehicleColor': vehicles[active.vehicle_id].color if active and active.vehicle_id in vehicles else '#334155',
            'updatedAt': iso(slot.updated_at),
        })

    logs = sorted(repo.all(RecognitionLog), key=lambda r: utc(r.created_at), reverse=True)
    if exclude_demo:
        logs = [r for r in logs if not r.is_demo]

    activities = sorted(repo.all(ActivityLog), key=lambda a: utc(a.created_at), reverse=True)
    if exclude_demo:
        activities = [a for a in activities if not a.is_demo]
    activities = activities[:120]

    rule = repo.pricing()
    pending_rec = repo.get(RecognitionLog, pending.recognition_id) if pending else None
    pending_plate = (
        vehicles[pending.vehicle_id].license_plate
        if pending and pending.vehicle_id and pending.vehicle_id in vehicles
        else (pending_rec.license_plate if pending_rec else None)
    )
    gate_stage = 'IDLE'
    if pending:
        gate_stage = 'SCANNING' if pending.status == 'NEEDS_REVIEW' else f'GATE_OPEN_{pending.direction}'

    gate = {
        'eventId': pending.id if pending else None,
        'recognitionId': pending.recognition_id if pending else None,
        'needsManualReview': bool(pending and pending.status == 'NEEDS_REVIEW'),
        'stage': gate_stage,
        'barrierOpen': bool(pending and pending.status == 'PENDING'),
        'entrySensorTriggered': bool(pending),
        'safetySensorBlocked': pending.safety_blocked if pending else False,
        'pendingDirection': pending.direction if pending else None,
        'pendingPlate': pending_plate,
        'pendingSlotId': pending.slot_id if pending else None,
        'pendingSessionId': pending.session_id if pending else None,
        'pendingConfidence': pending_rec.confidence if pending_rec else 0,
        'pendingVehicleColor': (
            vehicles[pending.vehicle_id].color
            if pending and pending.vehicle_id and pending.vehicle_id in vehicles
            else '#334155'
        ),
        'startedAt': iso(pending.created_at) if pending else None,
        'lastError': pending.result_message if pending and pending.status == 'NEEDS_REVIEW' else None,
    }

    free = sum(not s['occupied'] and not s['activeSessionId'] for s in slots)
    offline = any(d['requiredForGate'] and d['status'] != 'ONLINE' for d in devices)
    if offline:
        mode = 'OFFLINE'
    elif pending and pending.status == 'NEEDS_REVIEW':
        mode = 'SCANNING'
    elif pending:
        mode = 'IN' if pending.direction == 'ENTRY' else 'OUT'
    elif free == 0:
        mode = 'FULL'
    else:
        mode = 'READY'

    line1 = {
        'READY': 'SMART PARKING',
        'FULL': 'PARKING FULL',
        'OFFLINE': 'SYSTEM OFFLINE',
        'SCANNING': 'MANUAL REVIEW',
    }.get(mode, f'{mode}:{gate["pendingPlate"] or "---"}')

    synced_at = iso(now())
    return {
        'syncedAt': synced_at,
        'slots': slots,
        'vehicles': [vehicle_json(v) for v in all_vehicles],
        'sessions': [
            {
                'id': s.id,
                'vehicleId': s.vehicle_id,
                'licensePlate': vehicles[s.vehicle_id].license_plate,
                'slotId': s.slot_id,
                'entryTime': iso(s.entry_time),
                'exitTime': iso(s.exit_time),
                'durationMinutes': s.duration_minutes,
                'feeVnd': s.fee_vnd,
                'status': s.status,
                'entryConfidence': s.entry_confidence,
                'exitConfidence': s.exit_confidence,
                'paymentId': payment_by_session[s.id].id if s.id in payment_by_session else None,
                'isDemo': s.is_demo,
            }
            for s in sessions
        ],
        'payments': [
            {
                'id': p.id,
                'sessionId': p.session_id,
                'licensePlate': vehicles[all_sessions_by_id[p.session_id].vehicle_id].license_plate,
                'slotId': all_sessions_by_id[p.session_id].slot_id,
                'amountVnd': p.amount_vnd,
                'method': p.method,
                'status': p.status,
                'isDemo': p.is_demo,
                'createdAt': iso(p.created_at),
                'paidAt': iso(p.paid_at),
            }
            for p in payments
        ],
        'alprLogs': [
            {
                'id': r.id,
                'licensePlate': r.license_plate,
                'confidence': r.confidence,
                'direction': r.direction,
                'timestamp': iso(r.created_at),
                'processingMs': r.processing_ms,
                'status': 'FAILED' if r.status == 'FAILED' else 'SUCCESS' if r.status == 'SUCCESS' else 'NEEDS_REVIEW',
                'reviewStatus': r.status,
                'reviewedBy': r.reviewed_by,
                'reviewedAt': iso(r.reviewed_at),
                'errorReason': r.error_reason,
                'sessionId': r.session_id,
                'isSimulated': r.is_simulated,
                'isDemo': r.is_demo,
                'vehicleColor': '#334155',
            }
            for r in logs
        ],
        'activities': [
            {
                'id': a.id,
                'type': a.type,
                'title': a.title,
                'description': a.description,
                'timestamp': iso(a.created_at),
                'status': a.status,
                'isDemo': a.is_demo,
                'metadata': a.details,
                **{key: a.details[key] for key in ('licensePlate', 'slotId') if key in a.details},
            }
            for a in activities
        ],
        'notifications': [],
        'devices': devices,
        'gate': gate,
        'lcd': {
            'line1': line1[:16],
            'line2': f'FREE: {free}/4',
            'mode': mode,
            'updatedAt': synced_at,
        },
        'settings': {
            'baseFeeVnd': rule.base_fee_vnd if rule else 5000,
            'hourlyFeeVnd': rule.hourly_fee_vnd if rule else 5000,
            'monthlyFreeExit': rule.monthly_free_exit if rule else True,
            'autoSimulatePassageDelayMs': 2200,
            'simulationMode': settings.simulation_mode,
            'apiBaseUrl': f'http://localhost:{settings.app_port}',
            'wsUrl': f'ws://localhost:{settings.app_port}/ws',
        },
        'users': [
            user_json(u)
            for u in repo.all(User)
            if viewer is None or viewer.role == 'ADMIN' or u.id == viewer.id
        ],
    }


def build_analytics_intervals(local_tz: ZoneInfo, today, range_name: str):
    intervals = []
    if range_name == 'day':
        midnight = datetime.combine(today, time(), local_tz)
        intervals = [
            (
                f'{hour:02}–{hour + 4:02}h',
                midnight + timedelta(hours=hour),
                midnight + timedelta(hours=hour + 4),
            )
            for hour in range(0, 24, 4)
        ]
    elif range_name == 'week':
        for d in range(6, -1, -1):
            start = datetime.combine(today - timedelta(days=d), time(), local_tz)
            intervals.append((start.strftime('%d/%m'), start, start + timedelta(days=1)))
    else:
        for w in range(3, -1, -1):
            end = datetime.combine(today + timedelta(days=1 - w * 7), time(), local_tz)
            intervals.append((f'Tuần {4 - w}', end - timedelta(days=7), end))
    return intervals


def dashboard_overview(state: dict, range_name: str = 'week', tz_name: str = 'Asia/Ho_Chi_Minh') -> dict:
    local_tz = ZoneInfo(tz_name)
    reference = now().astimezone(local_tz)
    today = reference.date()

    def local(value: str | None):
        return datetime.fromisoformat(value).astimezone(local_tz) if value else None

    def entries(day) -> int:
        return sum(local(s['entryTime']).date() == day for s in state['sessions'])

    def revenue(day) -> int:
        return sum(
            p['amountVnd']
            for p in state['payments']
            if p['status'] == 'PAID' and p['paidAt'] and local(p['paidAt']).date() == day
        )

    def trend(curr: int, prev: int) -> int:
        return round((curr - prev) / prev * 100) if prev else 0

    yesterday = today - timedelta(days=1)
    occupied = sum(s['occupied'] for s in state['slots'])
    available = sum(not s['occupied'] and not s['activeSessionId'] for s in state['slots'])
    kpi = {
        'totalSlots': 4,
        'availableSlots': available,
        'occupiedSlots': occupied,
        'occupancyPercent': round(available / 4 * 100),
        'todayEntries': entries(today),
        'yesterdayEntries': entries(yesterday),
        'entriesTrendPercent': trend(entries(today), entries(yesterday)),
        'todayRevenueVnd': revenue(today),
        'yesterdayRevenueVnd': revenue(yesterday),
        'revenueTrendPercent': trend(revenue(today), revenue(yesterday)),
        'activeSessionsCount': sum(s['status'] == 'ACTIVE' for s in state['sessions']),
        'entrySparkline': [entries(today - timedelta(days=d)) for d in range(6, -1, -1)],
        'revenueSparkline': [revenue(today - timedelta(days=d)) for d in range(6, -1, -1)],
    }

    intervals = build_analytics_intervals(local_tz, today, range_name)
    traffic = []
    for label, start, end in intervals:
        traffic.append({
            'label': label,
            'incoming': sum(start <= local(s['entryTime']) < end for s in state['sessions']),
            'outgoing': sum(
                bool(s['exitTime']) and start <= local(s['exitTime']) < end for s in state['sessions']
            ),
            'revenueVnd': sum(
                p['amountVnd']
                for p in state['payments']
                if p['status'] == 'PAID' and p['paidAt'] and start <= local(p['paidAt']) < end
            ),
        })

    slot_usage = [
        {
            'slotId': slot_id,
            'sessionsCount': sum(s['slotId'] == slot_id for s in state['sessions']),
        }
        for slot_id in ('A01', 'A02', 'A03', 'A04')
    ]

    return {
        'kpi': kpi,
        'traffic': traffic,
        'slotUsage': slot_usage,
        'lcd': state['lcd'],
        'syncedAt': state['syncedAt'],
    }


def traffic_analytics(state: dict, range_name: str = 'week', tz_name: str = 'Asia/Ho_Chi_Minh') -> dict:
    overview = dashboard_overview(state, range_name, tz_name)
    total_in = sum(point['incoming'] for point in overview['traffic'])
    total_out = sum(point['outgoing'] for point in overview['traffic'])
    return {
        'range': range_name,
        'timezone': tz_name,
        'totalIncoming': total_in,
        'totalOutgoing': total_out,
        'activeSessionsCount': overview['kpi']['activeSessionsCount'],
        'series': [
            {
                'label': point['label'],
                'incoming': point['incoming'],
                'outgoing': point['outgoing'],
            }
            for point in overview['traffic']
        ],
        'slotUsage': overview['slotUsage'],
    }


def revenue_analytics(state: dict, range_name: str = 'week', tz_name: str = 'Asia/Ho_Chi_Minh') -> dict:
    overview = dashboard_overview(state, range_name, tz_name)
    paid_payments = [p for p in state['payments'] if p['status'] == 'PAID']
    pending_payments = [p for p in state['payments'] if p['status'] == 'PENDING']
    by_method: dict[str, int] = {'CASH': 0, 'SIMULATED_QR': 0, 'MONTHLY_PASS': 0}
    for p in paid_payments:
        by_method[p['method']] = by_method.get(p['method'], 0) + p['amountVnd']
    return {
        'range': range_name,
        'timezone': tz_name,
        'currency': 'VND',
        'todayRevenueVnd': overview['kpi']['todayRevenueVnd'],
        'yesterdayRevenueVnd': overview['kpi']['yesterdayRevenueVnd'],
        'periodPaidRevenueVnd': sum(point['revenueVnd'] for point in overview['traffic']),
        'totalPaidRevenueVnd': sum(p['amountVnd'] for p in paid_payments),
        'pendingAmountVnd': sum(p['amountVnd'] for p in pending_payments),
        'paidTransactionsCount': len(paid_payments),
        'pendingTransactionsCount': len(pending_payments),
        'byMethodVnd': by_method,
        'series': [
            {
                'label': point['label'],
                'revenueVnd': point['revenueVnd'],
            }
            for point in overview['traffic']
        ],
    }
