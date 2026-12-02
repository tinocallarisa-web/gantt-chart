# -*- coding: utf-8 -*-
"""
Genera capabilities.json y stringResources/en-US/resources.resjson del Gantt desde una sola tabla.

USO:  python tools/capacidades.py            (escribe los dos ficheros)
      python tools/capacidades.py --comprobar (no escribe; sale con 1 si difieren)

Por qué: en Bullet 1.6.1 una propiedad quedó dentro del objeto equivocado y el panel no la guardaba. Con una tabla
única cada propiedad lleva su objeto, su clave de traducción (Prop_<obj>_<prop>) y su texto en inglés, y la prueba
test/panel.spec.ts comprueba que todo lo que pide el panel existe aquí.
"""
import json, os, sys

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

ROLES = [
    # nombre, tipo, texto, descripción
    ("task", "Grouping", "Task", "The name of each row."),
    ("taskId", "Grouping", "Task ID", "Unique id of each task. Add it if two tasks can share a name; Predecessors refer to it."),
    ("group", "Grouping", "Group", "Up to 3 fields (project, phase…). Each value is a collapsible summary row."),
    ("start", "Measure", "Start", "Start date (a Date or Date/time column)."),
    ("end", "Measure", "End", "End date, inclusive: a task that starts and ends on the same day lasts 1 day."),
    ("duration", "Measure", "Duration (days)", "Calendar days, used when End is empty."),
    ("progress", "Measure", "% Complete", "0–1 or 0–100, detected per column."),
    ("work", "Measure", "Work", "Effort of each task (hours, person-days…). Weights the % of groups and the work behind plan. Empty = weighted by duration."),
    ("milestone", "GroupingOrMeasure", "Milestone", "Any value except empty, 0, No or False marks the row as a milestone."),
    ("legend", "Grouping", "Legend", "Colors the bars by category."),
    ("resource", "Grouping", "Resource", "Owner or team: in the tooltip, and next to the bar if you choose it in Bars → Label shows."),
    ("statusDate", "Measure", "Status date", "Cut-off date for late tasks and the status line. Empty = today."),
    ("predecessors", "Grouping", "Predecessors (Pro)", "Task IDs this task waits for, separated by commas. Finish-to-start."),
    ("baselineStart", "Measure", "Baseline start (Pro)", "Planned start, drawn under the actual bar."),
    ("baselineEnd", "Measure", "Baseline end (Pro)", "Planned end, drawn under the actual bar."),
    ("gridColumns", "Measure", "Grid columns (Pro)", "Up to 3 measures as extra columns in the grid."),
    ("tooltips", "Measure", "Tooltips", "Extra values in the tooltip."),
]
MAX = {"task": 1, "taskId": 1, "group": 3, "start": 1, "end": 1, "duration": 1, "progress": 1, "work": 1, "milestone": 1,
       "legend": 1, "resource": 1, "statusDate": 1, "predecessors": 1, "baselineStart": 1, "baselineEnd": 1,
       "gridColumns": 3, "tooltips": 10}
def enlazar(r):
    return {"for": {"in": r}} if MAX.get(r, 1) > 1 else {"bind": {"to": r}}


CATEGORIAS = ["group", "task", "taskId", "milestone", "legend", "resource", "predecessors"]
VALORES = ["start", "end", "duration", "progress", "work", "milestone", "statusDate", "baselineStart", "baselineEnd",
           "gridColumns", "tooltips"]

B = {"bool": True}
N = {"numeric": True}
T = {"text": True}
C = {"fill": {"solid": {"color": True}}}
F = {"formatting": {"fontFamily": True}}
S = {"formatting": {"fontSize": True}}
FS = {"formatting": {"formatString": True}}


def E(*items):
    """Enumeración: (valor, clave, texto)."""
    return ("enum", items)


