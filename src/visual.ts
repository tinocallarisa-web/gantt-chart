"use strict";
/*
 * Gantt Chart by TCViz — BUILD DE DIAGNÓSTICO (01-12-2026).
 * No es el visual: solo escribe en pantalla cómo le llegan los datos para las 13 comprobaciones de
 * utillaje/notas/gantt-SPEC.md §12 (tipo de dato y agregación de las fechas, zona horaria, resaltados, viewMode,
 * persistencia desde un clic, selección/marcadores, drill, filas y segmentos). Todo con textContent.
 */
import powerbi from "powerbi-visuals-api";
import "./../style/visual.less";

import VisualConstructorOptions = powerbi.extensibility.visual.VisualConstructorOptions;
import VisualUpdateOptions = powerbi.extensibility.visual.VisualUpdateOptions;
import IVisual = powerbi.extensibility.visual.IVisual;
import IVisualHost = powerbi.extensibility.visual.IVisualHost;
import ISelectionId = powerbi.visuals.ISelectionId;

const TEST_STAMP = ""; // TEST_STAMP_MARKER

export class Visual implements IVisual {
    private host: IVisualHost;
    private root: HTMLElement;
    private out: HTMLElement;
    private log: string[] = [];
    private lastDv: powerbi.DataView | undefined;
    private segments = 0;
    private selectionManager: powerbi.extensibility.ISelectionManager;

    constructor(options: VisualConstructorOptions) {
        this.host = options.host;
        this.root = document.createElement("div");
        this.root.className = "gantt-diag";
        options.element.appendChild(this.root);
        const bar = document.createElement("div");
        const b1 = document.createElement("button");
        b1.textContent = "Save click (persist)";
        b1.onclick = () => this.saveClick();
        const b2 = document.createElement("button");
        b2.textContent = "Select first row";
        b2.onclick = () => this.selectFirst();
        const b3 = document.createElement("button");
        b3.textContent = "Clear selection";
        b3.onclick = () => { this.selectionManager.clear(); this.note("clear()"); };
        bar.appendChild(b1); bar.appendChild(b2); bar.appendChild(b3);
        this.root.appendChild(bar);
        this.out = document.createElement("div");
        this.root.appendChild(this.out);
        this.selectionManager = this.host.createSelectionManager();
        this.selectionManager.registerOnSelectCallback((ids: ISelectionId[]) => this.note(`onSelect callback: ${ids.length} ids`));
    }

    private note(t: string): void {
        this.log.push(`${new Date().toLocaleTimeString()} ${t}`);
        if (this.log.length > 8) this.log.shift();
        this.paint();
    }

    private saveClick(): void {
        const prev = Number((this.lastDv?.metadata?.objects as any)?.diag?.clicks ?? 0);
        this.host.persistProperties({ merge: [{ objectName: "diag", selector: null as any, properties: { clicks: prev + 1 } }] });
        this.note(`persistProperties clicks=${prev + 1}`);
    }

    private selectFirst(): void {
        const cat = this.lastDv?.categorical?.categories?.[0];
        if (!cat) { this.note("no categories"); return; }
        const id = this.host.createSelectionIdBuilder().withCategory(cat, 0).createSelectionId();
        this.selectionManager.select(id).then(r => this.note(`select row 0 -> ${r.length} selected`));
    }

    public update(options: VisualUpdateOptions): void {
        this.host.eventService.renderingStarted(options);
        try {
            const dv = options.dataViews?.[0];
            this.lastDv = dv;
            const kind = (options as any).operationKind;
            if (kind === 0) this.segments = 0;
            if (dv?.metadata?.segment) {
                this.segments++;
                const asked = this.host.fetchMoreData(true);
                this.note(`segment ${this.segments}: fetchMoreData -> ${asked}`);
            }
            this.paint(options);
            this.host.eventService.renderingFinished(options);
        } catch (e) {
            this.host.eventService.renderingFailed(options, String(e));
        }
    }

