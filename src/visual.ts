"use strict";
/*
 * Gantt Chart by TCViz.
 * Especificación: utillaje/notas/gantt-SPEC.md. Datos comprobados en Desktop y servicio: gantt-prueba-diagnostico.md.
 *
 * Piezas: fechas.ts (día natural), modelo.ts (tareas, grupos, resúmenes, enlaces, avisos), escala.ts (cabecera de
 * tiempo), settings.ts (panel). Aquí: leer el DataView, dibujar (SVG con filas virtualizadas), interacción, licencia
 * y panel de formato. Plegar, hacer scroll y encajar repintan por dentro, sin this.update(): eventos de render 1:1.
 */
import powerbi from "powerbi-visuals-api";
import "./../style/visual.less";
import { dataViewWildcard } from "powerbi-visuals-utils-dataviewutils";
import {
    HtmlSubSelectableClass, HtmlSubSelectionHelper, SubSelectableDisplayNameAttribute,
    SubSelectableObjectNameAttribute, SubSelectableTypeAttribute,
} from "powerbi-visuals-utils-onobjectutils";
import { createProWatermark, renderProWatermark } from "./comun/watermark";
import { FONT_STACK, fontStack, formatterFor } from "./comun/tipografia";
import { Dia, duracion, hoy, aDia } from "./fechas";
import { construir, vencidas, avanceFrentePlan, Entrada, Grupo, Modelo, Tarea } from "./modelo";
import { construirEscala, finesDeSemana, textoFecha, Escala, Unidad } from "./escala";
import { DEFAULTS, PRO_STYLES, STYLE_TOKENS, Settings, StyleTokens, Px, readSettings, tamanos, escalaTexto } from "./settings";
import { STRINGS } from "./strings";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import ISelectionId = powerbi.visuals.ISelectionId;
import ISelectionManager = powerbi.extensibility.ISelectionManager;
import DataView = powerbi.DataView;
import DataViewCategoryColumn = powerbi.DataViewCategoryColumn;
import DataViewValueColumn = powerbi.DataViewValueColumn;

const TEST_STAMP = ""; // TEST_STAMP_MARKER
const SVG = "http://www.w3.org/2000/svg";

// ─── Licencia ─────────────────────────────────────────────────────────────────
const PLAN_IDS = ["gantt-chart-pro"];
const OFFER_PREFIX = "tino_callarisa.gantt-chart-tcviz.";
const STATE_ACTIVE = 1, STATE_WARNING = 2, NOTIFY_GENERAL = 0;
function matchesPlan(sp: string, planId: string): boolean { return sp === planId || sp.endsWith("." + planId); }
function isOurPaidPlan(spIdentifier: unknown): boolean {
    const sp = String(spIdentifier ?? "");
    if (PLAN_IDS.some(id => matchesPlan(sp, id))) return true;
    return sp.startsWith(OFFER_PREFIX) && !/free/i.test(sp.slice(OFFER_PREFIX.length));
}

const URL_GUIDE = "https://tinocallarisa-web.github.io/gantt-chart/support.html";
const URL_VIDEO = "https://www.youtube.com/watch?v=LyAm8kOcv2E";
const URL_PRODUCT = "https://tcviz.com/product/gantt-chart/?ref=visual-gantt";

/** Tope de la selección completa. Por encima no se filtra a medias: se marca solo dentro del visual y se dice en el pie. */
const MAX_IDS = 1000;

interface ProFeature { id: string; label: string; }

/** Fila dibujada: un grupo (resumen) o una tarea. */
interface Fila { tipo: "g" | "t"; nivel: number; g?: Grupo; t?: Tarea; key: string; }

interface Columna { id: string; titulo: string; ancho: number; alinear: "start" | "end"; valor: (f: Fila) => string; color?: (f: Fila) => string | null; }

/** "Sum of Work (h)" / "Suma de Work (h)" → "Work (h)": la unidad sin la agregación implícita de Power BI. */
function sinAgregacion(n: string): string {
    return n.replace(/^(Sum of|Suma de|Soma de|Somme de|Summe von|Somma di|Som van|Suma)\s+/i, "") || n;
}

// ─── Color ────────────────────────────────────────────────────────────────────
function hexToRgb(hex: string): [number, number, number] | null {
    const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec((hex || "").trim());
    if (!m) return null;
    let h = m[1];
    if (h.length === 3) h = h.split("").map(c => c + c).join("");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function luminance(hex: string): number {
    const c = hexToRgb(hex);
    if (!c) return 0.5;
    const f = (v: number) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
}
function autoInk(bg: string): string { return luminance(bg) > 0.4 ? "#252423" : "#FFFFFF"; }

function el<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}, parent?: Element): SVGElementTagNameMap[K] {
    const n = document.createElementNS(SVG, tag);
    for (const k in attrs) n.setAttribute(k, String(attrs[k]));
    if (parent) parent.appendChild(n);
    return n;
}

export class Visual implements IVisual {
    private host: IVisualHost;
    private root: HTMLDivElement;
    private headSvg: SVGSVGElement;
    private body: HTMLDivElement;
    private bodySvg: SVGSVGElement;
    private legendEl: HTMLDivElement;
    private footEl: HTMLDivElement;
    private guideLine: HTMLDivElement;
    private landingEl: HTMLDivElement;
    private msgEl: HTMLDivElement;
    private stampEl: HTMLDivElement;
    private guideEl: HTMLDivElement;
    private guideStep = 1;
    private watermarkEl: HTMLDivElement;
    private selectionManager: ISelectionManager;
    private events: powerbi.extensibility.IVisualEventService;
    private loc: powerbi.extensibility.ILocalizationManager;
    private s: Settings = DEFAULTS;
    private px: Px;
    private lastOptions: VisualUpdateOptions | null = null;
    private lastDv: DataView | undefined;
    private destroyed = false;

    // Datos
    private modelo: Modelo | null = null;
    private idsDeFila: ISelectionId[] = [];
    private claveDeId = new Map<string, string>();      // clave de identidad → clave de tarea
    private tareaPorClave = new Map<string, Tarea>();
    private reglas: (string | null)[] = [];
    private leyenda: string[] = [];
    private leyendaDeFila: (string | null)[] = [];
    private recurso: (string | null)[] = [];
    private tips: { name: string; value: string }[][] = [];
    /** Columnas extra de la rejilla (Pro): valor y texto por fila del DataView; sumable = agregación implícita aditiva. */
    private extraCols: { nombre: string; valores: (number | null)[]; texto: string[]; sumable: boolean; formato: (x: number) => string }[] = [];
    private nombres = { task: "Task", start: "Start", end: "End", progress: "% Complete", duration: "Duration", work: "", resource: "Resource", groups: [] as string[] };
    private corte: Dia = hoy();
    private hayCorte = false;
    private problema: "" | "noTask" | "noDates" | "notDate" | "empty" = "";
    private conHoraEnStart = false;

    // Vista
    private plegados = new Set<string>();
    private plegadosBase = "";
    private desplegadoAMano = false;
    private firma = "";
    /** Selección mayor que MAX_IDS: claves marcadas solo aquí, sin pasar nada a Power BI. */
    private seleccionLocal: Set<string> | null = null;
    /** Grupos que el autor abrió a mano: Fit los pliega los últimos (se guardan con el informe). */
    private abiertos = new Set<string>();
    private drillPedido: boolean | null = null;
    private teniaFoco = false;
    private statusNoFecha = false;
    private fitAnterior = true;
    /** Plan frente a real dibujado en este pintado: Pro activo y alguna fecha de plan. */
    private planVisible = false;
    /** Ruta crítica dibujada: Pro, interruptor encendido y dependencias con fechas. */
    private criticaVisible = false;
    /** Drill de Power BI encendido en este update (metadata.dataRoles.isDrillDisabled === false). */
    private drillActivo = false;
    /** Baseline puesto pero no es una columna de tipo Fecha (llegaría sumado): no se dibuja y se avisa en el pie. */
    private planNoFecha = false;
    /** fetchMoreData: filas recibidas por ronda y tope de rondas (patrón del Treemap); truncadas = lo que no llegó entero. */
    private lastFetchCount = 0;
    private fetchRounds = 0;
    private truncatedAt = 0;
    private readonly MAX_FETCH_ROUNDS = 20;
    /** Plegados efectivos de la vista (los del usuario + los que pone Fit to frame). */
    private plegadosVista = new Set<string>();
    /** Plegados que puso Fit y se fijaron al abrir un grupo a mano: Fit los recupera cuando cambian los datos. */
    private plegadosDeFit = new Set<string>();
    private plegadoParaCaber = 0;
    private filas: Fila[] = [];
    private rowH = 24;
    private escala: Escala | null = null;
    private gridW = 0;
    private columnas: Columna[] = [];
    private chartW = 0;
    private bodyH = 0;
    private dibujadas = "";
    private rafScroll = 0;
    private persistTimer: number | null = null;
    private focusKey = "";
    private keyboardNav = false;
    private restoredIds: ISelectionId[] = [];
    private keySeq = 0;
    private measureCtx: CanvasRenderingContext2D | null = null;
    private colores = new Map<string, string>();
    /** Ids únicos de las puntas de flecha (dos visuales en la misma página no deben compartirlos). */
    private uidMarcas = String(++Visual.instancias) + "_" + Date.now().toString(36);
    private static instancias = 0;

    // Formato desde el lienzo
    public visualOnObjectFormatting: powerbi.extensibility.visual.VisualOnObjectFormatting;
    private subSelectionHelper: HtmlSubSelectionHelper;
    private formatMode = false;

    // Licencia
    private isPro = false;
    private licenseRequested = false;
    private licenseResolved = false;
    private licenseEnvUnsupported = false;
    private lastBlockedNotice = "";
    private licenseIconShown = false;
    private licenseIconTimer: number | null = null;
    private curLook: StyleTokens | null = null;

    constructor(options: VisualConstructorOptions) {
        this.host = options.host;
        this.events = options.host.eventService;
        this.loc = options.host.createLocalizationManager();
        this.selectionManager = options.host.createSelectionManager();

        const div = (cls: string) => { const d = document.createElement("div"); d.className = cls; this.root.appendChild(d); return d; };
        this.root = document.createElement("div");
        this.root.className = "tcg";
        options.element.appendChild(this.root);
        this.legendEl = div("tcg-legend");
        this.headSvg = el("svg", { class: "tcg-head" });
        this.root.appendChild(this.headSvg);
        this.body = div("tcg-body");
        this.bodySvg = el("svg", { class: "tcg-rows", role: "tree", "aria-multiselectable": "true" }, this.body);
        this.guideLine = div("tcg-export");
        this.footEl = div("tcg-foot");
        this.msgEl = div("tcg-msg");
        this.landingEl = div("tcg-landing");
        this.stampEl = div("tcg-stamp");
        this.guideEl = div("tcg-guide");
        this.watermarkEl = createProWatermark(this.root);

        this.subSelectionHelper = HtmlSubSelectionHelper.createHtmlSubselectionHelper({
            hostElement: options.element,
            subSelectionService: options.host.subSelectionService,
            selectionIdCallback: () => undefined,
        });
        this.visualOnObjectFormatting = {
            getSubSelectionStyles: (subs) => this.getSubSelectionStyles(subs),
            getSubSelectionShortcuts: (subs) => this.getSubSelectionShortcuts(subs),
            getSubSelectables: (filter) => this.subSelectionHelper.getAllSubSelectables(filter),
        };

        this.body.addEventListener("scroll", () => {
            if (this.rafScroll) return;
            this.rafScroll = window.requestAnimationFrame(() => { this.rafScroll = 0; this.pintarFilas(false); });
        });
        this.bodySvg.addEventListener("click", (e) => {
            if ((e.target as Element).closest?.("[data-k]")) return;
            if (!this.canInteract || this.formatMode) return;
            this.limpiarSeleccion();
        });
        // Menú de Power BI en todo el visual (las filas tienen el suyo). En modo formato manda el de formato.
        this.root.addEventListener("contextmenu", (e) => {
            if (this.formatMode) return;
            e.preventDefault();
            if (!this.canInteract) return;
            this.menuDe(undefined, e.clientX, e.clientY);
        });
        // Marcadores y selección desde fuera: solo repintar. Nunca persistProperties aquí.
        this.selectionManager.registerOnSelectCallback((ids: ISelectionId[]) => { this.restoredIds = ids || []; this.seleccionLocal = null; this.paintSelection(); });
    }

    public destroy(): void {
        this.destroyed = true;
        this.cancelLicenseIcon();
        if (this.persistTimer !== null) window.clearTimeout(this.persistTimer);
    }

    private get canInteract(): boolean {
        const h: any = this.host;
        return (h.hostCapabilities?.allowInteractions ?? h.allowInteractions) !== false;
    }

    // ── Textos ────────────────────────────────────────────────────────────────

    /** Primero la tabla del bundle (strings.ts): Desktop solo traduce con getDisplayName las claves de capabilities. */
    private t(key: string, fallback: string): string {
        const own = this.stringsFor()?.[key];
        if (own) return own;
        try { const v = this.loc.getDisplayName(key); return v && v !== key ? v : fallback; } catch { return fallback; }
    }
    private stringsFor(): Record<string, string> | undefined {
        const loc = this.locale;
        if (!loc || /^en/i.test(loc)) return undefined;
        if (STRINGS[loc]) return STRINGS[loc];
        const lang = loc.split("-")[0].toLowerCase();
        const k = Object.keys(STRINGS).sort().find(x => x.toLowerCase().startsWith(lang + "-"));
        return k ? STRINGS[k] : undefined;
    }
    private get locale(): string { return String((this.host as any)?.locale || "en-US"); }

    // ── Update ────────────────────────────────────────────────────────────────

    public update(options: VisualUpdateOptions): void {
        this.events.renderingStarted(options);
        try {
            this.lastOptions = options;
            const dv = options.dataViews?.[0];
            this.lastDv = dv;
            this.s = readSettings(dv?.metadata?.objects);
            this.formatMode = !!(options as any).formatMode;
            this.subSelectionHelper.setFormatMode(this.formatMode);
            this.sincronizarDrill(dv);
            if (dv && this.streamSegments(options, dv)) {
                // Se ha pedido el siguiente bloque: Power BI vuelve a llamar a update() con todo junto.
                this.events.renderingFinished(options);
                return;
            }
            this.leer(dv);
            // Un cambio de datos (filtro, campo) devuelve el control a "Fit to frame" aunque se desplegara a mano.
            // Solo si cambian las tareas: guardar el plegado (persistProperties) también llega como update de datos,
            // y reiniciar ahí volvía a plegar el grupo recién abierto (Desktop, 02-12-2026: hacían falta dos clics).
            // También al encender «Fit to frame» en el panel: si estaba en pausa por un grupo abierto a mano, encenderlo no hacía nada.
            const firma = this.firmaDatos();
            const fitEncendido = this.s.fitToFrame && !this.fitAnterior;
            this.fitAnterior = this.s.fitToFrame;
            if (firma !== this.firma || fitEncendido) {
                if (this.firma) this.abiertos.clear();                  // en la primera carga aún no hay nada que olvidar
                if (firma !== this.firma) this.seleccionLocal = null;
                this.firma = firma;
                this.desplegadoAMano = false;
                this.plegadosDeFit.forEach(k => this.plegados.delete(k));
                this.plegadosDeFit.clear();
            }
            if (this.modelo) this.requestLicense();
            this.draw();
            this.updateOutlines(options);
            this.events.renderingFinished(options);
        } catch (e) {
            this.events.renderingFailed(options, String(e));
            console.error("[Gantt]", e);
        }
    }

    private get isDesktop(): boolean {
        const env = Number((this.host as any)?.hostEnv);
        return isFinite(env) && env > 0 ? (env & 4) !== 0 : false;
    }

    /** Más de 30.000 filas: pide el siguiente bloque (fuera de Desktop, hasta 20 rondas). Si no llega todo, el pie lo dice. */
    private streamSegments(options: VisualUpdateOptions, dv: DataView): boolean {
        const op = (options as any).operationKind;
        if (op !== 1 && op !== 2) { this.lastFetchCount = 0; this.fetchRounds = 0; }
        this.truncatedAt = 0;
        if (!dv.metadata?.segment) return false;
        const loaded = dv.categorical?.categories?.[0]?.values?.length ?? 0;
        if (!this.isDesktop && loaded > this.lastFetchCount && this.fetchRounds < this.MAX_FETCH_ROUNDS) {
            this.lastFetchCount = loaded;
            this.fetchRounds++;
            if (this.host.fetchMoreData(true)) return true;
        }
        this.truncatedAt = loaded;
        return false;
    }

