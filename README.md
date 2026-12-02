# Gantt Chart by TCViz

A Power BI custom visual: a Gantt chart with exact dates, phases that collapse and a plan that fits on one slide.
It answers one question: **are we late, by how much, and which task decides the end date?**

- Up to three group levels (project, phase…), each a summary row that adds up from its own tasks.
- Calendar days with the end day included; dates do not move with the time zone or daylight saving.
- Fit to frame folds groups until the whole plan fits the visual, ready for PowerPoint or PDF.
- A footer that says what is late and what is wrong with the data, instead of hiding it.
- **Pro:** plan vs actual with the slip in days, dependencies with the critical path and the slack of each task, extra
  grid columns and six collection style templates.

Documentation: https://tinocallarisa-web.github.io/gantt-chart/support.html
Video: https://www.youtube.com/watch?v=LyAm8kOcv2E
Privacy: https://tinocallarisa-web.github.io/gantt-chart/privacy.html ·
Terms: https://tinocallarisa-web.github.io/gantt-chart/terms.html
Sample data: [Gantt_Dataset.xlsx](Gantt_Dataset.xlsx) (a canning line project of a fictitious company)
Support: support@tcviz.com

## Field wells

| Well | Limit | What it does |
|---|---|---|
| Task | 1 field | The name of each row |
| Task ID | 1 field | Keeps tasks with the same name apart; Predecessors refer to it |
| Group | up to 3 fields | Collapsible summary rows: project, phase… |
| Start, End | 1 date each | End is inclusive; Duration (days) is used when End is empty |
| % Complete | 1 measure | 0–1 or 0–100, detected per column |
| Work | 1 measure | Hours or days of effort; weights the % of each group |
| Milestone | 1 field | Any value except empty, 0, No or False |
| Legend, Resource | 1 field each | Bar colour by category; owner in the tooltip or next to the bar |
| Status date | 1 date | Cut-off date for late tasks; empty = today |
| Predecessors (Pro) | 1 field | Task IDs separated by commas, finish-to-start |
| Baseline start, end (Pro) | 1 date each | The approved plan, under the actual bar |
| Grid columns (Pro) | up to 3 measures | Extra columns in the grid |
| Tooltips | up to 10 | Extra values in the tooltip |

Rows: blocks of 30,000, with up to 20 more blocks requested in the Power BI service; Desktop uses the first one.

## Privacy

The visual makes no network requests, declares no privileges and uses no browser storage. Everything is computed inside
the report.
