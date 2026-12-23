import * as D from "./Date";

/**
 * The stored data, as exported files hold it too. Exports describe these types briefly in
 * their `_format` block (`Model/BackupFormat`) and link here for the details.
 */

/**
 * What an activity's data points record: nothing but the day ("none"), one value, or
 * several named values ("multiple"), each in a sub-unit.
 */
export type Unit =
  | { type: "none" }
  | { type: "single"; unit: SubUnit }
  | { type: "multiple"; values: { name: string; unit: SubUnit }[] };

/**
 * How a value is measured, and so how it is entered and shown. Every value is stored as a
 * plain number: times in hours (decimal) or seconds, climbing grades as numbers that grow
 * with difficulty, ratings as the number of their step on the scale (see `Model/Unit`).
 */
export type SubUnit =
  | {
      type: "count";
    }
  | {
      type: "percentage";
    }
  | ({ type: "rating" } & RatingUnit)
  | {
      type: "distance";
      unit: DistanceUnit;
    }
  | {
      type: "weight";
      unit: WeightUnit;
    }
  | {
      type: "time";
      unit: TimeUnit;
    }
  | {
      type: "climbing_grade";
      grade: ClimbingGrade;
    }
  | {
      type: "number";
      symbol: string;
    };

export type RatingUnit =
  | {
      rating: "stars";
      stars: 3 | 5;
      half_stars: boolean;
    }
  | {
      rating: "likert-scale";
      levels: 5 | 7;
    }
  | {
      rating: "nrs-11";
    }
  | {
      rating: "rpe";
      rpe: 6 | 10;
    }
  | {
      rating: "hedonic-scale";
      levels: 5 | 7;
    }
  | {
      rating: "grading";
      scale: "A-F" | "1-5";
    };

export type RatingUnitType = "stars" | "likert-scale" | "nrs-11" | "rpe" | "hedonic-scale" | "grading";

export type SubUnitType =
  "number" | "count" | "percentage" | "distance" | "weight" | "time" | "climbing_grade" | "rating";

export type DistanceUnit = "mm" | "cm" | "m" | "km" | "in" | "ft" | "yd" | "mi";

export type WeightUnit = "g" | "kg" | "oz" | "lb";

export type TimeUnit = "seconds" | "hours";

export type ClimbingGrade = "uiaa" | "french" | "yds" | "font" | "v-scale";

export type Tag = {
  // Identifies the tag across exports, so a rename can be told apart from a new tag. Data
  // points still refer to tags by name, so names are unique within an activity.
  uuid: string;
  name: TagName;
  color: number;
};

export type SetTag = {
  oldTagName: TagName | null;
  name: TagName;
  color: number;
};

/**
 * Mutually exclusive tags: a data point carries at most one tag of each group. Groups have
 * no name or color of their own; an activity's groups are listed in display order.
 */
export type TagGroup = {
  uuid: string;
  tags: Tag[];
};

/** A tag group as the activity editor edits it; `uuid` is null for a new group */
export type SetTagGroup = {
  uuid: string | null;
  tags: SetTag[];
};

export type TagName = string;

/**
 * A calendar day as it is stored and passed between screens: `YYYY-MM-DD`.
 *
 * A string rather than a `Day` so that persisted state and navigation params stay plain
 * JSON. Sorting these lexicographically orders them chronologically, but anything past
 * a comparison — arithmetic, periods, weekdays — goes through `Model/Date`: convert with
 * `dayFromISO` and `dayToISO`.
 */
export type ISODate = string;

/** One record of an activity. An activity keeps its data points sorted by date. */
export type DataPoint = {
  uuid: string;
  // The local day it happened on; no time of day is kept
  date: ISODate;
  // Absent for a "none" unit; a number for "single"; for "multiple", numbers by value name, any of them missing
  value?: number | Record<string, number>;
  note?: string;
  // Names of the activity's tags, at most one from each tag group
  tags?: TagName[];
};

export type StatValue = "n_days" | "n_points" | "daily_mean" | "sum" | "mean" | "max" | "min" | "last";

export const numericStatValues: StatValue[] = ["n_days", "n_points", "sum", "mean", "max", "min", "last"];

export const statValueUnit = (statValue: StatValue, unit: SubUnit): SubUnit => {
  if (["n_days", "n_points", "daily_mean"].includes(statValue)) {
    return { type: "count" };
  } else {
    return unit;
  }
};

export const unaryStatValues: StatValue[] = ["n_days", "n_points", "daily_mean"];

