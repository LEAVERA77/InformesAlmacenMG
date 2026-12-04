// Prueba de index.html autocontenido: lo abre con file:// y con http:// y verifica
// que lea el PDF y genere el DOCX.
import puppeteer from 'puppeteer';
import fs from 'node:fs';

const modo = process.argv[2] || 'file';
const url = modo === 'file'
  ? 'file:///home/user/repo/index.html'
  : 'http://127.0.0.1:8080/index.html';
const pdf = process.argv[3] || '/home/user/_wt/informe.pdf';
const tipo = process.argv[4] || 'trimestral';
const anexo = process.argv[5] === 'anexo';
const outDir = '/tmp/out-single';
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });

const browser = await puppeteer.launch({ args: ['--no-sandbox', '--allow-file-access-from-files'] });
const page = await browser.newPage();
await page.setViewport({ width: 1300, height: 1000 });
const errs = [];
page.on('pageerror', (e) => errs.push(e.message));
page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const client = await page.createCDPSession();
await client.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: outDir });

await page.goto(url, { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 800));
const b64 = fs.readFileSync(pdf).toString('base64');
const nombre = pdf.split('/').pop();
await page.evaluate(async (b64, nombre) => {
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const f = new File([arr], nombre, { type: 'application/pdf' });
  const dt = new DataTransfer();
  dt.items.add(f);
  const inp = document.getElementById('file');
  inp.files = dt.files;
  inp.dispatchEvent(new Event('change', { bubbles: true }));
}, b64, nombre);

await page.waitForFunction(() => /movimientos leídos|No se pudo/.test(document.getElementById('status').textContent), { timeout: 180000 });
console.log(modo, '|', await page.$eval('#status', (e) => e.textContent));

await page.click(`.chip[data-tipo="${tipo}"]`);
if (anexo) await page.click('#anexo');
await page.click('#btnGenerar');
await page.waitForFunction(() => /Vista previa lista|Error|otro período/.test(document.getElementById('genStatus').textContent), { timeout: 120000 });
console.log('   KPIs:', await page.$$eval('.kpi .v', (els) => els.map((e) => e.textContent).join(' | ')));
console.log('   gráficos en la vista previa:', await page.$$eval('.chartbox svg', (e) => e.length));
await page.screenshot({ path: `${outDir}/preview-${modo}.png` });

await page.click('#btnDocx');
await page.waitForFunction(() => /Informe generado|Error/.test(document.getElementById('genStatus').textContent), { timeout: 180000 });
console.log('   ', await page.$eval('#genStatus', (e) => e.textContent));
await new Promise((r) => setTimeout(r, 2500));
console.log('   archivos:', fs.readdirSync(outDir).join(', '));
if (errs.length) console.log('   AVISOS:', [...new Set(errs)].slice(0, 4));
await browser.close();
