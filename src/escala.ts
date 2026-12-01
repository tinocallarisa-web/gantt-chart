/*
 * Escala de tiempo del Gantt: de un rango de días y un ancho en px a la unidad visible y las dos bandas de la cabecera.
 * Pura (sin DOM) para probarla. Las fechas son días naturales (fechas.ts); los nombres de mes se piden a Intl en UTC
 * sobre el día civil, así que no dependen de la zona horaria del lector.
 */
import {
    Dia, componentes, dia, diaSemanaISO, inicioAnio, inicioMes, inicioSemana, inicioTrimestre, semanaISO, sumarMeses,
    anioFiscal, trimestre,
} from "./fechas";

export type Unidad = "day" | "week" | "month" | "quarter" | "year";
export const UNIDADES: Unidad[] = ["day", "week", "month", "quarter", "year"];

export interface OpcionesEscala {
    unidad: Unidad | "auto";
    semanaDomingo: boolean;       // semana US (domingo) en vez de ISO (lunes)
    mesFiscal: number;            // 1–12; 1 = año natural
    locale: string;
}

export interface Celda { inicio: Dia; fin: Dia; texto: string; textoCorto: string; }   // fin exclusivo

export interface Escala {
    unidad: Unidad;
    desde: Dia;                   // primer día dibujado (inclusive)
    hasta: Dia;                   // último día dibujado + 1 (exclusivo)
    pxDia: number;
    x: (d: Dia) => number;        // borde izquierdo del día
    arriba: Celda[];              // banda superior (unidad mayor)
    abajo: Celda[];               // banda inferior (la unidad)
}

/** Ancho mínimo legible de una celda de la banda inferior, en px, por unidad (con texto de 9 pt). */
export const MIN_CELDA: Record<Unidad, number> = { day: 18, week: 30, month: 34, quarter: 30, year: 36 };
const DIAS_UNIDAD: Record<Unidad, number> = { day: 1, week: 7, month: 30.44, quarter: 91.3, year: 365.25 };

/** Unidad automática: la más fina cuyas celdas caben con el ancho disponible. */
export function unidadAuto(dias: number, ancho: number, factorTexto = 1): Unidad {
    const pxDia = ancho / Math.max(1, dias);
    for (const u of UNIDADES) {
        if (pxDia * DIAS_UNIDAD[u] >= MIN_CELDA[u] * factorTexto) return u;
    }
    return "year";
}

function inicioDe(u: Unidad, x: Dia, o: OpcionesEscala): Dia {
    switch (u) {
        case "day": return x;
        case "week": return inicioSemana(x, o.semanaDomingo);
        case "month": return inicioMes(x);
        case "quarter": return inicioTrimestre(x, o.mesFiscal);
        case "year": return inicioAnio(x, o.mesFiscal);
    }
}

function siguiente(u: Unidad, x: Dia): Dia {
    switch (u) {
        case "day": return x + 1;
        case "week": return x + 7;
        case "month": return sumarMeses(x, 1);
        case "quarter": return sumarMeses(x, 3);
        case "year": return sumarMeses(x, 12);
    }
}

function superior(u: Unidad): Unidad | null {
    return u === "day" ? "month" : u === "week" ? "month" : u === "month" ? "year" : u === "quarter" ? "year" : null;
}

const cacheMes = new Map<string, string[]>();
function nombresMes(locale: string, largo: "short" | "long"): string[] {
    const k = locale + largo;
    let r = cacheMes.get(k);
    if (!r) {
        r = [];
        let f: Intl.DateTimeFormat;
        try { f = new Intl.DateTimeFormat(locale || "en-US", { month: largo, timeZone: "UTC" }); }
        catch { f = new Intl.DateTimeFormat("en-US", { month: largo, timeZone: "UTC" }); }
        for (let m = 0; m < 12; m++) r.push(f.format(new Date(Date.UTC(2027, m, 15))).replace(/\.$/, ""));
        cacheMes.set(k, r);
    }
    return r;
}

