import type {
  ActivityTab,
  ActivityType,
  DataPoint,
  NewActivity,
  PointFilter,
  TabLayout,
  Tombstone,
} from "./StoreTypes";
import { copyTagGroups } from "./Tags.ts";
import type { Env } from "./Uuid";
import { byOrder, keyBetween, keysBetween } from "./Order.ts";

/**
 * The activity model as pure functions: everything that changes tabs, activities, their
 * order, or records deletions. The store wires these to `set`; keeping them free of
 * React and Expo lets `node --test` cover them.
 */

/** The part of the store's state these functions work on. */
export type Model = {
  tabs: ActivityTab[];
  activities: Record<string, ActivityType>;
  currentTabUuid: string | null;
  deletedTabs: Tombstone[];
  deletedActivities: Tombstone[];
  deletedDataPoints: Tombstone[];
  deletedTags: Tombstone[];
};

export const emptyModel = (env: Env): Model => {
  const tab: ActivityTab = { uuid: env.newUuid(), name: "Activities", layout: "list", order: keyBetween(null, null) };
  return {
    tabs: [tab],
    activities: {},
    currentTabUuid: tab.uuid,
    deletedTabs: [],
    deletedActivities: [],
    deletedDataPoints: [],
    deletedTags: [],
  };
};

/** A tab's activities, in order. */
export const tabActivities = (activities: Record<string, ActivityType>, tabUuid: string): ActivityType[] =>
  byOrder(Object.values(activities).filter((activity) => activity.tabUuid === tabUuid));

const tombstones = (uuids: string[], env: Env): Tombstone[] => {
  const deletedAt = env.now();
  return uuids.map((uuid) => ({ uuid, deletedAt }));
};

/** Adds tombstones, keeping the first one for a uuid that was already deleted. */
const withTombstones = (existing: Tombstone[], uuids: string[], env: Env): Tombstone[] => {
  const known = new Set(existing.map((t) => t.uuid));
  const added = tombstones(
    uuids.filter((uuid) => !known.has(uuid)),
    env,
  );
  return added.length === 0 ? existing : [...existing, ...added];
};

/** Places an activity at the end of a tab. */
const appendToTab = (model: Model, tabUuid: string, activity: NewActivity): ActivityType => {
  const last = tabActivities(model.activities, tabUuid).at(-1);
  return { ...activity, tabUuid, order: keyBetween(last?.order ?? null, null) };
};

/** The tab to put things in: the given one if it exists, otherwise the first. */
const existingTab = (model: Model, tabUuid: string): string =>
  model.tabs.some((tab) => tab.uuid === tabUuid) ? tabUuid : model.tabs[0].uuid;

/** Adds an activity at the end of a tab, and makes that tab the current one. */
export const createActivity = (model: Model, tabUuid: string, activity: NewActivity): Model => {
  const target = existingTab(model, tabUuid);
  const placed = appendToTab(model, target, activity);
  return { ...model, activities: { ...model.activities, [placed.uuid]: placed }, currentTabUuid: target };
};

/** Adds a tab after all others, holding the given activities in the given order. */
export const addTab = (
  model: Model,
  name: string,
  activities: NewActivity[],
  env: Env,
  uuid: string = env.newUuid(),
  layout: TabLayout = "list",
): Model => {
  const tab: ActivityTab = { uuid, name, layout, order: keyBetween(model.tabs.at(-1)?.order ?? null, null) };
  const orders = keysBetween(null, null, activities.length);
  const placed = Object.fromEntries(
    activities.map((activity, i) => [activity.uuid, { ...activity, tabUuid: tab.uuid, order: orders[i] }]),
  );
  return { ...model, tabs: [...model.tabs, tab], activities: { ...model.activities, ...placed } };
};

export const renameTab = (model: Model, tabUuid: string, name: string): Model => ({
  ...model,
  tabs: model.tabs.map((tab) => (tab.uuid === tabUuid ? { ...tab, name } : tab)),
});

export const setTabLayout = (model: Model, tabUuid: string, layout: TabLayout): Model => ({
  ...model,
  tabs: model.tabs.map((tab) => (tab.uuid === tabUuid ? { ...tab, layout } : tab)),
});

/**
 * Deletes a tab together with its activities, recording tombstones for the tab and the
 * activities. The last tab cannot be deleted. If it was the current tab, the next one
 * (or else the previous one) becomes current.
 */
