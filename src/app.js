import * as pdfjsLib from 'pdfjs-dist';
import { extractMovimientos, MESES_NOMBRE, MESES_CORTO } from './extract.js';
import {
  filtrar, construirResumen, comentariosAuto, rangoDePeriodo, etiquetaPeriodo, periodoLargo,
  money, money0, num, serieMensual, totales, esRecepcionParana,
} from './aggregate.js';
import {
  chartSerieMensual, chartTorta, chartBarrasHoriz, chartSaldoAcumulado, svgAPng,
} from './charts.js';
import { construirDocx } from './docx-builder.js';

// El worker de pdf.js viaja embebido en index.html (ver build.mjs): se crea un
// Blob para que la app funcione incluso abriendo el archivo con doble clic.
function configurarWorker() {
  const nodo = document.getElementById('pdfjs-worker');
  if (!nodo) return;
  const url = URL.createObjectURL(new Blob([nodo.textContent], { type: 'text/javascript' }));
  pdfjsLib.GlobalWorkerOptions.workerSrc = url;
}
configurarWorker();

const $ = (id) => document.getElementById(id);

const estado = {
  docxBlob: null,
  docxNombre: '',
  movimientos: null,
  archivo: null,
  tipo: 'mensual',
  resumen: null,
  charts: {},
  generando: false,
};

