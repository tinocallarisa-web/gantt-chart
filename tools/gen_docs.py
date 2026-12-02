# -*- coding: utf-8 -*-
"""Páginas publicadas (docs/) de Gantt Chart by TCViz (adaptado de Treemap/tools/gen_docs.py).

Estilo, cabecera y buscador: los de Word Cloud (certificado), como Treemap. El contenido describe lo que hace el código
(capabilities.json, resources.resjson, src/visual.ts, src/modelo.ts, src/settings.ts, 02-12-2026); si cambia una función,
cambiarla aquí y regenerar:   python tools/gen_docs.py
Para OKviz: "conditional formatting (fx)" y "dynamic format strings" van escritos tal cual (KPI Card 2.2 los perdió
por no estar escritos).
VIDEO = "" omite la sección del vídeo. Datos de ejemplo: Gantt_Dataset.xlsx del repo.
"""
import io, json, os, re, html

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WC = r"C:\tcviz\dev\WordCloud\docs"
NAME = "Gantt Chart by TCViz"
BASE = "https://tinocallarisa-web.github.io/gantt-chart/"
REPO = "https://github.com/tinocallarisa-web/gantt-chart"
VERSION = json.load(io.open(os.path.join(ROOT, "pbiviz.json"), encoding="utf-8"))["visual"]["version"]
# Versión que ve el usuario: la 0.x de desarrollo se publica como 1.0.
SHOWN = "1.0" if VERSION.startswith("0.") else ".".join(VERSION.split(".")[:2])
FECHA = "2 December 2026"
VIDEO = "https://www.youtube.com/watch?v=LyAm8kOcv2E"

# El registro de cambios es CHANGELOG.md: [(cabecera, [líneas])]
_partes = re.split(r"^## ", io.open(os.path.join(ROOT, "CHANGELOG.md"), encoding="utf-8").read(), flags=re.M)[1:]
CHANGES = [(p.partition("\n")[0].strip(), [l[2:].strip() for l in p.splitlines() if l.startswith("- ")]) for p in _partes]

plantilla = io.open(os.path.join(WC, "privacy.html"), encoding="utf-8").read()
HEAD = plantilla[:plantilla.index("<body>")]
HEADER = plantilla[plantilla.index("<header>"):plantilla.index("</header>") + len("</header>")]
sup = io.open(os.path.join(WC, "support.html"), encoding="utf-8").read()
SCRIPT = sup[sup.rindex("<script"):sup.rindex("</script>") + len("</script>")]


def page(title, sub, body, nav="", search=False):
    head = HEAD.replace("Privacy Policy – Word Cloud by TCViz", f"{title} – {NAME}")
    hdr = HEADER.replace("Word Cloud by TCViz", NAME).replace(">Privacy Policy<", f">{html.escape(sub)}<")
    sb = ""
    if search:
        sb = '''<div class="searchbar">
  <div class="searchbox">
    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"
         stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
    <input id="docsearch" type="search" placeholder="Search the documentation — try &quot;baseline&quot;, &quot;fit to frame&quot;, &quot;critical path&quot;…"
           autocomplete="off" aria-label="Search the documentation">
    <button id="searchclear" type="button" aria-label="Clear search" hidden>&times;</button>
  </div>
  <div id="searchstatus" class="search-status" role="status" aria-live="polite"></div>
</div>
'''
    foot = f'''<footer>
  <div style="margin-bottom:10px;">
    <a href="{BASE}support.html">Documentation</a>
    <a href="{BASE}privacy.html">Privacy Policy</a>
    <a href="{BASE}terms.html">Terms of Use</a>
    <a href="{BASE}changelog.html">Changelog</a>
    <a href="{REPO}/discussions" target="_blank">Discussions</a>
    <a href="{REPO}" target="_blank">GitHub</a>
    <a href="https://tcviz.com" target="_blank">tcviz.com</a>
  </div>
  <p>© 2026 TCViz · {NAME} · <a href="mailto:support@tcviz.com">support@tcviz.com</a></p>
</footer>
'''
    return (head + "<body>\n" + hdr + "\n" + nav + sb + body + foot + (SCRIPT if search else "") + "\n</body>\n</html>\n")


# ── Datos comunes (contrastados con capabilities.json, resources.resjson y src/, 02-12-2026) ─────────────────────

