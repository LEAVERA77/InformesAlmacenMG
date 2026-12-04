// Agregaciones y KPIs del informe.
import { MESES_NOMBRE, MESES_CORTO, norm } from './extract.js';

export const money = (v) =>
  new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v || 0);

export const money0 = (v) =>
  new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(v || 0);

export const num = (v) =>
  new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 }).format(v || 0);

// Clave de período: AAAAMM con el mes en 1..12 (enero = 01, diciembre = 12).
// Importante: no usar el índice 0..11 del mes, porque entonces enero queda en
// AAA00 y se cae de cualquier rango que empiece en AAA01.
export function claveDe(y, mIdx) {
  return y * 100 + (mIdx + 1);
}

export function keyMes(r) {
  return claveDe(r.fecha.y, r.fecha.m);
}

export function nombreMes(y, m) {
  return `${MESES_NOMBRE[m]} ${y}`;
}

export function trimestreDe(m) {
  return Math.floor(m / 3) + 1;
}

// Clasificación de movimientos por prefijo del comprobante:
//  R = ingreso / recepción,  C = consumo / salida,  D = devolución,  A = ajuste
export function clasificar(r) {
  const t = (r.tipo || '').toLowerCase();
  const n = norm(r.tipo || '');
  if (n.includes('recep') || n.startsWith('rcp')) return 'ingreso';
  if (n.includes('devoluc')) return 'devolucion';
  if (n.includes('ajuste') || n.includes('inventario')) return 'ajuste';
  if (n.includes('vale salida') || n.includes('salida') || n.includes('consumo')) return 'egreso';
  if (n.includes('proyecto') || n.includes('obra')) return 'egreso';
  if (n.includes('transfer') || n.includes('trnsto')) return 'transferencia';
  const p = (r.transf || '').slice(0, 2);
  if (p === 'DR') return 'ingreso';
  if (p === 'CG' || p === 'CO') return 'egreso';
  if (p === 'DG') return 'devolucion';
  if (p === 'AJ') return 'ajuste';
  return r.total >= 0 ? 'ingreso' : 'egreso';
}

// ---------------------------------------------------------------------------
export function filtrar(movs, { desde, hasta }) {
  return movs.filter((r) => {
    const k = keyMes(r);
    return k >= desde && k <= hasta;
  });
}

export function totales(movs) {
  let ingresos = 0, egresos = 0, cantIng = 0, cantEgr = 0;
  let nIng = 0, nEgr = 0;
  for (const r of movs) {
    if (r.total >= 0) { ingresos += r.total; cantIng += r.cantidad; nIng++; }
    else { egresos += Math.abs(r.total); cantEgr += Math.abs(r.cantidad); nEgr++; }
  }
  return {
    ingresos, egresos,
    saldo: ingresos - egresos,
    cantIng, cantEgr,
    movimientos: movs.length,
    nIng, nEgr,
    articulos: new Set(movs.map((r) => r.articulo)).size,
  };
}

function agrupar(movs, keyFn) {
  const map = new Map();
  for (const r of movs) {
    const k = keyFn(r) || '(sin dato)';
    let o = map.get(k);
    if (!o) { o = { nombre: k, ingreso: 0, egreso: 0, cantidad: 0, movs: 0 }; map.set(k, o); }
    if (r.total >= 0) o.ingreso += r.total; else o.egreso += Math.abs(r.total);
    o.cantidad += Math.abs(r.cantidad);
    o.movs++;
  }
  for (const o of map.values()) o.saldo = o.ingreso - o.egreso;
  return [...map.values()].sort((a, b) => (b.ingreso + b.egreso) - (a.ingreso + a.egreso));
}

export function serieMensual(movs, desde, hasta) {
  const out = [];
  // las claves vienen como AAAAMM con MM en 1..12
  const y1 = Math.floor(hasta / 100);
  const m1 = (hasta % 100) - 1;
  let y = Math.floor(desde / 100);
  let m = (desde % 100) - 1;
  while (y < y1 || (y === y1 && m <= m1)) {
    out.push({
      y, m, key: claveDe(y, m),
      etiqueta: `${MESES_CORTO[m]} ${String(y).slice(2)}`,
      ingreso: 0, egreso: 0, movs: 0,
      // tres corrientes separadas: nunca se suman entre sí
      parana: 0,     // recepciones desde el Almacén Central de Paraná
      devolucion: 0, // devoluciones de materiales al almacén
      propio: 0,     // ingresos propios del almacén (sin Paraná y sin devoluciones)
    });
    m++;
    if (m > 11) { m = 0; y++; }
  }
  const idx = new Map(out.map((o) => [o.key, o]));
  for (const r of movs) {
    const o = idx.get(keyMes(r));
    if (!o) continue;
    if (r.total >= 0) {
      o.ingreso += r.total;
      if (esRecepcionParana(r)) o.parana += r.total;
      else if (esDevolucion(r)) o.devolucion += r.total;
      else o.propio += r.total; // ingreso propio del almacén
    } else o.egreso += Math.abs(r.total);
    o.movs++;
  }
  for (const o of out) o.saldo = o.ingreso - o.egreso;
  return out;
}

