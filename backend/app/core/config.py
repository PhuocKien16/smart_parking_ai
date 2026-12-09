from functools import lru_cache
from pathlib import Path

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[2] / '.env',
        extra='ignore',
        hide_input_in_errors=True,
    )

    db_host: str = 'localhost'
    db_port: int = 5432
    db_name: str = 'smart_parking_ai'
    db_user: str = 'parking_user'
    app_host: str = '127.0.0.1'
    app_port: int = 8888
    database_url: str = 'postgresql+psycopg://parking_user@localhost:5432/smart_parking_ai'
    jwt_secret: str = Field(min_length=32)
    admin_email: str = 'admin@smartparking.vn'
    admin_password: str = Field(min_length=12)
    staff_email: str = 'staff@smartparking.vn'
    staff_password: str | None = Field(default=None, min_length=12)
    cors_origins: list[str] = ['http://localhost:5174', 'http://127.0.0.1:5174']
    simulation_mode: bool = True
    device_token: str = Field(min_length=24)
    device_timeout_seconds: int = Field(default=10, ge=2, le=300)
    ai_source_dir: str = str(Path(__file__).resolve().parents[3] / 'ai_server')
    enable_camera: bool = False
    timezone: str = 'Asia/Ho_Chi_Minh'
    currency: str = 'VND'
    low_confidence_threshold: float = Field(default=0.80, ge=0.1, le=1.0)
    min_review_confidence: float = Field(default=0.45, ge=0.05, le=0.95)

    @model_validator(mode='after')
    def validate_runtime(self):
        if not self.database_url.startswith(('postgresql+psycopg://', 'sqlite')):
            raise ValueError('Use PostgreSQL with psycopg (SQLite is supported only for isolated tests).')
        if self.enable_camera and self.simulation_mode:
            raise ValueError('Camera hardware must remain disabled while SIMULATION_MODE=true.')
        secrets_to_check = [self.jwt_secret, self.admin_password, self.device_token]
        if self.staff_password:
            secrets_to_check.append(self.staff_password)
        for secret in secrets_to_check:
            if secret.startswith(('REPLACE_', 'CHANGE_ME')):
                raise ValueError('Replace placeholder secrets in backend/.env before starting.')
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()