/**
 * The days a stat or the data list takes its points from. A relative period counts
 * calendar units from the one holding today (0 is this one, -1 the last); an absolute one
 * names its units by their first days. Either runs from the start of its `from` unit to
 * the end of its `to` unit. See `Model/Period`.
 */
export type StatPeriod =
  | { type: "all" }
  | { type: "last_active_day" }
  | { type: "relative"; unit: D.PeriodUnit; from: number; to: number }
  | { type: "absolute"; unit: D.PeriodUnit; from: ISODate; to: ISODate };

/**
 * The values a filter allows in one tag group: tag names, and null for "no tag of this
 * group". A group the filter does not mention allows anything. `tags` is never empty.
 */
export type TagFilter = {
  groupUuid: string;
  tags: (TagName | null)[];
};

export type Stat = {
  /** Unique within the activity: the stat keeps it when it is edited or moved */
  uuid: string;
  label: string;
  value: StatValue;
  subUnit: string | null;
  filter: StatFilter;
};

export type CalendarProps = {
  /** Unique within the activity, as a stat's */
  uuid: string;
  label: string;
  value: StatValue;
  filter: PointFilter;
  subUnit: string | null;
  /** The tag group whose tags color the days, or null for the plain fill */
  colorGroup: string | null;
};

//TODO: remove line-mean, or implement it
export type GraphType = "box" | "bar-count" | "bar-daily-mean" | "bar-sum";

export type BinSize = "point" | "day" | "week" | "month" | "quarter" | "year";

// subset of `BinSize` that can be used for time-based binning
export type BinnableSize = "day" | "week" | "month" | "quarter" | "year";

export const binSizes: BinSize[] = ["day", "week", "month", "quarter", "year"];

export type GraphProps = {
  /** Unique within the activity, as a stat's */
  uuid: string;
  label: string;
  filter: PointFilter;
  subUnit: string | null;
  graphType: GraphType;
  binSize: BinSize;
  /** The tag group whose tags color the bars, or null for plain bars; ignored by box plots */
  colorGroup: string | null;
};

/** A `>=` / `<=` bound on one of an activity's values. A null end is unbounded. */
export type ValueConstraint = {
  /** The sub-unit this bounds, or null for a single-valued activity */
  subUnit: string | null;
  min: number | null;
  max: number | null;
};

export type SortKey = "date" | "value";

export type SortDirection = "ascending" | "descending";

export type DataSort = {
  key: SortKey;
  /** The sub-unit sorted on, when `key` is "value" */
  subUnit: string | null;
  direction: SortDirection;
};

/**
 * Which data points a graph, calendar, stat or the data list counts. Edited with
 * `FilterEditor`; matched by `Model/Filter`.
 */
export type PointFilter = {
  tagFilters: TagFilter[];
  /** Only the constraints that actually bound something are kept */
  valueConstraints: ValueConstraint[];
  /** When set, only points carrying a note count */
  onlyWithNote: boolean;
  /** Text the note must contain, as typed; matched ignoring case and accents. "" for none. */
  noteSearch: string;
};

/** A stat's filter: the points, and the period they are taken from */
export type StatFilter = PointFilter & { period: StatPeriod };

/**
 * How the data point list is narrowed down and ordered, edited on the `EditFilter`
 * screen. Persisted per activity, so the list opens the way the user left it.
 */
export type DataFilter = StatFilter & { sort: DataSort };

export const defaultDataFilter = (): DataFilter => ({
  period: { type: "all" },
  tagFilters: [],
  valueConstraints: [],
  onlyWithNote: false,
  noteSearch: "",
  sort: { key: "date", subUnit: null, direction: "descending" },
});

/** Whether the filter leaves any data point out */
export const isDataFilterActive = (filter: DataFilter): boolean =>
  filter.period.type !== "all" ||
  filter.tagFilters.length > 0 ||
  filter.valueConstraints.length > 0 ||
  filter.onlyWithNote ||
  filter.noteSearch.trim() !== "";

/** Whether the filter lists the data in anything but the default newest-first order */
export const isDataSortActive = (filter: DataFilter): boolean =>
  filter.sort.key !== "date" || filter.sort.direction !== "descending";

export type ActivityType = {
  uuid: string;
  name: string;
  description: string;
  unit: Unit;
  dataPoints: DataPoint[];
  tagGroups: TagGroup[];
  color: number;
  stats: Stat[];
  calendars: CalendarProps[];
  graphs: GraphProps[];
  dataFilter: DataFilter;
  special: SpecialActivity | null;
  // Locked activities are only reachable after the user authenticates. See `useAuthenticated`.
  locked: boolean;
  // The tab the activity is listed in
  tabUuid: string;
  // Position within the tab: a fractional key, see `Model/Order`
  order: OrderKey;
};

