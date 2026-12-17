"""El baseline de Alembic debe reconstruir el esquema heredado completo.

Los números fijos vienen de contar los objetos de `safe_db` (la base heredada
que sirvió de baseline). Si una migración futura cambia el esquema, estos
números deben cambiar en el mismo commit de forma deliberada.
"""

import logging
import uuid

import pytest
from alembic import command
from alembic.script import ScriptDirectory
from sqlalchemy import Connection, text
from sqlalchemy.exc import SQLAlchemyError

from tests.conftest import alembic_config

BASELINE_TABLES = 58
BASELINE_VIEWS = 5
BASELINE_ENUMS = 23
BASELINE_EXTENSIONS = 3
BASELINE_FOREIGN_KEYS = 112
BASELINE_CHECK_CONSTRAINTS = 78
BASELINE_EXCLUSION_CONSTRAINTS = 1
BASELINE_TRIGGERS = 55

BASELINE_FUNCTIONS = {
    "fn_cita_sincronizar_colaborador",
    "fn_limpiar_sesiones_expiradas",
    "fn_prevent_mutation",
    "fn_prevent_update",
    "fn_registro_financiero_delete",
    "fn_registro_financiero_preparar",
    "fn_set_updated_at",
    "fn_valor_financiero_mutable_solo_borrador",
}


def scalar(connection: Connection, sql: str) -> int:
    value = connection.execute(text(sql)).scalar_one()
    assert isinstance(value, int)
    return value


def count_tables(connection: Connection) -> int:
    return scalar(
        connection,
        """
        SELECT count(*) FROM information_schema.tables
        WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
          AND table_name <> 'alembic_version'
        """,
    )


def count_views(connection: Connection) -> int:
    return scalar(
        connection,
        "SELECT count(*) FROM information_schema.views WHERE table_schema = 'public'",
    )


def count_constraints(connection: Connection, contype: str) -> int:
    value = connection.execute(
        text(
            """
            SELECT count(*) FROM pg_constraint c
            JOIN pg_namespace n ON n.oid = c.connamespace
            WHERE n.nspname = 'public' AND c.contype = :contype
            """
        ),
        {"contype": contype},
    ).scalar_one()
    assert isinstance(value, int)
    return value


def test_upgrade_head_rebuilds_the_full_baseline(sync_connection: Connection) -> None:
    # 0051 retains scenario values, 0052 stores public requests, and 0053
    # adds the opening balance, movement, and settlement ledger.
    assert count_tables(sync_connection) == BASELINE_TABLES + 19
    assert count_views(sync_connection) == BASELINE_VIEWS
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM information_schema.tables "
            "WHERE table_schema='public' AND table_name='onboarding_empresa'",
        )
        == 1
    )
    assert (
        scalar(
            sync_connection,
            """
            SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
            WHERE n.nspname = 'public' AND t.typtype = 'e'
            """,
        )
        == BASELINE_ENUMS
    )
    assert (
        scalar(
            sync_connection,
            """
            SELECT count(*) FROM pg_extension
            WHERE extname IN ('btree_gist', 'pg_trgm', 'pgcrypto')
            """,
        )
        == BASELINE_EXTENSIONS
    )


