# -*- coding: utf-8 -*-
"""Simulador Playwright del Gantt: ver el visual dibujado antes de pasarlo a Desktop, y capturas para la ficha.

Carga la última build (.tmp/drop/visual.js) con un host simulado y un dataView categorical como el que llega de
verdad (comprobado el 01-12-2026): fechas como texto ISO en UTC de la medianoche local, type.dateTime, Start/End
agregados con Min. No reproduce el motor de Power BI: licencia, tooltips y menús reales solo se ven en Desktop.

Uso:  node build-test.js && python tools/simulador/harness.py   → tools/simulador/capturas/*.png
"""
import asyncio, io, json, os, random
from datetime import date, timedelta
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BUNDLE = os.path.join(ROOT, ".tmp", "drop", "visual.js")
CSS = os.path.join(ROOT, ".tmp", "drop", "visual.css")
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "capturas")
GUID = json.load(io.open(os.path.join(ROOT, ".tmp", "drop", "pbiviz.json"), encoding="utf-8"))["visual"]["guid"]

STUB = r"""
window.__ev = [];
window.powerbi = { visuals: { plugins: {} }, extensibility: {} };
(function(){
 const PAL = ['#118DFF','#12239E','#E66C37','#6B007B','#E044A7','#744EC2','#D9B300','#D64550','#197278','#1AAB40'];
 let pi = 0; const pmap = {};
 function mkId(k){ return { __k:k, getKey(){return k;}, getSelector(){return {k};}, equals(o){return !!o && o.__k===k;}, includes(o){ return !!o && o.__k===k; } }; }
 let sel = [];
 window.__host = {
  eventService: { renderingStarted(){ __ev.push('S'); }, renderingFinished(){ __ev.push('F'); }, renderingFailed(o,m){ __ev.push('X'); console.error('FAILED', m); } },
  createSelectionManager(){ return { select(ids){ sel = Array.isArray(ids) ? ids : [ids]; return Promise.resolve(sel); }, clear(){ sel = []; return Promise.resolve(); }, getSelectionIds(){ return sel; },
     hasSelection(){ return sel.length > 0; }, registerOnSelectCallback(){}, showContextMenu(){ return Promise.resolve(); } }; },
  createSelectionIdBuilder(){ const k=[]; return { withCategory(c,i){ k.push(c.source.queryName+'='+c.values[i]); return this; },
     withMeasure(m){ k.push(m); return this; }, withSeries(){ return this; }, createSelectionId(){ return mkId(k.join('|')); } }; },
  createLocalizationManager(){ return { getDisplayName(k){ return k; } }; },
  tooltipService: { show(o){ window.__tip = o; }, move(){}, hide(){} },
  subSelectionService: { subSelect(){}, updateRegionOutlines(){} },
  hostCapabilities: { allowInteractions: true }, locale: (window.__loc || 'en-US'),
  colorPalette: { isHighContrast: !!window.__hc, foreground:{value: window.__hc ? '#FFFFFF' : '#252423'}, background:{value: window.__hc ? '#000000' : '#FFFFFF'}, foregroundSelected:{value: window.__hc ? '#FFFF00' : '#1AEBFF'},
    foregroundNeutralSecondary:{value:'#605E5C'}, foregroundNeutralLight:{value:'#E1DFDD'}, backgroundNeutral:{value:'#E1DFDD'}, hyperlink:{value:'#118DFF'},
    getColor(k){ if (!(k in pmap)) pmap[k] = PAL[(pi++) % PAL.length]; return {value: pmap[k]}; } },
  fetchMoreData(){ return false; }, persistProperties(o){ window.__persist = o; }, launchUrl(){}, displayWarningIcon(){}, hideWarningIcon(){},
 };
 // Fechas como las manda Power BI: medianoche LOCAL en ISO UTC.
 window.__fix = function(dv){
  if (!dv) return dv;
  for (const c of (dv.categorical.values || [])) c.values = c.values.map(v => (v && v.__d) ? (([y,m,d]) => new Date(y, m-1, d).toISOString())(v.__d.split('-').map(Number)) : v);
  for (const c of (dv.categorical.values || [])) if (c.highlights) c.highlights = c.highlights.map(v => (v && v.__d) ? (([y,m,d]) => new Date(y, m-1, d).toISOString())(v.__d.split('-').map(Number)) : v);
  return dv;
 };
})();
"""

