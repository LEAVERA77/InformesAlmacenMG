import fs from 'node:fs';
import { extractMovimientos } from '../src/extract.js';
const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
const data = new Uint8Array(fs.readFileSync(process.argv[2]));
const pdf = await pdfjs.getDocument({data}).promise;
const { movimientos } = await extractMovimientos(pdf);
fs.writeFileSync(process.argv[3], JSON.stringify(movimientos.map(m=>({a:m.articulo,c:m.cantidad,cu:m.costo,t:m.total,f:m.fecha,u:m.ubicacion,tp:m.tipo,tr:m.transf,va:m.vale,ce:m.centro}))));
console.log('filas', movimientos.length, 'suma', movimientos.reduce((x,y)=>x+y.total,0).toFixed(2));
