import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel


def normalize_plate(value: str) -> str:
    cleaned = re.sub(r'[^A-Z0-9]', '', value.upper())
    match = re.fullmatch(r'(\d{2}[A-Z][A-Z0-9]?)(\d{5})', cleaned)
    if match:
        return f'{match[1]}-{match[2][:3]}.{match[2][3:]}'
    match = re.fullmatch(r'(\d{2}[A-Z])(\d{4})', cleaned)
    if match:
        return f'{match[1]}-{match[2]}'
    raise ValueError('Biển số không hợp lệ (ví dụ: 51A-123.45 hoặc 29A-1234).')


class CamelSchema(BaseModel):
    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        extra='forbid',
        str_strip_whitespace=True,
    )


class LoginRequest(CamelSchema):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=256)


class VehicleCreate(CamelSchema):
    license_plate: str
    owner_name: str = Field(default='', max_length=120)
    phone: str = Field(default='', max_length=30)
    vehicle_type: Literal['CAR', 'SUV', 'EV'] = 'CAR'
    ticket_type: Literal['VISITOR', 'MONTHLY'] = 'VISITOR'
    color: str = Field(default='#334155', pattern=r'^#[0-9a-fA-F]{6}$')
    notes: str = Field(default='', max_length=2000)

    _normalize = field_validator('license_plate')(normalize_plate)


class RecognitionRequest(CamelSchema):
    direction: Literal['ENTRY', 'EXIT']
    plate_input: str | None = Field(default=None, max_length=32)
    force_fail: bool = False
    simulated_confidence: float | None = Field(default=None, ge=0.0, le=1.0)
    vehicle_color: str = Field(default='#334155', pattern=r'^#[0-9a-fA-F]{6}$')
    request_key: str = Field(min_length=8, max_length=80)


class ManualReviewRequest(CamelSchema):
    decision: Literal['APPROVE', 'REJECT']
    license_plate: str | None = Field(default=None, max_length=32)
    notes: str = Field(default='', max_length=500)


class PassageConfirmationRequest(CamelSchema):
    confirmation_key: str = Field(min_length=8, max_length=80)
    payment_method: Literal['CASH', 'SIMULATED_QR', 'MONTHLY_PASS'] = 'CASH'


class SafetySensorUpdate(CamelSchema):
    blocked: bool


class PricingUpdate(CamelSchema):
    base_fee_vnd: int = Field(ge=0, le=10_000_000)
    hourly_fee_vnd: int = Field(ge=0, le=10_000_000)
    monthly_free_exit: bool


class DeviceStatusUpdate(CamelSchema):
    status: Literal['ONLINE', 'OFFLINE', 'WARNING']


class RoleUpdate(CamelSchema):
    role: Literal['ADMIN', 'STAFF', 'OPERATOR', 'VIEWER']


class Esp32SyncRequest(CamelSchema):
    slots: list[bool] = Field(min_length=4, max_length=4)
    gate_open: bool = False
    safe_blocked: bool = False
    event_id: str | None = None
    passage_confirmed: bool = False
    confirmation_key: str | None = Field(default=None, min_length=8, max_length=80)