# ── Plan de ejemplo: Begudes Nord lanza una bebida (empresa ficticia de la cartera) ─────────────────────────────
random.seed(7)
FASES = {
    "Launch Nord Tonic": [("Research", ["Market study", "Consumer panel", "Pricing test"]),
                          ("Design", ["Recipe", "Bottle design", "Label approval"]),
                          ("Production", ["Line setup", "Pilot batch", "Quality sign-off"]),
                          ("Go to market", ["Distributor kit", "Trade fair", "Launch"])],
    "New warehouse": [("Planning", ["Site survey", "Permits", "Budget approval"]),
                      ("Build", ["Foundations", "Structure", "Racking", "WMS install"]),
                      ("Move", ["Stock transfer", "Go-live"])],
    "ERP upgrade": [("Analysis", ["Process review", "Gap analysis"]),
                    ("Delivery", ["Configuration", "Data migration", "Testing", "Training"]),
                    ("Cutover", ["Dry run", "Cutover weekend", "Hypercare"])],
}
HITOS = {"Label approval", "Quality sign-off", "Launch", "Budget approval", "Go-live", "Cutover weekend"}
STATUS = date(2027, 5, 17)


def plan(n_extra=0):
    filas = []
    tid = 0
    ini_proy = {"Launch Nord Tonic": date(2027, 1, 11), "New warehouse": date(2027, 2, 1), "ERP upgrade": date(2027, 3, 8)}
    for proy, fases in FASES.items():
        d = ini_proy[proy]
        prev = None
        for fase, tareas in fases:
            for t in tareas:
                tid += 1
                hito = t in HITOS
                dur = 0 if hito else random.choice([5, 8, 10, 12, 15, 20, 25])
                start = d
                end = d + timedelta(days=max(0, dur - 1))
                if end < STATUS:
                    prog = 1.0 if random.random() > 0.25 else round(random.uniform(0.5, 0.9), 2)
                elif start < STATUS:
                    prog = round(min(0.95, (STATUS - start).days / max(1, dur) * random.uniform(0.6, 1.1)), 2)
                else:
                    prog = 0.0
                filas.append({"id": tid, "proj": proy, "phase": fase, "task": t, "start": start, "end": end, "prog": prog,
                              "ms": "Yes" if hito else None, "pred": str(prev) if prev else None,
                              "owner": random.choice(["Anna", "Marc", "Laia", "Jordi", "Núria"])})
                prev = tid
                d = end + timedelta(days=1 if hito else random.choice([1, 2, 3]))
                if random.random() < 0.3:
                    d -= timedelta(days=random.choice([2, 4]))     # solapes: algunas sucesoras empiezan antes (enlace incumplido)
    for i in range(n_extra):
        tid += 1
        s = date(2027, 1, 4) + timedelta(days=random.randint(0, 300))
        filas.append({"id": tid, "proj": f"Proj{i % 12:02d}", "phase": f"Phase {i % 5}", "task": f"Task {tid}", "start": s,
                      "end": s + timedelta(days=random.randint(2, 40)), "prog": round(random.random(), 2), "ms": None, "pred": None, "owner": "Ops"})
    random.shuffle(filas)                                          # Power BI no garantiza orden
    return filas


def latas():
    """Dataset realista de tools/datos_ejemplo.py (línea de latas de Begudes Nord), con plan (Baseline)."""
    import openpyxl
    ruta = "C:/tcviz/test_visuales/Gantt/Gantt_Canning_Line.xlsx"
    ws = openpyxl.load_workbook(ruta).active
    filas = []
    for r in ws.iter_rows(min_row=2, values_only=True):
        proj, phase, tid, task, s_, e_, prog, ms, pred, owner, bs, be, work = r
        filas.append({"id": tid, "proj": proj, "phase": phase, "task": task, "start": s_.date(), "end": e_.date(), "prog": prog,
                      "ms": "TRUE" if ms else None, "pred": pred, "owner": owner, "bstart": bs.date(), "bend": be.date(), "work": work})
    random.shuffle(filas)
    return filas