def test_upgrade_head_preserves_integrity_objects(sync_connection: Connection) -> None:
    assert (
        count_constraints(sync_connection, "f") == BASELINE_FOREIGN_KEYS + 41
    )  # 0060: empresa de cada cuenta recordada al importar
    assert set(
        sync_connection.execute(
            text(
                "SELECT conname FROM pg_constraint "
                "WHERE conrelid='public.onboarding_empresa'::regclass AND contype='f'"
            )
        ).scalars()
    ) == {
        "onboarding_empresa_usuario_id_fkey",
        "onboarding_empresa_empresa_id_fkey",
    }
    # 0038 adds the onboarding table, two foreign keys and five state checks.
    # 0023/0027 add paired idempotency constraints and bounded step-up attempts;
    # 0030 adds formula revision checks, 0033 adds two outbox state checks and
    # 0034 adds two deletion-request state checks, 0036 a main-indicator position check
    # and 0037 three health-methodology checks (version, yellow points, approval).
    # 0039 adds one financial-draft check; 0041 adds three snapshot checks; and
    # 0042 adds seven cancellation, expiry and appointment-rescheduling checks;
    # The complete migration history adds 66 checks over the imported baseline;
    # 0049 covers profile retirement, 0050 amount traceability, 0051 simulation
    # snapshots, 0052 contact-request idempotency, 0053 cash-ledger values, 0054
    # requires a recipient for notices without a company, 0056 adds communication rules
    # and 0057 limits collaborator notices to known categories.
    assert count_constraints(sync_connection, "c") == BASELINE_CHECK_CONSTRAINTS + 88
    assert set(
        sync_connection.execute(
            text(
                "SELECT conname FROM pg_constraint "
                "WHERE conrelid='public.onboarding_empresa'::regclass AND contype='c'"
            )
        ).scalars()
    ) == {
        "ck_onboarding_empresa_estado",
        "ck_onboarding_empresa_pago",
        "ck_onboarding_empresa_plan",
        "ck_onboarding_empresa_plan_pago",
        "ck_onboarding_empresa_tour",
    }
    assert (
        sync_connection.execute(
            text(
                "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
                "AND table_name='registro_financiero' "
                "AND column_name IN ('conceptos_ingresados','revision_borrador','sin_actividad',"
                "'cierre_completo')"
            )
        ).scalar_one()
        == 4
    )
    assert sync_connection.execute(
        text(
            "SELECT true FROM pg_constraint WHERE conname="
            "'ck_resultado_indicador_calculation_status'"
        )
    ).scalar_one_or_none()
    assert sync_connection.execute(
        text(
            "SELECT true FROM information_schema.columns WHERE table_schema='public' "
            "AND table_name='resultado_indicador' AND column_name='estado_calculo' "
            "AND is_nullable='NO' AND column_default LIKE '%SIN_DATO%'"
        )
    ).scalar_one_or_none()
    assert (
        sync_connection.execute(
            text(
                "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
                "AND table_name='resultado_indicador' AND column_name IN "
                "('factor_snapshot','nombre_snapshot','descripcion_snapshot','unidad_snapshot',"
                "'umbral_bueno_snapshot','umbral_regular_snapshot','mejor_si_mayor_snapshot',"
                "'metadata_snapshot_completa')"
            )
        ).scalar_one()
        == 8
    )
    assert sync_connection.execute(
        text(
            "SELECT true FROM pg_constraint WHERE conname="
            "'ck_resultado_indicador_metadata_snapshot'"
        )
    ).scalar_one_or_none()
    assert (
        sync_connection.execute(
            text(
                "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
                "AND table_name='registro_financiero' AND column_name='sin_actividad' "
                "AND is_nullable='NO' AND column_default LIKE 'false%'"
            )
        ).scalar_one()
        == 1
    )
    assert (
        sync_connection.execute(
            text(
                "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
                "AND table_name='registro_financiero' AND column_name='cierre_completo' "
                "AND is_nullable='NO' AND column_default LIKE 'false%'"
            )
        ).scalar_one()
        == 1
    )
    assert sync_connection.execute(
        text("SELECT true FROM pg_constraint WHERE conname='ck_registro_financiero_draft_metadata'")
    ).scalar_one_or_none()
    # 0024 availability and 0029 normative versioning add exclusion constraints.
    assert count_constraints(sync_connection, "x") == BASELINE_EXCLUSION_CONSTRAINTS + 2
    assert sync_connection.execute(
        text(
            "SELECT true FROM information_schema.columns WHERE table_schema='public' "
            "AND table_name='sesion_usuario' AND column_name='empresa_activa_id'"
        )
    ).scalar_one_or_none()
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM information_schema.columns "
            "WHERE table_schema='public' AND table_name='outbox_event'",
        )
        == 11
    )
    assert (
        scalar(sync_connection, "SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal")
        == BASELINE_TRIGGERS + 2
    )


