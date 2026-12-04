// Construcción del informe en formato DOCX (A4 vertical, con gráficos PNG).
import {
  Document, Packer, Paragraph, TextRun, ImageRun, Table, TableRow, TableCell,
  WidthType, AlignmentType, BorderStyle, ShadingType, VerticalAlign,
  Header, Footer, PageNumber, TableLayoutType, HeadingLevel,
} from 'docx';
import { money, money0, num } from './aggregate.js';

const AZUL = '0F4C81';
const AZUL_CLARO = 'EAF1F8';
const GRIS = '6B7785';
const NARANJA = 'E07B39';

const FUENTE = 'Calibri';
// ancho útil de la página A4 con márgenes de 2 cm (en twips)
const ANCHO_UTIL = 9638;
const tw = (pct) => Math.round((ANCHO_UTIL * pct) / 100);

const bordes = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'C9D3DD' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'C9D3DD' },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'C9D3DD' },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'C9D3DD' },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 2, color: 'DDE4EB' },
  insideVertical: { style: BorderStyle.SINGLE, size: 2, color: 'DDE4EB' },
};

const p = (text, opts = {}) =>
  new Paragraph({
    alignment: opts.align,
    spacing: { before: opts.before ?? 0, after: opts.after ?? 80, line: opts.line ?? 276 },
    children: [
      new TextRun({
        text,
        bold: opts.bold,
        italics: opts.italics,
        size: opts.size ?? 21,
        color: opts.color ?? '222222',
        font: FUENTE,
      }),
    ],
  });

const h1 = (text, opts = {}) =>
  new Paragraph({
    keepNext: true, // el título no queda solo al pie de la página
    pageBreakBefore: !!opts.salto,
    spacing: { before: 260, after: 120 },
    border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: AZUL } },
    children: [new TextRun({ text, bold: true, size: 28, color: AZUL, font: FUENTE })],
  });

const h2 = (text, opts = {}) =>
  new Paragraph({
    keepNext: true, // el título viaja junto con el gráfico o la tabla que sigue
    pageBreakBefore: !!opts.salto,
    spacing: { before: 200, after: 80 },
    children: [new TextRun({ text, bold: true, size: 23, color: '12365B', font: FUENTE })],
  });

function celda(text, { bold, align, fondo, color, size = 19, ancho, margen = 90, margenV = 60, keepNext } = {}) {
  return new TableCell({
    width: ancho ? { size: tw(ancho), type: WidthType.DXA } : undefined,
    shading: fondo ? { type: ShadingType.CLEAR, fill: fondo, color: 'auto' } : undefined,
    verticalAlign: VerticalAlign.CENTER,
    margins: { top: margenV, bottom: margenV, left: margen, right: margen },
    children: [
      new Paragraph({
        alignment: align,
        keepNext: !!keepNext,
        spacing: { before: 0, after: 0 },
        children: [new TextRun({ text: String(text ?? ''), bold, size, color: color ?? '222222', font: FUENTE })],
      }),
    ],
  });
}

// tabla genérica: columnas = [{ titulo, ancho, align }]
function tabla(columnas, filas, { totales = null, compacto = null, junta = null } = {}) {
  // tablas largas (rankings de 30 filas): filas más bajas para que entren en una página
  const compact = compacto == null ? filas.length >= 18 : compacto;
  // tablas cortas: no se parten entre dos páginas (cada fila "arrastra" la siguiente)
  const juntas = junta == null ? filas.length + (totales ? 1 : 0) <= 14 : junta;
  const head = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: columnas.map((c) =>
      celda(c.titulo, { bold: true, color: 'FFFFFF', fondo: AZUL, align: c.align ?? AlignmentType.LEFT, ancho: c.ancho })
    ),
  });
  const rows = filas.map((f, i) =>
    new TableRow({
      // las filas no se cortan al medio y arrastran consigo la fila siguiente
      // (evita que el ranking siga en la hoja siguiente suelto, sin encabezado)
      cantSplit: true,
      children: columnas.map((c, j) =>
        celda(f[j], {
          align: c.align ?? AlignmentType.LEFT,
          fondo: i % 2 ? 'F6F9FC' : undefined,
          ancho: c.ancho,
          margenV: compact ? 25 : 60,
          size: c.size,
          margen: c.margen,
          keepNext: juntas && i < filas.length - 1,
        })
      ),
    })
  );
  if (totales) {
    rows.push(
      new TableRow({
        cantSplit: true,
        children: columnas.map((c, j) =>
          celda(totales[j], {
            bold: true,
            keepNext: false,
            align: c.align ?? AlignmentType.LEFT,
            fondo: AZUL_CLARO,
            ancho: c.ancho,
            size: c.size,
            margen: c.margen,
          })
        ),
      })
    );
  }
  return new Table({
    columnWidths: columnas.map((c) => tw(c.ancho)),
    width: { size: ANCHO_UTIL, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: bordes,
    rows: [head, ...rows],
  });
}

