# -*- coding: utf-8 -*-
"""stringResources (12 idiomas) y src/strings.ts del Gantt.

Las traducciones van por TEXTO inglés, no por clave (como en el Treemap): un texto repetido se traduce una vez.
- tools/i18n_serie.json: diccionario común de la serie TCViz (copiado del Treemap, 02-12-2026).
- tools/i18n_gantt.py: textos propios del Gantt.
Orden de cada fila: es, pt (BR, y se copia a PT), fr, de, it, nl, pl, ja, zh, ko.

Ejecutar desde la raíz:  python tools/capacidades.py && python tools/i18n.py
"""
import io, json, os, re, sys
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
L = ["es-ES", "pt-BR", "fr-FR", "de-DE", "it-IT", "nl-NL", "pl-PL", "ja-JP", "zh-CN", "ko-KR"]


def textos_ui(caps):
    """Claves propias: t("Clave", "inglés") en visual.ts que no están en capabilities."""
    src = io.open(os.path.join(RAIZ, "src", "visual.ts"), encoding="utf-8").read()
    ui = {}
    for m in re.finditer(r'(?:this\.t|\bT)\(\s*"([A-Za-z0-9_]+)"\s*,\s*"([^"]*)"', src):
        if m.group(1) not in caps:
            ui.setdefault(m.group(1), m.group(2))
    # Nombres de las funciones Pro del aviso de licencia: add(cond, "id", "Feat_x", "texto")
    for m in re.finditer(r'"(Feat_[A-Za-z0-9_]+)"\s*,\s*"([^"]*)"', src):
        ui.setdefault(m.group(1), m.group(2))
    return ui


def main():
    from i18n_gantt import G
    from i18n_gantt_feat import F
    T = {**json.load(io.open(os.path.join(RAIZ, "tools", "i18n_serie.json"), encoding="utf-8"))["T"], **G, **F}
    p_en = os.path.join(RAIZ, "stringResources", "en-US", "resources.resjson")
    capstxt = io.open(os.path.join(RAIZ, "capabilities.json"), encoding="utf-8").read()
    caps = {k: v for k, v in json.load(io.open(p_en, encoding="utf-8")).items() if f'"{k}"' in capstxt}
    en = {**caps, **textos_ui(caps)}
    falta = sorted({v for v in en.values() if v not in T})
    if falta:
        raise SystemExit(f"Sin traducción ({len(falta)}): " + " | ".join(falta))
    out = {"en-US": en}
    for i, lang in enumerate(L):
        out[lang] = {k: T[v][i] for k, v in en.items()}
    out["pt-PT"] = dict(out["pt-BR"])
    for lang, d in out.items():
        p = os.path.join(RAIZ, "stringResources", lang)
        os.makedirs(p, exist_ok=True)
        io.open(os.path.join(p, "resources.resjson"), "w", encoding="utf-8", newline="\n").write(json.dumps(d, indent=2, ensure_ascii=False) + "\n")
    # Bundle: lo que NO está en capabilities (Desktop solo traduce con getDisplayName las claves declaradas).
    runtime = sorted(k for k in en if f'"{k}"' not in capstxt)
    tabla = {lang: {k: d[k] for k in runtime if d[k] != en[k]} for lang, d in out.items() if lang != "en-US"}
    ts = ["/*",
          " * Textos propios del visual por idioma (los que no están en capabilities.json). Desktop solo traduce con",
          " * getDisplayName las claves declaradas en capabilities, así que los textos de la interfaz viajan en el bundle.",
          " * Generado por tools/i18n.py: no editar a mano.",
          " */",
          "export const STRINGS: Record<string, Record<string, string>> = " + json.dumps(tabla, ensure_ascii=False, indent=4) + ";", ""]
    io.open(os.path.join(RAIZ, "src", "strings.ts"), "w", encoding="utf-8", newline="\n").write("\n".join(ts))
    print(len(en), "claves ·", len(out), "idiomas ·", len(runtime), "en el bundle")


if __name__ == "__main__":
    main()
