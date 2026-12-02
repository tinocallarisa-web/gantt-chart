/*
 * Pruebas de src/modelo.ts con los casos raros del dataset de diagnóstico y los que salieron en Desktop el 01-12-2026.
 */
import { test } from "node:test";
import * as assert from "node:assert/strict";
import { construir, vencidas, esHito, partirPredecesoras, escalaDeProgreso, avanceFrentePlan, Entrada, Grupo } from "../src/modelo";
import { dia } from "../src/fechas";

process.env.TZ = "Europe/Madrid";
const D = (y: number, m: number, d: number) => new Date(y, m - 1, d).toISOString();  // como lo manda el host

/** Plan pequeño: Alpha › Design (2 tareas), Alpha › Build (1), Beta › Build (2 «Testing» distintas por Task ID). */
function plan(extra: Partial<Entrada> = {}): Entrada {
    return {
        filas: 5,
        task: ["Wireframes", "Review", "Code", "Testing", "Testing"],
        taskId: [1, 2, 3, 4, 5],
        grupos: [["Alpha", "Alpha", "Alpha", "Beta", "Beta"], ["Design", "Design", "Build", "Build", "Build"]],
        start: [D(2027, 3, 22), D(2027, 4, 2), D(2027, 4, 5), D(2027, 10, 4), D(2027, 10, 18)],
        end: [D(2027, 3, 31), D(2027, 4, 2), D(2027, 4, 14), D(2027, 10, 14), D(2027, 10, 21)],
        progress: [1, 1, 0.5, 0.6, 0.2],
        milestone: [null, "Yes", null, null, null],
        predecessors: [null, "1", "2", null, "4"],
        ...extra,
    };
}

function grupo(m: { raiz: Grupo }, ...ruta: string[]): Grupo {
    let g = m.raiz;
    for (const n of ruta) g = g.grupos.find(x => x.nombre === n)!;
    return g;
}

test("resumen de grupo: inicio más temprano, fin más tardío (no el Min que manda Power BI)", () => {
    const m = construir(plan());
    const alpha = grupo(m, "Alpha");
    assert.equal(alpha.inicio, dia(2027, 3, 22));
    assert.equal(alpha.fin, dia(2027, 4, 14));
    const beta = grupo(m, "Beta", "Build");
    assert.equal(beta.inicio, dia(2027, 10, 4));
    assert.equal(beta.fin, dia(2027, 10, 21));
    assert.deepEqual(m.rango, { inicio: dia(2027, 3, 22), fin: dia(2027, 10, 21) });
});

test("progreso del grupo ponderado por duración; los hitos pesan 0", () => {
    const m = construir(plan());
    // Beta › Build: 11 días al 60 % + 4 días al 20 % = (6,6 + 0,8) / 15
    assert.ok(Math.abs(grupo(m, "Beta", "Build").progreso! - 7.4 / 15) < 1e-9);
    // Alpha › Design: Wireframes 10 d al 100 %; Review es hito (no pesa)
    assert.equal(grupo(m, "Alpha", "Design").progreso, 1);
    assert.equal(grupo(m, "Alpha", "Design").nTareas, 1);
});

test("con Task ID, dos «Testing» del mismo grupo son dos tareas", () => {
    const m = construir(plan());
    assert.equal(grupo(m, "Beta", "Build").tareas.length, 2);
    assert.equal(m.cuentas.duplicadas, 0);
});

test("sin Task ID y nombres repetidos en filas distintas: se ven las dos y se avisa", () => {
    const m = construir(plan({ taskId: undefined }));
    assert.equal(grupo(m, "Beta", "Build").tareas.length, 2);
    assert.equal(m.cuentas.duplicadas, 2);
    assert.ok(grupo(m, "Beta", "Build").tareas.every(t => t.avisos.includes("duplicada")));
});

test("progreso en 0–100 detectado por columna", () => {
    assert.equal(escalaDeProgreso([0.4, 55, null]), "mixta");
    assert.equal(escalaDeProgreso([1, 55, 0, 100]), "0-100");
    assert.equal(escalaDeProgreso([0.4, 1, null]), "0-1");
    assert.equal(escalaDeProgreso([null, ""]), null);
    const m = construir(plan({ progress: [100, 100, 50, 60, 20] }));
    assert.equal(m.escalaProgreso, "0-100");
    assert.equal(m.tareas[2].progreso, 0.5);
});