function imagen(chart, { maxAnchoCm = 16.5 } = {}) {
  const { dataUrl, width, height } = chart;
  const b64 = dataUrl.split(',')[1];
  const data = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  const anchoPx = Math.round((maxAnchoCm / 2.54) * 96);
  const altoPx = Math.round((anchoPx * height) / width);
  return new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 120, after: 240 },
    children: [new ImageRun({ type: 'png', data, transformation: { width: anchoPx, height: altoPx } })],
  });
}

function kpiCards(r) {
  const parKpi = r.parana || { ingresos: 0 };
  const devKpi = r.devolucion || { ingresos: 0 };
  const items = [
    ['Desde Paraná', `$ ${money0(parKpi.ingresos || 0)}`, '1F6FB2'],
    ['Devoluciones', `$ ${money0(devKpi.ingresos || 0)}`, '7B5EA7'],
    ['Egresos', `$ ${money0(r.egresos)}`, NARANJA],
    ['Saldo del período', `$ ${money0(r.saldo)}`, r.saldo >= 0 ? '2E8B57' : 'C0392B'],
    ['Movimientos', num(r.movimientos), '5D6D7E'],
  ];
  const cells = items.map(
    (it, i) =>
      new TableCell({
        width: { size: tw(20), type: WidthType.DXA },
        shading: { type: ShadingType.CLEAR, fill: 'F6F9FC', color: 'auto' },
        borders: {
          top: { style: BorderStyle.SINGLE, size: 18, color: it[2] },
          bottom: { style: BorderStyle.SINGLE, size: 2, color: 'E3E8EE' },
          left: { style: BorderStyle.SINGLE, size: 2, color: 'E3E8EE' },
          right: { style: BorderStyle.SINGLE, size: 2, color: 'E3E8EE' },
        },
        margins: { top: 130, bottom: 130, left: 70, right: 70 },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 40 },
            children: [new TextRun({ text: it[0].toUpperCase(), size: 15, color: GRIS, bold: true, font: FUENTE })],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 0 },
            children: [new TextRun({ text: it[1], size: 19, color: it[2], bold: true, font: FUENTE })],
          }),
        ],
      })
  );
  return new Table({
    columnWidths: [tw(20), tw(20), tw(20), tw(20), tw(20)],
    width: { size: ANCHO_UTIL, type: WidthType.DXA },
    layout: TableLayoutType.FIXED,
    borders: {
      top: { style: BorderStyle.NONE }, bottom: { style: BorderStyle.NONE },
      left: { style: BorderStyle.NONE }, right: { style: BorderStyle.NONE },
      insideHorizontal: { style: BorderStyle.NONE }, insideVertical: { style: BorderStyle.NONE },
    },
    rows: [new TableRow({ children: cells })],
  });
}

// fila de totales para las tablas: [etiqueta, ...valores alineados a la derecha]
function filaTotales(valores) {
  return ['TOTAL', ...valores];
}

const filaEtiqueta = (label, value) =>
  new TableRow({
    children: [
      celda(label, { bold: true, fondo: 'F6F9FC', ancho: 30 }),
      celda(value, { ancho: 70 }),
    ],
  });