def test_collaborator_notification_preferences_migration_is_reversible_and_constrained(
    migrated_database: str, sync_connection: Connection
) -> None:
    config = alembic_config(migrated_database)
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
            "AND table_name='preferencia_notificacion_colaborador' "
            "AND column_name IN ('colaborador_id','categoria','correo_activo','frecuencia')",
        )
        == 4
    )
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM pg_constraint WHERE conname IN "
            "('uq_preferencia_notif_colab_categoria','ck_preferencia_notif_colab_categoria',"
            "'ck_preferencia_notif_colab_frecuencia')",
        )
        == 3
    )

    sync_connection.commit()
    command.downgrade(config, "0025_mock_payment_refunds")
    try:
        assert (
            scalar(
                sync_connection,
                "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' "
                "AND table_name='preferencia_notificacion_colaborador'",
            )
            == 0
        )
        assert (
            sync_connection.execute(
                text("SELECT version_num FROM public.alembic_version")
            ).scalar_one()
            == "0025_mock_payment_refunds"
        )
    finally:
        sync_connection.commit()
        command.upgrade(config, "head")

    functions = set(
        sync_connection.execute(
            text(
                """
                SELECT p.proname FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
                WHERE n.nspname = 'public' AND p.proname LIKE 'fn_%'
                """
            )
        )
        .scalars()
        .all()
    )
    assert functions >= BASELINE_FUNCTIONS


def test_admin_step_up_migration_seeds_permission_and_is_reversible(
    migrated_database: str, sync_connection: Connection
) -> None:
    config = alembic_config(migrated_database)
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM information_schema.columns "
            "WHERE table_schema='public' AND table_name='sesion_usuario' "
            "AND column_name IN ('admin_step_up_at','admin_step_up_attempts',"
            "'admin_step_up_locked_until')",
        )
        == 3
    )
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM public.rol_permiso rp "
            "JOIN public.rol r ON r.rol_id=rp.rol_id AND r.codigo='ADMIN' "
            "JOIN public.permiso p ON p.permiso_id=rp.permiso_id "
            "WHERE p.codigo='ADMIN_ACCESS' AND p.activo",
        )
        == 1
    )

    sync_connection.commit()
    command.downgrade(config, "0026_col_notif_prefs")
    try:
        assert (
            scalar(
                sync_connection,
                "SELECT count(*) FROM information_schema.columns "
                "WHERE table_schema='public' AND table_name='sesion_usuario' "
                "AND column_name IN ('admin_step_up_at','admin_step_up_attempts',"
                "'admin_step_up_locked_until')",
            )
            == 0
        )
        assert (
            scalar(
                sync_connection,
                "SELECT count(*) FROM public.permiso WHERE codigo='ADMIN_ACCESS'",
            )
            == 0
        )
        assert (
            sync_connection.execute(
                text("SELECT version_num FROM public.alembic_version")
            ).scalar_one()
            == "0026_col_notif_prefs"
        )
    finally:
        sync_connection.commit()
        command.upgrade(config, "head")


def test_admin_step_up_migration_preserves_preexisting_permission_on_conflict(
    migrated_database: str, sync_connection: Connection
) -> None:
    config = alembic_config(migrated_database)
    sync_connection.commit()
    command.downgrade(config, "0026_col_notif_prefs")
    permission_id = None
    role_id = None
    try:
        permission_id = sync_connection.execute(
            text(
                "INSERT INTO public.permiso (codigo,nombre,descripcion,activo) "
                "VALUES ('ADMIN_ACCESS','Legacy admin access','Existing ownership',false) "
                "RETURNING permiso_id"
            )
        ).scalar_one()
        role_id = sync_connection.execute(
            text("SELECT rol_id FROM public.rol WHERE codigo='ADMIN'")
        ).scalar_one()
        sync_connection.execute(
            text("INSERT INTO public.rol_permiso (rol_id,permiso_id) VALUES (:r,:p)"),
            {"r": role_id, "p": permission_id},
        )
        sync_connection.commit()

        with pytest.raises(SQLAlchemyError):
            command.upgrade(config, "head")

        sync_connection.rollback()
        permission = sync_connection.execute(
            text("SELECT nombre,descripcion,activo FROM public.permiso WHERE permiso_id=:id"),
            {"id": permission_id},
        ).one()
        assert permission == ("Legacy admin access", "Existing ownership", False)
        assert (
            sync_connection.execute(
                text("SELECT version_num FROM public.alembic_version")
            ).scalar_one()
            == "0026_col_notif_prefs"
        )
        assert (
            sync_connection.execute(
                text("SELECT count(*) FROM public.rol_permiso WHERE rol_id=:r AND permiso_id=:p"),
                {"r": role_id, "p": permission_id},
            ).scalar_one()
            == 1
        )
    finally:
        sync_connection.rollback()
        version = sync_connection.execute(
            text("SELECT version_num FROM public.alembic_version")
        ).scalar_one()
        if version == "0027_admin_step_up":
            sync_connection.commit()
            command.downgrade(config, "0026_col_notif_prefs")
        sync_connection.execute(
            text("DELETE FROM public.rol_permiso WHERE permiso_id=:id"),
            {"id": permission_id},
        )
        sync_connection.execute(
            text("DELETE FROM public.permiso WHERE permiso_id=:id"), {"id": permission_id}
        )
        sync_connection.commit()
        command.upgrade(config, "head")


