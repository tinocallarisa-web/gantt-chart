import { test } from "node:test";
import * as assert from "node:assert/strict";
import { construirEscala, unidadAuto, rotulo, finesDeSemana, textoFecha, OpcionesEscala } from "../src/escala";
import { dia, componentes } from "../src/fechas";

const O: OpcionesEscala = { unidad: "auto", semanaDomingo: false, mesFiscal: 1, locale: "en-US" };
const ymd = (x: number) => { const c = componentes(x); return `${c.y}-${c.m}-${c.d}`; };

test("unidad automática según días y ancho", () => {
    assert.equal(unidadAuto(14, 800), "day");
    assert.equal(unidadAuto(90, 800), "week");
    assert.equal(unidadAuto(365, 800), "month");
    assert.equal(unidadAuto(365 * 3, 800), "quarter");
    assert.equal(unidadAuto(365 * 10, 800), "year");
    assert.equal(unidadAuto(365, 300), "quarter");          // más estrecho → unidad más gruesa
    assert.equal(unidadAuto(90, 800, 2.5), "month");        // texto más grande → unidad más gruesa (semana: 62 px < 75)
});

test("escala de un año a 900 px: meses abajo, años arriba, celdas contiguas", () => {
    const e = construirEscala(dia(2027, 1, 4), dia(2027, 12, 1), 900, O);
    assert.equal(e.unidad, "month");
    assert.equal(e.abajo[0].texto, "Dec");                    // margen: empieza en el mes anterior
    assert.equal(e.arriba.map(c => c.texto).join(","), "2026,2027");
    for (let i = 1; i < e.abajo.length; i++) assert.equal(e.abajo[i].inicio, e.abajo[i - 1].fin);
    assert.equal(e.abajo[0].inicio, e.desde);
    assert.equal(e.abajo[e.abajo.length - 1].fin, e.hasta);
    assert.ok(Math.abs(e.x(e.hasta) - 900) < 1e-9);
    assert.equal(e.x(e.desde), 0);
});

test("semanas ISO y US", () => {
    const e = construirEscala(dia(2027, 3, 22), dia(2027, 5, 10), 700, { ...O, unidad: "week" });
    assert.equal(ymd(e.abajo[1].inicio), "2027-3-22");       // lunes
    assert.equal(e.abajo[1].texto, "W12");
    const us = construirEscala(dia(2027, 3, 22), dia(2027, 5, 10), 700, { ...O, unidad: "week", semanaDomingo: true });
    assert.equal(componentes(us.abajo[1].inicio).d, 21);      // domingo 21-03
});

test("trimestres y años fiscales (julio)", () => {
    const o = { ...O, unidad: "quarter" as const, mesFiscal: 7 };
    const e = construirEscala(dia(2027, 7, 1), dia(2028, 6, 30), 800, o);
    const q = e.abajo.filter(c => c.inicio >= dia(2027, 7, 1) && c.inicio < dia(2028, 7, 1)).map(c => c.texto);
    assert.deepEqual(q, ["Q1", "Q2", "Q3", "Q4"]);
    assert.ok(e.arriba.some(c => c.texto === "FY28"));
    assert.equal(rotulo("year", dia(2027, 8, 1), { ...O, mesFiscal: 7 }, true).texto, "FY28");
});

test("días: fines de semana sombreados solo en día y semana", () => {
    const e = construirEscala(dia(2027, 3, 22), dia(2027, 4, 4), 900, { ...O, unidad: "day" });
    const fs = finesDeSemana(e).map(ymd);
    assert.ok(fs.includes("2027-3-27") && fs.includes("2027-3-28"));
    assert.ok(!fs.includes("2027-3-29"));
    assert.deepEqual(finesDeSemana(construirEscala(dia(2027, 1, 1), dia(2027, 12, 31), 900, O)), []);
});

test("nombres de mes en la cultura del informe y sin zona horaria", () => {
    process.env.TZ = "Pacific/Kiritimati";
    assert.equal(rotulo("month", dia(2027, 1, 1), { ...O, locale: "es-ES" }, false).texto.toLowerCase(), "ene");
    assert.equal(rotulo("month", dia(2027, 1, 1), { ...O, locale: "de-DE" }, true).texto, "Januar 2027");
    process.env.TZ = "America/New_York";
    assert.equal(textoFecha(dia(2027, 3, 28), "en-GB"), "28 Mar 2027");
    assert.equal(textoFecha(dia(2027, 3, 28), "es-ES", "short"), "28/03/27");
});

test("un solo día y rango invertido no rompen", () => {
    const e = construirEscala(dia(2027, 4, 2), dia(2027, 4, 2), 600, O);
    assert.equal(e.unidad, "day");
    assert.ok(e.hasta > e.desde && e.abajo.length > 0);
});