def col(name, query, role, vals, fmt=None, measure=False, date_=False):
    src = {"displayName": name, "queryName": query, "roles": {role: True}, "type": {"dateTime": True} if date_ else ({"numeric": True} if measure else {"text": True})}
    if fmt: src["format"] = fmt
    if measure: src["isMeasure"] = True
    return {"source": src, "values": vals}


def dataview(filas, groups=("proj", "phase"), legend=False, deps=False, resource=False, objects=None, status=False, hl=None, task=True, sin_inicio=None, baseline=False, work=False, grid=False, corte=None):
    D = lambda x: {"__d": x.isoformat()} if x is not None else None
    if sin_inicio:
        filas = [dict(f, start=None) if sin_inicio(f) else f for f in filas]
    cats = []
    nombres = {"proj": "Project", "phase": "Phase"}
    for g in groups:
        cats.append(col(nombres[g], "Plan." + nombres[g], "group", [f[g] for f in filas]))
    if task:
        cats.append(col("Task", "Plan.Task", "task", [f["task"] for f in filas]))
        cats.append(col("Task ID", "Plan.TaskID", "taskId", [f["id"] for f in filas]))
    cats.append(col("Milestone", "Plan.Milestone", "milestone", [f["ms"] for f in filas]))
    if legend: cats.append(col("Owner", "Plan.Owner", "legend", [f["owner"] for f in filas]))
    if resource: cats.append(col("Owner", "Plan.Owner", "resource", [f["owner"] for f in filas]))
    if deps: cats.append(col("Predecessors", "Plan.Predecessors", "predecessors", [f["pred"] for f in filas]))
    vals = [col("First Start", "Min(Plan.Start)", "start", [D(f["start"]) for f in filas], "D", True, True),
            col("First End", "Min(Plan.End)", "end", [D(f["end"]) for f in filas], "D", True, True),
            col("Sum of Progress", "Sum(Plan.Progress)", "progress", [f["prog"] for f in filas], "0%", True)]
    if grid:
        # Una suma implícita (se suma en los grupos) y una medida propia en % (no se suma: «—»).
        vals.append(col("Sum of Work (h)", "Sum(Plan.Work (h))", "gridColumns", [f.get("work") for f in filas], "#,0", True))
        vals.append(col("Cost var. %", "Plan.Cost var. %", "gridColumns", [round((f["id"] if isinstance(f["id"], int) else int(f["id"][1:])) % 7 * 0.013 - 0.03, 3) for f in filas], "0.0%", True))
    if work:
        vals.append(col("Sum of Work (h)", "Sum(Plan.Work (h))", "work", [f.get("work") for f in filas], "0", True))
    if baseline:
        vals.append(col("First Baseline Start", "Min(Plan.Baseline Start)", "baselineStart", [D(f["bstart"]) for f in filas], "D", True, True))
        vals.append(col("First Baseline End", "Min(Plan.Baseline End)", "baselineEnd", [D(f["bend"]) for f in filas], "D", True, True))
    if corte:
        vals.append(col("Status date", "Max(Plan.Status)", "statusDate", [D(corte) for _ in filas], "D", True, True))
    if status:
        vals.append(col("Status date", "Max(Plan.Status)", "statusDate", [D(STATUS) for _ in filas], "D", True, True))
    if hl:
        for v in vals:
            v["highlights"] = [v["values"][i] if hl(f) else None for i, f in enumerate(filas)]
    obj = {"style": {"guide": False}}                       # la guía tapa las capturas: solo en las suyas
    for k, v in (objects or {}).items():
        obj[k] = {**obj.get(k, {}), **v}
    return {"metadata": {"columns": [c["source"] for c in cats + vals], "objects": obj},
            "categorical": {"categories": cats, "values": vals}}


