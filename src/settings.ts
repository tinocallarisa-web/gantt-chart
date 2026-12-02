/*
 * Ajustes del Gantt: valores por defecto, estilos de la colección y lectura de dataView.metadata.objects.
 * Norma de cartera (27-11-2026): tamaños en pt en el panel (TEXT_DEFAULTS), fuente propia en cada texto, y al pintar
 * px = max(mínimo de accesibilidad, ptToPx(pt) × escala), con escala 0,6–1 según el tamaño del visual.
 */
import powerbi from "powerbi-visuals-api";
import { TEXT_DEFAULTS, ptToPx } from "./comun/tipografia";

export interface Settings {
    template: string; guide: boolean;
    fitToFrame: boolean; startCollapsed: string; density: string; rowLines: boolean; drill: boolean; sort: "start" | "name" | "model";
    unit: string; weekStart: string; fiscalMonth: number; weekends: boolean; gridlines: boolean;
    tlFont: string; tlSize: number; tlColor: string; tlBold: boolean;
    gridShow: boolean; gridWidth: number; showStart: boolean; showEnd: boolean; showProgress: boolean; showDuration: boolean;
    gridFont: string; gridSize: number; gridColor: string; gridHeaderBold: boolean;
    barFill: string; barHeight: number; labelPos: string; labelContent: string; barFont: string; barSize: number; barLabelColor: string; barBold: boolean;
    groupFill: string; groupBold: boolean; groupCount: boolean;
    msShape: string; msFill: string; msLabel: boolean;
    showToday: boolean; todayColor: string; markLate: boolean; lateColor: string;
    legend: boolean; legendPos: string; legFont: string; legSize: number; legColor: string;
    footer: boolean; exportGuide: boolean; footFont: string; footSize: number; footColor: string;
    baseFill: string; showSlip: boolean; slipColumn: boolean;
    depShow: boolean; depColor: string; depBroken: string; depCritical: boolean; critColor: string;
    hcMode: string; focusColor: string; focusWidth: number; minText: number;
    background: string;
    collapsed: string;
}

/** Tamaños en px listos para pintar (ya con escala y suelo). */
export interface Px { tl: number; grid: number; bar: number; leg: number; foot: number; min: number; }

export const DEFAULTS: Settings = {
    template: "clean", guide: true,
    fitToFrame: true, startCollapsed: "none", density: "normal", rowLines: true, drill: false, sort: "start",
    unit: "auto", weekStart: "iso", fiscalMonth: 1, weekends: true, gridlines: true,
    tlFont: "", tlSize: TEXT_DEFAULTS.axis, tlColor: "", tlBold: false,
    gridShow: true, gridWidth: 0, showStart: true, showEnd: true, showProgress: true, showDuration: false,
    gridFont: "", gridSize: TEXT_DEFAULTS.table, gridColor: "", gridHeaderBold: true,
    barFill: "", barHeight: 60, labelPos: "auto", labelContent: "name", barFont: "", barSize: TEXT_DEFAULTS.dataLabel, barLabelColor: "", barBold: false,
    groupFill: "", groupBold: true, groupCount: true,
    msShape: "diamond", msFill: "", msLabel: true,
    showToday: true, todayColor: "#C4314B", markLate: true, lateColor: "#C4314B",
    legend: true, legendPos: "top", legFont: "", legSize: TEXT_DEFAULTS.legend, legColor: "",
    footer: true, exportGuide: true, footFont: "", footSize: TEXT_DEFAULTS.note, footColor: "",
    baseFill: "#A19F9D", showSlip: true, slipColumn: false,
    depShow: true, depColor: "", depBroken: "#C4314B", depCritical: true, critColor: "#C4314B",
    hcMode: "auto", focusColor: "#1F4E80", focusWidth: 2, minText: TEXT_DEFAULTS.minText,
    background: "",
    collapsed: "",
};

