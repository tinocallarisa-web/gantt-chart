/*
 * Modelo del Gantt: de las columnas que llegan de Power BI a tareas, árbol de grupos con resúmenes, enlaces y avisos.
 * Puro (sin DOM ni API de Power BI) para poder probarlo: el visual adapta el DataView a `Entrada` y llama a `construir`.
 *
 * Reglas comprobadas en Desktop/servicio (01-12-2026, utillaje/notas/gantt-prueba-diagnostico.md):
 *  - Power BI agrega Start y End con Min aunque sean fechas → los resúmenes de grupo se calculan aquí, desde las tareas.
 *  - Las filas llegan en cualquier orden → se ordena siempre aquí.
 *  - Sin Task ID, dos tareas homónimas del mismo grupo llegan fundidas y no se puede detectar: se avisa en la guía.
 * Nada se corrige en silencio: fin < inicio no se intercambia, % fuera de rango se marca, filas sin fecha se cuentan.
 */
import { Dia, aDia, duracion, minutosDelDia } from "./fechas";

export type Valor = unknown;

export interface Entrada {
    filas: number;
    task?: Valor[];
    taskId?: Valor[];
    grupos?: Valor[][];          // hasta 3 columnas, de fuera a dentro
    start?: Valor[];
    end?: Valor[];
    duration?: Valor[];
    progress?: Valor[];
    /** Esfuerzo (horas, persona-días…): si está, pondera el progreso de los grupos y el trabajo frente al plan. */
    work?: Valor[];
    milestone?: Valor[];
    predecessors?: Valor[];
    /** Plan aprobado (Baseline start / end): se compara con Start/End reales. */
    planStart?: Valor[];
    planEnd?: Valor[];
    /** highlights de Start (o de la primera medida con highlights); null = sin resaltado en el informe */
    resalte?: Valor[] | null;
    /** Orden de filas y grupos: fecha de inicio (por defecto), nombre u orden del modelo (orden de llegada). */
    orden?: "start" | "name" | "model";
}

export type CodigoAviso = "sinFechas" | "finAntesInicio" | "progresoFueraRango" | "progresoMezclado" | "conHora" | "duplicada" | "unaFecha";

export interface Tarea {
    fila: number;                // índice en el DataView (para la selección)
    clave: string;
    id: string | null;
    nombre: string;
    ruta: string[];
    inicio: Dia | null;
    fin: Dia | null;
    progreso: number | null;     // 0–1 ya normalizado; null si no hay campo o valor
    hito: boolean;
    predecesoras: string[];
    resaltada: boolean;
    avisos: CodigoAviso[];
    planInicio: Dia | null;
    planFin: Dia | null;
    /** Peso en los resúmenes: el esfuerzo si hay campo Work (0 si la fila no lo trae), si no la duración real. */
    peso: number;
    /** Días de retraso del fin frente al plan (+ tarde, − antes); null sin fin real o sin plan. */
    desvio: number | null;
    /** Con Predecessors: el mayor desvío de sus predecesoras (lo que hereda) y lo que añade ella (desvio − heredado).
     *  Sumando lo añadido a lo largo de una cadena sale el desvío final sin contar dos veces. null sin datos. */
    heredado: number | null;
    anadido: number | null;
    /** Ruta crítica (con Predecessors): días que la tarea puede retrasar su fin sin mover el fin del proyecto.
     *  0 (o menos, con enlaces incumplidos) = crítica. null sin dependencias o sin fechas. */
    holgura: number | null;
}

export interface Grupo {
    clave: string;
    nombre: string;
    nivel: number;               // 0 = primer campo de Group
    grupos: Grupo[];
    tareas: Tarea[];
    inicio: Dia | null;
    fin: Dia | null;
    progreso: number | null;     // ponderado por duración
    nTareas: number;             // tareas (sin hitos) en todo el subárbol
    soloHitos: boolean;
    resaltados: number;          // tareas resaltadas en el subárbol
    planInicio: Dia | null;
    planFin: Dia | null;
    desvio: number | null;       // fin del grupo frente al fin planificado del grupo
}

export interface Enlace {
    desde: Tarea;                // predecesora
    hasta: Tarea;                // sucesora
    incumplido: boolean;         // la sucesora empieza antes de que termine la predecesora (fin→inicio)
}

