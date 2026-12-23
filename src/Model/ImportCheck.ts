import type { ActivityTab, ActivityType, DataPoint, Tag, TagGroup } from "./StoreTypes";
import { lightPalette } from "./Color.ts";
import { fitPointTags, groupOfTag } from "./Tags.ts";
import { keyBetween } from "./Order.ts";

/**
 * Makes an imported file's tabs and activities fit what the app stores, fixing what can be
 * fixed and saying what was fixed. Files edited by hand or by an AI chat often have small
 * slips: an unknown field, a missing uuid, a tag outside any group, a color as hex. None
 * of these should block a restore, and none should pass silently. Pure, so `node --test`
 * covers it.
 */

const ACTIVITY_KEYS = [
  "uuid",
  "name",
  "description",
  "unit",
  "dataPoints",
  "tagGroups",
  "color",
  "stats",
  "calendars",
  "graphs",
  "dataFilter",
  "special",
  "locked",
  "tabUuid",
  "order",
];
const POINT_KEYS = ["uuid", "date", "value", "note", "tags"];
const GROUP_KEYS = ["uuid", "tags"];
const TAG_KEYS = ["uuid", "name", "color"];
const TAB_KEYS = ["uuid", "name", "layout", "order"];

/** What an activity gets for a field it lacks, where a missing one can be filled in */
const ACTIVITY_DEFAULTS: Record<string, () => unknown> = {
  description: () => "",
  dataPoints: () => [],
  tagGroups: () => [],
  stats: () => [],
  calendars: () => [],
  graphs: () => [],
  dataFilter: () => ({
    period: { type: "all" },
    tagFilters: [],
    valueConstraints: [],
    onlyWithNote: false,
    noteSearch: "",
    sort: { key: "date", subUnit: null, direction: "descending" },
  }),
  special: () => null,
  locked: () => false,
  color: () => 0,
};

/** Counts repeated warnings, so a slip on 300 points is one line */
class Warnings {
  private counts = new Map<string, number>();
  add(message: string) {
    this.counts.set(message, (this.counts.get(message) ?? 0) + 1);
  }
  /** `render` gets each message and how often it came up */
  list(render: (message: string, count: number) => string): string[] {
    return [...this.counts].map(([message, count]) => render(message, count));
  }
}

const pick = (object: any, keys: string[], onUnknown: (key: string) => void): any => {
  const kept: any = {};
  for (const [key, value] of Object.entries(object ?? {})) {
    if (keys.includes(key)) kept[key] = value;
    else onUnknown(key);
  }
  return kept;
};

const hexToRgb = (hex: string): [number, number, number] => [
  parseInt(hex.slice(1, 3), 16),
  parseInt(hex.slice(3, 5), 16),
  parseInt(hex.slice(5, 7), 16),
];

