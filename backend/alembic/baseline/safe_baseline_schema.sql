--
-- PostgreSQL database dump
--


-- Dumped from database version 18.4
-- Dumped by pg_dump version 18.4

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: btree_gist; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS btree_gist WITH SCHEMA public;


--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: audiencia_tutorial_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.audiencia_tutorial_enum AS ENUM (
    'EMPRESA',
    'COLABORADOR',
    'ADMINISTRADOR',
    'TODOS'
);


--
-- Name: bloque_financiero_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.bloque_financiero_enum AS ENUM (
    'ACTIVO',
    'PASIVO',
    'PATRIMONIO',
    'INGRESO',
    'COSTO',
    'GASTO',
    'FLUJO_EFECTIVO',
    'COMPLEMENTARIO'
);


--
-- Name: categoria_escenario_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.categoria_escenario_enum AS ENUM (
    'FINANCIERO',
    'TRIBUTARIO',
    'LABORAL',
    'SOCIETARIO'
);


--
-- Name: categoria_obligacion_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.categoria_obligacion_enum AS ENUM (
    'TRIBUTARIA',
    'LABORAL',
    'SOCIETARIA',
    'MUNICIPAL'
);


--
-- Name: categoria_parametro_normativo_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.categoria_parametro_normativo_enum AS ENUM (
    'TRIBUTARIO',
    'LABORAL',
    'SOCIETARIO',
    'MUNICIPAL'
);


--
-- Name: estado_salud_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.estado_salud_enum AS ENUM (
    'SALUDABLE',
    'ESTABLE',
    'EN_RIESGO',
    'CRITICO'
);


--
-- Name: etapa_negocio_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.etapa_negocio_enum AS ENUM (
    'INICIO',
    'CRECIMIENTO',
    'CONSOLIDACION',
    'EXPANSION',
    'REESTRUCTURACION'
);


--
-- Name: factor_indicador_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.factor_indicador_enum AS ENUM (
    'LIQUIDEZ',
    'SOLVENCIA',
    'GESTION',
    'RENTABILIDAD'
);


--
-- Name: frecuencia_resumen_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.frecuencia_resumen_enum AS ENUM (
    'NINGUNA',
    'SEMANAL',
    'MENSUAL'
);


--
-- Name: modalidad_atencion_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.modalidad_atencion_enum AS ENUM (
    'VIRTUAL',
    'PRESENCIAL',
    'AMBAS'
);


--
-- Name: nivel_riesgo_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.nivel_riesgo_enum AS ENUM (
    'BAJO',
    'MEDIO',
    'ALTO',
    'CRITICO'
);


--
-- Name: periodicidad_declaracion_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.periodicidad_declaracion_enum AS ENUM (
    'NO_APLICA',
    'MENSUAL',
    'SEMESTRAL',
    'ANUAL'
);


--
-- Name: periodicidad_obligacion_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.periodicidad_obligacion_enum AS ENUM (
    'MENSUAL',
    'BIMESTRAL',
    'TRIMESTRAL',
    'SEMESTRAL',
    'ANUAL',
    'EVENTUAL'
);


--
-- Name: prioridad_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.prioridad_enum AS ENUM (
    'BAJA',
    'MEDIA',
    'ALTA',
    'CRITICA'
);


--
-- Name: semaforo_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.semaforo_enum AS ENUM (
    'VERDE',
    'AMARILLO',
    'ROJO',
    'NO_DISPONIBLE'
);


--
-- Name: tamano_empresa_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.tamano_empresa_enum AS ENUM (
    'MICRO',
    'PEQUENA',
    'MEDIANA',
    'GRANDE'
);


--
-- Name: tipo_dato_financiero_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.tipo_dato_financiero_enum AS ENUM (
    'NUMERICO',
    'TEXTO',
    'PORCENTAJE',
    'ENTERO'
);


--
-- Name: tipo_detalle_diagnostico_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.tipo_detalle_diagnostico_enum AS ENUM (
    'FORTALEZA',
    'RIESGO',
    'ADVERTENCIA',
    'RECOMENDACION'
);


--
-- Name: tipo_pago_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.tipo_pago_enum AS ENUM (
    'SUSCRIPCION',
    'CONTACTO_PROFESIONAL'
);


--
-- Name: tipo_persona_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.tipo_persona_enum AS ENUM (
    'NATURAL',
    'JURIDICA'
);


--
-- Name: tipo_resultado_escenario_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.tipo_resultado_escenario_enum AS ENUM (
    'NUMERO',
    'PORCENTAJE',
    'MONEDA',
    'TEXTO'
);


--
-- Name: tipo_token_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.tipo_token_enum AS ENUM (
    'VERIFICACION_CORREO',
    'RECUPERACION_PASSWORD',
    'MFA',
    'INVITACION'
);


--
-- Name: tipo_variable_escenario_enum; Type: TYPE; Schema: public; Owner: -
--

CREATE TYPE public.tipo_variable_escenario_enum AS ENUM (
    'NUMERO',
    'PORCENTAJE',
    'MONEDA',
    'FECHA',
    'TEXTO',
    'BOOLEANO'
);