export interface Modelo {
    raiz: Grupo;                 // nivel -1, sin nombre
    tareas: Tarea[];
    enlaces: Enlace[];
    predecesorasNoEncontradas: number;
    escalaProgreso: "0-1" | "0-100" | "mixta" | null;
    hayResalte: boolean;
    conHora: boolean;            // alguna fecha trae hora ≠ 00:00 (se trunca al día, con aviso)
    rango: { inicio: Dia; fin: Dia } | null;
    /** Hay alguna fecha de plan. El rango del plan va aparte: sin Pro no debe ensanchar la escala. */
    hayPlan: boolean;
    /** Con qué se ponderan los resúmenes. */
    ponderacion: "work" | "duration";
    rangoPlan: { inicio: Dia; fin: Dia } | null;
    /** Tareas e hitos sin terminar cuyo fin va detrás del plan. */
    trasPlan: number;
    cuentas: { tareas: number; hitos: number; sinFechas: number; finAntesInicio: number; progresoFueraRango: number; progresoMezclado: number; duplicadas: number; unaFecha: number; sinEsfuerzo: number };
}

const SEP = "␟";

function texto(v: Valor): string {
    if (v === null || v === undefined) return "";
    if (v instanceof Date) return v.toISOString();
    return String(v);
}

function numero(v: Valor): number | null {
    if (v === null || v === undefined || v === "") return null;
    const n = typeof v === "number" ? v : Number(v);
    return isFinite(n) ? n : null;
}

/** Hito: cualquier valor salvo vacío, 0, false, "no", "false", "0", "n". */
export function esHito(v: Valor): boolean {
    if (v === null || v === undefined || v === false || v === 0) return false;
    const s = String(v).trim().toLowerCase();
    return !(s === "" || s === "0" || s === "false" || s === "no" || s === "n" || s === "falso");
}

/** "3, 5;7" / 3 / "T-12 T-13" → ["3","5","7"]. */
export function partirPredecesoras(v: Valor): string[] {
    if (v === null || v === undefined || v === "") return [];
    return String(v).split(/[,;\s]+/).map(s => s.trim()).filter(Boolean);
}

/** Predecesoras cuando las claves pueden llevar espacios: el texto entero, luego por comas y solo al final por espacios. */
export function resolverPredecesoras(v: Valor, existe: (x: string) => boolean): string[] {
    const entero = String(v ?? "").trim();
    if (!entero) return [];
    if (existe(entero)) return [entero];
    const out: string[] = [];
    for (const trozo of entero.split(/[,;]+/).map(x => x.trim()).filter(Boolean)) {
        const sueltos = trozo.split(/\s+/);
        if (!existe(trozo) && sueltos.length > 1 && sueltos.every(existe)) out.push(...sueltos);
        else out.push(trozo);
    }
    return out;
}

/**
 * Escala de la columna de progreso.
 *  - Ningún valor pasa de 1 → 0–1.
 *  - Alguno pasa de 1 y ninguno es una fracción entre 0 y 1 → 0–100 (toda la columna).
 *  - Alguno pasa de 1 Y hay fracciones entre 0 y 1 (0,4 junto a 55) → "mixta": cada valor en su escala (> 1 se lee
 *    sobre 100) y se avisa en la fila y en el pie. Comprobado en Desktop el 01-12: con la regla de columna, el 1
 *    (= 100 %) de una tarea acabada salía como 1 %.
 */
export function escalaDeProgreso(vals: Valor[] | undefined): "0-1" | "0-100" | "mixta" | null {
    if (!vals) return null;
    let alguno = false, mayor = false, fraccion = false;
    for (const v of vals) {
        const n = numero(v);
        if (n === null) continue;
        alguno = true;
        if (n > 1.0001) mayor = true;
        else if (n > 0 && n < 1) fraccion = true;
    }
    if (!alguno) return null;
    return mayor ? (fraccion ? "mixta" : "0-100") : "0-1";
}

function grupoVacio(clave: string, nombre: string, nivel: number): Grupo {
    return { clave, nombre, nivel, grupos: [], tareas: [], inicio: null, fin: null, progreso: null, nTareas: 0, soloHitos: false, resaltados: 0, planInicio: null, planFin: null, desvio: null };
}

function ordenarTareas(a: Tarea, b: Tarea): number {
    const ai = a.inicio ?? a.fin, bi = b.inicio ?? b.fin;
    if (ai !== bi) {
        if (ai === null) return 1;
        if (bi === null) return -1;
        return ai - bi;
    }
    const af = a.fin ?? Infinity, bf = b.fin ?? Infinity;
    if (af !== bf) return af - bf;
    return a.nombre.localeCompare(b.nombre) || a.fila - b.fila;
}

