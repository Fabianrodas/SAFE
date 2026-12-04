"""Auditoría de integridad de datos transaccionales (PROD-19).

Comprueba invariantes que cruzan tablas y que ninguna constraint garantiza por
sí sola: versionado financiero, ciclo de solicitudes y citas, reseñas,
simulaciones, outbox, solicitudes de eliminación y sesiones. Pagos y
suscripciones quedan fuera por D06.

Solo lee: se ejecuta en una transacción `READ ONLY` y nunca repara. Cualquier
corrección debe hacerse con un script propio, auditable y revisado.
"""

from dataclasses import asdict, dataclass
from typing import Literal

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

Severity = Literal["error", "warning"]
SAMPLE_SIZE = 20


@dataclass(frozen=True)
class Invariant:
    code: str
    severity: Severity
    description: str
    # Debe devolver una columna `id` (texto) por cada fila que viola la regla.
    sql: str


@dataclass(frozen=True)
class Finding:
    code: str
    severity: Severity
    description: str
    count: int
    sample_ids: list[str]


INVARIANTS: tuple[Invariant, ...] = (
    Invariant(
        "FIN_CONFIRMED_OUT_OF_TOLERANCE",
        "error",
        "Registro confirmado con descuadre de balance mayor a USD 1.00 (D37).",
        "SELECT registro_financiero_id::text AS id FROM public.registro_financiero "
        "WHERE estado IN ('VIGENTE','REEMPLAZADO') AND abs(coalesce(descuadre_balance,0)) > 1.00",
    ),
    Invariant(
        "FIN_VERSION_SEQUENCE_BROKEN",
        "error",
        "Las versiones confirmadas de un periodo no forman la secuencia 1..n.",
        "SELECT empresa_id::text || ':' || periodo::text AS id FROM public.registro_financiero "
        "WHERE estado IN ('VIGENTE','REEMPLAZADO') GROUP BY empresa_id, periodo "
        "HAVING min(version) <> 1 OR max(version) <> count(*) OR count(version) <> count(*)",
    ),
    Invariant(
        "FIN_REPLACED_WITHOUT_CURRENT",
        "error",
        "Periodo con versiones reemplazadas pero sin versión vigente.",
        "SELECT DISTINCT r.empresa_id::text || ':' || r.periodo::text AS id "
        "FROM public.registro_financiero r WHERE r.estado='REEMPLAZADO' AND NOT EXISTS ("
        "SELECT 1 FROM public.registro_financiero v WHERE v.empresa_id=r.empresa_id "
        "AND v.periodo=r.periodo AND v.estado='VIGENTE')",
    ),
    Invariant(
        "FIN_REPLACED_NEWER_THAN_CURRENT",
        "error",
        "Versión reemplazada más nueva que la versión vigente del periodo.",
        "SELECT r.registro_financiero_id::text AS id FROM public.registro_financiero r "
        "JOIN public.registro_financiero v ON v.empresa_id=r.empresa_id AND v.periodo=r.periodo "
        "AND v.estado='VIGENTE' WHERE r.estado='REEMPLAZADO' AND r.version > v.version",
    ),
    Invariant(
        "FIN_CURRENT_WITHOUT_INDICATORS",
        "warning",
        "Registro vigente sin indicadores persistidos (datos heredados o confirmación incompleta).",
        "SELECT r.registro_financiero_id::text AS id FROM public.registro_financiero r "
        "WHERE r.estado='VIGENTE' AND NOT EXISTS (SELECT 1 FROM public.resultado_indicador i "
        "WHERE i.registro_financiero_id=r.registro_financiero_id)",
    ),
    Invariant(
        "FIN_DRAFT_WITH_INDICATORS",
        "error",
        "Un borrador tiene indicadores persistidos; solo se calculan al confirmar.",
        "SELECT DISTINCT r.registro_financiero_id::text AS id FROM public.registro_financiero r "
        "JOIN public.resultado_indicador i ON i.registro_financiero_id=r.registro_financiero_id "
        "WHERE r.estado='BORRADOR'",
    ),
    Invariant(
        "REQ_APPOINTMENT_COLLABORATOR_MISMATCH",
        "error",
        "La cita pertenece a un colaborador distinto al de su solicitud.",
        "SELECT c.cita_id::text AS id FROM public.cita c JOIN public.solicitud_contacto s "
        "ON s.solicitud_contacto_id=c.solicitud_contacto_id "
        "WHERE c.colaborador_id<>s.colaborador_id",
    ),
    Invariant(
        "REQ_RELEASE_TIMESTAMP_MISMATCH",
        "error",
        "El contacto liberado no coincide con el estado de la solicitud.",
        "SELECT solicitud_contacto_id::text AS id FROM public.solicitud_contacto WHERE "
        "((estado IN ('CONTACTO_LIBERADO','FINALIZADA')) OR "
        "(estado='CANCELADA' AND contacto_liberado_at IS NOT NULL)) "
        "<> (contacto_liberado_at IS NOT NULL)",
    ),
    Invariant(
        "REQ_RESPONSE_WITHOUT_TIMESTAMP",
        "error",
        "Solicitud respondida sin fecha de respuesta.",
        "SELECT solicitud_contacto_id::text AS id FROM public.solicitud_contacto WHERE estado IN "
        "('ACEPTADA','RECHAZADA','CONTACTO_LIBERADO','FINALIZADA','CANCELADA','CADUCADA') "
        "AND fecha_respuesta IS NULL",
    ),
    Invariant(
        "REQ_ACTIVE_APPOINTMENT_ON_REJECTED",
        "error",
        "Solicitud rechazada con una cita que no está cancelada.",
        "SELECT c.cita_id::text AS id FROM public.cita c JOIN public.solicitud_contacto s "
        "ON s.solicitud_contacto_id=c.solicitud_contacto_id "
        "WHERE s.estado='RECHAZADA' AND c.estado<>'CANCELADA'",
    ),
    Invariant(
        "REQ_PAID_SLOT_CONFLICT",
        "error",
        (
            "Solicitud pagada con un horario que se cruza con otra reserva o cita; "
            "requiere revisión manual."
        ),
        "SELECT DISTINCT request.solicitud_contacto_id::text AS id "
        "FROM public.solicitud_contacto request "
        "WHERE request.estado IN ('ENVIADA','ACEPTADA') "
        "AND request.fecha_slot_inicio IS NOT NULL AND request.fecha_slot_fin IS NOT NULL "
        "AND (request.monto_cotizado=0 OR EXISTS (SELECT 1 FROM public.pago payment "
        "WHERE payment.solicitud_contacto_id=request.solicitud_contacto_id "
        "AND payment.tipo_pago='CONTACTO_PROFESIONAL' AND payment.estado='APROBADO')) "
        "AND (EXISTS (SELECT 1 FROM public.cita appointment "
        "WHERE appointment.colaborador_id=request.colaborador_id "
        "AND appointment.solicitud_contacto_id<>request.solicitud_contacto_id "
        "AND appointment.estado<>'CANCELADA' "
        "AND appointment.fecha_inicio<request.fecha_slot_fin "
        "AND appointment.fecha_fin>request.fecha_slot_inicio) "
        "OR EXISTS (SELECT 1 FROM public.solicitud_contacto other "
        "WHERE other.colaborador_id=request.colaborador_id "
        "AND other.solicitud_contacto_id<>request.solicitud_contacto_id "
        "AND other.fecha_slot_inicio<request.fecha_slot_fin "
        "AND other.fecha_slot_fin>request.fecha_slot_inicio "
        "AND ((other.estado='PENDIENTE_PAGO' AND other.hold_expira_at>clock_timestamp()) "
        "OR (other.estado IN ('ENVIADA','ACEPTADA') AND (other.monto_cotizado=0 OR EXISTS ("
        "SELECT 1 FROM public.pago other_payment "
        "WHERE other_payment.solicitud_contacto_id=other.solicitud_contacto_id "
        "AND other_payment.tipo_pago='CONTACTO_PROFESIONAL' "
        "AND other_payment.estado='APROBADO'))))))",
    ),
    Invariant(
        "REQ_REVIEW_BEFORE_FINISH",
        "error",
        "Reseña sobre una solicitud que no está finalizada.",
        "SELECT r.resena_id::text AS id FROM public.resena_colaborador r "
        "JOIN public.solicitud_contacto s ON s.solicitud_contacto_id=r.solicitud_contacto_id "
        "WHERE s.estado<>'FINALIZADA'",
    ),
    Invariant(
        "SIM_COMPLETED_WITHOUT_RESULTS",
        "error",
        "Simulación completada sin resultados guardados.",
        "SELECT s.simulacion_id::text AS id FROM public.simulacion s "
        "WHERE s.completed_at IS NOT NULL "
        "AND NOT EXISTS (SELECT 1 FROM public.resultado_simulacion r "
        "WHERE r.simulacion_id=s.simulacion_id)",
    ),
    Invariant(
        "SIM_RESULTS_WITHOUT_COMPLETION",
        "error",
        "Simulación con resultados pero sin fecha de finalización.",
        "SELECT s.simulacion_id::text AS id FROM public.simulacion s WHERE s.completed_at IS NULL "
        "AND EXISTS (SELECT 1 FROM public.resultado_simulacion r "
        "WHERE r.simulacion_id=s.simulacion_id)",
    ),
    Invariant(
        "OUTBOX_PENDING_OVER_ATTEMPTS",
        "error",
        "Evento pendiente que ya agotó sus intentos y debió quedar en DEAD.",
        "SELECT id::text AS id FROM public.outbox_event WHERE status='PENDING' AND attempts >= 10",
    ),
    Invariant(
        "OUTBOX_DEAD_EVENTS",
        "warning",
        "Eventos en DEAD pendientes de revisión operativa (PROD-16).",
        "SELECT id::text AS id FROM public.outbox_event WHERE status='DEAD'",
    ),
    Invariant(
        "ACCOUNT_DELETION_ATTENDED_BUT_ACTIVE",
        "error",
        "Solicitud de eliminación atendida con la cuenta todavía activa (D11).",
        "SELECT d.solicitud_id::text AS id FROM public.solicitud_eliminacion_cuenta d "
        "JOIN public.usuario u ON u.usuario_id=d.usuario_id "
        "WHERE d.estado='ATENDIDA' AND u.estado<>'INACTIVO'",
    ),
    Invariant(
        "SESSION_OPEN_FOR_DISABLED_ACCOUNT",
        "error",
        "Sesión vigente de una cuenta que no está activa.",
        "SELECT s.sesion_id::text AS id FROM public.sesion_usuario s "
        "JOIN public.usuario u ON u.usuario_id=s.usuario_id WHERE s.revocada=false "
        "AND s.fecha_cierre IS NULL AND s.fecha_expiracion > now() "
        "AND (u.estado<>'ACTIVO' OR u.deleted_at IS NOT NULL)",
    ),
    Invariant(
        "COLLABORATOR_ACTIVE_WITH_INACTIVE_OWNER",
        "error",
        "Colaborador activo cuyo propietario está inactivo o eliminado (D11).",
        "SELECT c.colaborador_id::text AS id FROM public.colaborador c "
        "JOIN public.usuario u ON u.usuario_id=c.usuario_id "
        "WHERE c.estado='ACTIVO' AND (u.estado='INACTIVO' OR u.deleted_at IS NOT NULL)",
    ),
    Invariant(
        "COMPANY_ACTIVE_WITH_DISABLED_OWNER",
        "warning",
        "Empresa activa cuyo propietario no está activo.",
        "SELECT e.empresa_id::text AS id FROM public.empresa e JOIN public.usuario u "
        "ON u.usuario_id=e.usuario_id WHERE e.estado='ACTIVA' "
        "AND (u.estado<>'ACTIVO' OR u.deleted_at IS NOT NULL)",
    ),
)


async def run_integrity_audit(session: AsyncSession) -> list[Finding]:
    """Ejecuta todas las invariantes en una transacción de solo lectura."""

    await session.execute(text("SET TRANSACTION READ ONLY"))
    findings: list[Finding] = []
    for invariant in INVARIANTS:
        ids = [str(row[0]) for row in (await session.execute(text(invariant.sql))).all()]
        findings.append(
            Finding(
                code=invariant.code,
                severity=invariant.severity,
                description=invariant.description,
                count=len(ids),
                sample_ids=sorted(ids)[:SAMPLE_SIZE],
            )
        )
    await session.rollback()
    return findings


def summarize(findings: list[Finding]) -> dict[str, object]:
    violated = [f for f in findings if f.count]
    return {
        "invariants_checked": len(findings),
        "errors": sum(1 for f in violated if f.severity == "error"),
        "warnings": sum(1 for f in violated if f.severity == "warning"),
        "findings": [asdict(f) for f in violated],
    }