FIELDS = [
    ("Task", "Grouping", "Yes", "The name of each row: one row per task."),
    ("Task ID", "Grouping", "No", "A unique id per task. Add it when two tasks can share a name: without it, Power BI merges them into one row. Predecessors refer to it."),
    ("Group", "Grouping", "No, up to 3 fields", "Project, phase… from outer to inner. Each value is a collapsible summary row with its start, end and %."),
    ("Start", "Date", "Start or End", "Start date. Must be a Date or Date/time column; times are ignored (whole days)."),
    ("End", "Date", "Start or End", "End date, inclusive: a task that starts and ends on the same day lasts 1 day."),
    ("Duration (days)", "Measure", "No", "Calendar days, used for the rows where End is empty: End = Start + Duration − 1."),
    ("% Complete", "Measure", "No", "Done part of each bar. 0–1 or 0–100, detected per column; a column that mixes both is flagged."),
    ("Work", "Measure", "No", "Effort of each task (hours, person-days…). Weights the % of groups and the work behind plan. Empty = weighted by duration."),
    ("Milestone", "Grouping or measure", "No", "Any value except empty, 0, No or False draws the row as a milestone on its date."),
    ("Legend", "Grouping", "No", "Colors the bars by category, with a legend."),
    ("Resource", "Grouping", "No", "Owner or team: shown in the tooltip, and as the bar label when Bars → Label shows is set to Resource."),
    ("Status date", "Date", "No", "Cut-off date for late tasks and the status line. Empty = today."),
    ("Predecessors (Pro)", "Grouping", "No", "Task IDs this task waits for, separated by commas. Finish-to-start."),
    ("Baseline start (Pro)", "Date", "No", "Planned start, drawn under the actual bar."),
    ("Baseline end (Pro)", "Date", "No", "Planned end, drawn under the actual bar; the slip is measured against it."),
    ("Grid columns (Pro)", "Measure", "No, up to 3", "Extra columns in the grid, with the format of each measure."),
    ("Tooltips", "Measure", "No, up to 10", "Extra values in the tooltip."),
]

FREE_PRO = [
    ("Task grid and time scale; Group up to 3 levels with collapsible summary rows", "✓", "✓"),
    ("Task ID; Start/End or Duration (calendar days, end inclusive); % Complete in 0–1 or 0–100", "✓", "✓"),
    ("Milestones (diamond, circle or flag); Legend; Resource; Work; Status date", "✓", "✓"),
    ("Time scale with automatic unit, two header bands, ISO or US weeks, fiscal year start month, weekend shading", "✓", "✓"),
    ("Today or status line; late tasks marked with \"!\"", "✓", "✓"),
    ("Fit to frame for PowerPoint and PDF export; export guide line while editing; status footer with warnings", "✓", "✓"),
    ("Drilldown in Group (optional); highlight and cross-filter; bookmarks restore the selection", "✓", "✓"),
    ("Conditional formatting (fx) on bar color; dynamic format strings; report page tooltips", "✓", "✓"),
    ("Keyboard navigation, high contrast, Accessibility card, on-object formatting, setup guide, 12 languages", "✓", "✓"),
    ("Report theme style", "✓", "✓"),
    ("Plan vs actual: Baseline start/end under each bar, hatched slip, \"+N d\", Slip column, plan and slip in the tooltip and the footer", "—", "✓"),
    ("Predecessors: finish-to-start arrows, broken-link marking, critical path with slack in the tooltip", "—", "✓"),
    ("Grid columns: up to 3 measures in the grid, summed in group rows when the aggregation is additive", "—", "✓"),
    ("Six collection style templates: Boardroom, Ledger, Editorial, Signal, Aurora, Terrace", "—", "✓"),
]

