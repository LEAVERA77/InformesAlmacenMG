// Genera un DOCX por período y verifica que el contenido esté filtrado.
import puppeteer from 'puppeteer';
import fs from 'node:fs';
const outDir = '/tmp/out-filtro';
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const b = await puppeteer.launch({ args: ['--no-sandbox'] });
const p = await b.newPage();
const c = await p.createCDPSession();
await c.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: outDir });
await p.goto('http://127.0.0.1:8080/index.html', { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 500));

const b64 = fs.readFileSync('examples/Informe Almacén- Diciembre 04-2026.pdf').toString('base64');
await p.evaluate(async (b64) => {
  const bin = atob(b64); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const dt = new DataTransfer();
  dt.items.add(new File([arr], 'informe.pdf', { type: 'application/pdf' }));
  const inp = document.getElementById('file'); inp.files = dt.files;
  inp.dispatchEvent(new Event('change', { bubbles: true }));
}, b64);
await p.waitForFunction(() => /movimientos leídos/.test(document.getElementById('status').textContent), { timeout: 180000 });

const casos = [
  { tipo: 'mensual', mes: '2', anexo: true, label: 'mensual-marzo' },
  { tipo: 'mensual', mes: '11', label: 'mensual-diciembre' },
  { tipo: 'trimestral', trim: '3', label: 'trimestral-t3' },
  { tipo: 'anual', label: 'anual' },
];
for (const caso of casos) {
  await p.click(`.chip[data-tipo="${caso.tipo}"]`);
  if (caso.mes) await p.select('#mes', caso.mes);
  if (caso.trim) await p.select('#trim', caso.trim);
  const anexo = await p.$eval('#anexo', (e) => e.checked);
  if (caso.anexo && !anexo) await p.click('#anexo');
  await p.click('#btnGenerar');
  await p.waitForFunction(() => /Vista previa lista/.test(document.getElementById('genStatus').textContent), { timeout: 120000 });
  const kpis = await p.$$eval('.kpi .v', (els) => els.map((e) => e.textContent).join(' | '));
  console.log(`${caso.label}: ${await p.$eval('#preview h2', (e) => e.textContent)} -> ${kpis}`);
  await p.click('#btnDocx');
  await p.waitForFunction(() => /Informe generado/.test(document.getElementById('genStatus').textContent), { timeout: 180000 });
  await new Promise((r) => setTimeout(r, 1500));
}
await b.close();
console.log('archivos:', fs.readdirSync(outDir));