export function topArticulos(movs, campo, n = 10) {
  const map = new Map();
  for (const r of movs) {
    const k = r.articulo;
    let o = map.get(k);
    if (!o) {
      o = { articulo: k, descripcion: r.descripcion, unidad: r.unidad, monto: 0, cantidad: 0, movs: 0 };
      map.set(k, o);
    }
    o.monto += Math.abs(r.total);
    o.cantidad += Math.abs(r.cantidad);
    o.movs++;
  }
  const arr = [...map.values()];
  arr.sort((a, b) => b[campo] - a[campo]);
  return arr.slice(0, n);
}

// Los materiales que llegan al Almacén María Grande desde el Almacén Central de
// Paraná se registran como "Rcpción Trnsto Slctud Interna" o "Recepción en
// Tránsito" (según el PDF) y vienen con ubicación "0000-No Aplicable". No son
// consumo de ninguna área: se informan por separado.
const TIPO_TRANSITO = [
  'rcpcion trnsto', 'recepcion trnsto', 'trnsto slctud interna',
  'recepcion en transito', 'rcpcion en transito', 'transito',
];

export function esRecepcionParana(r) {
  const t = norm(r.tipo || '');
  return TIPO_TRANSITO.some((k) => t.includes(k));
}

// Devoluciones de materiales al almacén: son ingresos, pero no son recepciones
// desde el Almacén Central de Paraná; se informan como corriente propia.
const TIPO_DEVOLUCION = ['devolucion', 'devoluciones'];
export function esDevolucion(r) {
  if (esRecepcionParana(r)) return false;
  const t = norm(r.tipo || '');
  return TIPO_DEVOLUCION.some((k) => t.includes(k));
}

// Ubicación geográfica depurada: los movimientos sin ubicación (recepciones
// desde Paraná) no deben figurar como un área más.
export function etiquetaUbicacion(r) {
  const u = (r.ubicacion || '').trim();
  if (!u || /^0+\s*-?\s*no aplicable/i.test(u) || /^no aplicable/i.test(u)) {
    return esRecepcionParana(r) ? 'Sin ubicación (recepción desde Paraná)' : 'Sin ubicación asignada';
  }
  return u;
}

// etiqueta de tipo de transacción: si el PDF no la trae se usa el signo
export function etiquetaTipo(r) {
  if (r.tipo) return r.tipo;
  return r.total >= 0 ? 'Recepción / ingreso' : 'Salida / egreso';
}

export function periodoLargo(tipo, anio, trimestre, mes) {
  if (tipo === 'mensual') return `${MESES_NOMBRE[mes]} ${anio}`;
  if (tipo === 'trimestral') {
    const a = (trimestre - 1) * 3;
    return `${MESES_NOMBRE[a]} – ${MESES_NOMBRE[a + 2]} de ${anio} (T${trimestre})`;
  }
  return `Enero – Diciembre de ${anio}`;
}

