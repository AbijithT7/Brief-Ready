from collections import deque
from math import ceil
from threading import Lock
from time import monotonic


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
