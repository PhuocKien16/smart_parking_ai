from fastapi import APIRouter, HTTPException, Request
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.api.deps import envelope

router = APIRouter(tags=['Health'])


def _check_health(request: Request) -> dict:
    sessions = request.app.state.sessions
    engine = request.app.state.engine
    settings = request.app.state.settings
    try:
        with sessions() as db:
            db.execute(text('SELECT 1'))
            if db.scalar(text('SELECT count(*) FROM parking_slots')) != 4:
                raise HTTPException(status_code=503, detail='Cần chạy migration và seed đủ 4 vị trí đỗ (A01–A04).')
            if db.scalar(text('SELECT count(*) FROM pricing_rules WHERE active')) != 1:
                raise HTTPException(status_code=503, detail='Biểu phí hệ thống chưa sẵn sàng.')
        return {
            'status': 'ok',
            'database': engine.dialect.name,
            'simulationMode': settings.simulation_mode,
            'hardwareOutputEnabled': False,
            'timezone': settings.timezone,
            'currency': settings.currency,
        }
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail='Database chưa sẵn sàng.')


@router.get('/api/v1/health')
def api_v1_health(request: Request):
    return envelope(_check_health(request))


@router.get('/health')
def root_health(request: Request):
    return _check_health(request)
