# Informes Almacén MG

Generador de informes de almacén (mensual, trimestral y anual) en formato **Word (.docx)**, con
gráficos, tablas y conclusiones automáticas, a partir del PDF de movimientos exportado del sistema
(ENERSA / Almacén María Grande).

La aplicación corre **100 % en el navegador**: el PDF nunca se sube a un servidor. Se puede usar
online (GitHub Pages) o abriendo el archivo en la propia computadora.

**Demo / uso:** https://leavera77.github.io/InformesAlmacenMG/

> **Toda la aplicación es un solo archivo: [`index.html`](index.html)** (≈ 2 MB). Incluye el código,
> la biblioteca de lectura de PDF y su worker embebidos: no necesita internet, ni servidor, ni
> instalar nada. Se puede descargar, copiar por pendrive y abrir con doble clic.

---

## Cómo se usa

1. **Subí el PDF** de movimientos (se aceptan los dos formatos de export):
   - `Informe Almacén - <mes> <año>.pdf` (detalle completo: incluye tipo de transacción, centro de
     costo, ubicación, vale).
   - `Informe por tipo de Transacción - <período>.pdf` (detalle resumido).
2. **Elegí el tipo de informe**: Mensual, Trimestral o Anual, y el año / mes / trimestre.
3. Completá empresa, almacén y responsable (opcional) y definí si querés el anexo con el detalle.
4. **Generar vista previa** para ver KPIs y gráficos en pantalla (este paso es obligatorio: hasta
   que no se genera la vista previa, el botón de descarga queda deshabilitado).
5. **Descargar informe DOCX** → se baja el informe listo para Word.

> **Filtrado por período:** elegir un mes, un trimestre o el año filtra **todos** los valores del
> informe (KPIs, gráficos, tablas, anexo y conclusiones). El informe anual cubre enero a diciembre.
> Los meses sin movimientos no se listan en la tabla mensual.

> **¿No descarga?** Después de generar el informe aparece abajo el botón **“Guardar informe DOCX”**:
> usalo si el navegador bloqueó la descarga automática (Chrome muestra un aviso de “descargas
> bloqueadas” en la barra de direcciones y hay que permitirlas). También verificá que abriste la
> versión actual: el pie de página de la app muestra `v1.1`.

## Qué incluye el informe

- Portada con identificación del período, almacén, organización y fecha de emisión.
- Resumen ejecutivo: tarjetas con las corrientes **separadas** (desde Paraná, devoluciones,
  egresos, saldo y movimientos) y tabla de indicadores con recepciones de Paraná, devoluciones,
  ingresos propios y egresos (incluye promedio mensual y relación egreso/ingreso).
- **Tres corrientes de ingreso que nunca se mezclan**: recepciones desde el Almacén Central de
  Paraná, devoluciones de materiales al almacén y recepciones propias del almacén.
- Conclusiones automáticas redactadas en base a los datos del período.
- Análisis gráfico:
  1. Evolución mensual con las tres corrientes de ingreso separadas (desde Paraná, devoluciones,
     ingresos propios) y los egresos.
  2. Saldo acumulado del período.
  3. Distribución por tipo de transacción (dona) **sólo de los movimientos propios del
     almacén**: las recepciones desde Paraná no entran en este gráfico.
  4. Recepciones desde el Almacén Central de Paraná por tipo de transacción (dona aparte).
  5. Egresos por centro de costo (sólo consumos: no incluye las recepciones de Paraná).
  6. Top 5 materiales del almacén por monto movilizado, sin el tránsito de Paraná
     (nombre completo en hasta dos líneas, código del artículo y valor al final de la barra).
  7. Los mismos 5 materiales con su cantidad movida.
- Detalle por período: movimiento mensual, tipo de transacción, centro de costo, ubicación
  geográfica, recepción desde Paraná, **ranking de los 30 materiales de mayor monto total**
  del almacén y unidades de medida. **Todas las tablas incluyen su fila de totales**
  (ingresos, egresos, cantidad y movimientos según corresponda).
- **3.5. Recepción de materiales desde el Almacén Central de Paraná** (sección aparte): los
  movimientos “Rcpción Trnsto Slctud Interna” y “Recepción en Tránsito” son ingresos desde el
  Almacén Central de Paraná y se informan por separado para no distorsionar el análisis de
  consumo. La sección trae indicadores (importe, cantidad, participación en los ingresos,
  movimientos propios del almacén), su propio gráfico top 5 y la tabla de materiales recibidos.
- **3.7. Devoluciones de materiales al almacén**: los ingresos por “Devolucion Gasto” se informan
  aparte (no son recepciones de Paraná): indicadores, total devuelto y detalle por material.
