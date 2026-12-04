import * as esbuild from 'esbuild';
import { cp, mkdir } from 'node:fs/promises';

const watch = process.argv.includes('--watch');

async function build() {
  await mkdir('docs', { recursive: true });
  await esbuild.build({
    entryPoints: ['src/app.js'],
    bundle: true,
    format: 'esm',
    target: ['es2020'],
    outfile: 'docs/app.js',
    minify: !watch,
    sourcemap: false,
    legalComments: 'none',
    loader: { '.mjs': 'js' },
  });
  await cp('src/index.html', 'docs/index.html');
  await cp('node_modules/pdfjs-dist/build/pdf.worker.min.mjs', 'docs/pdf.worker.min.mjs');
  console.log('✔ build docs/');
}

if (watch) {
  const ctx = await esbuild.context({
    entryPoints: ['src/app.js'],
    bundle: true,
    format: 'esm',
    target: ['es2020'],
    outfile: 'docs/app.js',
    sourcemap: true,
    loader: { '.mjs': 'js' },
  });
  await ctx.watch();
  await cp('src/index.html', 'docs/index.html');
  console.log('👀 watching…');
} else {
  await build();
}