MESES = [(str(i + 1), f"Enum_month_{i + 1}", m) for i, m in enumerate(
    ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"])]
ESTILOS = [("clean", "Enum_tpl_clean", "Report theme")] + [
    (k, f"Enum_tpl_{k}", k.capitalize() + " (Pro)") for k in ["boardroom", "ledger", "editorial", "signal", "aurora", "terrace"]]

# objeto: (texto, [(propiedad, tipo, texto)])
OBJETOS = {
    "style": ("Style template", [
        ("template", E(*ESTILOS), "Template"),
        ("guide", B, "Setup guide"),
    ]),
    "layout": ("Layout", [
        ("fitToFrame", B, "Fit to frame"),
        ("startCollapsed", E(("none", "Enum_collapse_none", "Expanded"), ("level1", "Enum_collapse_1", "Collapsed to level 1"),
                             ("level2", "Enum_collapse_2", "Collapsed to level 2")), "Start"),
        ("density", E(("compact", "Enum_density_compact", "Compact"), ("normal", "Enum_density_normal", "Normal"),
                      ("relaxed", "Enum_density_relaxed", "Relaxed")), "Row height"),
        ("rowLines", B, "Row lines"),
        ("drill", B, "Drilldown in Group"),
        ("sort", E(("start", "Enum_sort_start", "Start date"), ("name", "Enum_sort_name", "Name"),
                   ("model", "Enum_sort_model", "Model order")), "Order rows by"),
    ]),
    "timeline": ("Time scale", [
        ("unit", E(("auto", "Enum_unit_auto", "Automatic"), ("day", "Enum_unit_day", "Day"), ("week", "Enum_unit_week", "Week"),
                   ("month", "Enum_unit_month", "Month"), ("quarter", "Enum_unit_quarter", "Quarter"), ("year", "Enum_unit_year", "Year")), "Unit"),
        ("weekStart", E(("iso", "Enum_week_iso", "Monday (ISO week numbers)"), ("us", "Enum_week_us", "Sunday")), "Week starts on"),
        ("fiscalMonth", E(*MESES), "Fiscal year starts in"),
        ("weekends", B, "Shade weekends"),
        ("gridlines", B, "Vertical gridlines"),
        ("fontFamily", F, "Font"),
        ("fontSize", S, "Text size"),
        ("color", C, "Text color"),
        ("bold", B, "Bold"),
    ]),
    "grid": ("Grid", [
        ("show", B, "Show"),
        ("width", N, "Width % (0 = automatic)"),
        ("showStart", B, "Start column"),
        ("showEnd", B, "End column"),
        ("showProgress", B, "% Complete column"),
        ("showDuration", B, "Duration column"),
        ("fontFamily", F, "Font"),
        ("fontSize", S, "Text size"),
        ("color", C, "Text color"),
        ("headerBold", B, "Bold header"),
    ]),
    "bars": ("Bars", [
        ("fill", C, "Color"),
        ("height", N, "Height % of the row"),
        ("labelPosition", E(("auto", "Enum_lbl_auto", "Automatic"), ("right", "Enum_lbl_right", "Right of the bar"),
                            ("inside", "Enum_lbl_inside", "Inside"), ("off", "Enum_lbl_off", "Off")), "Label"),
        ("labelContent", E(("name", "Enum_lc_name", "Task name"), ("progress", "Enum_lc_progress", "% Complete"),
                           ("resource", "Enum_lc_resource", "Resource"), ("dates", "Enum_lc_dates", "Dates")), "Label shows"),
        ("fontFamily", F, "Font"),
        ("fontSize", S, "Text size"),
        ("labelColor", C, "Text color (empty = automatic)"),
        ("bold", B, "Bold"),
    ]),
    "groups": ("Summary rows", [
        ("fill", C, "Summary bar color"),
        ("bold", B, "Bold names"),
        ("showCount", B, "Count when collapsed"),
    ]),
    "milestones": ("Milestones", [
        ("shape", E(("diamond", "Enum_ms_diamond", "Diamond"), ("circle", "Enum_ms_circle", "Circle"),
                    ("flag", "Enum_ms_flag", "Flag")), "Shape"),
        ("fill", C, "Color"),
        ("showLabel", B, "Label"),
    ]),
    "status": ("Today and status", [
        ("showToday", B, "Today line"),
        ("todayColor", C, "Line color"),
        ("markLate", B, "Mark late tasks"),
        ("lateColor", C, "Late color"),
    ]),
    "legend": ("Legend", [
        ("show", B, "Show"),
        ("position", E(("top", "Enum_lpos_top", "Top"), ("bottom", "Enum_lpos_bottom", "Bottom")), "Position"),
        ("fontFamily", F, "Font"),
        ("fontSize", S, "Text size"),
        ("color", C, "Text color"),
    ]),
    "footer": ("Status footer", [
        ("show", B, "Show"),
        ("exportGuide", B, "Export guide while editing"),
        ("fontFamily", F, "Font"),
        ("fontSize", S, "Text size"),
        ("color", C, "Text color"),
    ]),
    "baseline": ("Plan vs actual (Pro)", [
        ("fill", C, "Baseline color"),
        ("showSlip", B, "Show slip in days"),
        ("slipColumn", B, "Slip column in the grid"),
    ]),
    "dependencies": ("Dependencies (Pro)", [
        ("show", B, "Show arrows"),
        ("color", C, "Arrow color"),
        ("brokenColor", C, "Broken link color"),
        ("critical", B, "Critical path"),
        ("criticalColor", C, "Critical path color"),
    ]),
    "accessibility": ("Accessibility", [
        ("highContrast", E(("auto", "Enum_hc_auto", "Automatic (Windows setting)"), ("on", "Enum_hc_on", "On")), "High contrast"),
        ("focusColor", C, "Focus color"),
        ("focusWidth", N, "Focus width"),
        ("minTextSize", N, "Minimum text size"),
    ]),
    "background": ("Background", [
        ("color", C, "Color"),
    ]),
    # Estado guardado por el visual (no sale en el panel): grupos plegados por el autor.
    # Formato dinámico (OKviz F11 = supportsDynamicFormatStrings): el visual ya lee objects[i].general.formatString
    # de cada valor; declararlo es lo que lo hace visible. No sale en el panel.
    "general": ("General", [
        ("formatString", FS, "Format string"),
    ]),
    "state": ("State", [
        ("collapsed", T, "Collapsed groups"),
    ]),
}


def construir():
    textos = {}
    roles = []
    for n, kind, txt, desc in ROLES:
        roles.append({"name": n, "kind": kind, "displayName": txt, "displayNameKey": f"Role_{n}",
                      "description": desc, "descriptionKey": f"Role_{n}_Desc"})
        textos[f"Role_{n}"] = txt
        textos[f"Role_{n}_Desc"] = desc
    objetos = {}
    for obj, (txt, props) in OBJETOS.items():
        textos[f"Obj_{obj}"] = txt
        pp = {}
        for p, tipo, ptxt in props:
            k = f"Prop_{obj}_{p}"
            textos[k] = ptxt
            if isinstance(tipo, tuple) and tipo[0] == "enum":
                t = {"enumeration": [{"value": v, "displayName": d, "displayNameKey": kk} for v, kk, d in tipo[1]]}
                for v, kk, d in tipo[1]:
                    textos[kk] = d
            else:
                t = tipo
            pp[p] = {"displayName": ptxt, "displayNameKey": k, "type": t}
        objetos[obj] = {"displayName": txt, "displayNameKey": f"Obj_{obj}", "properties": pp}
    cap = {
        "dataRoles": roles,
        "dataViewMappings": [{
            "conditions": [{r: {"max": m} for r, m in MAX.items()}],
            "categorical": {
                # Pozos de varios campos con "for in": con "bind", Power BI descartó Phase de Group (Project + Phase +
                # Owner + Predecessors, Desktop 02-12-2026: llegaban 6 categorías y GROUP solo con Project).
                "categories": {"select": [enlazar(r) for r in CATEGORIAS],
                               "dataReductionAlgorithm": {"window": {"count": 30000}}},
                "values": {"select": [enlazar(r) for r in VALORES]},
            },
        }],
        "objects": objetos,
        "tooltips": {"supportedTypes": {"default": True, "canvas": True}, "roles": ["tooltips"]},
        "sorting": {"default": {}},
        # Drill sobre Group APAGADO por defecto (canDisableDrill): así llegan todos los niveles a la vez para el árbol.
        # El usuario lo enciende en Layout → setCanDrill(true) y tiene los botones de profundizar de Power BI.
        # Doc: learn.microsoft.com/power-bi/developer/visuals/dynamic-drill-down (API ≥ 5.7).
        "drilldown": {"roles": ["group"], "canDisableDrill": {"disabledByDefault": True}},
        "supportsHighlight": True,
        "supportsLandingPage": True,
        "supportsEmptyDataView": True,
        "supportsKeyboardFocus": True,
        "supportsMultiVisualSelection": True,
        "privileges": [],
        "supportsOnObjectFormatting": True,
        "enablePointerEventsFormatMode": True,
    }
    return cap, textos


def comprobar_panel(cap):
    """Cada propiedad que usa el panel o el formato desde el lienzo (visual.ts) tiene que existir en su objeto."""
    import re
    src = open(os.path.join(RAIZ, "src", "visual.ts"), encoding="utf-8").read()
    usadas = set()
    for m in re.finditer(r'\b(?:num|tog|col|dd|ref|id|d)\("(\w+)", "(\w+)"', src):
        usadas.add((m.group(1), m.group(2)))
    for m in re.finditer(r'\bfont\("(\w+)"', src):
        usadas.add((m.group(1), "fontFamily"))
    for m in re.finditer(r'\btexto\("(\w+)"(?:, \{[^}]*\})?(?:, "(\w+)")?', src):
        usadas.add((m.group(1), "fontFamily")); usadas.add((m.group(1), "fontSize")); usadas.add((m.group(1), m.group(2) or "color"))
    for m in re.finditer(r'\breset\("(\w+)", \[([^\]]*)\]', src):
        for p in re.findall(r'"(\w+)"', m.group(2)):
            usadas.add((m.group(1), p))
    faltan = sorted((o, p) for o, p in usadas if p not in cap["objects"].get(o, {}).get("properties", {}))
    for o, p in faltan:
        print(f"el panel usa {o}.{p} y no está en capabilities.json")
    return not faltan, len(usadas)


def main():
    cap, textos = construir()
    ok_panel, n_panel = comprobar_panel(cap)
    sal = {
        os.path.join(RAIZ, "capabilities.json"): json.dumps(cap, indent=2, ensure_ascii=False) + "\n",
        os.path.join(RAIZ, "stringResources", "en-US", "resources.resjson"): json.dumps(textos, indent=2, ensure_ascii=False) + "\n",
    }
    if "--comprobar" in sys.argv:
        mal = [p for p, t in sal.items() if not os.path.exists(p) or open(p, encoding="utf-8").read() != t]
        for p in mal:
            print("difiere:", p)
        print(f"panel: {n_panel} propiedades usadas, {'todas en capabilities' if ok_panel else 'FALTAN'}")
        sys.exit(1 if mal or not ok_panel else 0)
    for p, t in sal.items():
        with open(p, "w", encoding="utf-8", newline="\n") as f:
            f.write(t)
    print(f"capabilities.json: {len(cap['dataRoles'])} roles, {len(cap['objects'])} objetos, "
          f"{sum(len(o['properties']) for o in cap['objects'].values())} propiedades; resjson: {len(textos)} textos")


if __name__ == "__main__":
    main()
