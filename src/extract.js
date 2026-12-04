// Parseo de los PDF de movimientos de almacén (export ENERSA / María Grande).
// El PDF no trae tablas reales: cada fila se reconstruye agrupando los textos
// por coordenada Y y ordenándolos por X; la columna se deduce del encabezado
// detectado automáticamente.

const MESES = {
  ene: 0, feb: 1, mar: 2, abr: 3, may: 4, jun: 5,
  jul: 6, ago: 7, sep: 8, oct: 9, nov: 10, dic: 11,
};

const MESES_NOMBRE = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const MESES_CORTO = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

// orden de las columnas en el PDF
const KEYS = [
  'articulo', 'descripcion', 'unidad', 'cantidad', 'costo', 'total',
  'fecha', 'subinv', 'transf', 'vale', 'centro', 'ubicacion', 'tipo', 'organizacion',
];

export function norm(s) {
  return String(s || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function parseNum(txt) {
  if (txt == null) return NaN;
  let s = String(txt).trim().replace(/\s/g, '');
  if (!s || s === '-') return NaN;
  // formato es-AR: punto = miles, coma = decimales (y a veces coma de miles)
  if (s.includes(',') && s.includes('.')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  if (!/^-?\d*\.?\d+(e-?\d+)?$/.test(s)) return NaN;
  return parseFloat(s);
}

export function parseDate(txt) {
  const m = /(\d{1,2})-([a-zA-ZáéíóúÁÉÍÓÚ]{3})-(\d{2,4})/.exec(String(txt || ''));
  if (!m) return null;
  const d = parseInt(m[1], 10);
  const mo = MESES[m[2].toLowerCase().slice(0, 3)];
  if (mo === undefined) return null;
  let y = parseInt(m[3], 10);
  if (y < 100) y += y < 70 ? 2000 : 1900;
  return { y, m: mo, d };
}

const esNumero = (t) => /^-?[\d.,]+$/.test(t) && /\d/.test(t);
const ES_SIGNO = /^[-–—]$/;
const esFecha = (t) => /^\d{1,2}-[a-zA-Z]{3}-\d{2}/.test(t);

// ---------------------------------------------------------------------------
// Encabezado -> posiciones de columna
// ---------------------------------------------------------------------------
function columnasDesdeEncabezado(items) {
  const cols = {};
  const found = [];
  const asigna = (key, x) => {
    if (x == null) return;
    const prev = cols[key];
    if (prev == null) cols[key] = x;
    else cols[key] = Math.max(prev, x); // se queda con la última aparición
  };
  for (const it of items) {
    const t = norm(it.str);
    const x = it.x;
    if (/^articulo/.test(t)) found.push(['articulo', x]);
    else if (/^descripcion/.test(t)) found.push(['descripcion', x]);
    else if (/^unidad/.test(t)) found.push(['unidad', x]);
    else if (/^cantidad/.test(t)) found.push(['cantidad', x]);
    else if (/^costo\s*hist/.test(t)) found.push(['costo', x]);
    else if (/^costo\s*total/.test(t)) found.push(['total', x]);
    else if (/^fecha/.test(t)) found.push(['fecha', x]);
    else if (/subinventario/.test(t) && /nombre/.test(t)) found.push(['subinv', x]);
    else if (/^transfer/.test(t)) found.push(['transf', x]);
    else if (/nro\.?\s*vale/.test(t)) found.push(['vale', x]);
    else if (/^centro/.test(t)) found.push(['centro', x]);
    else if (/^ubic/.test(t)) found.push(['ubicacion', x]);
    else if (/tipo de transacci/.test(t)) found.push(['tipo', x]);
    else if (/organizaci/.test(t)) found.push(['organizacion', x]);
  }
  for (const [k, x] of found) asigna(k, x);
  return cols;
}

// posición "de corte" de cada columna: la x de la siguiente columna conocida
function limites(cols) {
  const orden = KEYS.filter((k) => cols[k] != null).sort((a, b) => cols[a] - cols[b]);
  const out = {};
  orden.forEach((k, i) => {
    out[k] = { desde: cols[k], hasta: i + 1 < orden.length ? cols[orden[i + 1]] : Infinity };
  });
  return out;
}

function claveDeX(x, lim) {
  let key = null;
  for (const k of Object.keys(lim)) {
    if (x >= lim[k].desde - 1) key = k;
  }
  return key;
}

// ---------------------------------------------------------------------------
function parseFila(items, lim) {
  const row = {
    articulo: '', descripcion: '', unidad: '', cantidad: 0, costo: null, total: 0,
    fecha: null, subinv: '', transf: '', vale: '', centro: '', ubicacion: '',
    tipo: '', organizacion: '',
  };
  const textos = {};

  // Zona numérica: entre el final de "Unidad" y el comienzo de "Fecha".
  // Los importes se alinean a la derecha, así que se toman por posición y no
  // por columna: se evita depender de que el texto caiga justo en su columna.
  const desdeNum = (lim.unidad ? lim.unidad.desde : 250) + 12;
  const hastaNum = lim.fecha ? lim.fecha.desde : 440;
  const tokens = items
    .filter(
      (it) =>
        (esNumero(it.str) || ES_SIGNO.test(it.str)) &&
        it.x > desdeNum && it.x < hastaNum
    )
    .sort((a, b) => a.x - b.x);

  for (const it of items) {
    const key = claveDeX(it.x, lim);
    if (!key) continue;
    if (key === 'cantidad' || key === 'costo' || key === 'total') continue;
    if (key === 'fecha') {
      textos.fecha = textos.fecha ? `${textos.fecha} ${it.str}` : it.str;
      continue;
    }
    textos[key] = textos[key] ? `${textos[key]} ${it.str}` : it.str;
  }
  const nums = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (ES_SIGNO.test(t.str)) {
      // el signo menos viene como token aparte: se aplica al número siguiente
      const sig = tokens[i + 1];
      if (sig) {
        nums.push(-Math.abs(parseNum(sig.str)));
        i++;
      }
      continue;
    }
    let v = parseNum(t.str);
    if (Number.isNaN(v)) continue;
    nums.push(v);
  }

  row.articulo = (textos.articulo || '').split(/\s+/)[0] || '';
  row.descripcion = (textos.descripcion || '').replace(/\s+/g, ' ').trim();
  row.unidad = (textos.unidad || '').split(/\s+/)[0] || '';
  row.centro = (textos.centro || '').replace(/\s+/g, ' ').trim();
  row.ubicacion = (textos.ubicacion || '').replace(/\s+/g, ' ').trim();
  row.tipo = (textos.tipo || '').replace(/\s+/g, ' ').trim();
  row.organizacion = (textos.organizacion || '').replace(/\s+/g, ' ').trim();
  row.transf = (textos.transf || '').trim();
  row.vale = (textos.vale || '').trim();
  row.subinv = (textos.subinv || '').trim();

  // fecha: "02-dic-26 553" -> fecha + subinventario
  const ftxt = (textos.fecha || '').trim();
  const dm = /(\d{1,2}-[a-zA-Z]{3}-\d{2,4})\s*(\S+)?/.exec(ftxt);
  if (dm) {
    row.fecha = parseDate(dm[1]);
    if (dm[2] && /^\d{2,4}$/.test(dm[2])) row.subinv = dm[2];
  }

  // numéricos: [cantidad, costo histórico, costo total]
  if (nums.length >= 3) {
    const total = nums[nums.length - 1];
    const costo = nums[nums.length - 2];
    const cantidad = nums[nums.length - 3];
    row.cantidad = cantidad;
    row.costo = costo;
    row.total = total;
    // control de consistencia: si no cierra, se descarta el costo unitario
    if (Math.abs(Math.abs(cantidad * costo) - Math.abs(total)) > Math.max(1.5, Math.abs(total) * 0.002)) {
      row.costo = cantidad ? Math.abs(total / cantidad) : null;
    }
  } else if (nums.length === 2) {
    row.cantidad = nums[0];
    row.total = nums[1];
    row.costo = nums[0] ? Math.abs(nums[1] / nums[0]) : null;
  } else if (nums.length === 1) {
    row.cantidad = nums[0];
    row.total = 0;
  }

  // si el número de vale quedó en la columna de transferencia
  if (!row.vale && /^[A-Z]{2}-\d{4}-\d{3}/.test(row.transf)) {
    row.vale = row.transf;
    row.transf = '';
  }
  // separa ubicación y tipo cuando vienen pegados
  if (!row.tipo && row.ubicacion) {
    const m = /^(.*?)(0000-No Aplic.*|[A-Z]{2}\s+(?:Mantenimiento|Proyecto|Vale.*|Rcp.*|Devoluc.*))$/.exec(row.ubicacion);
    if (m) {
      row.ubicacion = m[1].trim();
      row.tipo = m[2].trim();
    }
  }
  return row;
}

// ---------------------------------------------------------------------------
function paginaARegistros(textData, colsPrevias) {
  const lineMap = new Map();
  for (const it of textData.items) {
    if (!it.str || !it.str.trim()) continue;
    const x = it.transform[4];
    const y = Math.round(it.transform[5] * 2) / 2;
    if (!lineMap.has(y)) lineMap.set(y, []);
    lineMap.get(y).push({ x, y, str: it.str.trim() });
  }
  const lineas = [...lineMap.values()].map((l) => l.sort((a, b) => a.x - b.x));

  // línea de encabezado (sólo aparece en la primera página)
  const enc = lineas.find((l) => l.some((i) => /^articulo$/i.test(norm(i.str))));
  const cols =
    (enc && columnasDesdeEncabezado(enc)) ||
    colsPrevias ||
    { articulo: 56, descripcion: 92, unidad: 279, cantidad: 309, costo: 339, total: 369, fecha: 400, vale: 490, centro: 520, ubicacion: 623, tipo: 654, organizacion: 732 };
  const lim = limites(cols);

  const rows = [];
  for (const items of lineas) {
    if (items === enc) continue;
    const first = items[0];
    if (!/^\d{6,}$/.test(first.str)) continue; // toda fila válida arranca con el código
    const row = parseFila(items, lim);
    if (row.articulo && row.fecha) rows.push(row);
  }
  return { rows, cols };
}

export async function extractMovimientos(pdf, { onProgress } = {}) {
  const total = pdf.numPages;
  const rows = [];
  const avisos = [];
  let cols = null;
  for (let p = 1; p <= total; p++) {
    const page = await pdf.getPage(p);
    const textData = await page.getTextContent();
    const res = paginaARegistros(textData, cols);
    cols = res.cols;
    rows.push(...res.rows);
    if (onProgress) onProgress(Math.round((p / total) * 100), p, total);
    page.cleanup();
  }
  const sinTipo = rows.filter((r) => !r.tipo).length;
  if (sinTipo) {
    avisos.push(
      `${sinTipo} filas no traen tipo de transacción (el PDF “por tipo de transacción” no incluye esa columna): se clasifican por el signo del importe.`
    );
  }
  const sinVale = rows.filter((r) => !r.vale).length;
  if (sinVale) avisos.push(`${sinVale} filas sin número de vale (informe resumido por tipo de transacción).`);
  return { movimientos: rows, avisos, paginas: total };
}

export { MESES_NOMBRE, MESES_CORTO, parseFila, columnasDesdeEncabezado, limites, KEYS, esNumero, ES_SIGNO };
