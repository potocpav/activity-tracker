import type {
  ActivityType,
  DataFilter,
  DataPoint,
  PointFilter,
  StatPeriod,
  SubUnit,
  TagGroup,
  Unit,
  ValueConstraint,
} from "./StoreTypes";
import { describeTagFilters, matchesTagFilters } from "./Tags.ts";

/** What matching a filter needs to know of the activity: its unit for value bounds, its tag groups for tags */
export type FilterContext = { unit: Unit; tagGroups: TagGroup[] };
import { numberToString, renderLongFormValue, stringToNumber } from "./Unit.ts";

/**
 * Which data points a graph, calendar, stat or the data list counts: required and excluded
 * tags, bounds on values, and "only with a note". Pure, so `node --test` covers it.
 */

export const emptyPointFilter = (): PointFilter => ({
  tagFilters: [],
  valueConstraints: [],
  onlyWithNote: false,
  noteSearch: "",
});

/** Just the point-matching part of a larger filter (a stat's or the data list's) */
export const pointFilterOf = (filter: PointFilter): PointFilter => ({
  tagFilters: filter.tagFilters,
  valueConstraints: filter.valueConstraints,
  onlyWithNote: filter.onlyWithNote,
  noteSearch: filter.noteSearch,
});

/**
 * The filter a data list opened from somewhere else uses (a calendar day, a graph
 * selection, a stat): that place's points over the given period, newest first.
 */
export const listFilterOf = (filter: PointFilter, period: StatPeriod): DataFilter => ({
  ...pointFilterOf(filter),
  period,
  sort: { key: "date", subUnit: null, direction: "descending" },
});

/** Text as a search compares it: without accents (č → c), lower case, single-spaced, trimmed */
export const normalizeText = (text: string): string =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

// Normalized notes, by data point: a search runs over every point on each keystroke
const normalizedNotes = new WeakMap<DataPoint, string>();
const normalizedNote = (dataPoint: DataPoint): string => {
  let note = normalizedNotes.get(dataPoint);
  if (note === undefined) {
    note = normalizeText(dataPoint.note ?? "");
    normalizedNotes.set(dataPoint, note);
  }
  return note;
};

/** Whether a point's note contains the search; an empty search matches every point */
export const matchesNoteSearch = (dataPoint: DataPoint, search: string): boolean => {
  const needle = normalizeText(search);
  return needle === "" || ((dataPoint.note ?? "") !== "" && normalizedNote(dataPoint).includes(needle));
};

/**
 * One of a data point's values, or null when the point does not carry it. Unlike
 * `extractValue` this never stands in a 1 for a valueless activity: it answers what the
 * point holds, which is what a bound or an ordering can be applied to.
 */
export const dataPointValue = (dataPoint: DataPoint, subUnit: string | null): number | null => {
  const value = subUnit === null ? dataPoint.value : (dataPoint.value as Record<string, number> | undefined)?.[subUnit];
  return typeof value === "number" ? value : null;
};

/** Values the round trip in `shownValue` has already seen, per sub-unit */
const shownCache = new WeakMap<SubUnit, Map<number, number>>();

/**
 * A value as the bound editor would show it: written out and read back. A bound is typed
 * as such text, so this puts a point on the bound's own scale — a UIAA 7.999 shows as "8"
 * and reads back as 8. Values whose text doesn't read back (">13") stay as they are.
 */
export const shownValue = (value: number, unit: SubUnit): number => {
  let cache = shownCache.get(unit);
  if (cache === undefined) {
    cache = new Map();
    shownCache.set(unit, cache);
  }
  let shown = cache.get(value);
  if (shown === undefined) {
    const parsed = stringToNumber(numberToString(value, unit), unit);
    shown = parsed === null || !Number.isFinite(parsed) ? value : parsed;
    cache.set(value, shown);
  }
  return shown;
};

/** How far a value may miss a bound and still be on it: float noise, as from a unit conversion */
const tolerance = (bound: number) => 1e-9 * Math.max(1, Math.abs(bound));

/**
 * Whether a point is within the bounds. A value counts as it is shown (`shownValue`), so
 * "≥ 8" takes every point that shows as 8, whatever tiny amount it is stored off by.
 */
export const matchesValueConstraints = (dataPoint: DataPoint, constraints: ValueConstraint[], unit: Unit): boolean =>
  constraints.every((c) => {
    const value = dataPointValue(dataPoint, c.subUnit);
    // A point that does not carry the constrained value cannot satisfy a bound on it
    if (value === null) {
      return c.min === null && c.max === null;
    }
    const subUnit = constraintUnit(unit, c.subUnit);
    const shown = subUnit === null ? value : shownValue(value, subUnit);
    return (
      (c.min === null || shown >= c.min - tolerance(c.min)) && (c.max === null || shown <= c.max + tolerance(c.max))
    );
  });

export const matchesPointFilter = (dataPoint: DataPoint, filter: PointFilter, context: FilterContext): boolean =>
  matchesTagFilters(dataPoint, filter.tagFilters, context.tagGroups) &&
  (!filter.onlyWithNote || (dataPoint.note ?? "") !== "") &&
  matchesNoteSearch(dataPoint, filter.noteSearch) &&
  matchesValueConstraints(dataPoint, filter.valueConstraints, context.unit);

/**
 * The value a graph, calendar or stat counts for a point, or null when the filter leaves
 * the point out or it does not carry the value. A valueless activity counts each point as
 * a 1, which is what the stats sum over.
 */