--
-- Name: fn_cita_sincronizar_colaborador(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_cita_sincronizar_colaborador() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_colaborador UUID;
BEGIN
    SELECT colaborador_id INTO v_colaborador
      FROM solicitud_contacto
     WHERE solicitud_contacto_id = NEW.solicitud_contacto_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'La solicitud de contacto % no existe', NEW.solicitud_contacto_id;
    END IF;
    IF NEW.colaborador_id IS NULL THEN
        NEW.colaborador_id := v_colaborador;
    ELSIF NEW.colaborador_id IS DISTINCT FROM v_colaborador THEN
        RAISE EXCEPTION 'El colaborador de la cita no coincide con el de la solicitud';
    END IF;
    RETURN NEW;
END;
$$;


--
-- Name: fn_limpiar_sesiones_expiradas(integer); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_limpiar_sesiones_expiradas(p_retencion_dias integer DEFAULT 30) RETURNS integer
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_eliminadas INTEGER;
BEGIN
    DELETE FROM sesion_usuario
    WHERE (fecha_expiracion < CURRENT_TIMESTAMP OR fecha_cierre IS NOT NULL OR revocada = TRUE)
      AND COALESCE(fecha_cierre, fecha_expiracion) < CURRENT_TIMESTAMP - make_interval(days => p_retencion_dias);
    GET DIAGNOSTICS v_eliminadas = ROW_COUNT;
    RETURN v_eliminadas;
END;
$$;


--
-- Name: fn_prevent_mutation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_prevent_mutation() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
    RAISE EXCEPTION 'El registro es inmutable y no admite UPDATE ni DELETE: %', TG_TABLE_NAME;
END;
$$;


--
-- Name: fn_prevent_update(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_prevent_update() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
    RAISE EXCEPTION 'El registro es de solo lectura y no admite UPDATE: %', TG_TABLE_NAME;
END;
$$;


--
-- Name: fn_registro_financiero_delete(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_registro_financiero_delete() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
    IF OLD.estado <> 'BORRADOR' THEN
        RAISE EXCEPTION 'Solo se pueden eliminar registros financieros en estado BORRADOR';
    END IF;
    RETURN OLD;
END;
$$;


--
-- Name: fn_registro_financiero_preparar(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_registro_financiero_preparar() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_cluster UUID;
    v_tamano tamano_empresa_enum;
    v_etapa etapa_negocio_enum;
    v_activos NUMERIC(18,2);
    v_pasivos_patrimonio NUMERIC(18,2);
BEGIN
    IF TG_OP = 'UPDATE' THEN
        IF OLD.empresa_id IS DISTINCT FROM NEW.empresa_id
           OR OLD.periodo IS DISTINCT FROM NEW.periodo
           OR OLD.version IS DISTINCT FROM NEW.version THEN
            RAISE EXCEPTION 'Empresa, periodo y version no pueden modificarse después de crear el registro financiero';
        END IF;

        IF OLD.estado = 'VIGENTE' THEN
            IF NEW.estado <> 'REEMPLAZADO'
               OR (to_jsonb(NEW) - ARRAY['estado','updated_at','updated_by'])
                  IS DISTINCT FROM
                  (to_jsonb(OLD) - ARRAY['estado','updated_at','updated_by']) THEN
                RAISE EXCEPTION 'Un registro VIGENTE solo puede pasar a REEMPLAZADO sin alterar sus valores';
            END IF;
        ELSIF OLD.estado = 'REEMPLAZADO' THEN
            RAISE EXCEPTION 'Un registro REEMPLAZADO es inmutable';
        ELSIF OLD.estado = 'BORRADOR' AND NEW.estado NOT IN ('BORRADOR','VIGENTE') THEN
            RAISE EXCEPTION 'Un BORRADOR solo puede mantenerse como BORRADOR o publicarse como VIGENTE';
        END IF;
        NEW.updated_at := CURRENT_TIMESTAMP;
    END IF;

    SELECT cluster_id, tamano_empresa, etapa_negocio
      INTO v_cluster, v_tamano, v_etapa
      FROM empresa
     WHERE empresa_id = NEW.empresa_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'La empresa % no existe', NEW.empresa_id;
    END IF;

    NEW.cluster_id_snapshot := COALESCE(NEW.cluster_id_snapshot, v_cluster);
    NEW.tamano_empresa_snapshot := COALESCE(NEW.tamano_empresa_snapshot, v_tamano);
    NEW.etapa_negocio_snapshot := COALESCE(NEW.etapa_negocio_snapshot, v_etapa);

    IF NEW.version IS NULL THEN
        PERFORM pg_advisory_xact_lock(hashtextextended(NEW.empresa_id::TEXT || ':' || NEW.periodo::TEXT, 0));
        SELECT COALESCE(MAX(version), 0) + 1
          INTO NEW.version
          FROM registro_financiero
         WHERE empresa_id = NEW.empresa_id AND periodo = NEW.periodo;
    END IF;

    v_activos := NEW.efectivo_equivalentes + NEW.cuentas_por_cobrar + NEW.inventarios
               + NEW.otros_activos_corrientes + NEW.activo_fijo_neto + NEW.otros_activos_no_corrientes;
    v_pasivos_patrimonio := NEW.cuentas_por_pagar + NEW.deuda_corto_plazo + NEW.otros_pasivos_corrientes
                          + NEW.deuda_largo_plazo + NEW.otros_pasivos_no_corrientes
                          + NEW.capital_social + NEW.resultados_acumulados;
    NEW.descuadre_balance := v_activos - v_pasivos_patrimonio;
    NEW.balance_cuadrado := ABS(NEW.descuadre_balance) <= 1.00;

    IF NEW.estado = 'VIGENTE' AND NOT NEW.balance_cuadrado THEN
        RAISE EXCEPTION 'El balance no cuadra. Diferencia: %', NEW.descuadre_balance;
    END IF;

    IF NEW.estado = 'VIGENTE' THEN
        UPDATE registro_financiero
           SET estado = 'REEMPLAZADO', updated_at = CURRENT_TIMESTAMP
         WHERE empresa_id = NEW.empresa_id
           AND periodo = NEW.periodo
           AND estado = 'VIGENTE'
           AND registro_financiero_id <> NEW.registro_financiero_id;
    END IF;

    RETURN NEW;
END;
$$;


--
-- Name: fn_set_updated_at(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_set_updated_at() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
BEGIN
    NEW.updated_at := CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$;


--
-- Name: fn_valor_financiero_mutable_solo_borrador(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.fn_valor_financiero_mutable_solo_borrador() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public'
    AS $$
DECLARE
    v_registro UUID;
    v_estado VARCHAR(20);
BEGIN
    v_registro := CASE WHEN TG_OP = 'DELETE' THEN OLD.registro_financiero_id ELSE NEW.registro_financiero_id END;
    SELECT estado INTO v_estado FROM registro_financiero WHERE registro_financiero_id = v_registro;
    IF v_estado IS DISTINCT FROM 'BORRADOR' THEN
        RAISE EXCEPTION 'Los valores financieros solo pueden modificarse mientras el registro está en BORRADOR';
    END IF;
    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    IF TG_OP = 'UPDATE' THEN NEW.updated_at := CURRENT_TIMESTAMP; END IF;
    RETURN NEW;
END;
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: aceptacion_legal; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.aceptacion_legal (
    aceptacion_legal_id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    documento_legal_id uuid NOT NULL,
    direccion_ip inet,
    user_agent text,
    aceptado_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: actividad_economica; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.actividad_economica (
    actividad_economica_id uuid DEFAULT gen_random_uuid() NOT NULL,
    cluster_predeterminado_id uuid,
    codigo_ciiu character varying(20) NOT NULL,
    nombre character varying(180) NOT NULL,
    descripcion text,
    sector character varying(120),
    categoria character varying(120),
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: auditoria_cambio; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.auditoria_cambio (
    auditoria_cambio_id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid,
    tabla_afectada character varying(100) NOT NULL,
    registro_id uuid NOT NULL,
    accion character varying(10) NOT NULL,
    valores_anteriores jsonb,
    valores_nuevos jsonb,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_auditoria_accion CHECK (((accion)::text = ANY ((ARRAY['INSERT'::character varying, 'UPDATE'::character varying, 'DELETE'::character varying])::text[]))),
    CONSTRAINT ck_auditoria_valores CHECK (((((accion)::text = 'INSERT'::text) AND (valores_nuevos IS NOT NULL)) OR (((accion)::text = 'UPDATE'::text) AND (valores_anteriores IS NOT NULL) AND (valores_nuevos IS NOT NULL)) OR (((accion)::text = 'DELETE'::text) AND (valores_anteriores IS NOT NULL))))
);


--
-- Name: benchmark_indicador; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.benchmark_indicador (
    benchmark_id uuid DEFAULT gen_random_uuid() NOT NULL,
    indicador_id uuid NOT NULL,
    cluster_id uuid NOT NULL,
    banda_tamano public.tamano_empresa_enum NOT NULL,
    periodo_referencia date NOT NULL,
    fuente text,
    percentil_10 numeric(18,6) NOT NULL,
    percentil_25 numeric(18,6) NOT NULL,
    percentil_50 numeric(18,6) NOT NULL,
    percentil_75 numeric(18,6) NOT NULL,
    percentil_90 numeric(18,6) NOT NULL,
    cantidad_muestra integer,
    vigente_desde date,
    vigente_hasta date,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid,
    CONSTRAINT ck_benchmark_muestra CHECK (((cantidad_muestra IS NULL) OR (cantidad_muestra > 0))),
    CONSTRAINT ck_benchmark_orden CHECK (((percentil_10 <= percentil_25) AND (percentil_25 <= percentil_50) AND (percentil_50 <= percentil_75) AND (percentil_75 <= percentil_90))),
    CONSTRAINT ck_benchmark_vigencia CHECK (((vigente_hasta IS NULL) OR (vigente_desde IS NULL) OR (vigente_hasta >= vigente_desde)))
);


--
-- Name: cita; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cita (
    cita_id uuid DEFAULT gen_random_uuid() NOT NULL,
    solicitud_contacto_id uuid NOT NULL,
    colaborador_id uuid NOT NULL,
    fecha_inicio timestamp with time zone NOT NULL,
    fecha_fin timestamp with time zone NOT NULL,
    modalidad public.modalidad_atencion_enum NOT NULL,
    estado character varying(20) DEFAULT 'PROGRAMADA'::character varying NOT NULL,
    enlace_reunion text,
    ubicacion text,
    motivo_cancelacion text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_cita_estado CHECK (((estado)::text = ANY ((ARRAY['PROGRAMADA'::character varying, 'CONFIRMADA'::character varying, 'COMPLETADA'::character varying, 'CANCELADA'::character varying])::text[]))),
    CONSTRAINT ck_cita_fechas CHECK ((fecha_fin > fecha_inicio))
);


--
-- Name: cluster_concepto_financiero; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cluster_concepto_financiero (
    cluster_concepto_id uuid DEFAULT gen_random_uuid() NOT NULL,
    cluster_id uuid NOT NULL,
    concepto_financiero_id uuid NOT NULL,
    obligatorio boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: cluster_indicador; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cluster_indicador (
    cluster_indicador_id uuid DEFAULT gen_random_uuid() NOT NULL,
    cluster_id uuid NOT NULL,
    indicador_id uuid NOT NULL,
    es_principal boolean DEFAULT false NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: cluster_industria; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cluster_industria (
    cluster_id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(50) NOT NULL,
    nombre character varying(120) NOT NULL,
    descripcion text,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: colaborador; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.colaborador (
    colaborador_id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    postulacion_id uuid NOT NULL,
    area_especializacion character varying(120) NOT NULL,
    profesion character varying(120) NOT NULL,
    trabajo_actual character varying(180),
    cv_url text NOT NULL,
    numero_licencia character varying(100),
    entidad_emisora character varying(180),
    archivo_credencial_url text,
    descripcion_profesional text NOT NULL,
    modalidad_atencion public.modalidad_atencion_enum NOT NULL,
    pais_atencion character varying(80),
    ciudad_atencion character varying(100),
    zona_horaria character varying(50) DEFAULT 'America/Guayaquil'::character varying NOT NULL,
    tarifa_referencial numeric(18,2),
    anios_experiencia integer,
    cv_visible boolean DEFAULT false NOT NULL,
    foto_perfil_url text,
    estado_disponibilidad character varying(20) DEFAULT 'DISPONIBLE'::character varying NOT NULL,
    visible_marketplace boolean DEFAULT true NOT NULL,
    estado character varying(20) DEFAULT 'ACTIVO'::character varying NOT NULL,
    approved_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_colaborador_disponibilidad CHECK (((estado_disponibilidad)::text = ANY ((ARRAY['DISPONIBLE'::character varying, 'NO_DISPONIBLE'::character varying])::text[]))),
    CONSTRAINT ck_colaborador_estado CHECK (((estado)::text = ANY ((ARRAY['ACTIVO'::character varying, 'SUSPENDIDO'::character varying, 'INACTIVO'::character varying])::text[]))),
    CONSTRAINT ck_colaborador_experiencia CHECK (((anios_experiencia IS NULL) OR (anios_experiencia >= 0))),
    CONSTRAINT ck_colaborador_tarifa CHECK (((tarifa_referencial IS NULL) OR (tarifa_referencial >= (0)::numeric)))
);


--
-- Name: colaborador_especialidad; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.colaborador_especialidad (
    colaborador_especialidad_id uuid DEFAULT gen_random_uuid() NOT NULL,
    colaborador_id uuid NOT NULL,
    especialidad_id uuid NOT NULL,
    es_principal boolean DEFAULT false NOT NULL,
    anios_experiencia integer,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_colab_esp_experiencia CHECK (((anios_experiencia IS NULL) OR (anios_experiencia >= 0)))
);


--
-- Name: concepto_financiero; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.concepto_financiero (
    concepto_financiero_id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(40) NOT NULL,
    nombre character varying(160) NOT NULL,
    bloque public.bloque_financiero_enum NOT NULL,
    descripcion text,
    tipo_dato public.tipo_dato_financiero_enum NOT NULL,
    unidad character varying(30),
    es_universal boolean DEFAULT false NOT NULL,
    obligatorio boolean DEFAULT false NOT NULL,
    regla_validacion jsonb DEFAULT '{}'::jsonb NOT NULL,
    orden_visualizacion integer DEFAULT 0 NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid
);


--
-- Name: detalle_diagnostico; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.detalle_diagnostico (
    detalle_diagnostico_id uuid DEFAULT gen_random_uuid() NOT NULL,
    diagnostico_id uuid NOT NULL,
    tipo public.tipo_detalle_diagnostico_enum NOT NULL,
    titulo character varying(180) NOT NULL,
    descripcion text NOT NULL,
    nivel_riesgo public.nivel_riesgo_enum,
    prioridad public.prioridad_enum NOT NULL,
    requiere_profesional boolean DEFAULT false NOT NULL,
    especialidad_recomendada character varying(120),
    resultado_indicador_id uuid,
    obligacion_empresa_id uuid,
    simulacion_id uuid,
    estado character varying(20) DEFAULT 'PENDIENTE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_detalle_diagnostico_estado CHECK (((estado)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'ATENDIDO'::character varying, 'DESCARTADO'::character varying, 'RESUELTO'::character varying])::text[]))),
    CONSTRAINT ck_detalle_diagnostico_origen CHECK ((num_nonnulls(resultado_indicador_id, obligacion_empresa_id, simulacion_id) <= 1))
);


--
-- Name: diagnostico_empresarial; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.diagnostico_empresarial (
    diagnostico_id uuid DEFAULT gen_random_uuid() NOT NULL,
    registro_financiero_id uuid NOT NULL,
    estado_general public.estado_salud_enum NOT NULL,
    puntaje_salud numeric(5,2),
    regla_evaluacion character varying(80) NOT NULL,
    version_regla character varying(30) DEFAULT '1.0'::character varying NOT NULL,
    resumen text,
    porcentaje_datos_evaluados numeric(5,2) DEFAULT 100 NOT NULL,
    generated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_diagnostico_datos CHECK (((porcentaje_datos_evaluados >= (0)::numeric) AND (porcentaje_datos_evaluados <= (100)::numeric))),
    CONSTRAINT ck_diagnostico_puntaje CHECK (((puntaje_salud IS NULL) OR ((puntaje_salud >= (0)::numeric) AND (puntaje_salud <= (100)::numeric))))
);


--
-- Name: documento_legal; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.documento_legal (
    documento_legal_id uuid DEFAULT gen_random_uuid() NOT NULL,
    tipo character varying(50) NOT NULL,
    titulo character varying(180) NOT NULL,
    version character varying(30) DEFAULT '1.0'::character varying NOT NULL,
    contenido text,
    url_documento text,
    fecha_publicacion date,
    vigente_desde date,
    vigente_hasta date,
    estado character varying(20) DEFAULT 'BORRADOR'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid,
    CONSTRAINT ck_documento_legal_contenido CHECK (((contenido IS NOT NULL) OR (url_documento IS NOT NULL))),
    CONSTRAINT ck_documento_legal_estado CHECK (((estado)::text = ANY ((ARRAY['BORRADOR'::character varying, 'PUBLICADO'::character varying, 'ARCHIVADO'::character varying])::text[]))),
    CONSTRAINT ck_documento_legal_vigencia CHECK (((vigente_hasta IS NULL) OR (vigente_desde IS NULL) OR (vigente_hasta >= vigente_desde)))
);


--
-- Name: empresa; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.empresa (
    empresa_id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    actividad_economica_id uuid NOT NULL,
    cluster_id uuid NOT NULL,
    estructura_societaria_id uuid NOT NULL,
    tipo_contribuyente_id uuid NOT NULL,
    ruc character varying(13) NOT NULL,
    razon_social character varying(180) NOT NULL,
    nombre_comercial character varying(180),
    correo_empresarial character varying(254),
    telefono_empresarial character varying(30),
    direccion text,
    ciudad character varying(100),
    provincia character varying(100),
    sitio_web text,
    fecha_constitucion date,
    giro_negocio text,
    tamano_empresa public.tamano_empresa_enum NOT NULL,
    etapa_negocio public.etapa_negocio_enum NOT NULL,
    numero_empleados integer,
    lleva_contabilidad boolean,
    declara_impuestos boolean,
    objetivo_principal text,
    meta_financiera text,
    estado character varying(20) DEFAULT 'ACTIVA'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_empresa_empleados CHECK (((numero_empleados IS NULL) OR (numero_empleados >= 0))),
    CONSTRAINT ck_empresa_estado CHECK (((estado)::text = ANY ((ARRAY['ACTIVA'::character varying, 'INCOMPLETA'::character varying, 'SUSPENDIDA'::character varying, 'INACTIVA'::character varying])::text[]))),
    CONSTRAINT ck_empresa_ruc CHECK (((ruc)::text ~ '^[0-9]{13}$'::text))
);


--
-- Name: entrada_simulacion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.entrada_simulacion (
    entrada_simulacion_id uuid DEFAULT gen_random_uuid() NOT NULL,
    simulacion_id uuid NOT NULL,
    variable_escenario_id uuid NOT NULL,
    valor_numerico numeric(18,4),
    valor_texto text,
    valor_fecha date,
    valor_booleano boolean,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_entrada_un_valor CHECK ((num_nonnulls(valor_numerico, valor_texto, valor_fecha, valor_booleano) = 1))
);


--
-- Name: escenario_simulacion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.escenario_simulacion (
    escenario_id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(50) NOT NULL,
    nombre character varying(180) NOT NULL,
    categoria public.categoria_escenario_enum NOT NULL,
    descripcion text,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid
);


--
-- Name: especialidad_profesional; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.especialidad_profesional (
    especialidad_id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(60) NOT NULL,
    nombre character varying(140) NOT NULL,
    categoria character varying(80),
    descripcion text,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid
);


--
-- Name: estructura_societaria; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.estructura_societaria (
    estructura_societaria_id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(50) NOT NULL,
    nombre character varying(120) NOT NULL,
    descripcion text,
    tipo_persona public.tipo_persona_enum NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: horario_disponibilidad; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.horario_disponibilidad (
    horario_id uuid DEFAULT gen_random_uuid() NOT NULL,
    colaborador_id uuid NOT NULL,
    dia_semana smallint NOT NULL,
    hora_inicio time without time zone NOT NULL,
    hora_fin time without time zone NOT NULL,
    modalidad public.modalidad_atencion_enum,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_horario_dia CHECK (((dia_semana >= 1) AND (dia_semana <= 7))),
    CONSTRAINT ck_horario_horas CHECK ((hora_fin > hora_inicio))
);


--
-- Name: incidencia; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.incidencia (
    incidencia_id uuid DEFAULT gen_random_uuid() NOT NULL,
    log_id uuid,
    codigo character varying(50) NOT NULL,
    codigo_error character varying(80),
    titulo character varying(180) NOT NULL,
    descripcion text NOT NULL,
    modulo character varying(80) NOT NULL,
    estado character varying(20) DEFAULT 'ABIERTA'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    resolved_at timestamp with time zone,
    CONSTRAINT ck_incidencia_estado CHECK (((estado)::text = ANY ((ARRAY['ABIERTA'::character varying, 'REVISADA'::character varying, 'RESUELTA'::character varying])::text[]))),
    CONSTRAINT ck_incidencia_resolucion CHECK ((((estado)::text = 'RESUELTA'::text) = (resolved_at IS NOT NULL)))
);


--
-- Name: indicador; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.indicador (
    indicador_id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(40) NOT NULL,
    factor public.factor_indicador_enum NOT NULL,
    nombre character varying(180) NOT NULL,
    descripcion text,
    formula text NOT NULL,
    formula_validada boolean DEFAULT false NOT NULL,
    interpretacion text,
    unidad character varying(30),
    fuente text,
    fase character varying(20) DEFAULT 'MVP'::character varying NOT NULL,
    version_formula character varying(30) DEFAULT '1.0'::character varying NOT NULL,
    peso_salud_financiera numeric(6,3),
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid,
    CONSTRAINT ck_indicador_formula_basica CHECK ((formula !~ '[;]|--|/\*|\*/'::text)),
    CONSTRAINT ck_indicador_peso CHECK (((peso_salud_financiera IS NULL) OR ((peso_salud_financiera >= (0)::numeric) AND (peso_salud_financiera <= (1)::numeric))))
);


--
-- Name: log_sistema; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.log_sistema (
    log_id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid,
    correo_usuario character varying(254),
    direccion_ip inet,
    accion character varying(100) NOT NULL,
    modulo character varying(80) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: magnitud_derivada; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.magnitud_derivada (
    magnitud_derivada_id uuid DEFAULT gen_random_uuid() NOT NULL,
    cluster_id uuid,
    codigo character varying(40) NOT NULL,
    nombre character varying(160) NOT NULL,
    expresion text NOT NULL,
    version character varying(30) DEFAULT '1.0'::character varying NOT NULL,
    formula_validada boolean DEFAULT false NOT NULL,
    descripcion text,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid,
    CONSTRAINT ck_magnitud_formula_basica CHECK ((expresion !~ '[;]|--|/\*|\*/'::text))
);


--
-- Name: metodo_pago; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.metodo_pago (
    metodo_pago_id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    proveedor character varying(50) NOT NULL,
    token_proveedor text NOT NULL,
    tipo character varying(30) NOT NULL,
    marca character varying(30),
    ultimos_cuatro character(4),
    mes_expiracion smallint,
    anio_expiracion smallint,
    es_predeterminado boolean DEFAULT false NOT NULL,
    estado character varying(20) DEFAULT 'ACTIVO'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_metodo_mes CHECK (((mes_expiracion IS NULL) OR ((mes_expiracion >= 1) AND (mes_expiracion <= 12)))),
    CONSTRAINT ck_metodo_ultimos4 CHECK (((ultimos_cuatro IS NULL) OR (ultimos_cuatro ~ '^[0-9]{4}$'::text)))
);


--
-- Name: modulo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.modulo (
    modulo_id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(60) NOT NULL,
    nombre character varying(120) NOT NULL,
    descripcion text,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid
);


--
-- Name: norma_legal; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.norma_legal (
    norma_legal_id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombre character varying(200) NOT NULL,
    tipo character varying(60) NOT NULL,
    institucion character varying(160) NOT NULL,
    numero character varying(80),
    url_fuente text,
    fecha_publicacion date,
    fecha_vigencia date,
    estado character varying(20) DEFAULT 'VIGENTE'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid
);


--
-- Name: notificacion_colaborador; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notificacion_colaborador (
    notificacion_colaborador_id uuid DEFAULT gen_random_uuid() NOT NULL,
    colaborador_id uuid NOT NULL,
    tipo character varying(40) NOT NULL,
    titulo character varying(180) NOT NULL,
    mensaje text NOT NULL,
    prioridad character varying(20) DEFAULT 'NORMAL'::character varying NOT NULL,
    canal character varying(30) DEFAULT 'INTERNO'::character varying NOT NULL,
    estado_envio character varying(30) DEFAULT 'PENDIENTE'::character varying NOT NULL,
    leida boolean DEFAULT false NOT NULL,
    enlace_destino text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    sent_at timestamp with time zone,
    read_at timestamp with time zone,
    CONSTRAINT ck_notif_colab_canal CHECK (((canal)::text = ANY ((ARRAY['INTERNO'::character varying, 'CORREO'::character varying])::text[]))),
    CONSTRAINT ck_notif_colab_prioridad CHECK (((prioridad)::text = ANY ((ARRAY['BAJA'::character varying, 'NORMAL'::character varying, 'ALTA'::character varying, 'URGENTE'::character varying])::text[])))
);


--
-- Name: notificacion_empresa; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.notificacion_empresa (
    notificacion_empresa_id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    tipo character varying(40) NOT NULL,
    titulo character varying(180) NOT NULL,
    mensaje text NOT NULL,
    prioridad character varying(20) DEFAULT 'NORMAL'::character varying NOT NULL,
    canal character varying(30) DEFAULT 'INTERNO'::character varying NOT NULL,
    estado_envio character varying(30) DEFAULT 'PENDIENTE'::character varying NOT NULL,
    leida boolean DEFAULT false NOT NULL,
    enlace_destino text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    sent_at timestamp with time zone,
    read_at timestamp with time zone,
    CONSTRAINT ck_notif_empresa_canal CHECK (((canal)::text = ANY ((ARRAY['INTERNO'::character varying, 'CORREO'::character varying])::text[]))),
    CONSTRAINT ck_notif_empresa_prioridad CHECK (((prioridad)::text = ANY ((ARRAY['BAJA'::character varying, 'NORMAL'::character varying, 'ALTA'::character varying, 'URGENTE'::character varying])::text[])))
);


--
-- Name: obligacion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.obligacion (
    obligacion_id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(50) NOT NULL,
    nombre character varying(180) NOT NULL,
    descripcion text,
    categoria public.categoria_obligacion_enum NOT NULL,
    institucion character varying(160),
    periodicidad public.periodicidad_obligacion_enum NOT NULL,
    usa_noveno_digito boolean DEFAULT false NOT NULL,
    permite_monto_estimado boolean DEFAULT false NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid
);


--
-- Name: obligacion_empresa; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.obligacion_empresa (
    obligacion_empresa_id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    obligacion_id uuid NOT NULL,
    regla_obligacion_id uuid,
    periodo date NOT NULL,
    fecha_limite date NOT NULL,
    base_calculo numeric(18,2),
    monto_estimado numeric(18,2),
    estado character varying(20) DEFAULT 'PENDIENTE'::character varying NOT NULL,
    recordatorio_activo boolean DEFAULT true NOT NULL,
    recordatorio_at timestamp with time zone,
    antelacion_dias integer,
    fecha_cumplimiento timestamp with time zone,
    notas text,
    generated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_obligacion_antelacion CHECK (((antelacion_dias IS NULL) OR (antelacion_dias >= 0))),
    CONSTRAINT ck_obligacion_estado CHECK (((estado)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'PROXIMA'::character varying, 'VENCIDA'::character varying, 'CUMPLIDA'::character varying, 'NO_APLICA'::character varying])::text[]))),
    CONSTRAINT ck_obligacion_montos CHECK ((((base_calculo IS NULL) OR (base_calculo >= (0)::numeric)) AND ((monto_estimado IS NULL) OR (monto_estimado >= (0)::numeric))))
);


--
-- Name: pago; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pago (
    pago_id uuid DEFAULT gen_random_uuid() NOT NULL,
    suscripcion_id uuid,
    solicitud_contacto_id uuid,
    tipo_pago public.tipo_pago_enum NOT NULL,
    monto numeric(18,2) NOT NULL,
    moneda character(3) DEFAULT 'USD'::bpchar NOT NULL,
    proveedor character varying(50) NOT NULL,
    referencia_transaccion character varying(150) NOT NULL,
    estado character varying(20) DEFAULT 'PENDIENTE'::character varying NOT NULL,
    fecha_intento timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    fecha_confirmacion timestamp with time zone,
    numero_factura character varying(80),
    mensaje_proveedor text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_pago_estado CHECK (((estado)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'APROBADO'::character varying, 'RECHAZADO'::character varying, 'REEMBOLSADO'::character varying])::text[]))),
    CONSTRAINT ck_pago_moneda CHECK ((moneda = 'USD'::bpchar)),
    CONSTRAINT ck_pago_monto CHECK ((monto >= (0)::numeric)),
    CONSTRAINT ck_pago_origen CHECK ((num_nonnulls(suscripcion_id, solicitud_contacto_id) = 1)),
    CONSTRAINT ck_pago_tipo_origen CHECK ((((suscripcion_id IS NOT NULL) AND (tipo_pago = 'SUSCRIPCION'::public.tipo_pago_enum)) OR ((solicitud_contacto_id IS NOT NULL) AND (tipo_pago = 'CONTACTO_PROFESIONAL'::public.tipo_pago_enum))))
);


--
-- Name: parametro_normativo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.parametro_normativo (
    parametro_normativo_id uuid DEFAULT gen_random_uuid() NOT NULL,
    norma_legal_id uuid,
    codigo character varying(60) NOT NULL,
    nombre character varying(180) NOT NULL,
    categoria public.categoria_parametro_normativo_enum NOT NULL,
    descripcion text,
    tipo_valor character varying(30) NOT NULL,
    valor jsonb NOT NULL,
    unidad character varying(30),
    fuente text,
    vigente_desde date,
    vigente_hasta date,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid,
    CONSTRAINT ck_parametro_tipo CHECK (((tipo_valor)::text = ANY ((ARRAY['NUMERO'::character varying, 'PORCENTAJE'::character varying, 'MONTO'::character varying, 'TEXTO'::character varying, 'TABLA'::character varying])::text[]))),
    CONSTRAINT ck_parametro_vigencia CHECK (((vigente_hasta IS NULL) OR (vigente_desde IS NULL) OR (vigente_hasta >= vigente_desde)))
);


--
-- Name: permiso; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.permiso (
    permiso_id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(100) NOT NULL,
    nombre character varying(120) NOT NULL,
    descripcion text,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: plan; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plan (
    plan_id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(50) NOT NULL,
    nombre character varying(120) NOT NULL,
    descripcion text,
    precio_mensual numeric(18,2) NOT NULL,
    moneda character(3) DEFAULT 'USD'::bpchar NOT NULL,
    dias_prueba integer DEFAULT 0 NOT NULL,
    nivel_soporte character varying(40),
    renovacion_automatica_default boolean DEFAULT true NOT NULL,
    orden_visualizacion integer DEFAULT 0 NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid,
    CONSTRAINT ck_plan_moneda CHECK ((moneda = 'USD'::bpchar)),
    CONSTRAINT ck_plan_precio CHECK ((precio_mensual >= (0)::numeric)),
    CONSTRAINT ck_plan_prueba CHECK ((dias_prueba >= 0))
);


--
-- Name: plan_limite; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plan_limite (
    plan_limite_id uuid DEFAULT gen_random_uuid() NOT NULL,
    plan_id uuid NOT NULL,
    tipo_limite character varying(50) NOT NULL,
    valor_limite integer NOT NULL,
    descripcion text,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid,
    CONSTRAINT ck_plan_limite_tipo CHECK (((tipo_limite)::text = ANY ((ARRAY['EMPRESAS'::character varying, 'SIMULACIONES_MENSUALES'::character varying, 'CONTACTOS_MENSUALES'::character varying, 'INFORMES_MENSUALES'::character varying])::text[]))),
    CONSTRAINT ck_plan_limite_valor CHECK ((valor_limite >= 0))
);


--
-- Name: plan_modulo; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.plan_modulo (
    plan_modulo_id uuid DEFAULT gen_random_uuid() NOT NULL,
    plan_id uuid NOT NULL,
    modulo_id uuid NOT NULL,
    habilitado boolean DEFAULT true NOT NULL,
    nivel_acceso character varying(30),
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: postulacion_profesional; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.postulacion_profesional (
    postulacion_id uuid DEFAULT gen_random_uuid() NOT NULL,
    nombres character varying(100) NOT NULL,
    apellidos character varying(100) NOT NULL,
    correo character varying(254) NOT NULL,
    telefono character varying(30) NOT NULL,
    pais character varying(80),
    ciudad character varying(100),
    area_especializacion character varying(120) NOT NULL,
    especialidad_principal character varying(120),
    trabajo_actual character varying(180),
    cv_url text NOT NULL,
    numero_licencia character varying(100),
    entidad_emisora character varying(180),
    archivo_credencial_url text,
    como_llego_safe character varying(120),
    codigo_invitacion character varying(80),
    descripcion_profesional text NOT NULL,
    modalidad_atencion public.modalidad_atencion_enum NOT NULL,
    tarifa_referencial numeric(18,2),
    dias_disponibles smallint[] DEFAULT ARRAY[]::smallint[] NOT NULL,
    hora_inicio_referencial time without time zone,
    hora_fin_referencial time without time zone,
    acepta_validacion boolean DEFAULT false NOT NULL,
    acepta_terminos boolean DEFAULT false NOT NULL,
    estado character varying(20) DEFAULT 'PENDIENTE'::character varying NOT NULL,
    motivo_rechazo text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    reviewed_at timestamp with time zone,
    CONSTRAINT ck_postulacion_estado CHECK (((estado)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'EN_REVISION'::character varying, 'APROBADA'::character varying, 'RECHAZADA'::character varying])::text[]))),
    CONSTRAINT ck_postulacion_horario CHECK (((hora_fin_referencial IS NULL) OR (hora_inicio_referencial IS NULL) OR (hora_fin_referencial > hora_inicio_referencial))),
    CONSTRAINT ck_postulacion_tarifa CHECK (((tarifa_referencial IS NULL) OR (tarifa_referencial >= (0)::numeric)))
);


--
-- Name: preferencia_usuario; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.preferencia_usuario (
    preferencia_id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    notificaciones_internas boolean DEFAULT true NOT NULL,
    notificaciones_correo boolean DEFAULT true NOT NULL,
    recordatorios_tributarios boolean DEFAULT true NOT NULL,
    notificaciones_contacto boolean DEFAULT true NOT NULL,
    notificaciones_suscripcion boolean DEFAULT true NOT NULL,
    frecuencia_resumen public.frecuencia_resumen_enum DEFAULT 'SEMANAL'::public.frecuencia_resumen_enum NOT NULL,
    modo_guiado boolean DEFAULT true NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: registro_financiero; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.registro_financiero (
    registro_financiero_id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    cluster_id_snapshot uuid NOT NULL,
    tamano_empresa_snapshot public.tamano_empresa_enum NOT NULL,
    etapa_negocio_snapshot public.etapa_negocio_enum NOT NULL,
    periodo date NOT NULL,
    version integer,
    estado character varying(20) DEFAULT 'BORRADOR'::character varying NOT NULL,
    moneda character(3) DEFAULT 'USD'::bpchar NOT NULL,
    efectivo_equivalentes numeric(18,2) DEFAULT 0 NOT NULL,
    cuentas_por_cobrar numeric(18,2) DEFAULT 0 NOT NULL,
    inventarios numeric(18,2) DEFAULT 0 NOT NULL,
    otros_activos_corrientes numeric(18,2) DEFAULT 0 NOT NULL,
    activo_fijo_neto numeric(18,2) DEFAULT 0 NOT NULL,
    otros_activos_no_corrientes numeric(18,2) DEFAULT 0 NOT NULL,
    cuentas_por_pagar numeric(18,2) DEFAULT 0 NOT NULL,
    deuda_corto_plazo numeric(18,2) DEFAULT 0 NOT NULL,
    otros_pasivos_corrientes numeric(18,2) DEFAULT 0 NOT NULL,
    deuda_largo_plazo numeric(18,2) DEFAULT 0 NOT NULL,
    otros_pasivos_no_corrientes numeric(18,2) DEFAULT 0 NOT NULL,
    capital_social numeric(18,2) DEFAULT 0 NOT NULL,
    resultados_acumulados numeric(18,2) DEFAULT 0 NOT NULL,
    ingresos_operacionales numeric(18,2) DEFAULT 0 NOT NULL,
    costo_ventas numeric(18,2) DEFAULT 0 NOT NULL,
    gastos_administracion numeric(18,2) DEFAULT 0 NOT NULL,
    gastos_ventas numeric(18,2) DEFAULT 0 NOT NULL,
    otros_gastos_operacionales numeric(18,2) DEFAULT 0 NOT NULL,
    gastos_financieros numeric(18,2) DEFAULT 0 NOT NULL,
    otros_ingresos numeric(18,2) DEFAULT 0 NOT NULL,
    impuesto_renta numeric(18,2) DEFAULT 0 NOT NULL,
    utilidad_neta numeric(18,2) NOT NULL,
    compras_periodo numeric(18,2) DEFAULT 0 NOT NULL,
    flujo_operacion numeric(18,2),
    flujo_inversion numeric(18,2),
    flujo_financiamiento numeric(18,2),
    descuadre_balance numeric(18,2) DEFAULT 0 NOT NULL,
    balance_cuadrado boolean DEFAULT false NOT NULL,
    observaciones text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid,
    CONSTRAINT ck_registro_financiero_estado CHECK (((estado)::text = ANY ((ARRAY['BORRADOR'::character varying, 'VIGENTE'::character varying, 'REEMPLAZADO'::character varying])::text[]))),
    CONSTRAINT ck_registro_financiero_moneda CHECK ((moneda = 'USD'::bpchar)),
    CONSTRAINT ck_registro_financiero_no_negativos CHECK (((efectivo_equivalentes >= (0)::numeric) AND (cuentas_por_cobrar >= (0)::numeric) AND (inventarios >= (0)::numeric) AND (otros_activos_corrientes >= (0)::numeric) AND (activo_fijo_neto >= (0)::numeric) AND (otros_activos_no_corrientes >= (0)::numeric) AND (cuentas_por_pagar >= (0)::numeric) AND (deuda_corto_plazo >= (0)::numeric) AND (otros_pasivos_corrientes >= (0)::numeric) AND (deuda_largo_plazo >= (0)::numeric) AND (otros_pasivos_no_corrientes >= (0)::numeric) AND (capital_social >= (0)::numeric) AND (ingresos_operacionales >= (0)::numeric) AND (costo_ventas >= (0)::numeric) AND (gastos_administracion >= (0)::numeric) AND (gastos_ventas >= (0)::numeric) AND (otros_gastos_operacionales >= (0)::numeric) AND (gastos_financieros >= (0)::numeric) AND (compras_periodo >= (0)::numeric))),
    CONSTRAINT ck_registro_financiero_periodo CHECK ((periodo = (date_trunc('month'::text, (periodo)::timestamp with time zone))::date)),
    CONSTRAINT ck_registro_financiero_version CHECK (((version IS NULL) OR (version > 0)))
);


--
-- Name: regla_obligacion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.regla_obligacion (
    regla_obligacion_id uuid DEFAULT gen_random_uuid() NOT NULL,
    obligacion_id uuid NOT NULL,
    norma_legal_id uuid,
    nombre character varying(180) NOT NULL,
    descripcion text,
    tipo_contribuyente_id uuid,
    estructura_societaria_id uuid,
    actividad_economica_id uuid,
    cluster_id uuid,
    tamano_empresa public.tamano_empresa_enum,
    requiere_contabilidad boolean,
    requiere_declaracion_impuestos boolean,
    noveno_digito_desde smallint,
    noveno_digito_hasta smallint,
    formula_fecha text,
    formula_fecha_validada boolean DEFAULT false NOT NULL,
    formula_monto text,
    formula_monto_validada boolean DEFAULT false NOT NULL,
    prioridad integer DEFAULT 0 NOT NULL,
    vigente_desde date,
    vigente_hasta date,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    created_by uuid,
    updated_by uuid,
    CONSTRAINT ck_regla_digitos CHECK ((((noveno_digito_desde IS NULL) AND (noveno_digito_hasta IS NULL)) OR (((noveno_digito_desde >= 0) AND (noveno_digito_desde <= 9)) AND ((noveno_digito_hasta >= 0) AND (noveno_digito_hasta <= 9)) AND (noveno_digito_desde <= noveno_digito_hasta)))),
    CONSTRAINT ck_regla_vigencia CHECK (((vigente_hasta IS NULL) OR (vigente_desde IS NULL) OR (vigente_hasta >= vigente_desde)))
);


--
-- Name: resena_colaborador; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resena_colaborador (
    resena_id uuid DEFAULT gen_random_uuid() NOT NULL,
    solicitud_contacto_id uuid NOT NULL,
    calificacion smallint NOT NULL,
    comentario text,
    estado character varying(20) DEFAULT 'PUBLICADA'::character varying NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_resena_calificacion CHECK (((calificacion >= 1) AND (calificacion <= 5))),
    CONSTRAINT ck_resena_estado CHECK (((estado)::text = ANY ((ARRAY['PUBLICADA'::character varying, 'OCULTA'::character varying])::text[])))
);


--
-- Name: resultado_escenario; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resultado_escenario (
    resultado_escenario_id uuid DEFAULT gen_random_uuid() NOT NULL,
    escenario_id uuid NOT NULL,
    codigo character varying(60) NOT NULL,
    nombre character varying(180) NOT NULL,
    descripcion text,
    formula text NOT NULL,
    formula_validada boolean DEFAULT false NOT NULL,
    tipo_resultado public.tipo_resultado_escenario_enum NOT NULL,
    unidad character varying(30),
    orden_visualizacion integer DEFAULT 0 NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: resultado_indicador; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resultado_indicador (
    resultado_indicador_id uuid DEFAULT gen_random_uuid() NOT NULL,
    registro_financiero_id uuid NOT NULL,
    indicador_id uuid NOT NULL,
    benchmark_id uuid,
    valor numeric(18,6) NOT NULL,
    percentil_sectorial numeric(6,3),
    semaforo public.semaforo_enum,
    desviacion_temporal numeric(18,6),
    interpretacion text,
    version_formula character varying(30) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_resultado_percentil CHECK (((percentil_sectorial IS NULL) OR ((percentil_sectorial >= (0)::numeric) AND (percentil_sectorial <= (100)::numeric))))
);


--
-- Name: resultado_simulacion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.resultado_simulacion (
    resultado_simulacion_id uuid DEFAULT gen_random_uuid() NOT NULL,
    simulacion_id uuid NOT NULL,
    resultado_escenario_id uuid NOT NULL,
    valor_numerico numeric(18,4),
    valor_texto text,
    nivel_riesgo public.nivel_riesgo_enum,
    explicacion text,
    recomendacion text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_resultado_simulacion_valor CHECK ((num_nonnulls(valor_numerico, valor_texto) = 1))
);


--
-- Name: rol; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rol (
    rol_id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(50) NOT NULL,
    nombre character varying(100) NOT NULL,
    descripcion text,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: rol_permiso; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.rol_permiso (
    rol_permiso_id uuid DEFAULT gen_random_uuid() NOT NULL,
    rol_id uuid NOT NULL,
    permiso_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: servicio_profesional; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.servicio_profesional (
    servicio_id uuid DEFAULT gen_random_uuid() NOT NULL,
    colaborador_id uuid NOT NULL,
    nombre character varying(160) NOT NULL,
    descripcion text,
    duracion_estimada_minutos integer,
    tarifa_referencial numeric(18,2) NOT NULL,
    moneda character(3) DEFAULT 'USD'::bpchar NOT NULL,
    modalidad public.modalidad_atencion_enum NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_servicio_duracion CHECK (((duracion_estimada_minutos IS NULL) OR (duracion_estimada_minutos > 0))),
    CONSTRAINT ck_servicio_moneda CHECK ((moneda = 'USD'::bpchar)),
    CONSTRAINT ck_servicio_tarifa CHECK ((tarifa_referencial >= (0)::numeric))
);


--
-- Name: sesion_usuario; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sesion_usuario (
    sesion_id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    token_hash character varying(255) NOT NULL,
    direccion_ip inet,
    user_agent text,
    recordarme boolean DEFAULT false NOT NULL,
    fecha_inicio timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    fecha_expiracion timestamp with time zone NOT NULL,
    fecha_cierre timestamp with time zone,
    revocada boolean DEFAULT false NOT NULL
);


--
-- Name: simulacion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.simulacion (
    simulacion_id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    escenario_id uuid NOT NULL,
    created_by uuid,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    completed_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: solicitud_contacto; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solicitud_contacto (
    solicitud_contacto_id uuid DEFAULT gen_random_uuid() NOT NULL,
    empresa_id uuid NOT NULL,
    colaborador_id uuid NOT NULL,
    servicio_id uuid,
    metodo_pago_id uuid,
    fecha_preferida date,
    hora_preferida time without time zone,
    descripcion text NOT NULL,
    estado character varying(30) DEFAULT 'PENDIENTE_PAGO'::character varying NOT NULL,
    fecha_respuesta timestamp with time zone,
    motivo_rechazo text,
    contacto_liberado_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_solicitud_contacto_estado CHECK (((estado)::text = ANY ((ARRAY['PENDIENTE_PAGO'::character varying, 'PAGADA'::character varying, 'ENVIADA'::character varying, 'ACEPTADA'::character varying, 'RECHAZADA'::character varying, 'CONTACTO_LIBERADO'::character varying, 'FINALIZADA'::character varying])::text[])))
);


--
-- Name: suscripcion; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.suscripcion (
    suscripcion_id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    plan_id uuid NOT NULL,
    metodo_pago_id uuid,
    estado character varying(20) DEFAULT 'PENDIENTE'::character varying NOT NULL,
    fecha_inicio date DEFAULT CURRENT_DATE NOT NULL,
    fecha_fin date,
    proxima_renovacion date,
    renovacion_automatica boolean DEFAULT true NOT NULL,
    fecha_cancelacion timestamp with time zone,
    motivo_cancelacion text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_suscripcion_estado CHECK (((estado)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'PRUEBA'::character varying, 'ACTIVA'::character varying, 'SUSPENDIDA'::character varying, 'CANCELADA'::character varying, 'VENCIDA'::character varying])::text[]))),
    CONSTRAINT ck_suscripcion_fechas CHECK (((fecha_fin IS NULL) OR (fecha_fin >= fecha_inicio)))
);


--
-- Name: tipo_contribuyente; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.tipo_contribuyente (
    tipo_contribuyente_id uuid DEFAULT gen_random_uuid() NOT NULL,
    codigo character varying(50) NOT NULL,
    nombre character varying(120) NOT NULL,
    descripcion text,
    tipo_persona public.tipo_persona_enum NOT NULL,
    regimen_tributario character varying(50) NOT NULL,
    obligado_contabilidad boolean DEFAULT false NOT NULL,
    contribuyente_especial boolean DEFAULT false NOT NULL,
    agente_retencion boolean DEFAULT false NOT NULL,
    gran_contribuyente boolean DEFAULT false NOT NULL,
    declara_iva boolean DEFAULT true NOT NULL,
    periodicidad_iva public.periodicidad_declaracion_enum DEFAULT 'MENSUAL'::public.periodicidad_declaracion_enum NOT NULL,
    declara_renta boolean DEFAULT true NOT NULL,
    emite_factura boolean DEFAULT true NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL
);


--
-- Name: token_usuario; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.token_usuario (
    token_id uuid DEFAULT gen_random_uuid() NOT NULL,
    usuario_id uuid NOT NULL,
    tipo public.tipo_token_enum NOT NULL,
    token_hash character varying(255) NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    used_at timestamp with time zone,
    CONSTRAINT ck_token_fechas CHECK (((expires_at > created_at) AND ((used_at IS NULL) OR (used_at >= created_at))))
);


--
-- Name: usuario; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.usuario (
    usuario_id uuid DEFAULT gen_random_uuid() NOT NULL,
    rol_id uuid NOT NULL,
    nombres character varying(100) NOT NULL,
    apellidos character varying(100) NOT NULL,
    correo character varying(254) NOT NULL,
    telefono character varying(30),
    pais character varying(80),
    ciudad character varying(100),
    password_hash character varying(255) NOT NULL,
    correo_verificado boolean DEFAULT false NOT NULL,
    mfa_habilitado boolean DEFAULT false NOT NULL,
    estado character varying(20) DEFAULT 'ACTIVO'::character varying NOT NULL,
    ultimo_acceso timestamp with time zone,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    deleted_at timestamp with time zone,
    CONSTRAINT ck_usuario_estado CHECK (((estado)::text = ANY ((ARRAY['ACTIVO'::character varying, 'BLOQUEADO'::character varying, 'SUSPENDIDO'::character varying, 'INACTIVO'::character varying])::text[])))
);


--
-- Name: valor_financiero; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.valor_financiero (
    valor_financiero_id uuid DEFAULT gen_random_uuid() NOT NULL,
    registro_financiero_id uuid NOT NULL,
    concepto_financiero_id uuid NOT NULL,
    valor_numerico numeric(18,4),
    valor_texto text,
    moneda character(3) DEFAULT 'USD'::bpchar,
    validado boolean DEFAULT true NOT NULL,
    observacion text,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_valor_financiero_moneda CHECK (((moneda IS NULL) OR (moneda = 'USD'::bpchar))),
    CONSTRAINT ck_valor_financiero_un_valor CHECK ((num_nonnulls(valor_numerico, valor_texto) = 1))
);


--
-- Name: variable_escenario; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.variable_escenario (
    variable_escenario_id uuid DEFAULT gen_random_uuid() NOT NULL,
    escenario_id uuid NOT NULL,
    codigo character varying(50) NOT NULL,
    nombre character varying(180) NOT NULL,
    descripcion text,
    tipo_dato public.tipo_variable_escenario_enum NOT NULL,
    unidad character varying(30),
    valor_minimo numeric(18,4),
    valor_maximo numeric(18,4),
    obligatoria boolean DEFAULT true NOT NULL,
    orden_visualizacion integer DEFAULT 0 NOT NULL,
    activo boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT ck_variable_rango CHECK (((valor_maximo IS NULL) OR (valor_minimo IS NULL) OR (valor_maximo >= valor_minimo)))
);


--
-- Name: video_tutorial; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.video_tutorial (
    video_tutorial_id uuid DEFAULT gen_random_uuid() NOT NULL,
    modulo_id uuid,
    titulo character varying(180) NOT NULL,
    descripcion text,
    categoria character varying(80) NOT NULL,
    audiencia public.audiencia_tutorial_enum NOT NULL,
    url_video text NOT NULL,
    url_miniatura text,
    duracion_segundos integer,
    estado character varying(20) DEFAULT 'BORRADOR'::character varying NOT NULL,
    orden_visualizacion integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    updated_at timestamp with time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    published_at timestamp with time zone,
    created_by uuid,
    updated_by uuid,
    CONSTRAINT ck_video_duracion CHECK (((duracion_segundos IS NULL) OR (duracion_segundos >= 0))),
    CONSTRAINT ck_video_estado CHECK (((estado)::text = ANY ((ARRAY['BORRADOR'::character varying, 'PUBLICADO'::character varying, 'OCULTO'::character varying])::text[])))
);


--
-- Name: vw_calificacion_colaborador; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_calificacion_colaborador AS
 SELECT c.colaborador_id,
    count(r.resena_id) FILTER (WHERE ((r.estado)::text = 'PUBLICADA'::text)) AS cantidad_resenas,
    round(avg(r.calificacion) FILTER (WHERE ((r.estado)::text = 'PUBLICADA'::text)), 2) AS calificacion_promedio
   FROM ((public.colaborador c
     LEFT JOIN public.solicitud_contacto sc ON ((sc.colaborador_id = c.colaborador_id)))
     LEFT JOIN public.resena_colaborador r ON ((r.solicitud_contacto_id = sc.solicitud_contacto_id)))
  GROUP BY c.colaborador_id;


--
-- Name: vw_empresa_con_noveno_digito; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_empresa_con_noveno_digito AS
 SELECT empresa_id,
    usuario_id,
    actividad_economica_id,
    cluster_id,
    estructura_societaria_id,
    tipo_contribuyente_id,
    ruc,
    razon_social,
    nombre_comercial,
    correo_empresarial,
    telefono_empresarial,
    direccion,
    ciudad,
    provincia,
    sitio_web,
    fecha_constitucion,
    giro_negocio,
    tamano_empresa,
    etapa_negocio,
    numero_empleados,
    lleva_contabilidad,
    declara_impuestos,
    objetivo_principal,
    meta_financiera,
    estado,
    created_at,
    updated_at,
    (SUBSTRING(ruc FROM 9 FOR 1))::smallint AS noveno_digito_ruc
   FROM public.empresa e;


--
-- Name: vw_informe_mensual; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_informe_mensual AS
SELECT
    NULL::uuid AS registro_financiero_id,
    NULL::uuid AS empresa_id,
    NULL::date AS periodo,
    NULL::integer AS version,
    NULL::numeric(18,2) AS ingresos_operacionales,
    NULL::numeric(18,2) AS costo_ventas,
    NULL::numeric AS gastos_operacionales,
    NULL::numeric(18,2) AS utilidad_neta,
    NULL::numeric(5,2) AS puntaje_salud,
    NULL::public.estado_salud_enum AS estado_general,
    NULL::text AS resumen_diagnostico,
    NULL::jsonb AS indicadores;


--
-- Name: vw_suscripcion_activa; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_suscripcion_activa AS
 SELECT s.suscripcion_id,
    s.usuario_id,
    s.plan_id,
    p.codigo AS plan_codigo,
    p.nombre AS plan_nombre,
    s.estado,
    s.fecha_inicio,
    s.fecha_fin,
    s.proxima_renovacion,
    s.renovacion_automatica
   FROM (public.suscripcion s
     JOIN public.plan p ON ((p.plan_id = s.plan_id)))
  WHERE ((s.estado)::text = ANY ((ARRAY['PRUEBA'::character varying, 'ACTIVA'::character varying])::text[]));


--
-- Name: vw_ultimo_registro_financiero; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.vw_ultimo_registro_financiero AS
 SELECT DISTINCT ON (empresa_id) registro_financiero_id,
    empresa_id,
    cluster_id_snapshot,
    tamano_empresa_snapshot,
    etapa_negocio_snapshot,
    periodo,
    version,
    estado,
    moneda,
    efectivo_equivalentes,
    cuentas_por_cobrar,
    inventarios,
    otros_activos_corrientes,
    activo_fijo_neto,
    otros_activos_no_corrientes,
    cuentas_por_pagar,
    deuda_corto_plazo,
    otros_pasivos_corrientes,
    deuda_largo_plazo,
    otros_pasivos_no_corrientes,
    capital_social,
    resultados_acumulados,
    ingresos_operacionales,
    costo_ventas,
    gastos_administracion,
    gastos_ventas,
    otros_gastos_operacionales,
    gastos_financieros,
    otros_ingresos,
    impuesto_renta,
    utilidad_neta,
    compras_periodo,
    flujo_operacion,
    flujo_inversion,
    flujo_financiamiento,
    descuadre_balance,
    balance_cuadrado,
    observaciones,
    created_at,
    updated_at,
    created_by,
    updated_by
   FROM public.registro_financiero
  WHERE ((estado)::text = 'VIGENTE'::text)
  ORDER BY empresa_id, periodo DESC, version DESC;


--
-- Name: aceptacion_legal aceptacion_legal_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aceptacion_legal
    ADD CONSTRAINT aceptacion_legal_pkey PRIMARY KEY (aceptacion_legal_id);


--
-- Name: actividad_economica actividad_economica_codigo_ciiu_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actividad_economica
    ADD CONSTRAINT actividad_economica_codigo_ciiu_key UNIQUE (codigo_ciiu);


--
-- Name: actividad_economica actividad_economica_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actividad_economica
    ADD CONSTRAINT actividad_economica_pkey PRIMARY KEY (actividad_economica_id);


--
-- Name: auditoria_cambio auditoria_cambio_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria_cambio
    ADD CONSTRAINT auditoria_cambio_pkey PRIMARY KEY (auditoria_cambio_id);


--
-- Name: benchmark_indicador benchmark_indicador_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benchmark_indicador
    ADD CONSTRAINT benchmark_indicador_pkey PRIMARY KEY (benchmark_id);


--
-- Name: cita cita_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cita
    ADD CONSTRAINT cita_pkey PRIMARY KEY (cita_id);


--
-- Name: cita cita_solicitud_contacto_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cita
    ADD CONSTRAINT cita_solicitud_contacto_id_key UNIQUE (solicitud_contacto_id);


--
-- Name: cluster_concepto_financiero cluster_concepto_financiero_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cluster_concepto_financiero
    ADD CONSTRAINT cluster_concepto_financiero_pkey PRIMARY KEY (cluster_concepto_id);


--
-- Name: cluster_indicador cluster_indicador_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cluster_indicador
    ADD CONSTRAINT cluster_indicador_pkey PRIMARY KEY (cluster_indicador_id);


--
-- Name: cluster_industria cluster_industria_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cluster_industria
    ADD CONSTRAINT cluster_industria_codigo_key UNIQUE (codigo);


--
-- Name: cluster_industria cluster_industria_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cluster_industria
    ADD CONSTRAINT cluster_industria_pkey PRIMARY KEY (cluster_id);


--
-- Name: colaborador_especialidad colaborador_especialidad_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.colaborador_especialidad
    ADD CONSTRAINT colaborador_especialidad_pkey PRIMARY KEY (colaborador_especialidad_id);


--
-- Name: colaborador colaborador_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.colaborador
    ADD CONSTRAINT colaborador_pkey PRIMARY KEY (colaborador_id);


--
-- Name: colaborador colaborador_postulacion_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.colaborador
    ADD CONSTRAINT colaborador_postulacion_id_key UNIQUE (postulacion_id);


--
-- Name: colaborador colaborador_usuario_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.colaborador
    ADD CONSTRAINT colaborador_usuario_id_key UNIQUE (usuario_id);


--
-- Name: concepto_financiero concepto_financiero_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.concepto_financiero
    ADD CONSTRAINT concepto_financiero_codigo_key UNIQUE (codigo);


--
-- Name: concepto_financiero concepto_financiero_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.concepto_financiero
    ADD CONSTRAINT concepto_financiero_pkey PRIMARY KEY (concepto_financiero_id);


--
-- Name: detalle_diagnostico detalle_diagnostico_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.detalle_diagnostico
    ADD CONSTRAINT detalle_diagnostico_pkey PRIMARY KEY (detalle_diagnostico_id);


--
-- Name: diagnostico_empresarial diagnostico_empresarial_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.diagnostico_empresarial
    ADD CONSTRAINT diagnostico_empresarial_pkey PRIMARY KEY (diagnostico_id);


--
-- Name: documento_legal documento_legal_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documento_legal
    ADD CONSTRAINT documento_legal_pkey PRIMARY KEY (documento_legal_id);


--
-- Name: empresa empresa_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT empresa_pkey PRIMARY KEY (empresa_id);


--
-- Name: empresa empresa_ruc_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT empresa_ruc_key UNIQUE (ruc);


--
-- Name: entrada_simulacion entrada_simulacion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entrada_simulacion
    ADD CONSTRAINT entrada_simulacion_pkey PRIMARY KEY (entrada_simulacion_id);


--
-- Name: escenario_simulacion escenario_simulacion_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.escenario_simulacion
    ADD CONSTRAINT escenario_simulacion_codigo_key UNIQUE (codigo);


--
-- Name: escenario_simulacion escenario_simulacion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.escenario_simulacion
    ADD CONSTRAINT escenario_simulacion_pkey PRIMARY KEY (escenario_id);


--
-- Name: especialidad_profesional especialidad_profesional_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.especialidad_profesional
    ADD CONSTRAINT especialidad_profesional_codigo_key UNIQUE (codigo);


--
-- Name: especialidad_profesional especialidad_profesional_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.especialidad_profesional
    ADD CONSTRAINT especialidad_profesional_pkey PRIMARY KEY (especialidad_id);


--
-- Name: estructura_societaria estructura_societaria_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estructura_societaria
    ADD CONSTRAINT estructura_societaria_codigo_key UNIQUE (codigo);


--
-- Name: estructura_societaria estructura_societaria_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.estructura_societaria
    ADD CONSTRAINT estructura_societaria_pkey PRIMARY KEY (estructura_societaria_id);


--
-- Name: cita ex_cita_sin_solapamiento; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cita
    ADD CONSTRAINT ex_cita_sin_solapamiento EXCLUDE USING gist (colaborador_id WITH =, tstzrange(fecha_inicio, fecha_fin, '[)'::text) WITH &&) WHERE (((estado)::text <> 'CANCELADA'::text));


--
-- Name: horario_disponibilidad horario_disponibilidad_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.horario_disponibilidad
    ADD CONSTRAINT horario_disponibilidad_pkey PRIMARY KEY (horario_id);


--
-- Name: incidencia incidencia_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidencia
    ADD CONSTRAINT incidencia_codigo_key UNIQUE (codigo);


--
-- Name: incidencia incidencia_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidencia
    ADD CONSTRAINT incidencia_pkey PRIMARY KEY (incidencia_id);


--
-- Name: indicador indicador_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indicador
    ADD CONSTRAINT indicador_codigo_key UNIQUE (codigo);


--
-- Name: indicador indicador_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indicador
    ADD CONSTRAINT indicador_pkey PRIMARY KEY (indicador_id);


--
-- Name: log_sistema log_sistema_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.log_sistema
    ADD CONSTRAINT log_sistema_pkey PRIMARY KEY (log_id);


--
-- Name: magnitud_derivada magnitud_derivada_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.magnitud_derivada
    ADD CONSTRAINT magnitud_derivada_pkey PRIMARY KEY (magnitud_derivada_id);


--
-- Name: metodo_pago metodo_pago_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.metodo_pago
    ADD CONSTRAINT metodo_pago_pkey PRIMARY KEY (metodo_pago_id);


--
-- Name: modulo modulo_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.modulo
    ADD CONSTRAINT modulo_codigo_key UNIQUE (codigo);


--
-- Name: modulo modulo_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.modulo
    ADD CONSTRAINT modulo_pkey PRIMARY KEY (modulo_id);


--
-- Name: norma_legal norma_legal_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.norma_legal
    ADD CONSTRAINT norma_legal_pkey PRIMARY KEY (norma_legal_id);


--
-- Name: notificacion_colaborador notificacion_colaborador_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificacion_colaborador
    ADD CONSTRAINT notificacion_colaborador_pkey PRIMARY KEY (notificacion_colaborador_id);


--
-- Name: notificacion_empresa notificacion_empresa_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificacion_empresa
    ADD CONSTRAINT notificacion_empresa_pkey PRIMARY KEY (notificacion_empresa_id);


--
-- Name: obligacion obligacion_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.obligacion
    ADD CONSTRAINT obligacion_codigo_key UNIQUE (codigo);


--
-- Name: obligacion_empresa obligacion_empresa_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.obligacion_empresa
    ADD CONSTRAINT obligacion_empresa_pkey PRIMARY KEY (obligacion_empresa_id);


--
-- Name: obligacion obligacion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.obligacion
    ADD CONSTRAINT obligacion_pkey PRIMARY KEY (obligacion_id);


--
-- Name: pago pago_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pago
    ADD CONSTRAINT pago_pkey PRIMARY KEY (pago_id);


--
-- Name: pago pago_referencia_transaccion_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pago
    ADD CONSTRAINT pago_referencia_transaccion_key UNIQUE (referencia_transaccion);


--
-- Name: parametro_normativo parametro_normativo_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.parametro_normativo
    ADD CONSTRAINT parametro_normativo_codigo_key UNIQUE (codigo);


--
-- Name: parametro_normativo parametro_normativo_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.parametro_normativo
    ADD CONSTRAINT parametro_normativo_pkey PRIMARY KEY (parametro_normativo_id);


--
-- Name: permiso permiso_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permiso
    ADD CONSTRAINT permiso_codigo_key UNIQUE (codigo);


--
-- Name: permiso permiso_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.permiso
    ADD CONSTRAINT permiso_pkey PRIMARY KEY (permiso_id);


--
-- Name: plan plan_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan
    ADD CONSTRAINT plan_codigo_key UNIQUE (codigo);


--
-- Name: plan_limite plan_limite_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_limite
    ADD CONSTRAINT plan_limite_pkey PRIMARY KEY (plan_limite_id);


--
-- Name: plan_modulo plan_modulo_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_modulo
    ADD CONSTRAINT plan_modulo_pkey PRIMARY KEY (plan_modulo_id);


--
-- Name: plan plan_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan
    ADD CONSTRAINT plan_pkey PRIMARY KEY (plan_id);


--
-- Name: postulacion_profesional postulacion_profesional_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.postulacion_profesional
    ADD CONSTRAINT postulacion_profesional_pkey PRIMARY KEY (postulacion_id);


--
-- Name: preferencia_usuario preferencia_usuario_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.preferencia_usuario
    ADD CONSTRAINT preferencia_usuario_pkey PRIMARY KEY (preferencia_id);


--
-- Name: preferencia_usuario preferencia_usuario_usuario_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.preferencia_usuario
    ADD CONSTRAINT preferencia_usuario_usuario_id_key UNIQUE (usuario_id);


--
-- Name: registro_financiero registro_financiero_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registro_financiero
    ADD CONSTRAINT registro_financiero_pkey PRIMARY KEY (registro_financiero_id);


--
-- Name: regla_obligacion regla_obligacion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regla_obligacion
    ADD CONSTRAINT regla_obligacion_pkey PRIMARY KEY (regla_obligacion_id);


--
-- Name: resena_colaborador resena_colaborador_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resena_colaborador
    ADD CONSTRAINT resena_colaborador_pkey PRIMARY KEY (resena_id);


--
-- Name: resena_colaborador resena_colaborador_solicitud_contacto_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resena_colaborador
    ADD CONSTRAINT resena_colaborador_solicitud_contacto_id_key UNIQUE (solicitud_contacto_id);


--
-- Name: resultado_escenario resultado_escenario_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resultado_escenario
    ADD CONSTRAINT resultado_escenario_pkey PRIMARY KEY (resultado_escenario_id);


--
-- Name: resultado_indicador resultado_indicador_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resultado_indicador
    ADD CONSTRAINT resultado_indicador_pkey PRIMARY KEY (resultado_indicador_id);


--
-- Name: resultado_simulacion resultado_simulacion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resultado_simulacion
    ADD CONSTRAINT resultado_simulacion_pkey PRIMARY KEY (resultado_simulacion_id);


--
-- Name: rol rol_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rol
    ADD CONSTRAINT rol_codigo_key UNIQUE (codigo);


--
-- Name: rol_permiso rol_permiso_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rol_permiso
    ADD CONSTRAINT rol_permiso_pkey PRIMARY KEY (rol_permiso_id);


--
-- Name: rol rol_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rol
    ADD CONSTRAINT rol_pkey PRIMARY KEY (rol_id);


--
-- Name: servicio_profesional servicio_profesional_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.servicio_profesional
    ADD CONSTRAINT servicio_profesional_pkey PRIMARY KEY (servicio_id);


--
-- Name: sesion_usuario sesion_usuario_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesion_usuario
    ADD CONSTRAINT sesion_usuario_pkey PRIMARY KEY (sesion_id);


--
-- Name: sesion_usuario sesion_usuario_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesion_usuario
    ADD CONSTRAINT sesion_usuario_token_hash_key UNIQUE (token_hash);


--
-- Name: simulacion simulacion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.simulacion
    ADD CONSTRAINT simulacion_pkey PRIMARY KEY (simulacion_id);


--
-- Name: solicitud_contacto solicitud_contacto_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_contacto
    ADD CONSTRAINT solicitud_contacto_pkey PRIMARY KEY (solicitud_contacto_id);


--
-- Name: suscripcion suscripcion_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suscripcion
    ADD CONSTRAINT suscripcion_pkey PRIMARY KEY (suscripcion_id);


--
-- Name: tipo_contribuyente tipo_contribuyente_codigo_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipo_contribuyente
    ADD CONSTRAINT tipo_contribuyente_codigo_key UNIQUE (codigo);


--
-- Name: tipo_contribuyente tipo_contribuyente_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.tipo_contribuyente
    ADD CONSTRAINT tipo_contribuyente_pkey PRIMARY KEY (tipo_contribuyente_id);


--
-- Name: token_usuario token_usuario_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.token_usuario
    ADD CONSTRAINT token_usuario_pkey PRIMARY KEY (token_id);


--
-- Name: token_usuario token_usuario_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.token_usuario
    ADD CONSTRAINT token_usuario_token_hash_key UNIQUE (token_hash);


--
-- Name: aceptacion_legal uq_aceptacion_legal; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aceptacion_legal
    ADD CONSTRAINT uq_aceptacion_legal UNIQUE (usuario_id, documento_legal_id);


--
-- Name: benchmark_indicador uq_benchmark_indicador; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benchmark_indicador
    ADD CONSTRAINT uq_benchmark_indicador UNIQUE (indicador_id, cluster_id, banda_tamano, periodo_referencia);


--
-- Name: cluster_concepto_financiero uq_cluster_concepto; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cluster_concepto_financiero
    ADD CONSTRAINT uq_cluster_concepto UNIQUE (cluster_id, concepto_financiero_id);


--
-- Name: cluster_indicador uq_cluster_indicador; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cluster_indicador
    ADD CONSTRAINT uq_cluster_indicador UNIQUE (cluster_id, indicador_id);


--
-- Name: colaborador_especialidad uq_colaborador_especialidad; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.colaborador_especialidad
    ADD CONSTRAINT uq_colaborador_especialidad UNIQUE (colaborador_id, especialidad_id);


--
-- Name: diagnostico_empresarial uq_diagnostico_registro_version; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.diagnostico_empresarial
    ADD CONSTRAINT uq_diagnostico_registro_version UNIQUE (registro_financiero_id, regla_evaluacion, version_regla);


--
-- Name: documento_legal uq_documento_legal_tipo_version; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documento_legal
    ADD CONSTRAINT uq_documento_legal_tipo_version UNIQUE (tipo, version);


--
-- Name: entrada_simulacion uq_entrada_simulacion; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entrada_simulacion
    ADD CONSTRAINT uq_entrada_simulacion UNIQUE (simulacion_id, variable_escenario_id);


--
-- Name: obligacion_empresa uq_obligacion_empresa; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.obligacion_empresa
    ADD CONSTRAINT uq_obligacion_empresa UNIQUE (empresa_id, obligacion_id, periodo);


--
-- Name: plan_limite uq_plan_limite; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_limite
    ADD CONSTRAINT uq_plan_limite UNIQUE (plan_id, tipo_limite);


--
-- Name: plan_modulo uq_plan_modulo; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_modulo
    ADD CONSTRAINT uq_plan_modulo UNIQUE (plan_id, modulo_id);


--
-- Name: registro_financiero uq_registro_financiero_version; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registro_financiero
    ADD CONSTRAINT uq_registro_financiero_version UNIQUE (empresa_id, periodo, version);


--
-- Name: resultado_escenario uq_resultado_escenario; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resultado_escenario
    ADD CONSTRAINT uq_resultado_escenario UNIQUE (escenario_id, codigo);


--
-- Name: resultado_indicador uq_resultado_indicador_version; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resultado_indicador
    ADD CONSTRAINT uq_resultado_indicador_version UNIQUE (registro_financiero_id, indicador_id, version_formula);


--
-- Name: resultado_simulacion uq_resultado_simulacion; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resultado_simulacion
    ADD CONSTRAINT uq_resultado_simulacion UNIQUE (simulacion_id, resultado_escenario_id);


--
-- Name: rol_permiso uq_rol_permiso; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rol_permiso
    ADD CONSTRAINT uq_rol_permiso UNIQUE (rol_id, permiso_id);


--
-- Name: valor_financiero uq_valor_financiero; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.valor_financiero
    ADD CONSTRAINT uq_valor_financiero UNIQUE (registro_financiero_id, concepto_financiero_id);


--
-- Name: variable_escenario uq_variable_escenario; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.variable_escenario
    ADD CONSTRAINT uq_variable_escenario UNIQUE (escenario_id, codigo);


--
-- Name: usuario usuario_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario
    ADD CONSTRAINT usuario_pkey PRIMARY KEY (usuario_id);


--
-- Name: valor_financiero valor_financiero_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.valor_financiero
    ADD CONSTRAINT valor_financiero_pkey PRIMARY KEY (valor_financiero_id);


--
-- Name: variable_escenario variable_escenario_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.variable_escenario
    ADD CONSTRAINT variable_escenario_pkey PRIMARY KEY (variable_escenario_id);


--
-- Name: video_tutorial video_tutorial_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.video_tutorial
    ADD CONSTRAINT video_tutorial_pkey PRIMARY KEY (video_tutorial_id);


--
-- Name: idx_aceptacion_legal_documento; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_aceptacion_legal_documento ON public.aceptacion_legal USING btree (documento_legal_id);


--
-- Name: idx_aceptacion_legal_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_aceptacion_legal_usuario ON public.aceptacion_legal USING btree (usuario_id, aceptado_at DESC);


--
-- Name: idx_auditoria_tabla_registro; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auditoria_tabla_registro ON public.auditoria_cambio USING btree (tabla_afectada, registro_id, created_at DESC);


--
-- Name: idx_auditoria_usuario_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_auditoria_usuario_fecha ON public.auditoria_cambio USING btree (usuario_id, created_at DESC);


--
-- Name: idx_benchmark_busqueda; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_benchmark_busqueda ON public.benchmark_indicador USING btree (indicador_id, cluster_id, banda_tamano, periodo_referencia DESC) WHERE (activo = true);


--
-- Name: idx_cita_colaborador_inicio; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cita_colaborador_inicio ON public.cita USING btree (colaborador_id, fecha_inicio, estado);


--
-- Name: idx_cluster_concepto_cluster; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cluster_concepto_cluster ON public.cluster_concepto_financiero USING btree (cluster_id);


--
-- Name: idx_cluster_indicador_cluster; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cluster_indicador_cluster ON public.cluster_indicador USING btree (cluster_id);


--
-- Name: idx_colaborador_marketplace; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_colaborador_marketplace ON public.colaborador USING btree (visible_marketplace, estado, estado_disponibilidad);


--
-- Name: idx_colaborador_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_colaborador_usuario ON public.colaborador USING btree (usuario_id);


--
-- Name: idx_detalle_diagnostico; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_detalle_diagnostico ON public.detalle_diagnostico USING btree (diagnostico_id, estado, prioridad);


--
-- Name: idx_diagnostico_registro; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_diagnostico_registro ON public.diagnostico_empresarial USING btree (registro_financiero_id, generated_at DESC);


--
-- Name: idx_empresa_cluster_tamano; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_empresa_cluster_tamano ON public.empresa USING btree (cluster_id, tamano_empresa);


--
-- Name: idx_empresa_propietario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_empresa_propietario ON public.empresa USING btree (usuario_id);


--
-- Name: idx_entrada_simulacion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_entrada_simulacion ON public.entrada_simulacion USING btree (simulacion_id, variable_escenario_id);


--
-- Name: idx_horario_colaborador; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_horario_colaborador ON public.horario_disponibilidad USING btree (colaborador_id, dia_semana, activo);


--
-- Name: idx_incidencia_codigo_error; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_incidencia_codigo_error ON public.incidencia USING btree (codigo_error, created_at DESC) WHERE (codigo_error IS NOT NULL);


--
-- Name: idx_incidencia_estado_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_incidencia_estado_fecha ON public.incidencia USING btree (estado, created_at DESC);


--
-- Name: idx_log_modulo_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_log_modulo_fecha ON public.log_sistema USING btree (modulo, created_at DESC);


--
-- Name: idx_log_usuario_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_log_usuario_fecha ON public.log_sistema USING btree (usuario_id, created_at DESC);


--
-- Name: idx_magnitud_activa; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_magnitud_activa ON public.magnitud_derivada USING btree (codigo, cluster_id, version) WHERE ((activo = true) AND (formula_validada = true));


--
-- Name: idx_notif_colaborador_pendiente; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notif_colaborador_pendiente ON public.notificacion_colaborador USING btree (colaborador_id, leida, created_at DESC);


--
-- Name: idx_notif_empresa_cola; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notif_empresa_cola ON public.notificacion_empresa USING btree (created_at) WHERE ((estado_envio)::text = 'PENDIENTE'::text);


--
-- Name: idx_notif_empresa_pendiente; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_notif_empresa_pendiente ON public.notificacion_empresa USING btree (empresa_id, leida, created_at DESC);


--
-- Name: idx_obligacion_empresa_calendario; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_obligacion_empresa_calendario ON public.obligacion_empresa USING btree (empresa_id, fecha_limite, estado);


--
-- Name: idx_obligacion_vencimiento_global; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_obligacion_vencimiento_global ON public.obligacion_empresa USING btree (fecha_limite) WHERE ((estado)::text = ANY ((ARRAY['PENDIENTE'::character varying, 'PROXIMA'::character varying])::text[]));


--
-- Name: idx_pago_contacto; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pago_contacto ON public.pago USING btree (solicitud_contacto_id) WHERE (solicitud_contacto_id IS NOT NULL);


--
-- Name: idx_pago_estado_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pago_estado_fecha ON public.pago USING btree (estado, fecha_intento DESC);


--
-- Name: idx_pago_suscripcion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pago_suscripcion ON public.pago USING btree (suscripcion_id) WHERE (suscripcion_id IS NOT NULL);


--
-- Name: idx_postulacion_estado_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_postulacion_estado_fecha ON public.postulacion_profesional USING btree (estado, created_at DESC);


--
-- Name: idx_resultado_indicador_registro; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_resultado_indicador_registro ON public.resultado_indicador USING btree (registro_financiero_id, indicador_id, created_at DESC);


--
-- Name: idx_resultado_simulacion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_resultado_simulacion ON public.resultado_simulacion USING btree (simulacion_id, resultado_escenario_id);


--
-- Name: idx_rf_empresa_periodo_version; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_rf_empresa_periodo_version ON public.registro_financiero USING btree (empresa_id, periodo DESC, version DESC);


--
-- Name: idx_rf_snapshot; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_rf_snapshot ON public.registro_financiero USING btree (cluster_id_snapshot, tamano_empresa_snapshot, periodo DESC);


--
-- Name: idx_servicio_colaborador; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_servicio_colaborador ON public.servicio_profesional USING btree (colaborador_id, activo);


--
-- Name: idx_sesion_usuario_activa; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sesion_usuario_activa ON public.sesion_usuario USING btree (usuario_id, fecha_expiracion) WHERE ((revocada = false) AND (fecha_cierre IS NULL));


--
-- Name: idx_sesion_usuario_expiracion; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sesion_usuario_expiracion ON public.sesion_usuario USING btree (fecha_expiracion);


--
-- Name: idx_simulacion_empresa_fecha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_simulacion_empresa_fecha ON public.simulacion USING btree (empresa_id, created_at DESC);


--
-- Name: idx_solicitud_colaborador_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_solicitud_colaborador_estado ON public.solicitud_contacto USING btree (colaborador_id, estado, created_at DESC);


--
-- Name: idx_solicitud_empresa_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_solicitud_empresa_estado ON public.solicitud_contacto USING btree (empresa_id, estado, created_at DESC);


--
-- Name: idx_suscripcion_usuario_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_suscripcion_usuario_estado ON public.suscripcion USING btree (usuario_id, estado, fecha_inicio DESC);


--
-- Name: idx_token_usuario_vigente; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_token_usuario_vigente ON public.token_usuario USING btree (usuario_id, tipo, expires_at) WHERE (used_at IS NULL);


--
-- Name: idx_usuario_estado; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_usuario_estado ON public.usuario USING btree (estado);


--
-- Name: idx_usuario_nombre_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_usuario_nombre_trgm ON public.usuario USING gin (((((nombres)::text || ' '::text) || (apellidos)::text)) public.gin_trgm_ops);


--
-- Name: idx_valor_financiero_registro; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_valor_financiero_registro ON public.valor_financiero USING btree (registro_financiero_id);


--
-- Name: uq_magnitud_scope_version; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_magnitud_scope_version ON public.magnitud_derivada USING btree (codigo, version, COALESCE(cluster_id, '00000000-0000-0000-0000-000000000000'::uuid));


--
-- Name: uq_rf_empresa_periodo_vigente; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_rf_empresa_periodo_vigente ON public.registro_financiero USING btree (empresa_id, periodo) WHERE ((estado)::text = 'VIGENTE'::text);


--
-- Name: uq_suscripcion_activa_usuario; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_suscripcion_activa_usuario ON public.suscripcion USING btree (usuario_id) WHERE ((estado)::text = ANY ((ARRAY['ACTIVA'::character varying, 'PRUEBA'::character varying])::text[]));


--
-- Name: uq_usuario_correo_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_usuario_correo_lower ON public.usuario USING btree (lower((correo)::text));


--
-- Name: vw_informe_mensual _RETURN; Type: RULE; Schema: public; Owner: -
--

CREATE OR REPLACE VIEW public.vw_informe_mensual AS
 WITH ri_ultimo AS (
         SELECT DISTINCT ON (resultado_indicador.registro_financiero_id, resultado_indicador.indicador_id) resultado_indicador.resultado_indicador_id,
            resultado_indicador.registro_financiero_id,
            resultado_indicador.indicador_id,
            resultado_indicador.benchmark_id,
            resultado_indicador.valor,
            resultado_indicador.percentil_sectorial,
            resultado_indicador.semaforo,
            resultado_indicador.desviacion_temporal,
            resultado_indicador.interpretacion,
            resultado_indicador.version_formula,
            resultado_indicador.created_at
           FROM public.resultado_indicador
          ORDER BY resultado_indicador.registro_financiero_id, resultado_indicador.indicador_id, resultado_indicador.created_at DESC
        ), d_ultimo AS (
         SELECT DISTINCT ON (diagnostico_empresarial.registro_financiero_id) diagnostico_empresarial.diagnostico_id,
            diagnostico_empresarial.registro_financiero_id,
            diagnostico_empresarial.estado_general,
            diagnostico_empresarial.puntaje_salud,
            diagnostico_empresarial.regla_evaluacion,
            diagnostico_empresarial.version_regla,
            diagnostico_empresarial.resumen,
            diagnostico_empresarial.porcentaje_datos_evaluados,
            diagnostico_empresarial.generated_at
           FROM public.diagnostico_empresarial
          ORDER BY diagnostico_empresarial.registro_financiero_id, diagnostico_empresarial.generated_at DESC
        )
 SELECT rf.registro_financiero_id,
    rf.empresa_id,
    rf.periodo,
    rf.version,
    rf.ingresos_operacionales,
    rf.costo_ventas,
    ((rf.gastos_administracion + rf.gastos_ventas) + rf.otros_gastos_operacionales) AS gastos_operacionales,
    rf.utilidad_neta,
    d.puntaje_salud,
    d.estado_general,
    d.resumen AS resumen_diagnostico,
    COALESCE(jsonb_agg(jsonb_build_object('codigo', i.codigo, 'nombre', i.nombre, 'factor', i.factor, 'valor', ri.valor, 'semaforo', ri.semaforo, 'interpretacion', ri.interpretacion, 'version_formula', ri.version_formula) ORDER BY i.factor, i.nombre) FILTER (WHERE (ri.resultado_indicador_id IS NOT NULL)), '[]'::jsonb) AS indicadores
   FROM (((public.registro_financiero rf
     LEFT JOIN d_ultimo d ON ((d.registro_financiero_id = rf.registro_financiero_id)))
     LEFT JOIN ri_ultimo ri ON ((ri.registro_financiero_id = rf.registro_financiero_id)))
     LEFT JOIN public.indicador i ON ((i.indicador_id = ri.indicador_id)))
  WHERE ((rf.estado)::text = 'VIGENTE'::text)
  GROUP BY rf.registro_financiero_id, d.puntaje_salud, d.estado_general, d.resumen;


--
-- Name: actividad_economica trg_actividad_economica_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_actividad_economica_updated_at BEFORE UPDATE ON public.actividad_economica FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: auditoria_cambio trg_auditoria_cambio_no_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_auditoria_cambio_no_update BEFORE UPDATE ON public.auditoria_cambio FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_update();


--
-- Name: benchmark_indicador trg_benchmark_indicador_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_benchmark_indicador_updated_at BEFORE UPDATE ON public.benchmark_indicador FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: cita trg_cita_sincronizar_colaborador; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cita_sincronizar_colaborador BEFORE INSERT OR UPDATE OF solicitud_contacto_id, colaborador_id ON public.cita FOR EACH ROW EXECUTE FUNCTION public.fn_cita_sincronizar_colaborador();


--
-- Name: cita trg_cita_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cita_updated_at BEFORE UPDATE ON public.cita FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: cluster_industria trg_cluster_industria_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cluster_industria_updated_at BEFORE UPDATE ON public.cluster_industria FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: colaborador trg_colaborador_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_colaborador_updated_at BEFORE UPDATE ON public.colaborador FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: concepto_financiero trg_concepto_financiero_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_concepto_financiero_updated_at BEFORE UPDATE ON public.concepto_financiero FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: detalle_diagnostico trg_detalle_diagnostico_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_detalle_diagnostico_updated_at BEFORE UPDATE ON public.detalle_diagnostico FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: diagnostico_empresarial trg_diagnostico_empresarial_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_diagnostico_empresarial_no_delete BEFORE DELETE ON public.diagnostico_empresarial FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_mutation();


--
-- Name: diagnostico_empresarial trg_diagnostico_empresarial_no_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_diagnostico_empresarial_no_update BEFORE UPDATE ON public.diagnostico_empresarial FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_mutation();


--
-- Name: documento_legal trg_documento_legal_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_documento_legal_updated_at BEFORE UPDATE ON public.documento_legal FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: empresa trg_empresa_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_empresa_updated_at BEFORE UPDATE ON public.empresa FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: entrada_simulacion trg_entrada_simulacion_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_entrada_simulacion_no_delete BEFORE DELETE ON public.entrada_simulacion FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_mutation();


--
-- Name: entrada_simulacion trg_entrada_simulacion_no_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_entrada_simulacion_no_update BEFORE UPDATE ON public.entrada_simulacion FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_mutation();


--
-- Name: escenario_simulacion trg_escenario_simulacion_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_escenario_simulacion_updated_at BEFORE UPDATE ON public.escenario_simulacion FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: especialidad_profesional trg_especialidad_profesional_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_especialidad_profesional_updated_at BEFORE UPDATE ON public.especialidad_profesional FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: estructura_societaria trg_estructura_societaria_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_estructura_societaria_updated_at BEFORE UPDATE ON public.estructura_societaria FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: horario_disponibilidad trg_horario_disponibilidad_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_horario_disponibilidad_updated_at BEFORE UPDATE ON public.horario_disponibilidad FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: incidencia trg_incidencia_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_incidencia_updated_at BEFORE UPDATE ON public.incidencia FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: indicador trg_indicador_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_indicador_updated_at BEFORE UPDATE ON public.indicador FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: log_sistema trg_log_sistema_no_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_log_sistema_no_update BEFORE UPDATE ON public.log_sistema FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_update();


--
-- Name: magnitud_derivada trg_magnitud_derivada_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_magnitud_derivada_updated_at BEFORE UPDATE ON public.magnitud_derivada FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: metodo_pago trg_metodo_pago_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_metodo_pago_updated_at BEFORE UPDATE ON public.metodo_pago FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: modulo trg_modulo_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_modulo_updated_at BEFORE UPDATE ON public.modulo FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: norma_legal trg_norma_legal_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_norma_legal_updated_at BEFORE UPDATE ON public.norma_legal FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: obligacion_empresa trg_obligacion_empresa_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_obligacion_empresa_updated_at BEFORE UPDATE ON public.obligacion_empresa FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: obligacion trg_obligacion_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_obligacion_updated_at BEFORE UPDATE ON public.obligacion FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: pago trg_pago_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_pago_updated_at BEFORE UPDATE ON public.pago FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: parametro_normativo trg_parametro_normativo_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_parametro_normativo_updated_at BEFORE UPDATE ON public.parametro_normativo FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: permiso trg_permiso_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_permiso_updated_at BEFORE UPDATE ON public.permiso FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: plan_limite trg_plan_limite_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_plan_limite_updated_at BEFORE UPDATE ON public.plan_limite FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: plan_modulo trg_plan_modulo_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_plan_modulo_updated_at BEFORE UPDATE ON public.plan_modulo FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: plan trg_plan_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_plan_updated_at BEFORE UPDATE ON public.plan FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: preferencia_usuario trg_preferencia_usuario_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_preferencia_usuario_updated_at BEFORE UPDATE ON public.preferencia_usuario FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: registro_financiero trg_registro_financiero_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_registro_financiero_delete BEFORE DELETE ON public.registro_financiero FOR EACH ROW EXECUTE FUNCTION public.fn_registro_financiero_delete();


--
-- Name: registro_financiero trg_registro_financiero_preparar; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_registro_financiero_preparar BEFORE INSERT OR UPDATE ON public.registro_financiero FOR EACH ROW EXECUTE FUNCTION public.fn_registro_financiero_preparar();


--
-- Name: regla_obligacion trg_regla_obligacion_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_regla_obligacion_updated_at BEFORE UPDATE ON public.regla_obligacion FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: resena_colaborador trg_resena_colaborador_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_resena_colaborador_updated_at BEFORE UPDATE ON public.resena_colaborador FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: resultado_escenario trg_resultado_escenario_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_resultado_escenario_updated_at BEFORE UPDATE ON public.resultado_escenario FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: resultado_indicador trg_resultado_indicador_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_resultado_indicador_no_delete BEFORE DELETE ON public.resultado_indicador FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_mutation();


--
-- Name: resultado_indicador trg_resultado_indicador_no_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_resultado_indicador_no_update BEFORE UPDATE ON public.resultado_indicador FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_mutation();


--
-- Name: resultado_simulacion trg_resultado_simulacion_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_resultado_simulacion_no_delete BEFORE DELETE ON public.resultado_simulacion FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_mutation();


--
-- Name: resultado_simulacion trg_resultado_simulacion_no_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_resultado_simulacion_no_update BEFORE UPDATE ON public.resultado_simulacion FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_mutation();


--
-- Name: rol trg_rol_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_rol_updated_at BEFORE UPDATE ON public.rol FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: servicio_profesional trg_servicio_profesional_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_servicio_profesional_updated_at BEFORE UPDATE ON public.servicio_profesional FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: simulacion trg_simulacion_no_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_simulacion_no_delete BEFORE DELETE ON public.simulacion FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_mutation();


--
-- Name: simulacion trg_simulacion_no_update; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_simulacion_no_update BEFORE UPDATE ON public.simulacion FOR EACH ROW EXECUTE FUNCTION public.fn_prevent_mutation();


--
-- Name: solicitud_contacto trg_solicitud_contacto_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_solicitud_contacto_updated_at BEFORE UPDATE ON public.solicitud_contacto FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: suscripcion trg_suscripcion_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_suscripcion_updated_at BEFORE UPDATE ON public.suscripcion FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: tipo_contribuyente trg_tipo_contribuyente_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_tipo_contribuyente_updated_at BEFORE UPDATE ON public.tipo_contribuyente FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: usuario trg_usuario_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_usuario_updated_at BEFORE UPDATE ON public.usuario FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: valor_financiero trg_valor_financiero_borrador; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_valor_financiero_borrador BEFORE INSERT OR DELETE OR UPDATE ON public.valor_financiero FOR EACH ROW EXECUTE FUNCTION public.fn_valor_financiero_mutable_solo_borrador();


--
-- Name: variable_escenario trg_variable_escenario_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_variable_escenario_updated_at BEFORE UPDATE ON public.variable_escenario FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: video_tutorial trg_video_tutorial_updated_at; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_video_tutorial_updated_at BEFORE UPDATE ON public.video_tutorial FOR EACH ROW EXECUTE FUNCTION public.fn_set_updated_at();


--
-- Name: aceptacion_legal fk_aceptacion_legal_documento_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aceptacion_legal
    ADD CONSTRAINT fk_aceptacion_legal_documento_id FOREIGN KEY (documento_legal_id) REFERENCES public.documento_legal(documento_legal_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: aceptacion_legal fk_aceptacion_legal_usuario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.aceptacion_legal
    ADD CONSTRAINT fk_aceptacion_legal_usuario_id FOREIGN KEY (usuario_id) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: actividad_economica fk_actividad_economica_cluster_predeterminado_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.actividad_economica
    ADD CONSTRAINT fk_actividad_economica_cluster_predeterminado_id FOREIGN KEY (cluster_predeterminado_id) REFERENCES public.cluster_industria(cluster_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: auditoria_cambio fk_auditoria_cambio_usuario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.auditoria_cambio
    ADD CONSTRAINT fk_auditoria_cambio_usuario_id FOREIGN KEY (usuario_id) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: benchmark_indicador fk_benchmark_indicador_cluster_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benchmark_indicador
    ADD CONSTRAINT fk_benchmark_indicador_cluster_id FOREIGN KEY (cluster_id) REFERENCES public.cluster_industria(cluster_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: benchmark_indicador fk_benchmark_indicador_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benchmark_indicador
    ADD CONSTRAINT fk_benchmark_indicador_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: benchmark_indicador fk_benchmark_indicador_indicador_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benchmark_indicador
    ADD CONSTRAINT fk_benchmark_indicador_indicador_id FOREIGN KEY (indicador_id) REFERENCES public.indicador(indicador_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: benchmark_indicador fk_benchmark_indicador_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.benchmark_indicador
    ADD CONSTRAINT fk_benchmark_indicador_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: cita fk_cita_colaborador_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cita
    ADD CONSTRAINT fk_cita_colaborador_id FOREIGN KEY (colaborador_id) REFERENCES public.colaborador(colaborador_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: cita fk_cita_solicitud_contacto_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cita
    ADD CONSTRAINT fk_cita_solicitud_contacto_id FOREIGN KEY (solicitud_contacto_id) REFERENCES public.solicitud_contacto(solicitud_contacto_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: cluster_concepto_financiero fk_cluster_concepto_financiero_cluster_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cluster_concepto_financiero
    ADD CONSTRAINT fk_cluster_concepto_financiero_cluster_id FOREIGN KEY (cluster_id) REFERENCES public.cluster_industria(cluster_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: cluster_concepto_financiero fk_cluster_concepto_financiero_concepto_financiero_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cluster_concepto_financiero
    ADD CONSTRAINT fk_cluster_concepto_financiero_concepto_financiero_id FOREIGN KEY (concepto_financiero_id) REFERENCES public.concepto_financiero(concepto_financiero_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: cluster_indicador fk_cluster_indicador_cluster_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cluster_indicador
    ADD CONSTRAINT fk_cluster_indicador_cluster_id FOREIGN KEY (cluster_id) REFERENCES public.cluster_industria(cluster_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: cluster_indicador fk_cluster_indicador_indicador_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cluster_indicador
    ADD CONSTRAINT fk_cluster_indicador_indicador_id FOREIGN KEY (indicador_id) REFERENCES public.indicador(indicador_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: colaborador_especialidad fk_colaborador_especialidad_colaborador_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.colaborador_especialidad
    ADD CONSTRAINT fk_colaborador_especialidad_colaborador_id FOREIGN KEY (colaborador_id) REFERENCES public.colaborador(colaborador_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: colaborador_especialidad fk_colaborador_especialidad_especialidad_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.colaborador_especialidad
    ADD CONSTRAINT fk_colaborador_especialidad_especialidad_id FOREIGN KEY (especialidad_id) REFERENCES public.especialidad_profesional(especialidad_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: colaborador fk_colaborador_postulacion_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.colaborador
    ADD CONSTRAINT fk_colaborador_postulacion_id FOREIGN KEY (postulacion_id) REFERENCES public.postulacion_profesional(postulacion_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: colaborador fk_colaborador_usuario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.colaborador
    ADD CONSTRAINT fk_colaborador_usuario_id FOREIGN KEY (usuario_id) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: concepto_financiero fk_concepto_financiero_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.concepto_financiero
    ADD CONSTRAINT fk_concepto_financiero_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: concepto_financiero fk_concepto_financiero_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.concepto_financiero
    ADD CONSTRAINT fk_concepto_financiero_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: detalle_diagnostico fk_detalle_diagnostico_diagnostico_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.detalle_diagnostico
    ADD CONSTRAINT fk_detalle_diagnostico_diagnostico_id FOREIGN KEY (diagnostico_id) REFERENCES public.diagnostico_empresarial(diagnostico_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: detalle_diagnostico fk_detalle_obligacion_empresa_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.detalle_diagnostico
    ADD CONSTRAINT fk_detalle_obligacion_empresa_id FOREIGN KEY (obligacion_empresa_id) REFERENCES public.obligacion_empresa(obligacion_empresa_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: detalle_diagnostico fk_detalle_resultado_indicador_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.detalle_diagnostico
    ADD CONSTRAINT fk_detalle_resultado_indicador_id FOREIGN KEY (resultado_indicador_id) REFERENCES public.resultado_indicador(resultado_indicador_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: detalle_diagnostico fk_detalle_simulacion_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.detalle_diagnostico
    ADD CONSTRAINT fk_detalle_simulacion_id FOREIGN KEY (simulacion_id) REFERENCES public.simulacion(simulacion_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: diagnostico_empresarial fk_diagnostico_registro_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.diagnostico_empresarial
    ADD CONSTRAINT fk_diagnostico_registro_id FOREIGN KEY (registro_financiero_id) REFERENCES public.registro_financiero(registro_financiero_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: documento_legal fk_documento_legal_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documento_legal
    ADD CONSTRAINT fk_documento_legal_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: documento_legal fk_documento_legal_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.documento_legal
    ADD CONSTRAINT fk_documento_legal_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: empresa fk_empresa_actividad_economica_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT fk_empresa_actividad_economica_id FOREIGN KEY (actividad_economica_id) REFERENCES public.actividad_economica(actividad_economica_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: empresa fk_empresa_cluster_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT fk_empresa_cluster_id FOREIGN KEY (cluster_id) REFERENCES public.cluster_industria(cluster_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: empresa fk_empresa_estructura_societaria_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT fk_empresa_estructura_societaria_id FOREIGN KEY (estructura_societaria_id) REFERENCES public.estructura_societaria(estructura_societaria_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: empresa fk_empresa_tipo_contribuyente_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT fk_empresa_tipo_contribuyente_id FOREIGN KEY (tipo_contribuyente_id) REFERENCES public.tipo_contribuyente(tipo_contribuyente_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: empresa fk_empresa_usuario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.empresa
    ADD CONSTRAINT fk_empresa_usuario_id FOREIGN KEY (usuario_id) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: entrada_simulacion fk_entrada_simulacion_simulacion_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entrada_simulacion
    ADD CONSTRAINT fk_entrada_simulacion_simulacion_id FOREIGN KEY (simulacion_id) REFERENCES public.simulacion(simulacion_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: entrada_simulacion fk_entrada_simulacion_variable_escenario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.entrada_simulacion
    ADD CONSTRAINT fk_entrada_simulacion_variable_escenario_id FOREIGN KEY (variable_escenario_id) REFERENCES public.variable_escenario(variable_escenario_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: escenario_simulacion fk_escenario_simulacion_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.escenario_simulacion
    ADD CONSTRAINT fk_escenario_simulacion_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: escenario_simulacion fk_escenario_simulacion_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.escenario_simulacion
    ADD CONSTRAINT fk_escenario_simulacion_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: especialidad_profesional fk_especialidad_profesional_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.especialidad_profesional
    ADD CONSTRAINT fk_especialidad_profesional_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: especialidad_profesional fk_especialidad_profesional_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.especialidad_profesional
    ADD CONSTRAINT fk_especialidad_profesional_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: horario_disponibilidad fk_horario_disponibilidad_colaborador_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.horario_disponibilidad
    ADD CONSTRAINT fk_horario_disponibilidad_colaborador_id FOREIGN KEY (colaborador_id) REFERENCES public.colaborador(colaborador_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: incidencia fk_incidencia_log_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.incidencia
    ADD CONSTRAINT fk_incidencia_log_id FOREIGN KEY (log_id) REFERENCES public.log_sistema(log_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: indicador fk_indicador_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indicador
    ADD CONSTRAINT fk_indicador_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: indicador fk_indicador_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.indicador
    ADD CONSTRAINT fk_indicador_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: log_sistema fk_log_sistema_usuario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.log_sistema
    ADD CONSTRAINT fk_log_sistema_usuario_id FOREIGN KEY (usuario_id) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: magnitud_derivada fk_magnitud_derivada_cluster_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.magnitud_derivada
    ADD CONSTRAINT fk_magnitud_derivada_cluster_id FOREIGN KEY (cluster_id) REFERENCES public.cluster_industria(cluster_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: magnitud_derivada fk_magnitud_derivada_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.magnitud_derivada
    ADD CONSTRAINT fk_magnitud_derivada_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: magnitud_derivada fk_magnitud_derivada_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.magnitud_derivada
    ADD CONSTRAINT fk_magnitud_derivada_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: metodo_pago fk_metodo_pago_usuario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.metodo_pago
    ADD CONSTRAINT fk_metodo_pago_usuario_id FOREIGN KEY (usuario_id) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: modulo fk_modulo_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.modulo
    ADD CONSTRAINT fk_modulo_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: modulo fk_modulo_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.modulo
    ADD CONSTRAINT fk_modulo_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: norma_legal fk_norma_legal_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.norma_legal
    ADD CONSTRAINT fk_norma_legal_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: norma_legal fk_norma_legal_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.norma_legal
    ADD CONSTRAINT fk_norma_legal_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: notificacion_colaborador fk_notificacion_colaborador_colaborador_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificacion_colaborador
    ADD CONSTRAINT fk_notificacion_colaborador_colaborador_id FOREIGN KEY (colaborador_id) REFERENCES public.colaborador(colaborador_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: notificacion_empresa fk_notificacion_empresa_empresa_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.notificacion_empresa
    ADD CONSTRAINT fk_notificacion_empresa_empresa_id FOREIGN KEY (empresa_id) REFERENCES public.empresa(empresa_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: obligacion fk_obligacion_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.obligacion
    ADD CONSTRAINT fk_obligacion_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: obligacion_empresa fk_obligacion_empresa_empresa_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.obligacion_empresa
    ADD CONSTRAINT fk_obligacion_empresa_empresa_id FOREIGN KEY (empresa_id) REFERENCES public.empresa(empresa_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: obligacion_empresa fk_obligacion_empresa_obligacion_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.obligacion_empresa
    ADD CONSTRAINT fk_obligacion_empresa_obligacion_id FOREIGN KEY (obligacion_id) REFERENCES public.obligacion(obligacion_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: obligacion_empresa fk_obligacion_empresa_regla_obligacion_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.obligacion_empresa
    ADD CONSTRAINT fk_obligacion_empresa_regla_obligacion_id FOREIGN KEY (regla_obligacion_id) REFERENCES public.regla_obligacion(regla_obligacion_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: obligacion fk_obligacion_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.obligacion
    ADD CONSTRAINT fk_obligacion_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: pago fk_pago_solicitud_contacto_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pago
    ADD CONSTRAINT fk_pago_solicitud_contacto_id FOREIGN KEY (solicitud_contacto_id) REFERENCES public.solicitud_contacto(solicitud_contacto_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: pago fk_pago_suscripcion_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pago
    ADD CONSTRAINT fk_pago_suscripcion_id FOREIGN KEY (suscripcion_id) REFERENCES public.suscripcion(suscripcion_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: parametro_normativo fk_parametro_normativo_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.parametro_normativo
    ADD CONSTRAINT fk_parametro_normativo_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: parametro_normativo fk_parametro_normativo_norma_legal_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.parametro_normativo
    ADD CONSTRAINT fk_parametro_normativo_norma_legal_id FOREIGN KEY (norma_legal_id) REFERENCES public.norma_legal(norma_legal_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: parametro_normativo fk_parametro_normativo_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.parametro_normativo
    ADD CONSTRAINT fk_parametro_normativo_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: plan fk_plan_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan
    ADD CONSTRAINT fk_plan_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: plan_limite fk_plan_limite_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_limite
    ADD CONSTRAINT fk_plan_limite_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: plan_limite fk_plan_limite_plan_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_limite
    ADD CONSTRAINT fk_plan_limite_plan_id FOREIGN KEY (plan_id) REFERENCES public.plan(plan_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: plan_limite fk_plan_limite_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_limite
    ADD CONSTRAINT fk_plan_limite_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: plan_modulo fk_plan_modulo_modulo_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_modulo
    ADD CONSTRAINT fk_plan_modulo_modulo_id FOREIGN KEY (modulo_id) REFERENCES public.modulo(modulo_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: plan_modulo fk_plan_modulo_plan_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan_modulo
    ADD CONSTRAINT fk_plan_modulo_plan_id FOREIGN KEY (plan_id) REFERENCES public.plan(plan_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: plan fk_plan_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.plan
    ADD CONSTRAINT fk_plan_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: preferencia_usuario fk_preferencia_usuario_usuario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.preferencia_usuario
    ADD CONSTRAINT fk_preferencia_usuario_usuario_id FOREIGN KEY (usuario_id) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: registro_financiero fk_registro_financiero_cluster_snapshot; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registro_financiero
    ADD CONSTRAINT fk_registro_financiero_cluster_snapshot FOREIGN KEY (cluster_id_snapshot) REFERENCES public.cluster_industria(cluster_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: registro_financiero fk_registro_financiero_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registro_financiero
    ADD CONSTRAINT fk_registro_financiero_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: registro_financiero fk_registro_financiero_empresa_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registro_financiero
    ADD CONSTRAINT fk_registro_financiero_empresa_id FOREIGN KEY (empresa_id) REFERENCES public.empresa(empresa_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: registro_financiero fk_registro_financiero_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.registro_financiero
    ADD CONSTRAINT fk_registro_financiero_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: regla_obligacion fk_regla_obligacion_actividad_economica_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regla_obligacion
    ADD CONSTRAINT fk_regla_obligacion_actividad_economica_id FOREIGN KEY (actividad_economica_id) REFERENCES public.actividad_economica(actividad_economica_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: regla_obligacion fk_regla_obligacion_cluster_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regla_obligacion
    ADD CONSTRAINT fk_regla_obligacion_cluster_id FOREIGN KEY (cluster_id) REFERENCES public.cluster_industria(cluster_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: regla_obligacion fk_regla_obligacion_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regla_obligacion
    ADD CONSTRAINT fk_regla_obligacion_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: regla_obligacion fk_regla_obligacion_estructura_societaria_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regla_obligacion
    ADD CONSTRAINT fk_regla_obligacion_estructura_societaria_id FOREIGN KEY (estructura_societaria_id) REFERENCES public.estructura_societaria(estructura_societaria_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: regla_obligacion fk_regla_obligacion_norma_legal_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regla_obligacion
    ADD CONSTRAINT fk_regla_obligacion_norma_legal_id FOREIGN KEY (norma_legal_id) REFERENCES public.norma_legal(norma_legal_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: regla_obligacion fk_regla_obligacion_obligacion_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regla_obligacion
    ADD CONSTRAINT fk_regla_obligacion_obligacion_id FOREIGN KEY (obligacion_id) REFERENCES public.obligacion(obligacion_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: regla_obligacion fk_regla_obligacion_tipo_contribuyente_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regla_obligacion
    ADD CONSTRAINT fk_regla_obligacion_tipo_contribuyente_id FOREIGN KEY (tipo_contribuyente_id) REFERENCES public.tipo_contribuyente(tipo_contribuyente_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: regla_obligacion fk_regla_obligacion_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.regla_obligacion
    ADD CONSTRAINT fk_regla_obligacion_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: resena_colaborador fk_resena_colaborador_solicitud_contacto_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resena_colaborador
    ADD CONSTRAINT fk_resena_colaborador_solicitud_contacto_id FOREIGN KEY (solicitud_contacto_id) REFERENCES public.solicitud_contacto(solicitud_contacto_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: resultado_escenario fk_resultado_escenario_escenario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resultado_escenario
    ADD CONSTRAINT fk_resultado_escenario_escenario_id FOREIGN KEY (escenario_id) REFERENCES public.escenario_simulacion(escenario_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: resultado_indicador fk_resultado_indicador_benchmark_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resultado_indicador
    ADD CONSTRAINT fk_resultado_indicador_benchmark_id FOREIGN KEY (benchmark_id) REFERENCES public.benchmark_indicador(benchmark_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: resultado_indicador fk_resultado_indicador_indicador_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resultado_indicador
    ADD CONSTRAINT fk_resultado_indicador_indicador_id FOREIGN KEY (indicador_id) REFERENCES public.indicador(indicador_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: resultado_indicador fk_resultado_indicador_registro_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resultado_indicador
    ADD CONSTRAINT fk_resultado_indicador_registro_id FOREIGN KEY (registro_financiero_id) REFERENCES public.registro_financiero(registro_financiero_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: resultado_simulacion fk_resultado_simulacion_resultado_escenario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resultado_simulacion
    ADD CONSTRAINT fk_resultado_simulacion_resultado_escenario_id FOREIGN KEY (resultado_escenario_id) REFERENCES public.resultado_escenario(resultado_escenario_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: resultado_simulacion fk_resultado_simulacion_simulacion_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.resultado_simulacion
    ADD CONSTRAINT fk_resultado_simulacion_simulacion_id FOREIGN KEY (simulacion_id) REFERENCES public.simulacion(simulacion_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: rol_permiso fk_rol_permiso_permiso_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rol_permiso
    ADD CONSTRAINT fk_rol_permiso_permiso_id FOREIGN KEY (permiso_id) REFERENCES public.permiso(permiso_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: rol_permiso fk_rol_permiso_rol_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.rol_permiso
    ADD CONSTRAINT fk_rol_permiso_rol_id FOREIGN KEY (rol_id) REFERENCES public.rol(rol_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: servicio_profesional fk_servicio_profesional_colaborador_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.servicio_profesional
    ADD CONSTRAINT fk_servicio_profesional_colaborador_id FOREIGN KEY (colaborador_id) REFERENCES public.colaborador(colaborador_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: sesion_usuario fk_sesion_usuario_usuario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sesion_usuario
    ADD CONSTRAINT fk_sesion_usuario_usuario_id FOREIGN KEY (usuario_id) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: simulacion fk_simulacion_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.simulacion
    ADD CONSTRAINT fk_simulacion_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: simulacion fk_simulacion_empresa_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.simulacion
    ADD CONSTRAINT fk_simulacion_empresa_id FOREIGN KEY (empresa_id) REFERENCES public.empresa(empresa_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: simulacion fk_simulacion_escenario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.simulacion
    ADD CONSTRAINT fk_simulacion_escenario_id FOREIGN KEY (escenario_id) REFERENCES public.escenario_simulacion(escenario_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: solicitud_contacto fk_solicitud_contacto_colaborador_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_contacto
    ADD CONSTRAINT fk_solicitud_contacto_colaborador_id FOREIGN KEY (colaborador_id) REFERENCES public.colaborador(colaborador_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: solicitud_contacto fk_solicitud_contacto_empresa_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_contacto
    ADD CONSTRAINT fk_solicitud_contacto_empresa_id FOREIGN KEY (empresa_id) REFERENCES public.empresa(empresa_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: solicitud_contacto fk_solicitud_contacto_metodo_pago_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_contacto
    ADD CONSTRAINT fk_solicitud_contacto_metodo_pago_id FOREIGN KEY (metodo_pago_id) REFERENCES public.metodo_pago(metodo_pago_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: solicitud_contacto fk_solicitud_contacto_servicio_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solicitud_contacto
    ADD CONSTRAINT fk_solicitud_contacto_servicio_id FOREIGN KEY (servicio_id) REFERENCES public.servicio_profesional(servicio_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: suscripcion fk_suscripcion_metodo_pago_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suscripcion
    ADD CONSTRAINT fk_suscripcion_metodo_pago_id FOREIGN KEY (metodo_pago_id) REFERENCES public.metodo_pago(metodo_pago_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: suscripcion fk_suscripcion_plan_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suscripcion
    ADD CONSTRAINT fk_suscripcion_plan_id FOREIGN KEY (plan_id) REFERENCES public.plan(plan_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: suscripcion fk_suscripcion_usuario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.suscripcion
    ADD CONSTRAINT fk_suscripcion_usuario_id FOREIGN KEY (usuario_id) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: token_usuario fk_token_usuario_usuario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.token_usuario
    ADD CONSTRAINT fk_token_usuario_usuario_id FOREIGN KEY (usuario_id) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: usuario fk_usuario_rol_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.usuario
    ADD CONSTRAINT fk_usuario_rol_id FOREIGN KEY (rol_id) REFERENCES public.rol(rol_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: valor_financiero fk_valor_financiero_concepto_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.valor_financiero
    ADD CONSTRAINT fk_valor_financiero_concepto_id FOREIGN KEY (concepto_financiero_id) REFERENCES public.concepto_financiero(concepto_financiero_id) ON UPDATE CASCADE ON DELETE RESTRICT;


--
-- Name: valor_financiero fk_valor_financiero_registro_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.valor_financiero
    ADD CONSTRAINT fk_valor_financiero_registro_id FOREIGN KEY (registro_financiero_id) REFERENCES public.registro_financiero(registro_financiero_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: variable_escenario fk_variable_escenario_escenario_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.variable_escenario
    ADD CONSTRAINT fk_variable_escenario_escenario_id FOREIGN KEY (escenario_id) REFERENCES public.escenario_simulacion(escenario_id) ON UPDATE CASCADE ON DELETE CASCADE;


--
-- Name: video_tutorial fk_video_tutorial_created_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.video_tutorial
    ADD CONSTRAINT fk_video_tutorial_created_by FOREIGN KEY (created_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: video_tutorial fk_video_tutorial_modulo_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.video_tutorial
    ADD CONSTRAINT fk_video_tutorial_modulo_id FOREIGN KEY (modulo_id) REFERENCES public.modulo(modulo_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- Name: video_tutorial fk_video_tutorial_updated_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.video_tutorial
    ADD CONSTRAINT fk_video_tutorial_updated_by FOREIGN KEY (updated_by) REFERENCES public.usuario(usuario_id) ON UPDATE CASCADE ON DELETE SET NULL;


--
-- PostgreSQL database dump complete
--