// --------------------------------------------------------------- carga PDF
function formatBytes(b) {
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${(b / 1024 / 1024).toFixed(1)} MB`;
}

async function procesarArchivo(file) {
  estado.archivo = file;
  estado.movimientos = null;
  $('btnGenerar').disabled = true;
  $('btnDocx').disabled = true;
  $('preview').innerHTML = '';
  $('warnings').innerHTML = '';
  $('barWrap').classList.remove('hidden');
  $('status').textContent = `Leyendo ${file.name} (${formatBytes(file.size)})…`;
  $('genStatus').textContent = 'Paso 2 de 2 · Primero generá la vista previa para habilitar la descarga.';

  try {
    configurarWorker(); // refuerzo: el worker viaja inline en index.html
    const buf = await file.arrayBuffer();
    const t0 = performance.now();
    const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    const { movimientos, avisos, paginas } = await extractMovimientos(pdf, {
      onProgress: (pct, p, total) => {
        $('bar').style.width = `${pct}%`;
        $('status').textContent = `Procesando página ${p} de ${total}…`;
      },
    });
    const seg = ((performance.now() - t0) / 1000).toFixed(1);
    if (!movimientos.length) {
      throw new Error(
        'No se encontraron movimientos. Verificá que el PDF sea el export de movimientos de almacén (con las columnas Artículo, Descripción, Fecha…).'
      );
    }
    estado.movimientos = movimientos;
    $('status').textContent =
      `✔ ${num(movimientos.length)} movimientos leídos de ${paginas} páginas en ${seg} s. ` +
      'Elegí el período y presioná “Generar vista previa”.';
    if (estado.movimientos.length > 3000) {
      avisos.push('Con más de 3.000 movimientos el anexo de detalle puede ocupar cientos de páginas en Word.');
    }
    if (avisos.length) {
      $('warnings').innerHTML = `<div class="warn">${avisos.join('<br>')}</div>`;
    }
    prepararPeriodos();
    $('btnGenerar').disabled = false;
  } catch (e) {
    console.error(e);
    $('status').textContent = '✖ No se pudo leer el PDF.';
    $('warnings').innerHTML = `<div class="warn">${e.message || e}</div>`;
  }
}

// ------------------------------------------------------------- períodos
function prepararPeriodos() {
  const movs = estado.movimientos;
  const anios = [...new Set(movs.map((m) => m.fecha.y))].sort();
  const anioSel = $('anio');
  anioSel.innerHTML = anios.map((a) => `<option value="${a}">${a}</option>`).join('');
  // año por defecto: el de la última fecha registrada
  const ultimo = movs.reduce((a, b) => (b.fecha.y > a.fecha.y ? b : a), movs[0]);
  anioSel.value = String(ultimo.fecha.y);
  actualizarMeses();
}

function actualizarMeses() {
  const anio = parseInt($('anio').value, 10);
  const movs = estado.movimientos || [];
  const meses = [...new Set(movs.filter((m) => m.fecha.y === anio).map((m) => m.fecha.m))].sort((a, b) => a - b);
  const anioTodas = [...new Set(movs.map((m) => m.fecha.y))];
  const ultimo = movs.reduce((a, b) => (b.fecha.y > a.fecha.y ? b : a), movs[0]);
  const mesDefault = anio === ultimo.fecha.y && meses.includes(ultimo.fecha.m) ? ultimo.fecha.m : meses[meses.length - 1];
  $('mes').innerHTML = (meses.length ? meses : [...Array(12).keys()])
    .map((m) => `<option value="${m}" ${m === mesDefault ? 'selected' : ''}>${MESES_NOMBRE[m]}</option>`)
    .join('');
  if (anio === ultimo.fecha.y) {
    const t = Math.floor(ultimo.fecha.m / 3) + 1;
    $('trim').value = String(t);
  }
}

// -------------------------------------------------------------- render
function renderKpis(r) {
  return `
  <div class="kpis">
    <div class="kpi"><div class="l">Desde Paraná</div><div class="v">$ ${money0(r.parana.ingresos)}</div></div>
    <div class="kpi gris"><div class="l">Devoluciones</div><div class="v">$ ${money0(r.devolucion.ingresos)}</div></div>
    <div class="kpi n"><div class="l">Egresos</div><div class="v">$ ${money0(r.egresos)}</div></div>
    <div class="kpi ${r.saldo >= 0 ? 'g' : 'n'}"><div class="l">Saldo del período</div><div class="v">$ ${money0(r.saldo)}</div></div>
    <div class="kpi gris"><div class="l">Movimientos</div><div class="v">${num(r.movimientos)}</div></div>
    <div class="kpi gris"><div class="l">Artículos</div><div class="v">${num(r.articulos)}</div></div>
  </div>`;
}

function tablaHtml(cols, filas, totales = null) {
  const head = `<tr>${cols.map((c) => `<th class="${c.r ? 'r' : ''}">${c.t}</th>`).join('')}</tr>`;
  const body = filas.map((f) => `<tr>${f.map((v, i) => `<td class="${cols[i].r ? 'r' : ''}">${v}</td>`).join('')}</tr>`).join('');
  const foot = totales
    ? `<tfoot><tr>${totales.map((v, i) => `<td class="${cols[i].r ? 'r' : ''}">${v}</td>`).join('')}</tr></tfoot>`
    : '';
  return `<table class="tbl"><thead>${head}</thead><tbody>${body}</tbody>${foot}</table>`;
}

function renderPreview(r, charts) {
  const op = estado;
  const mesRows = r.serieMensual.filter((d) => d.movs > 0).map((d) => [
    d.etiqueta.replace(/^(\w)/, (m) => m.toUpperCase()),
    `$ ${money0(d.parana)}`,
    `$ ${money0(d.devolucion)}`,
    `$ ${money0(d.propio)}`,
    `$ ${money0(d.egreso)}`,
    `$ ${money0(d.ingreso - d.egreso)}`,
    num(d.movs),
  ]);

  $('preview').innerHTML = `
  <section class="card">
    <div class="step"><span class="num">3</span><h2>Vista previa · ${r.periodo}</h2></div>
    ${renderKpis(r)}
    <div class="chartbox">${charts.serie}</div>
    <div class="split">
      <div class="chartbox">${charts.torta}</div>
      <div class="chartbox">${charts.tortaParana}</div>
      <div class="chartbox">${charts.centro}</div>
    </div>
    <h3 style="font-size:14px;color:var(--azul-osc);margin:20px 0 0">Movimiento mensual</h3>
    ${tablaHtml(
      [
        { t: 'Mes' }, { t: 'Desde Paraná', r: 1 }, { t: 'Devoluciones', r: 1 },
        { t: 'Ingresos propios', r: 1 }, { t: 'Egresos', r: 1 }, { t: 'Saldo', r: 1 }, { t: 'Mov.', r: 1 },
      ],
      mesRows,
      ['TOTAL', `$ ${money0(r.parana.ingresos)}`, `$ ${money0(r.devolucion.ingresos)}`,
       `$ ${money0(r.propio.ingresos)}`, `$ ${money0(r.egresos)}`, `$ ${money0(r.saldo)}`, num(r.movimientos)]
    )}
    <h3 style="font-size:14px;color:var(--azul-osc);margin:22px 0 0">Por tipo de transacción</h3>
    ${tablaHtml(
      [{ t: 'Tipo' }, { t: 'Ingresos', r: 1 }, { t: 'Egresos', r: 1 }, { t: 'Mov.', r: 1 }],
      r.porTipo.map((x) => [x.nombre, `$ ${money0(x.ingreso)}`, `$ ${money0(x.egreso)}`, num(x.movs)])
    )}
    ${
      r.parana.movimientos
        ? `<h3 style="font-size:14px;color:var(--azul-osc);margin:22px 0 0">Recepción desde el Almacén Central de Paraná</h3>
    <p style="font-size:13px;color:#5b6b7b;margin:6px 0 0">Materiales ingresados al Almacén María Grande por “Rcpción Trnsto Slctud Interna” y “Recepción en Tránsito”. Se muestran aparte del consumo del almacén.</p>
    <div class="kpis" style="margin-top:10px">
      <div class="kpi"><div class="l">Ingresado desde Paraná</div><div class="v">$ ${money0(r.parana.ingresos)}</div></div>
      <div class="kpi gris"><div class="l">Movimientos</div><div class="v">${num(r.parana.movimientos)}</div></div>
      <div class="kpi gris"><div class="l">Artículos</div><div class="v">${num(r.parana.articulos)}</div></div>
      <div class="kpi gris"><div class="l">% de los ingresos</div><div class="v">${r.ingresos ? ((r.parana.ingresos / r.ingresos) * 100).toFixed(1) : '0'}%</div></div>
    </div>
    <div class="chartbox">${charts.parana}</div>
    <h3 style="font-size:14px;color:var(--azul-osc);margin:22px 0 0">Materiales recibidos desde Paraná (por monto)</h3>
    ${tablaHtml(
      [{ t: '#' }, { t: 'Artículo' }, { t: 'Descripción' }, { t: 'Un.' }, { t: 'Cantidad', r: 1 }, { t: 'Monto', r: 1 }],
      r.parana.top.map((x, i) => [String(i + 1), x.articulo, x.descripcion, x.unidad, num(x.cantidad), `$ ${money0(x.monto)}`])
    )}
`
        : `<h3 style="font-size:14px;color:var(--azul-osc);margin:22px 0 0">Recepción desde el Almacén Central de Paraná</h3>
    <p style="font-size:13px;color:#5b6b7b;margin:6px 0 0;font-style:italic">En este período no se registraron recepciones desde el Almacén Central de Paraná: todos los movimientos listados son propios del almacén.</p>`
    }
    ${
      r.devolucion.movimientos
        ? `<h3 style="font-size:14px;color:var(--azul-osc);margin:22px 0 0">Devoluciones de materiales al almacén</h3>
    <p style="font-size:13px;color:#5b6b7b;margin:6px 0 0">Materiales que vuelven de las áreas (“Devolucion Gasto”). No son recepciones del Almacén Central de Paraná: se muestran por separado.</p>
    <div class="kpis" style="margin-top:10px">
      <div class="kpi gris"><div class="l">Devuelto</div><div class="v">$ ${money0(r.devolucion.ingresos)}</div></div>
      <div class="kpi gris"><div class="l">Movimientos</div><div class="v">${num(r.devolucion.movimientos)}</div></div>
      <div class="kpi gris"><div class="l">Artículos</div><div class="v">${num(r.devolucion.articulos)}</div></div>
    </div>`
        : ''
    }
    <h3 style="font-size:14px;color:var(--azul-osc);margin:22px 0 0">Por centro de costo</h3>
    ${tablaHtml(
      [{ t: 'Centro de costo' }, { t: 'Ingresos', r: 1 }, { t: 'Egresos', r: 1 }, { t: 'Mov.', r: 1 }],
      r.porCentro.map((x) => [x.nombre, `$ ${money0(x.ingreso)}`, `$ ${money0(x.egreso)}`, num(x.movs)])
    )}
    <h3 style="font-size:14px;color:var(--azul-osc);margin:22px 0 0">Ranking de materiales movilizados del almacén (sin Paraná, por monto)</h3>
    ${tablaHtml(
      [{ t: '#' }, { t: 'Artículo' }, { t: 'Descripción' }, { t: 'Un.' }, { t: 'Cantidad', r: 1 }, { t: 'Monto', r: 1 }],
      r.topMonto.map((x, i) => [String(i + 1), x.articulo, x.descripcion, x.unidad, num(x.cantidad), `$ ${money0(x.monto)}`])
    )}
    <h3 style="font-size:14px;color:var(--azul-osc);margin:22px 0 0">Conclusiones automáticas</h3>
    <ul class="notes">${r.comentarios.map((c) => `<li>${c}</li>`).join('')}</ul>
  </section>`;
}

// ------------------------------------------------------------- eventos
function calcular() {
  const tipo = estado.tipo;
  const anio = parseInt($('anio').value, 10);
  const mes = parseInt($('mes').value, 10);
  const trim = parseInt($('trim').value, 10);
  const { desde, hasta } = rangoDePeriodo(tipo, anio, trim, mes);
  const movs = filtrar(estado.movimientos, { desde, hasta });
  const r = construirResumen(movs, {
    desde, hasta, periodo: etiquetaPeriodo(tipo, anio, trim, mes),
  });
  const rangoAnio = rangoDePeriodo('anual', anio, 1, 0);
  const base = construirResumen(estado.movimientos, {
    desde: rangoAnio.desde, hasta: rangoAnio.hasta, periodo: `Año ${anio}`,
  });
  r.comentarios = comentariosAuto(r, base);
  return { r, movs, tipo, anio, mes, trim };
}

async function generar() {
  if (!estado.movimientos || estado.generando) return;
  $('btnGenerar').disabled = true;
  $('btnDocx').disabled = true;
  $('genStatus').textContent = 'Calculando y dibujando gráficos…';
  await new Promise((r) => setTimeout(r, 20));
  try {
    const { r, movs, tipo, anio, mes, trim } = calcular();
    if (!r.movimientos) {
      $('preview').innerHTML = `<section class="card"><div class="warn">No hay movimientos registrados en el período seleccionado (${r.periodo}). Elegí otro mes, trimestre o año.</div></section>`;
      $('genStatus').textContent = 'Elegí otro período: no hay movimientos en el seleccionado.';
      $('btnDocx').disabled = true;
      return;
    }
    estado.resumen = r;
    estado.movsPeriodo = movs;
    estado.sel = { tipo, anio, mes, trim };

    const svg = {
      serie: chartSerieMensual(r.serieMensual),
      saldo: chartSaldoAcumulado(r.serieMensual),
      // dona de los movimientos propios del almacén (sin las recepciones de Paraná)
      torta: chartTorta(r.porTipoAlmacen, {
        tituloTxt: 'Distribución por tipo de transacción',
        sub: 'Sólo movimientos propios del almacén María Grande, sin las recepciones desde Paraná',
      }),
      // dona exclusiva del tránsito desde el Almacén Central de Paraná
      tortaParana: chartTorta(r.parana.porTipo, {
        tituloTxt: 'Recepciones desde el Almacén Central de Paraná',
        sub: 'Ingresos por tipo de transacción (se informan aparte del almacén)',
      }),
      centro: chartBarrasHoriz(r.porCentro.filter((x) => x.egreso > 0)
        .map((x) => ({ nombre: x.nombre, monto: x.egreso }))
        .sort((a, b) => b.monto - a.monto), {
        tituloTxt: 'Egresos por centro de costo', sub: 'Sólo consumos del período',
      }),
      parana: chartBarrasHoriz(r.parana.topGrafico, {
        tituloTxt: 'Top 5 materiales recibidos desde Paraná',
        sub: 'Ingresos al almacén desde el Almacén Central de Paraná (por monto)',
      }),
      topMonto: chartBarrasHoriz(r.topMontoGrafico, {
        tituloTxt: 'Top 5 materiales del almacén por monto',
        sub: 'Sin las recepciones desde Paraná (de mayor a menor)',
      }),
      topCant: chartBarrasHoriz(r.topMontoGrafico, {
        tituloTxt: 'Top 5 materiales del almacén: cantidad movida',
        sub: 'Mismos materiales del ranking por monto',
        campo: 'cantidad', unidad: 'u',
      }),
    };
    estado.chartsSvg = svg;
    renderPreview(r, svg);
    $('btnDocx').disabled = false;
    $('genStatus').textContent = '✔ Vista previa lista. Ya podés descargar el informe en Word.';
    $('preview').scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (e) {
    console.error(e);
    $('genStatus').textContent = `✖ Error al generar la vista previa: ${e.message}`;
  } finally {
    $('btnGenerar').disabled = false;
  }
}

function guardarBlob(blob, nombre) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.rel = 'noopener';
  a.target = '_self';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

function ofrecerDescargaManual(blob, nombre) {
  estado.docxBlob = blob;
  estado.docxNombre = nombre;
  const caja = $('descargaManual');
  const btn = $('btnGuardar');
  btn.disabled = false;
  caja.style.display = 'block';
  caja.classList.remove('hidden');
  caja.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function descargarDocx() {
  if (estado.generando) return;
  if (!estado.resumen) {
    $('genStatus').textContent =
      '⚠ Todavía no hay informe generado: presioná primero “Generar vista previa”.';
    return;
  }
  estado.generando = true;
  $('btnDocx').disabled = true;
  $('genStatus').textContent = 'Armando los gráficos y el documento Word…';
  const esperar = () => new Promise((r) => setTimeout(r, 30));
  try {
    await esperar();
    const svg = estado.chartsSvg;
    const charts = {
      serie: await svgAPng(svg.serie),
      saldo: await svgAPng(svg.saldo),
      tipo: await svgAPng(svg.torta),
      tipoParana: await svgAPng(svg.tortaParana),
      centro: await svgAPng(svg.centro),
      topMonto: await svgAPng(svg.topMonto),
      topCant: await svgAPng(svg.topCant),
    };
    const tipoTxt = { mensual: 'Mensual', trimestral: 'Trimestral', anual: 'Anual' }[estado.sel.tipo];
    const blob = await construirDocx({
      resumen: estado.resumen,
      charts,
      opciones: {
        cabecera: {
          empresa: $('empresa').value.trim() || 'ENERSA',
          almacen: $('almacen').value.trim() || 'Almacén María Grande',
          responsable: $('responsable').value.trim(),
          tipoInforme: tipoTxt,
          periodoLargo: periodoLargo(estado.sel.tipo, estado.sel.anio, estado.sel.trim, estado.sel.mes),
          titulo: 'Informe de Almacén',
          organizacion: estado.resumen.porOrg[0]?.nombre || '',
          archivo: estado.archivo ? estado.archivo.name : '',
        },
        incluirDetalle: $('anexo').checked,
        // detalle: sólo las salidas propias del almacén (se excluyen las recepciones
        // desde el Almacén Central de Paraná), ordenadas por importe de mayor a menor
        detalle: estado.movsPeriodo
          .filter((m) => !esRecepcionParana(m) && m.total < 0)
          .sort((a, b) => Math.abs(b.total) - Math.abs(a.total)),
        limiteDetalle: 20,
      },
    });
    const nombre = `Informe Almacen ${estado.sel.tipo} - ${estado.resumen.periodo}.docx`;
    estado.docxBlob = blob;
    estado.docxNombre = nombre;
    guardarBlob(blob, nombre);
    $('genStatus').textContent =
      `✔ Informe generado (${formatBytes(blob.size)}): ${nombre}. Si el navegador no lo guardó, ` +
      'usá el botón “Guardar informe DOCX” que aparece abajo.';
    // el navegador no informa si el guardado se concreto: se deja el boton
    // disponible por si el archivo no aparecio en Descargas.
    ofrecerDescargaManual(blob, nombre);
  } catch (e) {
    console.error(e);
    $('genStatus').textContent = `✖ Error al generar el DOCX: ${e.message}`;
  } finally {
    estado.generando = false;
    $('btnDocx').disabled = false;
  }
}

// --------------------------------------------------------------- init
const drop = $('drop');
drop.addEventListener('click', () => $('file').click());
drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => {
  e.preventDefault();
  drop.classList.remove('over');
  const f = e.dataTransfer.files?.[0];
  if (f) procesarArchivo(f);
});
$('file').addEventListener('change', (e) => {
  const f = e.target.files?.[0];
  if (f) procesarArchivo(f);
});

$('tipoChips').addEventListener('click', (e) => {
  const b = e.target.closest('.chip');
  if (!b) return;
  estado.tipo = b.dataset.tipo;
  [...$('tipoChips').children].forEach((c) => c.classList.toggle('on', c === b));
  $('wrapMes').classList.toggle('hidden', estado.tipo !== 'mensual');
  $('wrapTrim').classList.toggle('hidden', estado.tipo !== 'trimestral');
});
$('anio').addEventListener('change', () => { if (estado.movimientos) actualizarMeses(); });
$('btnGenerar').addEventListener('click', generar);
$('btnDocx').addEventListener('click', descargarDocx);
$('btnGuardar').addEventListener('click', () => {
  if (estado.docxBlob) guardarBlob(estado.docxBlob, estado.docxNombre);
});
