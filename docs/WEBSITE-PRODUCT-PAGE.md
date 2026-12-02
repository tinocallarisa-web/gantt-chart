# Ficha de tcviz.com — Gantt Chart by TCViz

Entrada para `src/data.jsx` del repo tcviz-web. Es también la fuente de `tools/gen_infographic.py` (infografías y
capturas de la ficha de AppSource): se corrige aquí, no en la imagen. Todo lo que dice sale del código de la 1.0
(capabilities.json, src/visual.ts, src/modelo.ts) y de docs/support.html.

Pendiente al publicar: `pending: false`, `appSource`, `youtube` (solo `https://www.youtube.com/watch?v=…`), `updated`,
imágenes con su `?v=`. Precio decidido por Tino el 02-12-2026: 1,99 USD/mes · 19 USD/año (plan `gantt-chart-pro`);
con prueba gratuita (Tino, 02-12-2026; se marca en Partner Center y no se promete aquí).

```js
  {
    id: "gantt-chart", pending: true,
    docs: "https://tinocallarisa-web.github.io/gantt-chart/support.html",
    certified: false,
    screenshot: "/logos/screenshots/gantt-chart.png?v=1",
    infographic: "/logos/screenshots/gantt-chart-infographic.png?v=1",
    appSource: "",
    youtube: "https://www.youtube.com/watch?v=LyAm8kOcv2E",
    guide: "/guides/gantt-chart.html",
    name: "Gantt Chart by TCViz",
    icon: "/logos/icons/gantt-chart.png",
    tagline: "Gantt chart for Power BI: plan vs actual with the slip in days, critical path, and the whole plan on one slide.",
    seoTitle: "Gantt Chart for Power BI: Plan vs Actual, Critical Path, Fits on One Slide | tcviz",
    seoDescription: "A Power BI Gantt chart with collapsible phases, exact dates and honest summary rows. Fit to frame puts the whole plan on one PowerPoint slide. Plan vs actual, critical path and grid columns in Pro.",
    category: "Change over time",
    price: 1.99,
    version: "1.0.0.0",
    updated: "",
    downloads: 0,
    rating: 0,
    tags: ["Gantt", "Project plan", "Plan vs actual", "Critical path"],
    summary: "A Gantt chart shows when each task runs. The meeting asks something else: are we late, by how much, and which task decides the end date. Gantt Chart by TCViz draws the plan with collapsible phases and exact dates (end day included, no time-zone shifts), summary rows that add up from the tasks, late tasks marked, and a footer that says what is wrong with the data instead of hiding it. Fit to frame folds the plan until it fits, so the whole schedule goes onto one PowerPoint slide. Pro adds the approved plan under each bar with the slip in days, dependency arrows with the critical path, extra grid columns and six style templates.",
    features: [
      { id: "F01", name: "Collapsible phases", desc: "Up to three group levels (project, phase…), each a summary row from the earliest start to the latest end.", free: true, pro: true },
      { id: "F02", name: "Exact dates", desc: "Calendar days with the end day included; no shift between Desktop and the service, or across daylight saving.", free: true, pro: true },
      { id: "F03", name: "Honest summaries", desc: "Group % is the work done, weighted by duration or by the Work field — never a simple average or a count.", free: true, pro: true },
      { id: "F04", name: "Fits on one slide", desc: "Fit to frame shrinks the rows and folds groups to fit the visual, and says how many it folded.", free: true, pro: true },
      { id: "F05", name: "Late and odd data, said", desc: "Late tasks marked with !; the footer counts tasks without dates, with one date, ending before they start.", free: true, pro: true },
      { id: "F06", name: "Milestones and status date", desc: "Milestones as diamonds, circles or flags; a status date for reports frozen at month end, or today.", free: true, pro: true },
      { id: "F07", name: "Drilldown and native interactions", desc: "Drilldown in Group, cross-filtering, highlight, tooltips, keyboard, high contrast, on-object formatting.", free: true, pro: true },
      { id: "F08", name: "Conditional formatting (fx)", desc: "fx on the bar colour; the number format of each measure, dynamic format strings included; 12 languages.", free: true, pro: true },
      { id: "F09", name: "Plan vs actual", desc: "The approved plan under each bar, the slip hatched and written as +N d, a Slip column and days behind in the footer.", free: false, pro: true },
      { id: "F10", name: "Dependencies and critical path", desc: "Finish-to-start arrows, broken links marked, the critical path of each project outlined and the slack of every task.", free: false, pro: true },
      { id: "F11", name: "Grid columns", desc: "Up to three measures as extra columns, summed in the summary rows only when the sum is meaningful.", free: false, pro: true },
      { id: "F12", name: "Collection styles", desc: "Boardroom, Ledger, Editorial, Signal, Aurora and Terrace.", free: false, pro: true }
    ],
    dataRoles: [
      { role: "Task", kind: "Grouping", required: true, desc: "The name of each row." },
      { role: "Task ID", kind: "Grouping", required: false, desc: "Keeps tasks with the same name apart; Predecessors refer to it." },
      { role: "Group", kind: "Grouping", required: false, desc: "Up to 3 fields: project, phase… Each value is a collapsible summary row." },
      { role: "Start / End", kind: "Measure", required: true, desc: "Date columns. End is inclusive; Duration (days) can replace End." },
      { role: "% Complete", kind: "Measure", required: false, desc: "0–1 or 0–100, detected per column." },
      { role: "Milestone", kind: "Grouping or measure", required: false, desc: "Rows drawn as a diamond, circle or flag." },
      { role: "Work", kind: "Measure", required: false, desc: "Hours or days per task: weights the % of each group." },
      { role: "Legend / Resource", kind: "Grouping", required: false, desc: "Bar colour by category; owner in the tooltip or next to the bar." },
      { role: "Status date", kind: "Measure", required: false, desc: "Cut-off date for late tasks and the status line. Empty = today." },
      { role: "Predecessors (Pro)", kind: "Grouping", required: false, desc: "Task IDs this task waits for, separated by commas." },
      { role: "Baseline start / end (Pro)", kind: "Measure", required: false, desc: "The approved plan, drawn under the actual bar." },
      { role: "Grid columns (Pro)", kind: "Measure", required: false, desc: "Up to 3 measures as extra columns." },
      { role: "Tooltips", kind: "Measure", required: false, desc: "Extra values in the tooltip." }
    ],
    quickStart: [
      "Install Gantt Chart by TCViz from Microsoft AppSource",
      "Drag the task name into Task and its ID into Task ID",
      "Drag project and phase into Group, and the start and end dates into Start and End",
      "With Pro, add the planned dates to Baseline and the task IDs it waits for to Predecessors"
    ],
    freemium: {
      free: "A complete, exact Gantt chart: up to three levels of collapsible summary rows, % complete weighted by duration or by Work, milestones, legend and resource, today line or status date, late tasks marked, data warnings in the footer, fit to frame for PowerPoint and PDF, time scale with ISO or US weeks and fiscal year, drilldown in Group, conditional formatting (fx), tooltips, highlight, keyboard, high contrast, setup guide and 12 languages. It does not cut your tasks: up to 30,000 rows per block, with 20 more blocks in the service.",
      pro: [
        "Plan vs actual with the slip in days",
        "Slip column and days behind in the footer",
        "Dependency arrows and broken links",
        "Critical path with the slack of every task",
        "Up to 3 grid columns",
        "Six collection styles"
      ]
    },
    formattingPane: [
      { group: "Style template", items: "Report theme; Boardroom, Ledger, Editorial, Signal, Aurora, Terrace (Pro); setup guide" },
      { group: "Layout", items: "Fit to frame, start expanded or collapsed, row height, row lines, drilldown in Group, order by start, name or model" },
      { group: "Time scale", items: "Automatic or fixed unit, week start (ISO or US), fiscal year start, weekend shading, gridlines, font" },
      { group: "Grid", items: "Columns shown, width, header, font" },
      { group: "Bars", items: "Colour with fx, bar height, label position and content, font" },
      { group: "Summary rows, Milestones", items: "Colour, bold, task count; milestone shape, colour, label" },
      { group: "Today and status", items: "Today line, late tasks marked, colours" },
      { group: "Legend, Status footer", items: "Position, font; footer and export guide" },
      { group: "Dependencies, Plan vs actual (Pro)", items: "Arrows, broken links, critical path; plan colour, slip in days, Slip column" },
      { group: "Background", items: "Colour of the whole visual" },
      { group: "Accessibility", items: "High contrast, focus colour and width, minimum text size" }
    ]
  },
```
