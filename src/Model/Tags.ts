import type {
  ActivityType,
  DataPoint,
  PointFilter,
  SetTag,
  SetTagGroup,
  Tag,
  TagFilter,
  TagGroup,
  TagName,
} from "./StoreTypes";
import type { Env } from "./Uuid";

/**
 * Tag groups: an activity's tags in ordered groups, of which a data point carries at most
 * one tag each. Points still list their tags by name, and names are unique across all of
 * an activity's groups. Pure, so `node --test` covers it.
 */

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

export const allTags = (groups: TagGroup[]): Tag[] => groups.flatMap((group) => group.tags);

export const groupOfTag = (groups: TagGroup[], name: TagName): TagGroup | undefined =>
  groups.find((group) => group.tags.some((tag) => tag.name === name));

/** The point's tag in a group, or null if it has none of the group's tags */
export const tagInGroup = (tags: TagName[] | undefined, group: TagGroup): TagName | null =>
  group.tags.find((tag) => (tags ?? []).includes(tag.name))?.name ?? null;

/**
 * Moves the group's selected tag on to the group's next tag, from the last back to the
 * first. With none of the group's tags selected, the tags stay as they are.
 */
export const nextTagInGroup = (tags: TagName[], group: TagGroup): TagName[] => {
  const current = tagInGroup(tags, group);
  if (current === null) return tags;
  const index = group.tags.findIndex((tag) => tag.name === current);
  const next = group.tags[(index + 1) % group.tags.length].name;
  return tags.map((tag) => (tag === current ? next : tag));
};

/**
 * A point's tags made to fit the groups: the leftmost tag of each group, in group order.
 * Names in no group are dropped. This is the one rule that keeps groups exclusive, applied
 * wherever tags are saved.
 */
export const fitTagsToGroups = (tags: TagName[] | undefined, groups: TagGroup[]): TagName[] =>
  groups.map((group) => tagInGroup(tags, group)).filter((name): name is TagName => name !== null);

const sameTags = (a: TagName[], b: TagName[]) => a.length === b.length && a.every((name, i) => name === b[i]);

/** A data point with `fitTagsToGroups` applied; the same object when nothing changes */
export const fitPointTags = (dataPoint: DataPoint, groups: TagGroup[]): DataPoint => {
  const fitted = fitTagsToGroups(dataPoint.tags, groups);
  if (sameTags(fitted, dataPoint.tags ?? [])) {
    return dataPoint;
  }
  const { tags: _, ...rest } = dataPoint;
  return fitted.length > 0 ? { ...rest, tags: fitted } : rest;
};

export type TagConflict = {
  groupUuid: string;
  // The tags found together on a point, in group order
  tags: TagName[];
  count: number;
};

/** The combinations of one group's tags that occur together on points, with how often */
export const findTagConflicts = (dataPoints: DataPoint[], groups: TagGroup[]): TagConflict[] => {
  const conflicts = new Map<string, TagConflict>();
  for (const dataPoint of dataPoints) {
    for (const group of groups) {
      const together = group.tags.map((tag) => tag.name).filter((name) => (dataPoint.tags ?? []).includes(name));
      if (together.length < 2) continue;
      const key = `${group.uuid}\u0000${together.join("\u0000")}`;
      const conflict = conflicts.get(key);
      if (conflict) conflict.count++;
      else conflicts.set(key, { groupUuid: group.uuid, tags: together, count: 1 });
    }
  }
  return [...conflicts.values()];
};

/** Whether a point's tags are allowed by every group's filter. A filter on a missing group allows anything. */
export const matchesTagFilters = (dataPoint: DataPoint, filters: TagFilter[], groups: TagGroup[]): boolean =>
  filters.every((filter) => {
    const group = groups.find((g) => g.uuid === filter.groupUuid);
    return group === undefined || filter.tags.includes(tagInGroup(dataPoint.tags, group));
  });

/**
 * The tag part of a filter label, one part per group in group order: "Red|Green", and
 * for "no tag of the group" ¬Tag, or ¬(Red|Green|Blue) for a larger group.
 */
export const describeTagFilters = (filters: TagFilter[], groups: TagGroup[]): string[] =>
  groups.flatMap((group) => {
    const filter = filters.find((f) => f.groupUuid === group.uuid);
    if (filter === undefined) return [];
    if (filter.tags.length === 1 && filter.tags[0] === null) {
      const names = group.tags.map((tag) => tag.name);
      return [names.length === 1 ? `¬${names[0]}` : `¬(${names.join("|")})`];
    }
    // In group order, "none" last
    const allowed = [
      ...group.tags.map((tag) => tag.name).filter((name) => filter.tags.includes(name)),
      ...(filter.tags.includes(null) ? ["none"] : []),
    ];
    return [allowed.join("|")];
  });

