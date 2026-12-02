# -*- coding: utf-8 -*-
"""Infografías y capturas de la ficha del Gantt (1366x768, assets/) con la plantilla común de la web.

El contenido sale de docs/WEBSITE-PRODUCT-PAGE.md (la entrada de data.jsx): se corrige la ficha, no la imagen.
Las imágenes son del simulador (tools/simulador/capturas/), que carga el visual real con el dataset de la línea de latas (tools/datos_ejemplo.py);
ninguna lleva la marca de agua "Pro preview" (la build de prueba fuerza Pro).

    node build-test.js && python tools/simulador/harness.py --ficha && python tools/gen_infographic.py
Salida: assets/infographic.png, infographic-pro.png, Screenshot_1..5.png; copia 2x para la web en
datos/demo_rtm/export/infografias/gantt-chart-infographic.png.
"""
import html, json, os, re, shutil, subprocess, sys, tempfile
sys.path.insert(0, r"C:\tcviz\datos\demo_rtm")
import infografias as I
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CAP = os.path.join(ROOT, "tools", "simulador", "capturas")
ASSETS = os.path.join(ROOT, "assets")
md = open(os.path.join(ROOT, "docs", "WEBSITE-PRODUCT-PAGE.md"), encoding="utf-8").read()
js = re.search(r"```js\n(.*?)\n```", md, re.S).group(1).strip().rstrip(",")
r = subprocess.run(["node", "-e", "process.stdout.write(JSON.stringify(eval('(' + require('fs').readFileSync(0,'utf8') + ')')))"],
                   input=js, capture_output=True, text=True, encoding="utf-8", check=True)
P = json.loads(r.stdout)
e = html.escape
CSS = I.CSS % {"pop": I.uri(os.path.join(I.BASE, "tema", "Poppins"))}
LOGO = I.uri(os.path.join(I.WEB, "logos", "tcviz-logo-light.svg"))
cap = lambda n: I.uri(os.path.join(CAP, n + ".png"))


def render(h_html, png2x, png1x):
    subprocess.run([I.EDGE, "--headless=new", "--disable-gpu", "--hide-scrollbars", "--force-device-scale-factor=2",
                    "--allow-file-access-from-files", f"--screenshot={png2x}", "--window-size=1366,768", I.uri(h_html)],
                   capture_output=True, timeout=90)
    Image.open(png2x).convert("RGB").resize((1366, 768), Image.LANCZOS).save(png1x, optimize=True)
    print("  ", os.path.relpath(png1x, ROOT))


def cabecera(titulo, sub, tier='<span class="pill free">Free</span><span class="pill pro">Pro</span>'):
    return (f'<div class="cab"><img class="logo" src="{LOGO}"><div class="sep"></div>'
            f'<div><h1>{e(titulo)}</h1><p>{e(sub)}</p></div><div class="tier">{tier}</div></div><div class="raya"></div>')


PIE = (f'<div class="fin"><span>tcviz.com · Power BI custom visual · {e(P["name"])}</span>'
       f'<span>Sample data: Begudes Nord, a fictitious drinks company</span></div>')


def pagina(nombre, cuerpo, extra_css=""):
    h = os.path.join(I.OUT, nombre + ".html")
    open(h, "w", encoding="utf-8").write(f'<!doctype html><html><head><meta charset="utf-8"><style>{CSS}{extra_css}</style></head><body>{cuerpo}</body></html>')
    return h


tmp = tempfile.mkdtemp()
try:
    # 1. Plantilla común de la web, con el plan frente a real y la ruta crítica como imagen central
    shutil.copy(os.path.join(CAP, "10_ficha_central.png"), os.path.join(tmp, "central_99.png"))
    exp, I.EXP = I.EXP, tmp
    h1 = os.path.join(I.OUT, "gantt-chart-infographic.html")
    ficha = I.ficha(P, 99, "Are we late, by how much, and why?")
    assert "Power BI Desktop, TCViz theme" in ficha   # la imagen es del simulador, no de Desktop
    open(h1, "w", encoding="utf-8").write(ficha.replace("Power BI Desktop, TCViz theme", "drawn by the visual, Report theme"))
    I.EXP = exp
    render(h1, os.path.join(I.OUT, "gantt-chart-infographic.png"), os.path.join(ASSETS, "infographic.png"))
