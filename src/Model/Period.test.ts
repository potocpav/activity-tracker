import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as D from "./Date.ts";
import * as P from "./Period.ts";
import type { StatPeriod, WeekStart } from "./StoreTypes";

const d = (iso: string): D.Day => {
  const value = D.fromISODate(iso);
  if (value === null) throw new Error(`bad date ${iso}`);
  return value;
};
const iso = (day: D.Day) => D.toISODate(day);
const span = (interval: P.DayInterval | null) => (interval === null ? null : [iso(interval.lo), iso(interval.hi)]);

const noData: P.DataExtent = { first: null, last: null, lastActive: null };
const today = d("2026-12-20"); // a Sunday
const rel = (unit: D.PeriodUnit, from: number, to = from): P.RelativePeriod => ({ type: "relative", unit, from, to });
const abs = (unit: D.PeriodUnit, from: string, to = from): P.AbsolutePeriod => ({ type: "absolute", unit, from, to });

describe("Date additions", () => {
  test("periodOf picks the unit holding a day", () => {
    assert.deepEqual(D.periodOf("day", "monday", today), today);
    assert.equal(iso(D.firstDay(D.periodOf("week", "monday", today))), "2026-12-14");
    assert.equal(iso(D.firstDay(D.periodOf("week", "sunday", today))), "2026-12-20");
    assert.equal(iso(D.firstDay(D.periodOf("month", "monday", today))), "2026-12-01");
    assert.equal(iso(D.firstDay(D.periodOf("quarter", "monday", today))), "2026-10-01");
    assert.equal(iso(D.firstDay(D.periodOf("year", "monday", today))), "2026-01-01");
  });

  test("periodsBetween counts units", () => {
    assert.equal(D.periodsBetween(D.month(d("2026-01-31")), D.month(d("2026-12-01"))), 11);
    assert.equal(D.periodsBetween(D.year(today), D.year(d("2020-06-01"))), -6);
  });
});

describe("periodInterval", () => {
  const interval = (period: StatPeriod, weekStart: WeekStart = "monday", extent = noData) =>
    span(P.periodInterval(period, today, extent, weekStart));

  test("relative units span whole units, future days included", () => {
    assert.deepEqual(interval(rel("day", 0)), ["2026-12-20", "2026-12-20"]);
    assert.deepEqual(interval(rel("week", 0)), ["2026-12-14", "2026-12-20"]);
    assert.deepEqual(interval(rel("week", 0), "sunday"), ["2026-12-20", "2026-12-26"]);
    assert.deepEqual(interval(rel("month", -1)), ["2026-11-01", "2026-11-30"]);
    assert.deepEqual(interval(rel("quarter", 0)), ["2026-10-01", "2026-12-31"]);
    assert.deepEqual(interval(rel("quarter", 1)), ["2027-01-01", "2027-03-31"]);
    assert.deepEqual(interval(rel("year", -2, 0)), ["2024-01-01", "2026-12-31"]);
  });

  test("the last N days end today", () => {
    assert.deepEqual(interval(rel("day", -29, 0)), ["2026-11-21", "2026-12-20"]);
    assert.deepEqual(interval(rel("day", -364, 0)), ["2025-12-21", "2026-12-20"]);
  });

  test("absolute units do not move with today", () => {
    assert.deepEqual(interval(abs("month", "2024-02-01")), ["2024-02-01", "2024-02-29"]);
    assert.deepEqual(interval(abs("month", "2026-06-01", "2026-07-01")), ["2026-06-01", "2026-07-31"]);
    assert.deepEqual(interval(abs("year", "2024-01-01")), ["2024-01-01", "2024-12-31"]);
    assert.deepEqual(interval(abs("day", "2026-01-04")), ["2026-01-04", "2026-01-04"]);
  });

  test("an absolute week follows the week start", () => {
    // Stored by its first day; a different week start takes the week holding that day
    assert.deepEqual(interval(abs("week", "2026-01-05"), "monday"), ["2026-01-05", "2026-01-11"]);
    assert.deepEqual(interval(abs("week", "2026-01-05"), "sunday"), ["2026-01-04", "2026-01-10"]);
  });

  test("all time and the last active day go by the data", () => {
    const extent: P.DataExtent = { first: d("2020-03-01"), last: d("2027-01-05"), lastActive: d("2026-12-18") };
    assert.deepEqual(interval({ type: "all" }, "monday", extent), ["2020-03-01", "2027-01-05"]);
    assert.deepEqual(interval({ type: "all" }), ["2026-12-20", "2026-12-20"]);
    assert.deepEqual(interval({ type: "last_active_day" }, "monday", extent), ["2026-12-18", "2026-12-18"]);
    assert.equal(interval({ type: "last_active_day" }), null);
  });
});

