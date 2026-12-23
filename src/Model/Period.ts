import type { ISODate, StatPeriod, WeekStart } from "./StoreTypes";
import * as D from "./Date.ts";

/**
 * The period a stat or the data list takes its points from, and everything the period
 * editor does with one: the days it covers, its label, stepping its ends, and switching
 * between relative and absolute periods. Pure, so `node --test` covers it.
 *
 * A relative period counts whole calendar units from the one holding today (0 is this
 * one, -1 the last); an absolute one names its units by their first days. Both run from
 * the start of their `from` unit to the end of their `to` unit, so a single unit has
 * `from` equal to `to`.
 */

/** A closed interval of days: both `lo` and `hi` are part of it */
export type DayInterval = { lo: D.Day; hi: D.Day };

/** How far an activity's data reaches, for the periods that are relative to it */
export type DataExtent = {
  /** Day of the first data point */
  first: D.Day | null;
  /** Day of the last data point, which may be in the future */
  last: D.Day | null;
  /** Day of the last data point that is not in the future, so today at the latest */
  lastActive: D.Day | null;
};

export type RelativePeriod = Extract<StatPeriod, { type: "relative" }>;
export type AbsolutePeriod = Extract<StatPeriod, { type: "absolute" }>;
export type UnitPeriod = RelativePeriod | AbsolutePeriod;

/** Which end of a period the editor moves */
export type PeriodEnd = "from" | "to";

export const allTime = (): StatPeriod => ({ type: "all" });

export const isUnitPeriod = (period: StatPeriod): period is UnitPeriod =>
  period.type === "relative" || period.type === "absolute";

const parseDay = (date: ISODate): D.Day => D.fromISODate(date) ?? D.farPast;
const isoOf = (day: D.Day): ISODate => D.toISODate(day)!;

/** The calendar units a relative or absolute period starts and ends with */
export const periodEnds = (period: UnitPeriod, today: D.Day, weekStart: WeekStart): [D.Period, D.Period] => {
  if (period.type === "relative") {
    const current = D.periodOf(period.unit, weekStart, today);
    return [D.add(period.from, current), D.add(period.to, current)];
  }
  return [
    D.periodOf(period.unit, weekStart, parseDay(period.from)),
    D.periodOf(period.unit, weekStart, parseDay(period.to)),
  ];
};

/**
 * The days a period covers.
 *
 * Relative and absolute periods span their whole units, future days included, so a point
 * planned for later this week counts towards "This week" just like a past one. All time
 * runs from the first point to today, or to the last point when that is further ahead.
 *
 * Null when the period has no interval at all, which only happens for the last active
 * day before there is any data.
 */
export const periodInterval = (
  period: StatPeriod,
  today: D.Day,
  extent: DataExtent,
  weekStart: WeekStart,
): DayInterval | null => {
  switch (period.type) {
    case "last_active_day":
      return extent.lastActive === null ? null : { lo: extent.lastActive, hi: extent.lastActive };
    case "all":
      if (extent.first === null || extent.last === null) {
        return { lo: today, hi: today };
      }
      return { lo: extent.first, hi: D.compare(extent.last, today) > 0 ? extent.last : today };
    case "relative":
    case "absolute": {
      const [from, to] = periodEnds(period, today, weekStart);
      return { lo: D.firstDay(from), hi: D.lastDay(to) };
    }
  }
};

// --- labels ----------------------------------------------------------------

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const UNIT_NAMES: Record<D.PeriodUnit, string> = {
  day: "day",
  week: "week",
  month: "month",
  quarter: "quarter",
  year: "year",
};

const weekdayName = (day: D.Day): string => {
  const name = D.weekday(day)!;
  return name.charAt(0).toUpperCase() + name.slice(1, 3);
};

/** "Sun, 4 Jan 2026" */
export const dayLabel = (day: D.Day): string => {
  const parts = D.dayParts(day);
  if (parts === null) return "";
  return `${weekdayName(day)}, ${parts.dayOfMonth} ${MONTHS[parts.month - 1]} ${parts.year}`;
};