    /**
     * Drill de Power BI sobre Group, apagado por defecto (canDisableDrill): con él apagado llegan todos los niveles y el
     * árbol se pliega por su cuenta. Encendido desde Layout, Power BI da sus botones de profundizar y manda los niveles
     * que el usuario abra; los resúmenes se siguen calculando desde las tareas, así que no salen totales falsos.
     */
    private sincronizarDrill(dv: DataView | undefined): void {
        const host = this.host as any;
        const apagado = (dv?.metadata as any)?.dataRoles?.isDrillDisabled;
        // Si Power BI no dice si el drill está activo (Desktop puede no mandar isDrillDisabled), manda el interruptor:
        // sin esto, «ir al siguiente nivel» lo desplegaba todo (02-12-2026).
        this.drillActivo = typeof apagado === "boolean" ? !apagado : this.s.drill;
        if (typeof host.setCanDrill !== "function" || typeof apagado !== "boolean") return;
        if (this.s.drill !== apagado) { this.drillPedido = null; return; }
        if (this.drillPedido === this.s.drill) return;                  // una petición por cambio del interruptor
        this.drillPedido = this.s.drill;
        host.setCanDrill(this.s.drill);                                 // quiere drill y está apagado, o al revés
    }

    // ── Pro ───────────────────────────────────────────────────────────────────

    private isEditing(): boolean {
        const vm = (this.lastOptions as any)?.viewMode;
        return typeof vm === "number" && vm !== 0;
    }
    /** Vista previa: sin licencia, editando y con la licencia ya leída. En lectura, siempre el resultado gratuito. */
    private isPreview(): boolean { return !this.isPro && this.isEditing() && this.licenseResolved && !this.licenseEnvUnsupported; }
    private get proActive(): boolean { return this.isPro || this.isPreview(); }
    private roleBound(role: string): boolean { return !!this.lastDv?.metadata?.columns?.some(c => c.roles?.[role]); }

    private attemptedPro(): ProFeature[] {
        const out: ProFeature[] = [];
        const add = (on: boolean, id: string, key: string, fb: string) => { if (on) out.push({ id, label: this.t(key, fb) }); };
        add(this.roleBound("predecessors"), "deps", "Feat_deps", "dependencies");
        add(this.roleBound("baselineStart") || this.roleBound("baselineEnd"), "baseline", "Feat_baseline", "plan vs actual");
        add(this.roleBound("gridColumns"), "gridColumns", "Feat_gridColumns", "grid columns");
        add(this.s.template !== "clean", "style", "Feat_style", "style template");
        return out;
    }

    /** Ajustes que se dibujan: sin Pro activo, el estilo vuelve al tema del informe. */
    private effective(): Settings {
        if (this.proActive || this.s.template === "clean") return this.s;
        return readSettings(this.lastDv?.metadata?.objects, "clean");
    }

    private hc(): { on: boolean; fg: string; bg: string; sel: string } {
        const p: any = this.host.colorPalette;
        const sys = !!p?.isHighContrast;
        const on = sys || this.s.hcMode === "on";
        return { on, fg: sys ? (p?.foreground?.value || "#000000") : "#000000", bg: sys ? (p?.background?.value || "#FFFFFF") : "#FFFFFF",
            sel: sys ? (p?.foregroundSelected?.value || p?.foreground?.value || "#000000") : "#000000" };
    }

    private inkMain(): string {
        const p: any = this.host.colorPalette;
        return this.hc().on ? this.hc().fg : (this.curLook?.text ?? p?.foreground?.value ?? "#252423");
    }
    private inkDim(): string {
        const p: any = this.host.colorPalette;
        return this.hc().on ? this.hc().fg : (this.curLook?.axis ?? p?.foregroundNeutralSecondary?.value ?? "#605E5C");
    }
    private lineColor(): string {
        const p: any = this.host.colorPalette;
        return this.hc().on ? this.hc().fg : (this.curLook?.grid ?? p?.foregroundNeutralLight?.value ?? "#E1DFDD");
    }
    private themeColor(name: string, idx: number): string {
        if (this.curLook) return this.curLook.series[idx % this.curLook.series.length];
        try { return (this.host.colorPalette as any).getColor(name).value; } catch { return ["#118DFF", "#12239E", "#E66C37", "#6B007B"][idx % 4]; }
    }

    // ── Datos ─────────────────────────────────────────────────────────────────

    private keyOf(id: any): string {
        const k = id?.getKey?.();
        if (typeof k === "string") return k;
        const sel = id?.getSelector?.();
        return sel ? JSON.stringify(sel) : "#" + (++this.keySeq);
    }

