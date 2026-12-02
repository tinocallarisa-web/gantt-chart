# Gantt Chart by TCViz — Tips & Hints (1.0.0.0)

A Gantt chart with exact dates, phases that collapse and a plan that fits on one slide. Pro adds how late the plan is
and which tasks decide the end date. This page is the short version of everything worth knowing.
Full documentation, with search: <https://tinocallarisa-web.github.io/gantt-chart/support.html>

## Quick start

1. Task and Task ID: one row per task. The ID keeps two tasks with the same name apart.
2. Start and End: columns of type Date, not a date hierarchy. The end day counts.
3. Group: project, phase or both, from the outside in.
4. % Complete: 0–1 or 0–100, the visual detects which.

The most common surprise: some phases are folded and you did not fold them. Fit to frame did, so that the plan fits; the
footer says how many. Make the visual taller, open a phase with its arrow, or turn off Format → Layout → Fit to frame.

## Field wells

| Well | Limit | What it does |
|---|---|---|
| Task | 1 field | The name of each row. |
| Task ID | 1 field | Unique ID. Without it, tasks with the same name in the same group arrive merged. |
| Group | up to 3 fields | Collapsible summary rows: project, phase… |
| Start, End | 1 date each | End is inclusive: a task from Monday to Friday lasts 5 days. |
| Duration (days) | 1 measure | Calendar days, weekends included. Used only when End is empty. |
| % Complete | 1 measure | The filled part of each bar. |
| Work | 1 measure | Hours or days of effort. Weights the % of each group; without it, duration does. |
| Milestone | 1 field | Any value except empty, 0, No or False draws the row as a milestone. |
| Legend, Resource | 1 field each | Bar colour by category; text you can show next to the bar. |
| Status date | 1 date | The "as of" date of the report. Empty = today. |
| Predecessors (Pro) | 1 text field | The Task IDs this task waits for, separated by commas. Finish-to-start. |
| Baseline start, end (Pro) | 1 date each | The approved plan. |
| Grid columns (Pro) | up to 3 measures | Extra columns in the grid. |
| Tooltips | up to 10 | Extra values in the tooltip; report page tooltips work too. |

Rows: up to 30,000 at a time. In the service the visual asks for up to 20 more blocks; in Desktop it uses the first
one, and the footer says when rows were left out.

## Reading it

- The dark part of a bar is the work done; the light part is what is left.
- A summary bar runs from the earliest start to the latest end of its tasks. It has no filled part on purpose: the % of
  a group is work, not time, and drawn on a time axis it would look like being ahead.
- "!" marks a late task: it ended before the status date and is not at 100%. A task without % Complete is never marked.
- A dashed outline without fill is a task with only one date. Dashed with fill: its end is before its start.
- The footer is the summary: status date, tasks, milestones, late tasks and anything odd in the data.

## Format pane

- Style template — Report theme (free) or Boardroom, Ledger, Editorial, Signal, Aurora, Terrace (Pro). Your own settings
  win, the background included. The setup guide can be turned back on here.
- Layout — fit to frame, start expanded or collapsed, row height, order by start date, name or model order, and
  Drilldown in Group.
- Time scale — automatic unit or a fixed one, ISO or US weeks, first month of the fiscal year, weekend shading.
- Grid — which columns to show and how wide the grid is. When it is narrow, Duration goes first, then the dates.
- Bars — colour with conditional formatting (fx), height, and what the label shows: name, %, resource or dates.
- Summary rows, Milestones, Today and status, Legend, Status footer, Dependencies, Plan vs actual, Accessibility,
  Background.
- Format on the canvas: in format mode, click the part you want to change.

## Pro

- Plan vs actual: the thin bar under each task is the plan, the hatched part is the slip. "+17 d" is written next to
  what is not finished. The slip of a group compares its end with its planned end; it is not the sum of its tasks.
- The footer gives the verdict: days behind plan and, with Work, the work behind, followed by the name of that field.
- Predecessors: finish-to-start arrows. A dashed red one means the next task starts before the previous one ends.
- Critical path: the outlined tasks set the end date. The tooltip of the others gives their slack, the days they can
  slip before the end moves. With several projects in the first Group field, each one has its own critical path.
- Grid columns: added up in summary rows only when they are a Sum or a Count of a column. Averages, distinct counts and your
  own measures show "—" there.

## Interaction

- Click a task to filter the page; Ctrl+click adds. Clicking a group selects all its tasks (up to
  1,000; above that they are marked only in the visual, and the footer says so).
- The arrow of a group opens and closes it. While you edit, what you open and fold is saved with the
  report. Bookmarks restore the selection, not the folding.
- Drilldown in Group turns on the Power BI drill buttons. "Go to next level" replaces the project with its phases;
  "Expand all down one level" keeps the project and adds them.
- Keyboard: up and down between rows, right and left to open and close, Enter selects, Esc clears, Shift+F10 opens the
  Power BI menu.

## Good to know

- For PowerPoint or PDF, leave Fit to frame on: Power BI exports only what is in view, and it needs a field in
  Group to have something to fold. Files exported from the Power BI service showed the free chart in our tests; from
  Desktop they kept Pro. If rows stay out, a red line shows
  where the export ends while you edit.
- Opening a group by hand pauses Fit to frame. A filter that changes the tasks, or turning it off and on, starts it again.
- For a month-end report, put the closing date in Status date: the late tasks will not change every day it is opened.
- "Start and End must be dates": the column is text or a number. Change its type to Date in Power Query.
- A colour rule (fx) on the bars wins over Legend, and the legend hides its colours because they no longer apply.
- Only the project shows, without its phases: Drilldown in Group is on. Turn it off to get every level at once.

## Free and Pro

Free is a complete Gantt chart: groups with summary rows, progress, milestones, status date, late tasks, fit to frame,
the footer with the data warnings, drilldown, conditional formatting (fx), Report theme, filtering, highlight, keyboard,
high contrast and 12 languages. While editing without a licence, Pro features are drawn working on your own data under a
Pro preview watermark; reading view shows the free result.

## Privacy

No network requests and no privileges: everything is computed inside your report.

Questions: <https://github.com/tinocallarisa-web/gantt-chart/discussions> · support@tcviz.com
