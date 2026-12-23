import type { ActivityTab, ActivityType, ClimbingGrade, SubUnit, Unit } from "./StoreTypes";
import { darkPalette, lightPalette } from "./Color.ts";
import { byOrder } from "./Order.ts";
import { fontGrades, frenchGrades, stringToNumber, uiaaGrades, vScaleGrades, ydsGrades } from "./Unit.ts";

/**
 * What every exported file carries about its own format, under `_format`, so that an AI
 * chat or another tool can read and edit it without anything else. Written as reference,
 * not as instructions. Built from the code, so it cannot drift from what the app writes;
 * a test checks that every field the app writes is described here. Pure, so `node --test`
 * covers it.
 */

/** Names of the palette's colors, by index; see `Color.ts` */
export const COLOR_NAMES = [
  "red",
  "deep orange",
  "orange",
  "amber",
  "yellow",
  "lime",
  "light green",
  "green",
  "teal",
  "cyan",
  "light blue",
  "blue",
  "indigo",
  "deep purple",
  "purple",
  "pink",
  "brown",
  "grey",
  "dark grey",
  "black (white in the dark theme)",
];

/** Where the stored types are defined and commented, at the release this app was built from */
export const specUrl = (appVersion: string) =>
  `https://github.com/potocpav/activity-tracker/blob/v${appVersion}/src/Model/StoreTypes.ts`;

/**
 * Every field the app writes, by path: `*` stands for any key of an object keyed by uuid,
 * `[]` for any item of a list. A field's description covers everything under it.
 */
export const FIELDS: Record<string, string> = {
  version: "Store format version. Keep it as it is; the app migrates older versions and refuses newer ones.",
  tabs: "Tabs the activities are grouped in, as a list.",
  "tabs[].uuid": "Unique id.",
  "tabs[].name": "Shown name.",
  "tabs[].layout": "How the tab shows its activities: 'list' (one line each) or 'tiles' (a grid).",
  "tabs[].order": "Position among the tabs: strings sorted by plain comparison, e.g. 'a0' < 'a1' < 'b'.",
  currentTabUuid: "The tab the app opens on.",
  activities: "Activities, keyed by their uuid.",
  "activities.*.uuid": "Unique id; equals the key.",
  "activities.*.name": "Shown name.",
  "activities.*.description": "Free text.",
  "activities.*.color": "Palette index, see colors.",
  "activities.*.locked": "Shown only after unlocking with the device's screen lock.",
  "activities.*.tabUuid": "The tab it is listed in; must be one of `tabs`.",
  "activities.*.order": "Position within its tab, like tabs[].order.",
  "activities.*.special": "null, or a special input such as a Bluetooth scale. Leave as is.",
  "activities.*.unit":
    "What a data point records: {type:'none'} (just that it happened), {type:'single', unit: SubUnit}, or {type:'multiple', values:[{name, unit: SubUnit}]}.",
  "activities.*.unit.unit":
    "SubUnit: {type:'count'} | {type:'percentage'} | {type:'number', symbol} | {type:'distance', unit:'mm'|'cm'|'m'|'km'|'in'|'ft'|'yd'|'mi'} | {type:'weight', unit:'g'|'kg'|'oz'|'lb'} | {type:'time', unit:'seconds'|'hours'} (hours are decimal) | {type:'climbing_grade', grade:'uiaa'|'french'|'font'|'v-scale'|'yds'} (stored as numbers, see climbingGrades) | {type:'rating', rating:'stars'|'likert-scale'|'nrs-11'|'rpe'|'hedonic-scale'|'grading', ...} (stored as the scale's number).",
  "activities.*.unit.values": "For type 'multiple': the named values, each with a SubUnit as in unit.unit.",
  "activities.*.unit.type": "'none', 'single' or 'multiple'.",
  "activities.*.dataPoints": "The records, as a list sorted by date.",
  "activities.*.dataPoints[].uuid": "Unique id.",
  "activities.*.dataPoints[].date": "The local day, YYYY-MM-DD. No time of day is stored.",
  "activities.*.dataPoints[].value":
    "Absent for unit 'none'; a number for 'single'; for 'multiple', an object from value names to numbers, any of which may be missing.",
  "activities.*.dataPoints[].note": "Optional free text.",
  "activities.*.dataPoints[].tags": "Optional list of tag names, at most one from each tag group.",
  "activities.*.tagGroups":
    "Tag groups in display order. Tags in one group are mutually exclusive; a single-tag group is a yes/no tag.",
  "activities.*.tagGroups[].uuid": "Unique id; filters and coloring refer to groups by it.",
  "activities.*.tagGroups[].tags": "The group's tags: {uuid, name, color}. Names are unique within the activity.",
  "activities.*.stats":
    "Numbers shown on the activity screen: {uuid, label, value: 'n_days'|'n_points'|'daily_mean'|'sum'|'mean'|'max'|'min'|'last', subUnit, filter: PointFilter & {period}}.",
  "activities.*.calendars": "Calendars: {uuid, label, value (as in stats), subUnit, filter: PointFilter, colorGroup}.",
  "activities.*.graphs":
    "Graphs: {uuid, label, filter: PointFilter, subUnit, graphType: 'box'|'bar-count'|'bar-daily-mean'|'bar-sum', binSize: 'point'|'day'|'week'|'month'|'quarter'|'year', colorGroup}.",
  "activities.*.dataFilter":
    "The data list's filter: PointFilter & {period, sort: {key: 'date'|'value', subUnit, direction}}.",
  deletedTabs: "Records of deletions {uuid, deletedAt}, so that restoring an older file does not bring them back.",
  deletedActivities: "Like deletedTabs, for activities. Add an activity here to delete it on restore.",
  deletedDataPoints: "Like deletedTabs, for data points.",
  deletedTags: "Like deletedTabs, for tags.",
  theme: "App setting.",
  blackBackground: "App setting.",
  weekStart: "App setting: 'monday' or 'sunday'.",
  dayEndHour: "App setting: the hour a day ends at, 0 or 3.",
  hideLockedActivities: "App setting.",
  forceBiometrics: "App setting.",
  exportLockedActivities: "App setting.",
  activeHints: "App setting.",
  showHints: "App setting.",
  experimentalFeatures: "App setting.",
  bleScaleWorkoutState: "Runtime state of a Bluetooth scale workout; null when none runs.",
};

