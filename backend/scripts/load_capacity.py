"""Local, disposable PROD-08 capacity run using the existing httpx dependency.

Run from ``backend/`` with ``SAFE_TEST_DATABASE_URL`` configured. This runner
refuses every database except the dedicated ``safe_test`` database, creates
one synthetic owner with 1,000 companies and 24 periods each, exercises the
real FastAPI ASGI application, and removes its data in a ``finally`` block.
It does not create external network traffic or model a reverse proxy/multiple
workers; results describe this local single-process application and database.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import logging
import math
import secrets
import time
import uuid
from collections.abc import Awaitable, Callable, Sequence
from datetime import date, datetime, timedelta
from typing import Any
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

import httpx
from argon2 import PasswordHasher, Type
from sqlalchemy import event, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.main import create_app
from app.modules.admin.integrity import run_integrity_audit, summarize
from app.modules.finance.drafts import FINANCIAL_CLOSE_REQUIRED_CODES

COMPANY_COUNT = 1_000
HISTORICAL_MONTHS = 24
CONCURRENT_REQUESTS = 100
QUERY_TARGET_MS = 3_000
INDICATOR_TARGET_MS = 5_000
PASSWORD_HASHER = PasswordHasher(type=Type.ID)


def percentile(values: Sequence[float], percent: float) -> float:
    """Return the nearest-rank percentile, matching common load-test reports."""
    if not values:
        raise ValueError("percentile requires at least one sample")
    if not 0 <= percent <= 100:
        raise ValueError("percent must be between 0 and 100")
    ordered = sorted(values)
    rank = max(1, math.ceil(percent / 100 * len(ordered)))
    return round(ordered[rank - 1], 2)


def summarize_latencies(values: Sequence[float], *, target_ms: int) -> dict[str, object]:
    """Build a compact report and compare its p95 with a positive SLO target."""
    if target_ms <= 0:
        raise ValueError("target_ms must be positive")
    return {
        "count": len(values),
        "p50_ms": percentile(values, 50),
        "p95_ms": percentile(values, 95),
        "p99_ms": percentile(values, 99),
        "target_ms": target_ms,
        "within_target": percentile(values, 95) <= target_ms,
    }


async def _timed_request(
    request: Callable[[], Awaitable[httpx.Response]],
) -> tuple[float, int | None]:
    started = time.perf_counter()
    try:
        response = await request()
        return (time.perf_counter() - started) * 1_000, response.status_code
    except httpx.HTTPError:
        return (time.perf_counter() - started) * 1_000, None


async def _measure(
    requests: Sequence[Callable[[], Awaitable[httpx.Response]]],
    *,
    target_ms: int,
    pool_state: dict[str, int],
) -> dict[str, object]:
    pool_state["peak"] = pool_state["checked_out"]
    wall_started = time.perf_counter()
    samples = await asyncio.gather(*(_timed_request(request) for request in requests))
    wall_seconds = time.perf_counter() - wall_started
    latencies = [latency for latency, _ in samples]
    statuses = [status for _, status in samples]
    errors = sum(status is None or status < 200 or status >= 300 for status in statuses)
    return {
        **summarize_latencies(latencies, target_ms=target_ms),
        "errors": errors,
        "http_status_counts": {str(status): statuses.count(status) for status in set(statuses)},
        "wall_seconds": round(wall_seconds, 2),
        "requests_per_second": round(len(requests) / wall_seconds, 2) if wall_seconds else 0,
        "max_db_connections_in_use": pool_state["peak"],
        "slo_met": errors == 0 and percentile(latencies, 95) <= target_ms,
    }


async def _database_target(settings: Settings) -> tuple[str, str]:
    url = settings.test_database_url
    if not url:
        raise RuntimeError("SAFE_TEST_DATABASE_URL debe apuntar a la base desechable safe_test")
    database_name = urlsplit(url).path.lstrip("/")
    if database_name != "safe_test":
        raise RuntimeError("El runner PROD-08 solo permite la base dedicada safe_test")
    return url, database_name


async def _seed_synthetic_data(
    session: AsyncSession, *, company_count: int, ruc_base: int, closing_period: date
) -> tuple[uuid.UUID, str, str, list[uuid.UUID]]:
    email = f"prod08-{uuid.uuid4().hex}@example.org"
    password = secrets.token_urlsafe(24)
    role_id = await session.scalar(text("SELECT rol_id FROM public.rol WHERE codigo='EMPRESA'"))
    if role_id is None:
        raise RuntimeError("Falta el rol EMPRESA en safe_test")

    user_id = await session.scalar(
        text(
            "INSERT INTO public.usuario "
            "(rol_id,nombres,apellidos,correo,password_hash,correo_verificado) "
            "VALUES (:role,'PROD-08','Synthetic',:email,:password,true) "
            "RETURNING usuario_id"
        ),
        {"role": role_id, "email": email, "password": PASSWORD_HASHER.hash(password)},
    )
    catalogs = (
        await session.execute(
            text(
                "SELECT activity.actividad_economica_id,cluster.cluster_id,"
                "structure.estructura_societaria_id,taxpayer.tipo_contribuyente_id "
                "FROM public.actividad_economica activity "
                "JOIN public.cluster_industria cluster "
                "ON cluster.cluster_id=activity.cluster_predeterminado_id "
                "JOIN public.estructura_societaria structure "
                "ON structure.activo AND structure.tipo_persona='JURIDICA' "
                "JOIN public.tipo_contribuyente taxpayer "
                "ON taxpayer.activo AND taxpayer.tipo_persona='JURIDICA' "
                "WHERE activity.activo AND cluster.codigo='SERVICIOS' "
                "ORDER BY activity.codigo_ciiu LIMIT 1"
            )
        )
    ).one_or_none()
    if catalogs is None:
        raise RuntimeError("No hay catálogos activos de empresa para los datos sintéticos")
    activity_id, cluster_id, structure_id, taxpayer_id = catalogs

    companies = (
        (
            await session.execute(
                text(
                    "INSERT INTO public.empresa "
                    "(usuario_id,actividad_economica_id,cluster_id,estructura_societaria_id,"
                    "tipo_contribuyente_id,ruc,razon_social,nombre_comercial,tamano_empresa,"
                    "etapa_negocio) "
                    "SELECT :user_id,:activity_id,:cluster_id,:structure_id,:taxpayer_id,"
                    "lpad((CAST(:ruc_base AS bigint)+n)::text,10,'0')||'001',"
                    "'SAFE PROD-08 Synthetic '||n,'SAFE Synthetic','PEQUENA','INICIO' "
                    "FROM generate_series(1,:company_count) AS generated(n) RETURNING empresa_id"
                ),
                {
                    "user_id": user_id,
                    "activity_id": activity_id,
                    "cluster_id": cluster_id,
                    "structure_id": structure_id,
                    "taxpayer_id": taxpayer_id,
                    "ruc_base": ruc_base,
                    "company_count": company_count,
                },
            )
        )
        .scalars()
        .all()
    )
    company_ids = list(companies)

    await session.execute(
        text(
            "INSERT INTO public.registro_financiero "
            "(empresa_id,cluster_id_snapshot,tamano_empresa_snapshot,etapa_negocio_snapshot,"
            "periodo,version,estado,ingresos_operacionales,costo_ventas,gastos_administracion,"
            "utilidad_neta,descuadre_balance,balance_cuadrado) "
            "SELECT company.empresa_id,company.cluster_id,company.tamano_empresa,"
            "company.etapa_negocio,(CAST(:closing_period AS date) "
            "- (month_offset*INTERVAL '1 month'))::date,1,'VIGENTE',"
            "1000+(month_offset*10),400,100,500+(month_offset*10),0,true "
            "FROM public.empresa company CROSS JOIN generate_series(1,:months) AS month_offset "
            "WHERE company.usuario_id=:user_id"
        ),
        {"months": HISTORICAL_MONTHS, "user_id": user_id, "closing_period": closing_period},
    )
    await session.commit()
    return user_id, email, password, company_ids


async def _cleanup_synthetic_data(session: AsyncSession, user_id: uuid.UUID) -> None:
    async with session.begin():
        await session.execute(text("ALTER TABLE public.valor_financiero DISABLE TRIGGER USER"))
        await session.execute(
            text(
                "DELETE FROM public.valor_financiero value USING public.registro_financiero record "
                "JOIN public.empresa company USING (empresa_id) "
                "WHERE value.registro_financiero_id=record.registro_financiero_id "
                "AND company.usuario_id=:user_id"
            ),
            {"user_id": user_id},
        )
        await session.execute(
            text(
                "ALTER TABLE public.registro_financiero "
                "DISABLE TRIGGER trg_registro_financiero_delete"
            )
        )
        await session.execute(
            text(
                "ALTER TABLE public.resultado_indicador "
                "DISABLE TRIGGER trg_resultado_indicador_no_delete"
            )
        )
        await session.execute(
            text(
                "DELETE FROM public.registro_financiero record USING public.empresa company "
                "WHERE record.empresa_id=company.empresa_id AND company.usuario_id=:user_id"
            ),
            {"user_id": user_id},
        )
        await session.execute(
            text(
                "ALTER TABLE public.resultado_indicador "
                "ENABLE TRIGGER trg_resultado_indicador_no_delete"
            )
        )
        await session.execute(
            text(
                "ALTER TABLE public.registro_financiero "
                "ENABLE TRIGGER trg_registro_financiero_delete"
            )
        )
        await session.execute(text("ALTER TABLE public.valor_financiero ENABLE TRIGGER USER"))
        await session.execute(
            text("DELETE FROM public.empresa WHERE usuario_id=:user_id"), {"user_id": user_id}
        )
        await session.execute(
            text("DELETE FROM public.sesion_usuario WHERE usuario_id=:user_id"),
            {"user_id": user_id},
        )
        await session.execute(
            text("DELETE FROM public.suscripcion WHERE usuario_id=:user_id"),
            {"user_id": user_id},
        )
        await session.execute(
            text(
                "DELETE FROM public.auditoria_cambio "
                "WHERE usuario_id=:user_id OR registro_id=:user_id"
            ),
            {"user_id": user_id},
        )
        await session.execute(
            text("DELETE FROM public.log_sistema WHERE usuario_id=:user_id"),
            {"user_id": user_id},
        )
        await session.execute(
            text("DELETE FROM public.usuario WHERE usuario_id=:user_id"), {"user_id": user_id}
        )


async def run_load_test(*, company_count: int = COMPANY_COUNT) -> dict[str, Any]:
    if company_count < CONCURRENT_REQUESTS:
        raise ValueError("company_count debe ser al menos 100")
    base_settings = Settings()
    test_database_url, expected_database = await _database_target(base_settings)
    settings = Settings(
        _env_file=None,
        database_url=test_database_url,
        database_pool_size=5,
        database_max_overflow=5,
    )
    app = create_app(settings)
    # Keep terminal logging from serializing the same 200 measured requests.
    logging.getLogger("app.http").setLevel(logging.WARNING)
    logging.getLogger("httpx").setLevel(logging.WARNING)
    engine = app.state.db_engine
    session_factory = app.state.session_factory
    if engine is None or session_factory is None:
        raise RuntimeError("No se pudo inicializar el backend local")
    pool_state = {"checked_out": 0, "peak": 0}

    def on_checkout(*_args: object) -> None:
        pool_state["checked_out"] += 1
        pool_state["peak"] = max(pool_state["peak"], pool_state["checked_out"])

    def on_checkin(*_args: object) -> None:
        pool_state["checked_out"] -= 1

    event.listen(engine.sync_engine, "checkout", on_checkout)
    event.listen(engine.sync_engine, "checkin", on_checkin)

    current_month = datetime.now(ZoneInfo("America/Guayaquil")).date().replace(day=1)
    closing_period = (current_month - timedelta(days=1)).replace(day=1)
    user_id: uuid.UUID | None = None
    client: httpx.AsyncClient | None = None
    report: dict[str, Any] = {}
    try:
        async with session_factory() as session:
            actual_database = await session.scalar(text("SELECT current_database()"))
            if actual_database != expected_database:
                raise RuntimeError("La conexión configurada no está en safe_test")
            user_id, email, password, company_ids = await _seed_synthetic_data(
                session,
                company_count=company_count,
                closing_period=closing_period,
                ruc_base=uuid.uuid4().int % 8_000_000_000 + 1_000_000_000,
            )

        transport = httpx.ASGITransport(app=app)
        client = httpx.AsyncClient(transport=transport, base_url="http://prod08.local")
        csrf = await client.get("/api/v1/security/csrf-token")
        if csrf.status_code != 200:
            raise RuntimeError("No se pudo obtener CSRF para la cuenta sintética")
        login = await client.post(
            "/api/v1/auth/login",
            json={"correo": email, "password": password, "recordarme": False},
            headers={"X-CSRF-Token": csrf.json()["csrf_token"]},
        )
        if login.status_code != 200:
            raise RuntimeError("No se pudo autenticar la cuenta sintética")
        csrf_cookie = client.cookies.get(settings.csrf_cookie_name)
        if not csrf_cookie:
            raise RuntimeError("El login no devolvió la cookie CSRF esperada")

        dashboard_requests = [
            lambda company_id=company_id: client.get(f"/api/v1/companies/{company_id}/dashboard")
            for company_id in company_ids[:CONCURRENT_REQUESTS]
        ]
        dashboard = await _measure(
            dashboard_requests, target_ms=QUERY_TARGET_MS, pool_state=pool_state
        )

        headers = {"X-CSRF-Token": csrf_cookie}

        async def create_draft(company_id: uuid.UUID) -> tuple[uuid.UUID, str]:
            response = await client.put(
                f"/api/v1/companies/{company_id}/financial-drafts",
                json={
                    "periodo": closing_period.isoformat(),
                    "valores": {
                        **dict.fromkeys(FINANCIAL_CLOSE_REQUIRED_CODES, "0.00"),
                        "EFECTIVO": "1000.00",
                        "CAPITAL_SOCIAL": "1000.00",
                        "INGRESOS_OPERACIONALES": "1000.00",
                        "COSTO_VENTAS": "400.00",
                        "GASTOS_ADMINISTRACION": "100.00",
                    },
                },
                headers=headers,
            )
            if response.status_code != 200:
                raise RuntimeError(
                    "No se pudo preparar un borrador sintético para medir indicadores"
                )
            return company_id, response.json()["id"]

        drafts = await asyncio.gather(
            *(create_draft(company_id) for company_id in company_ids[:CONCURRENT_REQUESTS])
        )
        indicator_requests = [
            lambda company_id=company_id, draft_id=draft_id: client.post(
                f"/api/v1/companies/{company_id}/financial-drafts/{draft_id}/confirm",
                headers=headers,
            )
            for company_id, draft_id in drafts
        ]
        indicators = await _measure(
            indicator_requests, target_ms=INDICATOR_TARGET_MS, pool_state=pool_state
        )
        report = {
            "database": expected_database,
            "mode": "local single-process ASGI; no TCP proxy or multi-worker load",
            "dataset": {
                "companies": company_count,
                "months_per_company": HISTORICAL_MONTHS,
                "historical_financial_records": company_count * HISTORICAL_MONTHS,
                "concurrent_requests": CONCURRENT_REQUESTS,
            },
            "database_pool": {
                "size": settings.database_pool_size,
                "max_overflow": settings.database_max_overflow,
                "connection_limit": settings.database_pool_size + settings.database_max_overflow,
            },
            "company_dashboard": dashboard,
            "indicator_confirmation": indicators,
            "slo_met": bool(dashboard["slo_met"] and indicators["slo_met"]),
        }
        # PROD-19: auditar la integridad con el volumen sintético antes de borrarlo.
        async with session_factory() as audit_session:
            audited = (
                await audit_session.execute(
                    text(
                        "SELECT (SELECT count(*) FROM public.registro_financiero),"
                        "(SELECT count(*) FROM public.resultado_indicador)"
                    )
                )
            ).one()
            await audit_session.rollback()
            audit = summarize(await run_integrity_audit(audit_session))
        report["integrity_audit"] = {
            "financial_records": audited[0],
            "indicator_results": audited[1],
            **audit,
        }
        return report
    finally:
        if client is not None:
            await client.aclose()
        try:
            if user_id is not None:
                async with session_factory() as cleanup_session:
                    await _cleanup_synthetic_data(cleanup_session, user_id)
        finally:
            await engine.dispose()


async def _main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--companies",
        type=int,
        default=COMPANY_COUNT,
        help="Empresas sintéticas a crear (mínimo 100)",
    )
    args = parser.parse_args()
    report = await run_load_test(company_count=args.companies)
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0 if report["slo_met"] and not report["integrity_audit"]["errors"] else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(_main()))
