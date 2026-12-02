# -*- coding: utf-8 -*-
"""Datos de ejemplo del Gantt: un proyecto real y legible, para probar en Desktop y para la guía y las capturas.

Begudes Nord (empresa ficticia de la cartera) monta una línea de latas en su planta de Girona.
Septiembre 2026 → junio 2027: a fecha de hoy (02-12-2026) hay fases cerradas, en curso, retrasadas y futuras.

- Las fechas salen de las dependencias (fin → inicio), con días naturales y fin incluido, como las lee el visual.
- Plan (Baseline) = calendario aprobado; real = plan con los retrasos que pasan en un proyecto así
  (el permiso municipal llega tarde y empuja todo lo que va detrás).
- Work (h): esfuerzo de nuestro equipo; pondera el % de las fases (sin él, se pondera por duración).
- Progress en 0–1. Milestone = TRUE solo en los hitos. Predecessors = TaskID separados por coma.

Uso:  python tools/datos_ejemplo.py [ruta.xlsx]   (por defecto C:\\tcviz\\test_visuales\\Gantt\\Gantt_Canning_Line.xlsx)
"""
import sys
from datetime import date, timedelta
from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter

HOY = date(2026, 12, 2)
INICIO = date(2026, 9, 1)

# (id, fase, tarea, días, predecesoras, responsable, retraso_real_días, hito)
T = [
    ("T01", "1 Initiation", "Business case", 12, [], "Operations", 0, False),
    ("T02", "1 Initiation", "Capex approval", 0, ["T01"], "Finance", 0, True),
    ("T03", "1 Initiation", "Project kickoff", 0, ["T02"], "PMO", 0, True),
    ("T04", "2 Engineering", "Line layout", 18, ["T03"], "Engineering", 0, False),
    ("T05", "2 Engineering", "Utilities study (power, water, air)", 14, ["T03"], "Engineering", 0, False),
    ("T06", "2 Engineering", "Equipment specifications", 15, ["T04"], "Engineering", 3, False),
    ("T07", "2 Engineering", "Building permit application", 10, ["T04", "T05"], "Legal", 0, False),
    ("T08", "2 Engineering", "Building permit granted", 0, ["T07"], "Legal", 21, True),
    ("T09", "3 Procurement", "Request for quotations", 12, ["T06"], "Procurement", 0, False),
    ("T10", "3 Procurement", "Supplier selection", 10, ["T09"], "Procurement", 4, False),
    ("T11", "3 Procurement", "Purchase order: filler & seamer", 3, ["T10"], "Procurement", 0, False),
    ("T12", "3 Procurement", "Purchase order: labeller & packer", 3, ["T10"], "Procurement", 0, False),
    ("T13", "3 Procurement", "Conveyor fabrication", 45, ["T11"], "Supplier", 0, False),
    ("T14", "3 Procurement", "Filler & seamer manufacturing", 70, ["T11"], "Supplier", 10, False),
    ("T15", "3 Procurement", "Equipment delivered on site", 0, ["T13", "T14"], "Supplier", 0, True),
    ("T16", "4 Civil works", "Floor reinforcement", 20, ["T08"], "Contractor", 0, False),
    ("T17", "4 Civil works", "Drainage and floor finish", 12, ["T16"], "Contractor", 0, False),
    ("T18", "4 Civil works", "Electrical supply upgrade", 18, ["T08"], "Contractor", 5, False),
    ("T19", "4 Civil works", "Compressed air and water lines", 10, ["T17"], "Contractor", 0, False),
    ("T20", "4 Civil works", "Area ready for installation", 0, ["T17", "T18", "T19"], "Contractor", 0, True),
    ("T21", "5 Installation", "Mechanical installation", 21, ["T15", "T20"], "Supplier", 0, False),
    ("T22", "5 Installation", "Electrical wiring", 14, ["T21"], "Contractor", 0, False),
    ("T23", "5 Installation", "PLC and SCADA programming", 18, ["T21"], "Engineering", 0, False),
    ("T24", "5 Installation", "Safety guards and signage", 7, ["T22"], "Safety", 0, False),
    ("T25", "6 Commissioning", "Dry run", 5, ["T23", "T24"], "Engineering", 0, False),
    ("T26", "6 Commissioning", "Wet run with water", 5, ["T25"], "Engineering", 0, False),
    ("T27", "6 Commissioning", "Site acceptance test", 4, ["T26"], "Quality", 0, False),
    ("T28", "6 Commissioning", "Food safety validation", 8, ["T27"], "Quality", 0, False),
    ("T29", "6 Commissioning", "Line handover", 0, ["T28"], "PMO", 0, True),
    ("T30", "7 Launch", "Operator training", 10, ["T26"], "HR", 0, False),
    ("T31", "7 Launch", "Maintenance training", 6, ["T26"], "HR", 0, False),
    ("T32", "7 Launch", "Standard operating procedures", 12, ["T25"], "Quality", 0, False),
    ("T33", "7 Launch", "First commercial batch", 3, ["T29", "T30"], "Operations", 0, False),
    ("T34", "7 Launch", "Nord Tonic in cans on shelf", 0, ["T33"], "Marketing", 0, True),
]
# La acometida eléctrica: su fin ya pasó y no está cerrada (sale vencida con "!"). Nada de lo que depende ha empezado.
VENCIDAS = {"T18": 0.9}