/** Shapes shared by several fields */
const SHAPES = [
  "PointFilter: {tagFilters: [{groupUuid, tags: [tag name, or null for 'no tag of this group']}], valueConstraints: [{subUnit, min, max}], onlyWithNote, noteSearch}.",
  "period: {type:'all'} | {type:'last_active_day'} | {type:'relative', unit:'day'|'week'|'month'|'quarter'|'year', from, to} (units counted from the one holding today: 0 this, -1 the last) | {type:'absolute', unit, from, to} (from and to are the first days of their units, YYYY-MM-DD).",
  "colorGroup: a tag group uuid whose tags color the calendar days or graph bars, or null.",
];

const RULES = [
  "uuids are unique.",
  "Every activity's tabUuid is one of the file's tabs.",
  "A data point has at most one tag from each tag group, and only tags of its activity.",
  "Filters and colorGroup refer to tag groups of the same activity by uuid.",
];

const PARTIAL_FILES = [
  "A file may hold only some activities, together with their tabs. Restoring it with 'keep this device's other activities' on changes only those.",
  "Restoring replaces each listed activity as a whole: give every field, not only the changed ones.",
  "To delete an activity on restore, add {uuid, deletedAt} to deletedActivities.",
];

const EDITING = [
  "Keep the uuids of what you keep: that is how restoring matches activities, points and tags.",
  "New items need new uuids (any unique string; UUID v4 is best).",
  "To merge activity B into A: move B's points into A (renaming tags to A's where they mean the same), keep A's uuid, and add B's uuid to deletedActivities.",
];

const FORGIVEN = [
  "These are fixed on import, with a warning: unsorted points, missing uuids, unknown fields (dropped), tags that are not in a group (dropped), several tags of one group (the first is kept), colors given as '#RRGGBB' (the nearest palette color).",
];

const COLOR_TIPS = [
  "Tags within a group look best in clearly different hues.",
  "Related activities can share a hue family; unrelated ones look best apart.",
  "Grey, dark grey and black suit neutral tags.",
];

const GRADE_LISTS: Record<ClimbingGrade, string[]> = {
  uiaa: uiaaGrades,
  french: frenchGrades,
  font: fontGrades,
  "v-scale": vScaleGrades,
  yds: ydsGrades,
};

/** The stored number of each grade of a scale: "6a = 6, 6a+ = 6.17, …". In-between grades (6a/6a+) are the mean of the two. */
export const gradeTable = (grade: ClimbingGrade): string => {
  const unit: SubUnit = { type: "climbing_grade", grade };
  return GRADE_LISTS[grade]
    .filter((label) => !label.includes("/"))
    .map((label) => {
      const value = stringToNumber(label, unit);
      return value === null ? null : `${label} = ${Math.round(value * 100) / 100}`;
    })
    .filter((entry): entry is string => entry !== null)
    .join(", ");
};