finally:
    shutil.rmtree(tmp, ignore_errors=True)

# 2. Free frente a Pro con el mismo plan
DOS = """.dos{position:absolute;left:24px;right:24px;top:115px;bottom:40px;display:grid;grid-template-columns:1fr 1fr;gap:16px}
.dos .card{padding:14px 16px;display:flex;flex-direction:column}
.dos img{width:100%;border-radius:4px;display:block;border:1px solid #EEE}
.dos h2{font-size:16px} .dos .f h2{color:#3E9C5B} .dos .p h2{color:#2B6CB0}
.dos ul{list-style:none;margin-top:10px;columns:2;column-gap:18px}
.dos li{font-size:12.5px;line-height:1.35;padding-left:16px;position:relative;margin-bottom:6px;break-inside:avoid}
.dos .f li:before{content:'✓';color:#3E9C5B;position:absolute;left:0;font-weight:700}
.dos .p li:before{content:'+';color:#2B6CB0;position:absolute;left:0;font-weight:700}
.sub{font-size:12.5px;color:#666;margin:-4px 0 8px}"""
free_items = ["Collapsible phases with honest summaries", "Exact dates, end day included", "Folds to fit a PowerPoint slide",
              "Late tasks and odd data said", "Milestones and status date", "Drilldown, fx, 12 languages"]
li = lambda xs: "".join(f"<li>{e(x)}</li>" for x in xs)
h2 = pagina("gantt-chart-infographic-pro", cabecera("Free shows the plan. Pro shows how late, and why.", f'{P["name"]} — the same plan, without and with a licence.') + f"""
<div class="dos">
<div class="card f"><h2>Free — a complete, exact Gantt</h2><div class="sub">A canning line project: phases, tasks, milestones and the status date.</div>
<img src="{cap('10_ficha_free')}"><ul>{li(free_items)}</ul></div>
<div class="card p"><h2>Pro — plan vs actual and critical path</h2><div class="sub">The approved plan under each bar, the slip in days and the chain that sets the end date.</div>
<img src="{cap('10_ficha_pro')}"><ul>{li(P["freemium"]["pro"][:6])}</ul></div>
</div>
<div class="fin"><span>tcviz.com · Power BI custom visual · {e(P["name"])}</span><span>Without a licence, Pro features are drawn working under a "Pro preview" watermark while you edit.</span></div>""", DOS)
render(h2, os.path.join(I.OUT, "gantt-chart-infographic-pro.png"), os.path.join(ASSETS, "infographic-pro.png"))

# 3. Capturas de la ficha: una idea por imagen
UNA = """.una{position:absolute;left:24px;right:24px;top:112px;bottom:40px;display:flex;gap:16px}
.una .card{padding:14px;display:flex;align-items:center;justify-content:center;flex:1}
.una img{max-width:100%;max-height:100%;display:block}
.una .lado{flex:0 0 300px;flex-direction:column;align-items:flex-start;justify-content:flex-start}
.una .lado h2{font-size:17px;margin-bottom:8px} .una .lado p{font-size:13.5px;line-height:1.45;color:#444;margin-bottom:10px}
.tres{position:absolute;left:24px;right:24px;top:112px;bottom:40px;display:grid;grid-template-columns:1.55fr 1fr;grid-template-rows:1fr 1fr;gap:14px}
.tres .card{padding:10px;display:flex;flex-direction:column;align-items:flex-start;min-height:0;overflow:hidden}
.tres .l{grid-row:1 / span 2}
.tres img{flex:1 1 auto;min-height:0;width:100%;object-fit:contain;object-position:left top;display:block}
.tres b{font-size:12.5px;margin-bottom:6px;color:#555}"""
EST3 = """.est3{position:absolute;left:24px;right:24px;top:112px;bottom:40px;display:grid;grid-template-columns:repeat(3,1fr);gap:14px}
.est3 .card{padding:10px;display:flex;flex-direction:column;min-height:0;overflow:hidden}
.est3 img{flex:1 1 auto;min-height:0;width:100%;object-fit:contain;display:block;border-radius:3px} .est3 b{font-size:15px;margin-top:6px;color:#444}"""