export const extractValue = (
  dataPoint: DataPoint,
  filter: PointFilter,
  subUnitName: string | null,
  context: FilterContext,
): number | null => {
  if (!matchesPointFilter(dataPoint, filter, context)) {
    return null;
  }
  return subUnitName !== null ? dataPointValue(dataPoint, subUnitName) : ((dataPoint.value as number) ?? 1);
};

export const isPointFilterActive = (filter: PointFilter): boolean =>
  filter.tagFilters.length > 0 ||
  filter.valueConstraints.length > 0 ||
  filter.onlyWithNote ||
  filter.noteSearch.trim() !== "";

/** The sub-unit a value bound applies to, or null if the unit has no such value */
const constraintUnit = (unit: Unit, subUnitName: string | null): SubUnit | null => {
  switch (unit.type) {
    case "none":
      return null;
    case "single":
      return subUnitName === null ? unit.unit : null;
    case "multiple":
      return subUnitName === null ? null : (unit.values.find((v) => v.name === subUnitName)?.unit ?? null);
  }
};

/**
 * A filter's label: "Last 30 Days · OS|Flash ∧ ¬Indoor · ≥ 5 km · with a note". The period, for the
 * filters that have one, is passed already written out; an empty string when nothing
 * is filtered.
 */
export const describeFilter = (
  filter: PointFilter,
  context: FilterContext,
  periodLabel: string | null = null,
): string => {
  const unit = context.unit;
  // Dots between the period, the tags, each bound and the note; ∧ only between the tag groups
  const parts: string[] = [];
  if (periodLabel !== null) {
    parts.push(periodLabel);
  }
  const tags = describeTagFilters(filter.tagFilters, context.tagGroups);
  if (tags.length > 0) {
    parts.push(tags.join(" ∧ "));
  }
  for (const c of filter.valueConstraints) {
    const subUnit = constraintUnit(unit, c.subUnit);
    if (subUnit === null) continue;
    const render = (value: number) => renderLongFormValue(value, subUnit);
    const name = unit.type === "multiple" && c.subUnit !== null ? `${c.subUnit} ` : "";
    if (c.min !== null && c.max !== null) {
      parts.push(`${name}${render(c.min)} – ${render(c.max)}`);
    } else if (c.min !== null) {
      parts.push(`${name}≥ ${render(c.min)}`);
    } else if (c.max !== null) {
      parts.push(`${name}≤ ${render(c.max)}`);
    }
  }
  const search = filter.noteSearch.trim();
  if (search !== "") {
    // A search implies a note
    parts.push(`"${search}"`);
  } else if (filter.onlyWithNote) {
    parts.push("with a note");
  }
  return parts.join(" · ");
};

/**
 * A filter's value bounds carried over a unit change: each bound follows its sub-unit to
 * its new name (`rename`, undefined when the sub-unit is gone), and is dropped unless the
 * value is still of the same kind and scale, as a bound in km means nothing in miles.
 */
export const pruneFilter = <F extends PointFilter>(
  filter: F,
  previous: Unit,
  unit: Unit,
  rename: (subUnitName: string | null) => string | null | undefined = (name) => name,
): F => {
  const valueConstraints = filter.valueConstraints.flatMap((c) => {
    const newName = rename(c.subUnit);
    if (newName === undefined) return [];
    const before = constraintUnit(previous, c.subUnit);
    const after = constraintUnit(unit, newName);
    return before !== null && after !== null && JSON.stringify(before) === JSON.stringify(after)
      ? [{ ...c, subUnit: newName }]
      : [];
  });
  const unchanged =
    valueConstraints.length === filter.valueConstraints.length &&
    valueConstraints.every((c, i) => c.subUnit === filter.valueConstraints[i].subUnit);
  return unchanged ? filter : { ...filter, valueConstraints };
};

/** Every filter of an activity — its stats', calendars', graphs' and the data list's — updated by `f` */
export const mapActivityFilters = (
  activity: ActivityType,
  f: <F extends PointFilter>(filter: F) => F,
): ActivityType => ({
  ...activity,
  stats: activity.stats.map((stat) => ({ ...stat, filter: f(stat.filter) })),
  calendars: activity.calendars.map((calendar) => ({ ...calendar, filter: f(calendar.filter) })),
  graphs: activity.graphs.map((graph) => ({ ...graph, filter: f(graph.filter) })),
  dataFilter: f(activity.dataFilter),
});

/**
 * Store version 42: graphs, calendars and stats get a `filter` in place of their
 * `tagFilters`, and a stat's `period` moves into its filter. In place.
 */
/** Store version 45: every filter gets an empty note search. In place. */
export const migrateNoteSearch = (activity: any) => {
  for (const item of [...activity.stats, ...activity.calendars, ...activity.graphs]) {
    item.filter.noteSearch ??= "";
  }
  if (activity.dataFilter) {
    activity.dataFilter.noteSearch ??= "";
  }
};

export const migrateActivityFilters = (activity: any) => {
  // The filter as version 42 had it; later fields come with their own migrations
  const filterOf = (tagFilters: any[] | undefined) => ({
    tagFilters: tagFilters ?? [],
    valueConstraints: [],
    onlyWithNote: false,
  });
  activity.stats = activity.stats.map(({ tagFilters, period, ...stat }: any) => ({
    ...stat,
    filter: { ...filterOf(tagFilters), period: period ?? "all_time" },
  }));
  activity.calendars = activity.calendars.map(({ tagFilters, ...calendar }: any) => ({
    ...calendar,
    filter: filterOf(tagFilters),
  }));
  activity.graphs = activity.graphs.map(({ tagFilters, ...graph }: any) => ({
    ...graph,
    filter: filterOf(tagFilters),
  }));
};