/** The tags a filter pins down: groups allowing exactly one tag. What a new point from a filtered view starts with. */
export const requiredTags = (filters: TagFilter[]): TagName[] =>
  filters.flatMap((filter) => (filter.tags.length === 1 && filter.tags[0] !== null ? [filter.tags[0]] : []));

/** Tapping a tag where a point takes at most one per group: select it instead of the group's other, or clear it */
export const toggleSingle = (selected: TagName[], group: TagGroup, name: TagName): TagName[] => {
  if (selected.includes(name)) {
    return selected.filter((n) => n !== name);
  }
  const groupNames = group.tags.map((tag) => tag.name);
  return [...selected.filter((n) => !groupNames.includes(n)), name];
};

/**
 * Tapping a value (a tag, or null for "none") in a filter's group. Tags toggle on their
 * own, but "none" excludes them: selecting it clears the tags, and selecting a tag clears
 * it. Filters can still allow both (from older data), and match as such.
 */
export const toggleMulti = (filters: TagFilter[], groupUuid: string, value: TagName | null): TagFilter[] => {
  const filter = filters.find((f) => f.groupUuid === groupUuid);
  if (filter === undefined) {
    return [...filters, { groupUuid, tags: [value] }];
  }
  const tags = filter.tags.includes(value)
    ? filter.tags.filter((t) => t !== value)
    : value === null
      ? [null]
      : [...filter.tags.filter((t) => t !== null), value];
  return tags.length === 0
    ? filters.filter((f) => f !== filter)
    : filters.map((f) => (f === filter ? { ...f, tags } : f));
};

/** Filters with tags renamed; `rename` gives null for a deleted tag, whose value is dropped */
export const renameTagFilters = (filters: TagFilter[], rename: (name: TagName) => TagName | null): TagFilter[] =>
  filters.flatMap((filter) => {
    const tags = filter.tags.flatMap((t) => {
      if (t === null) return [null];
      const name = rename(t);
      return name === null ? [] : [name];
    });
    return tags.length === 0 ? [] : [{ ...filter, tags }];
  });

/** A filter-holding item of an activity, named for the save dialog */
const filterOwners = (activity: ActivityType): { label: string; filter: PointFilter }[] => [
  ...activity.stats.map((stat) => ({ label: `Stat "${stat.label}"`, filter: stat.filter })),
  ...activity.calendars.map((calendar) => ({ label: `Calendar "${calendar.label}"`, filter: calendar.filter })),
  ...activity.graphs.map((graph) => ({ label: `Graph "${graph.label}"`, filter: graph.filter })),
  { label: "Data list", filter: activity.dataFilter },
];

const mapFilters = (activity: ActivityType, f: (filters: TagFilter[]) => TagFilter[]): ActivityType => ({
  ...activity,
  stats: activity.stats.map((stat) => ({ ...stat, filter: { ...stat.filter, tagFilters: f(stat.filter.tagFilters) } })),
  calendars: activity.calendars.map((calendar) => ({
    ...calendar,
    filter: { ...calendar.filter, tagFilters: f(calendar.filter.tagFilters) },
  })),
  graphs: activity.graphs.map((graph) => ({
    ...graph,
    filter: { ...graph.filter, tagFilters: f(graph.filter.tagFilters) },
  })),
  dataFilter: { ...activity.dataFilter, tagFilters: f(activity.dataFilter.tagFilters) },
});

export type TagGroupsChange = {
  activity: ActivityType;
  // Tags that are gone, for tombstones
  removedTagUuids: string[];
  // Points carrying more than one tag of a new group, before the leftmost is kept
  conflicts: TagConflict[];
  // The items whose filter lost its condition on a group whose tags changed
  clearedFilters: string[];
};

/**
 * Applies edited tag groups to an activity: tags are renamed and deleted on the points,
 * the points fitted to the groups, and filters renamed. A filter on a group that gained or
 * lost existing tags no longer means what it did, so its condition on that group is
 * cleared. Null if tag names are not unique.
 */
