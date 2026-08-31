# Reconciliación frontend ↔ SRS ↔ PostgreSQL

No se reemplaza `SAFE_dump(3).sql` silenciosamente en este roadmap porque hay conflictos que requieren decisión de producto. El primer bloque de backend incluye una fase explícita de reconciliación y migraciones versionadas.

## Hallazgos confirmados

### 1. Campos financieros complementarios
Frontend `RegistroFinanciero` incluye `capex`, `depreciacion`, `numeroEmpleadosPeriodo`, `costoLaboral`, `gastoID`, `unidadesVendidas`.

`registro_financiero` no tiene esas columnas, pero el modelo ya tiene `concepto_financiero` + `valor_financiero` + `cluster_concepto_financiero`.

**Recomendación:** no inflar `registro_financiero`; modelar esos campos como conceptos configurables/valores. La API debe ensamblar un DTO cómodo para el frontend.

### 2. Representante legal
El frontend exige nombre y cédula del representante. La tabla `empresa` no los contiene y RF-05 no los enumera expresamente.

**DECISIÓN OBLIGATORIA:** preguntar si representante legal forma parte del alcance contractual. Si sí, preferir entidad/estructura normalizada que permita evolución en lugar de dos columnas improvisadas. Si no, retirar esa obligación del frontend en una fase aprobada.

### 3. `formulario` de obligación
El frontend muestra `ObligacionCatalogo.formulario`; tabla `obligacion` no contiene el campo.

**DECISIÓN:** confirmar si es dato normativo persistente. Si lo es, agregarlo de forma versionable/configurable; si es solo copy UI, derivarlo fuera del core.

### 4. Preferencias del colaborador por categoría
El frontend permite frecuencia por categorías de notificación. `preferencia_usuario` solo contiene flags generales.

**Recomendación:** nueva tabla de preferencias por categoría/audiencia o modelo equivalente; no esconderlo en texto libre.

### 5. Contenido administrativo
El frontend tiene gestión de comunicaciones/plantillas y alertas de seguridad. El SQL actual no contiene entidades explícitas para plantillas de email/comunicaciones ni una tabla específica de alertas de seguridad.

**DECISIÓN:** validar si estas pantallas son alcance productivo o demostrativo. Si son productivas, diseñar persistencia antes de integrar Admin.

### 6. `implementado` en simulaciones
El frontend usa `implementado`; DB tiene `activo` y campos de fórmula/validación.

**Recomendación:** derivar disponibilidad de estado/publicación/configuración validada. Solo añadir un estado explícito si producto necesita `BORRADOR/PUBLICADO/PROXIMAMENTE/RETIRADO`.

### 7. Métricas derivadas de marketplace
`calificacionPromedio`, `cantidadResenas`, KPIs de colaborador son derivados.

**No persistir por comodidad** salvo que profiling demuestre necesidad. Primero consultas agregadas/índices, luego materialización si se mide un problema.

### 8. Archivos de postulaciones/perfiles
SQL guarda URLs, pero producción requiere propiedad, tamaño, hash, MIME detectado, estado de validación y lifecycle de archivos.

**Recomendación de producción:** diseñar un registro de objetos subidos o metadatos equivalentes antes de aceptar archivos reales.

## Política de cambios DB

- Nunca editar el dump como mecanismo de migración después de arrancar Alembic.
- El dump sirve como baseline de importación.
- Toda modificación real: migración Alembic + downgrade viable cuando sea razonable + test de upgrade sobre DB desechable.
- Constraints de integridad permanecen en DB cuando son invariantes estructurales.
- Reglas de negocio complejas permanecen en dominio/application, no enterradas solo en triggers.
