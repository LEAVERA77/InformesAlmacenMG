import fs from 'node:fs';
import { extractMovimientos, norm } from '../src/extract.js';
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const pdf = await pdfjs.getDocument({ data: new Uint8Array(fs.readFileSync('examples/Informe Almacén- Diciembre 04-2026.pdf')) }).promise;
const { movimientos } = await extractMovimientos(pdf);
const agg = (key) => {
  const m = new Map();
  for (const r of movimientos) {
    const k = r[key] || '(vacío)';
    let o = m.get(k) || { k, ing: 0, egr: 0, movs: 0 };
    if (r.total >= 0) o.ing += r.total; else o.egr += Math.abs(r.total);
    o.movs++; m.set(k, o);
  }
  return [...m.values()].sort((a, b) => (b.ing + b.egr) - (a.ing + a.egr));
};
console.log('=== UBICACIONES');
for (const x of agg('ubicacion')) console.log(`  ${String(x.movs).padStart(5)} mov  ing ${x.ing.toFixed(0).padStart(12)}  egr ${x.egr.toFixed(0).padStart(12)}  ${x.k}`);
console.log('\n=== TIPOS DE TRANSACCIÓN');
for (const x of agg('tipo')) console.log(`  ${String(x.movs).padStart(5)} mov  ing ${x.ing.toFixed(0).padStart(12)}  egr ${x.egr.toFixed(0).padStart(12)}  ${x.k}`);
console.log('\n=== tipo x ubicación');
const m2 = new Map();
for (const r of movimientos) {
  const k = `${r.tipo || '(vacío)'} | ${r.ubicacion || '(vacío)'}`;
  m2.set(k, (m2.get(k) || 0) + 1);
}
for (const [k, v] of [...m2.entries()].sort((a, b) => b[1] - a[1])) console.log(`  ${String(v).padStart(5)}  ${k}`);
