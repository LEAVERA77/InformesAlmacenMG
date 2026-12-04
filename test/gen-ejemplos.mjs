// Genera los tres informes de ejemplo (mensual, trimestral y anual) desde el
// index.html autocontenido y los guarda en examples/.
// Uso:  node test/gen-ejemplos.mjs   (con un servidor en http://127.0.0.1:8080)
import puppeteer from 'puppeteer';
import fs from 'node:fs';

const url = process.argv[2] || 'http://127.0.0.1:8080/index.html';
const pdf = 'examples/Informe Almacén- Diciembre 04-2026.pdf';
const outDir = '/tmp/ejemplos';
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const casos = [
  { tipo: 'mensual', mes: '3', destino: 'Ejemplo informe mensual - Abril 2026.docx' },
  { tipo: 'trimestral', trim: '2', destino: 'Ejemplo informe trimestral - T2 2026.docx' },
  { tipo: 'anual', destino: 'Ejemplo informe anual - 2026.docx' },
];

const browser = await puppeteer.launch({ args: ['--no-sandbox', '--allow-file-access-from-files'] });
const page = await browser.newPage();
const client = await page.createCDPSession();
await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: outDir });
await page.goto(url, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 800));

const b64 = fs.readFileSync(pdf).toString('base64');
await page.evaluate(async (b64, nombre) => {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const dt = new DataTransfer();
  dt.items.add(new File([arr], nombre, { type: 'application/pdf' }));
  const inp = document.getElementById('file');
  inp.files = dt.files;
  inp.dispatchEvent(new Event('change', { bubbles: true }));
}, b64, pdf.split('/').pop());
await page.waitForFunction(() => /movimientos leídos|No se pudo/.test(document.getElementById('status').textContent), { timeout: 180000 });

for (const caso of casos) {
  await page.$eval('#anexo', (e) => { if (!e.checked) e.click(); });
  await page.click(`.chip[data-tipo="${caso.tipo}"]`);
  if (caso.mes) await page.select('#mes', caso.mes);
  if (caso.trim) await page.select('#trim', caso.trim);
  await page.$eval('#genStatus', (e) => { e.textContent = ''; });
  await page.click('#btnGenerar');
  await page.waitForFunction(() => /Vista previa lista/.test(document.getElementById('genStatus').textContent), { timeout: 120000 });
  await page.$eval('#genStatus', (e) => { e.textContent = ''; });
  await page.click('#btnDocx');
  await page.waitForFunction(() => /Informe generado/.test(document.getElementById('genStatus').textContent), { timeout: 180000 });
  await new Promise((r) => setTimeout(r, 1500));
  const archivos = fs.readdirSync(outDir).map((f) => ({ f, t: fs.statSync(`${outDir}/${f}`).mtimeMs }));
  archivos.sort((a, b) => b.t - a.t);
  fs.renameSync(`${outDir}/${archivos[0].f}`, `${outDir}/${caso.destino}`);
  fs.copyFileSync(`${outDir}/${caso.destino}`, `examples/${caso.destino}`);
  console.log('✔', caso.destino, `${(fs.statSync(`examples/${caso.destino}`).size / 1024).toFixed(0)} KB`);
}

await browser.close();
