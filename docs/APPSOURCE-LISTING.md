# AppSource Listing — Gantt Chart by TCViz 1.0.0.0

Copy ready to paste into Partner Center, English only. **Editing this file does not change the offer**: every field
is pasted by hand in Partner Center. The description is pasted as HTML: `python C:\tcviz\utillaje\ficha_html.py .`
writes `docs/APPSOURCE-DESCRIPTION.html`.

Limits: *Search results summary* 100 characters, *Description* 5,000 characters including the HTML tags (cut silently),
*Certification notes* 2,500 counted with CRLF and **cleared on every resubmission**.

Rules for this listing: no comparison with other marketplace visuals; no superlatives that cannot be proven. "Dynamic
format strings" and "conditional formatting (fx)" written as such. Never mention the organisation licence (policy 100.4).
Do not promise Pro features in files exported from the Power BI service (tested 01-12-2026: they come out as Free).

---

## Offer name

```
Gantt Chart by TCViz
```

## Search results summary (max 100)

```
Gantt chart that fits on one slide, with exact dates. Plan vs actual and critical path in Pro.
```

## Keywords (3)

```
gantt chart
plan vs actual
critical path
```

- `gantt chart` — the name of the type; Power BI has no native one, so whoever needs it searches for it here.
- `plan vs actual` — the problem Pro solves: a steering meeting with a date to explain.
- `critical path` — the term of whoever already plans projects: low volume, high intent.

No search-volume data behind this choice.

## Description

```
The project meeting does not ask for a chart of dates. It asks whether you are late, by how much, and which task decides the end. And then someone wants the plan on a slide, where half of it has disappeared below the scroll bar.

Gantt Chart by TCViz draws the whole plan so that it can be read and presented: phases that collapse, dates that are exact, summary rows that add up, and a layout that folds its groups to fit the space you give it.

READ THE PLAN

• Up to three group levels, such as project and phase, each with a summary row you can collapse
• Calendar days with the end day included; dates do not move with the time zone or daylight saving
• Percent complete of each group weighted by duration, or by the hours you put in Work
• Milestones, a today line or your own status date, and late tasks marked
• Fit to frame: rows shrink and then groups fold to fit the visual, and the footer says how many were folded
• Tasks without dates, with one date or ending before they start are counted in the footer, not hidden

PRO

• Plan vs actual: the approved plan under each bar, the slip hatched and written in days
• Days behind plan in the footer, and hours behind when you use Work; optional Slip column
• Dependencies: finish-to-start arrows, with links that are not respected marked
• Critical path: the chain that sets the end date of each project outlined, and the slack of the other tasks in the tooltip
• Up to three measures as extra grid columns; six collection style templates

FREE AND PRO

The free version is a complete Gantt chart and does not cut your tasks: groups, progress, milestones, status date, fit to frame and the data warnings are all in it. Pro adds how late the plan is and why. Turn on a Pro capability while editing without a licence and it is drawn working, on your own data, under a "Pro preview" watermark that names it; reading view shows the free result.

WORKS LIKE A NATIVE VISUAL

• Click a task or a group to filter the page; highlight from other visuals; optional drilldown in Group; report page tooltips
• Conditional formatting (fx) on the bar colour; the number format of each measure, dynamic format strings included
• Power BI context menu, keyboard navigation, high contrast and an Accessibility card
• Report theme, format on the canvas, a setup guide, and Format pane and texts in 12 languages

PRIVACY

The visual makes no network requests and declares no privileges, so Power BI does not let it send anything anywhere. Everything is computed inside your report.

GETTING STARTED

1. Task and Task ID: one row per task; the ID keeps tasks with the same name apart.
2. Start and End: date columns. Use Duration if you have no end date.
3. Group: project, phase or both. With Pro, add the planned dates to Baseline and the IDs each task waits for to Predecessors.

Video: https://www.youtube.com/watch?v=LyAm8kOcv2E
Documentation, FAQ and sample data: https://tinocallarisa-web.github.io/gantt-chart/support.html
Questions: https://github.com/tinocallarisa-web/gantt-chart/discussions
Support: support@tcviz.com
```

## Plan

| Field | Value |
|---|---|
| Plan ID | **`gantt-chart-pro`** (exactly this: the code checks it) |
| Plan name | Gantt Chart Pro |
| Price | 1.99 USD per user per month, 19 USD per user per year (Tino, 02-12-2026; round local prices with `utillaje/redondear_precios.py`) |
| Trial | Yes, free trial (Tino, 02-12-2026), as the other 1.99 plans |
| Plan description | Pro adds plan vs actual with the slip in days, dependency arrows with the critical path and the slack of each task, up to three extra grid columns and six style templates. Includes everything in the free version. |

## Offer setup

| Field | Value |
|---|---|
| Offer ID | `gantt-chart-tcviz` (the code expects `tino_callarisa.gantt-chart-tcviz.<plan>`; it can never be changed) |
| Offer alias | `gantt-chart-by-tcviz` |
| Categories (max 2) | Change over time; Comparison |
| Industries (max 2) | Manufacturing; Professional services |
| Video | https://www.youtube.com/watch?v=LyAm8kOcv2E |
| Support / documentation | https://tinocallarisa-web.github.io/gantt-chart/support.html |
| Privacy | https://tinocallarisa-web.github.io/gantt-chart/privacy.html |
| Terms (EULA) | https://tinocallarisa-web.github.io/gantt-chart/terms.html |
| Logo | `assets/logo_300x300.png` |
| Images (Partner Center takes 5, in this order) | `assets/Screenshot_1.png`, `Screenshot_2.png`, `Screenshot_3.png`, `Screenshot_4.png`, `Screenshot_5.png` (1366x768) |
| Infographics | `assets/infographic.png`, `assets/infographic-pro.png`: for the website, not for Partner Center (small text, policy 100.3.2.2) |
| Certification notes | `docs/CERTIFICATION-NOTES-SHORT.txt` |
| Sample .pbix | `Model.pbix` (03-12-2026, production package 1.0.0.0, checked; not in git) |
