"""Bounded company dashboard read model built from persisted records."""

from decimal import ROUND_HALF_UP, Decimal
from typing import Any
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ForbiddenError, NotFoundError

_DASHBOARD_COMPANY_ACCESS = text(
    "SELECT role.codigo AS role, company.empresa_id "
    "FROM public.usuario account "
    "JOIN public.rol role ON role.rol_id=account.rol_id AND role.activo "
    "JOIN public.empresa company ON company.usuario_id=account.usuario_id "
    "AND company.empresa_id=:company_id AND company.estado='ACTIVA' "
    "WHERE account.usuario_id=:user_id AND account.estado='ACTIVO' "
    "AND account.deleted_at IS NULL"
)

_DASHBOARD_SQL = text(
    "WITH recent_records AS ("
    " SELECT record.registro_financiero_id,record.periodo,record.version,"
    " record.sin_actividad,"
    " record.efectivo_equivalentes,record.cuentas_por_cobrar,record.inventarios,"
    " record.otros_activos_corrientes,record.cuentas_por_pagar,record.deuda_corto_plazo,"
    " record.otros_pasivos_corrientes,record.ingresos_operacionales,record.costo_ventas,"
    " record.gastos_administracion,record.gastos_ventas,record.otros_gastos_operacionales,"
    " record.gastos_financieros,record.impuesto_renta,record.utilidad_neta "
    " FROM public.registro_financiero record WHERE record.empresa_id=:company_id "
    " AND record.estado='VIGENTE' AND record.cierre_completo AND record.periodo < "
    " date_trunc('month',CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date "
    " ORDER BY record.periodo DESC,record.version DESC LIMIT 12"
    "), latest AS ("
    " SELECT * FROM recent_records ORDER BY periodo DESC,version DESC LIMIT 1"
    "), previous AS ("
    " SELECT record.registro_financiero_id,record.periodo,record.ingresos_operacionales "
    " FROM public.registro_financiero record "
    " JOIN latest ON record.periodo=(latest.periodo - interval '1 year')::date "
    " WHERE record.empresa_id=:company_id AND record.estado='VIGENTE' "
    " AND record.cierre_completo ORDER BY record.version DESC LIMIT 1"
    "), obligation_rows AS ("
    " SELECT company_obligation.obligacion_empresa_id,company_obligation.periodo,"
    " company_obligation.fecha_limite,company_obligation.monto_estimado,"
    " company_obligation.estado_monto,"
    " CASE WHEN company_obligation.fecha_limite < "
    "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date THEN 'VENCIDA' "
    "WHEN company_obligation.fecha_limite <= "
    "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date + 15 THEN 'PROXIMA' "
    "ELSE 'PENDIENTE' END AS estado,obligation.nombre "
    " FROM public.obligacion_empresa company_obligation "
    " JOIN public.obligacion obligation USING (obligacion_id) "
    " WHERE company_obligation.empresa_id=:company_id "
    " AND obligation.activo AND company_obligation.estado NOT IN ('CUMPLIDA','NO_APLICA')"
    " AND company_obligation.fecha_cumplimiento IS NULL "
    " AND company_obligation.retirada_perfil_en IS NULL"
    "), obligations AS ("
    " SELECT count(*)::integer AS outstanding_count,"
    " count(*) FILTER (WHERE estado IN ('PENDIENTE','PROXIMA') "
    " AND fecha_limite BETWEEN "
    "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date AND "
    "(CURRENT_TIMESTAMP AT TIME ZONE 'America/Guayaquil')::date+30)::integer AS upcoming_count,"
    " (SELECT COALESCE(jsonb_agg(jsonb_build_object("
    " 'id',obligacion_empresa_id::text,'name',nombre,'period',periodo::text,"
    " 'due_date',fecha_limite::text,'estimated_amount',CASE WHEN "
    "listed.estado_monto IN ('ESTIMADO','CERO_COMPROBADO') "
    "THEN listed.monto_estimado::text ELSE NULL END,'status',listed.estado) "
    " ORDER BY fecha_limite,periodo), '[]'::jsonb) FROM ("
    " SELECT * FROM obligation_rows ORDER BY fecha_limite,periodo LIMIT 4"
    " ) listed) AS items FROM obligation_rows"
    ") SELECT "
    " (SELECT jsonb_build_object('period',periodo::text,"
    " 'no_activity',sin_actividad,"
    " 'income',ingresos_operacionales::text,"
    " 'expenses',(costo_ventas+gastos_administracion+gastos_ventas+"
    " otros_gastos_operacionales+gastos_financieros+impuesto_renta)::text,"
    " 'net_income',utilidad_neta::text,"
    " 'working_capital',(efectivo_equivalentes+cuentas_por_cobrar+inventarios+"
    " otros_activos_corrientes-cuentas_por_pagar-deuda_corto_plazo-"
    " otros_pasivos_corrientes)::text) FROM latest) AS latest,"
    " (SELECT jsonb_build_object('period',periodo::text,'income',ingresos_operacionales::text) "
    " FROM previous) AS previous,"
    " (SELECT COALESCE(jsonb_agg(jsonb_build_object('period',periodo::text,"
    " 'income',ingresos_operacionales::text,"
    " 'expenses',(costo_ventas+gastos_administracion+gastos_ventas+"
    " otros_gastos_operacionales+gastos_financieros+impuesto_renta)::text,"
    " 'net_income',utilidad_neta::text,'income_previous_year',income_previous_year::text) "
    " ORDER BY periodo), '[]'::jsonb) FROM ("
    " SELECT recent.*,(SELECT past.ingresos_operacionales FROM public.registro_financiero past "
    " WHERE past.empresa_id=:company_id AND past.estado='VIGENTE' AND past.cierre_completo "
    " AND past.periodo=(recent.periodo - interval '1 year')::date "
    " ORDER BY past.version DESC LIMIT 1) AS income_previous_year "
    " FROM recent_records recent ORDER BY recent.periodo ASC,recent.version ASC"
    " ) trend_records) AS trend,"
    " (SELECT COALESCE(jsonb_agg(jsonb_build_object('code',indicator.codigo,"
    " 'name',indicator.nombre,'value',result.valor::text,'unit',indicator.unidad,"
    " 'better_if_higher',indicator.mejor_si_mayor,"
    " 'semaphore',result.semaforo::text,'calculation_status',result.estado_calculo,'trend',CASE "
    " WHEN previous_result.valor IS NULL OR result.valor=previous_result.valor THEN NULL "
    " WHEN result.valor>previous_result.valor THEN 'up' ELSE 'down' END) "
    " ORDER BY indicator.factor,indicator.codigo),"
    " '[]'::jsonb) FROM latest "
    " JOIN public.resultado_indicador result USING (registro_financiero_id) "
    " LEFT JOIN previous previous_record ON TRUE "
    " LEFT JOIN public.resultado_indicador previous_result "
    " ON previous_result.registro_financiero_id=previous_record.registro_financiero_id "
    " AND previous_result.indicador_id=result.indicador_id "
    " JOIN public.indicador indicator ON indicator.indicador_id=result.indicador_id "
    " WHERE indicator.activo AND indicator.codigo IN ('LIQ_01','SOL_01','REN_04','REN_08','GES_04')"
    " ) AS indicators,"
    " jsonb_build_object('outstanding_count',obligations.outstanding_count,"
    " 'upcoming_count',obligations.upcoming_count,'items',obligations.items) AS obligations "
    " FROM obligations"
)