    private leer(dv: DataView | undefined): void {
        this.modelo = null; this.problema = ""; this.idsDeFila = []; this.claveDeId.clear(); this.tareaPorClave.clear();
        this.extraCols = [];
        this.reglas = []; this.leyenda = []; this.leyendaDeFila = []; this.recurso = []; this.tips = []; this.colores.clear();
        const cat = dv?.categorical;
        const cats = (cat?.categories || []) as DataViewCategoryColumn[];
        const vals = (cat?.values || []) as DataViewValueColumn[];
        const c = (r: string) => cats.find(x => x.source.roles?.[r]);
        const v = (r: string) => vals.find(x => x.source.roles?.[r]);
        const taskCol = c("task"), startCol = v("start"), endCol = v("end"), durCol = v("duration");
        // Campos puestos y cero filas (un filtro lo deja vacío): mensaje, no la pantalla de inicio.
        const sinFilas = this.roleBound("task") && (this.roleBound("start") || this.roleBound("end")) && !(taskCol?.values?.length);
        if (sinFilas) { this.problema = "empty"; return; }
        if (!taskCol && !startCol && !endCol) return;               // pantalla de inicio
        if (!taskCol) { this.problema = "noTask"; return; }
        if (!startCol && !endCol) { this.problema = "noDates"; return; }
        // Comprobado: una columna que no es Fecha llega sumada (Sum de números de serie). No se dibuja con eso.
        for (const col of [startCol, endCol]) if (col && !col.source.type?.dateTime) { this.problema = "notDate"; return; }

        // Orden del pozo (rolesIndex), no el de llegada: Project encima de Phase aunque Power BI los mande al revés.
        const idx = (x: powerbi.DataViewCategoryColumn) => ((x.source as any).rolesIndex?.["group"]?.[0] ?? 0) as number;
        const groupCols = cats.filter(x => x.source.roles?.["group"]).sort((a, b) => idx(a) - idx(b)).slice(0, 3);
        const idCol = c("taskId"), legCol = c("legend"), resCol = c("resource"), predCol = c("predecessors");
        const msCol = c("milestone") || v("milestone"), progCol = v("progress"), statusCol = v("statusDate"), workCol = v("work");
        const tipCols = vals.filter(x => x.source.roles?.["tooltips"]);
        // Baseline: mismo criterio que Start/End (una columna que no es Fecha llega sumada y no se dibuja).
        const pS = v("baselineStart"), pE = v("baselineEnd");
        this.planNoFecha = [pS, pE].some(col => col && !col.source.type?.dateTime);
        const planStartCol = pS?.source.type?.dateTime ? pS : undefined, planEndCol = pE?.source.type?.dateTime ? pE : undefined;
        const n = taskCol.values.length;
        this.nombres = {
            // Start/End por el nombre del pozo: el del campo llega con la agregación ("First Start", "Primera fecha: …").
            task: taskCol.source.displayName, start: this.t("Role_start", "Start"), end: this.t("Role_end", "End"), progress: progCol?.source.displayName ?? this.t("Role_progress", "% Complete"),
            duration: this.t("UI_Duration", "Duration"), work: sinAgregacion(workCol?.source.displayName ?? ""), resource: resCol?.source.displayName ?? "", groups: groupCols.map(g => g.source.displayName),
        };
        this.conHoraEnStart = /[hH]/.test(String(startCol?.source.format ?? ""));
        const resalteCol = [startCol, endCol, progCol, durCol].find(x => x?.highlights);
        const entrada: Entrada = {
            filas: n,
            task: taskCol.values, taskId: idCol?.values, grupos: groupCols.map(g => g.values),
            start: startCol?.values, end: endCol?.values, duration: durCol?.values, progress: progCol?.values, work: workCol?.values,
            milestone: msCol?.values, predecessors: predCol?.values,
            planStart: planStartCol?.values, planEnd: planEndCol?.values,
            resalte: resalteCol ? resalteCol.highlights : null,
            orden: this.s.sort,
        };
        this.modelo = construir(entrada);
        // Fecha de corte: Status date (cualquier fila con valor) o hoy.
        this.hayCorte = false; this.corte = hoy();
        this.statusNoFecha = !!statusCol && !statusCol.source.type?.dateTime;
        if (statusCol && !this.statusNoFecha) for (const x of statusCol.values) { const d = aDia(x); if (d !== null) { this.corte = d; this.hayCorte = true; break; } }

        const fmtCache = new Map<string, (x: unknown) => string>();
        const fmt = (col: DataViewValueColumn, i: number) => {
            const raw = col.values[i];
            if (raw === null || raw === undefined) return "";
            const f = ((col.objects?.[i] as any)?.general?.formatString as string) || col.source.format || "";
            if (col.source.type?.dateTime) { const d = aDia(raw); return d === null ? String(raw) : textoFecha(d, this.locale); }
            if (typeof raw !== "number") return String(raw);
            let fn = fmtCache.get(f);
            if (!fn) { const vf = formatterFor(this.host as any, f); fn = (x: unknown) => vf.format(x as number); fmtCache.set(f, fn); }
            return fn(raw);
        };
        for (let i = 0; i < n; i++) {
            let b = this.host.createSelectionIdBuilder();
            for (const col of cats) b = b.withCategory(col, i);
            const id = b.createSelectionId();
            this.idsDeFila.push(id);
            this.reglas.push(this.ruleOf(cats, i));
            const lv = legCol ? legCol.values[i] : null;
            const ls = lv === null || lv === undefined ? null : String(lv);
            this.leyendaDeFila.push(ls);
            if (ls !== null && this.leyenda.indexOf(ls) < 0) this.leyenda.push(ls);
            const rv = resCol ? resCol.values[i] : null;
            this.recurso.push(rv === null || rv === undefined ? null : String(rv));
            this.tips.push(tipCols.map(tc => ({ name: tc.source.displayName, value: fmt(tc, i) })).filter(x => x.value !== ""));
        }
        // Columnas extra (Pro). Solo se suman en los grupos las agregaciones implícitas aditivas (Suma, Recuento): una
        // medida DAX propia puede ser un promedio o un %, y sumarla daría un número falso → «—».
        const gIdx = (x: DataViewValueColumn) => ((x.source as any).rolesIndex?.["gridColumns"]?.[0] ?? 0) as number;
        for (const gc of vals.filter(x => x.source.roles?.["gridColumns"]).sort((a, b) => gIdx(a) - gIdx(b)).slice(0, 3)) {
            const vf = formatterFor(this.host as any, gc.source.format || "");
            const valores: (number | null)[] = [], texto: string[] = [];
            for (let i = 0; i < n; i++) {
                const raw = gc.values[i];
                valores.push(typeof raw === "number" && isFinite(raw) ? raw : null);
                texto.push(fmt(gc, i));
            }
            this.extraCols.push({ nombre: gc.source.displayName, valores, texto, sumable: /^(Sum|CountNonNull)\(/i.test(gc.source.queryName || ""),
                formato: (x: number) => vf.format(x) });
        }
        for (const t of this.modelo.tareas) {
            this.tareaPorClave.set(t.clave, t);
            this.claveDeId.set(this.keyOf(this.idsDeFila[t.fila]), t.clave);
        }
        if (!this.modelo.tareas.length) this.modelo = null;
    }

    private ruleOf(cols: DataViewCategoryColumn[], i: number): string | null {
        for (const c of cols) {
            const col = (c?.objects?.[i] as any)?.bars?.fill?.solid?.color;
            if (typeof col === "string" && col) return col;
        }
        return null;
    }

    // ── Plegado ───────────────────────────────────────────────────────────────

    /** Estado inicial: el guardado por el autor si es de esta misma opción de inicio; si no, la opción del panel. */
    private initPlegados(): void {
        // Con drill: cada nivel que manda Power BI llega con sus tareas plegadas (Project → profundizar → Phase → abrir →
        // Task), y se rehace en cada cambio de datos (profundizar o subir de nivel).
        // En drill, cambiar de nivel no cambia las tareas (mismas filas): la huella lleva también qué campos de grupo llegan,
        // o «ir al siguiente nivel» no replegaba las fases nuevas (Desktop, 02-12-2026).
        const base = this.drillActivo ? "drill|" + this.nombres.groups.join("›") + "|" + this.firma + "|" + this.s.sort
            : this.s.startCollapsed + "|" + this.s.sort;
        if (base === this.plegadosBase) return;
        this.plegadosBase = base;
        this.plegados.clear();
        this.plegadosDeFit.clear();
        this.abiertos.clear();
        this.desplegadoAMano = false;
        if (this.drillActivo) {
            if (!this.modelo) return;
            const hondo = this.profundidad();
            const walk = (g: Grupo) => { if (g.nivel === hondo) this.plegados.add(g.clave); else g.grupos.forEach(walk); };
            this.modelo.raiz.grupos.forEach(walk);
            return;
        }
        try {
            const st = this.s.collapsed ? JSON.parse(this.s.collapsed) : null;
            if (st && st.b === this.s.startCollapsed && Array.isArray(st.k)) { st.k.forEach((k: string) => this.plegados.add(k)); if (Array.isArray(st.a)) st.a.forEach((k: string) => this.abiertos.add(k)); return; }
        } catch { /* estado viejo o roto: se ignora */ }
        const n = this.s.startCollapsed === "level1" ? 0 : this.s.startCollapsed === "level2" ? 1 : -1;
        if (n < 0 || !this.modelo) return;
        const walk = (g: Grupo) => { if (g.nivel === n) this.plegados.add(g.clave); else g.grupos.forEach(walk); };
        this.modelo.raiz.grupos.forEach(walk);
    }

    private aplanar(plegados: Set<string>): Fila[] {
        const out: Fila[] = [];
        const walk = (g: Grupo) => {
            for (const h of g.grupos) {
                out.push({ tipo: "g", nivel: h.nivel, g: h, key: "g:" + h.clave });
                if (!plegados.has(h.clave)) walk(h);
            }
            for (const t of g.tareas) out.push({ tipo: "t", nivel: g.nivel + 1, t, key: "t:" + t.clave });
        };
        if (this.modelo) walk(this.modelo.raiz);
        return out;
    }

    private profundidad(): number {
        let m = -1;
        const walk = (g: Grupo) => { m = Math.max(m, g.nivel); g.grupos.forEach(walk); };
        if (this.modelo) this.modelo.raiz.grupos.forEach(walk);
        return m;
    }

    /** Huella de las tareas que se dibujan (qué filas y con qué fechas), sin las propiedades del panel. */
    private firmaDatos(): string {
        if (!this.modelo) return "";
        let h = 0;
        const mezclar = (x: string) => { for (let i = 0; i < x.length; i++) h = (Math.imul(h, 31) + x.charCodeAt(i)) | 0; };
        for (const t of this.modelo.tareas) mezclar(t.clave + "|" + t.inicio + "|" + t.fin + ";");
        return this.modelo.tareas.length + ":" + h;
    }

    private toggle(clave: string): void {
        if (this.plegados.has(clave) || this.plegadosVista.has(clave)) {
            // Abrir un grupo que plegó Fit to frame: se fijan como propios los demás plegados de la vista para que no salte nada.
            this.plegadosVista.forEach(k => { if (!this.plegados.has(k)) this.plegadosDeFit.add(k); });
            this.plegados = new Set(this.plegadosVista);
            this.plegadosDeFit.delete(clave);
            this.plegados.delete(clave);
            this.abiertos.add(clave);
            this.desplegadoAMano = true;
        } else { this.plegados.add(clave); this.abiertos.delete(clave); }
        this.focusKey = "g:" + clave;
        this.layoutYPintar();
        // Solo el autor guarda el plegado (en lectura dura la sesión: comprobado). Con retardo, como Org Chart.
        // Con drill no se guarda: el plegado lo da el nivel, y al apagarlo se aplicaría a un árbol distinto.
        if (!this.isEditing() || this.drillActivo) return;
        if (this.persistTimer !== null) window.clearTimeout(this.persistTimer);
        this.persistTimer = window.setTimeout(() => {
            this.persistTimer = null;
            if (!this.isEditing() || this.drillActivo) return;          // pudo pasar a lectura en estos 700 ms
            // Solo lo que plegó o abrió el autor; lo que plegó Fit lo vuelve a decidir Fit.
            const v = JSON.stringify({ b: this.s.startCollapsed, k: Array.from(this.plegados).filter(k => !this.plegadosDeFit.has(k)), a: Array.from(this.abiertos) });
            this.host.persistProperties({ merge: [{ objectName: "state", selector: null as any, properties: { collapsed: v } }] });
        }, 700);
    }

    // ── Dibujo ────────────────────────────────────────────────────────────────

    private draw(): void {
        if (this.destroyed || !this.lastOptions) return;
        const vp = this.lastOptions.viewport;
        const hc = this.hc();
        this.curLook = this.modelo && !hc.on && this.proActive && PRO_STYLES.indexOf(this.s.template) >= 0 ? STYLE_TOKENS[this.s.template] : null;
        const look = this.curLook;
        const s = this.effective();
        this.root.style.background = hc.on ? hc.bg : (s.background || (look ? (look.grad ?? look.bg) : "transparent"));
        this.root.style.fontFamily = fontStack(look?.font ?? "");
        this.stampEl.textContent = TEST_STAMP;
        this.stampEl.style.display = TEST_STAMP ? "" : "none";
        this.subSelectable(this.root, "background", this.t("Obj_background", "Background"), powerbi.visuals.SubSelectionStylesType.Shape);
        const vacio = () => {
            this.guideEl.style.display = "none";
            this.headSvg.style.display = "none"; this.body.style.display = "none"; this.footEl.style.display = "none";
            this.legendEl.style.display = "none"; this.guideLine.style.display = "none";
            renderProWatermark(this.watermarkEl, null);
        };
        if (!this.modelo) {
            vacio();
            if (this.problema) this.mensaje(this.problema, vp.width, vp.height);
            else { this.msgEl.style.display = "none"; this.landing(vp.width, vp.height); }
            return;
        }
        this.landingEl.style.display = "none";
        this.msgEl.style.display = "none";
        this.headSvg.style.display = ""; this.body.style.display = "";
        this.initPlegados();
        this.layoutYPintar();
        this.renderWatermark(vp.width, vp.height);
        this.renderGuide(vp.width, vp.height);
        this.notifyProFeatureBlocked();
    }

    /** Calcula filas, anchos y escala, y pinta. Lo usan update() y el plegado (sin pasar por update). */
    private layoutYPintar(): void {
        if (!this.modelo || !this.lastOptions) return;
        const vp = this.lastOptions.viewport;
        const W = Math.max(0, vp.width), H = Math.max(0, vp.height);
        const s = this.effective();
        this.px = tamanos(s, escalaTexto(W, H));
        const px = this.px;
        const hc = this.hc();

        this.criticaVisible = this.proActive && s.depCritical && this.modelo.tareas.some(t => t.holgura !== null);
        // Leyenda (con ruta crítica, explica el borde rojo aunque no haya campo Legend)
        // Con fx en las barras, los colores de la leyenda ya no corresponden: solo queda la ruta crítica.
        // En alto contraste todas las barras van en el color del sistema: una leyenda por color no distingue nada.
        const hayReglas = this.reglas.some(r => !!r) || this.hc().on;
        const conLeyenda = s.legend && ((this.leyenda.length > 0 && !hayReglas) || this.criticaVisible);
        this.renderLegend(conLeyenda, s);
        // La leyenda ocupa 2 líneas de su texto y deja aire hasta el Gantt (arriba o abajo, según la posición).
        const legH = conLeyenda ? Math.ceil(px.leg * 2 + Math.max(4, px.leg * 0.8)) : 0;
        // Cabecera de tiempo y pie
        const bandaH = Math.ceil(px.tl * 1.9);
        const footH = s.footer ? Math.ceil(px.foot * 2.2) : 0;
        const headH = bandaH * 2;
        this.bodyH = Math.max(0, H - legH - headH - footH);

        // Alto de fila y plegado para caber
        const base = Math.max(px.grid, px.bar);
        const fDens = s.density === "compact" ? 1.7 : s.density === "relaxed" ? 2.8 : 2.2;
        const minRow = Math.max(base * 1.45, 10);
        let rowH = Math.round(base * fDens);
        let plegados = this.plegados;
        let filas = this.aplanar(plegados);
        this.plegadoParaCaber = 0;
        if (s.fitToFrame && !this.desplegadoAMano && this.bodyH > 0) {
            if (filas.length * rowH > this.bodyH) rowH = Math.max(minRow, Math.floor(this.bodyH / Math.max(1, filas.length)));
            if (filas.length * rowH > this.bodyH) {
                // Plegar grupo a grupo, del nivel más profundo hacia fuera, solo hasta que quepa: primero los terminados,
                // después los más lejos de la fecha de corte (lo que se está jugando ahora queda abierto). Se dice en el pie.
                plegados = new Set(this.plegados);
                const hechos = plegados;
                let nFilas = filas.length;
                const cabe = () => nFilas * minRow <= this.bodyH;
                const lejania = (g: Grupo) => g.fin !== null && g.fin < this.corte ? this.corte - g.fin : g.inicio !== null && g.inicio > this.corte ? g.inicio - this.corte : 0;
                // Filas que se ven debajo de un grupo: se cuentan sin rehacer el árbol por cada plegado.
                const debajo = (g: Grupo): number => g.tareas.length + g.grupos.reduce((a, h) => a + 1 + (hechos.has(h.clave) ? 0 : debajo(h)), 0);
                // Segunda vuelta, solo si hace falta: los que el autor abrió a mano.
                for (const conAbiertos of [false, true]) for (let n = this.profundidad(); n >= 0 && !cabe(); n--) {
                    const cands: Grupo[] = [];
                    const walk = (g: Grupo) => {
                        if (hechos.has(g.clave)) return;
                        if (g.nivel === n) { if (conAbiertos || !this.abiertos.has(g.clave)) cands.push(g); return; }
                        g.grupos.forEach(walk);
                    };
                    this.modelo.raiz.grupos.forEach(walk);
                    // No se cierra un grupo que contiene otro abierto a mano hasta la segunda vuelta.
                    const protege = (g: Grupo): boolean => g.grupos.some(h => this.abiertos.has(h.clave) || protege(h));
                    const lista = conAbiertos ? cands : cands.filter(g => !protege(g));
                    lista.sort((a, b) => ((b.progreso ?? 0) >= 0.9999 ? 1 : 0) - ((a.progreso ?? 0) >= 0.9999 ? 1 : 0) || lejania(b) - lejania(a));
                    for (const g of lista) {
                        if (cabe()) break;
                        nFilas -= debajo(g);
                        hechos.add(g.clave);
                        this.plegadoParaCaber++;
                    }
                }
                filas = this.aplanar(plegados);
                rowH = Math.max(minRow, Math.min(Math.round(base * fDens), Math.floor(this.bodyH / Math.max(1, filas.length))));
            }
        }
        this.rowH = rowH;
        this.filas = filas;
        this.plegadosVista = plegados;

        this.planVisible = this.proActive && this.modelo.hayPlan;

        // Rejilla izquierda
        this.columnas = this.calcularColumnas(W, s);
        this.gridW = this.columnas.reduce((a, c) => a + c.ancho, 0);
        this.chartW = Math.max(40, W - this.gridW);

        // Escala de tiempo
        const r = this.modelo.rango!;
        let ini = r ? r.inicio : this.corte, fin = r ? r.fin : this.corte;
        // El plan ensancha la escala solo cuando se dibuja (sin Pro, el Free exacto).
        const rp = this.planVisible ? this.modelo.rangoPlan : null;
        if (rp) { ini = Math.min(ini, rp.inicio); fin = Math.max(fin, rp.fin); }
        if (this.hayCorte && this.corte >= ini - 30 && this.corte <= fin + 30) { ini = Math.min(ini, this.corte); fin = Math.max(fin, this.corte); }
        // Con desvío visible, la escala deja a la derecha el sitio de «+NN d»: así cabe siempre detrás de la barra y
        // no cae a la izquierda encima de la etiqueta (02-12-2026, rejilla ancha).
        const reserva = this.planVisible && s.showSlip ? Math.ceil(this.medir("+99 " + this.t("UI_DayShort", "d"), px.bar, s.barFont, true) + 10) : 0;
        this.escala = construirEscala(ini, fin, Math.max(40, this.chartW - reserva), {
            unidad: s.unit as Unidad | "auto", semanaDomingo: s.weekStart === "us", mesFiscal: s.fiscalMonth, locale: this.locale,
        }, px.tl / (9 * 4 / 3));

        // Posiciones
        this.legendEl.style.top = s.legendPos === "bottom" ? "" : "0";
        this.legendEl.style.bottom = s.legendPos === "bottom" ? footH + "px" : "";
        const top = s.legendPos === "bottom" ? 0 : legH;
        this.headSvg.style.top = top + "px";
        this.headSvg.setAttribute("width", String(W));
        this.headSvg.setAttribute("height", String(headH));
        this.body.style.top = (top + headH) + "px";
        this.body.style.height = this.bodyH + "px";
        this.bodySvg.setAttribute("width", String(W));
        this.bodySvg.setAttribute("height", String(Math.max(this.bodyH, this.filas.length * rowH)));
        this.root.style.setProperty("--tcg-focus", hc.on ? hc.sel : (s.focusColor || "#1F4E80"));
        this.root.style.setProperty("--tcg-focus-w", s.focusWidth + "px");

        this.pintarCabecera(W, bandaH, s);
        this.dibujadas = "";
        this.pintarFilas(true);
        this.pintarPie(W, footH, s);
    }

    /** Ancho de un texto; `px` ya viene convertido (tamanos() pasa los pt del panel por ptToPx). */
    private medir(txt: string, px: number, font: string, bold = false): number {
        if (!this.measureCtx) this.measureCtx = document.createElement("canvas").getContext("2d");
        const ctx = this.measureCtx;
        if (!ctx) return txt.length * px * 0.55;
        // tipografia: px (tamanos() ya convirtió los pt del panel con ptToPx)
        ctx.font = (bold ? "600 " : "400 ") + px + "px " + fontStack(font);
        return ctx.measureText(txt).width;
    }

    private calcularColumnas(W: number, s: Settings): Columna[] {
        const px = this.px;
        if (!s.gridShow || W < 320) return [];
        const pad = Math.round(px.grid * 0.8);
        const fecha = (d: Dia | null) => d === null ? "—" : textoFecha(d, this.locale, "short");
        const fechaDe = (f: Fila, cual: "inicio" | "fin") => fecha(f.tipo === "g" ? f.g![cual] : f.t![cual]);
        const pctDe = (f: Fila) => {
            const p = f.tipo === "g" ? f.g!.progreso : f.t!.progreso;
            return p === null ? "" : Math.round(Math.max(0, Math.min(1, p)) * 100) + "%";
        };
        const durDe = (f: Fila) => {
            const a = f.tipo === "g" ? f.g!.inicio : f.t!.inicio, b = f.tipo === "g" ? f.g!.fin : f.t!.fin;
            return a !== null && b !== null && b >= a ? String(duracion(a, b)) : "";
        };
        const anchoTxt = (txt: string, bold = false) => this.medir(txt, px.grid, s.gridFont, bold) + pad * 2;
        // La fecha más ancha que se va a mostrar (en fuentes proporcionales "01/11" es más estrecho que "04/08").
        let anchoFecha = 0;
        const medirFecha = (d: Dia | null) => { if (d !== null) anchoFecha = Math.max(anchoFecha, anchoTxt(fecha(d))); };
        const vistas = new Set<number>();
        const recoger = (g: Grupo) => { for (const x of [g.inicio, g.fin]) if (x !== null) vistas.add(x); for (const t of g.tareas) for (const x of [t.inicio, t.fin]) if (x !== null) vistas.add(x); g.grupos.forEach(recoger); };
        recoger(this.modelo!.raiz);
        let nMed = 0;
        for (const d of vistas) { if (nMed++ > 4000) break; medirFecha(d); }
        anchoFecha = Math.max(anchoFecha, anchoTxt("—"));
        const cols: Columna[] = [];
        // Nombre: el más largo (con sangría), con tope.
        let maxNombre = this.medir(this.nombres.task, px.grid, s.gridFont, s.gridHeaderBold);
        const sangria = px.grid * 1.1;
        const walk = (g: Grupo) => {
            for (const h of g.grupos) { maxNombre = Math.max(maxNombre, this.medir(h.nombre, px.grid, s.gridFont, s.groupBold) + (h.nivel + 1) * sangria); walk(h); }
            for (const t of g.tareas) maxNombre = Math.max(maxNombre, this.medir(t.nombre, px.grid, s.gridFont) + (g.nivel + 1) * sangria);
        };
        walk(this.modelo!.raiz);
        const nombreW = Math.ceil(maxNombre + pad * 2 + sangria);
        cols.push({ id: "name", titulo: this.nombres.task, ancho: nombreW, alinear: "start", valor: f => f.tipo === "g" ? f.g!.nombre : f.t!.nombre });
        const extra: Columna[] = [];
        if (s.showStart) extra.push({ id: "start", titulo: this.nombres.start, ancho: Math.ceil(Math.max(anchoFecha, anchoTxt(this.nombres.start, s.gridHeaderBold))), alinear: "end", valor: f => fechaDe(f, "inicio") });
        if (s.showEnd) extra.push({ id: "end", titulo: this.nombres.end, ancho: Math.ceil(Math.max(anchoFecha, anchoTxt(this.nombres.end, s.gridHeaderBold))), alinear: "end", valor: f => fechaDe(f, "fin") });
        if (s.showProgress && this.modelo!.escalaProgreso) extra.push({ id: "progress", titulo: "%", ancho: Math.ceil(anchoTxt("100%")), alinear: "end", valor: pctDe });
        if (s.slipColumn && this.planVisible) {
            const titulo = this.t("UI_Slip", "Slip");
            extra.push({ id: "slip", titulo, ancho: Math.ceil(Math.max(anchoTxt("+999"), anchoTxt(titulo, s.gridHeaderBold))), alinear: "end",
                valor: f => this.textoDesvio(f.tipo === "g" ? f.g!.desvio : f.t!.desvio, false),
                color: f => { const d = f.tipo === "g" ? f.g!.desvio : f.t!.desvio; return d !== null && d > 0 ? (this.hc().on ? this.hc().fg : s.lateColor) : null; } });
        }
        if (this.proActive) this.extraCols.forEach((ec, k) => {
            // Tarea: el valor tal cual, con su formato. Grupo: la suma si es aditiva; si no, «—» (no se inventa un total).
            const suma = (g: Grupo): string => {
                if (!ec.sumable) return "—";
                let t = 0, alguno = false;
                const walk = (x: Grupo) => { for (const ta of x.tareas) { const v = ec.valores[ta.fila]; if (v !== null) { t += v; alguno = true; } } x.grupos.forEach(walk); };
                walk(g);
                return alguno ? ec.formato(t) : "";
            };
            const valor = (f: Fila) => f.tipo === "g" ? suma(f.g!) : ec.texto[f.t!.fila] ?? "";
            let ancho = anchoTxt(ec.nombre, s.gridHeaderBold);
            let nM = 0;
            for (const tx of ec.texto) { if (nM++ > 4000) break; if (tx) ancho = Math.max(ancho, anchoTxt(tx)); }
            if (ec.sumable) ancho = Math.max(ancho, anchoTxt(suma(this.modelo!.raiz), s.groupBold));
            extra.push({ id: "gc" + k, titulo: ec.nombre, ancho: Math.ceil(ancho), alinear: "end", valor });
        });
        if (s.showDuration) extra.push({ id: "duration", titulo: this.t("UI_DurShort", "Days"), ancho: Math.ceil(Math.max(anchoTxt("9999"), anchoTxt(this.t("UI_DurShort", "Days"), s.gridHeaderBold))), alinear: "end", valor: durDe });
        const tope = s.gridWidth > 0 ? W * s.gridWidth / 100 : W * 0.4;
        // Nombre con tope del 60 % de la rejilla; después se quitan columnas en orden Duration → End → Start → %.
        cols[0].ancho = Math.min(cols[0].ancho, Math.max(tope * 0.6, px.grid * 8));
        // Slip se pide a propósito: se quita después de las fechas.
        // Las columnas que el usuario pide a propósito (extra Pro, Slip) se quitan después de las fechas.
        const orden = ["duration", "end", "start", "gc2", "gc1", "gc0", "slip", "progress"];
        let todas = cols.concat(extra);
        while (todas.reduce((a, c) => a + c.ancho, 0) > tope && todas.length > 1) {
            const quitar = orden.find(id => todas.some(c => c.id === id));
            if (!quitar) break;
            todas = todas.filter(c => c.id !== quitar);
        }
        const total = todas.reduce((a, c) => a + c.ancho, 0);
        if (total > tope) todas[0].ancho = Math.max(px.grid * 5, todas[0].ancho - (total - tope));
        if (s.gridWidth > 0) {
            const sobra = tope - todas.reduce((a, c) => a + c.ancho, 0);
            if (sobra > 0) todas[0].ancho += sobra;
        }
        return todas;
    }

    private fit(txt: string, size: number, font: string, maxW: number, bold = false): string {
        if (maxW <= 0) return "";
        if (this.medir(txt, size, font, bold) <= maxW) return txt;
        let lo = 0, hi = txt.length;
        while (lo < hi) {
            const m = Math.ceil((lo + hi) / 2);
            if (this.medir(txt.slice(0, m) + "…", size, font, bold) <= maxW) lo = m; else hi = m - 1;
        }
        return lo >= 2 ? txt.slice(0, lo) + "…" : "";
    }

    private pintarCabecera(W: number, bandaH: number, s: Settings): void {
        const svg = this.headSvg;
        while (svg.firstChild) svg.removeChild(svg.firstChild);
        const e = this.escala!;
        const px = this.px;
        const ink = s.tlColor || this.inkDim();
        const line = this.lineColor();
        const font = fontStack(s.tlFont || this.curLook?.font || "");
        const g = el("g", { transform: `translate(${this.gridW},0)` }, svg);
        this.subSelectable(g, "timeline", this.t("Obj_timeline", "Time scale"), powerbi.visuals.SubSelectionStylesType.Text);
        el("rect", { x: 0, y: 0, width: this.chartW, height: bandaH * 2, fill: "transparent" }, g);
        const banda = (celdas: typeof e.arriba, y: number, bold: boolean) => {
            // Un solo formato por banda: el largo si cabe en todas las celdas enteras; si no, el corto ("W9, 10, 11" no).
            const enteras = celdas.filter(c => c.fin - c.inicio >= 0.9 * Math.max(...celdas.map(k => k.fin - k.inicio)));
            const largo = enteras.every(c => this.medir(c.texto, px.tl, s.tlFont, bold) + 6 <= e.x(c.fin) - e.x(c.inicio));
            for (const c of celdas) {
                const x0 = e.x(c.inicio), x1 = e.x(c.fin), w = x1 - x0;
                el("line", { x1: x1, x2: x1, y1: y, y2: y + bandaH, stroke: line, "stroke-width": 1 }, g);
                const cand = largo ? c.texto : c.textoCorto;
                const txt = this.medir(cand, px.tl, s.tlFont, bold) + 4 <= w ? cand : "";
                if (!txt) continue;
                const visible = Math.max(0, x0) + 4;
                const t = el("text", { x: Math.min(visible, x1 - this.medir(txt, px.tl, s.tlFont, bold) - 3), y: y + bandaH * 0.66, fill: ink, "font-size": px.tl, "font-family": font, "font-weight": bold ? 600 : 400 }, g);
                t.textContent = txt;
            }
        };
        const conArriba = e.arriba.length > 0;
        if (conArriba) banda(e.arriba, 0, true);
        banda(e.abajo, conArriba ? bandaH : bandaH / 2, s.tlBold);
        el("line", { x1: 0, x2: this.chartW, y1: bandaH * 2 - 0.5, y2: bandaH * 2 - 0.5, stroke: line }, g);
        if (conArriba) el("line", { x1: 0, x2: this.chartW, y1: bandaH - 0.5, y2: bandaH - 0.5, stroke: line, "stroke-opacity": 0.6 }, g);

        // Cabecera de la rejilla
        if (this.columnas.length) {
            const gg = el("g", {}, svg);
            this.subSelectable(gg, "grid", this.t("Obj_grid", "Grid"), powerbi.visuals.SubSelectionStylesType.Text);
            const gfont = fontStack(s.gridFont || this.curLook?.font || "");
            let x = 0;
            const pad = Math.round(px.grid * 0.8);
            for (const c of this.columnas) {
                const w = c.ancho;
                const txt = this.fit(c.titulo, px.grid, s.gridFont, w - pad * 2, s.gridHeaderBold);
                const t = el("text", { x: c.alinear === "end" ? x + w - pad : x + pad, y: bandaH * 2 - bandaH * 0.35, "text-anchor": c.alinear === "end" ? "end" : "start",
                    fill: s.gridColor || this.inkMain(), "font-size": px.grid, "font-family": gfont, "font-weight": s.gridHeaderBold ? 600 : 400 }, gg);
                t.textContent = txt;
                x += w;
            }
            el("line", { x1: 0, x2: this.gridW, y1: bandaH * 2 - 0.5, y2: bandaH * 2 - 0.5, stroke: line }, gg);
            el("line", { x1: this.gridW - 0.5, x2: this.gridW - 0.5, y1: 0, y2: bandaH * 2, stroke: line }, gg);
        }
    }

    /** Pinta las filas visibles (más un margen). Se llama al plegar, al hacer scroll y en cada update. */
    private pintarFilas(forzar: boolean): void {
        if (!this.modelo || !this.escala) return;
        const rowH = this.rowH;
        const top = this.body.scrollTop;
        const margen = 15;
        const i0 = Math.max(0, Math.floor(top / rowH) - margen);
        const i1 = Math.min(this.filas.length, Math.ceil((top + this.bodyH) / rowH) + margen);
        const firma = i0 + ":" + i1;
        if (!forzar && firma === this.dibujadas) return;
        this.dibujadas = firma;
        this.teniaFoco = this.root.contains(document.activeElement);
        const svg = this.bodySvg;
        while (svg.firstChild) svg.removeChild(svg.firstChild);
        const s = this.effective();
        const px = this.px;
        const e = this.escala;
        const hc = this.hc();
        const line = this.lineColor();
        const altoTotal = Math.max(this.bodyH, this.filas.length * rowH);
        const yIni = i0 * rowH, yFin = i1 * rowH;

        // Fondo del gráfico: fines de semana, rejilla vertical, hoy
        const chart = el("g", { transform: `translate(${this.gridW},0)` }, svg);
        if (s.weekends && !hc.on) {
            const fs = finesDeSemana(e);
            for (const d of fs) el("rect", { x: e.x(d), y: yIni, width: Math.max(0.5, e.pxDia), height: yFin - yIni, fill: line, "fill-opacity": 0.35 }, chart);
        }
        if (s.gridlines) {
            for (const c of e.abajo) el("line", { x1: e.x(c.fin), x2: e.x(c.fin), y1: yIni, y2: Math.max(yFin, altoTotal), stroke: line, "stroke-opacity": 0.7 }, chart);
        }
        if (this.columnas.length) el("line", { x1: this.gridW - 0.5, x2: this.gridW - 0.5, y1: 0, y2: altoTotal, stroke: line }, svg);

        const deps = this.proActive && this.modelo.enlaces.length > 0 && s.depShow;
        const posY = new Map<string, number>();
        if (deps) this.filas.forEach((f, i) => { if (f.tipo === "t") posY.set(f.t!.clave, i * rowH + rowH / 2); });

        if (this.planVisible) {
            // Rayado del retraso frente al plan (sobre la línea del plan, del fin planificado al real).
            const defs = el("defs", {}, chart);
            const pat = el("pattern", { id: "tcg" + this.uidMarcas + "h", width: 4, height: 4, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" }, defs);
            el("line", { x1: 0, y1: 0, x2: 0, y2: 4, stroke: hc.on ? hc.fg : s.lateColor, "stroke-width": 2 }, pat);
        }
        const late = new Set<string>(s.markLate ? vencidas(this.modelo, this.corte).map(t => t.clave) : []);
        for (let i = i0; i < i1; i++) this.pintarFila(svg, chart, this.filas[i], i, s, late);

        if (deps) this.pintarEnlaces(chart, posY, yIni, yFin, s);

        // Hoy / fecha de corte (encima de las barras, fina)
        if (s.showToday && this.corte >= e.desde && this.corte < e.hasta) {
            const x = e.x(this.corte) + e.pxDia / 2;
            el("line", { x1: x, x2: x, y1: 0, y2: altoTotal, stroke: hc.on ? hc.fg : s.todayColor, "stroke-width": 1.5, "stroke-dasharray": this.hayCorte ? "" : "4 3", "pointer-events": "none" }, chart);
        }
        this.paintSelection();
    }

    private colorBarra(t: Tarea, s: Settings): string {
        if (this.hc().on) return this.hc().fg;
        // fx (formato condicional) primero: es una elección explícita y antes la tapaba el color de la leyenda.
        const regla = this.reglas[t.fila];
        if (regla) return regla;
        const lg = this.leyendaDeFila[t.fila];
        if (lg !== null && lg !== undefined) {
            let c = this.colores.get(lg);
            if (!c) {
                const i = this.leyenda.indexOf(lg);
                c = this.curLook ? this.curLook.series[i % this.curLook.series.length] : (this.host.colorPalette as any).getColor(lg).value;
                this.colores.set(lg, c);
            }
            return c;
        }
        return s.barFill || this.themeColor("gantt-bar", 0);
    }

    private pintarFila(svg: SVGSVGElement, chart: SVGGElement, f: Fila, i: number, s: Settings, late: Set<string>): void {
        const px = this.px, rowH = this.rowH, e = this.escala!, hc = this.hc();
        const y = i * rowH;
        const ink = s.gridColor || this.inkMain();
        const line = this.lineColor();
        const gfont = fontStack(s.gridFont || this.curLook?.font || "");
        const row = el("g", { "data-k": f.key, role: "treeitem", tabindex: -1, "aria-level": f.nivel + 1 }, svg);
        el("rect", { x: 0, y, width: this.gridW + this.chartW, height: rowH, fill: "transparent", class: "tcg-hit" }, row);
        if (s.rowLines) el("line", { x1: 0, x2: this.gridW + this.chartW, y1: y + rowH - 0.5, y2: y + rowH - 0.5, stroke: line, "stroke-opacity": 0.5 }, row);
        const esG = f.tipo === "g";
        const g = f.g, t = f.t;
        const nombre = esG ? g!.nombre : t!.nombre;
        if (esG) row.setAttribute("aria-expanded", String(!this.plegadosVista.has(g!.clave)));
        // Nombre accesible: lo que lee un lector de pantalla al llegar a la fila (tarea o grupo, fechas y %).
        {
            const a = esG ? g!.inicio : t!.inicio, b = esG ? g!.fin : t!.fin, p = esG ? g!.progreso : t!.progreso;
            const fechas = a !== null && b !== null ? `, ${textoFecha(a, this.locale)} – ${textoFecha(b, this.locale)}` : "";
            row.setAttribute("aria-label", nombre + fechas + (p !== null ? `, ${Math.round(Math.max(0, Math.min(1, p)) * 100)}%` : ""));
        }

        // Rejilla
        if (this.columnas.length) {
            const pad = Math.round(px.grid * 0.8);
            const sangria = px.grid * 1.1;
            let x = 0;
            for (const c of this.columnas) {
                const w = c.ancho;
                if (c.id === "name") {
                    const ind = f.nivel * sangria;
                    let tx = x + pad + ind;
                    if (esG) {
                        const abierto = !this.plegados.has(g!.clave) && !this.plegadoEnVista(g!.clave);
                        const ch = el("path", { d: this.chevron(tx + sangria * 0.35, y + rowH / 2, px.grid * 0.32, abierto), fill: "none", stroke: ink, "stroke-width": 1.4, class: "tcg-chev", "data-chev": g!.clave }, row);
                        ch.addEventListener("click", (ev) => { ev.stopPropagation(); if (!this.formatMode) this.toggle(g!.clave); });
                        el("rect", { x: tx - 2, y, width: sangria + 2, height: rowH, fill: "transparent", class: "tcg-chev-hit", "data-chev": g!.clave }, row)
                            .addEventListener("click", (ev) => { ev.stopPropagation(); if (!this.formatMode) this.toggle(g!.clave); });
                    }
                    tx += sangria;
                    let txt = c.valor(f);
                    if (esG && s.groupCount && (this.plegados.has(g!.clave) || this.plegadoEnVista(g!.clave))) txt += ` (${g!.nTareas})`;
                    const avisos = t && t.avisos.length ? " ⚠" : "";
                    const te = el("text", { x: tx, y: y + rowH / 2, "dominant-baseline": "central", fill: ink, "font-size": px.grid, "font-family": gfont, "font-weight": esG && s.groupBold ? 600 : 400 }, row);
                    te.textContent = this.fit(txt, px.grid, s.gridFont, x + w - tx - pad, esG && s.groupBold) + avisos;
                } else {
                    const txt = this.fit(c.valor(f), px.grid, s.gridFont, w - pad * 2);
                    const te = el("text", { x: x + w - pad, y: y + rowH / 2, "dominant-baseline": "central", "text-anchor": "end", fill: c.color?.(f) || s.gridColor || this.inkDim(), "font-size": px.grid, "font-family": gfont }, row);
                    te.textContent = txt;
                }
                x += w;
            }
        }

        // Barra
        const gc = el("g", { transform: `translate(${this.gridW},0)` }, row);
        const ini = esG ? g!.inicio : t!.inicio, fin = esG ? g!.fin : t!.fin;
        if (ini === null && fin === null) return;
        const a = ini ?? fin!, b = fin ?? ini!;
        const x0 = e.x(Math.min(a, b)), x1 = e.x(Math.max(a, b) + 1);
        let barH = Math.max(4, rowH * s.barHeight / 100);
        const cy = y + rowH / 2;
        const bfont = fontStack(s.barFont || this.curLook?.font || "");
        let finX = x1;
        if (esG) {
            if (g!.soloHitos) return;
            const color = hc.on ? hc.fg : (s.groupFill || this.inkDim());
            const h = Math.max(3, Math.min(barH * 0.35, rowH * 0.22));
            const yb = cy - h / 2;
            // Sin relleno de progreso: el % del grupo es trabajo (ponderado por duración), no tiempo, y con tareas en
            // paralelo el relleno pasaba de la línea de hoy en un proyecto retrasado (Desktop, 02-12-2026). Va en la
            // columna % y en el tooltip, junto a lo que el plan esperaba hecho.
            el("rect", { x: x0, y: yb, width: Math.max(1, x1 - x0), height: h, fill: color, "fill-opacity": 0.45, stroke: color, "stroke-width": 1, class: "tcg-bar" }, gc);
            el("path", { d: `M${x0},${yb} v${h + 3} M${x1},${yb} v${h + 3}`, stroke: color, "stroke-width": 2, fill: "none" }, gc);
            if (this.planVisible) {
                const hp = Math.max(2, h * 0.7);
                this.pintarPlan(gc, g!.planInicio, g!.planFin, g!.desvio, x1, yb + h + 2, hp, s);
                this.pintarDesvio(gc, g!.desvio, x1 + 4, cy, s, bfont, g!.progreso, x0);
            }
            // Sin rejilla (visual estrecho o rejilla apagada) el grupo no tenía nombre: se escribe junto a su barra.
            if (!this.columnas.length) {
                const nom = g!.nombre + (this.plegados.has(g!.clave) || this.plegadoEnVista(g!.clave) ? ` (${g!.nTareas})` : "");
                const wn = this.medir(nom, px.bar, s.barFont, true);
                // Hueco del «+N d» solo si se dibuja (no en lo terminado); a la izquierda, también antes de la línea del plan.
                const conDesvio = this.planVisible && s.showSlip && !!g!.desvio && !(g!.progreso !== null && g!.progreso >= 0.9999);
                const dx = conDesvio ? this.medir(this.textoDesvio(g!.desvio), px.bar, s.barFont, true) + 10 : 4;
                const xPlan = this.planVisible && g!.planInicio !== null ? e.x(g!.planInicio) : x0;
                const xr = x1 + dx, xl = Math.min(x0, xPlan) - 4 - wn;
                const xn = xr + wn <= this.chartW ? xr : xl >= 0 ? xl : null;
                if (xn !== null) {
                    const tn = el("text", { x: xn, y: cy, "dominant-baseline": "central", fill: s.gridColor || this.inkMain(), "font-size": px.bar,
                        "font-weight": 600, "font-family": bfont, class: "tcg-lbl" }, gc);
                    tn.textContent = nom;
                }
            }
        } else if (t!.hito) {
            const color = hc.on ? hc.fg : (s.msFill || this.themeColor("gantt-milestone", 2));
            const cx = (x0 + x1) / 2, r = Math.max(4, barH * 0.55);
            if (this.planVisible && t!.planInicio !== null && t!.planInicio !== t!.inicio) {
                // Hito del plan: rombo hueco en su fecha planificada, unido al real por una línea fina.
                const px0 = e.x(t!.planInicio) + e.pxDia / 2, rp = r * 0.75;
                const pc = hc.on ? hc.fg : s.baseFill;
                el("line", { x1: px0, x2: cx, y1: cy, y2: cy, stroke: pc, "stroke-width": 1, "stroke-dasharray": "2 2", class: "tcg-bar" }, gc);
                el("path", { d: `M${px0},${cy - rp} L${px0 + rp},${cy} L${px0},${cy + rp} L${px0 - rp},${cy} Z`, fill: hc.on ? hc.bg : "#FFFFFF", "fill-opacity": hc.on ? 1 : 0.6, stroke: pc, "stroke-width": 1.4, class: "tcg-bar" }, gc);
            }
            const d = s.msShape === "circle" ? "" : s.msShape === "flag"
                ? `M${cx},${cy + r} V${cy - r} L${cx + r * 1.2},${cy - r * 0.55} L${cx},${cy - r * 0.1}`
                : `M${cx},${cy - r} L${cx + r},${cy} L${cx},${cy + r} L${cx - r},${cy} Z`;
            if (this.criticaVisible && this.esCritica(t!)) {
                // Ruta crítica: un contorno alrededor del hito, en el color de la ruta.
                const rr = r + 2.5;
                el("path", { d: `M${cx},${cy - rr} L${cx + rr},${cy} L${cx},${cy + rr} L${cx - rr},${cy} Z`, fill: "none", stroke: hc.on ? hc.fg : s.critColor, "stroke-width": 1.8, class: "tcg-bar" }, gc);
            }
            if (s.msShape === "circle") el("circle", { cx, cy, r: r * 0.8, fill: color, class: "tcg-bar" }, gc);
            else el("path", { d, fill: s.msShape === "flag" ? "none" : color, stroke: color, "stroke-width": s.msShape === "flag" ? 1.6 : 0, class: "tcg-bar" }, gc);
            finX = cx + r;
            if (late.has(t!.clave)) finX = this.pintarVencida(gc, finX + 3, cy, s, bfont);
            if (this.planVisible) finX = this.pintarDesvio(gc, t!.desvio, finX + 4, cy, s, bfont, t!.progreso, cx - r);
            if (s.msLabel) this.etiqueta(gc, t!, cx - r, finX, cy, s, color, bfont, true);
            return;
        } else {
            const color = this.colorBarra(t!, s);
            const invertida = t!.avisos.includes("finAntesInicio");
            if (t!.avisos.includes("unaFecha")) {
                // Solo una fecha: un día con borde discontinuo y sin relleno, para que no parezca una tarea de un día.
                el("rect", { x: x0, y: cy - barH / 2, width: Math.max(3, x1 - x0), height: barH, fill: "none", stroke: color, "stroke-width": 1.2, "stroke-dasharray": "2 2", class: "tcg-bar" }, gc);
                const fx1 = late.has(t!.clave) ? this.pintarVencida(gc, x1 + 3, cy, s, bfont) : x1;
                this.etiqueta(gc, t!, x0, fx1, cy, s, color, bfont, false, 0);
                return;
            }
            // Con plan: la barra real ocupa los dos tercios de arriba y la del plan, fina, va debajo (todas las filas igual).
            const barT = barH;
            const yb = cy - barT / 2;
            if (this.planVisible) {
                barH = barT * 0.64;
                const hp = Math.max(2, barT * 0.24);
                this.pintarPlan(gc, t!.planInicio, t!.planFin, t!.desvio, x1, yb + barT - hp, hp, s);
            }
            const cyB = yb + barH / 2;            // centro de la barra real (sube cuando hay plan)
            const w = Math.max(1, x1 - x0);
            const p = t!.progreso;
            el("rect", { x: x0, y: yb, width: w, height: barH, rx: Math.min(2, barH / 4), fill: hc.on ? hc.bg : color, "fill-opacity": hc.on ? 1 : (p === null ? 1 : 0.3),
                stroke: invertida ? (hc.on ? hc.fg : s.lateColor) : color, "stroke-width": invertida ? 1.5 : 1, "stroke-dasharray": invertida ? "3 2" : "", class: "tcg-bar" }, gc);
            if (this.criticaVisible && this.esCritica(t!))
                el("rect", { x: x0 - 1.5, y: yb - 1.5, width: w + 3, height: barH + 3, rx: Math.min(3, barH / 3), fill: "none", stroke: hc.on ? hc.fg : s.critColor, "stroke-width": 1.8, class: "tcg-bar" }, gc);
            if (p !== null && p > 0) el("rect", { x: x0, y: yb, width: w * Math.min(1, Math.max(0, p)), height: barH, rx: Math.min(2, barH / 4), fill: color, class: "tcg-bar" }, gc);
            if (late.has(t!.clave)) finX = this.pintarVencida(gc, x1 + 3, cyB, s, bfont);
            if (this.planVisible) finX = this.pintarDesvio(gc, t!.desvio, finX + 3, cyB, s, bfont, t!.progreso, x0);
            this.etiqueta(gc, t!, x0, finX, cyB, s, color, bfont, false, x1 - x0);
        }
        void nombre;
    }

    /** «!» de vencida; devuelve dónde sigue el texto. */
    private pintarVencida(g: SVGGElement, x: number, cy: number, s: Settings, font: string): number {
        const px = this.px, hc = this.hc();
        el("text", { x, y: cy, "dominant-baseline": "central", fill: hc.on ? hc.fg : s.lateColor, "font-size": px.bar, "font-weight": 700, "font-family": font, class: "tcg-lbl" }, g).textContent = "!";
        return x + this.medir("!", px.bar, s.barFont, true) + 2;
    }

    private esCritica(t: Tarea): boolean { return t.holgura !== null && t.holgura <= 0; }

    /** "+5 d" / "−3 d" / "0" (corto, para la barra y la columna). */
    private textoDesvio(d: number | null, conUnidad = true): string {
        if (d === null) return "";
        if (d === 0) return "0";
        const n = (d > 0 ? "+" : "−") + Math.abs(d);
        return conUnidad ? n + " " + this.t("UI_DayShort", "d") : n;
    }

    /** Barra del plan (fina, bajo la real) y, si el fin real va más tarde, el tramo de retraso rayado. */
    private pintarPlan(g: SVGGElement, pi: Dia | null, pf: Dia | null, desvio: number | null, xFinReal: number, y: number, h: number, s: Settings): void {
        const e = this.escala!, hc = this.hc();
        if (pi !== null && pf !== null && pf >= pi) {
            el("rect", { x: e.x(pi), y, width: Math.max(1, e.x(pf + 1) - e.x(pi)), height: h, fill: hc.on ? hc.bg : s.baseFill,
                stroke: hc.on ? hc.fg : "none", "stroke-dasharray": hc.on ? "3 2" : "", class: "tcg-bar" }, g);
        }
        if (pf !== null && desvio !== null && desvio > 0) {
            const xa = e.x(pf + 1);
            el("rect", { x: xa, y, width: Math.max(1, xFinReal - xa), height: h, fill: `url(#tcg${this.uidMarcas}h)`, class: "tcg-bar" }, g);
        }
    }

    /** Desvío junto a la barra («+5 d» en el color de retraso; adelantos en gris). Devuelve dónde sigue la etiqueta. */
    private pintarDesvio(g: SVGGElement, d: number | null, x: number, cy: number, s: Settings, font: string, progreso: number | null = null, xIni: number | null = null): number {
        // Lo terminado no lleva número (su retraso ya es historia y se ve en el rayado): solo lo que aún se juega.
        if (!s.showSlip || d === null || d === 0 || (progreso !== null && progreso >= 0.9999)) return x - 3;
        const hc = this.hc(), px = this.px;
        const txt = this.textoDesvio(d);
        const ancho = this.medir(txt, px.bar, s.barFont, d > 0);
        // Si no cabe a la derecha (fin del proyecto pegado al borde), a la izquierda del inicio de la barra.
        if (x + ancho > this.chartW - 2 && xIni !== null && xIni - 4 - ancho >= 0) {
            const tl = el("text", { x: xIni - 4, y: cy, "dominant-baseline": "central", "text-anchor": "end", fill: hc.on ? hc.fg : (d > 0 ? s.lateColor : this.inkDim()),
                "font-size": px.bar, "font-weight": d > 0 ? 600 : 400, "font-family": font, class: "tcg-lbl" }, g);
            tl.textContent = txt;
            return x - 3;
        }
        const te = el("text", { x, y: cy, "dominant-baseline": "central", fill: hc.on ? hc.fg : (d > 0 ? s.lateColor : this.inkDim()), "font-size": px.bar,
            "font-weight": d > 0 ? 600 : 400, "font-family": font, class: "tcg-lbl" }, g);
        te.textContent = txt;
        return x + ancho + 2;
    }


    // ── Asistente de configuración (S18) ──────────────────────────────────────

    /**
     * Tres pasos, solo editando, con datos y con sitio: (1) tus campos, (2) probar funciones sobre tus datos, (3) el
     * estilo. No toca los pozos. persistProperties solo desde un clic del asistente (nunca en el callback de selección).
     * ✕ o Finish lo cierran (style.guide = false); se vuelve a abrir en Formato → Style template → Setup guide.
     * Mismo patrón que el Treemap.
     */
    private renderGuide(W: number, H: number): void {
        const el = this.guideEl;
        while (el.firstChild) el.removeChild(el.firstChild);
        el.style.display = "none";
        if (!this.isEditing() || this.formatMode || !this.s.guide || !this.canInteract || !this.modelo || W < 420 || H < 260) return;
        const hc = this.hc();
        const blue = hc.on ? hc.sel : "#2B6CB0";
        const fg = hc.on ? hc.fg : "#252423";
        const muted = hc.on ? hc.fg : "#605E5C";
        el.style.display = "block";
        el.style.background = hc.on ? hc.bg : "#FFFFFF";
        el.style.borderColor = blue;
        el.style.color = fg;
        el.setAttribute("role", "dialog");
        el.setAttribute("aria-label", this.t("Guide_Title", "Setup guide"));
        el.onclick = e => e.stopPropagation();
        el.onpointerdown = e => e.stopPropagation();
        el.onkeydown = e => e.stopPropagation();
        const mk = (tag: string, cls: string, text?: string): HTMLElement => {
            const n = document.createElement(tag); n.className = cls; if (text !== undefined) n.textContent = text; return n;
        };
        const button = (label: string, primary: boolean, act: () => void): HTMLButtonElement => {
            const b = mk("button", "tcg-g-btn", label) as HTMLButtonElement;
            b.type = "button";
            b.style.borderColor = blue;
            b.style.background = primary ? blue : "transparent";
            b.style.color = primary ? (hc.on ? hc.bg : "#FFFFFF") : blue;
            b.addEventListener("click", act);
            return b;
        };
        const go = (n: number) => { this.guideStep = n; this.renderGuide(W, H); };
        const finish = () => { this.guideStep = 1; this.persist("style", { guide: false }); };
        const head = mk("div", "tcg-g-head");
        const step = mk("div", "", this.t("Guide_Step", "Setup · step {0} of 3").replace("{0}", String(this.guideStep)));
        step.style.color = blue;
        const close = mk("button", "tcg-g-close", "✕") as HTMLButtonElement;
        close.type = "button";
        close.title = this.t("Guide_Close", "Close the guide");
        close.setAttribute("aria-label", close.title);
        close.style.color = muted;
        close.addEventListener("click", finish);
        head.appendChild(step); head.appendChild(close);
        el.appendChild(head);
        const title = mk("div", "tcg-g-title");
        el.appendChild(title);
        const foot = mk("div", "tcg-g-foot");
        const has = (role: string) => this.roleBound(role);
        const objs: any = this.lastDv?.metadata?.objects ?? {};
        const proChip = (parent: HTMLElement) => {
            if (this.isPro) return;
            const chip = mk("span", "tcg-g-chip", "Pro");
            if (hc.on) { chip.style.background = "transparent"; chip.style.border = "1px solid " + fg; chip.style.color = fg; }
            parent.appendChild(chip);
        };
        if (this.guideStep === 1) {
            title.textContent = this.t("Guide_Fields", "Your data");
            const row = (done: boolean, name: string, why: string, pro = false) => {
                const f = mk("div", "tcg-g-item");
                const mark = mk("span", "", done ? "✓" : "○");
                mark.setAttribute("aria-label", done ? this.t("Guide_Done", "added") : this.t("Guide_Todo", "not added"));
                mark.style.color = done ? (hc.on ? fg : "#107C10") : muted;
                const txt = mk("span", "");
                txt.appendChild(mk("b", "", name));
                if (pro) proChip(txt);
                txt.appendChild(document.createTextNode(" — " + why));
                txt.style.color = done ? muted : fg;
                f.appendChild(mark); f.appendChild(txt);
                el.appendChild(f);
            };
            row(has("group"), this.t("Role_group", "Group"), this.t("Guide_GroupWhy", "project, phase…: collapsible summary rows"));
            row(has("taskId"), this.t("Role_taskId", "Task ID"), this.t("Guide_TaskIdWhy", "keeps tasks with the same name apart; Predecessors use it"));
            row(has("progress"), this.t("Role_progress", "% Complete"), this.t("Guide_ProgressWhy", "the done part of each bar, 0–1 or 0–100"));
            row(has("milestone"), this.t("Role_milestone", "Milestone"), this.t("Guide_MilestoneWhy", "rows drawn as a diamond on their date"));
            row(has("work"), this.t("Role_work", "Work"), this.t("Guide_WorkWhy", "hours or days per task: weights the % of each group"));
            row(has("baselineStart") || has("baselineEnd"), this.t("Guide_Baseline", "Baseline start / end"), this.t("Guide_BaselineWhy", "the approved plan under each bar, with the slip in days"), true);
            row(has("predecessors"), this.t("Role_predecessors", "Predecessors"), this.t("Guide_PredWhy", "arrows between tasks and the critical path"), true);
            const note = mk("div", "tcg-g-note", this.t("Guide_Wells", "Drag the fields into the field wells; this list updates by itself."));
            note.style.color = muted;
            el.appendChild(note);
            foot.appendChild(button(this.t("Guide_Next", "Next"), true, () => go(2)));
        } else if (this.guideStep === 2) {
            title.textContent = this.t("Guide_TryTitle", "Try it on your data");
            const style = PRO_STYLES.indexOf(String(objs.style?.template ?? "")) >= 0;
            const crit = objs.dependencies?.critical !== false;
            const slip = objs.baseline?.slipColumn === true;
            const weekends = objs.timeline?.weekends !== false && this.s.weekends;
            const fit = this.s.fitToFrame;
            const tries: [string, string, boolean, boolean, boolean, () => void, string][] = [
                [this.t("Guide_TryStyles", "Collection styles"), this.t("Guide_TryStylesWhy", "six looks shared with KPI Card, Pareto and the rest of TCViz"),
                    true, style, true, () => this.persist("style", { template: style ? "clean" : "boardroom" }), ""],
                [this.t("Guide_TryCritical", "Critical path"), this.t("Guide_TryCriticalWhy", "the chain of tasks that sets the finish date, outlined"),
                    true, has("predecessors") && crit, has("predecessors"), () => this.persist("dependencies", { critical: !crit, show: true }),
                    this.t("Guide_NeedsPred", "add Predecessors first")],
                [this.t("Guide_TrySlip", "Slip column"), this.t("Guide_TrySlipWhy", "days behind plan for every task and group, in the grid"),
                    true, (has("baselineStart") || has("baselineEnd")) && slip, has("baselineStart") || has("baselineEnd"),
                    () => this.persist("baseline", { slipColumn: !slip }), this.t("Guide_NeedsBaseline", "add Baseline start / end first")],
                [this.t("Guide_TryFit", "Fit to frame"), this.t("Guide_TryFitWhy", "the whole plan fits the visual, ready for PowerPoint or PDF"),
                    false, fit, true, () => this.persist("layout", { fitToFrame: !fit }), ""],
                [this.t("Guide_TryWeekends", "Shade weekends"), this.t("Guide_TryWeekendsWhy", "see at a glance which days are not working days"),
                    false, weekends, true, () => this.persist("timeline", { weekends: !weekends }), ""],
            ];
            for (const [name, why, pro, on, possible, act, missing] of tries) {
                const f = mk("div", "tcg-g-try");
                const txt = mk("span", "");
                txt.appendChild(mk("b", "", name));
                if (pro) proChip(txt);
                txt.appendChild(document.createTextNode(" — " + (possible ? why : missing)));
                txt.style.color = possible ? fg : muted;
                const b = button(on ? this.t("Guide_On", "On") : this.t("Guide_Try", "Try"), on, act);
                b.setAttribute("aria-pressed", String(on));
                if (!possible) { b.disabled = true; b.style.opacity = "0.45"; b.style.cursor = "default"; }
                f.appendChild(txt); f.appendChild(b);
                el.appendChild(f);
            }
            if (!this.isPro) {
                const note = mk("div", "tcg-g-note", this.t("Guide_TryNote", "Without a licence Pro features show under a watermark while you edit; reading view shows the free chart."));
                note.style.color = muted;
                el.appendChild(note);
            }
            foot.appendChild(button(this.t("Guide_Back", "Back"), false, () => go(1)));
            foot.appendChild(button(this.t("Guide_Next", "Next"), true, () => go(3)));
        } else {
            title.textContent = this.t("Guide_Style", "Pick a style");
            const current = String(objs.style?.template ?? "clean");
            const grid = mk("div", "tcg-g-grid");
            const names: [string, string][] = [["clean", this.t("Enum_tpl_clean", "Report theme")],
                ...PRO_STYLES.map(k => [k, this.t("Enum_tpl_" + k, k.charAt(0).toUpperCase() + k.slice(1) + " (Pro)")] as [string, string])];
            for (const [name, label] of names) {
                const chip = mk("button", "tcg-g-tpl") as HTMLButtonElement;
                chip.type = "button";
                chip.setAttribute("aria-pressed", String(name === current));
                chip.style.borderColor = name === current ? blue : (hc.on ? hc.fg : "#C8C6C4");
                chip.style.borderWidth = name === current ? "2px" : "1px";
                chip.appendChild(this.miniGantt(name, hc.on));
                chip.appendChild(mk("div", "", this.isPro ? label.replace(/\s*\(Pro\)\s*$/, "") : label));
                chip.addEventListener("click", () => this.persist("style", { template: name }));
                grid.appendChild(chip);
            }
            el.appendChild(grid);
            foot.appendChild(button(this.t("Guide_Back", "Back"), false, () => go(2)));
            foot.appendChild(button(this.t("Guide_Finish", "Finish"), true, finish));
        }
        el.appendChild(foot);
    }

    /** Miniatura de un estilo: tres barras escalonadas y un hito, con los colores y el fondo del estilo. */
    private miniGantt(name: string, hc: boolean): SVGSVGElement {
        const tok = STYLE_TOKENS[name];
        const svg = el("svg", { width: 64, height: 36, "aria-hidden": "true" });
        if (tok && !hc) svg.style.background = tok.grad ?? tok.bg;
        const fgc = this.hc().fg;
        const cols = tok ? tok.series : [0, 1, 2].map(i => this.themeColor("tcviz-mini-" + i, i));
        [[4, 5, 24, 0], [18, 14, 30, 1], [34, 23, 18, 2]].forEach(([x, y, w, i]) =>
            el("rect", { x, y, width: w, height: 6, rx: 1.5, fill: hc ? "none" : cols[i % cols.length], stroke: hc ? fgc : "none" }, svg));
        const mc = hc ? fgc : (tok ? tok.series[2 % tok.series.length] : cols[2]);
        el("path", { d: "M58,26 L61,29 L58,32 L55,29 Z", fill: hc ? "none" : mc, stroke: hc ? fgc : "none" }, svg);
        return svg;
    }

    /** Guardar un ajuste desde un clic del asistente. */
    private persist(objectName: string, properties: any): void {
        this.host.persistProperties({ merge: [{ objectName, selector: null as any, properties }] });
    }

    /** ¿El grupo sale plegado ahora por "Fit to frame" (no por el usuario)? */
    private plegadoEnVista(clave: string): boolean {
        return !this.plegados.has(clave) && this.plegadosVista.has(clave);
    }

    private chevron(cx: number, cy: number, r: number, abierto: boolean): string {
        return abierto ? `M${cx - r},${cy - r / 2} L${cx},${cy + r / 2} L${cx + r},${cy - r / 2}` : `M${cx - r / 2},${cy - r} L${cx + r / 2},${cy} L${cx - r / 2},${cy + r}`;
    }

    private textoEtiqueta(t: Tarea, s: Settings): string {
        // Si el pozo que pide la etiqueta está vacío (sin % Complete, sin Resource), el nombre: una barra muda desconcierta.
        switch (s.labelContent) {
            case "progress":
                if (!this.modelo?.escalaProgreso) return t.nombre;
                return t.progreso === null ? "" : Math.round(Math.max(0, Math.min(1, t.progreso)) * 100) + "%";
            case "resource":
                if (!this.roleBound("resource")) return t.nombre;
                return this.recurso[t.fila] ?? "";
            case "dates": return t.inicio !== null && t.fin !== null ? `${textoFecha(t.inicio, this.locale, "short")} – ${textoFecha(t.fin, this.locale, "short")}` : "";
            default: return t.nombre;
        }
    }

    /** Etiqueta completa o ninguna (sin "…" a medias): a la derecha si cabe; si no, dentro; si no, se retira. */
    private etiqueta(g: SVGGElement, t: Tarea, x0: number, xFin: number, cy: number, s: Settings, color: string, font: string, hito: boolean, ancho = 0): void {
        if (s.labelPos === "off") return;
        const txt = hito ? t.nombre : this.textoEtiqueta(t, s);
        if (!txt) return;
        const px = this.px, hc = this.hc();
        const w = this.medir(txt, px.bar, s.barFont, s.barBold);
        const gap = 4;
        // Con flechas, la etiqueta de la derecha deja sitio al tramo que sale del fin de la barra.
        const gapDer = this.proActive && s.depShow && this.modelo!.enlaces.length ? 12 : gap;
        const caeDerecha = xFin + gapDer + w <= this.chartW;
        const caeDentro = !hito && ancho >= w + gap * 2;
        let x: number, fill: string;
        const pos = s.labelPos;
        // Dentro: tinta sobre el color pleno solo si el tramo hecho cubre el texto; si no, va sobre el tinte claro.
        const hecho = hito ? 0 : Math.max(0, Math.min(1, t.progreso ?? 1)) * ancho;
        if ((pos === "auto" || pos === "right") && caeDerecha) { x = xFin + gapDer; fill = s.barLabelColor || this.inkMain(); }
        else if ((pos === "auto" || pos === "inside") && caeDentro) { x = x0 + gap; fill = s.barLabelColor || (hc.on ? hc.fg : hecho >= w + gap * 2 ? autoInk(color) : this.inkMain()); }
        // A la izquierda solo sin flechas: ahí entran las dependencias y la etiqueta se montaba sobre ellas.
        else if (pos === "auto" && gapDer === gap && x0 - gap - w >= 0) { x = x0 - gap - w; fill = s.barLabelColor || this.inkMain(); }
        else return;
        const te = el("text", { x, y: cy, "dominant-baseline": "central", fill, "font-size": px.bar, "font-family": font, "font-weight": s.barBold ? 600 : 400, class: "tcg-lbl" }, g);
        te.textContent = txt;
        this.subSelectable(te, "bars", this.t("Obj_bars", "Bars"), powerbi.visuals.SubSelectionStylesType.Text);
    }

    /** Flechas fin→inicio; las que tocan filas fuera de la franja pintada se dibujan igual (el SVG las recorta). */
    private pintarEnlaces(chart: SVGGElement, posY: Map<string, number>, yIni: number, yFin: number, s: Settings): void {
        const e = this.escala!, hc = this.hc();
        const color = hc.on ? hc.fg : (s.depColor || this.inkDim());
        const roto = hc.on ? hc.fg : s.depBroken;
        const defs = el("defs", {}, chart);
        const flecha = (id: string, c: string) => {
            const m = el("marker", { id, viewBox: "0 0 6 6", refX: 5, refY: 3, markerWidth: 6, markerHeight: 6, orient: "auto" }, defs);
            el("path", { d: "M0,0 L6,3 L0,6 Z", fill: c }, m);
        };
        const uid = "tcg" + this.uidMarcas;
        flecha(uid + "a", color); flecha(uid + "b", roto); flecha(uid + "c", hc.on ? hc.fg : s.critColor);
        const g = el("g", { class: "tcg-deps", "pointer-events": "none" }, chart);
        for (const l of this.modelo!.enlaces) {
            const ya = posY.get(l.desde.clave), yb = posY.get(l.hasta.clave);
            if (ya === undefined || yb === undefined) continue;              // fila plegada: no se dibuja
            if (Math.max(ya, yb) < yIni - this.rowH || Math.min(ya, yb) > yFin + this.rowH) continue;
            if (l.desde.fin === null || l.hasta.inicio === null) continue;
            const xa = e.x(l.desde.fin + 1), xb = e.x(l.hasta.inicio);
            const critico = this.criticaVisible && this.esCritica(l.desde) && this.esCritica(l.hasta);
            const c = l.incumplido ? roto : critico ? (hc.on ? hc.fg : s.critColor) : color;
            const r = 6;
            const d = xb - xa >= r * 2
                ? `M${xa},${ya} H${xa + r} V${yb} H${xb - 1}`
                : `M${xa},${ya} H${xa + r} V${ya + (yb > ya ? this.rowH / 2 : -this.rowH / 2)} H${xb - r} V${yb} H${xb - 1}`;
            el("path", { d, fill: "none", stroke: c, "stroke-width": l.incumplido || critico ? 1.6 : 1, "stroke-dasharray": l.incumplido ? "4 2" : "", "marker-end": `url(#${uid}${l.incumplido ? "b" : critico ? "c" : "a"})` }, g);
        }
    }

    private renderLegend(on: boolean, s: Settings): void {
        const L = this.legendEl;
        while (L.firstChild) L.removeChild(L.firstChild);
        L.style.display = on ? "" : "none";
        if (!on) return;
        const px = this.px;
        L.style.fontSize = px.leg + "px";
        L.style.fontFamily = fontStack(s.legFont || this.curLook?.font || "");
        L.style.color = s.legColor || this.inkDim();
        L.style.height = Math.ceil(px.leg * 2) + "px";
        this.subSelectable(L, "legend", this.t("Obj_legend", "Legend"), powerbi.visuals.SubSelectionStylesType.Text);
        for (const nombre of (this.reglas.some(r => !!r) || this.hc().on) ? [] : this.leyenda) {
            const it = document.createElement("span");
            it.className = "tcg-leg-item";
            const sw = document.createElement("i");
            const fake = { fila: this.leyendaDeFila.indexOf(nombre) } as Tarea;
            sw.style.background = this.colorBarra(fake, s);
            it.appendChild(sw);
            it.appendChild(document.createTextNode(nombre));
            L.appendChild(it);
        }
        if (this.criticaVisible) {
            const it = document.createElement("span");
            it.className = "tcg-leg-item";
            const sw = document.createElement("i");
            sw.style.background = "transparent";
            sw.style.border = "2px solid " + (this.hc().on ? this.hc().fg : s.critColor);
            sw.style.boxSizing = "border-box";
            it.appendChild(sw);
            it.appendChild(document.createTextNode(this.t("UI_CriticalPath", "Critical path")));
            L.appendChild(it);
        }
    }

    private footH = 0;
    private pintarPie(W: number, footH: number, s: Settings): void {
        this.footH = footH;
        const F = this.footEl;
        F.style.display = s.footer ? "" : "none";
        const px = this.px;
        const desborda = this.filas.length * this.rowH > this.bodyH + 1;
        // Guía de exportación: solo al editar, con scroll. La exportación es una foto del visual (comprobado).
        this.guideLine.style.display = s.exportGuide && this.isEditing() && desborda ? "" : "none";
        if (this.guideLine.style.display === "") {
            this.guideLine.style.bottom = footH + "px";
            this.guideLine.textContent = s.fitToFrame
                ? this.t("UI_ExportGuidePaused", "Rows below this line won't appear in PowerPoint or PDF. Collapse groups to fit.")
                : this.t("UI_ExportGuide", "Rows below this line won't appear in PowerPoint or PDF. Turn on Fit to frame.");
            this.guideLine.style.fontSize = Math.max(px.min, px.foot) + "px";
        }
        if (!s.footer) return;
        const m = this.modelo!;
        const nLate = vencidas(m, this.corte).length;
        const partes = [
            (this.hayCorte ? this.t("UI_Status", "Status") : this.t("UI_Today", "Today")) + " " + textoFecha(this.corte, this.locale),
            this.t("UI_NTasks", "{0} tasks").replace("{0}", String(m.cuentas.tareas)),
        ];
        if (m.cuentas.hitos) partes.push(this.t("UI_NMilestones", "{0} milestones").replace("{0}", String(m.cuentas.hitos)));
        if (s.markLate && nLate) partes.push(this.t("UI_NLate", "{0} late").replace("{0}", String(nLate)));
        if (this.planVisible && m.raiz.desvio !== null) {
            // El veredicto en una línea: días de retraso del final y, con Work, horas de trabajo atrasadas.
            const h = this.horasAtrasadas(m.raiz);
            partes.push(this.textoRetraso(m.raiz.desvio) + (h ? " · " + this.t("UI_HoursBehind", "{0} behind").replace("{0}", h) : ""));
        }
        if (this.truncatedAt) partes.push(this.t("UI_Truncated", "Showing the first {0} rows Power BI sent.").replace("{0}", String(this.truncatedAt)));
        if (m.cuentas.sinEsfuerzo) partes.push(this.t("UI_NNoWork", "{0} without Work (weight 0)").replace("{0}", String(m.cuentas.sinEsfuerzo)));
        if (this.statusNoFecha) partes.push(this.t("UI_StatusNotDate", "Status date must be a Date column"));
        if (this.seleccionLocal) partes.unshift(this.t("UI_SelTooBig", "{0} tasks selected: too many to filter the page, marked only here").replace("{0}", String(this.seleccionLocal.size)));
        if (this.planNoFecha && this.proActive) partes.push(this.t("UI_PlanNotDate", "Baseline must be a Date column"));
        if (m.cuentas.sinFechas) partes.push(this.t("UI_NNoDates", "{0} without dates").replace("{0}", String(m.cuentas.sinFechas)));
        if (m.cuentas.unaFecha) partes.push(this.t("UI_NOneDate", "{0} with only one date").replace("{0}", String(m.cuentas.unaFecha)));
        if (m.cuentas.finAntesInicio) partes.push(this.t("UI_NReversed", "{0} end before start").replace("{0}", String(m.cuentas.finAntesInicio)));
        if (m.cuentas.progresoMezclado) partes.push(this.t("UI_NMixedPct", "% Complete mixes 0–1 and 0–100 ({0} read as 0–100)").replace("{0}", String(m.cuentas.progresoMezclado)));
        if (m.cuentas.progresoFueraRango) partes.push(this.t("UI_NBadPct", "{0} % out of range").replace("{0}", String(m.cuentas.progresoFueraRango)));
        if (m.cuentas.duplicadas) partes.push(this.t("UI_NDup", "{0} repeated names: add Task ID").replace("{0}", String(m.cuentas.duplicadas)));
        if (m.conHora) partes.push(this.t("UI_Hours", "times ignored (whole days)"));
        if (this.proActive && m.predecesorasNoEncontradas) partes.push(this.t("UI_NHiddenPred", "{0} predecessors not in view").replace("{0}", String(m.predecesorasNoEncontradas)));
        if (s.fitToFrame && this.desplegadoAMano && desborda) partes.push(this.t("UI_FitPaused", "Fit to frame paused: a group was expanded by hand"));
        if (this.plegadoParaCaber) partes.push(this.plegadoParaCaber === 1 ? this.t("UI_Folded1", "1 group folded to fit")
            : this.t("UI_Folded", "{0} groups folded to fit").replace("{0}", String(this.plegadoParaCaber)));
        F.textContent = partes.join(" · ");
        F.title = partes.join("\n");
        F.style.height = footH + "px";
        F.style.lineHeight = footH + "px";
        F.style.fontSize = px.foot + "px";
        F.style.fontFamily = fontStack(s.footFont || this.curLook?.font || "");
        F.style.color = s.footColor || this.inkDim();
        this.subSelectable(F, "footer", this.t("Obj_footer", "Status footer"), powerbi.visuals.SubSelectionStylesType.Text);
        void W;
    }

    private mensaje(p: string, w: number, h: number): void {
        this.landingEl.style.display = "none";
        const M = this.msgEl;
        M.style.display = "flex";
        M.style.color = this.inkDim();
        const txt = p === "empty" ? this.t("UI_Empty", "No tasks for the current filters.")
            : p === "noTask" ? this.t("UI_NeedTask", "Add Task to draw the plan: one row per task.")
            : p === "noDates" ? this.t("UI_NeedDates", "Add Start and End (or Duration).")
            : this.t("UI_NotDate", "Start and End must be Date columns. Change the column type to Date in Power Query or the model; a number would be summed.");
        M.textContent = txt;
        M.style.fontSize = Math.max(11, Math.min(14, Math.min(w, h) / 22)) + "px";
    }

    private landing(w: number, h: number): void {
        const el2 = this.landingEl;
        while (el2.firstChild) el2.removeChild(el2.firstChild);
        el2.style.display = "flex";
        const size = (w >= 520 && h >= 300) ? "l" : (w >= 300 && h >= 180) ? "m" : "s";
        el2.className = "tcg-landing tcg-landing-" + size;
        const hc = this.hc();
        const mk = (tag: string, cls?: string, text?: string): HTMLElement => {
            const n = document.createElement(tag);
            if (cls) n.className = cls;
            if (text !== undefined) n.textContent = text;
            if (hc.on) n.style.color = hc.fg;
            return n;
        };
        const T = (k: string, d: string) => this.t(k, d);
        const box = mk("div", "tcg-l-box");
        el2.appendChild(box);
        box.appendChild(mk("div", "tcg-l-title", "Gantt Chart by TCViz"));
        if (size !== "s") box.appendChild(mk("div", "tcg-l-tag", T("Landing_Tagline", "Is the plan on track — and does it fit on the slide?")));
        const steps = mk("ol", "tcg-l-steps");
        const step = (well: string, txt: string) => { const li = mk("li"); li.appendChild(mk("strong", undefined, well)); li.appendChild(document.createTextNode(" · " + txt)); steps.appendChild(li); };
        step(T("Role_task", "Task") + " + " + T("Role_taskId", "Task ID"), T("Landing_Step1", "one row per task; the ID keeps tasks with the same name apart"));
        step(T("Role_start", "Start") + " + " + T("Role_end", "End"), T("Landing_Step2", "Date columns; End is inclusive"));
        if (size !== "s") step(T("Role_group", "Group"), T("Landing_Step3", "optional: project, phase… as collapsible summary rows"));
        box.appendChild(steps);
        const enlaces: [string, string][] = [[T("Landing_Guide", "Guide"), URL_GUIDE], [T("Landing_Video", "Video"), URL_VIDEO]];
        for (const [texto, url] of enlaces) {
            const a = mk("a", "tcg-l-a", texto) as HTMLAnchorElement;
            a.href = url; a.tabIndex = 0;
            const open = (e: Event) => { e.preventDefault(); e.stopPropagation(); this.host.launchUrl(url); };
            a.addEventListener("click", open);
            a.addEventListener("keydown", (e: KeyboardEvent) => { if (e.key === "Enter" || e.key === " ") open(e); });
            box.appendChild(a);
        }
        if (size === "l" && !this.isPro) {
            const pro = mk("div", "tcg-l-pro");
            pro.appendChild(mk("span", "tcg-l-chip", "Pro"));
            pro.appendChild(mk("span", undefined, T("Landing_Pro", "Dependencies with broken-link check, plan vs actual, extra grid columns and style templates.")));
            box.appendChild(pro);
        }
        void URL_PRODUCT;
    }

    private renderWatermark(W: number, H: number): void {
        const wanted = this.isPreview() ? this.attemptedPro() : [];
        const hc = this.hc();
        renderProWatermark(this.watermarkEl, wanted.length ? {
            width: W, height: H, title: this.t("UI_ProPreview", "Pro preview"), features: wanted.map(x => x.label),
            highContrast: hc.on ? { foreground: hc.fg, background: hc.bg } : null,
        } : null);
    }

    // ── Interacción ───────────────────────────────────────────────────────────

    /** Claves de las tareas de una fila: la tarea, o todas las del grupo. */
    private clavesDe(f: Fila): string[] {
        if (f.tipo === "t") return [f.t!.clave];
        const out: string[] = [];
        const walk = (g: Grupo) => { for (const t of g.tareas) out.push(t.clave); g.grupos.forEach(walk); };
        walk(f.g!);
        return out;
    }

    /** Menú contextual de Power BI de una fila: con identidad si es una tarea (o un grupo de una sola). */
    private menuDe(f: Fila | undefined, x: number, y: number): void {
        const claves = f ? this.clavesDe(f) : [];
        const t = claves.length === 1 ? this.tareaPorClave.get(claves[0]) : undefined;
        this.selectionManager.showContextMenu(t ? this.idsDeFila[t.fila] : ({} as ISelectionId), { x, y });
    }

    private tareasSeleccionadas(): Set<string> {
        if (this.seleccionLocal) return this.seleccionLocal;
        const own = this.selectionManager.getSelectionIds() as ISelectionId[];
        const sel = own.length ? own : this.restoredIds;
        const out = new Set<string>();
        for (const id of sel) {
            const k = this.claveDeId.get(this.keyOf(id));
            if (k) { out.add(k); continue; }
            const igual = (x: any) => !!(x?.equals?.(id) || (id as any)?.equals?.(x) || (id as any)?.includes?.(x, true) || x?.includes?.(id, true));
            this.modelo?.tareas.forEach(t => { if (igual(this.idsDeFila[t.fila])) out.add(t.clave); });
        }
        return out;
    }

    /** Clic: la selección completa se calcula aquí y se pasa entera (con lista, select no alterna). */
    private seleccionar(f: Fila, multi: boolean): void {
        if (!this.canInteract) return;
        const claves = this.clavesDe(f);
        if (!claves.length) return;
        const actual = this.tareasSeleccionadas();      // antes de olvidar lo restaurado por un marcador
        this.restoredIds = [];
        let sig: Set<string>;
        if (multi) {
            sig = new Set(actual);
            const todos = claves.every(k => actual.has(k));
            claves.forEach(k => todos ? sig.delete(k) : sig.add(k));
        } else {
            sig = actual.size === claves.length && claves.every(k => actual.has(k)) ? new Set() : new Set(claves);
        }
        const habiaLocal = !!this.seleccionLocal;
        this.seleccionLocal = sig.size > MAX_IDS ? sig : null;
        const lista: ISelectionId[] = [];
        if (!this.seleccionLocal) sig.forEach(k => { const t = this.tareaPorClave.get(k); if (t) lista.push(this.idsDeFila[t.fila]); });
        (lista.length ? this.selectionManager.select(lista, false) : this.selectionManager.clear()).then(() => this.paintSelection());
        if (habiaLocal || this.seleccionLocal) this.repintarPie();
    }

    private limpiarSeleccion(): void {
        const habiaLocal = !!this.seleccionLocal;
        this.seleccionLocal = null;
        this.restoredIds = [];
        this.selectionManager.clear().then(() => this.paintSelection());
        if (habiaLocal) this.repintarPie();
    }

    private repintarPie(): void {
        if (this.modelo && this.lastOptions) this.pintarPie(this.lastOptions.viewport.width, this.footH, this.effective());
    }

    private paintSelection(): void {
        if (!this.modelo) return;
        const sel = this.tareasSeleccionadas();
        const haySel = sel.size > 0;
        const hayHl = this.modelo.hayResalte;
        this.bodySvg.querySelectorAll<SVGGElement>("g[data-k]").forEach(g => {
            const k = g.getAttribute("data-k") || "";
            const f = this.filas.find(x => x.key === k);
            if (!f) return;
            let on = true, contorno = false;
            if (f.tipo === "t") {
                if (haySel) on = sel.has(f.t!.clave);
                if (hayHl && !f.t!.resaltada) on = false;
            } else {
                const n = this.contarSel(f.g!, sel);
                if (haySel) on = n > 0;
                if (hayHl) { on = on && f.g!.resaltados > 0; contorno = f.g!.resaltados > 0; }
            }
            g.querySelectorAll(".tcg-bar,.tcg-lbl").forEach(b => b.setAttribute("opacity", on ? "1" : "0.3"));
            g.classList.toggle("tcg-hl", contorno);
            g.setAttribute("aria-selected", haySel && on ? "true" : "false");
        });
        this.bindRows();
    }

    private contarSel(g: Grupo, sel: Set<string>): number {
        let n = 0;
        for (const t of g.tareas) if (sel.has(t.clave)) n++;
        for (const h of g.grupos) n += this.contarSel(h, sel);
        return n;
    }

    /** Eventos de las filas pintadas; una sola parada de Tab (la fila con foco o la primera). */
    private bindRows(): void {
        const rows = Array.from(this.bodySvg.querySelectorAll<SVGGElement>("g[data-k]"));
        for (const g of rows) {
            if ((g as any)._tcg) continue;
            (g as any)._tcg = true;
            const key = g.getAttribute("data-k") || "";
            const fila = () => this.filas.find(x => x.key === key);
            g.addEventListener("click", (e) => {
                if (this.formatMode) return;
                e.stopPropagation();
                this.keyboardNav = false;
                this.focusKey = key;
                const f = fila(); if (f) this.seleccionar(f, e.ctrlKey || e.metaKey);
            });
            g.addEventListener("contextmenu", (e) => {
                if (this.formatMode) return;
                e.preventDefault(); e.stopPropagation();
                if (!this.canInteract) return;
                this.menuDe(fila(), e.clientX, e.clientY);
            });
            g.addEventListener("mousemove", (e) => { const f = fila(); if (f) this.tooltip(f, e.clientX, e.clientY); });
            g.addEventListener("mouseleave", () => this.host.tooltipService.hide({ immediately: false, isTouchEvent: false }));
            g.addEventListener("keydown", (e: KeyboardEvent) => this.teclado(e, key));
            g.addEventListener("focus", () => { const r = g.getBoundingClientRect(); const f = fila(); if (f) this.tooltip(f, r.left + Math.min(r.width / 2, 200), r.top); });
            g.addEventListener("blur", () => this.host.tooltipService.hide({ immediately: true, isTouchEvent: false }));
        }
        const actual = rows.find(r => r.getAttribute("data-k") === this.focusKey) || rows.find(r => r.getAttribute("tabindex") === "0") || rows[0];
        rows.forEach(r => r.setAttribute("tabindex", r === actual ? "0" : "-1"));
        // Solo si el foco ya estaba aquí: un repintado por datos nuevos no se lo quita a otro visual.
        if (this.keyboardNav && actual && (this.teniaFoco || this.root.contains(document.activeElement)) && document.activeElement !== actual) actual.focus();
        this.teniaFoco = false;
    }

    private teclado(e: KeyboardEvent, key: string): void {
        if (this.formatMode) return;
        this.keyboardNav = true;
        const i = this.filas.findIndex(f => f.key === key);
        if (i < 0) return;
        const f = this.filas[i];
        const ir = (j: number) => {
            const k = Math.max(0, Math.min(this.filas.length - 1, j));
            this.focusKey = this.filas[k].key;
            const y = k * this.rowH;
            if (y < this.body.scrollTop) this.body.scrollTop = y;
            else if (y + this.rowH > this.body.scrollTop + this.bodyH) this.body.scrollTop = y + this.rowH - this.bodyH;
            this.pintarFilas(true);
        };
        let ok = true;
        switch (e.key) {
            case "ArrowDown": ir(i + 1); break;
            case "ArrowUp": ir(i - 1); break;
            case "Home": ir(0); break;
            case "End": ir(this.filas.length - 1); break;
            case "PageDown": ir(i + Math.max(1, Math.floor(this.bodyH / this.rowH) - 1)); break;
            case "PageUp": ir(i - Math.max(1, Math.floor(this.bodyH / this.rowH) - 1)); break;
            case "ArrowRight": if (f.tipo === "g" && (this.plegados.has(f.g!.clave) || this.plegadoEnVista(f.g!.clave))) this.toggle(f.g!.clave); else ir(i + 1); break;
            case "ArrowLeft":
                if (f.tipo === "g" && !this.plegados.has(f.g!.clave) && !this.plegadoEnVista(f.g!.clave)) this.toggle(f.g!.clave);
                else { for (let j = i - 1; j >= 0; j--) if (this.filas[j].tipo === "g" && this.filas[j].nivel < f.nivel) { ir(j); break; } }
                break;
            case "Enter": case " ": this.seleccionar(f, e.ctrlKey || e.metaKey); break;
            case "Escape": if (this.canInteract) this.limpiarSeleccion(); break;
            case "ContextMenu": case "F10":
                if (e.key === "F10" && !e.shiftKey) { ok = false; break; }
                if (this.canInteract) {
                    const g = this.bodySvg.querySelector(`g[data-k="${CSS.escape(key)}"]`);
                    const r = g?.getBoundingClientRect();
                    this.menuDe(f, r ? r.left + 40 : 0, r ? r.top : 0);
                }
                break;
            default: ok = false;
        }
        if (ok) { e.preventDefault(); e.stopPropagation(); }
    }

    /** Plan y retraso en días; en los grupos, además, las horas atrasadas (solo con Work). Nada más: se lee de un vistazo. */
    private tooltipPlan(items: powerbi.extensibility.VisualTooltipDataItem[], pi: Dia | null, pf: Dia | null, d: number | null, hito: boolean, g: Grupo | null = null): void {
        if (!this.planVisible || (pi === null && pf === null)) return;
        const fecha = (x: Dia | null) => x === null ? "—" : textoFecha(x, this.locale);
        if (hito) items.push({ displayName: this.t("UI_PlanDate", "Planned date"), value: fecha(pi ?? pf) });
        else {
            items.push({ displayName: this.t("UI_PlanStart", "Planned start"), value: fecha(pi) });
            items.push({ displayName: this.t("UI_PlanEnd", "Planned end"), value: fecha(pf) });
        }
        if (d !== null) items.push({ displayName: this.t("UI_Slip", "Slip"), value: this.textoRetraso(d) });
        const h = g ? this.horasAtrasadas(g) : null;
        if (h !== null) items.push({ displayName: this.t("UI_WorkBehind", "Work behind plan"), value: h });
    }

    /** "17 days behind plan" / "3 days ahead of plan" / "On plan". */
    private textoRetraso(d: number): string {
        return d === 0 ? this.t("UI_OnPlan", "On plan")
            : d > 0 ? this.t("UI_SlipLate", "{0} days behind plan").replace("{0}", String(d))
            : this.t("UI_SlipEarly", "{0} days ahead of plan").replace("{0}", String(-d));
    }

    /** Trabajo por detrás del plan a la fecha de corte, en las unidades de Work ("184 h"); null sin Work o sin atraso. */
    private horasAtrasadas(g: Grupo): string | null {
        if (this.modelo?.ponderacion !== "work") return null;
        const av = avanceFrentePlan(g, this.corte);
        if (!av) return null;
        const dif = (av.esperado - av.hecho) * av.peso;
        if (dif < 0.5) return null;
        return Math.round(dif).toLocaleString(this.locale) + " " + this.nombres.work;
    }

    private tooltip(f: Fila, x: number, y: number): void {
        const items: powerbi.extensibility.VisualTooltipDataItem[] = [];
        const fecha = (d: Dia | null) => d === null ? "—" : textoFecha(d, this.locale);
        const pct = (p: number | null) => p === null ? "" : (Math.round(Math.max(0, Math.min(1, p)) * 1000) / 10).toLocaleString(this.locale) + "%";
        if (f.tipo === "g") {
            const g = f.g!;
            items.push({ displayName: this.nombres.groups[g.nivel] || this.t("Role_group", "Group"), value: g.nombre });
            items.push({ displayName: this.nombres.start, value: fecha(g.inicio) });
            items.push({ displayName: this.nombres.end, value: fecha(g.fin) });
            if (g.inicio !== null && g.fin !== null) items.push({ displayName: this.t("UI_Duration", "Duration"), value: this.t("UI_DaysIncl", "{0} days (end included)").replace("{0}", String(duracion(g.inicio, g.fin))) });
            if (g.progreso !== null) items.push({ displayName: this.nombres.progress, value: pct(g.progreso) + " " + (this.modelo!.ponderacion === "work"
                ? this.t("UI_WeightedWork", "(weighted by {0})").replace("{0}", this.nombres.work) : this.t("UI_Weighted", "(weighted by duration)")) });
            items.push({ displayName: this.t("UI_Tasks", "Tasks"), value: String(g.nTareas) });
            this.tooltipPlan(items, g.planInicio, g.planFin, g.desvio, false, g);
        } else {
            const t = f.t!;
            t.ruta.forEach((r, i) => items.push({ displayName: this.nombres.groups[i] || "", value: r }));
            items.push({ displayName: this.nombres.task, value: t.nombre });
            if (t.hito) items.push({ displayName: this.t("Role_milestone", "Milestone"), value: fecha(t.inicio) });
            else {
                items.push({ displayName: this.nombres.start, value: fecha(t.inicio) });
                items.push({ displayName: this.nombres.end, value: fecha(t.fin) });
                if (t.inicio !== null && t.fin !== null && t.fin >= t.inicio) items.push({ displayName: this.t("UI_Duration", "Duration"), value: this.t("UI_DaysIncl", "{0} days (end included)").replace("{0}", String(duracion(t.inicio, t.fin))) });
            }
            if (t.progreso !== null) items.push({ displayName: this.nombres.progress, value: pct(t.progreso) });
            this.tooltipPlan(items, t.planInicio, t.planFin, t.desvio, t.hito);
            const rec = this.recurso[t.fila];
            if (rec) items.push({ displayName: this.nombres.resource, value: rec });
            if (this.proActive && t.predecesoras.length) items.push({ displayName: this.t("Role_predecessors", "Predecessors"), value: t.predecesoras.join(", ") });
            if (this.criticaVisible && t.holgura !== null)
                items.push({ displayName: this.t("UI_Slack", "Slack"), value: t.holgura <= 0
                    ? this.t("UI_SlackCritical", "None: on the critical path (a day late here delays the finish)")
                    : this.t("UI_SlackDays", "{0} days before it delays the finish").replace("{0}", String(t.holgura)) });
            for (const tp of this.tips[t.fila] || []) items.push({ displayName: tp.name, value: tp.value });
            const late = t.fin !== null && t.fin < this.corte && t.progreso !== null && t.progreso < 0.9999;
            if (late) items.push({ displayName: "!", value: this.t("UI_Late", "Late: ended {0} days before the status date").replace("{0}", String(this.corte - t.fin!)) });
            const av: Record<string, string> = {
                sinFechas: this.t("UI_AvNoDates", "No dates"), unaFecha: this.t("UI_AvOneDate", "Only one date: add the missing Start or End"), finAntesInicio: this.t("UI_AvReversed", "End is before start (not swapped)"),
                progresoFueraRango: this.t("UI_AvBadPct", "% out of range"), progresoMezclado: this.t("UI_AvMixedPct", "Read as 0–100: the column mixes 0–1 and 0–100"), duplicada: this.t("UI_AvDup", "Same name in the same group: add Task ID"),
            };
            for (const a of t.avisos) if (av[a]) items.push({ displayName: "⚠", value: av[a] });
        }
        this.host.tooltipService.show({ dataItems: items as any, identities: f.tipo === "t" ? [this.idsDeFila[f.t!.fila]] : [], coordinates: [x, y], isTouchEvent: false });
    }

    // ── Licencia ──────────────────────────────────────────────────────────────

    private requestLicense(): void {
        if (this.licenseRequested) return;
        this.licenseRequested = true;
        try {
            const lm: any = (this.host as any).licenseManager;
            if (!lm) { this.licenseEnvUnsupported = true; this.licenseResolved = true; return; }
            lm.getAvailableServicePlans().then(
                (r: any) => {
                    if (r?.isLicenseUnsupportedEnv === true || r?.isLicenseInfoAvailable === false) this.licenseEnvUnsupported = true;
                    const plans: any[] = r?.plans ?? [];
                    if (plans.some(p => isOurPaidPlan(p.spIdentifier) && (p.state === STATE_ACTIVE || p.state === STATE_WARNING))) this.isPro = true;
                    this.licenseResolved = true;
                    this.refreshAfterLicense();
                },
                () => { this.licenseEnvUnsupported = true; this.licenseResolved = true; this.refreshAfterLicense(); });
        } catch {
            this.licenseEnvUnsupported = true; this.licenseResolved = true;
        }
    }

    private refreshAfterLicense(): void {
        if (this.destroyed || !this.lastOptions) return;
        this.draw();
    }

    private cancelLicenseIcon(): void {
        if (this.licenseIconTimer !== null) { window.clearTimeout(this.licenseIconTimer); this.licenseIconTimer = null; }
    }

    private clearLicenseNotice(): void {
        this.lastBlockedNotice = "";
        this.cancelLicenseIcon();
        if (!this.licenseIconShown) return;
        this.licenseIconShown = false;
        try { (this.host as any).licenseManager?.clearLicenseNotification?.(); } catch { /* best-effort */ }
    }

    /** Avisos de Power BI, nunca una interfaz de licencias propia: banner con la función y, ~10 s después, Upgrade. */
    private notifyProFeatureBlocked(): void {
        const lm: any = (this.host as any).licenseManager;
        if (!lm) return;
        if (this.isPro) { this.clearLicenseNotice(); return; }
        const wanted = this.attemptedPro();
        if (!wanted.length) { this.clearLicenseNotice(); return; }
        if (!this.licenseResolved || this.licenseEnvUnsupported) return;
        const signature = (this.isPreview() ? "p|" : "b|") + wanted.map(w => w.id).join("|") + "|" + JSON.stringify(this.lastDv?.metadata?.objects?.style ?? {});
        if (signature === this.lastBlockedNotice) return;
        this.lastBlockedNotice = signature;
        this.licenseIconShown = true;
        const list = wanted.map(w => w.label).join(", ");
        const msg = (this.isPreview()
            ? this.t("UI_NoticePreview", "Gantt: {0} — part of the Pro plan, shown here as a watermarked preview. Reading view shows the free result.")
            : this.t("UI_NoticeBlocked", "Gantt: {0} — part of the Pro plan. Get a licence to enable it.")).replace("{0}", list);
        const show = () => {
            try { lm.notifyFeatureBlocked?.(msg.slice(0, 500)); } catch { /* best-effort */ }
            this.cancelLicenseIcon();
            this.licenseIconTimer = window.setTimeout(() => {
                this.licenseIconTimer = null;
                if (this.destroyed || this.isPro || !this.licenseIconShown) return;
                try { lm.notifyLicenseRequired?.(NOTIFY_GENERAL); } catch { /* best-effort */ }
            }, 10500);
        };
        let cleared: any;
        try { cleared = lm.clearLicenseNotification?.(); } catch { /* best-effort */ }
        if (cleared && typeof cleared.then === "function") cleared.then(show, show); else show();
    }

    // ── Formato desde el lienzo (on-object) ───────────────────────────────────

    private subSelectable(e: Element, objectName: string, displayName: string, type: powerbi.visuals.SubSelectionStylesType): void {
        if (!this.formatMode) { e.classList.remove(HtmlSubSelectableClass); return; }
        e.classList.add(HtmlSubSelectableClass);
        e.setAttribute(SubSelectableObjectNameAttribute, objectName);
        e.setAttribute(SubSelectableDisplayNameAttribute, displayName);
        e.setAttribute(SubSelectableTypeAttribute, String(type));
    }

    private updateOutlines(options: VisualUpdateOptions): void {
        if (!this.formatMode) return;
        const subs = (options as any).subSelections as powerbi.visuals.CustomVisualSubSelection[] | undefined;
        this.subSelectionHelper.updateOutlinesFromSubSelections(subs ?? [], true);
    }

    private getSubSelectionStyles(subs: powerbi.visuals.CustomVisualSubSelection[]): powerbi.visuals.SubSelectionStyles | undefined {
        const name = subs[0]?.customVisualObjects[0]?.objectName;
        const ref = (objectName: string, propertyName: string, label: string) => ({ reference: { objectName, propertyName }, label });
        const texto = (obj: string, color = "color", bold?: string) => ({ type: powerbi.visuals.SubSelectionStylesType.Text,
            fontFamily: ref(obj, "fontFamily", this.t(`Prop_${obj}_fontFamily`, "Font")),
            fontSize: ref(obj, "fontSize", this.t(`Prop_${obj}_fontSize`, "Text size")),
            fontColor: ref(obj, color, this.t(`Prop_${obj}_${color}`, "Text color")),
            ...(bold ? { bold: ref(obj, bold, this.t(`Prop_${obj}_${bold}`, "Bold")) } : {}) }) as any;
        switch (name) {
            case "timeline": return texto("timeline", "color", "bold");
            case "grid": return texto("grid", "color", "headerBold");
            case "bars": return texto("bars", "labelColor", "bold");
            case "legend": return texto("legend");
            case "footer": return texto("footer");
            case "background": return { type: powerbi.visuals.SubSelectionStylesType.Shape, fill: ref("background", "color", this.t("Prop_background_color", "Color")) } as any;
        }
        return undefined;
    }

    private getSubSelectionShortcuts(subs: powerbi.visuals.CustomVisualSubSelection[]): powerbi.visuals.VisualSubSelectionShortcuts | undefined {
        const name = subs[0]?.customVisualObjects[0]?.objectName;
        const id = (objectName: string, propertyName: string) => ({ objectName, propertyName });
        const nav = (card: string, label: string) => ({ type: powerbi.visuals.VisualShortcutType.Navigate, destinationInfo: { cardUid: "Visual-" + card + "_card" }, label });
        const reset = (obj: string, props: string[]) => ({ type: powerbi.visuals.VisualShortcutType.Reset, relatedResetFormattingIds: props.map(p => id(obj, p)) });
        switch (name) {
            case "timeline": return [reset("timeline", ["fontFamily", "fontSize", "color", "bold"]), { type: powerbi.visuals.VisualShortcutType.Picker, ...id("timeline", "unit"), label: this.t("Prop_timeline_unit", "Unit") }, nav("timeline", this.t("Obj_timeline", "Time scale"))] as any;
            case "grid": return [reset("grid", ["fontFamily", "fontSize", "color", "headerBold"]), nav("grid", this.t("Obj_grid", "Grid"))] as any;
            case "bars": return [reset("bars", ["fontFamily", "fontSize", "labelColor", "bold"]), { type: powerbi.visuals.VisualShortcutType.Picker, ...id("bars", "labelPosition"), label: this.t("Prop_bars_labelPosition", "Label") }, nav("bars", this.t("Obj_bars", "Bars"))] as any;
            case "legend": return [{ type: powerbi.visuals.VisualShortcutType.Toggle, ...id("legend", "show"), relatedToggledFormattingIds: [id("legend", "show")], disabledLabel: this.t("UI_HideLegend", "Hide legend"), enabledLabel: this.t("UI_ShowLegend", "Show legend") }, nav("legend", this.t("Obj_legend", "Legend"))] as any;
            case "footer": return [{ type: powerbi.visuals.VisualShortcutType.Toggle, ...id("footer", "show"), relatedToggledFormattingIds: [id("footer", "show")], disabledLabel: this.t("UI_HideFooter", "Hide footer"), enabledLabel: this.t("UI_ShowFooter", "Show footer") }, nav("footer", this.t("Obj_footer", "Status footer"))] as any;
            case "background": return [reset("background", ["color"]), nav("background", this.t("Obj_background", "Background"))] as any;
        }
        return undefined;
    }

    // ── Panel de formato ──────────────────────────────────────────────────────

    public getFormattingModel(): powerbi.visuals.FormattingModel {
        const s = this.s;
        const T = (k: string, fb: string) => this.t(k, fb);
        const d = (obj: string, prop: string) => ({ objectName: obj, propertyName: prop });
        const name = (obj: string, prop: string, fb: string) => T(`Prop_${obj}_${prop}`, fb);
        const num = (obj: string, prop: string, fb: string, v: number) => ({ uid: `${obj}_${prop}`, displayName: name(obj, prop, fb), control: { type: powerbi.visuals.FormattingComponent.NumUpDown, properties: { descriptor: d(obj, prop), value: v } } });
        const tog = (obj: string, prop: string, fb: string, v: boolean) => ({ uid: `${obj}_${prop}`, displayName: name(obj, prop, fb), control: { type: powerbi.visuals.FormattingComponent.ToggleSwitch, properties: { descriptor: d(obj, prop), value: v } } });
        const font = (obj: string, v: string) => ({ uid: `${obj}_fontFamily`, displayName: name(obj, "fontFamily", "Font"), control: { type: powerbi.visuals.FormattingComponent.FontPicker, properties: { descriptor: d(obj, "fontFamily"), value: v || FONT_STACK } } });
        const col = (obj: string, prop: string, fb: string, v: string) => ({ uid: `${obj}_${prop}`, displayName: name(obj, prop, fb), control: { type: powerbi.visuals.FormattingComponent.ColorPicker, properties: { descriptor: d(obj, prop), value: { value: v || "" } } } });
        const dd = (obj: string, prop: string, fb: string, v: string, items: [string, string, string][]) => {
            const list = items.map(([value, key, f]) => ({ value, displayName: T(key, f) }));
            return { uid: `${obj}_${prop}`, displayName: name(obj, prop, fb), control: { type: powerbi.visuals.FormattingComponent.Dropdown, properties: { descriptor: d(obj, prop), value: list.find(x => x.value === v) ?? list[0], items: list } as any } };
        };
        const card = (obj: string, fb: string, slices: any[]) => ({
            uid: `${obj}_card`, displayName: T(`Obj_${obj}`, fb), groups: [{ uid: `${obj}_g`, displayName: "", slices }],
            revertToDefaultDescriptors: slices.map(sl => sl.control.properties.descriptor),
        });
        const texto = (obj: string, v: { font: string; size: number; color: string }, colorProp = "color", colorFb = "Text color") =>
            [font(obj, v.font), num(obj, "fontSize", "Text size", v.size), col(obj, colorProp, colorFb, v.color)];
        // fx en el color de las barras (regla por fila); el color fijo se guarda a nivel general (altConstantValueSelector null).
        const fill = col("bars", "fill", "Color", s.barFill);
        (fill.control.properties as any).descriptor = { ...d("bars", "fill"), instanceKind: powerbi.VisualEnumerationInstanceKinds.ConstantOrRule,
            selector: dataViewWildcard.createDataViewWildcardSelector(dataViewWildcard.DataViewWildcardMatchingOption.InstancesAndTotals), altConstantValueSelector: null };
        const meses: [string, string, string][] = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
            .map((m, i) => [String(i + 1), `Enum_month_${i + 1}`, m]);
        return { cards: [
            card("style", "Style template", [
                dd("style", "template", "Template", s.template, [["clean", "Enum_tpl_clean", "Report theme"],
                    ...PRO_STYLES.map(k => [k, "Enum_tpl_" + k, k.charAt(0).toUpperCase() + k.slice(1) + " (Pro)"] as [string, string, string])]),
                // Para volver a abrir la guía después de cerrarla (antes se perdía para siempre).
                tog("style", "guide", "Setup guide", s.guide),
            ]),
            card("layout", "Layout", [
                tog("layout", "fitToFrame", "Fit to frame", s.fitToFrame),
                // Con el drill encendido el plegado lo decide el nivel de drill: «Start» no haría nada, así que no se enseña.
                ...(s.drill ? [] : [dd("layout", "startCollapsed", "Start", s.startCollapsed, [["none", "Enum_collapse_none", "Expanded"], ["level1", "Enum_collapse_1", "Collapsed to level 1"], ["level2", "Enum_collapse_2", "Collapsed to level 2"]])]),
                dd("layout", "density", "Row height", s.density, [["compact", "Enum_density_compact", "Compact"], ["normal", "Enum_density_normal", "Normal"], ["relaxed", "Enum_density_relaxed", "Relaxed"]]),
                dd("layout", "sort", "Order rows by", s.sort, [["start", "Enum_sort_start", "Start date"], ["name", "Enum_sort_name", "Name"], ["model", "Enum_sort_model", "Model order"]]),
                tog("layout", "rowLines", "Row lines", s.rowLines),
                tog("layout", "drill", "Drilldown in Group", s.drill),
            ]),
            card("timeline", "Time scale", [
                dd("timeline", "unit", "Unit", s.unit, [["auto", "Enum_unit_auto", "Automatic"], ["day", "Enum_unit_day", "Day"], ["week", "Enum_unit_week", "Week"], ["month", "Enum_unit_month", "Month"], ["quarter", "Enum_unit_quarter", "Quarter"], ["year", "Enum_unit_year", "Year"]]),
                dd("timeline", "weekStart", "Week starts on", s.weekStart, [["iso", "Enum_week_iso", "Monday (ISO week numbers)"], ["us", "Enum_week_us", "Sunday"]]),
                dd("timeline", "fiscalMonth", "Fiscal year starts in", String(s.fiscalMonth), meses),
                tog("timeline", "weekends", "Shade weekends", s.weekends),
                tog("timeline", "gridlines", "Vertical gridlines", s.gridlines),
                ...texto("timeline", { font: s.tlFont, size: s.tlSize, color: s.tlColor }),
                tog("timeline", "bold", "Bold", s.tlBold),
            ]),
            card("grid", "Grid", [
                tog("grid", "show", "Show", s.gridShow),
                num("grid", "width", "Width % (0 = automatic)", s.gridWidth),
                tog("grid", "showStart", "Start column", s.showStart),
                tog("grid", "showEnd", "End column", s.showEnd),
                tog("grid", "showProgress", "% Complete column", s.showProgress),
                tog("grid", "showDuration", "Duration column", s.showDuration),
                ...texto("grid", { font: s.gridFont, size: s.gridSize, color: s.gridColor }),
                tog("grid", "headerBold", "Bold header", s.gridHeaderBold),
            ]),
            card("bars", "Bars", [
                fill,
                num("bars", "height", "Height % of the row", s.barHeight),
                dd("bars", "labelPosition", "Label", s.labelPos, [["auto", "Enum_lbl_auto", "Automatic"], ["right", "Enum_lbl_right", "Right of the bar"], ["inside", "Enum_lbl_inside", "Inside"], ["off", "Enum_lbl_off", "Off"]]),
                dd("bars", "labelContent", "Label shows", s.labelContent, [["name", "Enum_lc_name", "Task name"], ["progress", "Enum_lc_progress", "% Complete"], ["resource", "Enum_lc_resource", "Resource"], ["dates", "Enum_lc_dates", "Dates"]]),
                ...texto("bars", { font: s.barFont, size: s.barSize, color: s.barLabelColor }, "labelColor", "Text color (empty = automatic)"),
                tog("bars", "bold", "Bold", s.barBold),
            ]),
            card("groups", "Summary rows", [
                col("groups", "fill", "Summary bar color", s.groupFill),
                tog("groups", "bold", "Bold names", s.groupBold),
                tog("groups", "showCount", "Count when collapsed", s.groupCount),
            ]),
            card("milestones", "Milestones", [
                dd("milestones", "shape", "Shape", s.msShape, [["diamond", "Enum_ms_diamond", "Diamond"], ["circle", "Enum_ms_circle", "Circle"], ["flag", "Enum_ms_flag", "Flag"]]),
                col("milestones", "fill", "Color", s.msFill),
                tog("milestones", "showLabel", "Label", s.msLabel),
            ]),
            card("status", "Today and status", [
                tog("status", "showToday", "Today line", s.showToday),
                col("status", "todayColor", "Line color", s.todayColor),
                tog("status", "markLate", "Mark late tasks", s.markLate),
                col("status", "lateColor", "Late color", s.lateColor),
            ]),
            card("legend", "Legend", [
                tog("legend", "show", "Show", s.legend),
                dd("legend", "position", "Position", s.legendPos, [["top", "Enum_lpos_top", "Top"], ["bottom", "Enum_lpos_bottom", "Bottom"]]),
                ...texto("legend", { font: s.legFont, size: s.legSize, color: s.legColor }),
            ]),
            card("footer", "Status footer", [
                tog("footer", "show", "Show", s.footer),
                tog("footer", "exportGuide", "Export guide while editing", s.exportGuide),
                ...texto("footer", { font: s.footFont, size: s.footSize, color: s.footColor }),
            ]),
            card("dependencies", "Dependencies (Pro)", [
                tog("dependencies", "show", "Show arrows", s.depShow),
                col("dependencies", "color", "Arrow color", s.depColor),
                col("dependencies", "brokenColor", "Broken link color", s.depBroken),
                tog("dependencies", "critical", "Critical path", s.depCritical),
                col("dependencies", "criticalColor", "Critical path color", s.critColor),
            ]),
            card("baseline", "Plan vs actual (Pro)", [
                col("baseline", "fill", "Baseline color", s.baseFill),
                tog("baseline", "showSlip", "Show slip in days", s.showSlip),
                tog("baseline", "slipColumn", "Slip column in the grid", s.slipColumn),
            ]),
            card("accessibility", "Accessibility", [
                dd("accessibility", "highContrast", "High contrast", s.hcMode, [["auto", "Enum_hc_auto", "Automatic (Windows setting)"], ["on", "Enum_hc_on", "On"]]),
                col("accessibility", "focusColor", "Focus color", s.focusColor),
                num("accessibility", "focusWidth", "Focus width", s.focusWidth),
                num("accessibility", "minTextSize", "Minimum text size", s.minText),
            ]),
            card("background", "Background", [
                col("background", "color", "Color", s.background),
            ]),
        ] } as any;
    }
}