export const deleteTab = (model: Model, tabUuid: string, env: Env): Model => {
  const index = model.tabs.findIndex((tab) => tab.uuid === tabUuid);
  if (index === -1 || model.tabs.length <= 1) {
    return model;
  }
  const tabs = model.tabs.filter((tab) => tab.uuid !== tabUuid);
  const removed = Object.values(model.activities)
    .filter((activity) => activity.tabUuid === tabUuid)
    .map((activity) => activity.uuid);
  const currentTabUuid =
    model.currentTabUuid === tabUuid || !tabs.some((tab) => tab.uuid === model.currentTabUuid)
      ? tabs[Math.min(index, tabs.length - 1)].uuid
      : model.currentTabUuid;
  return {
    ...deleteActivities(model, removed, env),
    tabs,
    currentTabUuid,
    deletedTabs: withTombstones(model.deletedTabs, [tabUuid], env),
  };
};

/**
 * The order key that moves `fromUuid` to the position of `toUuid` among ordered items:
 * after it when moving down, before it when moving up, as dropping a dragged item does.
 * Null if there is nothing to move.
 */
const movedKey = (items: { uuid: string; order: string }[], fromUuid: string, toUuid: string): string | null => {
  const moved = items.find((item) => item.uuid === fromUuid);
  const target = items.find((item) => item.uuid === toUuid);
  if (moved === undefined || target === undefined || fromUuid === toUuid) {
    return null;
  }
  const others = byOrder(items).filter((item) => item.uuid !== fromUuid);
  const targetIndex = others.findIndex((item) => item.uuid === toUuid);
  const [before, after] =
    moved.order < target.order
      ? [others[targetIndex], others[targetIndex + 1]]
      : [others[targetIndex - 1], others[targetIndex]];
  return keyBetween(before?.order ?? null, after?.order ?? null);
};

/** Moves a tab to the position of another one (see `movedKey`). Only its key changes. */
export const moveTab = (model: Model, fromUuid: string, toUuid: string): Model => {
  const order = movedKey(model.tabs, fromUuid, toUuid);
  if (order === null) {
    return model;
  }
  return { ...model, tabs: byOrder(model.tabs.map((tab) => (tab.uuid === fromUuid ? { ...tab, order } : tab))) };
};

/** Deletes activities, recording tombstones for them (not for their data points or tags). */
export const deleteActivities = (model: Model, activityUuids: string[], env: Env): Model => {
  const removed = activityUuids.filter((uuid) => uuid in model.activities);
  if (removed.length === 0) {
    return model;
  }
  const gone = new Set(removed);
  const activities = Object.fromEntries(Object.entries(model.activities).filter(([uuid]) => !gone.has(uuid)));
  return { ...model, activities, deletedActivities: withTombstones(model.deletedActivities, removed, env) };
};

export const deleteActivity = (model: Model, activityUuid: string, env: Env): Model =>
  deleteActivities(model, [activityUuid], env);

/** A copy of an activity with new uuids for it, its data points, its tag groups and tags. Filters follow the groups. */
export const copyWithNewUuids = <A extends NewActivity>(activity: A, env: Env): A => {
  const { groups, groupUuids } = copyTagGroups(activity.tagGroups, env);
  const regroup = <F extends PointFilter>(filter: F): F => ({
    ...filter,
    tagFilters: filter.tagFilters.map((tf) => ({ ...tf, groupUuid: groupUuids.get(tf.groupUuid) ?? tf.groupUuid })),
  });
  return {
    ...activity,
    uuid: env.newUuid(),
    dataPoints: activity.dataPoints.map((dp) => ({ ...dp, uuid: env.newUuid() })),
    tagGroups: groups,
    stats: activity.stats.map((stat) => ({ ...stat, filter: regroup(stat.filter) })),
    calendars: activity.calendars.map((calendar) => ({
      ...calendar,
      filter: regroup(calendar.filter),
      colorGroup: calendar.colorGroup === null ? null : (groupUuids.get(calendar.colorGroup) ?? null),
    })),
    graphs: activity.graphs.map((graph) => ({
      ...graph,
      filter: regroup(graph.filter),
      colorGroup: graph.colorGroup === null ? null : (groupUuids.get(graph.colorGroup) ?? null),
    })),
    dataFilter: regroup(activity.dataFilter),
  };
};