# Una subsección por tarjeta del panel, con los nombres de resources.resjson.
FORMAT = [
    ("Style template", [
        "<strong>Template</strong>: Report theme (free, default) or Boardroom, Ledger, Editorial, Signal, Aurora, Terrace (Pro). A style sets the bar, summary, milestone, line and text colors and the background.",
    ]),
    ("Layout", [
        "<strong>Fit to frame</strong> (on by default): the whole plan fits the visual. See <a href=\"#fit\">Fit to frame &amp; export</a>.",
        "<strong>Start</strong>: Expanded, Collapsed to level 1 or Collapsed to level 2 — how the groups open. Hidden when Drilldown in Group is on.",
        "<strong>Row height</strong>: Compact, Normal or Relaxed.",
        "<strong>Order rows by</strong>: Start date (default), Name or Model order.",
        "<strong>Row lines</strong>: a thin line under each row.",
        "<strong>Drilldown in Group</strong> (off by default): use the Power BI drill buttons on the Group fields. See the FAQ.",
    ]),
    ("Time scale", [
        "<strong>Unit</strong>: Automatic (the finest unit whose cells fit the width), Day, Week, Month, Quarter or Year. The header has two bands: days and weeks under months, months and quarters under years.",
        "<strong>Week starts on</strong>: Monday (ISO week numbers, labelled W1, W2…) or Sunday.",
        "<strong>Fiscal year starts in</strong>: January to December. Quarters follow it; with a month other than January, years read FY27.",
        "<strong>Shade weekends</strong>: Saturdays and Sundays shaded when the unit is Day or Week.",
        "<strong>Vertical gridlines</strong>; <strong>Font</strong>, <strong>Text size</strong>, <strong>Text color</strong>, <strong>Bold</strong>.",
    ]),
    ("Grid", [
        "<strong>Show</strong> the grid on the left; <strong>Width % (0 = automatic)</strong>. Automatic uses up to 40% of the visual; the most you can set is 80%.",
        "<strong>Start column</strong>, <strong>End column</strong>, <strong>% Complete column</strong>, <strong>Duration column</strong> (off by default).",
        "<strong>Font</strong>, <strong>Text size</strong>, <strong>Text color</strong>, <strong>Bold header</strong>.",
        "When the grid is too narrow, columns are removed in this order: Duration, End, Start, grid columns, Slip, %. The task name always stays. Below 320 px wide the grid is hidden.",
    ]),
    ("Bars", [
        "<strong>Color</strong>, with conditional formatting (fx) per task.",
        "<strong>Height % of the row</strong> (20–100).",
        "<strong>Label</strong>: Automatic (right of the bar, else inside, else left), Right of the bar, Inside or Off. A label is written whole or not at all, and with dependency arrows it is never placed on the left, where they arrive.",
        "<strong>Label shows</strong>: Task name, % Complete, Resource or Dates. If that field is not in its well, the task name is shown; a task with an empty value has no label. Milestones always show their name.",
        "<strong>Font</strong>, <strong>Text size</strong>, <strong>Text color (empty = automatic)</strong>, <strong>Bold</strong>.",
    ]),
    ("Summary rows", [
        "<strong>Summary bar color</strong>, <strong>Bold names</strong>, <strong>Count when collapsed</strong> (the number of tasks after the name of a folded group; milestones are not counted).",
    ]),
    ("Milestones", [
        "<strong>Shape</strong>: Diamond, Circle or Flag; <strong>Color</strong>; <strong>Label</strong>.",
    ]),
    ("Today and status", [
        "<strong>Today line</strong> and its <strong>Line color</strong>. With a Status date the line marks that date and is solid; without one it marks today and is dashed.",
        "<strong>Mark late tasks</strong> and <strong>Late color</strong>.",
    ]),
    ("Legend", [
        "<strong>Show</strong>; <strong>Position</strong> top or bottom; <strong>Font</strong>, <strong>Text size</strong>, <strong>Text color</strong>. The legend lists the Legend categories and, when the critical path is drawn, its outline.",
    ]),
    ("Status footer", [
        "<strong>Show</strong>; <strong>Export guide while editing</strong>; <strong>Font</strong>, <strong>Text size</strong>, <strong>Text color</strong>.",
    ]),
    ("Dependencies (Pro)", [
        "<strong>Show arrows</strong>, <strong>Arrow color</strong>, <strong>Broken link color</strong>, <strong>Critical path</strong>, <strong>Critical path color</strong>.",
    ]),
    ("Plan vs actual (Pro)", [
        "<strong>Baseline color</strong>, <strong>Show slip in days</strong> (the \"+N d\" next to the bar), <strong>Slip column in the grid</strong> (off by default).",
    ]),
    ("Accessibility", [
        "<strong>High contrast</strong>: Automatic (Windows setting) or On; <strong>Focus color</strong>; <strong>Focus width</strong>; <strong>Minimum text size</strong>.",
    ]),
    ("Background", [
        "<strong>Color</strong> of the whole visual. It also replaces the background of a style template.",
    ]),
]

