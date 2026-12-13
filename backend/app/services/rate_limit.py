from collections import deque
from ipaddress import ip_address
from math import ceil
from threading import Lock
from time import monotonic

from fastapi import Request


def client_identifier(request: Request) -> str:
    client = request.client
    peer = client.host if client else "unknown"
    settings = request.app.state.settings
    if not (settings.render or settings.vercel):
        return peer

    try:
        if not (peer == "unknown" and settings.vercel) and not ip_address(peer).is_private:
            return peer
    except ValueError:
        return peer

    forwarded = request.headers.getlist("x-forwarded-for")
    if not forwarded:
        return peer
    last_hop = ",".join(forwarded).rsplit(",", 1)[-1].strip()
    try:
        return str(ip_address(last_hop))
    except ValueError:
        return peer


class AnalysisRateLimiter:
    def __init__(self, limit: int, window_seconds: int):
        self.limit = limit
        self.window_seconds = window_seconds
        self._requests: dict[str, deque[float]] = {}
        self._lock = Lock()

    def retry_after(self, client_id: str, now: float | None = None) -> int | None:
        """Return None when allowed, otherwise the seconds until a request is allowed."""
        now = monotonic() if now is None else now
        with self._lock:
            expired = []
            for key, timestamps in self._requests.items():
                while timestamps and now - timestamps[0] >= self.window_seconds:
                    timestamps.popleft()
                if not timestamps:
                    expired.append(key)
            for key in expired:
                del self._requests[key]

            timestamps = self._requests.setdefault(client_id, deque())
            if len(timestamps) >= self.limit:
                return max(1, ceil(self.window_seconds - (now - timestamps[0])))
            timestamps.append(now)
            return None
