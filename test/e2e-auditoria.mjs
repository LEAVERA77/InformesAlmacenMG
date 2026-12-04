// Recorre todos los períodos (12 meses, 4 trimestres y el año), genera el DOCX
// y compara los valores contra la referencia independiente de /tmp/ref-periodos.json.
// Uso: node test/e2e-auditoria.mjs   (antes: python3 para generar la referencia)
import puppeteer from 'puppeteer';
import { execFileSync } from 'node:child_process';
// genera la referencia independiente si no existe
import fs from 'node:fs';

// 1º: referencia independiente calculada con pymupdf (otro parser)
if (!fs.existsSync('/tmp/ref-periodos.json')) {
  execFileSync('python3', ['test/referencia.py'], { stdio: 'inherit' });
}

const outDir = '/tmp/audit';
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

const MESES = ['ene','feb','mar','abr','may','jun','jul','ago','sep','oct','nov','dic'];
const casos = [];
MESES.forEach((m, i) => casos.push({ tipo: 'mensual', mes: String(i), clave: `mensual-${m}`, id: `Mes ${m}` }));
[1,2,3,4].forEach((t) => casos.push({ tipo: 'trimestral', trim: String(t), clave: `trimestral-T${t}`, id: `T${t}` }));
casos.push({ tipo: 'anual', clave: 'anual', id: 'Año' });

let fallas = 0;
for (const caso of casos) {
  await p.click(`.chip[data-tipo="${caso.tipo}"]`);
  if (caso.mes) await p.select('#mes', caso.mes);
  if (caso.trim) await p.select('#trim', caso.trim);
  if (!(await p.$eval('#anexo', (e) => e.checked))) await p.click('#anexo');
  // se limpia el estado para no confundirlo con el del período anterior
  await p.$eval('#genStatus', (e) => { e.textContent = ''; });
  await p.click('#btnGenerar');
  await p.waitForFunction(() => /Vista previa lista/.test(document.getElementById('genStatus').textContent), { timeout: 120000 });
  await p.$eval('#genStatus', (e) => { e.textContent = ''; });
  await p.click('#btnDocx');
  await p.waitForFunction(() => /Informe generado/.test(document.getElementById('genStatus').textContent), { timeout: 180000 });
  await new Promise((r) => setTimeout(r, 1200));
  // Chrome guarda la descarga como "download": se toma ese archivo (el más
  // reciente) y no otro de una iteración anterior
  const archivos = fs.readdirSync(outDir).map((f) => ({ f, t: fs.statSync(`${outDir}/${f}`).mtimeMs }));
  archivos.sort((a, b) => b.t - a.t);
  const ultimo = archivos[0].f;
  const destino = `${outDir}/${caso.clave}.docx`;
  fs.renameSync(`${outDir}/${ultimo}`, destino);
  try {
    const salida = execFileSync('python3', ['test/audit.py', destino, caso.clave, caso.id], { encoding: 'utf8' });
    process.stdout.write(salida);
    if (!salida.includes('OK')) fallas++;
  } catch (e) {
    fallas++;
    console.log(caso.id, 'ERROR al auditar:', e.message);
  }
}
console.log(fallas ? `\n${fallas} período(s) con diferencias` : '\nTODOS LOS PERÍODOS COINCIDEN');
await b.close();