FAQ = [
    ("Why is a task drawn with a dashed outline and no fill?",
     "<p>It has only one date: Start without End, or End without Start (and no Duration). The visual draws one day with a dashed outline so it "
     "does not look like a real one-day task, writes ⚠ after the name, and counts it in the footer (\"2 with only one date\"). Add the missing "
     "date; if End is the missing one, a Duration also works. A dashed bar with fill is different: its end is before its start.</p>"),
    ("Why does a group bar have no progress fill?",
     "<p>The % of a group is work done — the % Complete of its tasks weighted by their duration, or by <strong>Work</strong> if you add it — "
     "not time elapsed. When tasks run in parallel, a fill drawn along the group bar would suggest a date the project has not reached. The "
     "group % is shown in the % column and in the tooltip, with what it is weighted by.</p>"),
    ("Why are some groups folded when I did not fold them?",
     "<p><strong>Fit to frame</strong> is on: when the rows do not fit the visual even at the smallest readable row height, it folds groups, "
     "the deepest level first, finished groups first and then the ones furthest from the status date. The footer says how many: "
     "\"3 groups folded to fit\". Expand any group by hand and Fit to frame pauses: if the rows no longer fit, a scroll bar appears and the footer says so. It resumes "
     "when the tasks or their dates change (a filter, for example) or when you turn it off and on in <strong>Format → Layout</strong>.</p>"),
    ("Fit to frame is on and there is still a scroll bar. Why?",
     "<p>It folds groups, so without a field in <strong>Group</strong> there is nothing to fold, and with more top-level groups than rows fit "
     "there is nothing left to fold. Add a Group, make the visual taller or filter the plan. While editing, the export guide shows where an export would end.</p>"),
    ("How do I export the plan to PowerPoint or PDF?",
     "<p>Power BI exports a picture of the visual at its size, so rows you would have to scroll to are not exported. Keep "
     "<strong>Fit to frame</strong> on: groups fold until the plan fits the visual, and the footer says how many. While editing, if the plan still "
     "needs a scroll bar, a guide line marks the last row that will be exported. Fit to frame, the footer and the time scale are free. In our "
     "tests, exports made from the Power BI service showed the free chart even with a licence; exports from Power BI Desktop kept Pro features.</p>"),
    ("What is the \"Pro preview\" watermark?",
     "<p>While you edit a report without a licence, the Pro features you turn on (a field in Predecessors, Baseline start/end or Grid columns, "
     "or a collection style) are drawn working under a watermark, and Power BI shows its licence notice naming them. Reading view shows the "
     "free chart. Where Power BI provides no licence information, the free chart is shown.</p>"),
    ("What are the numbers like \"+5 d\" and the Slip column?",
     "<p>Slip is the actual end minus the planned end, in calendar days (Pro, needs Baseline end). \"+5 d\" in the late color means 5 days "
     "behind plan; \"−3 d\" in grey means 3 days ahead. It is shown next to tasks and groups that are not finished; for finished ones the "
     "hatched part of the plan line shows the slip. A group's slip compares its latest end with its latest planned end. "
     "<strong>Format → Plan vs actual → Slip column in the grid</strong> adds the same number to the grid for every row.</p>"),
    ("How is the critical path computed?",
     "<p>From Predecessors (Pro), on the actual dates, finish-to-start only. For each task the visual finds the latest finish that does not delay "
     "any successor (the day before the successor's latest start, or the same day for a milestone), and for tasks with no successor, the project finish. Slack = latest finish − "
     "actual finish. With two or more fields in Group, each value of the first one is a project with its own finish and its own critical path, "
     "unless links join them; otherwise everything in the visual is one project. Tasks with no slack (or less than none, when a link is broken) are outlined in the critical path color and the arrows between them use it too. The tooltip shows "
     "\"Slack: 4 days before it delays the finish\" or \"None: on the critical path\". A loop in the predecessors is cut so the calculation ends.</p>"),
    ("What is a broken link?",
     "<p>A successor that starts before its predecessor has finished (finish-to-start: it can start the day after the predecessor ends, or the "
     "same day when the predecessor is a milestone). Its arrow is dashed, in the broken link color. Predecessors that are not in the data "
     "— filtered out, or an ID that does not exist — are counted in the footer: \"2 predecessors not in view\".</p>"),
    ("How do I set a status date?",
     "<p>Add a date to <strong>Status date</strong> — a measure or a column with one value, such as the date of the last progress update. It "
     "has to be of type Date; otherwise the footer says so and today is used. It replaces today for the status line, the late tasks and the work behind plan; the footer starts with \"Status\" and the date instead of "
     "\"Today\".</p>"),
    ("Which tasks are marked late?",
     "<p>Tasks whose end is before the status date (or today) and whose % Complete is below 100%. They get a \"!\" after the bar, in the late "
     "color, and the tooltip says how many days ago they should have ended. A task with no % Complete value is never marked late, because the "
     "visual cannot know it is unfinished.</p>"),
    ("What happens with Duration?",
     "<p>When a row has a Start and no End, Duration gives the end: End = Start + Duration − 1, in calendar days, so a duration of 1 is a one-day "
     "task. Durations are rounded to whole days. When End has a value, End is used. The Duration column in the grid and the tooltip show the "
     "days with the end included. Weekends count.</p>"),
    ("How do I build a hierarchy (project, phase, task)?",
     "<p>Drag up to three fields into <strong>Group</strong>, outer first — for example Project, then Phase — and the task name into "
     "<strong>Task</strong>. Each group is a summary row from its earliest start to its latest end; click the chevron to fold or unfold it, and "
     "choose how they open in <strong>Format → Layout → Start</strong>. The summaries are computed by the visual from the tasks, not by Power BI.</p>"),
    ("How does drilldown work?",
     "<p>Drilldown is off by default, so all Group levels arrive at once and you fold them with the chevrons. Turn on "
     "<strong>Format → Layout → Drilldown in Group</strong> to use the Power BI drill buttons in the visual header: <strong>↓↓</strong> (go to the "
     "next level) replaces the current level with the next one, and the fork icon (expand all down one level) adds the next level under the "
     "current one. Each level arrives folded; open a group with its chevron to see its tasks.</p>"),
    ("How is the % of a group calculated?",
     "<p>Work done weighted by duration: each task counts in proportion to its days. With a field in <strong>Work</strong>, by Work instead; rows "
     "without Work weigh 0 and are counted in the footer. Tasks without % Complete, with one date only or with the end before the start are left "
     "out; milestones weigh 0.</p>"),
    ("What does \"N behind\" in the footer mean?",
     "<p>With Baseline (Pro) and Work, the footer adds the work behind plan: what the plan expected done by the status date minus what is done, "
     "followed by the name of the Work field (for example \"184 Hours behind\"). The plan is taken as linear within each task.</p>"),
    ("Why does the visual say Start and End must be Date columns?",
     "<p>A column that is not of type Date reaches the visual summed, which would draw wrong dates. Change the column type to Date in Power Query "
     "or the model. Dates are read as calendar days, with no time zone or daylight-saving shift; times of day are ignored and the footer says so.</p>"),
    ("Two tasks have the same name. What happens?",
     "<p>Without Task ID, Power BI merges two tasks with the same name in the same group into one row before the visual receives them, and nothing "
     "can detect that. Add <strong>Task ID</strong>. When the visual does see the same name twice in a group, it marks both rows and says "
     "\"repeated names: add Task ID\" in the footer. With Task ID in place, that message means an ID is repeated.</p>"),
    ("Can I use conditional formatting (fx)?",
     "<p>Yes: <strong>Format → Bars → Color → fx</strong>, by rules or by a field, per task. It takes precedence over the Legend colors; "
     "when fx is in use, the legend shows no category colors. The order is fx, then Legend, then the fixed color. Milestones keep the color of their own card.</p>"),
    ("How are numbers and dates formatted?",
     "<p>Measures in the tooltip and in Grid columns use the format of the measure from the model, <strong>dynamic format strings</strong> "
     "included. Dates use the report's language.</p>"),
    ("How many rows can it use?",
     "<p>Power BI sends up to 30,000 rows at a time. In the Power BI service the visual asks for up to 20 further blocks; in Power BI Desktop it uses the "
     "first block. When rows are missing, the footer says \"Showing the first N rows Power BI sent\".</p>"),
    ("Is my data sent anywhere?",
     "<p>No. The visual makes no network requests and stores nothing outside your report.</p>"),
    ("How do I get Pro?",
     "<p>On the visual's Microsoft AppSource page, choose <strong>Buy now</strong> (not Install free). Licences are per user and managed by "
     "Microsoft; restart Power BI Desktop after the licence is assigned. See <a href=\"https://tcviz.com/licensing.html\">tcviz.com/licensing</a>.</p>"),
]