test("progreso con escalas mezcladas (caso real de Desktop): cada valor en la suya y aviso", () => {
    const m = construir(plan({ progress: [1, 1, 0.4, 55, 0.2] }));
    assert.equal(m.escalaProgreso, "mixta");
    assert.deepEqual(m.tareas.map(t => t.progreso), [1, 1, 0.4, 0.55, 0.2]);
    assert.ok(m.tareas[3].avisos.includes("progresoMezclado"));
    assert.equal(m.cuentas.progresoMezclado, 1);
});

test("progreso fuera de rango se marca, no se corrige en silencio", () => {
    const m = construir(plan({ progress: [1, 1, 1.5e0 * 100, 60, -10] }));
    assert.equal(m.escalaProgreso, "0-100");
    assert.ok(m.tareas[2].avisos.includes("progresoFueraRango"));
    assert.ok(m.tareas[4].avisos.includes("progresoFueraRango"));
    assert.equal(m.cuentas.progresoFueraRango, 2);
});

test("sin fechas y fin antes que inicio: se cuentan, nunca se intercambian", () => {
    const m = construir(plan({
        start: [null, D(2027, 4, 2), D(2027, 11, 10), D(2027, 10, 4), D(2027, 10, 18)],
        end: [null, D(2027, 4, 2), D(2027, 11, 1), D(2027, 10, 14), D(2027, 10, 21)],
    }));
    assert.ok(m.tareas[0].avisos.includes("sinFechas"));
    assert.ok(m.tareas[2].avisos.includes("finAntesInicio"));
    assert.equal(m.tareas[2].inicio, dia(2027, 11, 10));
    assert.equal(m.tareas[2].fin, dia(2027, 11, 1));
    assert.deepEqual([m.cuentas.sinFechas, m.cuentas.finAntesInicio], [1, 1]);
    // la tarea sin fechas va al final de su grupo
    const design = grupo(m, "Alpha", "Design").tareas;
    assert.equal(design[design.length - 1].nombre, "Wireframes");
});

test("Duration cuando falta End (fin inclusivo); End manda si llegan los dos", () => {
    const m = construir(plan({ end: [null, null, D(2027, 4, 14), null, null], duration: [10, 1, 99, 11, 4] }));
    assert.equal(m.tareas[0].fin, dia(2027, 3, 31));   // 22-03 + 10 días = 31-03
    assert.equal(m.tareas[2].fin, dia(2027, 4, 14));   // End manda
    assert.equal(m.tareas[3].fin, dia(2027, 10, 14));
});

test("hito con una sola fecha", () => {
    const m = construir(plan({ start: [D(2027, 3, 22), null, D(2027, 4, 5), D(2027, 10, 4), D(2027, 10, 18)] }));
    assert.equal(m.tareas[1].inicio, dia(2027, 4, 2));
    assert.equal(m.tareas[1].fin, dia(2027, 4, 2));
    assert.ok(esHito("Yes") && esHito(1) && esHito(true) && esHito("x"));
    assert.ok(!esHito("No") && !esHito(0) && !esHito("") && !esHito(null) && !esHito("false"));
});

test("orden por fecha de inicio, sea cual sea el orden de llegada", () => {
    const e = plan();
    const orden = [4, 2, 0, 3, 1];
    const re = (a?: any[]) => a && orden.map(i => a[i]);
    const m = construir({
        ...e, task: re(e.task), taskId: re(e.taskId), start: re(e.start), end: re(e.end), progress: re(e.progress),
        milestone: re(e.milestone), predecessors: re(e.predecessors), grupos: e.grupos!.map(re),
    });
    assert.deepEqual(m.raiz.grupos.map(g => g.nombre), ["Alpha", "Beta"]);
    assert.deepEqual(grupo(m, "Alpha").grupos.map(g => g.nombre), ["Design", "Build"]);
    assert.deepEqual(grupo(m, "Beta", "Build").tareas.map(t => t.id), ["4", "5"]);
});

