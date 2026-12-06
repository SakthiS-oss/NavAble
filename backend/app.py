"""ASGI entry point: ``uvicorn backend.app:app``. The routes live in ``backend.api``."""

from backend.api import app

__all__ = ["app"]
