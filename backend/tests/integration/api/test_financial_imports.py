"""Template, preview and atomic save of imported statements."""

import io
import json
from datetime import date

import openpyxl
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from tests.conftest import api_client
from tests.integration.api.plan_test_helpers import create_company_user
from tests.integration.api.test_company_registration import _cleanup_registration
from tests.integration.api.test_financial_confirmation import _cleanup_confirmed
from tests.integration.api.test_financial_drafts import _register_company

BALANCE = (
    "Cuenta;Sep 2026;Oct 2026\n"
    "Activo corriente\n"
    "Bancos;1000,00;1500,00\n"
    "Fideicomiso;0,00;100,00\n"
    "Inventario de mercadería;200,00;200,00\n"
    "Pasivo corriente\n"
    "Proveedores;300,00;300,00\n"
    "Patrimonio\n"
    "Capital social;500,00;500,00\n"
    "Utilidad del ejercicio;400,00;1000,00\n"
)
RESULTADOS = (
    "Cuenta;Sep 2026;Oct 2026\n"
    "Ventas;900,00;1900,00\n"
    "Costo de ventas;300,00;600,00\n"
    "Gastos administrativos;200,00;300,00\n"
)
CEROS = dict.fromkeys(
    (
        "CUENTAS_COBRAR",
        "ACTIVO_FIJO_NETO",
        "OTROS_ACTIVOS_NO_CORRIENTES",
        "DEUDA_CORTO_PLAZO",
        "OTROS_PASIVOS_CORRIENTES",
        "DEUDA_LARGO_PLAZO",
        "OTROS_PASIVOS_NO_CORRIENTES",
        "OTROS_INGRESOS",
        "GASTOS_VENTAS",
        "OTROS_GASTOS_OPERACIONALES",
        "GASTOS_FINANCIEROS",
        "IMPUESTO_RENTA",
    ),
    "0.00",
)


async def _sector(session: AsyncSession, company_id: str, codigo: str) -> None:
    await session.execute(
        text(
            "UPDATE public.empresa SET actividad_economica_id=("
            "SELECT a.actividad_economica_id FROM public.actividad_economica a "
            "JOIN public.cluster_industria c ON c.cluster_id=a.cluster_predeterminado_id "
            "WHERE a.activo AND c.codigo=:codigo ORDER BY a.codigo_ciiu LIMIT 1) "
            "WHERE empresa_id=:id"
        ),
        {"codigo": codigo, "id": company_id},
    )
    await session.commit()