def una(n, titulo, sub, img, lado_h, lado_p):
    ps = "".join(f"<p>{e(x)}</p>" for x in lado_p)
    h = pagina(f"gantt-chart-shot-{n}", cabecera(titulo, sub) + f"""<div class="una"><div class="card"><img src="{cap(img)}"></div>
<div class="card lado"><h2>{e(lado_h)}</h2>{ps}</div></div>""" + PIE, UNA)
    render(h, os.path.join(I.OUT, f"gantt-chart-shot-{n}.png"), os.path.join(ASSETS, f"Screenshot_{n}.png"))


una(1, "How late are we, task by task?", "Plan vs actual (Pro): the approved plan under each bar, the slip hatched and written in days, a Slip column in the grid.",
    "10_ficha_plan", "The slip, where it happens",
    ["The thin bar under each task is the approved plan; the hatched part is how far the end has moved.",
     "+N d sits next to everything not yet finished; finished tasks keep only the hatch.",
     "The footer gives the verdict: days behind plan and, with a Work field, hours behind."])
una(2, "Which task decides the end date?", "Dependencies and critical path (Pro): finish-to-start arrows, and the tasks that set the end date outlined in red.",
    "10_ficha_critical", "Where effort moves the date",
    ["Tasks on the critical path are outlined; a day late there is a day late at the end.",
     "Every other task shows its slack in the tooltip: how many days it can slip before the end moves.",
     "With several projects in Group, each one has its own critical path."])
una(3, "The whole plan on one slide", "Fit to frame (free): rows shrink and then groups fold to fit the visual — and the footer says how many folded.",
    "10_ficha_fit", "Ready for PowerPoint and PDF",
    ["Power BI exports what the visual shows; a plan with a scroll bar loses its last rows.",
     "Fit to frame folds finished groups first, then the ones furthest from the status date.",
     "Open a group by hand and Fit pauses; change a filter and it takes over again."])
# Las tres a la misma escala para que el texto del visual se lea en la ficha (rechazo 100.3.2.2 del Treemap, 25-11).
h4 = pagina("gantt-chart-shot-4", cabecera("It adapts to the space you give it", "The same visual in a large, medium and small slot, at the same scale. In a small one the grid goes and names sit next to the bars.") + f"""
<div class="tres"><div class="card l"><b>Large · 560 × 330</b><img src="{cap('10_ficha_size_l')}" style="flex:none;width:756px;object-fit:fill"></div>
<div class="card"><b>Medium · 360 × 215</b><img src="{cap('10_ficha_size_m')}" style="flex:none;width:486px;object-fit:fill"></div>
<div class="card"><b>Small · 260 × 180</b><img src="{cap('10_ficha_size_s')}" style="flex:none;width:351px;object-fit:fill"></div></div>""" + PIE, UNA)
render(h4, os.path.join(I.OUT, "gantt-chart-shot-4.png"), os.path.join(ASSETS, "Screenshot_4.png"))
# Tres estilos grandes, los seis nombrados en el subtítulo (nunca seis miniaturas: rechazo 100.3.2.2).
est = "".join(f'<div class="card"><img src="{cap("10_ficha_style_" + s)}"><b>{s.title()}</b></div>'
              for s in ("boardroom", "ledger", "aurora"))
h5 = pagina("gantt-chart-shot-5", cabecera("Six collection styles", "Boardroom, Ledger, Editorial, Signal, Aurora and Terrace: the same looks as the rest of TCViz. Report theme is free; the six styles are Pro.") +
            f'<div class="est3">{est}</div>' + PIE, UNA + EST3)
render(h5, os.path.join(I.OUT, "gantt-chart-shot-5.png"), os.path.join(ASSETS, "Screenshot_5.png"))
print("ok")
