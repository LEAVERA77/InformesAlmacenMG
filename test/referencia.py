# Calcula los valores de referencia del PDF con un parser independiente (pymupdf)
# y los guarda en /tmp/ref-periodos.json para la auditoría del DOCX.
import pymupdf, re, collections, json

PDF = 'examples/Informe Almacén- Diciembre 04-2026.pdf'
d = pymupdf.open(PDF)
regs = []
for page in d:
    lines = collections.defaultdict(list)
    for w in page.get_text('words'):
        lines[round(w[1], 1)].append(w)
    for y in sorted(lines):
        ws = sorted(lines[y], key=lambda w: w[0])
        if not ws or not re.match(r'^\d{6,}$', ws[0][4]):
            continue
        nums = [w for w in ws if re.match(r'^-?[\d.,]+$', w[4]) and 250 < w[0] < 400]
        fes = [w[4] for w in ws if re.match(r'^\d{1,2}-[a-z]{3}-\d{2}', w[4]) and 395 < w[0] < 415]
        if len(nums) < 2 or not fes:
            continue
        tot = float(nums[-1][4].replace('.', '').replace(',', '.'))
        cant = float(nums[0][4].replace('.', '').replace(',', '.'))
        mm = fes[0].split('-')[1]
        # columnas "Ubicación" y "Tipo de movimiento" comparten franja: la ubicación
        # es el token que empieza con el código de 4 dígitos y hay que descartarlo.
        tw = [w[4] for w in ws if w[0] >= 617 and not re.match(r'^\d{4}-', w[4])]
        tipo = ' '.join(tw).replace('Almacén María', '').strip() or ('Recepción/ingreso' if tot >= 0 else 'Salida/egreso')
        regs.append({'m': mm, 'art': ws[0][4], 'tot': round(tot, 2), 'cant': cant, 'tipo': tipo})

TRANSITO = ('rcpcion trnsto', 'recepcion trnsto', 'trnsto slctud', 'recepcion en transito', 'rcpcion en transito')
def es_transito(r):
    import unicodedata
    t = ''.join(c for c in unicodedata.normalize('NFD', r['tipo'].lower()) if unicodedata.category(c) != 'Mn')
    return any(k in t for k in TRANSITO)

def agg(rs):
    ing = sum(r['tot'] for r in rs if r['tot'] >= 0)
    egr = sum(-r['tot'] for r in rs if r['tot'] < 0)
    # ranking del almacén: excluye los ingresos por tránsito desde Paraná
    almacen = [r for r in rs if not es_transito(r)]
    art_monto = collections.defaultdict(float)
    for r in almacen:
        art_monto[r['art']] += abs(r['tot'])
    top = sorted(art_monto.items(), key=lambda x: -x[1])[:5]
    # anexo del informe: sólo salidas propias del almacén (sin el tránsito de Paraná)
    maxdet = sorted(((abs(r['tot']), r['art'], r['tot']) for r in almacen if r['tot'] < 0),
                    reverse=True)[:3]
    # sección Paraná
    transito = [r for r in rs if es_transito(r)]
    par_ing = sum(r['tot'] for r in transito if r['tot'] >= 0)
    art_par = collections.defaultdict(float)
    for r in transito:
        art_par[r['art']] += abs(r['tot'])
    top_par = sorted(art_par.items(), key=lambda x: -x[1])[:5]
    return {
        'ing': round(ing, 2), 'egr': round(egr, 2), 'saldo': round(ing - egr, 2),
        'mov': len(rs), 'arts': len({r['art'] for r in rs}),
        'top': top, 'maxdet': maxdet,
        'parana': {
            'mov': len(transito), 'ing': round(par_ing, 2),
            'arts': len({r['art'] for r in transito}),
            'top': top_par,
            'almacen_mov': len(almacen),
        },
    }

bym = collections.defaultdict(list)
for r in regs:
    bym[r['m']].append(r)
orden = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
out = {}
for m in orden:
    out['mensual-' + m] = agg(bym[m])
for i, t in enumerate(['T1', 'T2', 'T3', 'T4']):
    out['trimestral-' + t] = agg([r for m in orden[i*3:i*3+3] for r in bym[m]])
out['anual'] = agg(regs)
json.dump(out, open('/tmp/ref-periodos.json', 'w'), ensure_ascii=False)
print('referencia generada:', len(regs), 'movimientos,', len(out), 'períodos')