def test_security_critical_constraints_survive_the_baseline(sync_connection: Connection) -> None:
    """Invariantes que el backend no debe poder perder en una migración."""
    assert sync_connection.execute(
        text(
            """
            SELECT true FROM pg_constraint
            WHERE conname = 'sesion_usuario_token_hash_key' AND contype = 'u'
            """
        )
    ).scalar_one_or_none()

    assert sync_connection.execute(
        text("SELECT true FROM pg_constraint WHERE conname = 'ex_cita_sin_solapamiento'")
    ).scalar_one_or_none()
    assert sync_connection.execute(
        text(
            "SELECT true FROM pg_constraint "
            "WHERE conname = 'ex_horario_disponibilidad_sin_solapamiento'"
        )
    ).scalar_one_or_none()

    append_only = set(
        sync_connection.execute(
            text(
                """
                SELECT c.relname FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
                WHERE NOT t.tgisinternal AND t.tgname LIKE '%no_update%'
                """
            )
        )
        .scalars()
        .all()
    )
    assert {"auditoria_cambio", "log_sistema"} <= append_only

    assert sync_connection.execute(
        text(
            "SELECT true FROM pg_indexes WHERE schemaname='public' AND indexname="
            "'uq_metodo_pago_active_default_per_user'"
        )
    ).scalar_one_or_none()
    assert sync_connection.execute(
        text(
            "SELECT true FROM pg_indexes WHERE schemaname='public' AND indexname="
            "'uq_rf_empresa_periodo_vigente' AND indexdef LIKE '%VIGENTE%'"
        )
    ).scalar_one_or_none()
    assert sync_connection.execute(
        text(
            "SELECT true FROM pg_indexes WHERE schemaname='public' AND indexname="
            "'uq_registro_financiero_un_borrador_periodo' AND indexdef LIKE '%BORRADOR%'"
        )
    ).scalar_one_or_none()
    assert sync_connection.execute(
        text(
            "SELECT true FROM pg_indexes WHERE schemaname='public' AND indexname="
            "'uq_solicitud_empresa_idempotency' AND indexdef LIKE '%clave_idempotencia%'"
        )
    ).scalar_one_or_none()
    assert sync_connection.execute(
        text(
            "SELECT true FROM pg_indexes WHERE schemaname='public' AND indexname="
            "'idx_solicitud_active_marketplace_holds' AND indexdef LIKE '%PENDIENTE_PAGO%'"
        )
    ).scalar_one_or_none()
    assert sync_connection.execute(
        text(
            "SELECT true FROM pg_indexes WHERE schemaname='public' AND indexname="
            "'idx_solicitud_paid_marketplace_slots' "
            "AND indexdef LIKE '%ENVIADA%' AND indexdef LIKE '%ACEPTADA%'"
        )
    ).scalar_one_or_none()
    reservation_constraints = set(
        sync_connection.execute(
            text(
                "SELECT conname FROM pg_constraint WHERE conrelid="
                "'public.solicitud_contacto'::regclass"
            )
        )
        .scalars()
        .all()
    )
    assert {
        "ck_solicitud_slot_bounds",
        "ck_solicitud_quote_nonnegative",
        "ck_solicitud_hold_after_creation",
        "ck_solicitud_idempotency_pair",
    } <= reservation_constraints


def test_company_registration_schema_has_representative_and_cluster_defaults(
    sync_connection: Connection,
) -> None:
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
            "AND table_name='empresa' AND column_name='agente_retencion'",
        )
        == 1
    )
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' "
            "AND table_name='empresa_representante_legal'",
        )
        == 1
    )
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM public.actividad_economica "
            "WHERE actividad_economica_id::text LIKE '50000000-0000-4000-8000-%' "
            "AND cluster_predeterminado_id IS NOT NULL",
        )
        == 8
    )