// ---------------------------------------------------------------------------
export async function construirDocx({ resumen, charts, opciones }) {
  const { cabecera = {}, detalle = null, incluirDetalle = false, limiteDetalle = 0, base = null } = opciones;
  const r = resumen;
  // corrientes separadas: recepciones desde Paraná y devoluciones (nunca se mezclan)
  const par = r.parana || { ingresos: 0, movimientos: 0, top: [] };
  const dev = r.devolucion || { ingresos: 0, movimientos: 0, top: [] };
  const hoy = new Date().toLocaleDateString('es-AR', { day: '2-digit', month: 'long', year: 'numeric' });

  // ---- portada -----------------------------------------------------------
  const portada = [
    new Paragraph({ spacing: { before: 2200, after: 0 }, children: [] }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 60 },
      children: [new TextRun({ text: (cabecera.empresa || 'ENERSA').toUpperCase(), size: 26, color: GRIS, bold: true, spacing: 60, font: FUENTE })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 120 },
      children: [new TextRun({ text: cabecera.titulo || 'Informe de Almacén', size: 56, bold: true, color: AZUL, font: FUENTE })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [new TextRun({ text: `${r.periodo}`, size: 34, color: '12365B', font: FUENTE })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 600 },
      children: [
        new TextRun({
          text: `${(cabecera.tipoInforme || 'Informe').toUpperCase()}  ·  ${(cabecera.almacen || 'Almacén María Grande').toUpperCase()}`,
          size: 22, color: NARANJA, bold: true, font: FUENTE,
        }),
      ],
    }),
    new Table({
      columnWidths: [tw(21.6), tw(50.4)],
      width: { size: Math.round(ANCHO_UTIL * 0.72), type: WidthType.DXA },
      alignment: AlignmentType.CENTER,
      layout: TableLayoutType.FIXED,
      borders: bordes,
      rows: [
        filaEtiqueta('Período analizado', cabecera.periodoLargo || r.periodo),
        filaEtiqueta('Tipo de informe', cabecera.tipoInforme || 'Mensual'),
        filaEtiqueta('Almacén', cabecera.almacen || 'Almacén María Grande'),
        filaEtiqueta('Organización', cabecera.organizacion || r.porOrg[0]?.nombre || '—'),
        filaEtiqueta('Responsable', cabecera.responsable || '—'),
        filaEtiqueta('Fecha de emisión', hoy),
        filaEtiqueta('Documento origen', cabecera.archivo || '—'),
      ],
    }),
    new Paragraph({ spacing: { before: 500 }, children: [] }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      children: [new TextRun({ text: 'Documento generado automáticamente por Informes Almacén MG', size: 16, color: '9AA7B4', italics: true, font: FUENTE })],
    }),
    new Paragraph({ pageBreakBefore: true, children: [] }),
  ];

  // ---- resumen ejecutivo --------------------------------------------------
  const cuerpo = [];
  cuerpo.push(h1('1. Resumen ejecutivo'));
  cuerpo.push(kpiCards(r));
  cuerpo.push(p('', { after: 120 }));

  cuerpo.push(h2('Indicadores del período'));
  cuerpo.push(
    tabla(
      [
        { titulo: 'Indicador', ancho: 46 },
        { titulo: 'Valor', ancho: 27, align: AlignmentType.RIGHT },
        { titulo: 'Detalle', ancho: 27, align: AlignmentType.RIGHT },
      ],
      [
        [
          'Recepciones desde el Almacén Central de Paraná',
          `$ ${money(par.ingresos || 0)}`,
          `${num(par.movimientos || 0)} mov.`,
        ],
        [
          'Devoluciones de materiales al almacén',
          `$ ${money(dev.ingresos || 0)}`,
          `${num(dev.movimientos || 0)} mov.`,
        ],
        [
          'Ingresos propios del almacén (sin Paraná ni devoluciones)',
          `$ ${money((r.propio || {}).ingresos || 0)}`,
          `${num((r.propio || {}).movimientos || 0)} mov.`,
        ],
        ['Egresos del almacén (consumos, proyectos y salidas)', `$ ${money(r.egresos)}`, `${num(r.nEgr)} mov.`],
        ['Resultado neto del período', `$ ${money(r.saldo)}`, r.saldo >= 0 ? 'Superávit' : 'Déficit'],
        ['Cantidad ingresada', num(r.cantIng), `${num(r.movimientos)} movimientos totales`],
        ['Cantidad egresada', num(r.cantEgr), `${num(r.articulos)} artículos distintos`],
        ['Promedio mensual de egresos', `$ ${money(r.promedioMes.egresos)}`, `${r.mesesConDatos} mes(es) con movimiento`],
        ['Relación egreso / ingreso', `${r.ingresos ? ((r.egresos / r.ingresos) * 100).toFixed(1) : '0'}%`, 'Eficiencia de consumo'],
      ],
      {
        totales: [
          'TOTALES DEL PERÍODO',
          `$ ${money(r.ingresos)} / $ ${money(r.egresos)}`,
          `${num(r.movimientos)} mov.`,
        ],
      }
    )
  );

  cuerpo.push(h2('Principales conclusiones'));
  for (const c of r.comentarios || []) {
    cuerpo.push(
      new Paragraph({
        spacing: { after: 100 },
        bullet: { level: 0 },
        children: [new TextRun({ text: c, size: 20, font: FUENTE })],
      })
    );
  }

  // ---- gráficos ----------------------------------------------------------
  cuerpo.push(h1('2. Análisis gráfico', { salto: true }));
  if (charts.serie) {
    cuerpo.push(h2('2.1. Evolución mensual'));
    cuerpo.push(imagen(charts.serie));
  }
  if (charts.saldo) {
    cuerpo.push(h2('2.2. Saldo acumulado'));
    cuerpo.push(imagen(charts.saldo, { maxAnchoCm: 16.5 }));
  }
  if (charts.tipo) {
    cuerpo.push(h2('2.3. Distribución por tipo de transacción', { salto: true }));
    cuerpo.push(
      p(
        'Se grafican únicamente los movimientos propios del Almacén María Grande. ' +
          'Las recepciones provenientes del Almacén Central de Paraná no se incluyen en este ' +
          'gráfico: se detallan por separado en el punto 3.5 y en el gráfico 2.4.',
        { size: 17, italics: true, color: GRIS, after: 120 }
      )
    );
    cuerpo.push(imagen(charts.tipo));
  }
  if (charts.tipoParana) {
    cuerpo.push(h2('2.4. Recepciones desde el Almacén Central de Paraná'));
    cuerpo.push(imagen(charts.tipoParana, { maxAnchoCm: 16.5 }));
  }
  // marcador
  if (charts.centro) {
    cuerpo.push(h2('2.5. Consumo por centro de costo'));
    cuerpo.push(
      p(
        'Sólo egresos (consumos) del almacén; los ingresos desde el Almacén Central de Paraná ' +
          'no se incluyen en este gráfico.',
        { size: 17, italics: true, color: GRIS, after: 120 }
      )
    );
    cuerpo.push(imagen(charts.centro));
  }
  if (charts.topMonto) {
    cuerpo.push(h2('2.6. Materiales de mayor impacto económico (top 5 por monto)'));
    cuerpo.push(
      p(
        'Materiales movilizados por el almacén, sin las recepciones desde el Almacén Central ' +
          'de Paraná (ver el ranking completo en el punto 3.6).',
        { size: 17, italics: true, color: GRIS, after: 120 }
      )
    );
    cuerpo.push(imagen(charts.topMonto));
  }
  if (charts.topCant) {
    cuerpo.push(h2('2.7. Materiales con mayor cantidad movida (top 5)'));
    cuerpo.push(
      p(
        'Mismos materiales del gráfico 2.6 (los de mayor monto del almacén) medidos en cantidad.',
        { size: 17, italics: true, color: GRIS, after: 120 }
      )
    );
    cuerpo.push(imagen(charts.topCant));
  }

  // ---- tablas ------------------------------------------------------------
  cuerpo.push(h1('3. Detalle por período', { salto: true }));

  cuerpo.push(h2('3.1. Movimiento mensual'));
  // sólo los meses con movimientos: en un informe mensual o trimestral no
  // corresponde listar meses en cero
  let serieTabla = r.serieMensual.filter((d) => d.movs > 0);
  if (!serieTabla.length) serieTabla = r.serieMensual.slice(0, 1);
  // tres corrientes de ingreso separadas: desde Paraná, devoluciones y propias
  const filasMes = serieTabla.map((d) => [
    `${d.etiqueta}`.replace(/^(\w)/, (m) => m.toUpperCase()),
    `$ ${money0(d.parana)}`,
    `$ ${money0(d.devolucion)}`,
    `$ ${money0(d.propio)}`,
    `$ ${money0(d.egreso)}`,
    `$ ${money0(d.ingreso - d.egreso)}`,
    num(d.movs),
  ]);
  cuerpo.push(
    tabla(
      [
        { titulo: 'Mes', ancho: 11 },
        { titulo: 'Desde Paraná', ancho: 18, size: 16, align: AlignmentType.RIGHT },
        { titulo: 'Devoluciones', ancho: 16, size: 16, align: AlignmentType.RIGHT },
        { titulo: 'Ingresos propios', ancho: 16, size: 16, align: AlignmentType.RIGHT },
        { titulo: 'Egresos', ancho: 18, size: 16, align: AlignmentType.RIGHT },
        { titulo: 'Saldo', ancho: 15, size: 16, align: AlignmentType.RIGHT },
        { titulo: 'Mov.', ancho: 8, size: 16, align: AlignmentType.RIGHT },
      ],
      filasMes,
      {
        totales: [
          'TOTAL',
          `$ ${money0((r.parana || {}).ingresos || 0)}`,
          `$ ${money0((r.devolucion || {}).ingresos || 0)}`,
          `$ ${money0((r.propio || {}).ingresos || 0)}`,
          `$ ${money0(r.egresos)}`,
          `$ ${money0(r.saldo)}`,
          num(r.movimientos),
        ],
      }
    )
  );

  cuerpo.push(h2('3.2. Distribución por tipo de transacción'));
  cuerpo.push(
    tabla(
      [
        { titulo: 'Tipo de transacción', ancho: 46 },
        { titulo: 'Ingresos', ancho: 20, align: AlignmentType.RIGHT },
        { titulo: 'Egresos', ancho: 20, align: AlignmentType.RIGHT },
        { titulo: 'Mov.', ancho: 14, align: AlignmentType.RIGHT },
      ],
      r.porTipo.map((x) => [
        /rcpcion trnsto|recepcion trnsto|trnsto slctud|recepcion en transito|rcpcion en transito/i.test(x.nombre)
          ? `${x.nombre} (desde Paraná)`
          : /devoluci/i.test(x.nombre)
            ? `${x.nombre} (devolución al almacén)`
            : x.nombre,
        `$ ${money0(x.ingreso)}`,
        `$ ${money0(x.egreso)}`,
        num(x.movs),
      ]),
      { totales: filaTotales([`$ ${money0(r.ingresos)}`, `$ ${money0(r.egresos)}`, num(r.movimientos)]) }
    )
  );
  cuerpo.push(
    p(
      'Los ingresos por "Recepción en Tránsito" / "Rcpción Trnsto Slctud Interna" corresponden al ' +
        'Almacén Central de Paraná; los de "Devolucion Gasto" son materiales que vuelven de las ' +
        'áreas. Son corrientes distintas y se informan por separado (puntos 3.5 y 3.7).',
      { size: 17, italics: true, color: GRIS, after: 120 }
    )
  );

  cuerpo.push(h2('3.3. Movimiento por centro de costo', { salto: true }));
  cuerpo.push(
    tabla(
      [
        { titulo: 'Centro de costo', ancho: 46 },
        { titulo: 'Ingresos', ancho: 20, align: AlignmentType.RIGHT },
        { titulo: 'Egresos', ancho: 20, align: AlignmentType.RIGHT },
        { titulo: 'Mov.', ancho: 14, align: AlignmentType.RIGHT },
      ],
      r.porCentro.map((x) => [x.nombre, `$ ${money0(x.ingreso)}`, `$ ${money0(x.egreso)}`, num(x.movs)]),
      { totales: filaTotales([`$ ${money0(r.ingresos)}`, `$ ${money0(r.egresos)}`, num(r.movimientos)]) }
    )
  );

  cuerpo.push(h2('3.4. Movimiento por ubicación geográfica'));
  cuerpo.push(
    p(
      'Se detalla el destino de los materiales por área. Las recepciones provenientes del Almacén ' +
      'Central de Paraná no tienen área asignada: se muestran por separado en el punto 3.5.',
      { size: 17, italics: true, color: GRIS, after: 120 }
    )
  );
  cuerpo.push(
    tabla(
      [
        { titulo: 'Ubicación', ancho: 46 },
        { titulo: 'Ingresos', ancho: 20, align: AlignmentType.RIGHT },
        { titulo: 'Egresos', ancho: 20, align: AlignmentType.RIGHT },
        { titulo: 'Mov.', ancho: 14, align: AlignmentType.RIGHT },
      ],
      r.porUbic.slice(0, 25).map((x) => [x.nombre, `$ ${money0(x.ingreso)}`, `$ ${money0(x.egreso)}`, num(x.movs)]),
      {
        totales: filaTotales([
          `$ ${money0(r.porUbic.reduce((a, b) => a + b.ingreso, 0))}`,
          `$ ${money0(r.porUbic.reduce((a, b) => a + b.egreso, 0))}`,
          num(r.porUbic.reduce((a, b) => a + b.movs, 0)),
        ]),
      }
    )
  );

  // ---- 3.5 recepción desde Paraná ---------------------------------------
  // (sin salto de página: los saltos se insertan recién al armar el documento,
  //  así no quedan páginas en blanco cuando la sección entra en la anterior)
  cuerpo.push(h2('3.5. Recepción de materiales desde el Almacén Central de Paraná'));
  cuerpo.push(
    p(
      'Comprende los movimientos registrados como “Rcpción Trnsto Slctud Interna” y ' +
      '“Recepción en Tránsito”: son los materiales que ingresan al Almacén María Grande ' +
      'provenientes del Almacén Central de Paraná. Se informan por separado para no ' +
      'distorsionar el análisis de consumo y de materiales movilizados del almacén.',
      { size: 17, italics: true, color: GRIS, after: 140 }
    )
  );
  cuerpo.push(
    tabla(
      [
        { titulo: 'Indicador', ancho: 52 },
        { titulo: 'Valor', ancho: 26, align: AlignmentType.RIGHT },
        { titulo: 'Detalle', ancho: 22, align: AlignmentType.RIGHT },
      ],
      [
        ['Materiales recibidos desde Paraná (ingresos)', `$ ${money(par.ingresos || 0)}`, `${num(par.movimientos || 0)} mov.`],
        ['Cantidad total recibida', num(par.cantIng || 0), `${num(par.articulos || 0)} artículos`],
        [
          'Participación sobre las recepciones',
          `${(par.participacion || 0).toFixed(1)}%`,
          'no incluye devoluciones',
        ],
        [
          'Movimientos propios del almacén',
          `${num(par.totalMovs || Math.max(0, r.movimientos - (par.movimientos || 0)))} mov.`,
          'excluye el tránsito de Paraná',
        ],
      ],
      {
        totales: [
          'TOTAL INGRESADO DESDE PARANÁ',
          `$ ${money(par.ingresos || 0)}`,
          `${num(par.movimientos || 0)} mov.`,
        ],
      }
    )
  );
  const sinParana = (par.movimientos || 0) === 0;
  if (sinParana) {
    cuerpo.push(
      p(
        'En el período seleccionado no se registraron recepciones provenientes del Almacén ' +
          'Central de Paraná, por lo que el total movilizado corresponde íntegramente a ' +
          'movimientos propios del almacén.',
        { size: 18, bold: true, color: AZUL, after: 200 }
      )
    );
  }
  if (charts.parana) cuerpo.push(imagen(charts.parana, { maxAnchoCm: 16.5 }));
  if (!sinParana && par.top && par.top.length) {
    cuerpo.push(h2('Materiales recibidos desde Paraná (por monto)'));
    cuerpo.push(
      tabla(
        [
          { titulo: '#', ancho: 6, size: 17 },
          { titulo: 'Artículo', ancho: 15, size: 17 },
          { titulo: 'Descripción', ancho: 40, size: 17 },
          { titulo: 'Un.', ancho: 7, size: 17 },
          { titulo: 'Cantidad', ancho: 13, size: 17, align: AlignmentType.RIGHT },
          { titulo: 'Monto total', ancho: 19, size: 17, align: AlignmentType.RIGHT },
        ],
        par.top.map((x, i) => [
          String(i + 1), x.articulo, x.descripcion, x.unidad, num(x.cantidad), `$ ${money0(x.monto)}`,
        ]),
        {
          totales: [
            '', 'TOTAL', `Top ${par.top.length} materiales`, '',
            num(par.top.reduce((a, b) => a + b.cantidad, 0)),
            `$ ${money0(par.top.reduce((a, b) => a + b.monto, 0))}`,
          ],
        }
      )
    );
  }

  cuerpo.push(h2('3.6. Ranking de materiales movilizados del almacén por monto total', { salto: true }));
  cuerpo.push(
    p(
      'No incluye las recepciones desde el Almacén Central de Paraná (ver punto 3.5). ' +
      'Ordenado por monto total de mayor a menor.',
      { size: 17, italics: true, color: GRIS, after: 120 }
    )
  );

  cuerpo.push(
    tabla(
      [
        { titulo: '#', ancho: 6, size: 17 },
        { titulo: 'Artículo', ancho: 15, size: 17 },
        { titulo: 'Descripción', ancho: 40, size: 17 },
        { titulo: 'Un.', ancho: 7, size: 17 },
        { titulo: 'Cantidad', ancho: 13, size: 17, align: AlignmentType.RIGHT },
        { titulo: 'Monto total', ancho: 19, size: 17, align: AlignmentType.RIGHT },
      ],
      r.topMonto.map((x, i) => [
        String(i + 1),
        x.articulo,
        x.descripcion,
        x.unidad,
        num(x.cantidad),
        `$ ${money0(x.monto)}`,
      ]),
      {
        totales: [
          '',
          'TOTAL',
          `Top ${r.topMonto.length} materiales`,
          '',
          num(r.topMonto.reduce((a, b) => a + b.cantidad, 0)),
          `$ ${money0(r.topMonto.reduce((a, b) => a + b.monto, 0))}`,
        ],
      }
    )
  );

  // ---- devoluciones de materiales al almacén -----------------------------
  if ((dev.movimientos || 0) > 0) {
    cuerpo.push(h2('3.7. Devoluciones de materiales al almacén'));
    cuerpo.push(
      p(
        'Los ingresos por "Devolucion Gasto" son materiales que vuelven al almacén desde las ' +
          'áreas y no son recepciones del Almacén Central de Paraná: se informan en forma ' +
          'separada para no mezclarlos con el tránsito del punto 3.5.',
        { size: 17, italics: true, color: GRIS, after: 140 }
      )
    );
    cuerpo.push(
      tabla(
        [
          { titulo: 'Indicador', ancho: 52 },
          { titulo: 'Valor', ancho: 26, align: AlignmentType.RIGHT },
          { titulo: 'Detalle', ancho: 22, align: AlignmentType.RIGHT },
        ],
        [
          ['Materiales devueltos al almacén', `$ ${money(dev.ingresos || 0)}`, `${num(dev.movimientos || 0)} mov.`],
          ['Cantidad devuelta', num(dev.cantIng || 0), `${num(dev.articulos || 0)} artículos`],
        ],
        {
          totales: ['TOTAL DEVUELTO', `$ ${money(dev.ingresos || 0)}`, `${num(dev.movimientos || 0)} mov.`],
        }
      )
    );
    if (dev.top && dev.top.length) {
      cuerpo.push(
        tabla(
          [
            { titulo: 'Artículo', ancho: 16, size: 17 },
            { titulo: 'Descripción', ancho: 45, size: 17 },
            { titulo: 'Un.', ancho: 8, size: 17 },
            { titulo: 'Cantidad', ancho: 13, size: 17, align: AlignmentType.RIGHT },
            { titulo: 'Monto total', ancho: 18, size: 17, align: AlignmentType.RIGHT },
          ],
          dev.top.map((x) => [x.articulo, x.descripcion, x.unidad, num(x.cantidad), `$ ${money0(x.monto)}`]),
          {
            totales: filaTotales([
              '',
              '',
              num(dev.top.reduce((a, b) => a + b.cantidad, 0)),
              `$ ${money0(dev.top.reduce((a, b) => a + b.monto, 0))}`,
            ]),
          }
        )
      );
    }
  }

  cuerpo.push(h2('3.8. Unidades de medida involucradas'));
  cuerpo.push(
    tabla(
      [
        { titulo: 'Unidad', ancho: 40 },
        { titulo: 'Cantidad total', ancho: 30, align: AlignmentType.RIGHT },
        { titulo: 'Movimientos', ancho: 30, align: AlignmentType.RIGHT },
      ],
      r.porUnidad.map((x) => [x.nombre, num(x.cantidad), num(x.movs)]),
      {
        compacto: true,
        totales: filaTotales([
          num(r.porUnidad.reduce((a, b) => a + b.cantidad, 0)),
          num(r.porUnidad.reduce((a, b) => a + b.movs, 0)),
        ]),
      }
    )
  );

  // ---- anexo de salidas del almacén --------------------------------------
  if (incluirDetalle && detalle && detalle.length) {
    const tope = limiteDetalle > 0 ? Math.min(limiteDetalle, 20) : 0;
    const filas = tope > 0 ? detalle.slice(0, tope) : detalle;
    cuerpo.push(h1('4. Anexo – Detalle de salidas del almacén', { salto: true }));
    cuerpo.push(
      p(
        `Se listan los ${num(filas.length)} movimientos de mayor importe entre las ` +
        `${num(detalle.length)} salidas del almacén del período (consumos, proyectos, obras, ` +
        'devoluciones, ventas y materiales para EMPAS), ordenados por Total de mayor a menor. ' +
        'No se incluyen las recepciones provenientes del Almacén Central de Paraná, ' +
        'que se informan en el punto 3.5.',
        { size: 17, italics: true, color: GRIS, after: 140 }
      )
    );
    cuerpo.push(
      tabla(
        [
          { titulo: 'Fecha', ancho: 10.5, size: 16, margen: 60 },
          { titulo: 'Artículo', ancho: 16.5, size: 16, margen: 60 },
          { titulo: 'Descripción', ancho: 25, size: 16, margen: 60 },
          { titulo: 'Cant.', ancho: 8, size: 16, margen: 60, align: AlignmentType.RIGHT },
          { titulo: 'Costo unit.', ancho: 14, size: 16, margen: 60, align: AlignmentType.RIGHT },
          { titulo: 'Total', ancho: 14, size: 16, margen: 60, align: AlignmentType.RIGHT },
          { titulo: 'CC', ancho: 6.5, size: 16, margen: 60 },
        ],
        filas.map((m) => [
          `${String(m.fecha.d).padStart(2, '0')}-${String(m.fecha.m + 1).padStart(2, '0')}-${String(m.fecha.y).slice(2)}`,
          m.articulo,
          m.descripcion.length > 62 ? `${m.descripcion.slice(0, 61)}…` : m.descripcion,
          num(m.cantidad),
          m.costo == null ? '—' : money0(m.costo),
          money0(m.total),
          (m.centro || '').slice(0, 4),
        ]),
        {
          totales: [
            'TOTAL',
            '',
            '',
            num(filas.reduce((a, b) => a + b.cantidad, 0)),
            '',
            money0(filas.reduce((a, b) => a + b.total, 0)),
            '',
          ],
        }
      )
    );
  }

  // ---- cierre ------------------------------------------------------------
  cuerpo.push(new Paragraph({ spacing: { before: 400 }, children: [] }));
  cuerpo.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 600 },
      children: [new TextRun({ text: '_______________________________', size: 20, font: FUENTE })],
    })
  );
  cuerpo.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: cabecera.responsable || 'Responsable de Almacén', size: 19, bold: true, font: FUENTE })],
    })
  );
  cuerpo.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      children: [new TextRun({ text: cabecera.almacen || 'Almacén María Grande', size: 17, color: GRIS, font: FUENTE })],
    })
  );

  const doc = new Document({
    creator: 'Informes Almacén MG',
    title: `Informe de Almacén – ${r.periodo}`,
    description: `Informe ${cabecera.tipoInforme || 'mensual'} de almacén`,
    styles: {
      default: {
        document: { run: { font: FUENTE, size: 21 } },
      },
    },
    sections: [
      {
        properties: {
          titlePage: true,
          page: {
            size: { width: 11906, height: 16838 },
            margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                border: { bottom: { style: BorderStyle.SINGLE, size: 4, color: 'DDE4EB' } },
                children: [
                  new TextRun({ text: `${cabecera.almacen || 'Almacén María Grande'} - `, size: 16, bold: true, color: AZUL, font: FUENTE }),
                  new TextRun({ text: `${cabecera.empresa || 'ENERSA'} - `, size: 16, bold: true, color: AZUL, font: FUENTE }),
                  new TextRun({ text: r.periodo, size: 16, bold: true, color: AZUL, font: FUENTE }),
                ],
              }),
            ],
          }),
        },
        footers: {
          first: new Footer({
            children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [] })],
          }),
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({ text: 'Página ', size: 15, color: GRIS, font: FUENTE }),
                  new TextRun({ children: [PageNumber.CURRENT], size: 16, bold: true, color: AZUL, font: FUENTE }),
                  new TextRun({ text: ' de ', size: 15, color: GRIS, font: FUENTE }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 15, color: GRIS, font: FUENTE }),
                ],
              }),
            ],
          }),
        },
        children: [...portada, ...cuerpo],
      },
    ],
  });

  return Packer.toBlob(doc);
}
