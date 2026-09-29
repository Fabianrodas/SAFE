"""Seeds versionados para catálogos del onboarding de empresa.

Los códigos CIIU sembrados son el subconjunto ya usado por el formulario SAFE;
no se presentan como el catálogo completo ni como validación de vigencia del SRI.
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0004_company_onboarding_catalogs"
down_revision: str | None = "0003_totp_account_security"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.execute(
        """
        INSERT INTO public.estructura_societaria (
            estructura_societaria_id,codigo,nombre,descripcion,tipo_persona,activo
        )
        VALUES
            (
                '40000000-0000-4000-8000-000000000001','PERSONA_NATURAL',
                'Persona natural','Persona natural con actividad economica.','NATURAL',true
            ),
            (
                '40000000-0000-4000-8000-000000000002','SAS',
                'Sociedad por Acciones Simplificada','Sociedad mercantil simplificada.',
                'JURIDICA',true
            ),
            (
                '40000000-0000-4000-8000-000000000003','CIA_LTDA',
                'Compañía Limitada','Sociedad de responsabilidad limitada.','JURIDICA',true
            )
        ON CONFLICT DO NOTHING
        """
    )
    op.execute(
        """
        INSERT INTO public.actividad_economica (
            actividad_economica_id,codigo_ciiu,nombre,sector,categoria,activo
        ) VALUES
            (
                '50000000-0000-4000-8000-000000000001','C1410',
                'Fabricación de prendas de vestir','Manufactura','Textil',true
            ),
            (
                '50000000-0000-4000-8000-000000000002','G4711',
                'Venta al por menor en comercios no especializados','Comercio','Minorista',true
            ),
            (
                '50000000-0000-4000-8000-000000000003','G4620',
                'Venta al por mayor de materias primas agropecuarias','Comercio','Mayorista',true
            ),
            (
                '50000000-0000-4000-8000-000000000004','I5610',
                'Actividades de restaurantes y servicio móvil de comidas',
                'Servicios','Alimentos',true
            ),
            (
                '50000000-0000-4000-8000-000000000005','J6202',
                'Consultoría informática y actividades relacionadas','Servicios','Tecnología',true
            ),
            (
                '50000000-0000-4000-8000-000000000006','M6920',
                'Actividades de contabilidad y auditoría','Servicios','Profesional',true
            ),
            (
                '50000000-0000-4000-8000-000000000007','F4100',
                'Construcción de edificios','Construcción','Edificación',true
            ),
            (
                '50000000-0000-4000-8000-000000000008','H4923',
                'Transporte de carga por carretera','Transporte','Carga',true
            )
        ON CONFLICT DO NOTHING
        """
    )
    op.execute(
        """
        INSERT INTO public.tipo_contribuyente (
            tipo_contribuyente_id,codigo,nombre,descripcion,tipo_persona,regimen_tributario,
            obligado_contabilidad,contribuyente_especial,agente_retencion,
            gran_contribuyente,declara_iva,periodicidad_iva,declara_renta,
            emite_factura,activo
        ) VALUES
            (
                '60000000-0000-4000-8000-000000000001','SOCIEDAD_GENERAL',
                'Sociedad - Régimen General','Clasificacion general para el onboarding.',
                'JURIDICA','GENERAL',true,false,false,false,true,'MENSUAL',true,true,true
            ),
            (
                '60000000-0000-4000-8000-000000000002','PERSONA_NATURAL_GENERAL',
                'Persona natural - Régimen General','Clasificacion general para el onboarding.',
                'NATURAL','GENERAL',false,false,false,false,true,'MENSUAL',true,true,true
            ),
            (
                '60000000-0000-4000-8000-000000000003','RIMPE_EMPRENDEDOR',
                'RIMPE Emprendedor','Opcion de régimen mostrada por el onboarding existente.',
                'NATURAL','RIMPE',false,false,false,false,true,'MENSUAL',true,true,true
            ),
            (
                '60000000-0000-4000-8000-000000000004','RIMPE_NEGOCIO_POPULAR',
                'RIMPE Negocio Popular','Opcion de régimen mostrada por el onboarding existente.',
                'NATURAL','RIMPE',false,false,false,false,false,'MENSUAL',true,true,true
            )
        ON CONFLICT DO NOTHING
        """
    )


def downgrade() -> None:
    op.execute(
        """
        DO $$
        BEGIN
            IF EXISTS (SELECT 1 FROM public.empresa WHERE actividad_economica_id IN (
                SELECT actividad_economica_id FROM public.actividad_economica
                WHERE actividad_economica_id::text LIKE '50000000-0000-4000-8000-%'
            )) THEN
                RAISE EXCEPTION 'No se pueden retirar actividades CIIU usadas por empresas';
            END IF;
            IF EXISTS (SELECT 1 FROM public.empresa WHERE estructura_societaria_id IN (
                SELECT estructura_societaria_id FROM public.estructura_societaria
                WHERE estructura_societaria_id::text LIKE '40000000-0000-4000-8000-%'
            )) THEN
                RAISE EXCEPTION 'No se pueden retirar estructuras usadas por empresas';
            END IF;
            IF EXISTS (SELECT 1 FROM public.empresa WHERE tipo_contribuyente_id IN (
                SELECT tipo_contribuyente_id FROM public.tipo_contribuyente
                WHERE tipo_contribuyente_id::text LIKE '60000000-0000-4000-8000-%'
            )) THEN
                RAISE EXCEPTION 'No se pueden retirar tipos usados por empresas';
            END IF;
        END
        $$
        """
    )
    op.execute(
        "DELETE FROM public.actividad_economica WHERE actividad_economica_id::text LIKE "
        "'50000000-0000-4000-8000-%'"
    )
    op.execute(
        "DELETE FROM public.estructura_societaria WHERE estructura_societaria_id::text LIKE "
        "'40000000-0000-4000-8000-%'"
    )
    op.execute(
        "DELETE FROM public.tipo_contribuyente WHERE tipo_contribuyente_id::text LIKE "
        "'60000000-0000-4000-8000-%'"
    )