/** Texto de una celda: largo y corto (para cuando no cabe). */
export function rotulo(u: Unidad, x: Dia, o: OpcionesEscala, enBandaSuperior: boolean): { texto: string; corto: string } {
    const c = componentes(x);
    const fy = (n: number) => (o.mesFiscal === 1 ? String(n) : "FY" + String(n).slice(-2));
    switch (u) {
        case "day": return { texto: String(c.d), corto: String(c.d) };
        case "week": {
            if (o.semanaDomingo) return { texto: String(c.d), corto: String(c.d) };   // semana US: el día del domingo
            const s = semanaISO(x);
            return { texto: "W" + s.semana, corto: String(s.semana) };
        }
        case "month": {
            const largo = nombresMes(o.locale, "long")[c.m - 1], corto = nombresMes(o.locale, "short")[c.m - 1];
            if (enBandaSuperior) return { texto: `${largo} ${c.y}`, corto: `${corto} ${String(c.y).slice(-2)}` };
            return { texto: corto, corto: corto.charAt(0).toUpperCase() };
        }
        case "quarter": {
            const q = trimestre(x, o.mesFiscal);
            return { texto: "Q" + q, corto: "Q" + q };
        }
        case "year": {
            const a = o.mesFiscal === 1 ? c.y : anioFiscal(x, o.mesFiscal);
            return { texto: fy(a), corto: o.mesFiscal === 1 ? "'" + String(a).slice(-2) : fy(a) };
        }
    }
}

function celdas(u: Unidad, desde: Dia, hasta: Dia, o: OpcionesEscala, sup: boolean): Celda[] {
    const out: Celda[] = [];
    let x = inicioDe(u, desde, o);
    let guard = 0;
    while (x < hasta && guard++ < 5000) {
        const n = siguiente(u, x);
        const r = rotulo(u, x, o, sup);
        out.push({ inicio: Math.max(x, desde), fin: Math.min(n, hasta), texto: r.texto, textoCorto: r.corto });
        x = n;
    }
    return out;
}

/**
 * Construye la escala. El rango se amplía a unidades completas de la banda inferior y se deja un margen de media
 * unidad a cada lado para que la primera y la última barra no toquen el borde.
 */
export function construirEscala(inicio: Dia, fin: Dia, ancho: number, o: OpcionesEscala, factorTexto = 1): Escala {
    const dias = Math.max(1, fin - inicio + 1);
    const u = o.unidad === "auto" ? unidadAuto(dias * 1.08, ancho, factorTexto) : o.unidad;
    const margen = u === "day" ? 1 : Math.ceil(DIAS_UNIDAD[u] / 4);
    let desde = inicioDe(u, inicio - margen, o);
    let hasta = siguiente(u, inicioDe(u, fin + margen, o));
    if (hasta <= desde) hasta = desde + 1;
    const pxDia = ancho / (hasta - desde);
    const x = (d: Dia) => (d - desde) * pxDia;
    const su = superior(u);
    return {
        unidad: u, desde, hasta, pxDia, x,
        arriba: su ? celdas(su, desde, hasta, o, true) : [],
        abajo: celdas(u, desde, hasta, o, false),
    };
}

/** Días de fin de semana visibles (solo tiene sentido en día y semana). */
export function finesDeSemana(e: Escala): Dia[] {
    if (e.unidad !== "day" && e.unidad !== "week") return [];
    const out: Dia[] = [];
    for (let d = e.desde; d < e.hasta; d++) if (diaSemanaISO(d) >= 6) out.push(d);
    return out;
}

/** Texto de una fecha para la rejilla y el tooltip: formato corto de la cultura del informe, sin zona horaria. */
export function textoFecha(x: Dia, locale: string, estilo: "short" | "medium" = "medium"): string {
    const c = componentes(x);
    const t = new Date(Date.UTC(c.y, c.m - 1, c.d));
    try {
        return new Intl.DateTimeFormat(locale || "en-US", estilo === "short"
            ? { day: "2-digit", month: "2-digit", year: "2-digit", timeZone: "UTC" }
            : { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(t);
    } catch {
        return `${c.y}-${String(c.m).padStart(2, "0")}-${String(c.d).padStart(2, "0")}`;
    }
}

export { dia };