test("enlaces fin→inicio y enlace incumplido", () => {
    const m = construir(plan());
    // 1→2: Review (02-04) empieza después de Wireframes (31-03): cumple
    // 2→3: Code (05-04) tras el hito Review (02-04): cumple
    // 4→5: Testing 5 (18-10) empieza antes del fin de Testing 4 (14-10)? no: 18 > 14, cumple
    assert.equal(m.enlaces.length, 3);
    assert.ok(m.enlaces.every(l => !l.incumplido));
    const m2 = construir(plan({ start: [D(2027, 3, 22), D(2027, 3, 31), D(2027, 4, 2), D(2027, 10, 4), D(2027, 10, 14)] }));
    const inc = m2.enlaces.filter(l => l.incumplido).map(l => `${l.desde.id}>${l.hasta.id}`);
    // 1→2: el hito Review el 31-03, mismo día que acaba Wireframes → incumplido (debe ser el día siguiente)
    // 2→3: Code empieza el día del hito → cumple; 4→5: empieza el 14-10, día del fin de 4 → incumplido
    assert.deepEqual(inc, ["1>2", "4>5"]);
});

test("predecesoras que no están (filtradas o mal escritas) se cuentan", () => {
    const m = construir(plan({ predecessors: [null, "1, 99", "2;3", null, "4"] }));
    assert.equal(m.predecesorasNoEncontradas, 2);    // 99 no existe; 3 es la propia tarea
    assert.deepEqual(partirPredecesoras("3, 5;7  8"), ["3", "5", "7", "8"]);
    assert.deepEqual(partirPredecesoras(12), ["12"]);
});

test("resaltado: las filas con highlight no nulo; el grupo cuenta sus resaltadas", () => {
    const hl = [null, null, null, D(2027, 10, 4), D(2027, 10, 18)];
    const m = construir(plan({ resalte: hl }));
    assert.ok(m.hayResalte);
    assert.deepEqual(m.tareas.map(t => t.resaltada), [false, false, false, true, true]);
    assert.equal(grupo(m, "Beta").resaltados, 2);
    assert.equal(grupo(m, "Alpha").resaltados, 0);
    assert.ok(!construir(plan()).hayResalte);
});

test("fechas con hora: se detectan para avisar", () => {
    const conH = construir(plan({ start: plan().start!.map((_, i) => new Date(2027, 2, 22 + i, 9, 30).toISOString()) }));
    assert.ok(conH.conHora);
    assert.ok(!construir(plan()).conHora);
});

test("vencidas a la fecha de corte", () => {
    const m = construir(plan());
    assert.deepEqual(vencidas(m, dia(2027, 10, 20)).map(t => t.id), ["3", "4"]);
    assert.deepEqual(vencidas(m, dia(2027, 4, 1)).map(t => t.id), []);
});

test("solo grupos de hitos: sin progreso", () => {
    const m = construir({ filas: 2, task: ["Kick-off", "Go-live"], grupos: [["G", "G"]], start: [D(2027, 1, 4), D(2027, 12, 1)],
        end: [null, null], progress: [null, null], milestone: ["Yes", "Yes"] });
    const g = grupo(m, "G");
    assert.ok(g.soloHitos);
    assert.equal(g.progreso, null);
    assert.equal(g.inicio, dia(2027, 1, 4));
    assert.equal(g.fin, dia(2027, 12, 1));
});

test("orden por nombre y por orden del modelo", () => {
    const porNombre = construir(plan({ orden: "name" }));
    assert.deepEqual(grupo(porNombre, "Alpha", "Design").tareas.map(t => t.nombre), ["Review", "Wireframes"]);
    assert.deepEqual(grupo(porNombre, "Alpha").grupos.map(g => g.nombre), ["Build", "Design"]);
    const modelo = construir(plan({ orden: "model" }));
    assert.deepEqual(grupo(modelo, "Alpha").grupos.map(g => g.nombre), ["Design", "Build"]);
    assert.deepEqual(grupo(modelo, "Alpha", "Design").tareas.map(t => t.id), ["1", "2"]);
});

