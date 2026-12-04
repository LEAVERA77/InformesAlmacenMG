# Compara los valores del DOCX contra la referencia independiente
import zipfile, re, json, sys
ref = json.load(open('/tmp/ref-periodos.json'))

def filas(docx):
    x = zipfile.ZipFile(docx).read('word/document.xml').decode()
    out=[]
    for tr in re.findall(r'<w:tr>.*?</w:tr>', x, re.S):
        celdas=[re.sub(r'<[^>]+>','',c) for c in re.findall(r'<w:tc>.*?</w:tc>', tr, re.S)]
        out.append([c.strip() for c in celdas])
    return out

def tablas_por_seccion(docx):
    """Devuelve {'3.5.': [filas...], '3.6.': [...]} recorriendo el documento en orden."""
    x = zipfile.ZipFile(docx).read('word/document.xml').decode()
    seccion = None
    mapa = {}
    patron = re.compile(r'<w:tbl>.*?</w:tbl>|3\.[4-7]\.', re.S)
    for m in patron.finditer(x):
        tok = m.group(0)
        if tok.startswith('<w:tbl>'):
            filas_t = []
            for tr in re.findall(r'<w:tr>.*?</w:tr>', tok, re.S):
                celdas=[re.sub(r'<[^>]+>','',c) for c in re.findall(r'<w:tc>.*?</w:tc>', tr, re.S)]
                filas_t.append([c.strip() for c in celdas])
            mapa.setdefault(seccion, []).extend(filas_t)
        else:
            seccion = tok
    return mapa

def num(s):
    s=(s or '').replace('$','').replace(' ','').strip()
    m=re.match(r'^-?[\d.,]+', s)
    if m: s=m.group(0)
    else: return None
    neg = s.startswith('-')
    s=s.replace('-','').replace('.','').replace(',','.')
    try: v=float(s)
    except: return None
    return -v if neg else v

