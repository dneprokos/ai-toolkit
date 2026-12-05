# Sprint-health metrics — definitions and pitfalls

## Notation

For a sprint with start `t0` and end `t1`:

- `t0'` = `t0 + commitGraceMinutes` — issues added in the first minutes after
  pressing *Start sprint* still count as committed.
- `t1` = `completeDate` (closed) or the report clock `asOf` (active).
- `u(x)` = story points of x, or its count, by the sprint's unit.

| Set | Exact (changelog) | Approx (fields) |
|---|---|---|
| **Committed C** | in the sprint at `t0'` | in the sprint now and created ≤ `t0'` |
| **Added A** | not in C, in the sprint at some moment in (`t0'`, `t1`] | in the sprint now and created > `t0'` |
| **Removed R** | in C ∪ A, not in the sprint at `t1` | unknown |
| **Done D** | in the sprint at `t1`, status category done, done ≤ `t1` + grace, and (closed sprint) in no later sprint | same |
| **Carried out** | closed sprint: in the sprint at `t1`, not in D | same |
| **Carried in** | also in a sprint that started earlier | same |

```
say/do        = u(D ∩ C) / u(C)
scope change  = (u(A) + u(R)) / u(C)          R = 0 in approx mode
carry-over    = u(carried out) / u(C ∪ A − R)
progress      = u(D) / u(C ∪ A − R)          active sprint only
elapsed       = (asOf − t0) / (endDate − t0)
```

## Why say/do uses only committed work

Throughput (`u(D) / u(C)`) rewards adding easy work mid-sprint: commit 20,
finish 10 of it, add and finish 10 more, and the "ratio" is 100%. Say/do only
counts done work that was in the plan, so the same sprint reads 50%. Velocity
(`u(D)`) is still reported for capacity planning.

## Membership from the changelog

Each sprint-field change in the history carries `from` and `to` as
comma-separated sprint ids. Membership at time t is the `to` of the last change
≤ t, or the `from` of the first change if none happened yet; an issue created
after t is never a member. With no sprint changes recorded, the current field
value is taken to have held since creation.

Jira moves unfinished work at close by *adding* the next sprint (`3` → `3, 4`),
so a carried-over issue is still a member of the closed sprint at `t1` and
counts as carried out, not removed.

`sprint = X` in JQL returns only current members. An issue removed from the
sprint is visible only when it is in the export for another reason — usually a
later sprint inside the trend window. Removed scope is therefore a **lower
bound even in exact mode**; Jira's board sprint report (not exposed through the
MCP) is the only complete source.

## Done time

`statuscategorychangedate` — when the issue entered its current status
category — is the done time, falling back to `resolutiondate`. Re-opening and
re-closing an issue moves it.

## Cycle time

- **Exact:** first status change to a status not in `todoStatuses` → done time.
- **Approx:** created → done time, i.e. **lead time**, which includes backlog
  wait and is usually much longer.

Median and 85th percentile (nearest rank), in days with one decimal. The 85th
percentile is the useful one for forecasting: "85% of items finish within N
days".

## Status bands

| Closed sprint | Rule |
|---|---|
| on target | say/do ≥ `targets.sayDo` |
| below target | ≥ `targets.warnAt` |
| well below target | otherwise |

| Active sprint | Rule |
|---|---|
| on track | progress ≥ elapsed − 5 pts |
| slightly behind | ≥ elapsed − 20 pts |
| behind | otherwise |

Progress against elapsed time assumes linear burn, which no team has: work
finishes late in a sprint. Read *slightly behind* in the first half as normal.

## At risk (active sprint)

Open issues that are flagged, blocked by an open issue (link type
`blockerLinkType`, the inward "is blocked by" side), or still in the to-do
category once half the sprint has gone.

## Trend

Closed sprints whose start date falls inside the fetch window, newest
`trendSprints`, oldest first — all measured in approx mode so the rows are
comparable. Sprints that began before the window are dropped rather than shown
with a partial count. Hidden below `minSprintsForTrend` (3).

## Known gaps

- Re-estimation mid-sprint is invisible: points are read as they are now.
- Several boards on one project: set `boardId`, or the active sprint is
  ambiguous and the script stops.
- Story points on sub-tasks are ignored with the sub-tasks themselves.