/** Los seis estilos de la colección (Pro, con vista previa): mismos tokens que Treemap, KPI, Pareto y Line Chart. */
export const PRO_STYLES = ["boardroom", "ledger", "editorial", "signal", "aurora", "terrace"];
export interface StyleTokens { bg: string; text: string; axis: string; grid: string; plan: string; up: string; down: string; series: string[]; font?: string; grad?: string; }
export const STYLE_TOKENS: Record<string, StyleTokens> = {
    boardroom: { bg: "#16263D", text: "#F2F0E8", axis: "#9FB0C6", grid: "#2A3E5C", plan: "#6FCF97", up: "#6FCF97", down: "#EB8A7B", series: ["#C9A45C", "#8FB8E8", "#EB8A7B", "#6FCF97", "#C5D3E3"] },
    ledger: { bg: "#FBF8EF", text: "#231F16", axis: "#6E6652", grid: "#D9D2BE", plan: "#946A10", up: "#2F6B3B", down: "#A32A2A", series: ["#7A1F1F", "#3A3528", "#2F6B3B", "#946A10", "#B7AD92"], font: "Georgia, serif" },
    editorial: { bg: "#FFFFFF", text: "#111111", axis: "#5F5F5F", grid: "#E2E2E2", plan: "#111111", up: "#111111", down: "#D7263D", series: ["#D7263D", "#111111", "#5F5F5F", "#BDBDBD", "#8C1C2B"], font: "Georgia, serif" },
    signal: { bg: "#FFFFFF", text: "#14202B", axis: "#566472", grid: "#D9DEE4", plan: "#B7791F", up: "#1F7A4D", down: "#C0392B", series: ["#1F7A4D", "#14202B", "#B7791F", "#C0392B", "#9AA5B1"] },
    aurora: { bg: "#10395E", text: "#FFFFFF", axis: "#C5D3E3", grid: "#3A5C7E", plan: "#FFD27D", up: "#7CE7D0", down: "#FF9DB0", series: ["#7CE7D0", "#FFD27D", "#FF9DB0", "#9DB7FF", "#C5D3E3"], grad: "linear-gradient(135deg, #1B1147, #10395E 50%, #0B5A5E)" },
    terrace: { bg: "#FBF5EC", text: "#3A2A1E", axis: "#7A6450", grid: "#E5D6C2", plan: "#5E7128", up: "#5E7128", down: "#B5372A", series: ["#B5532A", "#5E7128", "#B5782A", "#B5372A", "#C9A77E"] },
};

/** Mezcla dos #rrggbb (t = peso de b). */
function mezclar(a: string, b: string, t: number): string {
    const h = (x: string) => [1, 3, 5].map(i => parseInt(x.slice(i, i + 2), 16));
    const [ca, cb] = [h(a), h(b)];
    return "#" + ca.map((v, i) => Math.round(v + (cb[i] - v) * t).toString(16).padStart(2, "0")).join("").toUpperCase();
}

/** Lo que cada estilo rellena si el usuario no lo ha tocado. "clean" = tema del informe (gratis, por defecto). */
const TEMPLATES: Record<string, Partial<Settings>> = { clean: {} };
for (const k of PRO_STYLES) {
    const t = STYLE_TOKENS[k];
    TEMPLATES[k] = {
        barFill: t.series[0], groupFill: t.text, msFill: t.series[2], todayColor: t.down, lateColor: t.down,
        // El plan es referencia, no protagonista: el color de ejes aclarado hacia el fondo (en Ledger salía casi negro).
        baseFill: mezclar(t.axis, t.bg, 0.5), depColor: t.axis, depBroken: t.down, critColor: t.down, focusColor: t.plan,
        tlColor: t.axis, gridColor: t.text, legColor: t.axis, footColor: t.axis,
    };
}

type Objects = powerbi.DataViewObjects | undefined;

