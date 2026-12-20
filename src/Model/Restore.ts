import type { ActivityTab, ActivityType, State } from "./StoreTypes";
import type { Env } from "./Uuid";
import type { Model } from "./StoreOps.ts";
import { deleteActivities } from "./StoreOps.ts";
import { byOrder, keyBetween } from "./Order.ts";
import { fromISODate } from "./Date.ts";
import { checkImport } from "./ImportCheck.ts";

/**
 * Restoring a backup, one whole activity at a time: a restored activity replaces the local
 * copy completely and goes where the backup had it. Pure, so `node --test` covers it.
 */

/** The app settings a backup carries, restored together by "Restore settings". */
export const settingKeys = [
  "theme",
  "blackBackground",
  "weekStart",
  "dayEndHour",
  "hideLockedActivities",
  "forceBiometrics",
  "exportLockedActivities",
  "activeHints",
  "showHints",
  "experimentalFeatures",
] as const;

export type Settings = Partial<Pick<State, (typeof settingKeys)[number]>>;

export type Backup = { model: Model; settings: Settings };

export type ReadBackup = {
  backup: Backup | null;
  // Why nothing can be restored
  problems: string[];
  // What was fixed on the way in; restoring is still possible
  warnings: string[];
};

/**
 * Reads an exported file's JSON. Any problem means nothing can be restored from it;
 * slips that can be fixed (see `checkImport`) are fixed and listed as warnings.
 */
export const readBackup = (
  json: any,
  appVersion: number,
  migrate: (persisted: any, version: number) => any,
  newUuid: () => string,
): ReadBackup => {
  const refuse = (problem: string): ReadBackup => ({ backup: null, problems: [problem], warnings: [] });
  if (typeof json !== "object" || json === null || typeof json.version !== "number") {
    return refuse("This is not a backup file: its version is missing.");
  }
  if (json.version > appVersion) {
    return refuse("The backup was made by a newer version of the app. Update the app first.");
  }
  const migrated = migrate(json, json.version);
  if (!Array.isArray(migrated.tabs) || typeof migrated.activities !== "object" || migrated.activities === null) {
    return refuse("The backup has no tabs or activities.");
  }
  const problems: string[] = [];
  const nameless = Object.entries(migrated.activities as Record<string, any>).filter(
    ([_, raw]) => typeof raw?.name !== "string" || typeof raw?.unit?.type !== "string",
  );
  if (nameless.length > 0) {
    return refuse(`Activities without a name or a unit: ${nameless.map(([key]) => key).join(", ")}.`);
  }
  const checked = checkImport(migrated.tabs, migrated.activities, newUuid);
  const tabs: ActivityTab[] = byOrder(checked.tabs);
  const tabUuids = new Set(tabs.map((tab) => tab.uuid));
  const activities = Object.values(checked.activities);

  const unreadable = activities.flatMap((activity) =>
    activity.dataPoints.filter((dp) => fromISODate(dp.date) === null).map((dp) => `${activity.name}: "${dp.date}"`),
  );
  if (unreadable.length > 0) {
    const shown = unreadable.slice(0, 5).join("\n");
    const rest = unreadable.length > 5 ? `\n…and ${unreadable.length - 5} more` : "";
    problems.push(
      `${unreadable.length} data point${unreadable.length === 1 ? " has" : "s have"} an unreadable date.\n${shown}${rest}`,
    );
  }
  const homeless = activities.filter((activity) => !tabUuids.has(activity.tabUuid));
  if (homeless.length > 0) {
    problems.push(`Not in any tab: ${homeless.map((activity) => activity.name).join(", ")}.`);
  }

  const sorted = Object.fromEntries(
    activities.map((activity) => [
      activity.uuid,
      {
        ...activity,
        dataPoints: [...activity.dataPoints].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
      },
    ]),
  );
  const settings: Settings = Object.fromEntries(
    settingKeys.filter((key) => migrated[key] !== undefined).map((key) => [key, migrated[key]]),
  );
  const model: Model = {
    tabs,
    activities: sorted,
    currentTabUuid: migrated.currentTabUuid ?? null,
    deletedTabs: migrated.deletedTabs ?? [],
    deletedActivities: migrated.deletedActivities ?? [],
    deletedDataPoints: migrated.deletedDataPoints ?? [],
    deletedTags: migrated.deletedTags ?? [],
  };
  return { backup: problems.length > 0 ? null : { model, settings }, problems, warnings: checked.warnings };
};

/** Structural equality of JSON-like values, ignoring key order. */
export const deepEqual = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a).filter((k) => (a as any)[k] !== undefined);
  const kb = Object.keys(b).filter((k) => (b as any)[k] !== undefined);
  return ka.length === kb.length && ka.every((k) => deepEqual((a as any)[k], (b as any)[k]));
};

/**
 * How a backup's activity relates to this device:
 * new: not here; changed: here, but different; same: identical, also in tab and position;
 * deleted: deleted in the backup (a tombstone) but still here.
 */
export type RowKind = "new" | "changed" | "same" | "deleted";

export type RestoreRow = {
  uuid: string;
  name: string;
  color: number;
  locked: boolean;
  kind: RowKind;
  // The tab it ends up in: the backup's, or for a deleted one, this device's
  tabUuid: string;
  tabName: string;
};