def test_plan_catalog_seed_matches_ue_s3_01_contract(sync_connection: Connection) -> None:
    assert scalar(sync_connection, "SELECT count(*) FROM public.plan WHERE activo") == 3
    assert scalar(sync_connection, "SELECT count(*) FROM public.modulo WHERE activo") == 8
    assert scalar(sync_connection, "SELECT count(*) FROM public.plan_limite WHERE activo") == 12
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM public.plan_modulo WHERE habilitado",
        )
        == 22
    )
    corporate_unlimited = sync_connection.execute(
        text(
            "SELECT valor_limite FROM public.plan_limite l JOIN public.plan p USING(plan_id) "
            "WHERE p.codigo='CORPORATIVO' AND l.tipo_limite='SIMULACIONES_MENSUALES'"
        )
    ).scalar_one()
    assert corporate_unlimited == 999
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
            "AND table_name='suscripcion' AND column_name IN "
            "('proximo_plan_id','cambio_plan_efectivo_en')",
        )
        == 2
    )


def test_plan_sale_availability_migration_is_safe_and_reversible(
    migrated_database: str, sync_connection: Connection
) -> None:
    config = alembic_config(migrated_database)
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
            "AND table_name='plan' AND column_name='disponible_venta'",
        )
        == 1
    )
    assert scalar(sync_connection, "SELECT count(*) FROM public.plan WHERE disponible_venta") == 3

    sync_connection.execute(
        text("UPDATE public.plan SET disponible_venta=false WHERE codigo='ESENCIAL'")
    )
    sync_connection.commit()
    with pytest.raises(SQLAlchemyError, match="Cannot downgrade while active plans are hidden"):
        command.downgrade(config, "0027_admin_step_up")
    sync_connection.rollback()
    assert (
        sync_connection.execute(text("SELECT version_num FROM public.alembic_version")).scalar_one()
        == ScriptDirectory.from_config(config).get_current_head()
    )

    sync_connection.execute(text("UPDATE public.plan SET disponible_venta=true"))
    sync_connection.commit()
    command.downgrade(config, "0027_admin_step_up")
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
            "AND table_name='plan' AND column_name='disponible_venta'",
        )
        == 0
    )
    command.upgrade(config, "head")
    assert scalar(sync_connection, "SELECT count(*) FROM public.plan WHERE disponible_venta") == 3


def test_marketplace_specialty_seed_preserves_the_existing_filter_catalog(
    sync_connection: Connection,
) -> None:
    codes = set(
        sync_connection.execute(
            text("SELECT codigo FROM public.especialidad_profesional WHERE activo ORDER BY codigo")
        )
        .scalars()
        .all()
    )
    assert codes >= {
        "TRIBUTARIO",
        "FISCALIZACION",
        "LABORAL",
        "REMUNERACIONES",
        "IESS",
        "FINANZAS",
        "PRESUPUESTOS",
        "FINANCIAMIENTO",
        "COSTOS",
        "SOCIETARIO",
        "MERCANTIL",
        "CONTABILIDAD",
        "NIIF",
        "AUDITORIA",
        "PLANIFICACION_FINANCIERA",
        "FINANZAS_CORPORATIVAS",
        "ANALISIS_FINANCIERO",
    }


def test_marketplace_reservation_migration_downgrades_and_reapplies_cleanly(
    migrated_database: str,
    sync_connection: Connection,
) -> None:
    config = alembic_config(migrated_database)
    sync_connection.commit()
    command.downgrade(config, "0017_marketplace_specialties")
    try:
        assert (
            scalar(
                sync_connection,
                "SELECT count(*) FROM information_schema.columns "
                "WHERE table_schema='public' AND table_name='solicitud_contacto' "
                "AND column_name IN ('fecha_slot_inicio','fecha_slot_fin','monto_cotizado',"
                "'hold_expira_at','clave_idempotencia','hash_solicitud')",
            )
            == 0
        )
        assert (
            sync_connection.execute(
                text("SELECT version_num FROM public.alembic_version")
            ).scalar_one()
            == "0017_marketplace_specialties"
        )
    finally:
        sync_connection.commit()
        command.upgrade(config, "head")
    assert (
        sync_connection.execute(text("SELECT version_num FROM public.alembic_version")).scalar_one()
        == ScriptDirectory.from_config(config).get_current_head()
    )


