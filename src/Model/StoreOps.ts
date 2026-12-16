import type {
  ActivityTab,
  ActivityType,
  DataPoint,
  NewActivity,
  SetTag,
  TabTarget,
  Tag,
  Tombstone,
} from "./StoreTypes";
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
  const tab: ActivityTab = { uuid: env.newUuid(), name: "Activities", order: keyBetween(null, null) };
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

/** Resolves a target to an existing tab, creating the tab if it is a new one. */
const resolveTarget = (model: Model, target: TabTarget, env: Env): { model: Model; tabUuid: string } => {
  if (target.type === "tab") {
    return { model, tabUuid: target.tabUuid };
  }
  const first = model.tabs[0]?.order ?? null;
  const last = model.tabs.at(-1)?.order ?? null;
  const tab: ActivityTab = {
    uuid: env.newUuid(),
    name: "Activities",
    order: target.position === "first" ? keyBetween(null, first) : keyBetween(last, null),
  };
  const tabs = target.position === "first" ? [tab, ...model.tabs] : [...model.tabs, tab];
  return { model: { ...model, tabs }, tabUuid: tab.uuid };
};

/**
 * Removes empty tabs from both ends of the tab list, keeping at least one tab. Empty tabs
 * in between stay: the user may be about to fill them. The current tab moves to its
 * nearest remaining neighbour if it was removed.
 */
export const trimEdgeTabs = (model: Model, env: Env): Model => {
  const isEmpty = (tab: ActivityTab) => !Object.values(model.activities).some((a) => a.tabUuid === tab.uuid);
  let start = 0;
  let end = model.tabs.length;
  while (end - start > 1 && isEmpty(model.tabs[start])) start++;
  while (end - start > 1 && isEmpty(model.tabs[end - 1])) end--;
  if (start === 0 && end === model.tabs.length) {
    return model;
  }
  const kept = model.tabs.slice(start, end);
  const removed = [...model.tabs.slice(0, start), ...model.tabs.slice(end)];
  let currentTabUuid = model.currentTabUuid;
  const currentIndex = model.tabs.findIndex((tab) => tab.uuid === currentTabUuid);
  if (currentIndex !== -1 && (currentIndex < start || currentIndex >= end)) {
    currentTabUuid = (currentIndex < start ? kept[0] : kept[kept.length - 1]).uuid;
  }
  return {
    ...model,
    tabs: kept,
    currentTabUuid,
    deletedTabs: withTombstones(
      model.deletedTabs,
      removed.map((tab) => tab.uuid),
      env,
    ),
  };
};

/** Adds an activity at the end of the target tab, and makes that tab the current one. */
export const createActivity = (model: Model, target: TabTarget, activity: NewActivity, env: Env): Model => {
  const resolved = resolveTarget(model, target, env);
  const placed = appendToTab(resolved.model, resolved.tabUuid, activity);
  return trimEdgeTabs(
    {
      ...resolved.model,
      activities: { ...resolved.model.activities, [placed.uuid]: placed },
      currentTabUuid: resolved.tabUuid,
    },
    env,
  );
};

/** Adds a tab after all others, holding the given activities in the given order. */
export const addTab = (model: Model, name: string, activities: NewActivity[], env: Env): Model => {
  const tab: ActivityTab = { uuid: env.newUuid(), name, order: keyBetween(model.tabs.at(-1)?.order ?? null, null) };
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

/** Deletes an activity, recording a tombstone for it (not for its data points or tags). */
export const deleteActivity = (model: Model, activityUuid: string, env: Env): Model => {
  if (!(activityUuid in model.activities)) {
    return model;
  }
  const { [activityUuid]: _, ...activities } = model.activities;
  return trimEdgeTabs(
    { ...model, activities, deletedActivities: withTombstones(model.deletedActivities, [activityUuid], env) },
    env,
  );
};

/** A copy of an activity with new uuids for it, its data points and its tags. */
export const copyWithNewUuids = <A extends NewActivity>(activity: A, env: Env): A => ({
  ...activity,
  uuid: env.newUuid(),
  dataPoints: activity.dataPoints.map((dp) => ({ ...dp, uuid: env.newUuid() })),
  tags: activity.tags.map((tag) => ({ ...tag, uuid: env.newUuid() })),
});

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

/**
 * Moves an activity to the position of another one in the same tab: after it when moving
 * down, before it when moving up, as dropping a dragged card does. Only the moved
 * activity's key changes.
 */
export const moveActivity = (model: Model, fromUuid: string, toUuid: string): Model => {
  const moved = model.activities[fromUuid];
  const target = model.activities[toUuid];
  if (moved === undefined || target === undefined || fromUuid === toUuid || moved.tabUuid !== target.tabUuid) {
    return model;
  }
  const others = tabActivities(model.activities, moved.tabUuid).filter((a) => a.uuid !== fromUuid);
  const targetIndex = others.findIndex((a) => a.uuid === toUuid);
  const movingDown = moved.order < target.order;
  const [before, after] = movingDown
    ? [others[targetIndex], others[targetIndex + 1]]
    : [others[targetIndex - 1], others[targetIndex]];
  const order = keyBetween(before?.order ?? null, after?.order ?? null);
  return { ...model, activities: { ...model.activities, [fromUuid]: { ...moved, order } } };
};

/** Moves activities to the end of the target tab, keeping their relative order. */
export const moveActivitiesToTab = (model: Model, activityUuids: string[], target: TabTarget, env: Env): Model => {
  const resolved = resolveTarget(model, target, env);
  const moving = byOrder(activityUuids.map((uuid) => model.activities[uuid]).filter((a) => a !== undefined)).filter(
    (a) => a.tabUuid !== resolved.tabUuid,
  );
  if (moving.length === 0) {
    return model;
  }
  const last = tabActivities(resolved.model.activities, resolved.tabUuid).at(-1);
  const orders = keysBetween(last?.order ?? null, null, moving.length);
  const activities = { ...resolved.model.activities };
  moving.forEach((activity, i) => {
    activities[activity.uuid] = { ...activity, tabUuid: resolved.tabUuid, order: orders[i] };
  });
  return trimEdgeTabs({ ...resolved.model, activities }, env);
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

/**
 * The tags an activity gets from the tag editor. A tag keeps its uuid when renamed
 * (`oldTagName` points at it); new tags get new uuids, and dropped tags get tombstones.
 * Returns null if the names are not unique.
 */
export const resolveTags = (
  current: Tag[],
  edited: SetTag[],
  env: Env,
): { tags: Tag[]; removedUuids: string[] } | null => {
  const names = edited.map((t) => t.name);
  const oldNames = edited.map((t) => t.oldTagName).filter((name) => name !== null);
  if (new Set(names).size !== names.length || new Set(oldNames).size !== oldNames.length) {
    return null;
  }
  const tags = edited.map((t) => ({
    uuid: current.find((tag) => tag.name === t.oldTagName)?.uuid ?? env.newUuid(),
    name: t.name,
    color: t.color,
  }));
  const keptUuids = new Set(tags.map((tag) => tag.uuid));
  return { tags, removedUuids: current.filter((tag) => !keptUuids.has(tag.uuid)).map((tag) => tag.uuid) };
};

export const recordDeletedTags = (model: Model, uuids: string[], env: Env): Model =>
  uuids.length === 0 ? model : { ...model, deletedTags: withTombstones(model.deletedTags, uuids, env) };
