/*
 * Fechas del Gantt: un solo tipo, el DÍA NATURAL (año-mes-día), como número entero de días.
 *
 * Cómo llegan de verdad (diagnóstico en Desktop y servicio, 01-12-2026, utillaje/notas/gantt-prueba-diagnostico.md):
 *   - columna Fecha → texto ISO en UTC de la medianoche LOCAL: 01-01-2027 en UTC+1 llega "2026-12-31T23:00:00.000Z";
 *   - columna Fecha y hora → mismo formato con la hora convertida: 09:30 en UTC+1 llega "…T08:30:00.000Z";
 *   - el host aplica el horario de verano de cada fecha (no el de hoy).
 * Por eso se lee con los componentes LOCALES después de new Date(iso), nunca con getUTC* (daría el día anterior al
 * este de Greenwich). Toda la aritmética es en días enteros: nunca se restan objetos Date (un día de cambio de hora
 * dura 23 o 25 horas).
 */

/** Día natural: días desde 1970-01-01 del calendario civil, sin zona horaria. */
export type Dia = number;

const MS_DIA = 86400000;

export interface Componentes { y: number; m: number; d: number; }  // m: 1–12

/** Día a partir de año, mes (1–12) y día. Acepta desbordes (32 de enero = 1 de febrero). */
export function dia(y: number, m: number, d: number): Dia {
    return Math.round(Date.UTC(y, m - 1, d) / MS_DIA);
}

export function componentes(x: Dia): Componentes {
    const t = new Date(x * MS_DIA);
    return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate() };
}

/** Día local de un instante (Date o milisegundos). */
function diaLocal(t: Date): Dia | null {
    if (isNaN(t.getTime())) return null;
    return dia(t.getFullYear(), t.getMonth() + 1, t.getDate());
}

const RE_SOLO_FECHA = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Convierte lo que llega de Power BI en día natural, o null si no es una fecha.
 *  - Date → día local.
 *  - Texto "yyyy-mm-dd" sin hora → ese día tal cual (no pasa por UTC).
 *  - Texto ISO con hora/zona ("…T23:00:00.000Z") → instante → día local.
 *  - Número → milisegundos desde 1970 (instante) → día local.
 * Lo demás (texto libre, booleanos) → null: el visual lo cuenta como "sin fecha", nunca lo adivina.
 */
export function aDia(v: unknown): Dia | null {
    if (v === null || v === undefined || v === "") return null;
    if (v instanceof Date) return diaLocal(v);
    if (typeof v === "number") return isFinite(v) ? diaLocal(new Date(v)) : null;
    if (typeof v === "string") {
        const s = v.trim();
        const m = RE_SOLO_FECHA.exec(s);
        if (m) {
            const y = +m[1], mo = +m[2], d = +m[3];
            const x = dia(y, mo, d);
            const c = componentes(x);
            return c.y === y && c.m === mo && c.d === d ? x : null;  // 2027-02-30 no existe
        }
        if (!/^\d{4}-\d{2}-\d{2}T/.test(s)) return null;
        return diaLocal(new Date(s));
    }
    return null;
}

/** Minutos desde la medianoche local del instante (para fechas con hora); null si no hay instante. */
export function minutosDelDia(v: unknown): number | null {
    let t: Date | null = null;
    if (v instanceof Date) t = v;
    else if (typeof v === "number" && isFinite(v)) t = new Date(v);
    else if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v.trim())) t = new Date(v.trim());
    if (!t || isNaN(t.getTime())) return null;
    return t.getHours() * 60 + t.getMinutes();
}

/** Número de serie de Excel (1900, con el falso 29-02-1900) → día. Solo para avisos: el visual no dibuja con ellos. */
export function deSerieExcel(n: number): Dia | null {
    if (!isFinite(n) || n < 1) return null;
    const entero = Math.floor(n);
    return dia(1899, 12, 30) + entero;  // válido desde el 01-03-1900
}

/** Duración con fin inclusivo: del 30-11 al 04-12 son 5 días; inicio = fin es 1 día. */
export function duracion(inicio: Dia, fin: Dia): number {
    return fin - inicio + 1;
}

export function sumarDias(x: Dia, n: number): Dia {
    return x + n;
}

/** Día de la semana ISO: lunes 1 … domingo 7. */
export function diaSemanaISO(x: Dia): number {
    // 1970-01-01 fue jueves (4)
    return ((((x + 3) % 7) + 7) % 7) + 1;
}

export function esFinDeSemana(x: Dia): boolean {
    return diaSemanaISO(x) >= 6;
}

/** Semana ISO 8601 (la semana 1 contiene el primer jueves del año) y su año. */
export function semanaISO(x: Dia): { anio: number; semana: number } {
    const jueves = x + (4 - diaSemanaISO(x));
    const anio = componentes(jueves).y;
    const semana = Math.floor((jueves - dia(anio, 1, 1)) / 7) + 1;
    return { anio, semana };
}

/** Lunes (ISO) o domingo (US) de la semana del día. */
export function inicioSemana(x: Dia, empiezaDomingo = false): Dia {
    if (empiezaDomingo) return x - (diaSemanaISO(x) % 7);
    return x - (diaSemanaISO(x) - 1);
}

export function inicioMes(x: Dia): Dia {
    const c = componentes(x);
    return dia(c.y, c.m, 1);
}

/** Suma meses al primer día del mes del día dado. */
export function sumarMeses(x: Dia, n: number): Dia {
    const c = componentes(x);
    return dia(c.y, c.m + n, 1);
}

/** Primer día del trimestre (fiscal si mesInicioAnio ≠ 1). */
export function inicioTrimestre(x: Dia, mesInicioAnio = 1): Dia {
    const c = componentes(x);
    const desde = ((c.m - mesInicioAnio) % 12 + 12) % 12;
    return dia(c.y, c.m - (desde % 3), 1);
}

/** Primer día del año (fiscal si mesInicioAnio ≠ 1). */
export function inicioAnio(x: Dia, mesInicioAnio = 1): Dia {
    const c = componentes(x);
    const y = c.m >= mesInicioAnio ? c.y : c.y - 1;
    return dia(y, mesInicioAnio, 1);
}

/** Año fiscal al que pertenece el día, nombrado por el año en que TERMINA (FY2028 = jul-2027…jun-2028). */
export function anioFiscal(x: Dia, mesInicioAnio = 1): number {
    const inicio = componentes(inicioAnio(x, mesInicioAnio)).y;
    return mesInicioAnio === 1 ? inicio : inicio + 1;
}

/** Trimestre 1–4 (fiscal si mesInicioAnio ≠ 1). */
export function trimestre(x: Dia, mesInicioAnio = 1): number {
    const c = componentes(x);
    return Math.floor(((c.m - mesInicioAnio + 12) % 12) / 3) + 1;
}

/** Hoy, como día local del lector. */
export function hoy(ahora: Date = new Date()): Dia {
    return diaLocal(ahora) as Dia;
}