test("tarea con una sola fecha (sin inicio o sin fin): se marca, no se dibuja como tarea de un día", () => {
    const m = construir(plan({ start: [null, D(2027, 4, 2), D(2027, 4, 5), D(2027, 10, 4), D(2027, 10, 18)],
        end: [D(2027, 3, 31), D(2027, 4, 2), null, D(2027, 10, 14), D(2027, 10, 21)] }));
    assert.ok(m.tareas[0].avisos.includes("unaFecha"));
    assert.ok(m.tareas[2].avisos.includes("unaFecha"));
    assert.ok(!m.tareas[1].avisos.includes("unaFecha"));      // hito con una fecha: normal
    assert.equal(m.cuentas.unaFecha, 2);
});

test("plan frente a real: desvío del fin en días, plan del grupo y tareas detrás del plan", () => {
    // Code (id 3) termina el 14-04 y estaba planificada para el 09-04: +5. Testing (id 4) termina antes de plan: −3.
    const m = construir(plan({
        planStart: [D(2027, 3, 22), D(2027, 4, 1), D(2027, 4, 3), D(2027, 10, 1), null],
        planEnd: [D(2027, 3, 31), null, D(2027, 4, 9), D(2027, 10, 17), null],
    }));
    const [wire, review, code, test4, test5] = m.tareas.slice().sort((a, b) => a.fila - b.fila);
    assert.equal(wire.desvio, 0);
    assert.equal(code.desvio, 5);
    assert.equal(test4.desvio, -3);
    assert.equal(test5.desvio, null);                        // sin plan: sin desvío, no cuenta como 0
    assert.equal(review.planFin, dia(2027, 4, 1));           // hito con una sola fecha de plan: la usa para las dos
    assert.equal(review.desvio, 1);
    const alpha = grupo(m, "Alpha");
    assert.equal(alpha.planInicio, dia(2027, 3, 22));
    assert.equal(alpha.planFin, dia(2027, 4, 9));
    assert.equal(alpha.desvio, 5);                           // fin real 14-04 frente a fin plan 09-04
    assert.equal(m.hayPlan, true);
    assert.equal(m.trasPlan, 1);                             // Code al 50 %; Review (+1) está hecho y no cuenta
    assert.deepEqual(m.rangoPlan, { inicio: dia(2027, 3, 22), fin: dia(2027, 10, 17) });
    assert.deepEqual(m.rango, { inicio: dia(2027, 3, 22), fin: dia(2027, 10, 21) });   // el real no se mezcla con el plan
});

test("sin campo de plan: hayPlan falso y ningún desvío", () => {
    const m = construir(plan());
    assert.equal(m.hayPlan, false);
    assert.equal(m.rangoPlan, null);
    assert.ok(m.tareas.every(t => t.desvio === null));
});

test("hecho frente a lo que el plan esperaba a la fecha de corte (ponderado por duración real)", () => {
    // Una tarea de 10 días planificada del 01-04 al 10-04, al 30 %: el 06-04 el plan esperaba el 50 %.
    const e: Entrada = { filas: 2, task: ["A", "B"], taskId: [1, 2], grupos: [["P", "P"]],
        start: [D(2027, 4, 1), D(2027, 4, 1)], end: [D(2027, 4, 10), D(2027, 4, 10)], progress: [0.3, 0.3],
        planStart: [D(2027, 4, 1), null], planEnd: [D(2027, 4, 10), null] };
    const m = construir(e);
    const r = avanceFrentePlan(grupo(m, "P"), dia(2027, 4, 6))!;
    assert.equal(Math.round(r.hecho * 100), 30);
    assert.equal(Math.round(r.esperado * 100), 50);          // B no tiene plan: fuera de la cuenta (no la diluye)
    assert.equal(avanceFrentePlan(m.tareas[1], dia(2027, 4, 6)), null);
    assert.equal(Math.round(avanceFrentePlan(grupo(m, "P"), dia(2027, 5, 1))!.esperado * 100), 100);
});