/** Inserts a copy of an activity right after it. */
export const duplicateActivity = (model: Model, activityUuid: string, env: Env): Model => {
  const original = model.activities[activityUuid];
  if (original === undefined) {
    return model;
  }
  const siblings = tabActivities(model.activities, original.tabUuid);
  const next = siblings[siblings.findIndex((a) => a.uuid === activityUuid) + 1];
  const copy = { ...copyWithNewUuids(original, env), order: keyBetween(original.order, next?.order ?? null) };
  return { ...model, activities: { ...model.activities, [copy.uuid]: copy } };
};

/** Moves an activity to the position of another one in its tab (see `movedKey`). Only its key changes. */
export const moveActivity = (model: Model, fromUuid: string, toUuid: string): Model => {
  const moved = model.activities[fromUuid];
  const target = model.activities[toUuid];
  if (moved === undefined || target === undefined || moved.tabUuid !== target.tabUuid) {
    return model;
  }
  const order = movedKey(tabActivities(model.activities, moved.tabUuid), fromUuid, toUuid);
  if (order === null) {
    return model;
  }
  return { ...model, activities: { ...model.activities, [fromUuid]: { ...moved, order } } };
};

/** Moves activities to the end of a tab, keeping their relative order. */
export const moveActivitiesToTab = (model: Model, activityUuids: string[], tabUuid: string): Model => {
  if (!model.tabs.some((tab) => tab.uuid === tabUuid)) {
    return model;
  }
  const moving = byOrder(activityUuids.map((uuid) => model.activities[uuid]).filter((a) => a !== undefined)).filter(
    (a) => a.tabUuid !== tabUuid,
  );
  if (moving.length === 0) {
    return model;
  }
  const last = tabActivities(model.activities, tabUuid).at(-1);
  const orders = keysBetween(last?.order ?? null, null, moving.length);
  const activities = { ...model.activities };
  moving.forEach((activity, i) => {
    activities[activity.uuid] = { ...activity, tabUuid, order: orders[i] };
  });
  return { ...model, activities };
};

/** Replaces one activity using `f`, if it exists. */
export const mapActivity = (model: Model, activityUuid: string, f: (activity: ActivityType) => ActivityType): Model => {
  const activity = model.activities[activityUuid];
  if (activity === undefined) {
    return model;
  }
  return { ...model, activities: { ...model.activities, [activityUuid]: f(activity) } };
};

/** Removes the data points `keep` rejects from an activity, recording tombstones for them. */
export const deleteDataPoints = (
  model: Model,
  activityUuid: string,
  keep: (dp: DataPoint, index: number) => boolean,
  env: Env,
): Model => {
  const activity = model.activities[activityUuid];
  if (activity === undefined) {
    return model;
  }
  const removed: string[] = [];
  const dataPoints = activity.dataPoints.filter((dp, index) => {
    const kept = keep(dp, index);
    if (!kept) removed.push(dp.uuid);
    return kept;
  });
  if (removed.length === 0) {
    return model;
  }
  return {
    ...model,
    activities: { ...model.activities, [activityUuid]: { ...activity, dataPoints } },
    deletedDataPoints: withTombstones(model.deletedDataPoints, removed, env),
  };
};

/** A usable uuid: a non-empty string. Data from older versions may lack them. */
export const isUuid = (uuid: unknown): uuid is string => typeof uuid === "string" && uuid !== "";

/**
 * Removes the data points with the given uuids from an activity, recording tombstones.
 * A missing uuid matches nothing: once, exports stripped uuids from the live data, and
 * deleting "the point whose uuid is undefined" removed every point of the activity.
 */
export const deleteDataPointsByUuid = (model: Model, activityUuid: string, uuids: string[], env: Env): Model => {
  const remove = new Set(uuids.filter(isUuid));
  if (remove.size === 0) {
    return model;
  }
  return deleteDataPoints(model, activityUuid, (dp) => !(isUuid(dp.uuid) && remove.has(dp.uuid)), env);
};

export const recordDeletedTags = (model: Model, uuids: string[], env: Env): Model =>
  uuids.length === 0 ? model : { ...model, deletedTags: withTombstones(model.deletedTags, uuids, env) };