function ordenarGrupos(a: Grupo, b: Grupo): number {
    if (a.inicio !== b.inicio) {
        if (a.inicio === null) return 1;
        if (b.inicio === null) return -1;
        return a.inicio - b.inicio;
    }
    return a.nombre.localeCompare(b.nombre);
}

/** Resumen del subárbol: inicio más temprano, fin más tardío, progreso ponderado por duración. */
function resumir(g: Grupo): { peso: number; hecho: number; hitos: number } {
    let ini: Dia | null = null, fin: Dia | null = null;
    let peso = 0, hecho = 0, nTareas = 0, hitos = 0, resaltados = 0;
    const abarcar = (i: Dia | null, f: Dia | null) => {
        for (const x of [i, f]) {
            if (x === null) continue;
            if (ini === null || x < ini) ini = x;
            if (fin === null || x > fin) fin = x;
        }
    };
    let pIni: Dia | null = null, pFin: Dia | null = null;
    const abarcarPlan = (i: Dia | null, f: Dia | null) => {
        for (const x of [i, f]) {
            if (x === null) continue;
            if (pIni === null || x < pIni) pIni = x;
            if (pFin === null || x > pFin) pFin = x;
        }
    };
    for (const t of g.tareas) {
        abarcarPlan(t.planInicio, t.planFin);
        if (t.resaltada) resaltados++;
        if (t.hito) {
            hitos++;
            abarcar(t.inicio ?? t.fin, t.inicio ?? t.fin);
            continue;
        }
        nTareas++;
        const valida = t.inicio !== null && t.fin !== null && t.fin >= t.inicio;
        if (valida) abarcar(t.inicio, t.fin);
        else abarcar(t.inicio, t.fin);  // una fecha sola o fin<inicio: amplía el rango igualmente (se ve)
        if (valida && t.progreso !== null) {
            const d = t.peso;
            peso += d;
            hecho += d * Math.min(1, Math.max(0, t.progreso));
        }
    }
    for (const h of g.grupos) {
        const r = resumir(h);
        abarcar(h.inicio, h.fin);
        abarcarPlan(h.planInicio, h.planFin);
        peso += r.peso;
        hecho += r.hecho;
        nTareas += h.nTareas;
        hitos += r.hitos;
        resaltados += h.resaltados;
    }
    g.inicio = ini;
    g.fin = fin;
    g.nTareas = nTareas;
    g.resaltados = resaltados;
    g.soloHitos = nTareas === 0 && hitos > 0;
    g.progreso = peso > 0 ? hecho / peso : null;
    g.planInicio = pIni;
    g.planFin = pFin;
    g.desvio = fin !== null && pFin !== null ? (fin as number) - (pFin as number) : null;
    return { peso, hecho, hitos };
}

function primeraFila(g: Grupo): number {
    let m = Infinity;
    for (const t of g.tareas) m = Math.min(m, t.fila);
    for (const h of g.grupos) m = Math.min(m, primeraFila(h));
    return m;
}

function ordenarArbol(g: Grupo, orden: "start" | "name" | "model"): void {
    g.grupos.forEach(h => ordenarArbol(h, orden));
    if (orden === "name") {
        g.tareas.sort((a, b) => a.nombre.localeCompare(b.nombre) || ordenarTareas(a, b));
        g.grupos.sort((a, b) => a.nombre.localeCompare(b.nombre));
    } else if (orden === "model") {
        g.tareas.sort((a, b) => a.fila - b.fila);
        g.grupos.sort((a, b) => primeraFila(a) - primeraFila(b));
    } else {
        g.tareas.sort(ordenarTareas);
        g.grupos.sort(ordenarGrupos);
    }
}