test("Work pondera el progreso del grupo y el avance frente al plan; sin Work, la duración", () => {
    // Dos tareas de 10 días al 100 % y al 0 %: por duración el grupo va al 50 %; con 30 h frente a 10 h, al 75 %.
    const base: Entrada = { filas: 2, task: ["A", "B"], taskId: [1, 2], grupos: [["P", "P"]],
        start: [D(2027, 4, 1), D(2027, 4, 1)], end: [D(2027, 4, 10), D(2027, 4, 10)], progress: [1, 0],
        planStart: [D(2027, 4, 1), D(2027, 4, 1)], planEnd: [D(2027, 4, 10), D(2027, 4, 10)] };
    const porDur = construir(base);
    assert.equal(porDur.ponderacion, "duration");
    assert.equal(Math.round(grupo(porDur, "P").progreso! * 100), 50);
    const porWork = construir({ ...base, work: [30, 10] });
    assert.equal(porWork.ponderacion, "work");
    assert.equal(Math.round(grupo(porWork, "P").progreso! * 100), 75);
    const av = avanceFrentePlan(grupo(porWork, "P"), dia(2027, 4, 6))!;
    assert.equal(av.peso, 40);                                // unidades del campo Work
    assert.equal(Math.round(av.hecho * av.peso), 30);
    assert.equal(Math.round(av.esperado * av.peso), 20);      // a mitad de plan: la mitad de 40 h
    // Una fila sin Work con el campo puesto: pesa 0 y se cuenta (no entra en silencio con su duración)
    const sinUno = construir({ ...base, work: [30, null] });
    assert.equal(sinUno.cuentas.sinEsfuerzo, 1);
    assert.equal(Math.round(grupo(sinUno, "P").progreso! * 100), 100);
});

test("retraso heredado y añadido por tarea: la cadena suma el desvío final sin contar dos veces", () => {
    // Specs +3 → RFQ +3 → Selection +7 → Filler +17 (como la línea de latas): añadido 3, 0, 4, 10.
    const fin = [D(2027, 1, 18), D(2027, 1, 30), D(2027, 2, 13), D(2027, 4, 4)];
    const plan = [D(2027, 1, 15), D(2027, 1, 27), D(2027, 2, 6), D(2027, 3, 18)];
    const m = construir({ filas: 4, task: ["Specs", "RFQ", "Selection", "Filler"], taskId: ["a", "b", "c", "d"],
        start: [D(2027, 1, 1), D(2027, 1, 19), D(2027, 1, 31), D(2027, 2, 14)], end: fin,
        planStart: [D(2027, 1, 1), D(2027, 1, 16), D(2027, 1, 28), D(2027, 2, 7)], planEnd: plan,
        predecessors: [null, "a", "b", "c"] });
    const t = (id: string) => m.tareas.find(x => x.id === id)!;
    assert.deepEqual(["a", "b", "c", "d"].map(id => t(id).desvio), [3, 3, 7, 17]);
    assert.deepEqual(["a", "b", "c", "d"].map(id => t(id).anadido), [3, 0, 4, 10]);
    assert.equal(["a", "b", "c", "d"].reduce((s, id) => s + t(id).anadido!, 0), 17);
    assert.equal(t("d").heredado, 7);
    // Sin Predecessors no se inventa: null
    const sin = construir({ filas: 1, task: ["X"], start: [D(2027, 1, 1)], end: [D(2027, 1, 5)], planStart: [D(2027, 1, 1)], planEnd: [D(2027, 1, 3)] });
    assert.equal(sin.tareas[0].anadido, null);
});

test("ruta crítica: holgura 0 en la cadena que fija el fin; las demás, su margen en días", () => {
    // A (1–10) y B (1–5) → C (11–20) → M (hito 21). D (1–3) suelta. Fin del proyecto: 21.
    const m = construir({ filas: 5, task: ["A", "B", "C", "M", "D"], taskId: ["a", "b", "c", "m", "d"],
        start: [D(2027, 3, 1), D(2027, 3, 1), D(2027, 3, 11), D(2027, 3, 21), D(2027, 3, 1)],
        end: [D(2027, 3, 10), D(2027, 3, 5), D(2027, 3, 20), D(2027, 3, 21), D(2027, 3, 3)],
        milestone: [null, null, null, "Yes", null], predecessors: [null, null, "a,b", "c", null] });
    const h = (id: string) => m.tareas.find(x => x.id === id)!.holgura;
    assert.equal(h("a"), 0);
    assert.equal(h("c"), 0);
    assert.equal(h("m"), 0);
    assert.equal(h("b"), 5);                                  // podía acabar el 10 sin retrasar C
    assert.equal(h("d"), 18);                                 // sin sucesoras: hasta el fin del proyecto
    // Un ciclo no cuelga el cálculo
    const ciclo = construir({ filas: 2, task: ["X", "Y"], taskId: ["x", "y"], start: [D(2027, 1, 1), D(2027, 1, 5)],
        end: [D(2027, 1, 4), D(2027, 1, 8)], predecessors: ["y", "x"] });
    assert.ok(ciclo.tareas.every(t => t.holgura !== null));
    // Sin Predecessors: null
    assert.equal(construir({ filas: 1, task: ["Z"], start: [D(2027, 1, 1)], end: [D(2027, 1, 2)] }).tareas[0].holgura, null);
});

