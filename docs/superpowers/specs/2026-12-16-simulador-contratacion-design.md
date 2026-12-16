# Simulador de contratación de personal: cálculo mes a mes

Estado: aprobado por Dylan · 2026-12-16

## Para qué

Que una empresa vea, antes de contratar, si le conviene y cuánto dinero necesita cada mes, con costos laborales de Ecuador lo más cercanos posible a la realidad.

**Lo que pidió Dylan**
- Incluir utilidades, fondos de reserva, décimos y su efecto en el tiempo simulado.
- Elegir si el aporte personal al IESS lo paga la empresa o se descuenta al colaborador.
- Que contratar por 1 año y por 2 años se vea distinto (fondos de reserva).
- Responder a las dos preguntas: "¿me conviene?" y "¿cuánto necesito cada mes?".
- Desglose por rubros, con la línea visual del proyecto.
- No cargar el SBU de USD 500 mientras no sea oficial.

**Fracaso aunque funcione:** totales que no cuadran con el desglose, o un promedio que vuelva a esconder el salto del mes 13.

## Enfoques

1. **Cálculo mensual en el servidor (elegido por Dylan).** Permite calendario, picos de pago y mes de recuperación. Las fórmulas de este escenario dejan de editarse desde administración.
2. Ampliar las fórmulas actuales. Siguen editables, pero solo dan totales.
3. Calcular en el navegador. Descartado: el resultado guardado debe salir del servidor.

## Datos que ingresa la empresa

Se mantienen: número de contrataciones, sueldo, meses a simular, reclutamiento, otros beneficios, ingreso adicional esperado y meses hasta productividad plena. El rango de meses pasa de 12–24 a **12–36**.

| Dato nuevo | Opciones | Valor inicial |
|---|---|---|
| Aporte personal al IESS (9,45 %) | Se descuenta al colaborador / Lo asume la empresa | Se descuenta |
| Pago de los décimos | Cada mes / Acumulados | Cada mes (regla general de los arts. 111 y 113) |
| Mes de ingreso | De 1 a 12 meses desde hoy | Próximo mes |
| Meses trabajados antes en la empresa | 0 o más | 0 |
| ¿La empresa reparte utilidades? | Sí / No | Según si lleva contabilidad |

La región del décimo cuarto sale de la provincia de la empresa. Si falta, se usa Sierra y se avisa en el resultado.

## Reglas de cálculo

`S` = sueldo. `R` = remuneración: `S`, o `S × 1,0945` si la empresa asume el aporte personal (art. 95).

| Rubro | Costo por persona | Cuándo se paga |
|---|---|---|
| Sueldo | `S` | Cada mes (si hay descuento, el neto es `S × 0,9055`) |
| Aporte patronal IESS | `S × 11,15 %` | Mes siguiente |
| IECE y SECAP | `S × 1 %` | Mes siguiente |
| Aporte personal asumido | `S × 9,45 %`, solo si lo asume la empresa | Mes siguiente |
| Décimo tercero | `R / 12` | Cada mes, o en diciembre (período dic–nov) |
| Décimo cuarto | `SBU / 12` | Cada mes; o marzo en Costa e Insular (mar–feb), agosto en Sierra y Amazonía (ago–jul) |
| Fondos de reserva | `R × 8,33 %` desde el mes 13 de servicio; cuentan los meses trabajados antes | Cada mes |
| Otros beneficios | Valor ingresado | Cada mes |
| Reclutamiento | Valor ingresado, una sola vez | Primer mes |
| Utilidades | 15 % de la ganancia adicional de cada año calendario, si es positiva | Abril del año siguiente |

- El aporte personal descontado se paga al IESS al mes siguiente, pero no es un costo extra: ya está dentro del sueldo.
- El reclutamiento es un total, no se multiplica por persona (como hoy).
- El ingreso sube en línea recta hasta la productividad plena, como hoy.
- El **costo** se registra en el mes en que se genera; el **calendario** muestra cuándo sale el dinero. Lo generado y aún no pagado al final aparece como "Queda por pagar".
- Control: `pagos del calendario + queda por pagar = costo total = suma de rubros`.
- **Mes de recuperación:** primer mes desde el cual el ingreso acumulado cubre el costo acumulado hasta el final. Si no ocurre: "No se recupera en el periodo".
- Se calcula con precisión decimal. Cada rubro se lleva a centavos sobre su acumulado, para que todas las sumas cuadren exactas.

### Valores de control

Sueldo y SBU de USD 482, una persona, sin otros costos, ingresos ni utilidades:

| Aporte personal | Año 1 | Año 2 | De ello, fondos de reserva | Total 24 meses |
|---|---|---|---|---|
| Descontado | 7.450,76 | 7.932,56 | 481,81 | 15.383,32 |
| Asumido | 8.042,90 | 8.570,23 | 527,34 | 16.613,13 |

A 12 meses, los fondos de reserva son 0 en ambos casos.

## Resultado en pantalla

