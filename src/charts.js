// Generación de gráficos como SVG (sin dependencias): se usan tanto en la
// vista previa de la web como en el informe DOCX (PNG embebido).

const PALETA = [
  '#0f4c81', '#e07b39', '#2e8b57', '#8e44ad', '#c0392b',
  '#16a2b8', '#b7950b', '#5d6d7e', '#d81b60', '#6d4c41',
];

const fmtCorto = (v) => {
  const a = Math.abs(v);
  if (a >= 1e9) return `${(v / 1e9).toFixed(1)}MM`;
  if (a >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (a >= 1e3) return `${(v / 1e3).toFixed(0)}k`;
  return String(Math.round(v));
};

const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function svgOpen(w, h) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="Helvetica, Arial, sans-serif">`;
}

function titulo(w, texto, sub) {
  return (
    `<text x="0" y="20" font-size="17" font-weight="bold" fill="#12365b">${esc(texto)}</text>` +
    (sub ? `<text x="0" y="42" font-size="13" fill="#66707a">${esc(sub)}</text>` : '')
  );
}

function ejeY(w, x, y0, y1, max) {
  let out = '';
  for (let i = 0; i <= 4; i++) {
    const v = (max / 4) * i;
    const y = y1 - ((y1 - y0) * i) / 4;
    out += `<line x1="${x}" y1="${y.toFixed(1)}" x2="${w}" y2="${y.toFixed(1)}" stroke="#e3e8ee" stroke-width="1"/>`;
    out += `<text x="${x - 6}" y="${(y + 4).toFixed(1)}" font-size="10" fill="#6b7785" text-anchor="end">${fmtCorto(v)}</text>`;
  }
  return out;
}

// --- 1. Barras agrupadas ingreso / egreso por mes ---------------------------
export function chartSerieMensual(serie, { width = 1000, height = 380 } = {}) {
  // Tres corrientes de ingreso separadas (nunca sumadas entre sí) y los egresos:
  // 1) recepciones desde el Almacén Central de Paraná, 2) devoluciones de materiales,
  // 3) ingresos propios del almacén, 4) egresos.
  const m = { l: 58, r: 12, t: 52, b: 62 };
  const w = width - m.l - m.r;
  const h = height - m.t - m.b;
  const max = Math.max(1, ...serie.map((d) => Math.max(d.ingreso, d.egreso)));
  const series = [
    { campo: 'parana', color: '#1f6fb2', nombre: 'Desde Paraná' },
    { campo: 'devolucion', color: '#7b5ea7', nombre: 'Devoluciones' },
    { campo: 'propio', color: '#2e8b57', nombre: 'Ingresos propios' },
    { campo: 'egreso', color: '#e07b39', nombre: 'Egresos' },
  ];
  let s = svgOpen(width, height);
  s += `<rect width="${width}" height="${height}" fill="#ffffff"/>`;
  s += titulo(0, 'Evolución mensual de ingresos y egresos',
    'Las tres corrientes de ingreso se muestran separadas (no se suman entre sí)');
  s += ejeY(m.l + w, m.l, m.t, m.t + h, max);
  const paso = w / Math.max(1, serie.length);
  const bw = Math.max(4, (paso * 0.72) / series.length);
  serie.forEach((d, i) => {
    const cx = m.l + paso * (i + 0.5);
    series.forEach((sf, k) => {
      const val = d[sf.campo] || 0;
      if (val <= 0) return;
      const hh = (val / max) * h;
      const x = cx - (bw * series.length) / 2 + k * bw;
      s += `<rect x="${x.toFixed(1)}" y="${(m.t + h - hh).toFixed(1)}" width="${(bw - 1).toFixed(1)}" height="${hh.toFixed(1)}" fill="${sf.color}"/>`;
    });
    // se rotula el egreso (o el ingreso desde Paraná si no hubo egresos); con
    // muchos meses las etiquetas se escalonan en dos niveles para no superponerse
    const valorTxt = d.egreso > 0 ? d.egreso : d.parana;
    if (valorTxt > 0) {
      const hh = (valorTxt / max) * h;
      const nivel = serie.length > 6 ? (i % 2) * 11 : 0;
      s += `<text x="${cx.toFixed(1)}" y="${(m.t + h - hh - 6 - nivel).toFixed(1)}" font-size="9" fill="#41505e" text-anchor="middle">${fmtCorto(valorTxt)}</text>`;
    }
    s += `<text x="${cx.toFixed(1)}" y="${m.t + h + 16}" font-size="10" fill="#41505e" text-anchor="middle">${esc(d.etiqueta)}</text>`;
  });
  s += `<line x1="${m.l}" y1="${m.t + h}" x2="${m.l + w}" y2="${m.t + h}" stroke="#9aa7b4"/>`;
  let lx = m.l;
  const ly = height - 22;
  for (const sf of series) {
    s += `<rect x="${lx}" y="${ly - 9}" width="11" height="11" fill="${sf.color}"/>`;
    s += `<text x="${lx + 17}" y="${ly}" font-size="11" fill="#41505e">${sf.nombre}</text>`;
    lx += 26 + sf.nombre.length * 6.3;
  }
  s += '</svg>';
  return s;
}

// --- 2. Torta / dona por tipo de transacción -------------------------------
export function chartTorta(items, {
  width = 900, height = null,
  tituloTxt = 'Distribución por tipo de transacción',
  sub = 'Participación sobre el valor total movilizado',
} = {}) {
  if (!height) height = Math.max(300, 120 + items.length * 26);
  const datos = items
    .map((d) => ({ nombre: d.nombre, valor: d.ingreso + d.egreso }))
    .filter((d) => d.valor > 0)
    .sort((a, b) => b.valor - a.valor);
  let s = svgOpen(width, height);
  s += `<rect width="${width}" height="${height}" fill="#ffffff"/>`;
  s += titulo(0, tituloTxt, sub);
  if (!datos.length) {
    return s + `<text x="${width / 2}" y="${height / 2}" font-size="13" fill="#98a2ad" text-anchor="middle">Sin datos</text></svg>`;
  }
  const total = datos.reduce((a, b) => a + b.valor, 0);
  const cx = 175, cy = 200, R = 105, r = 58;
  let a0 = -Math.PI / 2;
  const arc = (a1, a2, R1, r1) => {
    const p = (ang, rad) => [cx + rad * Math.cos(ang), cy + rad * Math.sin(ang)];
    const [x1, y1] = p(a1, R1), [x2, y2] = p(a2, R1), [x3, y3] = p(a2, r1), [x4, y4] = p(a1, r1);
    const large = a2 - a1 > Math.PI ? 1 : 0;
    return `M${x1.toFixed(1)},${y1.toFixed(1)} A${R1},${R1} 0 ${large} 1 ${x2.toFixed(1)},${y2.toFixed(1)} L${x3.toFixed(1)},${y3.toFixed(1)} A${r1},${r1} 0 ${large} 0 ${x4.toFixed(1)},${y4.toFixed(1)} Z`;
  };
  datos.forEach((d, i) => {
    const a1 = a0 + (d.valor / total) * Math.PI * 2;
    s += `<path d="${arc(a0, a1, R, r)}" fill="${PALETA[i % PALETA.length]}" stroke="#fff" stroke-width="1.5"/>`;
    a0 = a1;
  });
  s += `<text x="${cx}" y="${cy - 4}" font-size="12" fill="#6b7785" text-anchor="middle">Total movilizado</text>`;
  s += `<text x="${cx}" y="${cy + 18}" font-size="17" font-weight="bold" fill="#12365b" text-anchor="middle">$${fmtCorto(total)}</text>`;
  const lx = 340;
  const lh = Math.min(24, (height - 70) / Math.max(1, datos.length));
  const maxNombre = 46;
  datos.forEach((d, i) => {
    const y = 78 + i * lh;
    const pct = ((d.valor / total) * 100).toFixed(1);
    const nombre = d.nombre.length > maxNombre ? `${d.nombre.slice(0, maxNombre - 1)}…` : d.nombre;
    s += `<rect x="${lx}" y="${y - 9}" width="11" height="11" fill="${PALETA[i % PALETA.length]}"/>`;
    s += `<text x="${lx + 17}" y="${y}" font-size="11" fill="#33414f">${esc(nombre)}</text>`;
    s += `<text x="${width - 10}" y="${y}" font-size="11" fill="#33414f" text-anchor="end">$${fmtCorto(d.valor)} · ${pct}%</text>`;
  });
  s += '</svg>';
  return s;
}

// --- 3. Barras horizontales (materiales) -----------------------------------
// Pensado para leerse impreso: nombres completos en hasta dos líneas, código
// del artículo debajo y valores grandes al final de cada barra. La altura de
// cada fila se calcula según el texto, así nunca se superponen.
export function chartBarrasHoriz(items, {
  width = 780,
  height = null,
  tituloTxt = '',
  sub = '',
  campo = 'monto',
  unidad = '$',
  mostrarCodigo = true,
} = {}) {
  const datos = items.filter((d) => d[campo] > 0).slice(0, 10);

  // 780 px de ancho insertados a 16,5 cm: 1 px ≈ 0,6 pt, así los 15 px del
  // nombre equivalen a ~9 pt impresos (legible en A4)
  const FS_NOMBRE = 15;
  const FS_COD = 13;
  const FS_VAL = 15;
  const x0 = 400;
  const anchoBarra = Math.max(140, width - x0 - 120);
  const ALTO_BARRA = 23;
  const SEPARACION = 15;
  const TOPE = 66;

  const anchoTexto = x0 - 20;

  // corta el texto en como máximo dos líneas sin partir palabras
  const enLineas = (texto, maxPx, fs) => {
    const ancho = (t) => t.length * fs * 0.52; // estimación para Helvetica
    const palabras = String(texto).split(/\s+/).filter(Boolean);
    const lineas = [];
    let act = '';
    for (const p of palabras) {
      const prueba = act ? `${act} ${p}` : p;
      if (ancho(prueba) <= maxPx || !act) act = prueba;
      else { lineas.push(act); act = p; }
    }
    if (act) lineas.push(act);
    if (lineas.length > 2) {
      const resto = lineas.slice(1).join(' ');
      lineas.length = 1;
      let segunda = '';
      for (const p of resto.split(' ')) {
        if (ancho(`${segunda} ${p}`) > maxPx - 14) break;
        segunda = segunda ? `${segunda} ${p}` : p;
      }
      lineas.push(segunda ? `${segunda}...` : '...');
    }
    return lineas;
  };

  // 1º paso: preparar cada fila y su altura
  const filas = datos.map((d) => {
    const descripcion = (d.descripcion || d.nombre || '').trim();
    const codigo = mostrarCodigo && d.articulo ? String(d.articulo) : '';
    const lineas = enLineas(descripcion || codigo || '(sin descripción)', anchoTexto, FS_NOMBRE);
    const altoTexto = lineas.length * (FS_NOMBRE + 4) + (codigo ? FS_COD + 6 : 0);
    return {
      d, codigo, lineas,
      altoFila: Math.max(altoTexto, ALTO_BARRA) + SEPARACION,
    };
  });

  const altoTotal = filas.reduce((a, b) => a + b.altoFila, 0);
  const h = height || TOPE + altoTotal + 12;

  let s = svgOpen(width, h);
  s += `<rect width="${width}" height="${h}" fill="#ffffff"/>`;
  s += titulo(0, tituloTxt, sub);
  if (!filas.length) {
    return s + `<text x="${width / 2}" y="${h / 2}" font-size="16" fill="#98a2ad" text-anchor="middle">Sin datos</text></svg>`;
  }

  const max = Math.max(...datos.map((d) => d[campo]));

  // 2º paso: dibujar
  let y = TOPE;
  filas.forEach((f, i) => {
    const { d, codigo, lineas, altoFila } = f;
    const centro = y + altoFila / 2;
    const yBarra = centro - ALTO_BARRA / 2;
    const altoTexto = lineas.length * (FS_NOMBRE + 4) + (codigo ? FS_COD + 6 : 0);

    if (i % 2 === 0) {
      s += `<rect x="6" y="${(y + 2).toFixed(1)}" width="${width - 12}" height="${(altoFila - 4).toFixed(1)}" fill="#f6f9fc" rx="4"/>`;
    }

    const yTexto = centro - altoTexto / 2 + FS_NOMBRE;
    lineas.forEach((linea, k) => {
      const yy = yTexto + k * (FS_NOMBRE + 4);
      s += `<text x="${x0 - 14}" y="${yy.toFixed(1)}" font-size="${FS_NOMBRE}" fill="#1d2733" text-anchor="end">${esc(linea)}</text>`;
    });
    if (codigo) {
      const yy = yTexto + lineas.length * (FS_NOMBRE + 4) + 3;
      s += `<text x="${x0 - 14}" y="${yy.toFixed(1)}" font-size="${FS_COD}" fill="#6b7785" text-anchor="end">${esc(codigo)}</text>`;
    }

    const bw = Math.max(2, (d[campo] / max) * anchoBarra);
    s += `<rect x="${x0}" y="${yBarra.toFixed(1)}" width="${bw.toFixed(1)}" height="${ALTO_BARRA}" fill="${PALETA[i % PALETA.length]}" rx="3"/>`;
    const val = unidad === '$' ? `$ ${fmtCorto(d[campo])}` : fmtCorto(d[campo]);
    s += `<text x="${(x0 + bw + 8).toFixed(1)}" y="${(yBarra + ALTO_BARRA / 2 + 5).toFixed(1)}" font-size="${FS_VAL}" font-weight="bold" fill="#33414f">${val}</text>`;

    y += altoFila;
  });

  s += '</svg>';
  return s;
}

// --- 4. Línea de saldo acumulado ------------------------------------------
export function chartSaldoAcumulado(serie, { width = 900, height = 300, tituloTxt = 'Saldo acumulado del período' } = {}) {
  let s = svgOpen(width, height);
  s += `<rect width="${width}" height="${height}" fill="#ffffff"/>`;
  s += titulo(0, tituloTxt, 'Ingresos menos egresos, acumulado mes a mes');
  if (!serie.length) return s + '</svg>';
  const m = { l: 62, r: 16, t: 52, b: 40 };
  const w = width - m.l - m.r, h = height - m.t - m.b;
  let acc = 0;
  const pts = serie.map((d, i) => {
    acc += d.ingreso - d.egreso;
    return { x: m.l + (w / Math.max(1, serie.length - 1)) * i, y: acc, etiqueta: d.etiqueta };
  });
  const vals = pts.map((p) => p.y).concat([0]);
  const min = Math.min(...vals), max = Math.max(...vals);
  const span = max - min || 1;
  const py = (v) => m.t + h - ((v - min) / span) * h;
  s += `<line x1="${m.l}" y1="${py(0)}" x2="${m.l + w}" y2="${py(0)}" stroke="#c9d3dd" stroke-dasharray="4 3"/>`;
  s += `<text x="${m.l - 6}" y="${py(0) + 4}" font-size="10" fill="#6b7785" text-anchor="end">0</text>`;
  s += `<text x="${m.l - 6}" y="${py(max) + 4}" font-size="10" fill="#6b7785" text-anchor="end">${fmtCorto(max)}</text>`;
  s += `<text x="${m.l - 6}" y="${py(min) + 4}" font-size="10" fill="#6b7785" text-anchor="end">${fmtCorto(min)}</text>`;
  const dpath = pts.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(1)},${py(p.y).toFixed(1)}`).join(' ');
  s += `<path d="${dpath}" fill="none" stroke="#0f4c81" stroke-width="2.5"/>`;
  s += `<path d="${dpath} L${pts[pts.length - 1].x.toFixed(1)},${py(0).toFixed(1)} L${pts[0].x.toFixed(1)},${py(0).toFixed(1)} Z" fill="#0f4c81" opacity="0.08"/>`;
  pts.forEach((p) => {
    s += `<circle cx="${p.x.toFixed(1)}" cy="${py(p.y).toFixed(1)}" r="3" fill="#0f4c81"/>`;
    s += `<text x="${p.x.toFixed(1)}" y="${m.t + h + 16}" font-size="10" fill="#41505e" text-anchor="middle">${esc(p.etiqueta)}</text>`;
  });
  s += '</svg>';
  return s;
}

export function svgADataUrl(svg) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export async function svgAPng(svg, width = 1400) {
  // Renderiza el SVG en un canvas para poder insertarlo en el DOCX.
  const m = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  const vw = m ? parseFloat(m[1]) : width;
  const vh = m ? parseFloat(m[2]) : width * 0.42;
  const scale = 2.2;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.scale(scale, scale);
  const img = new Image();
  const url = 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
  await new Promise((res, rej) => {
    img.onload = res;
    img.onerror = rej;
    img.src = url;
  });
  ctx.drawImage(img, 0, 0, vw, vh);
  const dataUrl = canvas.toDataURL('image/png');
  return { dataUrl, width: vw, height: vh };
}

export { PALETA, fmtCorto };
