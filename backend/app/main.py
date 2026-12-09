import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError, OperationalError

from app.api.routes import (
    analytics,
    auth,
    dashboard,
    devices,
    gate_events,
    health,
    legacy,
    parking_sessions,
    parking_slots,
    payments,
    recognition_logs,
    simulation,
    users_settings,
    vehicles,
    ws,
)
from app.core.config import get_settings
from app.core.database import make_engine, make_session_factory
from app.core.exceptions import DomainError
from app.core.realtime import RealtimeHub
from app.integrations.vision_adapter import VisionAdapter


def create_app(settings=None, engine=None) -> FastAPI:
    settings = settings or get_settings()
    owns_engine = engine is None
    engine = engine or make_engine(settings.database_url)
    sessions = make_session_factory(engine)
    vision = VisionAdapter(settings)
    hub = RealtimeHub()

    @asynccontextmanager
    async def lifespan(_: FastAPI):
        await asyncio.to_thread(vision.start)
        try:
            yield
        finally:
            await asyncio.to_thread(vision.stop)
            if owns_engine:
                engine.dispose()

    app = FastAPI(
        title='Smart Parking AI API',
        description='Phase 2 Modular Monolith Backend for Smart Parking AI (Port 8888)',
        version='2.1.0',
        lifespan=lifespan,
    )
    app.state.settings = settings
    app.state.engine = engine
    app.state.sessions = sessions
    app.state.vision = vision
    app.state.hub = hub

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
        allow_headers=['Authorization', 'Content-Type', 'X-Device-Token'],
    )

    @app.exception_handler(DomainError)
    async def handle_domain_error(_, exc: DomainError):
        return JSONResponse(
            status_code=exc.status,
            content={'error': {'code': exc.code, 'message': exc.message}},
        )

    @app.exception_handler(IntegrityError)
    async def handle_integrity_error(_, __: IntegrityError):
        return JSONResponse(
            status_code=409,
            content={
                'error': {
                    'code': 'DATA_CONFLICT',
                    'message': 'Dữ liệu trùng lặp hoặc vi phạm ràng buộc toàn vẹn.',
                }
            },
        )

    @app.exception_handler(OperationalError)
    async def handle_database_error(_, __: OperationalError):
        return JSONResponse(
            status_code=503,
            content={
                'error': {
                    'code': 'DATABASE_UNAVAILABLE',
                    'message': 'Không thể kết nối cơ sở dữ liệu PostgreSQL.',
                }
            },
        )

    for router_module in (
        health,
        auth,
        dashboard,
        parking_slots,
        vehicles,
        parking_sessions,
        recognition_logs,
        gate_events,
        devices,
        payments,
        analytics,
        users_settings,
        simulation,
        legacy,
        ws,
    ):
        app.include_router(router_module.router)

    return app


def __getattr__(name: str):
    if name == 'app':
        return create_app()
    raise AttributeError(name)


if __name__ == '__main__':
    import uvicorn

    cfg = get_settings()
    uvicorn.run('app.main:app', host=cfg.app_host, port=cfg.app_port, reload=False)