describe("labels", () => {
  const label = (period: StatPeriod) => P.periodLabel(period, "monday");

  test("relative", () => {
    assert.equal(label(rel("day", -1)), "Yesterday");
    assert.equal(label(rel("day", 0)), "Today");
    assert.equal(label(rel("day", 1)), "Tomorrow");
    assert.equal(label(rel("day", -2)), "2 days ago");
    assert.equal(label(rel("day", 3)), "In 3 days");
    assert.equal(label(rel("week", -1)), "Last week");
    assert.equal(label(rel("month", 0)), "This month");
    assert.equal(label(rel("quarter", 1)), "Next quarter");
    assert.equal(label(rel("year", -1)), "Last year");
    assert.equal(label(rel("month", -3)), "3 months ago");
    assert.equal(label(rel("week", 2)), "In 2 weeks");
    assert.equal(label(rel("year", 1)), "Next year");
  });

  test("relative ranges", () => {
    assert.equal(label(rel("day", -29, 0)), "Last 30 days");
    assert.equal(label(rel("day", -6, 0)), "Last 7 days");
    assert.equal(label(rel("month", -3, 0)), "3 months ago – This month");
    assert.equal(label(rel("day", -5, -1)), "5 days ago – Yesterday");
  });

  test("absolute", () => {
    assert.equal(label(abs("day", "2026-01-04")), "Sun, 4 Jan 2026");
    assert.equal(label(abs("week", "2026-01-05")), "5 – 11 Jan 2026");
    assert.equal(label(abs("week", "2025-12-29")), "29 Dec 2025 – 4 Jan 2026");
    assert.equal(label(abs("month", "2026-06-01")), "June 2026");
    assert.equal(label(abs("quarter", "2026-01-01")), "Q1 2026");
    assert.equal(label(abs("year", "2024-01-01")), "2024");
  });

  test("absolute ranges", () => {
    assert.equal(label(abs("month", "2026-06-01", "2026-07-01")), "June – July 2026");
    assert.equal(label(abs("month", "2025-12-01", "2026-01-01")), "December 2025 – January 2026");
    assert.equal(label(abs("quarter", "2026-01-01", "2026-07-01")), "Q1 – Q3 2026");
    assert.equal(label(abs("year", "2020-01-01", "2024-01-01")), "2020 – 2024");
    assert.equal(label(abs("day", "2026-06-03", "2026-07-21")), "3 Jun – 21 Jul 2026");
    assert.equal(label(abs("week", "2026-01-05", "2026-01-12")), "5 – 18 Jan 2026");
  });

  test("plain periods", () => {
    assert.equal(label({ type: "all" }), "All time");
    assert.equal(label({ type: "last_active_day" }), "Last active day");
  });

  test("date ranges", () => {
    assert.equal(P.dateRangeLabel(d("2026-11-01"), d("2026-11-30")), "1 – 30 Nov 2026");
    assert.equal(P.dateRangeLabel(d("2026-11-28"), d("2026-12-04")), "28 Nov – 4 Dec 2026");
    assert.equal(P.dateRangeLabel(d("2026-12-28"), d("2027-01-03")), "28 Dec 2026 – 3 Jan 2027");
    assert.equal(P.dateRangeLabel(d("2026-12-20"), d("2026-12-20")), "Sun, 20 Dec 2026");
  });
});

