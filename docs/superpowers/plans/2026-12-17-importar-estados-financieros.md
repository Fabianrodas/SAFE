# Carga de estados financieros desde Excel o CSV — plan

**Diseño:** `docs/superpowers/specs/2026-12-17-importar-estados-financieros-design.md`
**Ejecución:** directa en esta sesión, con pruebas en cada pieza.

1. **Lectura** — `finance/importing/lectura.py`: `leer_archivo(nombre, contenido) -> list[Hoja]`.
   Firma real del archivo, límites, `.xlsx`, `.csv`, `.txt` oficial; nada de macros ni fórmulas.
2. **Catálogo** — `catalogo.py`: códigos oficiales, sinónimos, cuentas que restan.
3. **Análisis** — `analisis.py`: `analizar(hojas, opciones) -> Analisis`. Columnas, meses,
   secciones, totales, signos y formato numérico. Función pura.
4. **Servicio y API** — `servicio.py` y `api/v1/financial_imports.py`: plantilla, vista previa
   (multipart, no guarda) y guardado (JSON, una transacción). Migración `0060` para recordar
   cuentas por empresa.
5. **Pantalla** — `portal/financiero/subir/`: archivos, revisión por mes, cuentas, guardar.
6. **Verificación** — suites, e2e y recorrido en navegador con archivos ficticios.

**Casos a vigilar:** totales sumados dos veces; plan propio con códigos que chocan; acumulado
sin meses previos; `1.234` ambiguo; versión nueva que pierde campos no incluidos en el archivo.