TIPS = [
    "Add <strong>Task ID</strong> from the start. It keeps tasks with the same name apart and lets Predecessors find each task.",
    "Use real Date columns for Start, End, Status date and Baseline. Text or numbers are not used, and the visual says so.",
    "Add <strong>Status date</strong> when the plan is reviewed on a fixed day: late tasks and the footer then match the report, not the day someone opens it.",
    "Add <strong>Work</strong> when tasks differ in effort more than in length: the group % then reflects effort, not calendar days.",
    "Before exporting, size the visual as it will be on the slide and read the footer: it says how many groups were folded to fit.",
    "Use <strong>Start → Collapsed to level 1</strong> for a one-line-per-project view; readers can open groups, but their folding lasts only their session.",
    "Read the footer: tasks without dates, with one date, with the end before the start, % out of range and repeated names are counted there, never hidden.",
    "A plan in 0–100 and another in 0–1 in the same column is read value by value and flagged; fix the source column so they match.",
    "Hover a group to see its % and what it is weighted by, its task count and, with Baseline, its slip.",
]

TROUBLE = [
    ("The visual shows the start screen", "Add a field to Task and dates to Start and End (or Start and Duration)."),
    ("\"Add Task to draw the plan\"", "There are dates but no Task: add the task name."),
    ("\"No tasks for the current filters\"", "The fields are there and a filter leaves no rows."),
    ("Only the project shows, without its phases", "Drilldown in Group is on. Turn it off in Format → Layout to get every level at once."),
    ("\"N tasks selected: too many to filter the page\"", "Power BI selections are limited to 1,000 tasks here, so that the page is never filtered by half a group. The tasks are marked in the visual only; select a smaller group or use a slicer."),
    ("\"Start and End must be Date columns\"", "Change the column type to Date in Power Query or the model."),
    ("Bars look dashed and empty", "Those tasks have only one date. Add the missing Start or End; with a Start, a Duration also works."),
    ("No task is marked late", "Late needs % Complete below 100% and an end before the status date; check Format → Today and status → Mark late tasks."),
    ("No arrows", "Predecessors is Pro and must hold Task IDs (or task names, when they are unique and there is no Task ID), separated by commas. Arrows to folded rows are not drawn."),
    ("\"Baseline must be a Date column\"", "Change the Baseline start/end column type to Date."),
    ("Clicks do not filter", "The report author has turned interactions off, or the visual is in format mode."),
]


def table(headers, rows):
    th = "".join(f"<th>{html.escape(h)}</th>" for h in headers)
    trs = "".join("<tr>" + "".join(f"<td>{c}</td>" for c in r) + "</tr>" for r in rows)
    return f"<table><thead><tr>{th}</tr></thead><tbody>{trs}</tbody></table>"