async def get_company_dashboard(
    session: AsyncSession, user_id: UUID, company_id: UUID
) -> dict[str, Any]:
    """Return a company-owned dashboard snapshot with one aggregate data query."""
    company = (
        (
            await session.execute(
                _DASHBOARD_COMPANY_ACCESS,
                {"user_id": user_id, "company_id": company_id},
            )
        )
        .mappings()
        .one_or_none()
    )
    if company is None:
        raise NotFoundError("FINANCIAL_DRAFT_NOT_FOUND", "No encontramos el borrador solicitado.")
    if company["role"] != "EMPRESA":
        raise ForbiddenError(
            "FINANCIAL_DRAFT_FORBIDDEN", "Solo una cuenta Empresa puede consultar el dashboard."
        )
    result = await session.execute(_DASHBOARD_SQL, {"company_id": company_id})
    row = result.mappings().one()
    latest = row["latest"]
    previous = row["previous"]
    trend = row["trend"] or []
    indicators = row["indicators"] or []
    obligations = row["obligations"]

    income_change_percent: str | None = None
    if latest is not None and previous is not None:
        old_income = Decimal(previous["income"])
        if old_income != 0:
            income_change_percent = format(
                ((Decimal(latest["income"]) - old_income) * 100 / abs(old_income)).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP
                ),
                "f",
            )

    return {
        "company_id": str(company_id),
        "financial": {
            "has_data": latest is not None,
            "latest_period": latest["period"] if latest is not None else None,
            "latest_data_quality": (
                "SIN_ACTIVIDAD_CONFIRMADA"
                if latest is not None and latest["no_activity"]
                else "CIERRE_CONFIRMADO"
                if latest is not None
                else None
            ),
            "trend": trend,
        },
        "kpis": {
            "monthly_income": latest["income"] if latest is not None else None,
            "income_change_percent": income_change_percent,
            "working_capital": latest["working_capital"] if latest is not None else None,
            "next_obligation": obligations["items"][0] if obligations["items"] else None,
        },
        "indicators": indicators,
        "obligations": obligations,
    }