def revisar(docx, clave, etiqueta):
    filas_ = filas(docx)
    sec = tablas_por_seccion(docx)
    r = ref[clave]
    errs=[]
    # 1) KPI / indicadores: buscar filas de ingresos y egresos
    ing=egr=None; saldo=None
    for f in filas_:
        j=' '.join(f)
        if j.startswith('Ingresos al almacén'): ing=num(f[1])
        if j.startswith('Egresos del almacén'): egr=num(f[1])
        if j.startswith('Resultado neto'): saldo=num(f[1])
    # los ingresos totales del período se informan como suma de las tres corrientes
    if ing is None and 'devolucion' in r:
        partes = [f for f in filas_ if f and (f[0].startswith('Recepciones desde el Almacén Central')
                  or f[0].startswith('Devoluciones de materiales') or f[0].startswith('Ingresos propios del almacén'))]
        if len(partes) == 3:
            ing = sum(num(p[1]) or 0 for p in partes)
    if ing is None or abs(ing-r['ing'])>1.0: errs.append(f"ingresos {ing} != {r['ing']}")
    if egr is None or abs(egr-r['egr'])>1.0: errs.append(f"egresos {egr} != {r['egr']}")
    # 2) tabla mensual: suma de filas de meses == totales
    tot_row=[f for f in filas_ if f and f[0]=='TOTAL']
    # 3) rankings: 3.5 Paraná (columna # + importes) y 3.6 almacén.
    #    Se separan por sección para comparar cada uno con su referencia.
    def tabla_rank(secs):
        out=[]
        for f in secs:
            if len(f)==6 and re.match(r'^\d{1,2}$', f[0]) and re.match(r'^\d{6,}$', f[1]):
                out.append((f[1], num(f[5]), f[4]))
        return out
    rank_par = tabla_rank(sec.get('3.5.', []))   # recepciones desde Paraná
    rank = tabla_rank(sec.get('3.6.', []))       # almacén, sin tránsito
    for nombre, rr, esperado in (('ranking almacén', rank, r['top']),
                                 ('ranking Paraná', rank_par, r['parana']['top'])):
        if rr:
            montos=[m for _,m,_ in rr]
            if montos != sorted(montos, reverse=True): errs.append(f'{nombre} no ordenado por monto')
            if abs(rr[0][1]-esperado[0][1])>1.0: errs.append(f"{nombre} top1 {rr[0][0]} {rr[0][1]} != {esperado[0][0]} {esperado[0][1]}")
            # comparar las 5 primeras posiciones artículo por artículo
            for k in range(min(5, len(rr), len(esperado))):
                if rr[k][0]!=esperado[k][0] or abs(rr[k][1]-esperado[k][1])>1.0:
                    errs.append(f'{nombre} pos{k+1} {rr[k][0]} {rr[k][1]} != {esperado[k][0]} {esperado[k][1]}')
                    break
    if rank and len(rank)!=30: errs.append(f"ranking almacén tiene {len(rank)} filas (se esperaban 30)")
    if rank_par and len(rank_par)!=min(30, r['parana']['arts']):
        errs.append(f"ranking Paraná tiene {len(rank_par)} filas (se esperaban {min(30, r['parana']['arts'])})")
    # 4) anexo: 30 filas y primera == mayor importe del período
    anexo=[]
    ini=None
    for i,f in enumerate(filas_):
        if f and f[0]=='Fecha': ini=i
    if ini is not None:
        for f in filas_[ini+1:]:
            if f and re.match(r'^\d{2}-\d{2}-\d{2}$', f[0]):
                anexo.append(f)
    if anexo:
        if len(anexo)!=20: errs.append(f"anexo tiene {len(anexo)} filas (se esperaban 20)")
        importes=[num(f[5]) for f in anexo]
        if [abs(v) for v in importes] != sorted([abs(v) for v in importes], reverse=True):
            errs.append('anexo no ordenado por Total')
        if any(v > 0 for v in importes):
            errs.append('el anexo incluye ingresos (debe listar sólo salidas del almacén)')
        if abs(abs(importes[0]) - r['maxdet'][0][0])>1.0:
            errs.append(f"primer movimiento {importes[0]} != mayor {r['maxdet'][0]}")
    # 4-bis) corrientes separadas: Paraná, devoluciones y propios (nunca mezclados)
    if 'devolucion' in r:
        vals = {}
        for f in filas_:
            j = ' '.join(f)
            if j.startswith('Recepciones desde el Almacén Central de Paraná'):
                vals['parana'] = num(f[1])
            if j.startswith('Devoluciones de materiales al almacén'):
                vals['dev'] = num(f[1])
            if j.startswith('Ingresos propios del almacén'):
                vals['propio'] = num(f[1])
            if j.startswith('TOTAL DEVUELTO'):
                vals['dev_total'] = num(f[1])
        for k, esperado in (('parana', r['parana']['ing']), ('dev', r['devolucion']['ing']),
                            ('propio', r['propio']['ing'])):
            if vals.get(k) is None or abs(vals[k] - esperado) > 1.0:
                errs.append(f'{k}: documento {vals.get(k)} != referencia {esperado}')
        # la suma de corrientes debe cerrar con los ingresos del período
        if r['devolucion']['mov'] > 0 and vals.get('dev_total') is None:
            errs.append('falta la fila TOTAL DEVUELTO en la sección de devoluciones')
        if r['devolucion']['mov'] > 0 and vals.get('dev_total') is not None \
                and abs(vals['dev_total'] - r['devolucion']['ing']) > 1.0:
            errs.append(f'TOTAL DEVUELTO {vals["dev_total"]} != {r["devolucion"]["ing"]}')
        suma = sum(v for v in (vals.get('parana'), vals.get('dev'), vals.get('propio')) if v is not None)
        if abs(suma - r['ing']) > 1.0:
            errs.append(f'corrientes de ingreso ({suma:,.2f}) no cierran con ingresos ({r["ing"]:,.2f})')
    # 4-ter) tabla 3.1: la fila TOTAL tiene las tres corrientes separadas
    for f in filas_:
        if len(f) == 7 and f[0] == 'TOTAL':
            esperado = [r['parana']['ing'], r['devolucion']['ing'], r['propio']['ing'], r['egr']]
            obtenido = [num(f[i]) for i in range(1, 5)]
            for i, (a, b) in enumerate(zip(obtenido, esperado)):
                if a is None or abs(a - b) > 1.0:
                    errs.append(f'tabla 3.1 columna {i+1}: {a} != {b}')
            break

    # 5) sección Paraná: total ingresado y que el ranking no la incluya
    par_ing=None; par_mov=None; rank_movs=None
    for i,f in enumerate(filas_):
        j=' '.join(f)
        if j.startswith('Materiales recibidos desde Paraná'):
            par_ing=num(f[1]); par_mov=f[2]
        if j.startswith('Movimientos propios del almacén'):
            rank_movs=f[1]
    if 'parana' in r:
        if par_ing is None or abs(par_ing - r['parana']['ing'])>1.0:
            errs.append(f"sección Paraná {par_ing} != {r['parana']['ing']}")
        if par_mov and num(par_mov) != r['parana']['mov']:
            errs.append(f"movimientos Paraná {par_mov} != {r['parana']['mov']}")
        if rank_movs and num(rank_movs) != r['parana']['almacen_mov']:
            errs.append(f"movimientos del almacén {rank_movs} != {r['parana']['almacen_mov']}")
        # coherencia: Paraná + devoluciones + propios = total del período
        movs_dev = r.get('devolucion', {}).get('mov', 0)
        if r['parana']['mov'] + movs_dev + r['parana']['almacen_mov'] != r['mov']:
            errs.append(
                f"las cuentas de movimientos no cierran: {r['parana']['mov']} + {movs_dev} + "
                f"{r['parana']['almacen_mov']} != {r['mov']}")
        # el ranking del almacén no puede incluir artículos con importes de tránsito:
        # ningún monto del ranking puede superar el total movilizado sin tránsito
        resto = r['ing'] - r['parana']['ing']
        if rank and rank[0][1] > max(resto, r['egr']) + 1.0:
            errs.append('el ranking del almacén incluye importes de tránsito')
    print(f"{etiqueta}: {'OK' if not errs else 'ERRORES -> ' + ' | '.join(errs)}")
    print(f"   ingresos {ing:,.2f} / egresos {egr:,.2f} · ranking almacén {len(rank)} / Paraná {len(rank_par)} filas · anexo {len(anexo)} filas")

revisar(sys.argv[1], sys.argv[2], sys.argv[3])
