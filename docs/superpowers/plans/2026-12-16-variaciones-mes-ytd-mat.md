# Variaciones Mes · YTD · MAT — plan

**Objetivo:** una sola regla de comparación en todos los paneles, según
`docs/superpowers/specs/2026-12-16-variaciones-mes-ytd-mat-design.md`.

**Ejecución:** directa en esta sesión, con pruebas antes de cada pieza.

## Tareas

1. **Reglas de fechas** — `backend/app/core/periods.py`: `Vista`, `meses_de(vista, corte)`,
   `un_anio_antes(fecha)`, `rango_en_curso(vista, hoy)`.
   Pruebas: enero, cruce de año, 29 de febrero, 12 meses.
2. **Agregado financiero** — `backend/app/modules/finance/periods.py` y
   `GET /companies/{id}/financial-period-view?vista&corte&referencia`. Los saldos salen del
   cierre; los flujos se suman solo si están todos los meses. En Mes se usan los indicadores
   guardados; en YTD y MAT se aplica la fórmula vigente y los plazos en días se escalan.
3. **Dashboard de empresa** — la referencia del mes pasa a un año antes; la serie trae el
   ingreso del mismo mes del año anterior.
4. **Colaborador y admin** — mismo corte de día; sin comparación si la cuenta o la plataforma
   no existían.
5. **Frontend** — `src/portal/vista/`: selector persistente, rótulos y consulta. Luego
   dashboard, estados financieros, indicadores, comparar, colaborador, admin y obligaciones.
6. **Datos** — `seed_demo.py` con 25 cierres, y los meses que faltan en `empresa@safe.ec`.

## Casos a vigilar

- Hueco en medio del periodo: no se suma el resto.
- Anterior en cero o negativo: sin porcentaje engañoso.
- Mes sin actividad: cuenta como cargado.
- Cambio rápido de vista: no se mezclan respuestas.
- Corte en enero: YTD equivale al mes.
