# Cargar estados financieros desde Excel o CSV

Fecha: 2026-12-17 · Estado: pendiente de aprobación

## Objetivo

Que la empresa suba su balance general y su estado de pérdidas y ganancias en lugar de
escribir rubro por rubro, y que pueda cargar varios meses a la vez. Sin historial, las vistas
YTD y MAT no tienen con qué comparar.

## Decisiones del usuario

- Plantilla de SAFE **y** archivos del contador (opción B).
- La plantilla admite varios meses, una columna por mes.
- No hay archivos reales de muestra: se parte del formato oficial y de ejemplos ficticios.

## Recorrido

1. En Estados financieros, botón **Subir archivo** junto a "Nueva carga financiera".
2. Descarga la plantilla o elige sus archivos: un libro con las dos hojas o dos archivos.
3. Si no se reconoce el mes, lo elige. Para el estado de resultados indica siempre
   "solo del mes" o "acumulado desde enero".
4. Revisa por mes los 21 rubros, si el balance cuadra, las advertencias y las cuentas sin
   asignar. Puede corregir valores y asignar cuentas.
5. Elige **Guardar como borradores** o **Guardar y confirmar los meses listos**. Lo segundo
   evita pasar 24 veces por el asistente; siempre es una acción expresa y muestra cuántos
   meses confirmará.

Nada se guarda antes del paso 5. Los archivos se leen y se descartan; no se almacenan.

## Archivos admitidos

- `.xlsx`, `.csv` y el `.txt` de la Superintendencia (código y valor). Hasta 2 MB, 5.000
  filas y 24 meses por carga. `.xls`, PDF y archivos con clave se rechazan con una
  indicación de cómo guardarlos en `.xlsx`.
- Columnas: código (opcional), cuenta y uno o más valores. El encabezado puede no estar en
  la primera fila.
- Números con coma o punto decimal, separador de miles y negativos entre paréntesis. Si un
  texto como `1.234` es ambiguo en todo el archivo, se pregunta; no se adivina.
- De una fórmula se lee su último resultado guardado. Si no lo tiene, se avisa.

## Cómo se reconoce una cuenta

En este orden:

1. Lo que la empresa asignó antes.
2. Código oficial, con o sin puntos. Si el archivo trae un nombre que contradice el código,
   queda por asignar: muchos planes propios usan los mismos números para otra cosa.
3. Nombre de la cuenta, sin tildes ni mayúsculas, contra una lista de sinónimos.
4. Si nada coincide, la asigna el usuario, o la marca como "no incluir".

**Totales:** se usan las cuentas de detalle; los totales solo sirven para verificar. Si la
suma no coincide con el total del archivo, se muestra la diferencia.

**Signos:** las cuentas "(-)", como depreciación o provisiones, siempre restan. Si todo el
pasivo o los ingresos vienen en negativo, se invierten y se informa.

## Equivalencias

| Rubro de SAFE | Códigos oficiales |
|---|---|
| Efectivo | 10101 |
| Cuentas por cobrar | 1010205–1010209 |
| Inventarios | 10103 |
| Otros activos corrientes | 1010201–1010204, 10104–10108 |
| Activo fijo neto | 10201 |
| Otros activos no corrientes | 10202–10207 |
| Cuentas por pagar | 20103 |
| Deuda a corto plazo | 20102, 20104, 20106 |
| Otros pasivos corrientes | 20101, 20105, 20107–20113 |
| Deuda a largo plazo | 20201, 20203, 20205 |
| Otros pasivos no corrientes | 20202, 20204, 20206–20210 |
| Capital social | 301, 302, 303 |
| Resultados acumulados | 304, 305, 306, 307 |
| Ingresos operacionales | 41 |
| Otros ingresos | 43 |
| Costo de ventas | 51 |
| Gastos de ventas | 5201 |
| Gastos de administración | 5202 |
| Gastos financieros | 5203 |
| Otros gastos operacionales | 5204 |
| Impuesto a la renta | 61, 63, 65, 66 |