export const applyTagGroups = (activity: ActivityType, edited: SetTagGroup[], env: Env): TagGroupsChange | null => {
  const editedTags = edited.flatMap((group) => group.tags);
  const resolved = resolveTags(allTags(activity.tagGroups), editedTags, env);
  if (resolved === null) {
    return null;
  }
  let next = 0;
  const groups: TagGroup[] = edited.flatMap((group) => {
    const tags = resolved.tags.slice(next, next + group.tags.length);
    next += group.tags.length;
    return tags.length === 0 ? [] : [{ uuid: group.uuid ?? env.newUuid(), tags }];
  });

  const rename = (name: TagName): TagName | null => editedTags.find((t) => t.oldTagName === name)?.name ?? null;
  const renamedPoints = activity.dataPoints.map((dp) => {
    if (dp.tags === undefined) return dp;
    const tags = dp.tags.map(rename).filter((name): name is TagName => name !== null);
    return { ...dp, tags };
  });
  const conflicts = findTagConflicts(renamedPoints, groups);
  const dataPoints = renamedPoints.map((dp, i) => {
    const fitted = fitPointTags(dp, groups);
    // Keep the original object where the tags come out the same
    return sameTags(fitted.tags ?? [], activity.dataPoints[i].tags ?? []) ? activity.dataPoints[i] : fitted;
  });

  // A group changed if it gained or lost a tag that exists both before and after: a moved
  // tag. New tags have no points, and deleted ones leave the filters by the rename.
  const oldUuids = new Set(allTags(activity.tagGroups).map((tag) => tag.uuid));
  const newUuids = new Set(allTags(groups).map((tag) => tag.uuid));
  const lasting = (tags: Tag[]) =>
    tags
      .map((tag) => tag.uuid)
      .filter((uuid) => oldUuids.has(uuid) && newUuids.has(uuid))
      .sort()
      .join(",");
  const changed = new Set(
    activity.tagGroups
      .filter((old) => {
        const now = groups.find((g) => g.uuid === old.uuid);
        return now === undefined || lasting(old.tags) !== lasting(now.tags);
      })
      .map((group) => group.uuid),
  );
  const clearedFilters = filterOwners(activity)
    .filter(({ filter }) => filter.tagFilters.some((tf) => changed.has(tf.groupUuid)))
    .map(({ label }) => label);

  const updated = mapFilters({ ...activity, tagGroups: groups, dataPoints }, (filters) =>
    renameTagFilters(
      filters.filter((tf) => !changed.has(tf.groupUuid)),
      rename,
    ),
  );
  // Coloring by a group that is gone falls back to the plain fill; a changed group keeps it
  const kept = new Set(groups.map((group) => group.uuid));
  const recolor = <C extends { colorGroup: string | null }>(item: C): C =>
    item.colorGroup !== null && !kept.has(item.colorGroup) ? { ...item, colorGroup: null } : item;
  const recolored = {
    ...updated,
    calendars: updated.calendars.map(recolor),
    graphs: updated.graphs.map(recolor),
  };
  return { activity: recolored, removedTagUuids: resolved.removedUuids, conflicts, clearedFilters };
};

/** A copy of tag groups with new uuids, and the old-to-new group uuid map for its filters */
export const copyTagGroups = (
  groups: TagGroup[],
  env: Env,
): { groups: TagGroup[]; groupUuids: Map<string, string> } => {
  const groupUuids = new Map<string, string>();
  const copied = groups.map((group) => {
    const uuid = env.newUuid();
    groupUuids.set(group.uuid, uuid);
    return { uuid, tags: group.tags.map((tag) => ({ ...tag, uuid: env.newUuid() })) };
  });
  return { groups: copied, groupUuids };
};

/** Points tagged so that every given tag sits in its own group: "OS and RP" before they share one */
export const conflictFilter = (tags: TagName[], groups: TagGroup[]): TagFilter[] =>
  tags.flatMap((name) => {
    const group = groupOfTag(groups, name);
    return group === undefined ? [] : [{ groupUuid: group.uuid, tags: [name] }];
  });

/**
 * Store version 43: an activity's flat `tags` become one group each, its tag filters
 * `{ name, state }` the matching group filters, and points keep only known tags. In place.
 */
export const migrateTagGroups = (activity: any, newUuid: () => string) => {
  const groups: TagGroup[] = (activity.tags ?? []).map((tag: Tag) => ({ uuid: newUuid(), tags: [tag] }));
  delete activity.tags;
  activity.tagGroups = groups;
  const convert = (filters: any[]): TagFilter[] =>
    (filters ?? []).flatMap((f: any) => {
      const group = groupOfTag(groups, f.name);
      return group === undefined ? [] : [{ groupUuid: group.uuid, tags: [f.state === "yes" ? f.name : null] }];
    });
  for (const item of [...activity.stats, ...activity.calendars, ...activity.graphs]) {
    item.filter.tagFilters = convert(item.filter.tagFilters);
  }
  if (activity.dataFilter) {
    activity.dataFilter.tagFilters = convert(activity.dataFilter.tagFilters);
  }
  activity.dataPoints = activity.dataPoints.map((dp: DataPoint) => fitPointTags(dp, groups));
};
