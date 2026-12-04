// Verifica el flujo de descarga: sin vista previa, con vista previa y botón alternativo.
import puppeteer from 'puppeteer';
import fs from 'node:fs';

const outDir = '/tmp/out-dl';
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const pdf = 'examples/Informe Almacén- Diciembre 04-2026.pdf';

const b = await puppeteer.launch({ args: ['--no-sandbox'] });
const p = await b.newPage();
await p.setViewport({ width: 1300, height: 950 });
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
const c = await p.createCDPSession();
await c.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: outDir });

await p.goto('http://127.0.0.1:8080/index.html', { waitUntil: 'load' });
await new Promise((r) => setTimeout(r, 500));
console.log('estado inicial del botón DOCX:', await p.$eval('#btnDocx', (e) => e.disabled), '|', await p.$eval('#genStatus', (e) => e.textContent));

const b64 = fs.readFileSync(pdf).toString('base64');
await p.evaluate(async (b64) => {
  const bin = atob(b64); const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  const dt = new DataTransfer();
  dt.items.add(new File([arr], 'informe.pdf', { type: 'application/pdf' }));
  const inp = document.getElementById('file');
  inp.files = dt.files;
  inp.dispatchEvent(new Event('change', { bubbles: true }));
}, b64);
await p.waitForFunction(() => /movimientos leídos|No se pudo/.test(document.getElementById('status').textContent), { timeout: 180000 });
console.log('tras subir el PDF:', await p.$eval('#status', (e) => e.textContent));
console.log('   botón DOCX habilitado?', !(await p.$eval('#btnDocx', (e) => e.disabled)));

// 1) intentar descargar sin vista previa (clic forzado)
await p.$eval('#btnDocx', (e) => e.removeAttribute('disabled'));
await p.click('#btnDocx');
await new Promise((r) => setTimeout(r, 1500));
console.log('clic sin vista previa ->', await p.$eval('#genStatus', (e) => e.textContent));

// 2) generar vista previa y descargar
await p.click('#btnGenerar');
await p.waitForFunction(() => /Vista previa lista|Error/.test(document.getElementById('genStatus').textContent), { timeout: 120000 });
console.log('tras vista previa ->', await p.$eval('#genStatus', (e) => e.textContent));
await p.click('#btnDocx');
await p.waitForFunction(() => /Informe generado|Error/.test(document.getElementById('genStatus').textContent), { timeout: 180000 });
console.log('tras descargar ->', await p.$eval('#genStatus', (e) => e.textContent));
await new Promise((r) => setTimeout(r, 3000));

// 3) botón alternativo
const manual = await p.$eval('#descargaManual', (e) => getComputedStyle(e).display);
console.log('caja de descarga manual visible:', manual !== 'none', '| botón habilitado:', !(await p.$eval('#btnGuardar', (e) => e.disabled)));
await p.click('#btnGuardar');
await new Promise((r) => setTimeout(r, 3000));

const docs = fs.readdirSync(outDir).filter((f) => f.endsWith('.docx'));
console.log('DOCX descargados:', docs);
if (docs.length) console.log('   tamaño:', (fs.statSync(`${outDir}/${docs[0]}`).size / 1024).toFixed(0), 'KB');
if (errs.length) console.log('ERRORES:', [...new Set(errs)]);
await b.close();
