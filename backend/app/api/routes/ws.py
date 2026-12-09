import asyncio

from fastapi import APIRouter, HTTPException, WebSocket, WebSocketDisconnect

from app.api.deps import authenticate_token_value
from app.models.entities import now
from app.repositories.parking_repository import ParkingRepository
from app.services.serializers import iso

router = APIRouter(tags=['Realtime WebSocket'])


@router.websocket('/ws')
async def websocket_endpoint(socket: WebSocket):
    settings = socket.app.state.settings
    sessions = socket.app.state.sessions
    hub = socket.app.state.hub

    origin = socket.headers.get('origin')
    if origin not in settings.cors_origins:
        await socket.close(code=1008)
        return

    await socket.accept()
    loop = asyncio.get_running_loop()
    queue = hub.register(socket, loop)
    try:
        handshake = await asyncio.wait_for(socket.receive_json(), timeout=10)
        token = handshake.get('token', '') if isinstance(handshake, dict) else ''

        def validate_user():
            with sessions() as db:
                authenticate_token_value(token, ParkingRepository(db), settings.jwt_secret)

        await asyncio.to_thread(validate_user)
        await socket.send_json({'type': 'invalidate', 'timestamp': iso(now()), 'payload': {'connected': True}})

        while True:
            try:
                event = await asyncio.wait_for(queue.get(), timeout=2.0)
                await asyncio.to_thread(validate_user)
                await socket.send_json(event)
            except asyncio.TimeoutError:
                await asyncio.to_thread(validate_user)
                await socket.send_json({'type': 'invalidate', 'timestamp': iso(now()), 'payload': {}})
    except (WebSocketDisconnect, HTTPException, asyncio.TimeoutError, ValueError, AttributeError):
        try:
            await socket.close(code=1008)
        except RuntimeError:
            pass
    finally:
        hub.unregister(socket)