/** An activity before it is placed in a tab */
export type NewActivity = Omit<ActivityType, "tabUuid" | "order">;

export type SpecialActivity = {
  type: "ble_scale";
  minWeight: number;
  // A tag group whose selected tag moves on to the next one after each pull, e.g. to
  // alternate hands. Missing (or naming a deleted group) for none.
  alternateGroup?: string;
};

export type WeekStart = "sunday" | "monday";

export type HintType =
  | "hello"
  | "reorder_activities"
  | "group_tabs"
  | "add_data_point"
  | "overview_edit_hint"
  | "rename_calendar"
  | "calendar_introduction"
  | "quick_check_daily_activity"
  | "save_data_point"
  | "lock_activity";

// hint sequencing. Must contain all hints.
export const hintDependencyChains: HintType[][] = [
  // Activities screen
  ["hello", "reorder_activities", "group_tabs"],
  // Activity screen
  ["add_data_point", "calendar_introduction", "overview_edit_hint", "quick_check_daily_activity", "rename_calendar"],
  // Edit activity screen
  ["lock_activity"],
  // Edit data point screen
  ["save_data_point"],
  // Data list screen
  // (none)
];

export const allHints: HintType[] = [...new Set(hintDependencyChains.flat(Infinity))] as HintType[];

/** A fractional key: positions sort by plain string comparison (`<`), see `Model/Order`. */
export type OrderKey = string;

/** How a tab shows its activities: one line each, or tiles in a grid */
export type TabLayout = "list" | "tiles";

export type ActivityTab = {
  // Identifies the tab across exports, so that exports can be merged
  uuid: string;
  name: string;
  layout: TabLayout;
  // Position among the tabs: a fractional key, see `Model/Order`
  order: OrderKey;
};

/** Where a new or moved activity goes: an existing tab, or a new tab before / after all others. */
/**
 * Records that a tab, activity, data point or tag was deleted, so that merging an older
 * export does not bring it back. Holds no data, only what was deleted and when.
 */
export type Tombstone = {
  uuid: string;
  // ISO 8601 timestamp
  deletedAt: string;
};

export type BleScaleWorkoutState = {
  state: "playing";
  // When the workout started, in seconds since the epoch
  t0: number;
  // When the last rest started, in seconds since t0
  t0Rest: number;
  date: ISODate;
  // When something was last recorded, in milliseconds since the epoch; a workout left
  // for an hour is reset. Missing in workouts from before, which are reset too.
  lastActive?: number;
};

export type State = {
  // The Progressor workout in progress
  bleScaleWorkoutState: BleScaleWorkoutState | null;

  // Sorted by `order`
  tabs: ActivityTab[];
  // By uuid. A tab's activities are those with its `tabUuid`, sorted by `order`.
  activities: Record<string, ActivityType>;
  // The tab shown on the Activities screen; null when on one of the empty pages beside the tabs
  currentTabUuid: string | null;
  deletedTabs: Tombstone[];
  deletedActivities: Tombstone[];
  deletedDataPoints: Tombstone[];
  deletedTags: Tombstone[];
  theme: "system" | "light" | "dark";
  blackBackground: boolean;
  weekStart: WeekStart;
  // The hour of the next morning a day lasts until: 0 for midnight, 3 for 3 a.m.
  dayEndHour: number;

  // Locked activities
  // Hide locked activities from the activity list until the user authenticates
  hideLockedActivities: boolean;
  // Only accept biometrics when authenticating, no pattern/password fallback
  forceBiometrics: boolean;
  // Include locked activities in the data export. When off, exporting needs no authentication.
  exportLockedActivities: boolean;

  activeHints: HintType[];
  showHints: boolean;

  // Currently unused
  // It used to be needed for BLE scales
  experimentalFeatures: boolean;

  updateActivityDataPoint: any;
  replaceActivityDataPoints: (activityUuid: string, updated: DataPoint[]) => void;
};

/**
 * Reads a stored day. Stored days are always written by `dayToISO`, so this cannot fail
 * in practice; a corrupt one reads as the far past, which sorts before every real day
 * rather than crashing the screen that touches it.
 */
export const dayFromISO = (date: ISODate): D.Day => D.fromISODate(date) ?? D.farPast;

/** Writes a day for storage. */
export const dayToISO = (day: D.Day): ISODate => D.toISODate(day)!;