/**
 * Days from `lo` to `hi`, sharing the month and year where they can: "1 – 30 Nov 2026",
 * "28 Nov – 4 Dec 2026", "28 Dec 2025 – 3 Jan 2026". A single day is written out in full.
 */
export const dateRangeLabel = (lo: D.Day, hi: D.Day): string => {
  const a = D.dayParts(lo);
  const b = D.dayParts(hi);
  if (a === null || b === null) return "";
  if (D.compare(lo, hi) === 0) return dayLabel(lo);
  if (a.year !== b.year) {
    return `${a.dayOfMonth} ${MONTHS[a.month - 1]} ${a.year} – ${b.dayOfMonth} ${MONTHS[b.month - 1]} ${b.year}`;
  }
  if (a.month !== b.month) {
    return `${a.dayOfMonth} ${MONTHS[a.month - 1]} – ${b.dayOfMonth} ${MONTHS[b.month - 1]} ${b.year}`;
  }
  return `${a.dayOfMonth} – ${b.dayOfMonth} ${MONTHS[b.month - 1]} ${b.year}`;
};

/** A unit counted from the current one: "Yesterday", "This week", "3 months ago", "In 2 years" */
export const relativeLabel = (unit: D.PeriodUnit, offset: number): string => {
  if (unit === "day") {
    if (offset === -1) return "Yesterday";
    if (offset === 0) return "Today";
    if (offset === 1) return "Tomorrow";
  } else {
    if (offset === -1) return `Last ${UNIT_NAMES[unit]}`;
    if (offset === 0) return `This ${UNIT_NAMES[unit]}`;
    if (offset === 1) return `Next ${UNIT_NAMES[unit]}`;
  }
  const n = Math.abs(offset);
  const units = `${n} ${UNIT_NAMES[unit]}${n === 1 ? "" : "s"}`;
  return offset < 0 ? `${units} ago` : `In ${units}`;
};

/** One calendar unit by name: "Sun, 4 Jan 2026", "5 – 11 Jan 2026", "June 2026", "Q1 2026", "2026" */
export const unitLabel = (period: D.Period): string => {
  switch (period.type) {
    case "day":
      return dayLabel(period);
    case "week":
      return dateRangeLabel(D.firstDay(period), D.lastDay(period));
    case "month":
      return `${FULL_MONTHS[((period.value % 12) + 12) % 12]} ${Math.floor(period.value / 12)}`;
    case "quarter":
      return `Q${(((period.value % 4) + 4) % 4) + 1} ${Math.floor(period.value / 4)}`;
    case "year":
      return `${period.value}`;
  }
};

/** A run of calendar units of one kind by name: "June – July 2026", "Q1 – Q3 2026", "2020 – 2024" */
const unitRangeLabel = (from: D.Period, to: D.Period): string => {
  if (D.equals(from, to)) return unitLabel(from);
  const sameYear = D.year(D.firstDay(from)).value === D.year(D.firstDay(to)).value;
  switch (from.type) {
    case "day":
    case "week":
      return dateRangeLabel(D.firstDay(from), D.lastDay(to));
    case "month":
      return sameYear
        ? `${FULL_MONTHS[((from.value % 12) + 12) % 12]} – ${unitLabel(to)}`
        : `${unitLabel(from)} – ${unitLabel(to)}`;
    case "quarter":
      return sameYear
        ? `Q${(((from.value % 4) + 4) % 4) + 1} – ${unitLabel(to)}`
        : `${unitLabel(from)} – ${unitLabel(to)}`;
    case "year":
      return `${from.value} – ${to.value}`;
  }
};

/** What a period is called in filter labels and the period editor */
export const periodLabel = (period: StatPeriod, weekStart: WeekStart): string => {
  switch (period.type) {
    case "all":
      return "All time";
    case "last_active_day":
      return "Last active day";
    case "relative":
      if (period.from === period.to) return relativeLabel(period.unit, period.from);
      if (period.unit === "day" && period.to === 0 && period.from < 0) return `Last ${1 - period.from} days`;
      return `${relativeLabel(period.unit, period.from)} – ${relativeLabel(period.unit, period.to)}`;
    case "absolute": {
      // The ends of an absolute period do not depend on today
      const [from, to] = periodEnds(period, D.farPast, weekStart);
      return unitRangeLabel(from, to);
    }
  }
};

