"""Cursor opaco y estable para paginar por `(created_at, id)` de lo más nuevo a lo más antiguo.

A diferencia de un offset, el cursor no se desplaza si entre dos páginas entran, salen o cambian
de estado filas anteriores: la página siguiente empieza justo después de la última fila vista.
"""

import base64
import binascii
from datetime import datetime
from uuid import UUID

from app.core.errors import BadRequestError


def encode_cursor(created_at: datetime, row_id: UUID) -> str:
    raw = f"{created_at.isoformat()}|{row_id}".encode()
    return base64.urlsafe_b64encode(raw).decode().rstrip("=")


def decode_cursor(cursor: str) -> tuple[datetime, UUID]:
    try:
        padded = cursor + "=" * (-len(cursor) % 4)
        raw = base64.urlsafe_b64decode(padded.encode()).decode()
        created_at, row_id = raw.split("|", 1)
        return datetime.fromisoformat(created_at), UUID(row_id)
    except (ValueError, binascii.Error, UnicodeDecodeError) as error:
        raise BadRequestError("INVALID_CURSOR", "El cursor de paginación no es válido.") from error