async def shot(browser, name, dv, W, H, view=1, dpr=2, accion=None, loc=None, hc=False, limpio=False):
    pg = await browser.new_page(viewport={"width": W, "height": H}, device_scale_factor=dpr)
    errs = []
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    pg.on("pageerror", lambda e: errs.append(str(e)))
    await pg.set_content(f"<html><body style='margin:0;background:#FFFFFF'><div id='host' style='position:relative;width:{W}px;height:{H}px;overflow:hidden'></div></body></html>")
    await pg.add_style_tag(path=CSS)
    if limpio: await pg.add_style_tag(content='.tcg-stamp{display:none!important}')   # ficha: sin la marca de la build de prueba
    if loc: await pg.add_script_tag(content=f"window.__loc = '{loc}';")
    if hc: await pg.add_script_tag(content="window.__hc = true;")
    await pg.add_script_tag(content=STUB)
    await pg.add_script_tag(path=BUNDLE)
    await pg.evaluate("(g) => { window.__v = powerbi.visuals.plugins[g].create({ element: document.getElementById('host'), host: __host }); }", GUID)
    await pg.evaluate("([dv, W, H, vm]) => { window.__dvUlt = dv ? __fix(dv) : null; window.__vpUlt = {width: W, height: H}; __v.update({ dataViews: dv ? [window.__dvUlt] : [], viewport: window.__vpUlt, type: 2, operationKind: 0, viewMode: vm }); }",
                      [dv, W, H, view])
    await pg.wait_for_timeout(500)
    if accion:
        await accion(pg)
        await pg.wait_for_timeout(400)
    await pg.screenshot(path=os.path.join(OUT, name + ".png"))
    ev = await pg.evaluate("() => __ev.join('')")
    await pg.close()
    print(f"  {name:30s} {W}x{H}  eventos {ev}  {'ERRORES: ' + '; '.join(errs[:3]) if errs else ''}")


ESTADO = "() => [document.querySelector('.tcg-foot').textContent, [...document.querySelectorAll('.tcg-rows g[data-k]')].filter(g => g.getAttribute('data-k').startsWith('t:')).length]"


async def ficha(b, L):
    """Imágenes de la ficha (10_ficha_*): tamaño de informe, dpr 3, fecha de estado fija (rechazo 100.3.2.2 del Treemap)."""
    C = date(2026, 12, 2)
    # Texto más grande (opción del panel) para que se lea a 1366x768 dentro de la plantilla (rechazo 100.3.2.2 del Treemap).
    GRANDE = {o: {"fontSize": 12} for o in ("grid", "bars", "timeline", "footer", "legend")}
    def dv(objects=None, **k):
        o = {kk: dict(vv) for kk, vv in GRANDE.items()}
        for kk, vv in (objects or {}).items():
            o[kk] = {**o.get(kk, {}), **vv}
        return dataview(L, corte=C, objects=o, **k)
    # Grupos que el autor abrió (a) o cerró (k) a mano: así la captura enseña la fase de la que habla.
    G = "Canning line Girona␟"
    def abierto(a, k=()):
        return {"state": {"collapsed": json.dumps({"b": "none", "a": [G + x for x in a], "k": [G + x for x in k]})}}
    SIN = {"grid": {"showStart": False, "showEnd": False}}
    medio = lambda objects=None, **k: dataview(L, corte=C, objects={**{o: {"fontSize": 10} for o in GRANDE}, **(objects or {}), "grid": {"fontSize": 10, **(objects or {}).get("grid", {})}}, **k)
    sin_grande = lambda objects=None, **k: dataview(L, corte=C, objects=objects, **k)
    await shot(b, "10_ficha_central", dv(baseline=True, objects={"grid": {"showStart": False}}), 800, 300, dpr=3, limpio=True)
    await shot(b, "10_ficha_free", medio(objects={**SIN, **abierto(["3 Procurement"], ["4 Civil works"])}), 560, 410, dpr=3, limpio=True)
    await shot(b, "10_ficha_pro", medio(deps=True, baseline=True, objects={**SIN, **abierto(["3 Procurement"], ["4 Civil works"])}), 560, 410, dpr=3, limpio=True)
    await shot(b, "10_ficha_plan", sin_grande(baseline=True, work=True, objects={**SIN, "baseline": {"slipColumn": True}}), 660, 400, dpr=3, limpio=True)
    await shot(b, "10_ficha_critical", sin_grande(deps=True, objects={**SIN, **abierto(["3 Procurement", "5 Installation"], ["4 Civil works"])}), 660, 400, dpr=3, limpio=True)
    await shot(b, "10_ficha_fit", sin_grande(), 660, 400, dpr=3, limpio=True)
    for t, (w, h) in {"l": (560, 330), "m": (360, 215), "s": (260, 180)}.items():
        await shot(b, "10_ficha_size_" + t, dv(baseline=True), w, h, dpr=3, limpio=True)
    for st in ("boardroom", "ledger", "aurora"):
        await shot(b, "10_ficha_style_" + st, dv(deps=True, baseline=True, objects={"style": {"template": st}, "grid": {"show": False}}), 250, 360, dpr=3, limpio=True)


