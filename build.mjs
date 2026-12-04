// Build de un único archivo: index.html autocontenido (JS inline, worker de
// pdf.js embebido como Blob). Se puede abrir con doble clic o servir en Pages.
import * as esbuild from 'esbuild';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const watch = process.argv.includes('--watch');

async function generarHTML() {
  const res = await esbuild.build({
    entryPoints: ['src/app.js'],
    bundle: true,
    write: false,
    format: 'iife',
    target: ['es2020'],
    minify: !watch,
    legalComments: 'none',
    charset: 'utf8',
    loader: { '.mjs': 'js' },
  });
  const js = res.outputFiles[0].text;
  const worker = await readFile('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'utf8');
  const plantilla = await readFile('src/index.html', 'utf8');

  // El código viaja en un bloque "text/plain" y se evalúa al cargar: así el
  // parser HTML no interpreta secuencias propias de JS/XML (<!--, -->, etc.).
  const seguro = (codigo) => codigo.replace(/<\/script/gi, '<\\/script');
  const html = plantilla
    .replace('<!--APP-->', () => [
      '<script type="text/plain" id="app-code">',
      seguro(js),
      '</script>',
      '<script>',
      "window.eval(document.getElementById('app-code').textContent);",
      '</script>',
    ].join('\n'))
    .replace('<!--WORKER-->', () =>
      `<script type="text/plain" id="pdfjs-worker">${seguro(worker)}</script>`);

  await writeFile('index.html', html);
  const kb = (Buffer.byteLength(html) / 1024).toFixed(0);
  console.log(`✔ index.html (${kb} KB, autocontenido)`);
}

if (watch) {
  await generarHTML();
  const { watch: fsWatch } = await import('node:fs');
  let t = null;
  fsWatch('src', { recursive: true }, () => {
    clearTimeout(t);
    t = setTimeout(() => generarHTML().catch((e) => console.error(e.message)), 250);
  });
  console.log('👀 observando src/…');
} else {
  await rm('docs', { recursive: true, force: true });
  await generarHTML();
}