// --- editing ---------------------------------------------------------------

/** The same relative or absolute period, with one end moved by `n` units. Moving one end past the other moves that one along. */
export const stepEnd = (period: UnitPeriod, end: PeriodEnd, n: number, weekStart: WeekStart): UnitPeriod => {
  if (period.type === "relative") {
    const moved = period[end] + n;
    return end === "from"
      ? { ...period, from: moved, to: Math.max(moved, period.to) }
      : { ...period, to: moved, from: Math.min(moved, period.from) };
  }
  const moved = isoOf(D.firstDay(D.add(n, D.periodOf(period.unit, weekStart, parseDay(period[end])))));
  return end === "from"
    ? { ...period, from: moved, to: moved > period.to ? moved : period.to }
    : { ...period, to: moved, from: moved < period.from ? moved : period.from };
};

/** Moves both ends together, keeping the period's length */
export const stepBoth = (period: UnitPeriod, n: number, weekStart: WeekStart): UnitPeriod =>
  // Moving the leading end first, so neither pushes the other
  n > 0
    ? stepEnd(stepEnd(period, "to", n, weekStart), "from", n, weekStart)
    : stepEnd(stepEnd(period, "from", n, weekStart), "to", n, weekStart);

/** The same relative or absolute period, with one end set to the unit holding `day` */
export const setEndDay = (period: AbsolutePeriod, end: PeriodEnd, day: D.Day, weekStart: WeekStart): AbsolutePeriod => {
  const moved = isoOf(D.firstDay(D.periodOf(period.unit, weekStart, day)));
  if (end === "from") return { ...period, from: moved, to: moved > period.to ? moved : period.to };
  return { ...period, to: moved, from: moved < period.from ? moved : period.from };
};

/** An absolute period running over the units holding `from` and `to` */
export const absolutePeriod = (unit: D.PeriodUnit, from: D.Day, to: D.Day, weekStart: WeekStart): AbsolutePeriod => ({
  type: "absolute",
  unit,
  from: isoOf(D.firstDay(D.periodOf(unit, weekStart, from))),
  to: isoOf(D.firstDay(D.periodOf(unit, weekStart, to))),
});

/**
 * The period a graph's selected bars cover, at the graph's own coarseness: the bins of a
 * monthly graph give months. A graph of single points gives days. Null for no bars.
 */
export const selectionPeriod = (
  binSize: D.PeriodUnit | "point",
  binDays: D.Day[],
  weekStart: WeekStart,
): AbsolutePeriod | null => {
  if (binDays.length === 0) return null;
  const sorted = [...binDays].sort(D.compare);
  return absolutePeriod(binSize === "point" ? "day" : binSize, sorted[0], sorted[sorted.length - 1], weekStart);
};

/** The same units as an absolute period: This month becomes December 2026 */
export const toAbsolute = (period: UnitPeriod, today: D.Day, weekStart: WeekStart): AbsolutePeriod => {
  if (period.type === "absolute") return period;
  const [from, to] = periodEnds(period, today, weekStart);
  return absolutePeriod(period.unit, D.firstDay(from), D.firstDay(to), weekStart);
};

/** The same units as a relative period: December 2026 becomes This month */
export const toRelative = (period: UnitPeriod, today: D.Day, weekStart: WeekStart): RelativePeriod => {
  if (period.type === "relative") return period;
  const current = D.periodOf(period.unit, weekStart, today);
  const [from, to] = periodEnds(period, today, weekStart);
  return {
    type: "relative",
    unit: period.unit,
    from: D.periodsBetween(current, from),
    to: D.periodsBetween(current, to),
  };
};

