// Prueba de extracción en Node (sin navegador).
// Uso: node test/test-parse.mjs "ruta/al/archivo.pdf"
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { extractMovimientos } from '../src/extract.js';
import { construirResumen, rangoDePeriodo, etiquetaPeriodo, comentariosAuto, filtrar, money0, num } from '../src/aggregate.js';
import { chartSerieMensual, chartTorta, chartBarrasHoriz, chartSaldoAcumulado } from '../src/charts.js';

const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');

const ruta = process.argv[2];
const data = new Uint8Array(fs.readFileSync(ruta));
const t0 = Date.now();
const pdf = await pdfjs.getDocument({ data, useSystemFonts: true, isEvalSupported: false }).promise;
const { movimientos, avisos, paginas } = await extractMovimientos(pdf);
console.log(`páginas: ${paginas} · movimientos: ${movimientos.length} · ${(Date.now() - t0) / 1000}s`);
avisos.forEach((a) => console.log('  aviso:', a));

console.log('\nprimeras 8 filas:');
for (const m of movimientos.slice(0, 8)) {
  console.log(
    [m.articulo, m.descripcion.slice(0, 34).padEnd(34), m.unidad, m.cantidad, m.costo, m.total,
      `${m.fecha.d}-${m.fecha.m + 1}-${m.fecha.y}`, m.transf, m.vale, m.centro.slice(0, 30),
      m.ubicacion, m.tipo || '(sin tipo)'].join(' | ')
  );
}

// control: suma de totales vs suma de cantidad*costo
const sumaTotales = movimientos.reduce((a, b) => a + b.total, 0);
console.log(`\nsuma de "Costo Total": ${money0(sumaTotales)}`);
const sinCosto = movimientos.filter((m) => m.costo == null).length;
console.log(`filas sin costo unitario: ${sinCosto}`);
const malos = movimientos.filter((m) => m.costo != null && Math.abs(m.cantidad * m.costo - m.total) > 1.5);
console.log(`filas donde cantidad*costo != total: ${malos.length}`);
malos.slice(0, 5).forEach((m) => console.log('   ', m.cantidad, m.costo, m.total, m.descripcion.slice(0, 30)));

const tipos = {};
for (const m of movimientos) tipos[m.tipo || '(sin tipo)'] = (tipos[m.tipo || '(sin tipo)'] || 0) + 1;
console.log('\ntipos de transacción:');
Object.entries(tipos).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => console.log(`  ${v.toString().padStart(5)}  ${k}`));

const anios = [...new Set(movimientos.map((m) => m.fecha.y))].sort();
console.log('\naños:', anios.join(', '));

for (const p of [
  { tipo: 'mensual', anio: 2026, mes: 10, trim: 4 },   // 'mes' es índice 0..11 (10 = noviembre)
  { tipo: 'trimestral', anio: 2026, mes: 10, trim: 4 },
  { tipo: 'anual', anio: 2026, mes: 10, trim: 4 },
]) {
  const { desde, hasta } = rangoDePeriodo(p.tipo, p.anio, p.trim, p.mes);
  // se usa la misma función de filtrado de la app (clave AAAAMM con mes 1..12)
  const movs = filtrar(movimientos, { desde, hasta });
  const r = construirResumen(movs, { desde, hasta, periodo: etiquetaPeriodo(p.tipo, p.anio, p.trim, p.mes) });
  const base = construirResumen(movimientos, { desde: 202601, hasta: 202612, periodo: 'Año 2026' });
  r.comentarios = comentariosAuto(r, base);
  console.log(`\n=== ${r.periodo} · ${r.movimientos} movs`);
  console.log(`  ingresos ${money0(r.ingresos)} · egresos ${money0(r.egresos)} · saldo ${money0(r.saldo)}`);
  console.log('  serie:', r.serieMensual.map((s) => `${s.etiqueta}:${money0(s.ingreso)}/${money0(s.egreso)}`).join(' '));
  console.log('  por tipo:', r.porTipo.map((t) => `${t.nombre}(${money0(t.ingreso + t.egreso)})`).join(' · '));
  console.log('  top monto:', r.topMonto.slice(0, 3).map((t) => `${t.descripcion.slice(0, 22)}=${money0(t.monto)}`).join(' · '));
  const svgs = {
    serie: chartSerieMensual(r.serieMensual),
    saldo: chartSaldoAcumulado(r.serieMensual),
    torta: chartTorta(r.porTipo),
    centro: chartBarrasHoriz(r.porCentro.map((x) => ({ nombre: x.nombre, monto: x.egreso })), { tituloTxt: 'Centros' }),
    top: chartBarrasHoriz(r.topMonto, { tituloTxt: 'Top' }),
  };
  for (const [k, v] of Object.entries(svgs)) {
    if (!v.startsWith('<svg') || v.length < 200) throw new Error(`svg ${k} inválido`);
    if (/undefined|NaN/.test(v)) throw new Error(`svg ${k} contiene undefined/NaN`);
  }
  console.log('  gráficos OK:', Object.entries(svgs).map(([k, v]) => `${k}=${v.length}b`).join(' '));
  if (p.tipo === 'anual') {
    console.log('\n  conclusiones:');
    r.comentarios.forEach((c) => console.log('   -', c));
    fs.writeFileSync('/tmp/preview-serie.svg', svgs.serie);
    fs.writeFileSync('/tmp/preview-top.svg', chartBarrasHoriz(r.topMonto, { tituloTxt: 'Top 10 artículos por monto movilizado' }));
    fs.writeFileSync('/tmp/preview-cant.svg', chartBarrasHoriz(r.topCant, { campo: 'cantidad', unidad: 'u', tituloTxt: 'Top 10 artículos por cantidad' }));
    fs.writeFileSync('/tmp/preview-torta.svg', svgs.torta);
    fs.writeFileSync('/tmp/preview-centro.svg', svgs.centro);
    fs.writeFileSync('/tmp/preview-saldo.svg', svgs.saldo);
  }
}
