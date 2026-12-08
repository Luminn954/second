from __future__ import annotations

from typing import Any


class AppError(Exception):
    def __init__(
        self,
        message: str,
        *,
        status_code: int = 400,
        code: str = "BAD_REQUEST",
        details: Any = None,
    ) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code
        self.code = code
        self.details = details


class UnauthorizedError(AppError):
    def __init__(self, message: str = "Autentikasi diperlukan.", code: str = "UNAUTHORIZED") -> None:
        super().__init__(message, status_code=401, code=code)


class ForbiddenError(AppError):
    def __init__(self, message: str = "Akses ditolak.", code: str = "FORBIDDEN") -> None:
        super().__init__(message, status_code=403, code=code)


class NotFoundError(AppError):
    def __init__(self, message: str = "Data tidak ditemukan.", code: str = "NOT_FOUND") -> None:
        super().__init__(message, status_code=404, code=code)


class ConflictError(AppError):
    def __init__(
        self,
        message: str = "Konflik state atau versi data.",
        code: str = "CONFLICT",
        details: Any = None,
    ) -> None:
        super().__init__(message, status_code=409, code=code, details=details)


class ValidationAppError(AppError):
    def __init__(
        self,
        message: str,
        code: str = "VALIDATION_ERROR",
        details: Any = None,
    ) -> None:
        super().__init__(message, status_code=422, code=code, details=details)


class RateLimitError(AppError):
    def __init__(self, message: str = "Terlalu banyak permintaan. Coba lagi sebentar.") -> None:
        super().__init__(message, status_code=429, code="RATE_LIMITED")