test("predecesoras por nombre con espacios: «Floor reinforcement» es una, y las comas siguen separando", () => {
    const m = construir({ filas: 4, task: ["Floor reinforcement", "Drainage", "Wiring", "Ready"],
        start: [D(2027, 1, 1), D(2027, 1, 1), D(2027, 1, 11), D(2027, 1, 21)], end: [D(2027, 1, 10), D(2027, 1, 5), D(2027, 1, 20), D(2027, 1, 22)],
        predecessors: [null, null, "Floor reinforcement", "Wiring, Floor reinforcement; Drainage"] });
    assert.equal(m.predecesorasNoEncontradas, 0);
    assert.equal(m.enlaces.length, 4);
    // ID con espacios, e ID sin espacios separados por espacios
    const ids = construir({ filas: 3, task: ["A", "B", "C"], taskId: ["T 1", "T 2", "T 3"], start: [1, 2, 3].map(d => D(2027, 1, d)), end: [1, 2, 3].map(d => D(2027, 1, d)),
        predecessors: [null, "T 1", "T 1, T 2"] });
    assert.equal(ids.enlaces.length, 3);
    const sin = construir({ filas: 3, task: ["A", "B", "C"], taskId: ["T1", "T2", "T3"], start: [1, 2, 3].map(d => D(2027, 1, d)), end: [1, 2, 3].map(d => D(2027, 1, d)),
        predecessors: [null, null, "T1 T2"] });
    assert.equal(sin.enlaces.length, 2);
});

test("ruta crítica: cada proyecto tiene la suya; enlazados comparten fin; un solo nivel de Group es un proyecto", () => {
    const base = (predecessors: (string | null)[], grupos: string[][]): Entrada => ({ filas: 4, task: ["A1", "A2", "B1", "B2"], taskId: ["a1", "a2", "b1", "b2"], grupos,
        start: [D(2027, 3, 1), D(2027, 3, 6), D(2027, 3, 1), D(2027, 3, 11)], end: [D(2027, 3, 5), D(2027, 3, 10), D(2027, 3, 10), D(2027, 3, 30)], predecessors });
    const h = (e: Entrada) => construir(e).tareas.slice().sort((x, y) => x.fila - y.fila).map(t => t.holgura);
    const dos = [["Alpha", "Alpha", "Beta", "Beta"], ["F1", "F2", "F1", "F2"]];
    assert.deepEqual(h(base([null, "a1", null, "b1"], dos)), [0, 0, 0, 0]);                 // Alpha acaba el 10: su cadena también es crítica
    assert.deepEqual(h(base([null, "a1", null, "b1,a2"], dos)), [0, 0, 0, 0]);              // enlazados: A2 acaba el 10 y B2 empieza el 11
    assert.deepEqual(h(base([null, "a1", null, "b1"], [["F1", "F2", "F1", "F2"]])), [20, 20, 0, 0]);   // solo fases: un proyecto
});

test("cadena de 20.000 tareas y 200.000 filas con Predecessors: sin desbordar la pila", () => {
    const n = 20000, ini = Array.from({ length: n }, (_x, i) => Date.UTC(2027, 0, 1 + i));
    const ids = ini.map((_x, i) => "t" + i);
    const m = construir({ filas: n, task: ids, taskId: ids, start: ini, end: ini, predecessors: ids.map((_x, i) => i ? "t" + (i - 1) : null) });
    assert.ok(m.tareas.every(t => t.holgura === 0));
    const N = 200000, f = Array.from({ length: N }, () => Date.UTC(2027, 0, 1));
    const ids2 = f.map((_x, i) => "t" + i);
    assert.equal(construir({ filas: N, task: ids2, taskId: ids2, start: f, end: f, predecessors: f.map(() => null) }).tareas.length, N);
});