```
┌ Impacto neto ────────────┐ ┌ Se recupera en ───┐
│ $ X en 24 meses          │ │ Mes N             │
└──────────────────────────┘ └───────────────────┘
┌ Desglose por rubros ───────────────────────────┐
│ Rubro               Año 1     Año 2     Total  │
│ Sueldo                …         …         …    │
│ Aporte patronal       …         …         …    │
│ Décimo tercero        …         …         …    │
│ Fondos de reserva   $0,00    $481,81   $481,81 │
│ …                                              │
│ Total                 …         …         …    │
└────────────────────────────────────────────────┘
┌ Dinero que necesitas cada mes ─────────────────┐
│ barras por mes, con los picos señalados        │
│ Mes más alto: …   Queda por pagar: …           │
└────────────────────────────────────────────────┘
┌ Lo que recibe el colaborador ──────────────────┐
│ Neto mensual · desde el mes 13                 │
└────────────────────────────────────────────────┘
```

- Reutiliza `Card`, `AyudaInfo`, `formatUSD`, los gráficos de `portal/viz` y los colores actuales. Funciona en móvil, modo oscuro y "Exportar PDF".
- Cada rubro tiene una ayuda corta en lenguaje sencillo. Los rubros que no aplican no se muestran, salvo fondos de reserva: con 12 meses aparece en $0 y explica que empieza en el mes 13.
- Las opciones se muestran con sus nombres, nunca como 0 o 1, también en "Valores usados".

## Cómo encaja en el código

- Nuevo módulo en `backend/app/modules/simulations/` con el cálculo puro, sin base de datos. `execution.py` lo llama solo para `CONTRATACION_PERSONAL`.
- Las fórmulas guardadas de sus cuatro resultados pasan a ser una referencia al valor calculado, para conservar la trazabilidad actual. La API rechaza cambiarlas.
- Las opciones se guardan como números 0/1, porque el escenario solo admite datos numéricos.
- Una migración agrega a `simulacion` una columna JSON opcional con desglose y calendario, crea las variables nuevas y actualiza rangos y fórmulas. Incluye reversión.
- La respuesta de la API añade ese detalle como campo opcional. Se regeneran los tipos del frontend y se incluye en la exportación de datos de la cuenta.
- Tasas, región y fuentes quedan guardadas en cada simulación.
- **Las simulaciones ya guardadas no cambian** y se muestran como hoy.

## Pruebas

- Cálculo puro: valores de control; 12, 13, 24 y 36 meses; antigüedad previa; ambas regiones; décimos mensuales y acumulados; utilidades; mes de recuperación; y el control de suma.
- API: ejecutar, guardar y releer; simulación antigua sin detalle; opciones inválidas.
- Pantalla: opciones, desglose, calendario y simulación antigua. Se actualiza la prueba e2e.

## Fuera de alcance

- SBU de 2027. Todo el periodo usa el SBU vigente al ejecutar. **El 1 de enero de 2027 el escenario se bloqueará hasta que un administrador cargue el valor oficial.**
- Despido, desahucio, horas extra, jornada parcial, salario digno, mínimos sectoriales, impuesto a la renta e incentivos tributarios.
- Vacaciones como rubro: el sueldo de esos días ya está incluido.
- Regímenes especiales, como artesanos calificados y construcción.

## Supuestos por confirmar con un contador

- El aporte personal asumido no genera a su vez aportes al IESS. No encontré una norma que lo aclare; si los generara, el costo subiría un poco.
- El 1 % de IECE y SECAP consta en prensa y guías de 2026 que citan el Código Monetario (disposición general décima primera); no leí el texto oficial.
- Un año con pérdida adicional no reduce las utilidades a repartir. Es un criterio prudente.

## Fuentes

- [Código del Trabajo](https://www.ecuadorencifras.gob.ec/LOTAIP/2017/DIJU/diciembre/LA2_OCT_DIJU_CODIGO%20TRABAJO.pdf), arts. 95, 97, 111, 113, 196, 197 y 201 (compilación de 2017)
- [Tasas de aportación del IESS](https://www.iess.gob.ec/documents/13718/54965/Tasasdeaportacion.pdf): 9,45 % y 11,15 %
- [1 % de IECE y SECAP](https://www.expreso.ec/economia-y-negocios/iess-secap-dicen-proyectos-ley-afectaria-afiliados-279777.html)
- [Fondos de reserva, IESS](https://www.iess.gob.ec/es/sala-de-prensa/-/asset_publisher/4DHq/content/trabajadores-del-sector-publico-y-privado-tienen-derecho-a-fondo-de-reserva/10174)
- [Utilidades: anulación del tope de 24 SBU](https://nmslaw.com.ec/blog/2018/03/26/corte-constitucional-declaro-inconstitucional-techo-utilidades/)
- [Utilidades de 2026: plazo y quién reparte](https://www.elcomercio.com/actualidad/negocios/utilidades-en-ecuador-2027-quienes-reciben-el-15-y-como-se-reparte/)