    private desc(v: powerbi.PrimitiveValue): string {
        if (v === null || v === undefined) return String(v);
        if (v instanceof Date) {
            const p = (n: number) => String(n).padStart(2, "0");
            return `Date local=${v.getFullYear()}-${p(v.getMonth() + 1)}-${p(v.getDate())} ${p(v.getHours())}:${p(v.getMinutes())} iso=${v.toISOString()} tz=${v.getTimezoneOffset()}`;
        }
        return `${typeof v} ${JSON.stringify(v)}`;
    }

    private typeOf(c: powerbi.DataViewMetadataColumn): string {
        const t: any = c.type ?? {};
        return ["dateTime", "numeric", "integer", "text", "bool", "duration"].filter(k => t[k]).join("/") || "?";
    }

    private paint(options?: VisualUpdateOptions): void {
        const dv = this.lastDv;
        const L: string[] = [];
        L.push(`GANTT DIAG ${TEST_STAMP || "(no stamp)"}`);
        const hostAny = this.host as any;
        L.push(`viewMode=${(options as any)?.viewMode ?? "?"} editMode=${(options as any)?.editMode ?? "?"} type=${options?.type ?? "?"} opKind=${(options as any)?.operationKind ?? "?"}`);
        L.push(`hostEnv=${hostAny.hostEnv ?? "?"} locale=${this.host.locale} allowInteractions=${(this.host as any).hostCapabilities?.allowInteractions}`);
        const now = new Date();
        L.push(`now local=${now.toString()}  tzOffsetNow=${now.getTimezoneOffset()} min  (marzo/octubre: ver si cambia)`);
        L.push(`saved clicks (persist)=${(dv?.metadata?.objects as any)?.diag?.clicks ?? "none"}   segments=${this.segments} segmentFlag=${!!dv?.metadata?.segment}`);
        const cat = dv?.categorical;
        const rows = cat?.categories?.[0]?.values?.length ?? cat?.values?.[0]?.values?.length ?? 0;
        L.push(`rows=${rows}`);
        L.push("");
        L.push("── CATEGORIES ──");
        for (const c of cat?.categories ?? []) {
            L.push(`[${Object.keys(c.source.roles ?? {}).join(",")}] "${c.source.displayName}" query=${c.source.queryName} type=${this.typeOf(c.source)} identities=${c.identity?.length ?? 0}`);
            c.values.slice(0, 5).forEach((v, i) => L.push(`   ${i}: ${this.desc(v)}`));
        }
        // nombres repetidos (Task) dentro del mismo Group
        const taskCol = cat?.categories?.find(c => c.source.roles?.task);
        if (taskCol) {
            const groupCols = (cat?.categories ?? []).filter(c => c.source.roles?.group);
            const seen = new Map<string, number>();
            taskCol.values.forEach((v, i) => {
                const k = groupCols.map(g => String(g.values[i])).join(" › ") + " | " + String(v);
                seen.set(k, (seen.get(k) ?? 0) + 1);
            });
            const rep = [...seen.entries()].filter(e => e[1] > 1);
            L.push(`   duplicate Task (same groups): ${rep.length}${rep.length ? " e.g. " + rep.slice(0, 3).map(e => `${e[0]} ×${e[1]}`).join("; ") : ""}`);
        }
        L.push("");
        L.push("── VALUES ──");
        for (const v of cat?.values ?? []) {
            L.push(`[${Object.keys(v.source.roles ?? {}).join(",")}] "${v.source.displayName}" query=${v.source.queryName} type=${this.typeOf(v.source)} format=${v.source.format ?? ""} highlights=${v.highlights ? "YES" : "no"}`);
            v.values.slice(0, 5).forEach((x, i) => L.push(`   ${i}: ${this.desc(x)}${v.highlights ? "   hl=" + this.desc(v.highlights[i]) : ""}`));
        }
        L.push("");
        L.push("── LOG ──");
        this.log.forEach(t => L.push(t));
        this.out.textContent = L.join("\n");
    }
}