# Esfuerzo de NUESTRO equipo en horas (no del proveedor): lo que fabrica un tercero pesa poco aunque dure mucho, y una
# instalación corta con cuatro personas pesa mucho. Es lo que separa "ponderado por Work" de "ponderado por duración".
WORK_H = {
    "T01": 60, "T04": 120, "T05": 80, "T06": 100, "T07": 24, "T09": 40, "T10": 60, "T11": 8, "T12": 8,
    "T13": 30, "T14": 40, "T16": 320, "T17": 160, "T18": 240, "T19": 120, "T21": 640, "T22": 360, "T23": 280,
    "T24": 80, "T25": 120, "T26": 120, "T27": 64, "T28": 96, "T30": 240, "T31": 96, "T32": 80, "T33": 72,
}


def calendario(retrasos: bool):
    ini, fin = {}, {}
    for tid, _f, _n, dias, preds, _r, retraso, hito in T:
        if preds:
            s = max(fin[p] + (timedelta(0) if _hito(p) else timedelta(days=1)) for p in preds)
        else:
            s = INICIO
        d = dias + (retraso if retrasos else 0)
        if hito:
            s = s + timedelta(days=retraso if retrasos else 0)
            ini[tid], fin[tid] = s, s
        else:
            ini[tid], fin[tid] = s, s + timedelta(days=d - 1)
    return ini, fin


def _hito(tid):
    return next(t for t in T if t[0] == tid)[7]


def progreso(tid, s, e):
    if tid in VENCIDAS:
        return VENCIDAS[tid]
    if e < HOY:
        return 1.0
    if s > HOY:
        return 0.0
    hecho = (HOY - s).days / max(1, (e - s).days + 1)
    return round(min(0.95, hecho * 0.9), 2)   # algo por detrás del calendario, como casi siempre


def main(ruta):
    bi, bf = calendario(False)
    ri, rf = calendario(True)
    wb = Workbook()
    ws = wb.active
    ws.title = "Tasks"
    cab = ["Project", "Phase", "TaskID", "Task", "Start", "End", "Progress", "Milestone", "Predecessors",
           "Owner", "Baseline Start", "Baseline End", "Work (h)"]
    ws.append(cab)
    for c in ws[1]:
        c.font = Font(bold=True)
    for tid, fase, nombre, _d, preds, resp, _r, hito in T:
        ws.append(["Canning line Girona", fase, tid, nombre, ri[tid], rf[tid], progreso(tid, ri[tid], rf[tid]),
                   True if hito else None, ", ".join(preds) or None, resp, bi[tid], bf[tid], WORK_H.get(tid)])
    for col in (5, 6, 11, 12):
        for fila in ws.iter_rows(min_row=2, min_col=col, max_col=col):
            fila[0].number_format = "yyyy-mm-dd"
    for fila in ws.iter_rows(min_row=2, min_col=7, max_col=7):
        fila[0].number_format = "0%"
    for i, ancho in enumerate([20, 16, 8, 34, 12, 12, 9, 10, 14, 13, 14, 14, 9], start=1):
        ws.column_dimensions[get_column_letter(i)].width = ancho
    ws.auto_filter.ref = ws.dimensions
    ws.freeze_panes = "A2"
    wb.save(ruta)
    print(f"{len(T)} tareas ({sum(1 for t in T if t[7])} hitos) -> {ruta}")
    print(f"Real: {min(ri.values())} a {max(rf.values())} | Plan: fin {max(bf.values())}")
    print("Hoy", HOY, "| vencidas:", [t[0] for t in T if not t[7] and rf[t[0]] < HOY and progreso(t[0], ri[t[0]], rf[t[0]]) < 1])

if __name__ == "__main__":
    main(sys.argv[1] if len(sys.argv) > 1 else r"C:\tcviz\test_visuales\Gantt\Gantt_Canning_Line.xlsx")
