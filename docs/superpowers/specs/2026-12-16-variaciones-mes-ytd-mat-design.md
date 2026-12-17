# Variaciones en Mes, YTD y MAT

Fecha: 2026-12-16 · Estado: pendiente de aprobación

## Objetivo

Que todos los indicadores y comparaciones de SAFE usen la misma regla, con un selector
**Mes · YTD · MAT**. Hoy cada pantalla compara distinto: con el registro anterior (aunque
falten meses), con el mes anterior o con dos periodos elegidos a mano.

## Decisiones del usuario

1. El mes se compara con el **mismo mes del año anterior**.
2. Si falta historial, **no se muestra el acumulado**; se dice qué falta. Nunca un parcial.
3. Los indicadores **se recalculan** según la vista. El semáforo y el puntaje de salud
   siguen usando el último cierre mensual, y se rotula así.
4. **Un selector** por pantalla, no las tres cifras a la vez.

## Reglas de cálculo

Con cierre en el mes M del año A:

| Vista | Periodo actual | Comparación |
|---|---|---|
| Mes | M de A | M de A−1 |
| YTD | enero–M de A | enero–M de A−1 |
| MAT | 12 meses que terminan en M de A | los 12 meses anteriores a esos |

- **Se suman:** ingresos, costos, gastos, impuesto, flujos y demás datos del periodo.
- **No se suman:** activos, pasivos y patrimonio. Se usa el saldo al cierre de M, contra el
  saldo de M de A−1. Vale igual para las tres vistas.
- **Indicadores:** se aplica la fórmula vigente a los datos así reunidos; nunca se suman ni
  promedian los indicadores de cada mes.
- **Días de cobro (GES_04):** su fórmula supone 30 días. En YTD y MAT se multiplica por el
  número de meses; de lo contrario, 12 meses de ventas darían un plazo 12 veces menor.
- **Meses exigidos:** todos los del periodo, con cierre confirmado. Un mes declarado "sin
  actividad" cuenta como cargado, con valor cero. Los huecos no se saltan.
- **Variación:** (actual − anterior) / |anterior|. Si el anterior es cero, se muestra solo la
  diferencia. Los indicadores en porcentaje varían en puntos porcentuales (pp).

### Qué se ve cuando falta historial

| Caso | Pantalla |
|---|---|
| Falta un mes del periodo actual | Sin cifra: "Te faltan 6 meses para ver el MAT" y cuáles |
| Está el actual, falta el anterior | Cifra sin flecha: "Sin datos de nov 2025 para comparar" |
| Completo | Cifra con flecha y "vs. nov 2025", "vs. ene–nov 2025" o "vs. dic 2024–nov 2025" |

## Pantallas

- **Dashboard de empresa:** selector arriba. Cambian ingresos y utilidad neta; el capital de
  trabajo gana su variación interanual. El próximo vencimiento no cambia.
- **Estados financieros:** las tarjetas y la cascada siguen el selector. El gráfico mantiene
  barras mensuales; su columna "vs. mes anterior" pasa a "vs. mismo mes del año anterior".
- **Indicadores (principales y todos):** valor y variación siguen el selector; semáforo
  rotulado "Según el cierre de noviembre de 2026".
- **Comparar periodos y Comparar indicadores:** se conservan los periodos A y B; el selector
  define si cada uno es el mes, el YTD o el MAT que termina ahí. A empieza en el mismo mes
  del año anterior si existe. El benchmark sectorial solo se muestra en Mes.
- **Colaborador:** servicios, horas, tiempo de respuesta y aceptación. Las tasas se calculan
  con los totales del periodo, no promediando meses.
- **Admin:** registros y suscripciones pagadas. Los totales actuales no cambian.
- **Detalle de obligación:** sin selector; el monto se compara con el mismo periodo del año
  anterior.

En colaborador y admin el mes está en curso, así que se compara **hasta el mismo día** del año
anterior (el 29 de febrero se compara con el 28). Si la cuenta, o la plataforma, no existía
durante todo el periodo anterior, no hay variación.

El selector empieza en Mes y recuerda la última elección en ese navegador.

## Enfoques

- **A. Cálculo en el servidor (elegido).** Un módulo único de periodos que usan los paneles y
  las comparaciones. Una sola regla, probada una vez; requiere ampliar la API.
- **B. Cálculo en el navegador.** Menos cambios de API, pero repite las fórmulas en dos lados
  y pueden dar cifras distintas.
- **C. Guardar los acumulados en la base.** Lectura rápida, pero corregir un mes obliga a
  recalcular hasta 24 meses. Innecesario con este volumen.

Los acumulados se calculan al consultar: no hay migración ni cambian los datos guardados.

## Fuera de alcance

- Semáforos con límites propios para YTD o MAT.
- El simulador, la caja y las cifras de ejemplo de la página pública.
- Cargar historial: los datos de meses anteriores los ingresa la empresa.

## Pruebas

- Periodos: enero, cruce de año, huecos, 6, 12 y 24 meses, mes sin actividad.
- Anterior cero o negativo; patrimonio negativo; días de cobro en MAT.
- Semáforo y puntaje idénticos en las tres vistas.
- Pantallas con historial completo, parcial y vacío; selector con teclado y en móvil.