def support():
    nav = '''<nav>
  <a href="#overview" class="active">Overview</a>
  <a href="#start">Getting started</a>
  <a href="#fields">Field Wells</a>
  <a href="#format">Format Pane</a>
  <a href="#freepro">Free and Pro</a>
  <a href="#plan">Plan vs actual</a>
  <a href="#deps">Dependencies</a>
  <a href="#fit">Fit to frame</a>
  <a href="#tips">Tips &amp; Hints</a>
  <a href="#faq">FAQ</a>
  <a href="#accessibility">Accessibility</a>
  <a href="changelog.html">Changelog</a>
  <a href="#contact">Contact</a>
</nav>
'''
    video = (f'<div class="video-wrap"><iframe src="https://www.youtube.com/embed/{VIDEO.split("v=")[-1]}" title="{NAME} video" '
             f'allowfullscreen></iframe></div>') if VIDEO else ""
    faq = "".join(f'<details><summary>{html.escape(q)}</summary><div class="faq-body">{a}</div></details>' for q, a in FAQ)
    fmt = "".join(f'<h3>{html.escape(c)}</h3><ul>{"".join(f"<li>{x}</li>" for x in items)}</ul>' for c, items in FORMAT)
    tips = "".join(f"<li>{x}</li>" for x in TIPS)
    body = f'''<div class="wrap">

<div class="verpill">Visual v{SHOWN} &nbsp;·&nbsp; docs updated {FECHA} &nbsp;·&nbsp; <a href="changelog.html">what's new</a></div>

<h2 id="overview">Overview</h2>
<p class="lead">A Gantt chart for Power BI that answers two questions: is the plan on track, and does it fit on the slide? Tasks in a grid
with a time scale, up to three levels of collapsible groups with summary rows, milestones, a status line, late tasks marked, and
<strong>Fit to frame</strong> so the whole plan can be exported to PowerPoint or PDF. Data problems are counted in a footer, never hidden.
<strong>Pro</strong> adds the baseline (plan vs actual and slip), dependencies with the critical path, extra grid columns and six style
templates.</p>
{video}
<h2 id="start">Getting started</h2>
<div class="card">
<ol style="padding-left:20px;font-size:14px;color:var(--t2)">
<li>Add <strong>{html.escape(NAME)}</strong> to the page. With no fields it shows a start screen with these steps.</li>
<li>No plan at hand? Download the <a href="{REPO}/raw/main/Gantt_Dataset.xlsx">sample data</a>: a canning line project of a fictitious company, with every column the wells need.</li>
<li>Drag the task name to <strong>Task</strong> and, if names can repeat, a unique id to <strong>Task ID</strong>.</li>
<li>Drag Date columns to <strong>Start</strong> and <strong>End</strong> (or Start and <strong>Duration (days)</strong>). End is inclusive.</li>
<li>Optional: project, phase… to <strong>Group</strong> (up to 3 fields), and <strong>% Complete</strong>, <strong>Milestone</strong>, <strong>Status date</strong>.</li>
<li>While you edit, a three-step setup guide in the corner lists the fields, lets you try features on your data and pick a style. Close it with ✕ or Finish; reopen it in Format → Style template → Setup guide.</li>
</ol>
</div>

<h2 id="fields">Field Wells</h2>
{table(["Field", "Kind", "Required", "What it does"], [(f"<strong>{a}</strong>", b, c, d) for a, b, c, d in FIELDS])}
<p>Dates are read as calendar days, with no time zone or daylight-saving shift. Times of day are ignored and the footer says
\"times ignored (whole days)\".</p>

<h2 id="format">Format Pane</h2>
<div class="card">
{fmt}
</div>
<p>Format on the canvas: in format mode, click the time scale, the grid, the bar labels, the legend, the footer or the background to format them where they are.</p>

<h2 id="freepro">Free and Pro</h2>
{table(["Capability", "Free", "Pro"], FREE_PRO)}
<p>Without a licence, Pro features you turn on while editing are drawn working under a \"Pro preview\" watermark that names them.
Reading view shows the free chart. Pro is sold per user on Microsoft AppSource.</p>

<h2 id="plan">Plan vs actual (Pro)</h2>
<div class="card">
<ul>
<li>Add <strong>Baseline start</strong> and <strong>Baseline end</strong> (Date columns). The approved plan is drawn as a thin bar under each actual bar and each summary bar; planned milestones are an outlined diamond joined to the actual one.</li>
<li>When a task ends after its planned end, the part of the plan line from the planned end to the actual end is hatched in the late color.</li>
<li>Unfinished tasks and groups show the slip in days next to the bar: \"+5 d\" behind plan, \"−3 d\" ahead. <strong>Slip column in the grid</strong> adds it for every row.</li>
<li>The tooltip adds Planned start, Planned end and Slip (\"5 days behind plan\"); for a group with Work, the work behind plan.</li>
<li>The footer adds the verdict for the whole plan: \"N days behind plan\" and, with Work, the work behind followed by the name of that field.</li>
<li>The time scale widens to include the planned dates only when the plan is drawn.</li>
</ul>
</div>

<h2 id="deps">Dependencies &amp; critical path (Pro)</h2>
<div class="card">
<ul>
<li>Put in <strong>Predecessors</strong> the Task IDs each task waits for, separated by commas or semicolons (spaces also work when no ID contains one). Without Task ID, task names are used when they are unique.</li>
<li>Links are finish-to-start: an arrow from the end of the predecessor to the start of the successor.</li>
<li>A broken link — a successor that starts before its predecessor ends — is drawn dashed in the broken link color.</li>
<li>The critical path (on by default) outlines the tasks that set the finish of each project and colors the arrows between them; a broken link keeps its own dashed style; the legend explains the outline and the tooltip shows each task's slack in days.</li>
<li>Predecessors that are not in view (filtered out or unknown) are counted in the footer. Arrows to rows inside a folded group are not drawn.</li>
</ul>
</div>

<h2 id="fit">Fit to frame &amp; export</h2>
<div class="card">
<ul>
<li>Power BI exports to PowerPoint and PDF a picture of the visual at its size: rows below the scroll are left out.</li>
<li><strong>Fit to frame</strong> (Layout, on by default) first lowers the row height to the smallest readable size, then folds groups — deepest level first, finished groups first, then those furthest from the status date — until the plan fits. The footer says \"N groups folded to fit\".</li>
<li>If you expand a group by hand, your choice wins: Fit to frame pauses and, if the rows no longer fit, a scroll bar appears and the footer says \"Fit to frame paused\". It resumes when the tasks or their dates change, or when you turn Fit to frame off and on.</li>
<li>While editing, if the plan still needs a scroll bar, an <strong>export guide</strong> line marks where the export will end (Status footer → Export guide while editing).</li>
<li>The <strong>status footer</strong> reads like \"Status 01 Dec 2026 · 84 tasks · 6 milestones · 6 late · 2 without dates\", and lists every data warning: no dates, one date only, end before start, repeated names (add Task ID), % out of range, mixed % scales, rows without Work, missing rows.</li>
<li>The groups the author opens or closes while editing are kept in the report (not with Drilldown in Group). When the report opens, Fit to frame folds those opened by hand last. Folding done by a reader lasts only for that session.</li>
</ul>
</div>

<h2 id="tips">Tips &amp; Hints</h2>
<div class="card"><ul>{tips}</ul></div>

<h2 id="faq">FAQ</h2>
{faq}

<h2 id="trouble">Troubleshooting</h2>
{table(["What you see", "What to do"], TROUBLE)}

<h2 id="interaction">Selection and interaction</h2>
<div class="card">
<ul>
<li>Click a task to filter the rest of the page by it; click a summary row to select all its tasks. Ctrl/Cmd + click adds; click again to clear. Above 1,000 tasks the selection is marked only in the visual and the footer says so, so the page is never filtered by part of a group.</li>
<li>Click the chevron of a group to fold or unfold it without selecting.</li>
<li>Highlight: when another visual filters this one, the other tasks are dimmed and groups with highlighted tasks are outlined; no row is hidden.</li>
<li>Bookmarks restore the selection, not which groups are folded. Right-click opens the Power BI context menu. Report page tooltips are supported.</li>
<li>When the report author turns interactions off, clicks do not filter.</li>
</ul>
</div>

<h2 id="accessibility">Accessibility</h2>
<div class="card">
<ul>
<li>Keyboard: Tab into the rows; ↑/↓ move, Home/End and Page Up/Down jump, → unfolds a group or goes to the next row, ← folds it or goes to its parent, Enter or Space selects, Ctrl+Enter adds to the selection, Esc clears, Shift+F10 or the context-menu key opens the menu. The focused row shows its tooltip.</li>
<li>Rows are exposed to screen readers as a tree, with name, dates and % and their level, folded/unfolded and selected state.</li>
<li>High contrast: Automatic follows the Windows contrast theme, or force it On in the Accessibility card. Bars use the system colors, the baseline is a dashed outline and late tasks keep their \"!\".</li>
<li>Late tasks, broken links and warnings are marked with a sign or a line style as well as a color.</li>
<li>Text scales with the size of the visual, never below the Minimum text size; focus color and width are set in the Accessibility card.</li>
</ul>
</div>

<h2 id="languages">Languages</h2>
<p>The visual's own texts follow the report's language: English, Spanish, Portuguese (Brazil and Portugal), French, German, Italian,
Dutch, Polish, Japanese, Chinese (Simplified) and Korean — 12 languages. Dates and month names use the report's locale.</p>

<h2 id="contact">Support &amp; contact</h2>
<div class="contact-box"><div class="icon">✉</div><div>
<h3>Questions, bugs, ideas</h3>
<p>Write to <a href="mailto:support@tcviz.com">support@tcviz.com</a> — a person reads and replies — or open a thread in
<a href="{REPO}/discussions" target="_blank">GitHub Discussions</a>. Bugs: <a href="{REPO}/issues" target="_blank">GitHub Issues</a>.</p>
</div></div>

</div>
'''
    return page("Documentation", "Documentation", body, nav=nav, search=True)