describe("editing", () => {
  test("stepping one end pushes the other along", () => {
    assert.deepEqual(P.stepEnd(rel("day", -5, -2), "from", 4, "monday"), rel("day", -1, -1));
    assert.deepEqual(P.stepEnd(rel("day", -5, -2), "to", -4, "monday"), rel("day", -6, -6));
    assert.deepEqual(P.stepEnd(rel("day", -5, -2), "from", 1, "monday"), rel("day", -4, -2));
    assert.deepEqual(
      P.stepEnd(abs("month", "2026-06-01", "2026-07-01"), "from", 3, "monday"),
      abs("month", "2026-09-01", "2026-09-01"),
    );
    assert.deepEqual(
      P.stepEnd(abs("month", "2026-06-01", "2026-07-01"), "to", -2, "monday"),
      abs("month", "2026-05-01", "2026-05-01"),
    );
    assert.deepEqual(
      P.stepEnd(abs("month", "2026-12-01"), "to", 1, "monday"),
      abs("month", "2026-12-01", "2027-01-01"),
    );
  });

  test("stepping both keeps the length", () => {
    assert.deepEqual(P.stepBoth(rel("month", -2, 0), -3, "monday"), rel("month", -5, -3));
    assert.deepEqual(
      P.stepBoth(abs("year", "2020-01-01", "2021-01-01"), 2, "monday"),
      abs("year", "2022-01-01", "2023-01-01"),
    );
  });

  test("relative and absolute convert both ways", () => {
    assert.deepEqual(P.toAbsolute(rel("month", 0), today, "monday"), abs("month", "2026-12-01"));
    assert.deepEqual(P.toAbsolute(rel("day", -29, 0), today, "monday"), abs("day", "2026-11-21", "2026-12-20"));
    assert.deepEqual(P.toRelative(abs("month", "2026-11-01"), today, "monday"), rel("month", -1));
    assert.deepEqual(P.toRelative(abs("week", "2026-12-21"), today, "monday"), rel("week", 1));
  });

  test("changing the unit keeps the start", () => {
    // December 2026 starts on a Tuesday, in the week of Monday 30 November
    assert.deepEqual(P.changeUnit(abs("month", "2026-12-01"), "week", today, "monday"), abs("week", "2026-11-30"));
    assert.deepEqual(P.changeUnit(rel("month", 0), "week", today, "monday"), rel("week", -2));
    assert.deepEqual(P.changeUnit(rel("day", -29, 0), "month", today, "monday"), rel("month", -1, 0));
    assert.deepEqual(P.changeUnit(abs("day", "2026-06-15"), "year", today, "monday"), abs("year", "2026-01-01"));
  });

  test("switching modes starts from the period at hand, or this month", () => {
    assert.deepEqual(P.switchMode({ type: "all" }, "relative", today, "monday"), rel("month", 0));
    assert.deepEqual(P.switchMode({ type: "all" }, "absolute", today, "monday"), abs("month", "2026-12-01"));
    assert.deepEqual(P.switchMode(rel("year", -1), "absolute", today, "monday"), abs("year", "2025-01-01"));
  });

  test("setting an end from a picked day", () => {
    assert.deepEqual(
      P.setEndDay(abs("week", "2026-01-05"), "from", d("2026-03-04"), "monday"),
      abs("week", "2026-03-02"),
    );
    assert.deepEqual(
      P.setEndDay(abs("month", "2026-01-01", "2026-03-01"), "to", d("2026-02-14"), "monday"),
      abs("month", "2026-01-01", "2026-02-01"),
    );
  });

  test("an absolute period over picked days", () => {
    assert.deepEqual(
      P.absolutePeriod("month", d("2026-06-14"), d("2026-07-31"), "monday"),
      abs("month", "2026-06-01", "2026-07-01"),
    );
    assert.deepEqual(P.absolutePeriod("day", d("2026-06-14"), d("2026-06-14"), "monday"), abs("day", "2026-06-14"));
  });

  test("a graph selection keeps the graph's coarseness", () => {
    assert.deepEqual(
      P.selectionPeriod("month", [d("2026-07-01"), d("2026-06-01")], "monday"),
      abs("month", "2026-06-01", "2026-07-01"),
    );
    assert.deepEqual(P.selectionPeriod("week", [d("2026-01-05")], "monday"), abs("week", "2026-01-05"));
    assert.deepEqual(
      P.selectionPeriod("point", [d("2026-03-04"), d("2026-03-02"), d("2026-03-04")], "monday"),
      abs("day", "2026-03-02", "2026-03-04"),
    );
    assert.equal(P.selectionPeriod("day", [], "monday"), null);
  });

  test("dropping the end", () => {
    assert.deepEqual(P.dropEnd(rel("day", -29, 0)), rel("day", -29));
  });
});