export function construirResumen(movs, { desde, hasta, periodo }) {
  const t = totales(movs);
  const mes = serieMensual(movs, desde, hasta);
  const porTipo = agrupar(movs, etiquetaTipo);
  const porCentro = agrupar(movs, (r) => {
    const c = (r.centro || '').trim();
    if (!c || /^0+\s*-?\s*no aplicable/i.test(c) || /^no aplicable/i.test(c)) {
      return esRecepcionParana(r) ? 'Sin centro de costo (recepción desde Paraná)' : 'Sin centro de costo asignado';
    }
    return c;
  });
  const porUbic = agrupar(movs, (r) => etiquetaUbicacion(r));

  // --- corrientes separadas: recepción desde Paraná y movimientos del almacén
  const movsParana = movs.filter(esRecepcionParana);
  const movsDevolucion = movs.filter(esDevolucion);
  // movimientos propios del almacén: sin el tránsito de Paraná y sin devoluciones
  const movsPropios = movs.filter((r) => !esRecepcionParana(r) && !esDevolucion(r));
  const movsAlmacen = movsPropios; // nombre histórico (ranking y gráficos del almacén)
  const resumenParana = totales(movsParana);
  const resumenDevolucion = totales(movsDevolucion);
  const resumenPropio = totales(movsPropios);
  const topParana = topArticulos(movsParana, 'monto', 30);
  const topDevolucion = topArticulos(movsDevolucion, 'monto', 10);
  const porTipoParana = agrupar(movsParana, etiquetaTipo);
  const porTipoDevolucion = agrupar(movsDevolucion, etiquetaTipo);
  // Los gráficos de tipo de transacción van separados en dos donas: los
  // movimientos propios del almacén y las recepciones desde Paraná.
  const porTipoAlmacen = agrupar(movsAlmacen, etiquetaTipo);
  const porOrg = agrupar(movs, (r) => r.organizacion);
  const porUnidad = agrupar(movs, (r) => r.unidad);
  const porComprobante = agrupar(movs, (r) => (r.transf || '').slice(0, 2));
  // Ranking de materiales movilizados del almacén: sin las recepciones desde
  // Paraná (esas se muestran en su propia sección) y ordenado por MONTO.
  const topMonto = topArticulos(movsAlmacen, 'monto', 30);
  const topCant = topArticulos(movsAlmacen, 'monto', 30);
  const mesesConDatos = mes.filter((x) => x.movs > 0);
  const promedioMes = mesesConDatos.length
    ? {
        ingresos: mesesConDatos.reduce((a, b) => a + b.ingreso, 0) / mesesConDatos.length,
        egresos: mesesConDatos.reduce((a, b) => a + b.egreso, 0) / mesesConDatos.length,
      }
    : { ingresos: 0, egresos: 0 };

  return {
    periodo, desde, hasta, ...t,
    serieMensual: mes,
    porTipo, porCentro, porUbic, porOrg, porUnidad, porComprobante,
    porTipoAlmacen,
    topMonto, topCant,
    // para los gráficos: los 5 materiales de mayor monto
    topMontoGrafico: topMonto.slice(0, 5),
    // devoluciones de materiales al almacén (corriente propia)
    devolucion: {
      ...resumenDevolucion,
      porTipo: porTipoDevolucion,
      top: topDevolucion,
    },
    // movimientos propios del almacén (sin Paraná y sin devoluciones)
    propio: { ...resumenPropio },
    // recepción de materiales desde el Almacén Central de Paraná
    parana: {
      ...resumenParana,
      porTipo: porTipoParana,
      top: topParana,
      topGrafico: topParana.slice(0, 5),
      totalMovs: movsAlmacen.length,
      // participación calculada sólo sobre las recepciones, nunca sobre las devoluciones
      participacion: resumenParana.ingresos + resumenPropio.ingresos > 0
        ? (resumenParana.ingresos / (resumenParana.ingresos + resumenPropio.ingresos)) * 100
        : 0,
      ingresosPropios: resumenPropio.ingresos,
    },
    promedioMes,
    mesesConDatos: mesesConDatos.length,
    rotacion: t.egresos === 0 ? 0 : t.ingresos / t.egresos,
  };
}

