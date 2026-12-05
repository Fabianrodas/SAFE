"""Company-size migration must keep preexisting company data intact."""

from uuid import uuid4

from alembic import command
from sqlalchemy import create_engine, text
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from app.core.config import to_async_url, to_sync_url
from tests.conftest import alembic_config, reset_public_schema
from tests.integration.api.plan_test_helpers import create_company_user


async def test_company_size_sales_migration_preserves_existing_profile(
    test_database_url: str,
) -> None:
    config = alembic_config(test_database_url)
    reset_public_schema(test_database_url)
    command.upgrade(config, "0045_indicator_snapshots")

    engine = create_async_engine(to_async_url(test_database_url))
    factory = async_sessionmaker(engine, expire_on_commit=False)
    ruc = f"179{uuid4().int % 10**7:07d}001"
    try:
        async with factory() as session:
            user_id, _email = await create_company_user(session)
            company_id = await session.scalar(
                text(
                    "INSERT INTO public.empresa "
                    "(usuario_id,actividad_economica_id,cluster_id,estructura_societaria_id,"
                    "tipo_contribuyente_id,ruc,razon_social,nombre_comercial,tamano_empresa,"
                    "etapa_negocio,numero_empleados,lleva_contabilidad,declara_impuestos) "
                    "SELECT :user_id,activity.actividad_economica_id,"
                    "activity.cluster_predeterminado_id,structure.estructura_societaria_id,"
                    "taxpayer.tipo_contribuyente_id,:ruc,'SAFE Migration Company','SAFE',"
                    "'PEQUENA'::public.tamano_empresa_enum,'INICIO'::public.etapa_negocio_enum,"
                    "9,true,true FROM public.actividad_economica activity "
                    "JOIN public.estructura_societaria structure "
                    "ON structure.tipo_persona='JURIDICA' AND structure.activo "
                    "JOIN public.tipo_contribuyente taxpayer "
                    "ON taxpayer.tipo_persona='JURIDICA' "
                    "AND taxpayer.regimen_tributario='GENERAL' AND taxpayer.activo "
                    "WHERE activity.activo LIMIT 1 RETURNING empresa_id"
                ),
                {
                    "user_id": user_id,
                    "ruc": ruc,
                },
            )
            assert company_id is not None
            await session.commit()
        await engine.dispose()

        command.upgrade(config, "0046_company_size_sales")
        with create_engine(to_sync_url(test_database_url)).connect() as connection:
            existing = (
                connection.execute(
                    text(
                        "SELECT tamano_empresa::text AS size,numero_empleados,ventas_anuales,"
                        "periodo_ventas_anuales,fuente_clasificacion_tamano "
                        "FROM public.empresa WHERE empresa_id=:company"
                    ),
                    {"company": company_id},
                )
                .mappings()
                .one()
            )
            assert existing == {
                "size": "PEQUENA",
                "numero_empleados": 9,
                "ventas_anuales": None,
                "periodo_ventas_anuales": None,
                "fuente_clasificacion_tamano": "PERSONAL_REGISTRADO",
            }
            society_taxpayer = (
                connection.execute(
                    text(
                        "SELECT tipo_persona,regimen_tributario,obligado_contabilidad,"
                        "periodicidad_iva FROM public.tipo_contribuyente "
                        "WHERE codigo='RIMPE_EMPRENDEDOR_SOCIEDAD'"
                    )
                )
                .mappings()
                .one()
            )
            assert society_taxpayer == {
                "tipo_persona": "JURIDICA",
                "regimen_tributario": "RIMPE",
                "obligado_contabilidad": True,
                "periodicidad_iva": "MENSUAL",
            }

        command.downgrade(config, "0045_indicator_snapshots")
        with create_engine(to_sync_url(test_database_url)).connect() as connection:
            preserved = (
                connection.execute(
                    text(
                        "SELECT tamano_empresa::text AS size,numero_empleados,ruc "
                        "FROM public.empresa WHERE empresa_id=:company"
                    ),
                    {"company": company_id},
                )
                .mappings()
                .one()
            )
            assert preserved == {
                "size": "PEQUENA",
                "numero_empleados": 9,
                "ruc": ruc,
            }

        command.upgrade(config, "0046_company_size_sales")
        with create_engine(to_sync_url(test_database_url)).connect() as connection:
            source = connection.execute(
                text(
                    "SELECT fuente_clasificacion_tamano FROM public.empresa "
                    "WHERE empresa_id=:company"
                ),
                {"company": company_id},
            ).scalar_one()
            assert source == "PERSONAL_REGISTRADO"
    finally:
        await engine.dispose()
        reset_public_schema(test_database_url)
        command.upgrade(config, "head")