export function construir(e: Entrada): Modelo {
    const escala = escalaDeProgreso(e.progress);
    const hayResalte = !!e.resalte;
    const grupos = (e.grupos ?? []).slice(0, 3);
    const raiz = grupoVacio("", "", -1);
    const indice = new Map<string, Grupo>();
    const tareas: Tarea[] = [];
    const cuentas = { tareas: 0, hitos: 0, sinFechas: 0, finAntesInicio: 0, progresoFueraRango: 0, progresoMezclado: 0, duplicadas: 0, unaFecha: 0, sinEsfuerzo: 0 };
    let conHora = false;
    const vistas = new Map<string, Tarea>();

    for (let i = 0; i < e.filas; i++) {
        const ruta = grupos.map(c => texto(c[i]));
        const nombre = texto(e.task?.[i]);
        const idv = e.taskId ? texto(e.taskId[i]) : "";
        const id = idv === "" ? null : idv;

        const sv = e.start?.[i], ev = e.end?.[i];
        let inicio = aDia(sv);
        let fin = aDia(ev);
        for (const v of [sv, ev]) {
            const m = minutosDelDia(v);
            if (m !== null && m !== 0) conHora = true;
        }
        if (fin === null && inicio !== null && e.duration) {
            const d = numero(e.duration[i]);
            if (d !== null && d >= 0) fin = inicio + Math.max(1, Math.round(d)) - 1;
        }
        const hito = e.milestone ? esHito(e.milestone[i]) : false;
        if (hito && inicio === null) inicio = fin;
        if (hito && fin === null) fin = inicio;

        const avisos: CodigoAviso[] = [];
        let progreso: number | null = null;
        if (e.progress) {
            const n = numero(e.progress[i]);
            if (n !== null) {
                const sobre100 = escala === "0-100" || (escala === "mixta" && n > 1.0001);
                progreso = sobre100 ? n / 100 : n;
                if (escala === "mixta" && sobre100) { avisos.push("progresoMezclado"); cuentas.progresoMezclado++; }
                if (progreso < 0 || progreso > 1.0001) { avisos.push("progresoFueraRango"); cuentas.progresoFueraRango++; }
            }
        }
        if (inicio === null && fin === null) { avisos.push("sinFechas"); cuentas.sinFechas++; }
        else if (!hito && (inicio === null || fin === null)) { avisos.push("unaFecha"); cuentas.unaFecha++; }
        else if (inicio !== null && fin !== null && fin < inicio) { avisos.push("finAntesInicio"); cuentas.finAntesInicio++; }

        // Plan: un hito con una sola fecha de plan la usa para las dos; una tarea con una sola no dibuja barra de plan,
        // pero su fin planificado sí sirve para el desvío.
        let planInicio = aDia(e.planStart?.[i]), planFin = aDia(e.planEnd?.[i]);
        if (hito && planInicio === null) planInicio = planFin;
        if (hito && planFin === null) planFin = planInicio;
        const desvio = fin !== null && planFin !== null ? fin - planFin : null;
        let peso = inicio !== null && fin !== null && fin >= inicio ? duracion(inicio, fin) : 0;
        if (e.work) {
            const w = numero(e.work[i]);
            peso = w !== null && w > 0 ? w : 0;
            if (!hito && (w === null || w < 0)) cuentas.sinEsfuerzo++;
        }

        const clave = id !== null ? `id${SEP}${id}` : `r${SEP}${ruta.join(SEP)}${SEP}${nombre}`;
        const t: Tarea = {
            fila: i, clave, id, nombre, ruta, inicio, fin, progreso, hito,
            predecesoras: e.predecessors ? partirPredecesoras(e.predecessors[i]) : [],
            resaltada: hayResalte && e.resalte![i] !== null && e.resalte![i] !== undefined,
            avisos, planInicio, planFin, desvio, peso, heredado: null, anadido: null, holgura: null,
        };
        const previa = vistas.get(clave);
        if (previa) {
            // misma clave dos veces (otra categoría las separa, o Task ID repetido): se ven las dos y se avisa
            t.clave = `${clave}${SEP}${i}`;
            if (!previa.avisos.includes("duplicada")) { previa.avisos.push("duplicada"); cuentas.duplicadas++; }
            t.avisos.push("duplicada");
            cuentas.duplicadas++;
        } else vistas.set(clave, t);
        if (hito) cuentas.hitos++; else cuentas.tareas++;
        tareas.push(t);

        let padre = raiz;
        for (let n = 0; n < ruta.length; n++) {
            const k = ruta.slice(0, n + 1).join(SEP);
            let g = indice.get(k);
            if (!g) {
                g = grupoVacio(k, ruta[n], n);
                indice.set(k, g);
                padre.grupos.push(g);
            }
            padre = g;
        }
        padre.tareas.push(t);
    }

    resumir(raiz);
    ordenarArbol(raiz, e.orden ?? "start");

    // enlaces fin→inicio: por Task ID; sin Task ID, por nombre si es único
    const porId = new Map<string, Tarea>();
    const porNombre = new Map<string, Tarea | null>();
    for (const t of tareas) {
        if (t.id !== null) porId.set(t.id, t);
        porNombre.set(t.nombre, porNombre.has(t.nombre) ? null : t);
    }
    const usarId = !!e.taskId;
    const buscar = (p: string): Tarea | undefined => usarId ? porId.get(p) : porNombre.get(p) ?? undefined;
    // «Floor reinforcement» es UNA predecesora: los espacios solo separan si ninguna clave los lleva.
    const conEspacios = tareas.some(t => /\s/.test((usarId ? t.id : t.nombre) ?? ""));
    const enlaces: Enlace[] = [];
    let noEncontradas = 0;
    for (const t of tareas) {
        if (conEspacios && e.predecessors && t.predecesoras.length) t.predecesoras = resolverPredecesoras(e.predecessors[t.fila], x => !!buscar(x));
        for (const p of t.predecesoras) {
            const desde = buscar(p);
            if (!desde || desde === t) { noEncontradas++; continue; }
            // fin→inicio: la sucesora puede empezar el día siguiente al fin (el mismo día si la predecesora es un hito)
            const limite = desde.fin === null ? null : desde.hito ? desde.fin : desde.fin + 1;
            const incumplido = t.inicio !== null && limite !== null && t.inicio < limite;
            enlaces.push({ desde, hasta: t, incumplido });
        }
    }

    // Retraso heredado y añadido (solo con Predecessors y plan). Una predecesora sin desvío conocido no aporta.
    if (e.predecessors) {
        const entrantes = new Map<Tarea, Tarea[]>();
        for (const l of enlaces) { const a = entrantes.get(l.hasta); if (a) a.push(l.desde); else entrantes.set(l.hasta, [l.desde]); }
        for (const t of tareas) {
            if (t.desvio === null) continue;
            let h: number | null = null;
            for (const p of entrantes.get(t) ?? []) if (p.desvio !== null) h = h === null ? p.desvio : Math.max(h, p.desvio);
            t.heredado = Math.max(0, h ?? 0);          // adelantos de la predecesora no restan
            t.anadido = t.desvio - t.heredado;
        }
    }
    if (e.predecessors) calcularHolguras(raiz, tareas, enlaces, grupos.length);
    let trasPlan = 0, hayPlan = false;
    for (const t of tareas) {
        if (t.planInicio !== null || t.planFin !== null) hayPlan = true;
        if (t.desvio !== null && t.desvio > 0 && !(t.progreso !== null && t.progreso >= 0.9999)) trasPlan++;
    }
    return {
        raiz, tareas, enlaces, predecesorasNoEncontradas: noEncontradas, escalaProgreso: escala, hayResalte, conHora,
        rango: raiz.inicio !== null && raiz.fin !== null ? { inicio: raiz.inicio, fin: raiz.fin } : null,
        hayPlan, trasPlan, ponderacion: e.work ? "work" : "duration",
        rangoPlan: raiz.planInicio !== null && raiz.planFin !== null ? { inicio: raiz.planInicio, fin: raiz.planFin } : null,
        cuentas,
    };
}