async def test_import_previews_saves_and_remembers_accounts(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    other_user_id, other_email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    other_company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _sector(db_session, company_id, "COMERCIO")
            base = f"/api/v1/companies/{company_id}/financial-imports"
            headers = {"X-CSRF-Token": csrf}

            async def preview(*archivos: tuple[str, bytes], **opciones: object):
                return await client.post(
                    f"{base}/preview",
                    files=[("archivos", archivo) for archivo in archivos],
                    data={"opciones": json.dumps(opciones)},
                    headers=headers,
                )

            plantilla = await client.get(f"{base}/template")
            archivos = (
                ("balance.csv", BALANCE.encode()),
                ("resultados.csv", RESULTADOS.encode("cp1252")),
            )
            primera = await preview(*archivos)
            sin_csrf = await client.post(
                f"{base}/preview", files=[("archivos", archivos[0])], data={"opciones": "{}"}
            )
            malo = await preview(("a.xlsx", b"no es excel"))
            vacio = await preview(("a.csv", b"hola;mundo"))
            tres = await preview(*archivos, archivos[0])
            opcion_mala = await preview(archivos[0], otra=1)
            rubro_malo = await preview(archivos[0], asignaciones={"x": "NO_EXISTE"})

            datos = primera.json()
            pendiente = next(c for c in datos["cuentas"] if c["concepto"] is None)
            asignada = (
                await preview(
                    *archivos, asignaciones={pendiente["clave"]: "OTROS_ACTIVOS_CORRIENTES"}
                )
            ).json()
            meses = {m["periodo"]: {**CEROS, **m["valores"]} for m in asignada["meses"]}
            meses["2026-09-01"]["OTROS_ACTIVOS_CORRIENTES"] = "0.00"

            descuadrado = await client.post(
                base,
                json={
                    "meses": [
                        {"periodo": "2026-09-01", "valores": meses["2026-09-01"]},
                        {
                            "periodo": "2026-10-01",
                            "valores": {**meses["2026-10-01"], "EFECTIVO": "1.00"},
                        },
                    ],
                    "confirmar": ["2026-09-01", "2026-10-01"],
                },
                headers=headers,
            )
            tras_error = await client.get("/api/v1/me/financial-records")
            futuro = await client.post(
                base,
                json={"meses": [{"periodo": "2099-01-01", "valores": {"EFECTIVO": "1"}}]},
                headers=headers,
            )
            guardado = await client.post(
                base,
                json={
                    "meses": [{"periodo": p, "valores": v} for p, v in meses.items()],
                    "confirmar": ["2026-09-01"],
                    "asignaciones": [
                        {
                            "clave": pendiente["clave"],
                            "nombre": pendiente["nombre"],
                            "concepto": "OTROS_ACTIVOS_CORRIENTES",
                        }
                    ],
                },
                headers=headers,
            )
            recordada = (await preview(*archivos)).json()
            acumulado = (await preview(archivos[1], acumulado=True)).json()

            # A correction keeps the fields the statements do not carry.
            await client.put(
                f"/api/v1/companies/{company_id}/financial-drafts",
                json={
                    "periodo": "2026-09-01",
                    "valores": {**meses["2026-09-01"], "FLUJO_OPERACION": "77.00"},
                },
                headers=headers,
            )
            borrador = next(
                r
                for r in (await client.get("/api/v1/me/financial-drafts")).json()
                if r["periodo"] == "2026-09-01"
            )
            await client.post(
                f"/api/v1/companies/{company_id}/financial-drafts/{borrador['id']}/confirm",
                headers=headers,
            )
            nueva = await client.post(
                base,
                json={"meses": [{"periodo": "2026-09-01", "valores": {"EFECTIVO": "1001.00"}}]},
                headers=headers,
            )
            registros = (await client.get("/api/v1/me/financial-records")).json()

            other_company_id, _ = await _register_company(db_session, client, other_email)
            ajena = await client.get(f"{base}/template")

        assert plantilla.status_code == 200
        libro = openpyxl.load_workbook(io.BytesIO(plantilla.content))
        assert libro.sheetnames == ["Instrucciones", "Balance", "Resultados"]

        assert primera.status_code == 200, primera.text
        assert datos["preguntas"] == []
        assert pendiente["nombre"] == "Fideicomiso"
        assert pendiente["sugerencia"] == "OTROS_ACTIVOS_CORRIENTES"
        assert [m["registro"] for m in datos["meses"]] == ["NINGUNO", "NINGUNO"]
        assert datos["meses"][1]["valores"]["INGRESOS_OPERACIONALES"] == "1900.00"
        assert sin_csrf.status_code == 403
        assert malo.status_code == 422
        assert "a.xlsx" in malo.json()["error"]["message"]
        assert vacio.json()["error"]["code"] == "FINANCIAL_IMPORT_EMPTY"
        assert tres.status_code == opcion_mala.status_code == 400
        assert rubro_malo.status_code == 422

        assert descuadrado.status_code == 422
        assert descuadrado.json()["error"]["message"].startswith("10/2026:")
        assert tras_error.json() == []
        assert futuro.status_code == 422
        assert guardado.status_code == 200, guardado.text
        assert guardado.json() == {"borradores": ["2026-10-01"], "confirmados": ["2026-09-01"]}

        assert all(c["concepto"] for c in recordada["cuentas"])
        assert [m["registro"] for m in recordada["meses"]] == ["VIGENTE", "BORRADOR"]
        assert recordada["meses"][0]["valores_guardados"]["CUENTAS_COBRAR"] == "0.00"
        assert "INVENTARIOS" in recordada["rubros"]
        assert acumulado["meses"][0]["meses_previos_faltantes"][0] == "2026-01-01"
        assert acumulado["meses"][1]["valores"]["INGRESOS_OPERACIONALES"] == "1000.00"

        assert nueva.status_code == 200, nueva.text
        ultimo = next(
            r for r in registros if r["periodo"] == "2026-09-01" and r["estado"] == "BORRADOR"
        )
        assert ultimo["valores"]["EFECTIVO"] == "1001.00"
        assert ultimo["valores"]["FLUJO_OPERACION"] == "77.00"
        assert ajena.status_code == 404
    finally:
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)
        await _cleanup_confirmed(db_session, other_company_id)
        await _cleanup_registration(db_session, other_user_id, other_company_id)


async def test_sector_without_inventories_can_import_and_close(
    migrated_database: str, db_session: AsyncSession
) -> None:
    user_id, email = await create_company_user(db_session)
    settings = Settings(_env_file=None, database_url=migrated_database)
    company_id: str | None = None
    try:
        async with api_client(settings) as client:
            company_id, csrf = await _register_company(db_session, client, email)
            await _sector(db_session, company_id, "TRANSPORTE")
            base = f"/api/v1/companies/{company_id}/financial-imports"
            vista = await client.post(
                f"{base}/preview",
                files=[
                    ("archivos", ("b.csv", BALANCE.replace("Fideicomiso", "Garantías").encode())),
                    ("archivos", ("r.csv", RESULTADOS.encode())),
                ],
                data={"opciones": "{}"},
                headers={"X-CSRF-Token": csrf},
            )
            mes = vista.json()["meses"][1]
            guardado = await client.post(
                base,
                json={
                    "meses": [{"periodo": mes["periodo"], "valores": {**CEROS, **mes["valores"]}}],
                    "confirmar": [mes["periodo"]],
                },
                headers={"X-CSRF-Token": csrf},
            )
        assert vista.json()["inventarios_en_otros"] is True
        assert "INVENTARIOS" not in vista.json()["rubros"]
        assert mes["valores"]["OTROS_ACTIVOS_CORRIENTES"] == "300.00"
        assert guardado.status_code == 200, guardado.text
        assert guardado.json()["confirmados"] == [date(2026, 10, 1).isoformat()]
    finally:
        await _cleanup_confirmed(db_session, company_id)
        await _cleanup_registration(db_session, user_id, company_id)
