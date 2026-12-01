/*
 * Pruebas de src/fechas.ts en cuatro zonas horarias (se cambian dentro del proceso con process.env.TZ).
 * Ejecutar: npm run test:fechas
 * Entrada simulada como la manda Power BI (comprobado el 01-12-2026): la medianoche LOCAL del lector en ISO UTC.
 */
import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as F from "../src/fechas";

const ZONAS = ["Europe/Madrid", "America/New_York", "Australia/Sydney", "America/Santiago", "Asia/Kolkata", "Pacific/Kiritimati"];

/** Lo que mandaría el host para una columna Fecha en la zona actual. */
function comoHost(y: number, m: number, d: number, h = 0, min = 0): string {
    return new Date(y, m - 1, d, h, min).toISOString();
}

function ymd(x: F.Dia | null): string {
    if (x === null) return "null";
    const c = F.componentes(x);
    return `${c.y}-${String(c.m).padStart(2, "0")}-${String(c.d).padStart(2, "0")}`;
}

// Días alrededor de los cambios de hora de 2027 en las zonas probadas
const DIAS_RAROS: [number, number, number][] = [
    [2027, 1, 1], [2026, 12, 31],
    [2027, 3, 13], [2027, 3, 14], [2027, 3, 15],    // EE. UU. adelanta el 14-03
    [2027, 3, 27], [2027, 3, 28], [2027, 3, 29],    // UE adelanta el 28-03
    [2027, 4, 3], [2027, 4, 4], [2027, 4, 5],       // Sídney y Santiago atrasan el 04-04
    [2027, 9, 4], [2027, 9, 5], [2027, 9, 6],       // Santiago adelanta (a medianoche)
    [2027, 10, 2], [2027, 10, 3], [2027, 10, 4],    // Sídney adelanta el 03-10
    [2027, 10, 30], [2027, 10, 31], [2027, 11, 1],  // UE atrasa el 31-10
    [2027, 11, 6], [2027, 11, 7], [2027, 11, 8],    // EE. UU. atrasa el 07-11
    [2028, 2, 29], [2027, 12, 31],
];

for (const zona of ZONAS) {
    test(`[${zona}] medianoche local del host → mismo día`, () => {
        process.env.TZ = zona;
        for (const [y, m, d] of DIAS_RAROS) {
            const iso = comoHost(y, m, d);
            assert.equal(ymd(F.aDia(iso)), ymd(F.dia(y, m, d)), `${iso} en ${zona}`);
            assert.equal(ymd(F.aDia(new Date(y, m - 1, d))), ymd(F.dia(y, m, d)), `Date ${y}-${m}-${d}`);
        }
    });

    test(`[${zona}] fecha con hora → día y minutos locales`, () => {
        process.env.TZ = zona;
        for (const [y, m, d] of DIAS_RAROS) {
            const iso = comoHost(y, m, d, 9, 30);
            assert.equal(ymd(F.aDia(iso)), ymd(F.dia(y, m, d)));
            assert.equal(F.minutosDelDia(iso), 9 * 60 + 30);
            const tarde = comoHost(y, m, d, 23, 45);
            assert.equal(ymd(F.aDia(tarde)), ymd(F.dia(y, m, d)), `23:45 no cambia de día (${zona})`);
        }
    });

    test(`[${zona}] duraciones exactas cruzando el cambio de hora`, () => {
        process.env.TZ = zona;
        const a = F.aDia(comoHost(2027, 3, 22))!, b = F.aDia(comoHost(2027, 3, 31))!;
        assert.equal(F.duracion(a, b), 10);
        const c = F.aDia(comoHost(2027, 10, 25))!, e = F.aDia(comoHost(2027, 11, 3))!;
        assert.equal(F.duracion(c, e), 10);
        const s1 = F.aDia(comoHost(2027, 9, 1))!, s2 = F.aDia(comoHost(2027, 9, 30))!;
        assert.equal(F.duracion(s1, s2), 30);
    });

    test(`[${zona}] texto yyyy-mm-dd no pasa por UTC`, () => {
        process.env.TZ = zona;
        assert.equal(ymd(F.aDia("2027-03-28")), "2027-03-28");
        assert.equal(ymd(F.aDia("2027-10-31")), "2027-10-31");
    });
}