- **3.6. Ranking de materiales movilizados del almacén** (30 materiales, por monto total):
  excluye el tránsito desde Paraná, porque esos materiales no se consumen en la zona.
- **3.4. Movimiento por ubicación geográfica**: las áreas 1551-María Grande, 1554-Santa Elena,
  1555-Bovril, 1552-Viale y 1553-Hernandarias; las recepciones de Paraná (que no tienen área
  asignada, código `0000-No Aplicable`) se muestran como *Sin ubicación (recepción desde Paraná)*
  y se detallan en el punto 3.5.
- Anexo opcional con las **20 salidas de mayor importe** del período (consumos, proyectos, obras,
  ventas y materiales para EMPAS), ordenadas por Total de mayor a menor; entran completas en una
  página. **No incluye recepciones desde Paraná ni devoluciones**, que están en los puntos 3.5 y 3.7.
- Encabezado en todas las páginas: **Almacén María Grande - ENERSA - (mes / trimestre / año)**.
- Pie de página con numeración: **Página X de Y**.

Los gráficos son SVG generados por la propia aplicación (sin librerías externas) y se incrustan en
el DOCX como imágenes PNG, por lo que el Word queda autocontenido.

## Cómo se leen los PDF

El PDF es un reporte de texto posicionado, no una tabla real. El parser
(`src/extract.js`):

1. Agrupa los textos por coordenada Y (una fila = un renglón).
2. Detecta la línea de encabezado y deduce la posición de cada columna.
3. Toma la zona numérica (entre *Unidad* y *Fecha*) por posición y orden, sin depender de que cada
   importe caiga exactamente en su columna (los importes vienen alineados a la derecha).
4. Reconstruye signo, cantidad, costo unitario y total, y valida que `cantidad × costo ≈ total`.

Controles automáticos incluidos en las pruebas (`test/`): los 4.189 movimientos de los PDF de
ejemplo dan exactamente el mismo total ($ 21.016.004,06) por los dos caminos, y cada fila cierra con
`cantidad × costo unitario = total`.

## Desarrollo

```bash
npm install
npm run build     # genera docs/ (app.js, index.html y worker de pdf.js)
npm run dev        # build + servidor local en http://localhost:8080
npm test           # prueba de extracción y agregaciones en Node
```

Estructura:

```
index.html            ← la página (build autocontenido, es lo único que se publica)
build.mjs             empaqueta src/ + pdf.js en ese único archivo
src/extract.js        parseo del PDF (pdf.js) → movimientos
src/aggregate.js      KPIs, series, rankings y conclusiones automáticas
src/charts.js         gráficos SVG (y conversión a PNG para el DOCX)
src/docx-builder.js   armado del documento Word (docx)
src/app.js            interfaz: carga, selección de período, vista previa y descarga
src/index.html        maqueta de la página
examples/             PDF de ejemplo e informes generados con la app
test/                 pruebas y scripts de verificación
```

### Publicación

El sitio es un único archivo: `index.html` en la raíz del repositorio.

- **GitHub Pages:** Settings → Pages → *Deploy from a branch* → rama `main`, carpeta `/ (root)`.
  Queda online en `https://leavera77.github.io/InformesAlmacenMG/` (el `index.html` se sirve solo).
- **Sin internet:** descargá `index.html`, abrilo con doble clic y listo.
- **Automático con Actions (opcional):** requiere un token con permiso `workflow`; un workflow
  mínimo sería `npm ci && npm run build` y publicar la raíz. No es necesario para Pages.

### Pruebas

```bash
npm test          # extrae el PDF de examples/ y valida totales, gráficos y agregaciones
node test/check-meses.mjs   # compara mes por mes, trimestres y año contra un cálculo independiente
node test/e2e-auditoria.mjs # genera el DOCX de los 17 períodos y audita sus valores contra
                            # una referencia calculada con otro parser (test/referencia.py);
                            # controla rankings (almacén y Paraná), anexo y totales
node test/gen-ejemplos.mjs  # regenera los tres informes de examples/ (mensual, trimestral, anual)
npm run e2e # abre index.html en un navegador real, sube el PDF y genera el DOCX
```

## Notas

- Los importes se muestran en pesos argentinos con formato es-AR.
- Ingresos = movimientos con importe positivo (recepciones y devoluciones); egresos = importes
  negativos (consumos, proyectos y salidas).
- Si el PDF es el resumen “por tipo de transacción”, no trae centro de costo ni tipo de
  transacción; la app lo advierte y agrupa esos movimientos como *Recepción / ingreso* o
  *Salida / egreso* según el signo. Con el “Informe Almacén” se obtiene el análisis completo.
