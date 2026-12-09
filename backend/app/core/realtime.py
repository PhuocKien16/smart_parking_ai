import asyncio
from threading import Lock
from typing import Any

from fastapi import WebSocket

from app.models.entities import now


class RealtimeHub:
    """Thread-safe / async-compatible WebSocket event broadcaster."""

    def __init__(self) -> None:
        self._connections: set[WebSocket] = set()
        self._queues: dict[WebSocket, asyncio.Queue[dict[str, Any]]] = {}
        self._loops: dict[WebSocket, asyncio.AbstractEventLoop] = {}
        self._lock = Lock()

    def register(self, ws: WebSocket, loop: asyncio.AbstractEventLoop) -> asyncio.Queue[dict[str, Any]]:
        queue: asyncio.Queue[dict[str, Any]] = asyncio.Queue(maxsize=64)
        with self._lock:
            self._connections.add(ws)
            self._queues[ws] = queue
            self._loops[ws] = loop
        return queue

    def unregister(self, ws: WebSocket) -> None:
        with self._lock:
            self._connections.discard(ws)
            self._queues.pop(ws, None)
            self._loops.pop(ws, None)

    def publish(self, event_type: str, payload: dict[str, Any] | None = None) -> None:
        message: dict[str, Any] = {
            'type': event_type,
            'timestamp': now().isoformat(),
            'payload': payload or {},
        }
        with self._lock:
            targets = [(ws, self._queues[ws], self._loops[ws]) for ws in list(self._connections)]
        for _, queue, loop in targets:
            def _enqueue(q=queue, msg=message):
                if q.full():
                    try:
                        q.get_nowait()
                    except asyncio.QueueEmpty:
                        pass
                try:
                    q.put_nowait(msg)
                except asyncio.QueueFull:
                    pass
            try:
                loop.call_soon_threadsafe(_enqueue)
            except RuntimeError:
                pass