// ---------------------------------------------------------------------------
// Comentarios automáticos (sección "Análisis")
// ---------------------------------------------------------------------------
export function comentariosAuto(r, base) {
  const c = [];
  if (!r.movimientos) return ['No se registraron movimientos para el período seleccionado.'];

  c.push(
    `Durante ${r.periodo} se registraron ${num(r.movimientos)} movimientos de almacén ` +
    `sobre ${num(r.articulos)} artículos distintos, con ingresos por $ ${money0(r.ingresos)} ` +
    `y egresos por $ ${money0(r.egresos)}.`
  );
  c.push(
    `El resultado neto del período es ${r.saldo >= 0 ? 'superavitario' : 'deficitario'} en ` +
    `$ ${money0(Math.abs(r.saldo))} (${r.saldo >= 0 ? 'ingresos mayores a egresos' : 'egresos mayores a ingresos'}), ` +
    `con una relación egreso/ingreso de ${r.ingresos ? money(((r.egresos / r.ingresos) * 100)).replace(/,.*/, '') : '—'}%.`
  );

  const mMax = [...r.serieMensual].sort((a, b) => (b.ingreso + b.egreso) - (a.ingreso + a.egreso))[0];
  if (mMax && (mMax.ingreso + mMax.egreso) > 0) {
    c.push(
      `El mes de mayor actividad fue ${MESES_NOMBRE[mMax.m]} ${mMax.y}, con ` +
      `$ ${money0(mMax.ingreso + mMax.egreso)} movilizados en ${num(mMax.movs)} movimientos.`
    );
  }

  if (r.porTipoAlmacen && r.porTipoAlmacen.length) {
    const t1 = r.porTipoAlmacen[0];
    const egrTotal = r.porTipoAlmacen.filter((x) => x.egreso > x.ingreso).sort((a, b) => b.egreso - a.egreso)[0];
    c.push(
      `Entre los movimientos propios del almacén, el tipo de transacción de mayor volumen fue ` +
      `"${t1.nombre}" (${money0(t1.ingreso + t1.egreso)}).` +
      (egrTotal && egrTotal !== t1
        ? ` El principal consumo corresponde a "${egrTotal.nombre}" por $ ${money0(egrTotal.egreso)}.`
        : '')
    );
  }

  if (r.devolucion && r.devolucion.movimientos) {
    const d = r.devolucion;
    c.push(
      `Se registraron ${num(d.movimientos)} devoluciones de materiales al almacén por ` +
      `$ ${money0(d.ingresos)} ("Devolucion Gasto"): son ingresos que vuelven de las áreas y ` +
      'se informan aparte de las recepciones desde Paraná.'
    );
  }

  if (r.parana && r.parana.movimientos) {
    const p = r.parana;
    c.push(
      `Los ingresos incluyen $ ${money0(p.ingresos)} correspondientes a ${num(p.movimientos)} recepciones ` +
      'desde el Almacén Central de Paraná ("Rcpción Trnsto Slctud Interna" y "Recepción en Tránsito"), ' +
      `equivalentes al ${(p.participacion || 0).toFixed(1)}% de las recepciones del período ` +
      '(la participación no incluye las devoluciones). Ese tránsito se informa por separado y no ' +
      'forma parte del ranking de materiales movilizados.'
    );
  }

  if (r.topMonto.length) {
    const t = r.topMonto[0];
    c.push(
      `El material de mayor impacto económico del almacén (sin el tránsito de Paraná) fue ${t.descripcion} (${t.articulo}), ` +
      `con $ ${money0(t.monto)} acumulados.`
    );
    const share = r.ingresos + r.egresos > 0 ? (t.monto / (r.ingresos + r.egresos)) * 100 : 0;
    if (share > 15) c.push(`Ese artículo concentra el ${share.toFixed(1)}% del valor total movilizado, por lo que conviene revisar su política de stock.`);
  }

  if (base && base.serieMensual && r.serieMensual.length > 1 && r.desde !== base.desde) {
    const act = r.serieMensual;
    const promAct = act.reduce((a, b) => a + b.egreso, 0) / Math.max(1, act.filter((x) => x.movs).length);
    const totBase = base.serieMensual.reduce((a, b) => a + b.egreso, 0);
    const promBase = totBase / Math.max(1, base.serieMensual.filter((x) => x.movs).length);
    if (promBase > 0) {
      const dif = ((promAct - promBase) / promBase) * 100;
      c.push(
        `El egreso mensual promedio del período ($${money0(promAct)}) se ubica ` +
        `${dif >= 0 ? `${Math.abs(dif).toFixed(1)}% por encima` : `${Math.abs(dif).toFixed(1)}% por debajo`} ` +
        `del promedio del año analizado ($${money0(promBase)}).`
      );
    }
  }

  if (r.porCentro.length > 1) {
    const arr = [...r.porCentro].sort((a, b) => b.egreso - a.egreso).slice(0, 3).filter((x) => x.egreso > 0);
    if (arr.length) {
      const suma = r.egresos || 1;
      c.push(
        `Los centros de costo con mayor consumo fueron ` +
        arr.map((x) => `${x.nombre} ($${money0(x.egreso)})`).join(', ') +
        `, que en conjunto explican el ${(((arr.reduce((a, b) => a + b.egreso, 0)) / suma) * 100).toFixed(1)}% de los egresos.`
      );
    }
  }
  return c;
}

// Devuelve el rango de claves AAAAMM del período pedido.
// `mes` llega con el índice 0..11 del <select>; `trimestre` es 1..4.
export function rangoDePeriodo(tipo, anio, trimestre, mes) {
  if (tipo === 'mensual') {
    const k = claveDe(anio, mes);
    return { desde: k, hasta: k };
  }
  if (tipo === 'trimestral') {
    const desde = claveDe(anio, (trimestre - 1) * 3);
    const hasta = claveDe(anio, (trimestre - 1) * 3 + 2);
    return { desde, hasta };
  }
  return { desde: anio * 100 + 1, hasta: anio * 100 + 12 };
}

export function etiquetaPeriodo(tipo, anio, trimestre, mes) {
  if (tipo === 'mensual') return `${MESES_NOMBRE[mes]} ${anio}`;
  if (tipo === 'trimestral') return `Trimestre ${trimestre}-${anio}`;
  return `Año ${anio}`;
}