/** Vencidas a una fecha de corte: fin < corte y progreso < 100 % (los hitos, si su fecha pasó sin completarse). */
export function vencidas(m: Modelo, corte: Dia): Tarea[] {
    return m.tareas.filter(t => t.fin !== null && t.fin < corte && (t.progreso === null ? false : t.progreso < 0.9999)
        && !t.avisos.includes("finAntesInicio"));
}

/**
 * Trabajo hecho frente al que el plan esperaba hecho en la fecha de corte, en el subárbol de un grupo (o una tarea).
 * Mismo peso que el progreso del grupo (esfuerzo o duración real) y solo tareas con plan y con progreso, para comparar lo mismo.
 * El plan se supone lineal dentro de cada tarea: a mitad de su plan, la mitad. null si no hay nada comparable.
 */
export function avanceFrentePlan(x: Grupo | Tarea, corte: Dia): { hecho: number; esperado: number; peso: number } | null {
    let peso = 0, hecho = 0, esperado = 0;
    const sumar = (t: Tarea) => {
        if (t.hito || t.inicio === null || t.fin === null || t.fin < t.inicio || t.progreso === null) return;
        if (t.planInicio === null || t.planFin === null || t.planFin < t.planInicio) return;
        const d = t.peso;
        const f = Math.min(1, Math.max(0, (corte - t.planInicio) / duracion(t.planInicio, t.planFin)));
        peso += d;
        hecho += d * Math.min(1, Math.max(0, t.progreso));
        esperado += d * f;
    };
    const walk = (g: Grupo) => { g.tareas.forEach(sumar); g.grupos.forEach(walk); };
    if ("grupos" in x) walk(x); else sumar(x);
    return peso > 0 ? { hecho: hecho / peso, esperado: esperado / peso, peso } : null;
}

