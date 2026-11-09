"""Auditoría de integridad de solo lectura (PROD-19).

Desde backend/: .venv/bin/python -m scripts.integrity_audit
Usa SAFE_DATABASE_URL. Imprime un informe JSON (sin datos personales: solo ids)
y sale con código 1 si alguna invariante de severidad `error` falla.
Nunca modifica datos: las correcciones requieren un script propio y revisado.
"""

import asyncio
import json
import sys
from datetime import UTC, datetime

from sqlalchemy import text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import Settings
from app.modules.admin.integrity import run_integrity_audit, summarize


async def main() -> int:
    settings = Settings()
    engine = create_async_engine(settings.async_database_url())
    try:
        async with async_sessionmaker(engine, expire_on_commit=False)() as session:
            database = await session.scalar(text("SELECT current_database()"))
            await session.rollback()
            findings = await run_integrity_audit(session)
    finally:
        await engine.dispose()
    report = {"database": database, "generated_at": datetime.now(UTC).isoformat()}
    report.update(summarize(findings))
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 1 if report["errors"] else 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
