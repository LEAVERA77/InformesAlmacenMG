import { construirDocx } from '../src/docx-builder.js';
const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8AAAwAB/AF/2S3W6QAAAABJRU5ErkJggg==';
const chart = { dataUrl: png, width: 900, height: 300 };
const serie = [{ y: 2026, m: 0, etiqueta: 'ene 26', ingreso: 1000, egreso: 900, movs: 5, parana: 800, devolucion: 50, propio: 150 }];
const r = {
  periodo: 'Año 2026', desde: 202601, hasta: 202612, ingresos: 3000, egresos: 2400, saldo: 600,
  cantIng: 10, cantEgr: 8, movimientos: 12, nIng: 6, nEgr: 6, articulos: 4,
  serieMensual: serie,
  porTipo: [{ nombre: 'Rcpción Trnsto Slctud Interna', ingreso: 2500, egreso: 0, movs: 8 }, { nombre: 'Devolucion Gasto', ingreso: 50, egreso: 0, movs: 1 }, { nombre: 'PM Proyecto', ingreso: 0, egreso: 2400, movs: 4 }],
  porTipoAlmacen: [{ nombre: 'PM Proyecto', ingreso: 0, egreso: 2400, movs: 4 }],
  porCentro: [{ nombre: 'Sin centro de costo (recepción desde Paraná)', ingreso: 2500, egreso: 0, movs: 8 }],
  porUbic: [{ nombre: 'Sin ubicación (recepción desde Paraná)', ingreso: 2500, egreso: 0, movs: 8 }],
  porOrg: [{ nombre: 'Almacén María Grande' }], porUnidad: [{ nombre: 'PZA', cantidad: 10, movs: 12 }], porComprobante: [],
  topMonto: [{ articulo: '0301', descripcion: 'A', unidad: 'PZA', cantidad: 2, monto: 100 }, { articulo: '0302', descripcion: 'B', unidad: 'PZA', cantidad: 1, monto: 50 }],
  topCant: [], topMontoGrafico: [],
  parana: { ingresos: 2500, movimientos: 8, articulos: 3, cantIng: 5, totalMovs: 4, participacion: 96.2, top: [{ articulo: '0301', descripcion: 'A', unidad: 'PZA', cantidad: 1, monto: 100 }], topGrafico: [], porTipo: [] },
  devolucion: { ingresos: 50, movimientos: 1, articulos: 1, cantIng: 1, top: [{ articulo: '0303', descripcion: 'C', unidad: 'PZA', cantidad: 1, monto: 50 }] },
  propio: { ingresos: 450, movimientos: 3 },
  promedioMes: { ingresos: 1500, egresos: 1200 }, mesesConDatos: 2, rotacion: 1.25,
  comentarios: ['prueba'],
};
const charts = { serie: chart, saldo: chart, tipo: chart, tipoParana: chart, centro: chart, topMonto: chart, topCant: chart };
const buf = await construirDocx({
  resumen: r, charts,
  opciones: { cabecera: { tipoInforme: 'Anual', periodoLargo: 'Año 2026' }, incluirDetalle: true, limiteDetalle: 20,
    detalle: [{ fecha: { d: 1, m: 0, y: 2026 }, articulo: '0301', descripcion: 'x', cantidad: 1, costo: 10, total: -100, centro: '0642' }] },
});
console.log('OK', buf.length ?? buf);
