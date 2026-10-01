"""Seed the specialty catalog already exposed by the company marketplace UI."""

from collections.abc import Sequence
from uuid import UUID

from alembic import op
from sqlalchemy import text

revision: str = "0017_marketplace_specialties"
down_revision: str | None = "0016_simulation_provenance"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

SPECIALTIES = (
    ("75000000-0000-4000-8000-000000000001", "TRIBUTARIO", "Tributario", "Tributación"),
    ("75000000-0000-4000-8000-000000000002", "FISCALIZACION", "Fiscalización", "Tributación"),
    ("75000000-0000-4000-8000-000000000003", "LABORAL", "Laboral", "Legal"),
    ("75000000-0000-4000-8000-000000000004", "REMUNERACIONES", "Remuneraciones", "Laboral"),
    ("75000000-0000-4000-8000-000000000005", "IESS", "IESS", "Laboral"),
    ("75000000-0000-4000-8000-000000000006", "FINANZAS", "Finanzas", "Financiero"),
    ("75000000-0000-4000-8000-000000000007", "PRESUPUESTOS", "Presupuestos", "Financiero"),
    ("75000000-0000-4000-8000-000000000008", "FINANCIAMIENTO", "Financiamiento", "Financiero"),
    ("75000000-0000-4000-8000-000000000009", "COSTOS", "Costos", "Contable"),
    ("75000000-0000-4000-8000-000000000010", "SOCIETARIO", "Societario", "Legal"),
    ("75000000-0000-4000-8000-000000000011", "MERCANTIL", "Mercantil", "Legal"),
    ("75000000-0000-4000-8000-000000000012", "CONTABILIDAD", "Contabilidad", "Contable"),
    ("75000000-0000-4000-8000-000000000013", "NIIF", "NIIF", "Contable"),
    ("75000000-0000-4000-8000-000000000014", "AUDITORIA", "Auditoría", "Contable"),
    (
        "75000000-0000-4000-8000-000000000015",
        "PLANIFICACION_FINANCIERA",
        "Planificación financiera",
        "Financiero",
    ),
    (
        "75000000-0000-4000-8000-000000000016",
        "FINANZAS_CORPORATIVAS",
        "Finanzas corporativas",
        "Financiero",
    ),
    (
        "75000000-0000-4000-8000-000000000017",
        "ANALISIS_FINANCIERO",
        "Análisis financiero",
        "Financiero",
    ),
)


def upgrade() -> None:
    connection = op.get_bind()
    for specialty_id, code, name, category in SPECIALTIES:
        if connection.execute(
            text("SELECT 1 FROM public.especialidad_profesional WHERE especialidad_id=:id"),
            {"id": UUID(specialty_id)},
        ).first():
            raise RuntimeError(f"Reserved specialty ID already exists: {specialty_id}")
        connection.execute(
            text(
                "INSERT INTO public.especialidad_profesional "
                "(especialidad_id,codigo,nombre,categoria,activo) "
                "VALUES (:id,:code,:name,:category,true) "
                "ON CONFLICT (codigo) DO NOTHING"
            ),
            {
                "id": UUID(specialty_id),
                "code": code,
                "name": name,
                "category": category,
            },
        )


def downgrade() -> None:
    connection = op.get_bind()
    for specialty_id, code, name, category in SPECIALTIES:
        row = (
            connection.execute(
                text(
                    "SELECT codigo,nombre,categoria FROM public.especialidad_profesional "
                    "WHERE especialidad_id=:id"
                ),
                {"id": UUID(specialty_id)},
            )
            .mappings()
            .one_or_none()
        )
        if row is None:
            continue
        if row["codigo"] != code or row["nombre"] != name or row["categoria"] != category:
            raise RuntimeError(f"Refusing to remove a modified specialty: {code}")
        if connection.execute(
            text("SELECT 1 FROM public.colaborador_especialidad WHERE especialidad_id=:id LIMIT 1"),
            {"id": UUID(specialty_id)},
        ).first():
            raise RuntimeError(f"Refusing to remove a specialty in use: {code}")
        connection.execute(
            text("DELETE FROM public.especialidad_profesional WHERE especialidad_id=:id"),
            {"id": UUID(specialty_id)},
        )