def test_collaborator_activation_migration_prevents_downgrade_with_live_tokens(
    migrated_database: str,
    sync_connection: Connection,
) -> None:
    config = alembic_config(migrated_database)
    sync_connection.commit()
    role_id = sync_connection.execute(
        text("SELECT rol_id FROM public.rol WHERE codigo='EMPRESA'")
    ).scalar_one()
    user_id = sync_connection.execute(
        text(
            "INSERT INTO public.usuario "
            "(rol_id,nombres,apellidos,correo,password_hash) "
            "VALUES (:role,'Migration','Activation',:email,'unused') RETURNING usuario_id"
        ),
        {"role": role_id, "email": f"migration-{uuid.uuid4()}@example.org"},
    ).scalar_one()
    token_hash = uuid.uuid4().hex * 2
    sync_connection.execute(
        text(
            "INSERT INTO public.token_usuario(usuario_id,tipo,token_hash,expires_at) "
            "VALUES (:user,'ACTIVACION_COLABORADOR',:token,now()+interval '1 day')"
        ),
        {"user": user_id, "token": token_hash},
    )
    sync_connection.commit()

    try:
        with pytest.raises(
            SQLAlchemyError, match="Cannot downgrade while collaborator activation tokens exist"
        ):
            command.downgrade(config, "0020_prof_app_files")

        sync_connection.commit()
        assert (
            sync_connection.execute(
                text("SELECT version_num FROM public.alembic_version")
            ).scalar_one()
            == ScriptDirectory.from_config(config).get_current_head()
        )
    finally:
        sync_connection.rollback()
        sync_connection.execute(
            text("DELETE FROM public.token_usuario WHERE token_hash=:token"), {"token": token_hash}
        )
        sync_connection.execute(
            text("DELETE FROM public.usuario WHERE usuario_id=:user"), {"user": user_id}
        )
        sync_connection.commit()
    command.downgrade(config, "0020_prof_app_files")
    assert (
        sync_connection.execute(text("SELECT version_num FROM public.alembic_version")).scalar_one()
        == "0020_prof_app_files"
    )
    command.upgrade(config, "head")
    assert (
        sync_connection.execute(text("SELECT version_num FROM public.alembic_version")).scalar_one()
        == ScriptDirectory.from_config(config).get_current_head()
    )


def test_payment_checkout_schema_supports_idempotency_and_webhook_deduplication(
    sync_connection: Connection,
) -> None:
    payment_columns = scalar(
        sync_connection,
        "SELECT count(*) FROM information_schema.columns WHERE table_schema='public' "
        "AND table_name='pago' AND column_name IN "
        "('plan_id','metodo_pago_id','clave_idempotencia','solicitud_hash',"
        "'comision_porcentaje','comision','neto_profesional')",
    )
    assert payment_columns == 7
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM information_schema.tables WHERE table_schema='public' "
            "AND table_name='evento_pago_mock'",
        )
        == 1
    )
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM pg_indexes WHERE schemaname='public' "
            "AND indexname IN "
            "('uq_pago_idempotency_subscription','uq_pago_one_pending_subscription',"
            "'uq_pago_idempotency_marketplace','uq_pago_one_pending_marketplace')",
        )
        == 4
    )
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM pg_constraint WHERE conname IN "
            "('ck_pago_marketplace_snapshot','ck_pago_marketplace_rate',"
            "'ck_pago_marketplace_split')",
        )
        == 3
    )


def test_financial_input_concepts_seed_legacy_and_complementary_fields(
    sync_connection: Connection,
) -> None:
    assert scalar(sync_connection, "SELECT count(*) FROM public.concepto_financiero") == 31
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM public.concepto_financiero WHERE codigo IN "
            "('COMPRAS_PERIODO','CAPEX','DEPRECIACION','NUMERO_EMPLEADOS_PERIODO',"
            "'COSTO_LABORAL','GASTO_ID','UNIDADES_VENDIDAS')",
        )
        == 7
    )
    assert (
        scalar(
            sync_connection,
            "SELECT count(*) FROM public.cluster_concepto_financiero cc "
            "JOIN public.concepto_financiero c USING (concepto_financiero_id) "
            "WHERE c.codigo='INVENTARIOS'",
        )
        == 3
    )


def test_alembic_records_a_single_head(migrated_database: str) -> None:
    script = ScriptDirectory.from_config(alembic_config(migrated_database))
    assert len(script.get_heads()) == 1