describe("dragSteps", () => {
  test("a slow drag takes a step per DRAG_STEP_PX, right going back in time", () => {
    assert.deepEqual(P.dragSteps(0, P.DRAG_STEP_PX * 2.5, 100), { steps: -2, carry: P.DRAG_STEP_PX * 0.5 });
    assert.deepEqual(P.dragSteps(0, -P.DRAG_STEP_PX, 100), { steps: 1, carry: 0 });
  });

  test("the carry adds up across calls", () => {
    const first = P.dragSteps(0, P.DRAG_STEP_PX * 0.6, 50);
    assert.equal(first.steps, 0);
    const second = P.dragSteps(first.carry, P.DRAG_STEP_PX * 0.6, 50);
    assert.equal(second.steps, -1);
  });

  test("a fast drag covers more steps for the same distance", () => {
    const slow = P.dragSteps(0, 100, 200).steps;
    const fast = P.dragSteps(0, 100, 2000).steps;
    assert.ok(Math.abs(fast) > Math.abs(slow) * 5, `${fast} vs ${slow}`);
  });
});

describe("migratePeriods", () => {
  test("maps every old name", () => {
    const cases: [string, StatPeriod][] = [
      ["today", rel("day", 0)],
      ["this_week", rel("week", 0)],
      ["this_month", rel("month", 0)],
      ["this_quarter", rel("quarter", 0)],
      ["this_year", rel("year", 0)],
      ["last_7_days", rel("day", -6, 0)],
      ["last_30_days", rel("day", -29, 0)],
      ["last_90_days", rel("day", -89, 0)],
      ["last_365_days", rel("day", -364, 0)],
      ["last_active_day", { type: "last_active_day" }],
      ["all_time", { type: "all" }],
    ];
    for (const [old, period] of cases) {
      assert.deepEqual(P.migratePeriod(old), period, old);
    }
  });

  test("migrates stats and the data list", () => {
    const activity = { stats: [{ filter: { period: "this_week" } }], dataFilter: { period: "last_7_days" } };
    P.migratePeriods(activity);
    assert.deepEqual(activity.stats[0].filter.period, rel("week", 0));
    assert.deepEqual(activity.dataFilter.period, rel("day", -6, 0));
  });
});

describe("resetEnd", () => {
  test("sets a single period to the unit holding today", () => {
    assert.deepEqual(P.resetEnd(rel("week", -3), null, today, "monday"), rel("week", 0));
    assert.deepEqual(P.resetEnd(abs("year", "2028-01-01"), null, today, "monday"), abs("year", "2026-01-01"));
  });

  test("sets one end of a range, pushing the other", () => {
    assert.deepEqual(P.resetEnd(rel("month", -6, -2), "to", today, "monday"), rel("month", -6, 0));
    assert.deepEqual(P.resetEnd(rel("day", 2, 5), "to", today, "monday"), rel("day", 0, 0));
    assert.deepEqual(
      P.resetEnd(abs("month", "2026-06-01", "2026-08-01"), "from", today, "monday"),
      abs("month", "2026-12-01", "2026-12-01"),
    );
  });
});
