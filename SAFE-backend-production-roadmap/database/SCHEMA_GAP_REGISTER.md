# Schema gap register

| Gap | Front | DB actual | Acción roadmap |
|---|---|---|---|
| Representante legal | requerido por UI | tabla empresa_representante_legal desde 0005 | resuelto en UE-S2-02; lectura limitada al propietario |
| Campos financieros complementarios | columnas del DTO mock | catálogo/valor genérico disponible | mapear a concepto/valor |
| Formulario obligación | visible | no existe | D02 + UE-S4-08 |
| Preferencias colaborador por categoría | visible | solo preferencia general | COL-S6-09 |
| Email templates/comunicaciones | Admin UI | no entidad clara | D04 + ADM-S6-08 |
| Security alerts | Admin UI | log/incidencia genéricos | D05 + ADM-S6-10 |
| Upload metadata | CV/credenciales/foto | URL solamente | PROD-04 / COL-S6-01 |
| Estado publicación simulación | `implementado` | `activo` | D15 + UE-S5-02 |

No aplicar cambios antes de cerrar gates correspondientes.