def test_simulation_provenance_schema_is_present(sync_connection: Connection) -> None:
    columns = {
        (row[0], row[1])
        for row in sync_connection.execute(
            text(
                "SELECT table_name,column_name FROM information_schema.columns "
                "WHERE table_schema='public' AND table_name IN "
                "('simulacion','entrada_simulacion','resultado_escenario','resultado_simulacion')"
            )
        )
    }
    assert {
        ("simulacion", "escenario_codigo_snapshot"),
        ("simulacion", "escenario_categoria_snapshot"),
        ("entrada_simulacion", "variable_nombre_snapshot"),
        ("entrada_simulacion", "valor_minimo_snapshot"),
        ("resultado_simulacion", "formula_snapshot"),
        ("resultado_simulacion", "formula_sha256"),
        ("resultado_simulacion", "formula_validada_snapshot"),
        ("resultado_simulacion", "version_formula_snapshot"),
        ("resultado_escenario", "version_formula"),
    } <= columns
    assert sync_connection.execute(
        text(
            "SELECT true FROM pg_indexes WHERE schemaname='public' "
            "AND indexname='idx_simulacion_created_by_month'"
        )
    ).scalar_one_or_none()


def test_migration_seeds_obligation_catalog_without_unreviewed_rules(
    sync_connection: Connection,
) -> None:
    codes = {
        row[0]
        for row in sync_connection.execute(
            text(
                "SELECT codigo FROM public.obligacion WHERE codigo IN "
                "('IVA_MENSUAL','RET_FUENTE_MENSUAL','IR_SOCIEDADES','ANTICIPO_IR','CUOTA_RIMPE')"
            )
        )
    }
    rule_count = scalar(
        sync_connection,
        "SELECT count(*) FROM public.regla_obligacion rule "
        "JOIN public.obligacion obligation USING (obligacion_id) "
        "WHERE obligation.codigo IN ('IVA_MENSUAL','RET_FUENTE_MENSUAL','IR_SOCIEDADES',"
        "'ANTICIPO_IR','CUOTA_RIMPE')",
    )

    assert codes == {
        "IVA_MENSUAL",
        "RET_FUENTE_MENSUAL",
        "IR_SOCIEDADES",
        "ANTICIPO_IR",
        "CUOTA_RIMPE",
    }
    assert rule_count == 0


def test_downgrade_then_upgrade_returns_to_the_same_baseline(
    migrated_database: str, sync_connection: Connection
) -> None:
    config = alembic_config(migrated_database)

    command.downgrade(config, "base")
    sync_connection.rollback()
    assert count_tables(sync_connection) == 0
    assert count_views(sync_connection) == 0

    command.upgrade(config, "head")
    sync_connection.rollback()
    assert count_tables(sync_connection) == BASELINE_TABLES + 19
    assert count_views(sync_connection) == BASELINE_VIEWS


def test_running_alembic_in_process_does_not_silence_application_logging(
    migrated_database: str,
) -> None:
    """`fileConfig` apaga por omisión los loggers existentes: eso dejaría la app muda."""
    app_logger = logging.getLogger("app.http")
    assert app_logger.disabled is False

    command.current(alembic_config(migrated_database))

    assert app_logger.disabled is False


_GUARD_ROW_COUNT = "SELECT count(*) FROM public.outbox_event WHERE idempotency_key='guard-test'"


def test_destructive_downgrade_refuses_while_data_would_be_lost(
    migrated_database: str, sync_connection: Connection
) -> None:
    config = alembic_config(migrated_database, allow_data_loss=False)
    sync_connection.execute(
        text(
            "INSERT INTO public.outbox_event "
            "(id, event_type, idempotency_key, payload, occurred_at, available_at, status) "
            "VALUES (gen_random_uuid(), 'x', 'guard-test', '{}', now(), now(), 'PENDING')"
        )
    )
    sync_connection.commit()

    # La base es de toda la sesión: puede saltar antes otra guarda; basta con que una frene.
    with pytest.raises(RuntimeError, match="Cannot downgrade: public"):
        command.downgrade(config, "0032_collab_response_window_idx")
    sync_connection.rollback()
    assert scalar(sync_connection, _GUARD_ROW_COUNT) == 1

    sync_connection.execute(
        text("DELETE FROM public.outbox_event WHERE idempotency_key='guard-test'")
    )
    sync_connection.commit()