/** The backup's activities, in the backup's order, then the ones it deleted, in this device's order. */
export const restoreRows = (local: Model, backup: Model): RestoreRow[] => {
  const backupTabs = new Map(backup.tabs.map((tab) => [tab.uuid, tab]));
  const localTabs = new Map(local.tabs.map((tab) => [tab.uuid, tab]));
  const inBackup = byOrder(backup.tabs).flatMap((tab) =>
    byOrder(Object.values(backup.activities).filter((a) => a.tabUuid === tab.uuid)).map((activity): RestoreRow => {
      const here = local.activities[activity.uuid];
      return {
        uuid: activity.uuid,
        name: activity.name,
        color: activity.color,
        locked: activity.locked,
        kind: here === undefined ? "new" : deepEqual(here, activity) ? "same" : "changed",
        tabUuid: tab.uuid,
        tabName: tab.name,
      };
    }),
  );
  const tombstoned = new Set(backup.deletedActivities.map((t) => t.uuid));
  const deleted = byOrder(local.tabs).flatMap((tab) =>
    byOrder(
      Object.values(local.activities).filter(
        (a) => a.tabUuid === tab.uuid && tombstoned.has(a.uuid) && !(a.uuid in backup.activities),
      ),
    ).map((activity): RestoreRow => ({
      uuid: activity.uuid,
      name: activity.name,
      color: activity.color,
      locked: activity.locked,
      kind: "deleted",
      tabUuid: tab.uuid,
      tabName: (backupTabs.get(tab.uuid) ?? localTabs.get(tab.uuid))!.name,
    })),
  );
  return [...inBackup, ...deleted];
};

export type RestoreOptions = {
  // Keep this device's activities that the backup doesn't have
  keepExtra: boolean;
  // The rows to apply; same rows change nothing either way
  activityUuids: string[];
};

/** What a restore will do, for the confirmation and for deciding whether it needs an unlock. */
export const restorePlan = (local: Model, backup: Model, options: RestoreOptions) => {
  const rows = restoreRows(local, backup);
  const selected = new Set(options.activityUuids);
  const listed = new Set(rows.map((row) => row.uuid));
  const pick = (kind: RowKind) => rows.filter((row) => row.kind === kind && selected.has(row.uuid));
  const extra = options.keepExtra
    ? []
    : Object.values(local.activities).filter((a) => !(a.uuid in backup.activities) && !listed.has(a.uuid));
  const replace = pick("changed");
  const remove = [...pick("deleted").map((row) => local.activities[row.uuid]), ...extra];
  return {
    replace: replace.map((row) => row.uuid),
    add: pick("new").map((row) => row.uuid),
    remove: remove.map((activity) => activity.uuid),
    // Whether it replaces or deletes a locked activity of this device
    touchesLocked:
      replace.some((row) => local.activities[row.uuid].locked) || remove.some((activity) => activity.locked),
  };
};

/** `key`, or if one of `items` already has it, a fresh key right after that item. */
const freeKey = (key: string, items: { order: string }[]): string => {
  if (!items.some((item) => item.order === key)) {
    return key;
  }
  const next = byOrder(items).find((item) => item.order > key);
  return keyBetween(key, next?.order ?? null);
};

/**
 * Applies a restore. Restored activities replace the local copies and go to their backup
 * tab and position; a tab they go to takes the backup's name and position, and is created
 * if missing. Deleted activities get tombstones. With `keepExtra` off, every backup tab is
 * restored and this device's other tabs are removed once empty.
 */
export const applyRestore = (local: Model, backup: Model, options: RestoreOptions, env: Env): Model => {
  const plan = restorePlan(local, backup, options);
  const restoring = byOrder([...plan.replace, ...plan.add].map((uuid) => backup.activities[uuid]));
  const model = deleteActivities(local, plan.remove, env);

  const restoredUuids = new Set(restoring.map((a) => a.uuid));
  const activities = Object.fromEntries(Object.entries(model.activities).filter(([uuid]) => !restoredUuids.has(uuid)));

  const tabUuids = new Set(restoring.map((a) => a.tabUuid));
  if (!options.keepExtra) {
    backup.tabs.forEach((tab) => tabUuids.add(tab.uuid));
  }
  let tabs = model.tabs.filter((tab) => !tabUuids.has(tab.uuid));
  for (const tab of byOrder(backup.tabs).filter((tab) => tabUuids.has(tab.uuid))) {
    tabs.push({ ...tab, order: freeKey(tab.order, tabs) });
  }

  for (const activity of restoring) {
    const siblings = Object.values(activities).filter((a) => a.tabUuid === activity.tabUuid);
    activities[activity.uuid] = { ...activity, order: freeKey(activity.order, siblings) };
  }

  let deletedTabs = model.deletedTabs;
  if (!options.keepExtra) {
    const backupTabUuids = new Set(backup.tabs.map((tab) => tab.uuid));
    const used = new Set(Object.values(activities).map((a) => a.tabUuid));
    const kept = tabs.filter((tab) => backupTabUuids.has(tab.uuid) || used.has(tab.uuid));
    if (kept.length > 0) {
      const gone = tabs.filter((tab) => !kept.includes(tab)).map((tab) => tab.uuid);
      const known = new Set(deletedTabs.map((t) => t.uuid));
      deletedTabs = [
        ...deletedTabs,
        ...gone.filter((uuid) => !known.has(uuid)).map((uuid) => ({ uuid, deletedAt: env.now() })),
      ];
      tabs = kept;
    }
  }
  tabs = byOrder(tabs);

  const currentTabUuid = tabs.some((tab) => tab.uuid === model.currentTabUuid)
    ? model.currentTabUuid
    : (tabs[0]?.uuid ?? null);
  return { ...model, tabs, activities, deletedTabs, currentTabUuid };
};
