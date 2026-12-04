// Compara los totales que calcula la app, mes por mes, contra la referencia.
import fs from 'node:fs';
import { extractMovimientos } from '../src/extract.js';
import { filtrar, construirResumen, rangoDePeriodo, etiquetaPeriodo } from '../src/aggregate.js';
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const ref = JSON.parse(fs.readFileSync('/tmp/ref-meses.json', 'utf8'));
const MES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];

const data = new Uint8Array(fs.readFileSync('examples/Informe Almacén- Diciembre 04-2026.pdf'));
const pdf = await pdfjs.getDocument({ data }).promise;
const { movimientos } = await extractMovimientos(pdf);
console.log('movimientos leídos:', movimientos.length, '| referencia:', Object.values(ref).reduce((a,b)=>a+b.mov,0));

let ok = true;
for (let m = 0; m < 12; m++) {
  const { desde, hasta } = rangoDePeriodo('mensual', 2026, 1, m);
  const movs = filtrar(movimientos, { desde, hasta });
  const r = construirResumen(movs, { desde, hasta, periodo: etiquetaPeriodo('mensual', 2026, 1, m) });
  const k = MES[m];
  const e = ref[k] || { ing: 0, egr: 0, mov: 0 };
  const dIng = Math.abs(r.ingresos - e.ing), dEgr = Math.abs(r.egresos - e.egr);
  const bad = r.movimientos !== e.mov || dIng > 1 || dEgr > 1;
  if (bad) ok = false;
  console.log(`${k}: app ${r.movimientos} mov $${r.ingresos.toFixed(0)}/$${r.egresos.toFixed(0)} | ref ${e.mov} mov $${e.ing.toFixed(0)}/$${e.egr.toFixed(0)} ${bad ? '  <-- DIFERENCIA' : 'ok'}`);
}
for (const [tipo, tri, lbl] of [['trimestral',1,'T1'],['trimestral',2,'T2'],['trimestral',3,'T3'],['trimestral',4,'T4'],['anual',1,'Año']]) {
  const { desde, hasta } = rangoDePeriodo(tipo, 2026, tri, 1);
  const movs = filtrar(movimientos, { desde, hasta });
  const r = construirResumen(movs, { desde, hasta, periodo: etiquetaPeriodo(tipo, 2026, tri, 1) });
  const meses = tipo === 'anual' ? MES : MES.slice((tri-1)*3, (tri-1)*3+3);
  const e = meses.reduce((a,k)=>{const x=ref[k]||{ing:0,egr:0,mov:0};return {ing:a.ing+x.ing,egr:a.egr+x.egr,mov:a.mov+x.mov};},{ing:0,egr:0,mov:0});
  const bad = r.movimientos !== e.mov || Math.abs(r.ingresos-e.ing)>1 || Math.abs(r.egresos-e.egr)>1;
  if (bad) ok = false;
  console.log(`${lbl}: app ${r.movimientos} mov $${r.ingresos.toFixed(0)}/$${r.egresos.toFixed(0)} | ref ${e.mov} mov $${e.ing.toFixed(0)}/$${e.egr.toFixed(0)} ${bad ? '  <-- DIFERENCIA' : 'ok'}`);
}
console.log(ok ? '\nTODO COINCIDE' : '\nHAY DIFERENCIAS');