/** The palette index nearest to a "#RRGGBB" color, by the light palette */
export const nearestPaletteColor = (hex: string): number => {
  const [r, g, b] = hexToRgb(hex);
  let best = 0;
  let bestDistance = Infinity;
  lightPalette.forEach((color, i) => {
    const [r2, g2, b2] = hexToRgb(color);
    const distance = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best;
};

/** A stored color: a palette index as it is, a hex color mapped to the nearest one */
const fixColor = (color: unknown, warn: (message: string) => void): number => {
  if (typeof color === "number" && Number.isInteger(color) && color >= 0 && color < lightPalette.length) {
    return color;
  }
  if (typeof color === "string" && /^#[0-9a-fA-F]{6}$/.test(color)) {
    const index = nearestPaletteColor(color);
    warn(`color ${color} became palette color ${index}`);
    return index;
  }
  warn(`color ${JSON.stringify(color)} is not a palette index; palette color 0 is used`);
  return 0;
};

export type CheckedImport = {
  tabs: ActivityTab[];
  activities: Record<string, ActivityType>;
  warnings: string[];
};

/** Fixes the tabs and activities of an imported file, listing what it fixed */
export const checkImport = (
  rawTabs: any[],
  rawActivities: Record<string, any>,
  newUuid: () => string,
): CheckedImport => {
  const warnings: string[] = [];
  const tabWarnings = new Warnings();
  const tabs: ActivityTab[] = rawTabs.map((raw: any) => {
    const tab = pick(raw, TAB_KEYS, (key) => tabWarnings.add(`unknown field '${key}' (ignored)`));
    // Files from before tab layouts have none: a list, as the tabs were then
    if (tab.layout !== "list" && tab.layout !== "tiles") tab.layout = "list";
    return tab as ActivityTab;
  });
  warnings.push(
    ...tabWarnings.list((message, count) => `Tabs: ${count === 1 ? "a tab had" : `${count} tabs had`} ${message}.`),
  );

  const activities: Record<string, ActivityType> = {};
  // Activities without a position go after the last one of their tab
  const lastOrder = new Map<string, string>();
  for (const raw of Object.values(rawActivities)) {
    const last = lastOrder.get(raw?.tabUuid);
    if (typeof raw?.order === "string" && (last === undefined || raw.order > last))
      lastOrder.set(raw.tabUuid, raw.order);
  }
  for (const [key, raw] of Object.entries(rawActivities)) {
    const fixes = new Warnings();
    const activity: any = pick(raw, ACTIVITY_KEYS, (field) => fixes.add(`unknown field '${field}' (ignored)`));
    activity.uuid ??= key;
    const name: string = typeof activity.name === "string" ? activity.name : activity.uuid;

    const filled = Object.keys(ACTIVITY_DEFAULTS).filter((field) => activity[field] === undefined);
    for (const field of filled) activity[field] = ACTIVITY_DEFAULTS[field]();
    if (filled.length > 0) fixes.add(`missing ${filled.join(", ")}, filled in with defaults`);
    activity.color = fixColor(activity.color, (message) => fixes.add(message));

    // Groups and their tags
    activity.tagGroups = (activity.tagGroups as any[]).map((rawGroup): TagGroup => {
      const group = pick(rawGroup, GROUP_KEYS, (field) =>
        fixes.add(`a tag group had unknown field '${field}' (ignored)`),
      );
      if (typeof group.uuid !== "string") {
        group.uuid = newUuid();
        fixes.add("a tag group had no uuid; one was made");
      }
      group.tags = ((group.tags ?? []) as any[]).map((rawTag): Tag => {
        const tag = pick(rawTag, TAG_KEYS, (field) => fixes.add(`a tag had unknown field '${field}' (ignored)`));
        if (typeof tag.uuid !== "string") {
          tag.uuid = newUuid();
          fixes.add("a tag had no uuid; one was made");
        }
        tag.color = fixColor(tag.color, (message) => fixes.add(`tag '${tag.name}': ${message}`));
        return tag;
      });
      return group;
    });

    // Stats, calendars and graphs: each with a uuid, unique within the activity
    const itemUuids = new Set<string>();
    for (const [field, noun] of [
      ["stats", "stat"],
      ["calendars", "calendar"],
      ["graphs", "graph"],
    ] as const) {
      activity[field] = (Array.isArray(activity[field]) ? activity[field] : []).map((item: any) => {
        if (typeof item?.uuid !== "string" || item.uuid === "" || itemUuids.has(item.uuid)) {
          const problem = typeof item?.uuid !== "string" || item.uuid === "" ? "no uuid" : "a uuid used twice";
          fixes.add(`a ${noun} had ${problem}; a new one was made`);
          item = { ...item, uuid: newUuid() };
        }
        itemUuids.add(item.uuid);
        return item;
      });
    }

    // Points: known fields, unique uuids, tags that fit the groups
    const seen = new Set<string>();
    const pointFixes = new Warnings();
    activity.dataPoints = (activity.dataPoints as any[]).map((rawPoint): DataPoint => {
      const point = pick(rawPoint, POINT_KEYS, (field) => pointFixes.add(`unknown field '${field}' (ignored)`));
      if (typeof point.uuid !== "string" || seen.has(point.uuid)) {
        pointFixes.add(
          typeof point.uuid !== "string" ? "no uuid; one was made" : "a uuid used twice; a new one was made",
        );
        point.uuid = newUuid();
      }
      seen.add(point.uuid);
      for (const tag of point.tags ?? []) {
        if (groupOfTag(activity.tagGroups, tag) === undefined) {
          pointFixes.add(`tag '${tag}', which is in none of the activity's tag groups (dropped)`);
        }
      }
      const fitted = fitPointTags(point, activity.tagGroups);
      const inGroups = (point.tags ?? []).filter((tag: string) => groupOfTag(activity.tagGroups, tag) !== undefined);
      if ((fitted.tags ?? []).length < inGroups.length) {
        pointFixes.add("several tags of one group (only one is kept)");
      }
      return fitted;
    });
    warnings.push(
      ...pointFixes.list(
        (message, count) => `${name}: ${count === 1 ? "a point had" : `${count} points had`} ${message}.`,
      ),
    );

    if (typeof activity.order !== "string") {
      activity.order = keyBetween(lastOrder.get(activity.tabUuid) ?? null, null);
      fixes.add("no position in its tab; it goes last");
      lastOrder.set(activity.tabUuid, activity.order);
    }

    warnings.push(...fixes.list((message, count) => `${name}: ${message}${count > 1 ? ` (${count}×)` : ""}.`));
    activities[activity.uuid] = activity as ActivityType;
  }
  return { tabs, activities, warnings };
};