/** The same period in another unit, starting with the unit that holds each end's first day: Month → Week takes the month's first week */
export const changeUnit = (period: UnitPeriod, unit: D.PeriodUnit, today: D.Day, weekStart: WeekStart): UnitPeriod => {
  const [from, to] = periodEnds(period, today, weekStart);
  const absolute = absolutePeriod(unit, D.firstDay(from), D.firstDay(to), weekStart);
  return period.type === "absolute" ? absolute : toRelative(absolute, today, weekStart);
};

/** What switching the period editor's mode to Relative or Absolute starts with */
export const switchMode = (
  period: StatPeriod,
  mode: "relative" | "absolute",
  today: D.Day,
  weekStart: WeekStart,
): UnitPeriod => {
  const unitPeriod: UnitPeriod = isUnitPeriod(period) ? period : { type: "relative", unit: "month", from: 0, to: 0 };
  return mode === "relative" ? toRelative(unitPeriod, today, weekStart) : toAbsolute(unitPeriod, today, weekStart);
};

/** The period cut down to its `from` unit, for when the editor drops the period's end */
/**
 * Sets one end of a range, or a single period (`end` null), to the unit holding today.
 * The other end of a range gives way as when stepping.
 */
export const resetEnd = (period: UnitPeriod, end: PeriodEnd | null, today: D.Day, weekStart: WeekStart): UnitPeriod => {
  if (period.type === "relative") {
    return end === null ? { ...period, from: 0, to: 0 } : stepEnd(period, end, 0 - period[end], weekStart);
  }
  if (end === null) {
    const current = isoOf(D.firstDay(D.periodOf(period.unit, weekStart, today)));
    return { ...period, from: current, to: current };
  }
  return setEndDay(period, end, today, weekStart);
};

export const dropEnd = (period: UnitPeriod): UnitPeriod => ({ ...period, to: period.from }) as UnitPeriod;

// --- dragging --------------------------------------------------------------

/** Pixels of slow dragging per step */
export const DRAG_STEP_PX = 24;

/**
 * Turns a piece of a sideways drag into whole steps. `distance` is how far the finger
 * moved since the last call (positive to the right), `speed` how fast in px/s, and
 * `carry` what was left over from earlier calls. Slow drags take `DRAG_STEP_PX` per step;
 * faster ones count each pixel for more, so a quick flick covers many steps. Dragging
 * right goes back in time, so it gives negative steps.
 */
export const dragSteps = (carry: number, distance: number, speed: number): { steps: number; carry: number } => {
  const gain = 1 + Math.pow(Math.max(0, Math.abs(speed) - 300) / 400, 2);
  const total = carry + distance * gain;
  const whole = Math.trunc(total / DRAG_STEP_PX);
  return { steps: 0 - whole, carry: total - whole * DRAG_STEP_PX };
};

// --- migration -------------------------------------------------------------

/** The named periods of states before version 47, as relative or plain periods */
export const migratePeriod = (old: unknown): StatPeriod => {
  const unitNow = (unit: D.PeriodUnit): StatPeriod => ({ type: "relative", unit, from: 0, to: 0 });
  const lastDays = (n: number): StatPeriod => ({ type: "relative", unit: "day", from: -(n - 1), to: 0 });
  switch (old) {
    case "today":
      return unitNow("day");
    case "this_week":
      return unitNow("week");
    case "this_month":
      return unitNow("month");
    case "this_quarter":
      return unitNow("quarter");
    case "this_year":
      return unitNow("year");
    case "last_7_days":
      return lastDays(7);
    case "last_30_days":
      return lastDays(30);
    case "last_90_days":
      return lastDays(90);
    case "last_365_days":
      return lastDays(365);
    case "last_active_day":
      return { type: "last_active_day" };
    default:
      return allTime();
  }
};

/** Version 47: the stats' and the data list's periods become structured, in place */
export const migratePeriods = (activity: any) => {
  for (const stat of activity.stats) {
    stat.filter.period = migratePeriod(stat.filter.period);
  }
  if (activity.dataFilter) {
    activity.dataFilter.period = migratePeriod(activity.dataFilter.period);
  }
};