const gradesOf = (unit: Unit): ClimbingGrade[] => {
  const subUnits =
    unit.type === "single" ? [unit.unit] : unit.type === "multiple" ? unit.values.map((v) => v.unit) : [];
  return subUnits.flatMap((sub) => (sub.type === "climbing_grade" ? [sub.grade] : []));
};

/** The `_format` block for a file holding these activities */
export const formatNotes = (storeVersion: number, appVersion: string, activities: ActivityType[]) => {
  const grades = [...new Set(activities.flatMap((activity) => gradesOf(activity.unit)))].sort();
  return {
    about: `Data of the Android app "Activities" (an activity tracker), store format version ${storeVersion}, written by app version ${appVersion}. This block describes the format; the app ignores it on import. Full reference (TypeScript types with comments): ${specUrl(appVersion)}`,
    fields: FIELDS,
    shapes: SHAPES,
    rules: RULES,
    partialFiles: PARTIAL_FILES,
    editing: EDITING,
    forgivenOnImport: FORGIVEN,
    colors: lightPalette.map((light, i) => `${i} ${COLOR_NAMES[i]} (${light} / ${darkPalette[i]})`),
    colorTips: COLOR_TIPS,
    ...(grades.length === 0
      ? {}
      : {
          climbingGrades: Object.fromEntries(
            grades.map((grade) => [grade, `Stored numbers, higher is harder: ${gradeTable(grade)}`]),
          ),
        }),
  };
};

/** What a full backup holds: the persisted store, with the format block first */
export const fullBackupFile = (persisted: Record<string, unknown>, storeVersion: number, appVersion: string) => {
  const activities = Object.values((persisted.activities ?? {}) as Record<string, ActivityType>);
  return { _format: formatNotes(storeVersion, appVersion, activities), version: storeVersion, ...persisted };
};

/**
 * What Export Data writes: the chosen activities with their tabs, and the settings when
 * asked for. No deletion records: it is not meant to delete anything on restore.
 */
export const exportFile = (
  tabs: ActivityTab[],
  activities: ActivityType[],
  settings: Record<string, unknown> | null,
  storeVersion: number,
  appVersion: string,
) => {
  const tabUuids = new Set(activities.map((activity) => activity.tabUuid));
  return {
    _format: formatNotes(storeVersion, appVersion, activities),
    version: storeVersion,
    tabs: tabs.filter((tab) => tabUuids.has(tab.uuid)),
    activities: Object.fromEntries(activities.map((activity) => [activity.uuid, activity])),
    ...(settings ?? {}),
  };
};

/** "activities-backup-2026-12-20.json" / "activities-export-2026-12-20.json" */
export const exportFileName = (kind: "backup" | "export", date: string) => `activities-${kind}-${date}.json`;

export type ExportRow = {
  uuid: string;
  name: string;
  color: number;
  locked: boolean;
  tabUuid: string;
  tabName: string;
};

/** The activities Export Data offers, by tab and in order; locked ones only when they may be exported */
export const exportRows = (
  tabs: ActivityTab[],
  activities: Record<string, ActivityType>,
  includeLocked: boolean,
): ExportRow[] =>
  byOrder(tabs).flatMap((tab) =>
    byOrder(Object.values(activities).filter((a) => a.tabUuid === tab.uuid && (includeLocked || !a.locked))).map(
      (activity) => ({
        uuid: activity.uuid,
        name: activity.name,
        color: activity.color,
        locked: activity.locked,
        tabUuid: tab.uuid,
        tabName: tab.name,
      }),
    ),
  );

/**
 * The JSON in pasted or shared text: the whole text, a fenced code block (as AI chats
 * answer), or the outermost braces. Null when none of these parses to an object.
 */
export const extractJson = (text: string): Record<string, unknown> | null => {
  const parse = (candidate: string) => {
    try {
      const json = JSON.parse(candidate);
      return typeof json === "object" && json !== null && !Array.isArray(json) ? json : null;
    } catch {
      return null;
    }
  };
  const candidates = [
    text.trim(),
    ...[...text.matchAll(/```[a-zA-Z]*\s*\n([\s\S]*?)```/g)].map((match) => match[1]),
    text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1),
  ];
  for (const candidate of candidates) {
    const json = parse(candidate);
    if (json !== null) return json;
  }
  return null;
};