def privacy():
    body = f'''<div class="wrap prose">
<h1>Privacy Policy</h1>
<p><strong>Last updated:</strong> {FECHA} (version {SHOWN})</p>
<h2>1. Overview</h2>
<p>{NAME} is a Power BI custom visual developed by TCViz (Tino Callarisa). This policy describes how data is handled when you use it.</p>
<h2>2. Data collection</h2>
<p>The visual <strong>does not collect, transmit or store any data</strong>. Every calculation — the group summaries, the time scale, the late
tasks, the slip against the baseline, the critical path — happens inside Power BI, on the data of your report. There is no telemetry.</p>
<h2>3. No network access</h2>
<p>The visual declares <strong>no network privileges</strong> (<code>"privileges": []</code>), so Power BI does not let it make any web request.
It uses only the Power BI visual APIs.</p>
<p>The <em>Guide</em> and <em>Video</em> links on the start screen ask Power BI to open this documentation or YouTube in your browser, only when you click them (Power BI
Desktop asks first). The visual sends nothing.</p>
<h2>4. Cookies and storage</h2>
<p>No cookies and no browser storage. Formatting settings, and the groups the report author folds while editing, are saved in your report by
Power BI, like the settings of any visual.</p>
<h2>5. Licensing</h2>
<p>To know whether you have a Pro licence, the visual asks Microsoft's licensing API in Power BI (<code>IVisualLicenseManager</code>). TCViz receives
no data from this check. See the <a href="https://privacy.microsoft.com/privacystatement">Microsoft Privacy Statement</a>.</p>
<h2>6. Third parties</h2>
<p>No analytics, tracking or advertising.</p>
<h2>7. Contact</h2>
<p><a href="mailto:support@tcviz.com">support@tcviz.com</a></p>
</div>
'''
    return page("Privacy Policy", "Privacy Policy", body)