- El 15 % de trabajadores (61) va con el impuesto: SAFE no tiene ese rubro y así cuadra la
  utilidad neta sin alterar la operacional. **Pendiente de validar con un contador.**
- Si el sector no usa Inventarios, ese saldo pasa a Otros activos corrientes.
- Depreciación (510401, 520121, 520221) y costo laboral (5102, 5103, 520101–520104,
  520201–520204) se proponen para sus campos opcionales.
- Operaciones discontinuadas (71–77) y participación no controladora (31) quedan por asignar.
- Flujos, compras, CAPEX y unidades no están en estos estados y se cargan a mano.

## Mes o acumulado

SAFE guarda el resultado de cada mes. Si el archivo es acumulado:

- mes = acumulado del mes − acumulado del mes anterior, si ambas columnas vienen;
- si no, se restan los meses de ese año ya confirmados en SAFE;
- si falta alguno, ese mes no se puede guardar y se dice cuáles faltan.

Enero es igual en ambos casos. Las empresas que suben un solo estado anual no pueden
repartirlo en meses: SAFE no inventa esa división.

## Verificaciones

- Balance: activo = pasivo + patrimonio, con la tolerancia actual de $1.
- Utilidad calculada igual a la del archivo, si la trae.
- Un mes "listo" tiene los 21 rubros, cuadra, ya terminó y no tiene cuentas pendientes.
  Una cuenta ausente no se toma como cero en silencio: se lista y el usuario lo acepta.
- Mes ya confirmado: aparece desmarcado. Si lo marca, crea una versión nueva, como hoy.
- Mes con borrador: avisa que se reemplazarán esos rubros; los demás se conservan.

## Implementación

- **Servidor:** lectura con `openpyxl` y `defusedxml`, fuera del hilo principal, con límite de
  tamaño descomprimido. Tres operaciones: descargar plantilla, previsualizar (no guarda) y
  guardar. La última reutiliza el guardado y la confirmación existentes en una sola
  transacción: si un mes falla, no se guarda ninguno.
- **Datos:** una tabla nueva para recordar las cuentas asignadas por empresa. Guarda código,
  nombre y rubro, nunca valores.
- **Plantilla:** hojas Instrucciones, Balance y Resultados, con los nombres de SAFE, el código
  oficial como referencia y 24 columnas de meses.
- **Pantalla:** `/app/financiero/subir`, con los componentes y estilos actuales.

## Enfoques descartados

- **Solo plantilla:** más simple, pero obliga a copiar los datos a mano.
- **Inteligencia artificial:** puede alterar cifras y envía datos financieros a un tercero.

## Fuera de alcance

PDF, imágenes, conexión con programas contables, formulario 101 del SRI, balances
consolidados y reparto de un estado anual entre meses.

## Riesgos

- El plan oficial enlazado por la Superintendencia tiene fecha de 2013; no se pudieron
  descargar sus plantillas TXT actuales. Un código nuevo quedará "por asignar".
- Sin archivos reales, algunos formatos de contadores necesitarán ajustes.

## Pruebas

- Plantilla, código oficial, nombres sin código y plan propio con códigos que chocan.
- Acumulado con y sin meses previos, enero y columnas consecutivas.
- Formatos numéricos, signos, totales, fórmulas sin resultado y hojas vacías.
- Archivos dañados, disfrazados, con clave, muy grandes o de otra empresa.
- Guardado de varios meses: todo o nada, versión nueva y borrador existente.
- Recorrido completo en navegador, escritorio y móvil.

## Fuentes

- Plan de cuentas: https://appscvsmovil.supercias.gob.ec/guiasUsuarios/images/guias/info_fin/otros/PLAN%20DE%20CUENTAS.pdf
- Manual, versión 26: https://appscvsmovil.supercias.gob.ec/guiasUsuarios/images/guias/info_fin/MANUAL_%20PRESENTACION_INF_FINYSOC.pdf
- Instructivo NIIF: https://www.supercias.gob.ec/bd_supercias/formularios/NIIF_FINAL.pdf
