import type { GraphType, StatValue, TagGroup, TagName } from "./StoreTypes";
import { tagInGroup } from "./Tags.ts";

/**
 * Coloring a calendar day or a graph bar by a tag group: how much of its value each of
 * the group's tags accounts for. Pure, so `node --test` covers it.
 */

/** A point counted in a day or bar: its value, and its tags */
export type ColorPoint = { value: number; tags?: TagName[] };

/**
 * How a value is made from its points, which decides how it splits: counted points,
 * summed values (a mean too, as each point adds value / n), or one point's value.
 */
export type ColorHow = "count" | "sum" | "max" | "min" | "last";

/** A tag's part of a value, or for null the part of points without a tag of the group */
export type ColorShare = { tag: TagName | null; share: number };

export const colorHowOfStat = (value: StatValue): ColorHow => {
  switch (value) {
    case "sum":
    case "mean":
      return "sum";
    case "max":
    case "min":
    case "last":
      return value;
    default:
      return "count";
  }
};

export const colorHowOfGraph = (graphType: GraphType): ColorHow => (graphType === "bar-count" ? "count" : "sum");

/**
 * The shares of the value made from `points`, in group order with "none" last, leaving
 * out empty ones; they add up to 1. Max and min split among the points that reach the
 * value, compared as `shown` (as the values are displayed), so tied points share it.
 * Proportions go by absolute values; a sum of zeros splits by count instead.
 */
export const colorShares = (
  points: ColorPoint[],
  group: TagGroup,
  how: ColorHow,
  shown: (value: number) => number = (value) => value,
): ColorShare[] => {
  if (points.length === 0) return [];
  let weighted: { point: ColorPoint; weight: number }[];
  switch (how) {
    case "count":
      weighted = points.map((point) => ({ point, weight: 1 }));
      break;
    case "sum":
      weighted = points.map((point) => ({ point, weight: Math.abs(point.value) }));
      if (weighted.every(({ weight }) => weight === 0)) {
        weighted = points.map((point) => ({ point, weight: 1 }));
      }
      break;
    case "max":
    case "min": {
      const values = points.map((point) => shown(point.value));
      const best = how === "max" ? Math.max(...values) : Math.min(...values);
      weighted = points.map((point, i) => ({ point, weight: values[i] === best ? 1 : 0 }));
      break;
    }
    case "last":
      weighted = points.map((point, i) => ({ point, weight: i === points.length - 1 ? 1 : 0 }));
      break;
  }
  const total = weighted.reduce((sum, { weight }) => sum + weight, 0);
  const byTag = new Map<TagName | null, number>();
  for (const { point, weight } of weighted) {
    const tag = tagInGroup(point.tags, group);
    byTag.set(tag, (byTag.get(tag) ?? 0) + weight);
  }
  const order: (TagName | null)[] = [...group.tags.map((tag) => tag.name), null];
  return order.flatMap((tag) => {
    const weight = byTag.get(tag) ?? 0;
    return weight > 0 ? [{ tag, share: weight / total }] : [];
  });
};

/** Store version 46: calendars and graphs start uncolored. In place. */
export const migrateColorGroups = (activity: any) => {
  for (const item of [...activity.calendars, ...activity.graphs]) {
    item.colorGroup ??= null;
  }
};