async def main():
    os.makedirs(OUT, exist_ok=True)
    P = plan()
    async with async_playwright() as p:
        b = await p.chromium.launch()
        await shot(b, "01_plan", dataview(P, status=True), 1100, 620)
        await shot(b, "02_report_size", dataview(P, status=True), 640, 360)
        await shot(b, "03_deps_pro", dataview(P, deps=True, status=True), 1100, 620)
        await shot(b, "04_legend", dataview(P, legend=True, status=True, objects={"bars": {"labelContent": "progress"}}), 1100, 620)
        await shot(b, "05_collapsed_l1", dataview(P, status=True, objects={"layout": {"startCollapsed": "1"}}), 900, 300)
        await shot(b, "06_highlight", dataview(P, status=True, hl=lambda f: f["proj"] == "New warehouse"), 1100, 620)
        await shot(b, "07_small", dataview(P, status=True), 360, 220)
        await shot(b, "08_big_fit", dataview(plan(1500), status=True), 1100, 620)
        await shot(b, "09_big_nofit", dataview(plan(1500), status=True, objects={"layout": {"fitToFrame": False}}), 1100, 620)
        await shot(b, "15_one_date", dataview(plan(300), status=True, sin_inicio=lambda f: f["id"] > 20), 1100, 620)
        L = latas()
        if "--ficha" in __import__("sys").argv:
            await ficha(b, L); await b.close(); return
        await shot(b, "17_baseline", dataview(L, legend=True, deps=True, baseline=True), 1100, 700)
        await shot(b, "18_baseline_slipcol", dataview(L, baseline=True, objects={"baseline": {"slipColumn": True}}), 1100, 700)
        await shot(b, "19_baseline_report", dataview(L, baseline=True), 640, 360)
        await shot(b, "20_baseline_free", dataview(L, baseline=True), 1100, 700)
        async def tip_grupo(pg):
            await pg.hover("g[data-k^='g:'] rect.tcg-hit", force=True)
            await pg.wait_for_timeout(150)
            tip = await pg.evaluate("() => (window.__tip && window.__tip.dataItems || []).map(d => d.displayName + ': ' + d.value)")
            print("    tooltip grupo:", " | ".join(tip))
        await shot(b, "21_baseline_ledger", dataview(L, legend=True, deps=True, baseline=True, objects={"style": {"template": "ledger"}}), 1100, 620, accion=tip_grupo)
        await shot(b, "22_work", dataview(L, deps=True, baseline=True, work=True), 1100, 620, accion=tip_grupo)
        async def tip_fase(pg):
            for k in ("3 Procurement", "4 Civil works"):
                await pg.hover(f"g[data-k$='{k}'] rect.tcg-hit", force=True)
                await pg.wait_for_timeout(150)
                tip = await pg.evaluate("() => (window.__tip && window.__tip.dataItems || []).map(d => d.displayName + ': ' + d.value)")
                print("    tooltip", k, ":", " | ".join(tip[-6:]))
            await pg.hover("g[data-k='t:id␟T14'] rect.tcg-hit", force=True)
            await pg.wait_for_timeout(150)
            tip = await pg.evaluate("() => (window.__tip && window.__tip.dataItems || []).map(d => d.displayName + ': ' + d.value)")
            print("    tooltip Filler:", " | ".join(t for t in tip if t.startswith(("Slip", "Work", "Done"))))
        async def holguras(pg):
            for tid in ("T14", "T13", "T20", "T18", "T30"):
                await pg.hover(f"g[data-k='t:id␟{tid}'] rect.tcg-hit", force=True)
                await pg.wait_for_timeout(120)
                tip = await pg.evaluate("() => (window.__tip && window.__tip.dataItems || []).map(d => d.displayName + ': ' + d.value)")
                print("    ", tid, " | ".join(t for t in tip if t.startswith(("Task:", "Slack"))))
        await shot(b, "26_critical", dataview(L, deps=True, baseline=True, legend=False, objects={"layout": {"fitToFrame": False}}), 1100, 900, accion=holguras)
        dvd = dataview(L, groups=("proj",), deps=True)
        dvd["metadata"]["dataRoles"] = {"isDrillDisabled": False}          # drill encendido, nivel Project
        await shot(b, "27_drill_project", dvd, 1100, 1200)
        dvd2 = dataview(L, deps=True)
        dvd2["metadata"]["dataRoles"] = {"isDrillDisabled": False}         # «expandir todo un nivel»: Project + Phase
        await shot(b, "28_drill_phase", dvd2, 1100, 1200)
        async def fit_reactivado(pg):
            """Abrir un grupo a mano pausa Fit; apagarlo y encenderlo en el panel lo reactiva (02-12-2026)."""
            pie = "() => document.querySelector('.tcg-foot').textContent"
            await abrir_plegado_por_fit_simple(pg)
            t1 = await pg.evaluate(pie)
            for v in (False, True):
                await pg.evaluate("(v) => { const o = __dvUlt.metadata.objects; o.layout = Object.assign({}, o.layout, {fitToFrame: v}); __v.update({dataViews:[__dvUlt], viewport: __vpUlt, type: 2, operationKind: 0, viewMode: 1}); }", v)
            t2 = await pg.evaluate(pie)
            print("    Fit pausado:", "paused" in t1, "| reactivado al encenderlo:", "paused" not in t2 and "folded" in t2)
        async def abrir_plegado_por_fit_simple(pg):
            k = await pg.evaluate("() => { const g = [...document.querySelectorAll('.tcg-rows g[data-k][aria-expanded=false]')][0]; return g.querySelector('.tcg-chev-hit').getAttribute('data-chev'); }")
            await pg.evaluate("(k) => [...document.querySelectorAll('.tcg-chev-hit')].find(e => e.getAttribute('data-chev') === k).dispatchEvent(new MouseEvent('click', {bubbles: true}))", k)
            await pg.wait_for_timeout(200)
        await shot(b, "37_fit_reactivado", dataview(plan(300), status=True), 1100, 620, accion=fit_reactivado)
        await shot(b, "24_grid_cols", dataview(L, baseline=True, work=True, grid=True), 1100, 620)
        await shot(b, "25_grid_cols_wide", dataview(L, baseline=True, work=True, grid=True, objects={"grid": {"width": 60}}), 1100, 620)
        await shot(b, "23_behind_cols", dataview(L, deps=True, baseline=True, work=True, objects={"baseline": {"slipColumn": True}}), 1100, 620, accion=tip_fase)
        guia = lambda paso: dataview(L, deps=True, baseline=True, objects={"style": {"guide": True}})
        await shot(b, "29_guide_1", guia(1), 1000, 560)
        async def paso(n):
            async def f(pg):
                for _ in range(n - 1):
                    await pg.click(".tcg-g-foot .tcg-g-btn:last-child")
                    await pg.wait_for_timeout(100)
            return f
        await shot(b, "30_guide_2", guia(2), 1000, 560, accion=await paso(2))
        await shot(b, "31_guide_3", guia(3), 1000, 560, accion=await paso(3))
        await shot(b, "32_es", dataview(L, deps=True, baseline=True, objects={"style": {"guide": True}}), 1000, 560, loc="es-ES")
        await shot(b, "33_ja", dataview(L, deps=True, baseline=True), 1000, 560, loc="ja-JP")
        dvfx = dataview(L, legend=True)
        tcol = next(c for c in dvfx["categorical"]["categories"] if c["source"]["roles"].get("task"))
        tcol["objects"] = [({"bars": {"fill": {"solid": {"color": "#C4314B"}}}} if (f["prog"] or 0) < 1 else
                            {"bars": {"fill": {"solid": {"color": "#107C10"}}}}) for f in L]   # regla: hecho verde, pendiente rojo
        await shot(b, "34_fx_rule", dvfx, 1000, 560)
        await shot(b, "35_label_pct", dataview(L, legend=True, deps=True, baseline=True, work=True, objects={"bars": {"labelContent": "progress"}, "style": {"template": "ledger"}}), 1100, 620)
        await shot(b, "36_hc_windows", dataview(L, legend=True, deps=True, baseline=True), 1100, 620, hc=True)
        await shot(b, "10_landing", None, 640, 400)
        await shot(b, "11_no_task", dataview(P, task=False), 640, 400)
        for st in ("boardroom", "aurora"):
            await shot(b, "12_style_" + st, dataview(P, deps=True, status=True, objects={"style": {"template": st}}), 900, 520)

        async def plegar(pg):
            await pg.click("rect.tcg-chev-hit")
        await shot(b, "13_toggle", dataview(P, status=True), 900, 520, accion=plegar)
        async def abrir_plegado_por_fit(pg):
            # Un grupo que plegó Fit to frame tiene que abrirse al primer clic (fallo de Desktop, 02-12-2026).
            antes = await pg.evaluate(ESTADO)
            hit = await pg.evaluate("""() => { const hs = [...document.querySelectorAll('rect.tcg-chev-hit')];
                const h = hs.find(r => r.closest('g[data-k]').getAttribute('aria-expanded') === 'false'); return h ? h.getAttribute('data-chev') : null; }""")
            await pg.click(f"rect.tcg-chev-hit[data-chev='{hit}']")
            await pg.wait_for_timeout(200)
            despues = await pg.evaluate(ESTADO)
            print("    abrir", hit, "| antes", antes, "| después", despues)
            # Como Desktop: persistProperties devuelve un update de datos con las mismas filas y el estado guardado.
            await pg.wait_for_timeout(900)
            await pg.evaluate("""() => { const o = __v.__lastOpt || null; const p = window.__persist; if (!p) return 'sin persist';
                const dv = window.__dvUlt; dv.metadata.objects = Object.assign({}, dv.metadata.objects || {}, { state: p.merge[0].properties });
                __v.update({ dataViews: [dv], viewport: window.__vpUlt, type: 2, operationKind: 0, viewMode: 1 }); return 'ok'; }""")
            await pg.wait_for_timeout(200)
            abierto = await pg.evaluate(f"() => document.querySelector(\"g[data-k='g:{hit}']\").getAttribute('aria-expanded')")
            print("    tras guardar el estado, sigue abierto:", abierto)
        await shot(b, "16_open_fit", dataview(plan(300), status=True), 1100, 620, accion=abrir_plegado_por_fit)
        await shot(b, "14_tooltip", dataview(P, status=True), 900, 520,
                   accion=lambda pg: pg.hover("g[data-k^='t:'] rect.tcg-hit"))
        await b.close()


if __name__ == "__main__":
    asyncio.run(main())