export function readSettings(objects: Objects, template?: string): Settings {
    const tplName = template ?? ((objects?.["style"]?.["template"] as string) || DEFAULTS.template);
    const tpl = TEMPLATES[tplName] || {};
    const pick = <K extends keyof Settings>(obj: string, prop: string, key: K): Settings[K] => {
        const raw = objects?.[obj]?.[prop];
        if (raw !== undefined && raw !== null) {
            if (typeof raw === "object" && (raw as any).solid) return (raw as any).solid.color as Settings[K];
            return raw as Settings[K];
        }
        return (tpl[key] !== undefined ? tpl[key] : DEFAULTS[key]) as Settings[K];
    };
    const s: Settings = {
        template: tplName, guide: pick("style", "guide", "guide"),
        fitToFrame: pick("layout", "fitToFrame", "fitToFrame"), // Valores no numéricos: Power BI devolvía "1"/"2" como número y la opción no cambiaba (Desktop, 02-12-2026).
        startCollapsed: ((v: unknown) => { const x = String(v); return x === "1" ? "level1" : x === "2" ? "level2" : x; })(pick("layout", "startCollapsed", "startCollapsed")), drill: pick("layout", "drill", "drill"),
        density: pick("layout", "density", "density"), rowLines: pick("layout", "rowLines", "rowLines"), sort: pick("layout", "sort", "sort"),
        unit: pick("timeline", "unit", "unit"), weekStart: pick("timeline", "weekStart", "weekStart"),
        fiscalMonth: Number(pick("timeline", "fiscalMonth", "fiscalMonth")) || 1,
        weekends: pick("timeline", "weekends", "weekends"), gridlines: pick("timeline", "gridlines", "gridlines"),
        tlFont: pick("timeline", "fontFamily", "tlFont"), tlSize: pick("timeline", "fontSize", "tlSize"),
        tlColor: pick("timeline", "color", "tlColor"), tlBold: pick("timeline", "bold", "tlBold"),
        gridShow: pick("grid", "show", "gridShow"), gridWidth: pick("grid", "width", "gridWidth"),
        showStart: pick("grid", "showStart", "showStart"), showEnd: pick("grid", "showEnd", "showEnd"),
        showProgress: pick("grid", "showProgress", "showProgress"), showDuration: pick("grid", "showDuration", "showDuration"),
        gridFont: pick("grid", "fontFamily", "gridFont"), gridSize: pick("grid", "fontSize", "gridSize"),
        gridColor: pick("grid", "color", "gridColor"), gridHeaderBold: pick("grid", "headerBold", "gridHeaderBold"),
        barFill: pick("bars", "fill", "barFill"), barHeight: pick("bars", "height", "barHeight"),
        labelPos: pick("bars", "labelPosition", "labelPos"), labelContent: pick("bars", "labelContent", "labelContent"),
        barFont: pick("bars", "fontFamily", "barFont"), barSize: pick("bars", "fontSize", "barSize"),
        barLabelColor: pick("bars", "labelColor", "barLabelColor"), barBold: pick("bars", "bold", "barBold"),
        groupFill: pick("groups", "fill", "groupFill"), groupBold: pick("groups", "bold", "groupBold"), groupCount: pick("groups", "showCount", "groupCount"),
        msShape: pick("milestones", "shape", "msShape"), msFill: pick("milestones", "fill", "msFill"), msLabel: pick("milestones", "showLabel", "msLabel"),
        showToday: pick("status", "showToday", "showToday"), todayColor: pick("status", "todayColor", "todayColor"),
        markLate: pick("status", "markLate", "markLate"), lateColor: pick("status", "lateColor", "lateColor"),
        legend: pick("legend", "show", "legend"), legendPos: pick("legend", "position", "legendPos"),
        legFont: pick("legend", "fontFamily", "legFont"), legSize: pick("legend", "fontSize", "legSize"), legColor: pick("legend", "color", "legColor"),
        footer: pick("footer", "show", "footer"), exportGuide: pick("footer", "exportGuide", "exportGuide"),
        footFont: pick("footer", "fontFamily", "footFont"), footSize: pick("footer", "fontSize", "footSize"), footColor: pick("footer", "color", "footColor"),
        baseFill: pick("baseline", "fill", "baseFill"), showSlip: pick("baseline", "showSlip", "showSlip"), slipColumn: pick("baseline", "slipColumn", "slipColumn"),
        depShow: pick("dependencies", "show", "depShow"), depColor: pick("dependencies", "color", "depColor"), depBroken: pick("dependencies", "brokenColor", "depBroken"),
        depCritical: pick("dependencies", "critical", "depCritical"), critColor: pick("dependencies", "criticalColor", "critColor"),
        hcMode: pick("accessibility", "highContrast", "hcMode"), focusColor: pick("accessibility", "focusColor", "focusColor"),
        focusWidth: pick("accessibility", "focusWidth", "focusWidth"), minText: pick("accessibility", "minTextSize", "minText"),
        background: pick("background", "color", "background"),
        collapsed: pick("state", "collapsed", "collapsed"),
    };
    // Topes razonables: el panel admite cualquier número.
    const lim = (v: number, lo: number, hi: number, d: number) => { const n = Number(v); return isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
    s.minText = lim(s.minText, 6, 24, DEFAULTS.minText);
    for (const k of ["tlSize", "gridSize", "barSize", "legSize", "footSize"] as const) s[k] = lim(s[k], 6, 40, DEFAULTS[k]);
    s.barHeight = lim(s.barHeight, 20, 100, DEFAULTS.barHeight);
    s.gridWidth = lim(s.gridWidth, 0, 80, 0);
    s.focusWidth = lim(s.focusWidth, 1, 6, 2);
    return s;
}

/** Tamaños en px: pt → px una sola vez, por la escala del visual y con el mínimo de accesibilidad como único suelo. */
export function tamanos(s: Settings, escala: number): Px {
    const min = ptToPx(s.minText);
    const f = (pt: number) => Math.max(min, ptToPx(pt) * escala);
    return { tl: f(s.tlSize), grid: f(s.gridSize), bar: f(s.barSize), leg: f(s.legSize), foot: f(s.footSize), min };
}

/** Escala del texto: 1 a partir de 760×440; baja con el visual hasta 0,6. */
export function escalaTexto(w: number, h: number): number {
    if (!(w > 0 && h > 0)) return 1;
    return Math.min(1, Math.max(0.6, Math.min(w / 760, h / 440)));
}