def terms():
    free = "; ".join(r[0][0].lower() + r[0][1:] for r in FREE_PRO if r[1] == "✓")
    pro = "; ".join(r[0][0].lower() + r[0][1:] for r in FREE_PRO if r[1] == "—")
    body = f'''<div class="wrap prose">
<h1>Terms of Use</h1>
<p><strong>Effective date:</strong> {FECHA} &nbsp;·&nbsp; applies to version {SHOWN} and later</p>
<h2>1. Acceptance</h2>
<p>By installing or using {NAME} ("the Visual"), you agree to these Terms of Use. If you do not agree, do not install or use the Visual.</p>
<h2>2. License grant</h2>
<p>TCViz grants you a non-exclusive, non-transferable, revocable license to use the Visual within Microsoft Power BI, subject to these Terms
and any applicable Microsoft AppSource subscription terms.</p>
<p><strong>Free tier:</strong> available to all users at no cost. Includes: {html.escape(free)}.</p>
<p><strong>Pro tier:</strong> available through a Microsoft AppSource subscription, licensed per user. Adds: {html.escape(pro)}.
Without an active licence, Pro features are shown in edit mode only, as a preview marked with a watermark; reading view shows the free result.</p>
<h2>3. Restrictions</h2>
<ul>
<li>Do not reverse-engineer, decompile or disassemble the Visual, except where applicable law permits it.</li>
<li>Do not redistribute, resell, sublicense or transfer the Visual.</li>
<li>Do not remove or alter proprietary notices, branding or watermarks.</li>
<li>Do not use the Visual in breach of applicable laws.</li>
</ul>
<h2>4. Intellectual property</h2>
<p>The Visual, including its source code, design and documentation, is the intellectual property of TCViz. The source code is published on
GitHub for transparency and review; publication does not grant a licence to copy it or to build competing products.</p>
<h2>5. Disclaimer of warranties</h2>
<p>The Visual is provided "as is", without warranty of any kind, express or implied, including merchantability, fitness for a particular
purpose and non-infringement. TCViz does not warrant that the Visual will be error-free or uninterrupted.</p>
<h2>6. Limitation of liability</h2>
<p>To the maximum extent permitted by law, TCViz shall not be liable for any indirect, incidental, special, consequential or punitive damages
arising from the use of, or inability to use, the Visual.</p>
<h2>7. Updates</h2>
<p>TCViz may update the Visual and these Terms. Updated Terms are posted at this address with a new date; continued use means acceptance.</p>
<h2>8. Governing law</h2>
<p>These Terms are governed by the laws of Spain. Any dispute shall be resolved in the courts of Barcelona, Spain.</p>
<h2>9. Contact</h2>
<p><a href="mailto:support@tcviz.com">support@tcviz.com</a></p>
</div>
'''
    return page("Terms of Use", "Terms of Use", body)


def changelog():
    bloques = []
    for cab, items in CHANGES:
        lis = "".join(f"<li>{html.escape(x)}</li>" for x in items)
        bloques.append(f'<div class="card"><h3>{html.escape(cab)}</h3><ul>{lis}</ul></div>')
    body = f'<div class="wrap prose"><h1>Changelog</h1><p>{NAME} · current version {SHOWN}</p>{"".join(bloques)}</div>\n'
    return page("Changelog", "Changelog", body)


def main():
    os.makedirs(os.path.join(ROOT, "docs"), exist_ok=True)
    for nombre, f in (("support.html", support), ("privacy.html", privacy), ("terms.html", terms), ("changelog.html", changelog)):
        io.open(os.path.join(ROOT, "docs", nombre), "w", encoding="utf-8", newline="\n").write(f())
    io.open(os.path.join(ROOT, "docs", "index.html"), "w", encoding="utf-8", newline="\n").write(
        f'<!DOCTYPE html><meta charset="utf-8"><meta http-equiv="refresh" content="0; url=support.html"><title>{NAME}</title><a href="support.html">Documentation</a>\n')
    print("docs:", sorted(os.listdir(os.path.join(ROOT, "docs"))))


if __name__ == "__main__":
    main()
