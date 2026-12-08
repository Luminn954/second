from __future__ import annotations

import asyncio
from collections import defaultdict
from typing import Any

from fastapi import WebSocket


class RealtimeHub:
    """In-memory WebSocket broadcaster grouped by logical channels (public, user:<id>, staff)."""

    def __init__(self) -> None:
        self._channels: dict[str, set[WebSocket]] = defaultdict(set)

    async def connect(self, websocket: WebSocket, channels: list[str]) -> None:
        await websocket.accept()
        for ch in channels:
            self._channels[ch].add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        for sockets in self._channels.values():
            sockets.discard(websocket)

    async def broadcast(self, channel: str, payload: dict[str, Any]) -> None:
        targets = list(self._channels.get(channel, set()))
        dead: list[WebSocket] = []
        for ws in targets:
            try:
                await ws.send_json(payload)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.disconnect(ws)

    def publish_sync(self, channel: str, payload: dict[str, Any]) -> None:
        """Best-effort dispatch from synchronous service calls."""
        try:
            loop = asyncio.get_running_loop()
            loop.create_task(self.broadcast(channel, payload))
        except RuntimeError:
            pass


realtime_hub = RealtimeHub()