test("valores reales capturados en Desktop (Madrid)", () => {
    process.env.TZ = "Europe/Madrid";
    assert.equal(ymd(F.aDia("2026-12-31T23:00:00.000Z")), "2027-01-01");
    assert.equal(ymd(F.aDia("2027-06-14T22:00:00.000Z")), "2027-06-15");
    assert.equal(ymd(F.aDia("2027-03-22T08:30:00.000Z")), "2027-03-22");
    assert.equal(F.minutosDelDia("2027-03-22T08:30:00.000Z"), 9 * 60 + 30);
    assert.equal(F.minutosDelDia("2027-10-04T07:30:00.000Z"), 9 * 60 + 30);
});

test("lo que no es fecha → null", () => {
    for (const v of [null, undefined, "", "Sin fechas", "31/12/2027", "2027-02-30", true, NaN, Infinity, {}]) {
        assert.equal(F.aDia(v), null, String(v));
    }
});

test("fin inclusivo", () => {
    assert.equal(F.duracion(F.dia(2026, 11, 30), F.dia(2026, 12, 4)), 5);
    assert.equal(F.duracion(F.dia(2027, 4, 2), F.dia(2027, 4, 2)), 1);
    assert.equal(F.duracion(F.dia(2027, 1, 1), F.dia(2027, 12, 31)), 365);
    assert.equal(F.duracion(F.dia(2028, 1, 1), F.dia(2028, 12, 31)), 366);
});

test("semana ISO y fin de semana", () => {
    assert.equal(F.diaSemanaISO(F.dia(2026, 12, 1)), 2);            // martes
    assert.equal(F.diaSemanaISO(F.dia(1970, 1, 1)), 4);             // jueves
    assert.deepEqual(F.semanaISO(F.dia(2027, 1, 1)), { anio: 2026, semana: 53 });
    assert.deepEqual(F.semanaISO(F.dia(2027, 1, 4)), { anio: 2027, semana: 1 });
    assert.deepEqual(F.semanaISO(F.dia(2024, 12, 30)), { anio: 2025, semana: 1 });
    assert.ok(F.esFinDeSemana(F.dia(2027, 3, 28)));                 // domingo
    assert.ok(!F.esFinDeSemana(F.dia(2027, 3, 29)));
    assert.equal(ymd(F.inicioSemana(F.dia(2027, 3, 28))), "2027-03-22");
    assert.equal(ymd(F.inicioSemana(F.dia(2027, 3, 28), true)), "2027-03-28");
    assert.equal(ymd(F.inicioSemana(F.dia(2027, 3, 31), true)), "2027-03-28");
});

test("meses, trimestres y año fiscal", () => {
    assert.equal(ymd(F.inicioMes(F.dia(2027, 3, 31))), "2027-03-01");
    assert.equal(ymd(F.sumarMeses(F.dia(2027, 11, 15), 3)), "2028-02-01");
    assert.equal(ymd(F.sumarMeses(F.dia(2027, 1, 31), -1)), "2026-12-01");
    assert.equal(ymd(F.inicioTrimestre(F.dia(2027, 5, 20))), "2027-04-01");
    assert.equal(ymd(F.inicioTrimestre(F.dia(2027, 5, 20), 7)), "2027-04-01");   // FY jul: T4 = abr–jun
    assert.equal(ymd(F.inicioTrimestre(F.dia(2027, 8, 20), 7)), "2027-07-01");
    assert.equal(ymd(F.inicioTrimestre(F.dia(2027, 3, 1), 2)), "2027-02-01");    // FY feb: feb–abr
    assert.equal(F.trimestre(F.dia(2027, 8, 20), 7), 1);
    assert.equal(F.trimestre(F.dia(2027, 6, 30), 7), 4);
    assert.equal(ymd(F.inicioAnio(F.dia(2027, 3, 1), 7)), "2026-07-01");
    assert.equal(F.anioFiscal(F.dia(2027, 8, 1), 7), 2028);
    assert.equal(F.anioFiscal(F.dia(2027, 8, 1), 1), 2027);
});

test("serie de Excel (solo para avisos)", () => {
    assert.equal(ymd(F.deSerieExcel(46722)), "2027-12-01");   // Go-live del dataset de diagnóstico
    assert.equal(ymd(F.deSerieExcel(46388)), "2027-01-01");
    assert.equal(F.deSerieExcel(0), null);
});

test("hoy = día local del lector", () => {
    process.env.TZ = "Australia/Sydney";
    // 01-12-2026 20:00 UTC = 02-12 07:00 en Sídney
    assert.equal(ymd(F.hoy(new Date(Date.UTC(2026, 11, 1, 20)))), "2026-12-02");
    process.env.TZ = "America/New_York";
    assert.equal(ymd(F.hoy(new Date(Date.UTC(2026, 11, 2, 3)))), "2026-12-01");
});
