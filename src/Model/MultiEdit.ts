import type { DataPoint, ISODate, TagGroup, TagName, Unit } from "./StoreTypes";
import { fitPointTags } from "./Tags.ts";

/**
 * Editing several data points at once. Each field of the editor is a row that is either
 * left alone or set on every point: the date, each value, the note, or the tag of one tag
 * group. Pure, so `node --test` covers it.
 */

/** A row of the multi-point editor, as kept in its draft */
export type EditedField = "date" | "note" | `value:${string}` | `group:${string}`;

export const valueField = (subUnitName: string | null): EditedField => `value:${subUnitName ?? ""}`;
export const groupField = (groupUuid: string): EditedField => `group:${groupUuid}`;

/** What to set on every point; a field left out is left as it is on each point */
export type PointEdits = {
  date?: ISODate;
  // "" removes the note
  note?: string;
  // By sub-unit name, "" for a single unit; null removes the value
  values?: Record<string, number | null>;
  // By tag group uuid; null removes the group's tag
  tags?: Record<string, TagName | null>;
};

/** The value all the points share, or undefined when they differ. Compared as JSON. */
export const sharedValue = <T>(values: T[]): { value: T } | undefined => {
  const first = JSON.stringify(values[0]);
  return values.every((v) => JSON.stringify(v) === first) ? { value: values[0] } : undefined;
};

const applyValues = (point: DataPoint, unit: Unit, values: Record<string, number | null>): DataPoint => {
  const { value: old, ...rest } = point;
  switch (unit.type) {
    case "none":
      return point;
    case "single": {
      if (!("" in values)) return point;
      const value = values[""];
      return value === null ? rest : { ...rest, value };
    }
    case "multiple": {
      const merged: Record<string, number> = typeof old === "object" && old !== null ? { ...old } : {};
      for (const [name, value] of Object.entries(values)) {
        if (value === null) delete merged[name];
        else merged[name] = value;
      }
      return Object.keys(merged).length === 0 ? rest : { ...rest, value: merged };
    }
  }
};

/** One group's tag set as given, other groups' tags kept */
const applyTags = (point: DataPoint, groups: TagGroup[], tags: Record<string, TagName | null>): DataPoint => {
  let names = point.tags ?? [];
  for (const [groupUuid, tag] of Object.entries(tags)) {
    const group = groups.find((g) => g.uuid === groupUuid);
    if (group === undefined) continue;
    names = names.filter((name) => !group.tags.some((t) => t.name === name));
    if (tag !== null) names = [...names, tag];
  }
  const { tags: _, ...rest } = point;
  return fitPointTags(names.length > 0 ? { ...rest, tags: names } : rest, groups);
};

/** The points with the edits applied; uuids are kept */
export const editDataPoints = (points: DataPoint[], edits: PointEdits, unit: Unit, groups: TagGroup[]): DataPoint[] =>
  points.map((point) => {
    let edited = point;
    if (edits.date !== undefined) edited = { ...edited, date: edits.date };
    if (edits.note !== undefined) {
      const { note: _, ...rest } = edited;
      edited = edits.note === "" ? rest : { ...rest, note: edits.note };
    }
    if (edits.values !== undefined) edited = applyValues(edited, unit, edits.values);
    if (edits.tags !== undefined) edited = applyTags(edited, groups, edits.tags);
    return edited;
  });

/**
 * An activity's points with some replaced, matched by uuid. A point keeping its date keeps
 * its place; one moved to another day goes after that day's points, as a single edit does.
 */
export const replaceDataPoints = (dataPoints: DataPoint[], updated: DataPoint[]): DataPoint[] => {
  const byUuid = new Map(updated.map((point) => [point.uuid, point]));
  const moved: DataPoint[] = [];
  const kept: DataPoint[] = [];
  for (const point of dataPoints) {
    const replacement = byUuid.get(point.uuid);
    if (replacement === undefined) kept.push(point);
    else if (replacement.date === point.date) kept.push(replacement);
    else moved.push(replacement);
  }
  const result = [...kept];
  for (const point of moved) {
    // After the last point dated on or before it
    let index = result.length;
    while (index > 0 && result[index - 1].date > point.date) index--;
    result.splice(index, 0, point);
  }
  return result;
};