/**
 * Ruta crítica sobre las fechas reales (previsión), enlaces fin→inicio:
 *  - fin más tardío de una tarea = el que no retrasa a ninguna sucesora (inicio más tardío de la sucesora − 1 día, o el
 *    mismo día si la tarea es un hito); sin sucesoras, el fin del proyecto;
 *  - inicio más tardío = fin más tardío − duración + 1 (un hito: el mismo día);
 *  - holgura = fin más tardío − fin real. 0 = crítica.
 * Proyecto: con dos o más campos en Group, cada valor del primero, salvo que haya enlaces entre ellos (entonces comparten
 * fin). Con un solo campo (fases) o ninguno, todo lo que se ve es un proyecto.
 * Iterativo (orden topológico inverso): una cadena de miles de tareas desbordaba la pila. En un ciclo, las tareas que
 * quedan se calculan sin contar las sucesoras pendientes.
 */
function calcularHolguras(raiz: Grupo, tareas: Tarea[], enlaces: Enlace[], niveles: number): void {
    const valida = (t: Tarea) => t.inicio !== null && t.fin !== null && t.fin >= t.inicio;
    const con = tareas.filter(valida);
    if (!con.length) return;

    const proyecto = new Map<Tarea, number>();
    if (niveles >= 2) raiz.grupos.forEach((g, i) => {
        const pila = [g];
        while (pila.length) { const x = pila.pop() as Grupo; x.tareas.forEach(t => proyecto.set(t, i)); pila.push(...x.grupos); }
    });
    const padre = raiz.grupos.map((_g, i) => i);
    const rep = (i: number): number => { while (padre[i] !== i) { padre[i] = padre[padre[i]]; i = padre[i]; } return i; };
    const sucesoras = new Map<Tarea, Tarea[]>(), antecesoras = new Map<Tarea, Tarea[]>(), pendientes = new Map<Tarea, number>();
    const anotar = (m: Map<Tarea, Tarea[]>, k: Tarea, v: Tarea) => { const a = m.get(k); if (a) a.push(v); else m.set(k, [v]); };
    for (const l of enlaces) {
        if (!valida(l.desde) || !valida(l.hasta)) continue;
        const a = proyecto.get(l.desde), b = proyecto.get(l.hasta);
        if (a !== undefined && b !== undefined) padre[rep(a)] = rep(b);
        anotar(sucesoras, l.desde, l.hasta);
        anotar(antecesoras, l.hasta, l.desde);
        pendientes.set(l.desde, (pendientes.get(l.desde) ?? 0) + 1);
    }
    const clave = (t: Tarea): number => { const i = proyecto.get(t); return i === undefined ? -1 : rep(i); };
    const finDe = new Map<number, number>();
    for (const t of con) { const k = clave(t); finDe.set(k, Math.max(finDe.get(k) ?? -Infinity, t.fin as number)); }

    const tardio = new Map<Tarea, number>();
    const cerrar = (t: Tarea) => {
        let lf = finDe.get(clave(t)) as number;
        for (const x of sucesoras.get(t) ?? []) {
            const fx = tardio.get(x);
            if (fx === undefined) continue;
            const inicioX = x.hito ? fx : fx - duracion(x.inicio as Dia, x.fin as Dia) + 1;
            lf = Math.min(lf, inicioX - (t.hito ? 0 : 1));
        }
        tardio.set(t, lf);
        t.holgura = lf - (t.fin as number);
    };
    const cola = con.filter(t => !pendientes.get(t));
    for (let i = 0; i < cola.length; i++) {
        cerrar(cola[i]);
        for (const a of antecesoras.get(cola[i]) ?? []) {
            const n = (pendientes.get(a) as number) - 1;
            pendientes.set(a, n);
            if (n === 0) cola.push(a);
        }
    }
    for (const t of con) if (!tardio.has(t)) cerrar(t);
}
