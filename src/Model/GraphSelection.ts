import type { BinSize, GraphType, TagGroup, TagName } from "./StoreTypes";
import { tagInGroup } from "./Tags.ts";

/**
 * What a graph's selected bars add up to, as the box above the graph shows it. Pure, so
 * `node --test` covers it.
 */

/** A bar (or a box plot's bin): its first day's number, its points' values and tags */
export type SelectionBin = { day: { value: number }; values: number[]; tags: (TagName[] | undefined)[]; nDays: number };

/** One tag's part of the selection, or for null the points without a tag of the group */
export type SelectionRow = {
  tag: TagName | null;
  points: number;
  // Summed values, on a graph of sums
  amount: number | null;
  // Points (or the amount) per bin, on a binned graph of counts or sums
  perBin: number | null;
  share: number;
};

export type SelectionSummary = {
  bins: number;
  points: number;
  // The summed values, on a graph of sums
  total: number | null;
  // The mean bar, on a binned bar graph
  perBin: number | null;
  // The mean point value, on a box plot or a graph of single points' sums
  mean: number | null;
  // The fit over the bins, per day (as days are the x axis), and its change per bin
  regression: { slope: number; intercept: number } | null;
  trend: number | null;
  // Per tag of the group the graph is colored by; box plots aren't colored
  rows: SelectionRow[] | null;
};

/** Days in a bin, on average, to turn a slope per day into one per bin */
export const binDays = (binSize: BinSize): number => {
  switch (binSize) {
    case "point":
    case "day":
      return 1;
    case "week":
      return 7;
    case "month":
      return 365.25 / 12;
    case "quarter":
      return 365.25 / 4;
    case "year":
      return 365.25;
  }
};

export const linearRegression = (values: { x: number; y: number }[]) => {
  const sum = (v: number[]) => v.reduce((acc, v) => acc + v, 0);
  const sx = sum(values.map((v) => v.x));
  const sy = sum(values.map((v) => v.y));
  const sxx = sum(values.map((v) => v.x * v.x));
  const sxy = sum(values.map((v) => v.x * v.y));
  const n = values.length;
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  const intercept = (sy - slope * sx) / n;
  return { slope, intercept };
};

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** A bar's height, as the graph draws it */
export const barValue = (graphType: GraphType, bin: SelectionBin): number | null => {
  switch (graphType) {
    case "bar-count":
      return bin.values.length > 0 ? bin.values.length : null;
    case "bar-sum":
      return bin.values.length > 0 ? sum(bin.values) : null;
    case "bar-daily-mean":
      return (sum(bin.values) / bin.nDays) * 100;
    case "box":
      return null;
  }
};

export const summarizeSelection = (
  bins: SelectionBin[],
  graphType: GraphType,
  binSize: BinSize,
  group: TagGroup | null,
  // Whether values can be added up, which a trend needs
  summable: boolean,
): SelectionSummary => {
  const binned = binSize !== "point";
  const allValues = bins.flatMap((bin) => bin.values);
  const points = allValues.length;
  const bars = graphType === "box" ? [] : bins.map((bin) => barValue(graphType, bin) ?? 0);

  const fitted =
    graphType === "box"
      ? bins.flatMap((bin) => bin.values.map((y) => ({ x: bin.day.value, y })))
      : bins.map((bin, i) => ({ x: bin.day.value, y: bars[i] }));
  let regression: SelectionSummary["regression"] = null;
  if (summable && binned && bins.length >= 2) {
    const fit = linearRegression(fitted);
    if (isFinite(fit.slope) && isFinite(fit.intercept)) regression = fit;
  }

  let rows: SelectionRow[] | null = null;
  if (group !== null && graphType !== "box" && points > 0) {
    const byTag = new Map<TagName | null, { points: number; amount: number; weight: number }>();
    for (const bin of bins) {
      bin.values.forEach((value, i) => {
        const tag = tagInGroup(bin.tags[i], group);
        const row = byTag.get(tag) ?? { points: 0, amount: 0, weight: 0 };
        byTag.set(tag, { points: row.points + 1, amount: row.amount + value, weight: row.weight + Math.abs(value) });
      });
    }
    // Shares of a sum go by absolute values; a sum of zeros splits by count
    const totalWeight = sum([...byTag.values()].map((row) => row.weight));
    const bySum = graphType === "bar-sum" && totalWeight > 0;
    const order: (TagName | null)[] = [...group.tags.map((tag) => tag.name), null];
    rows = order.flatMap((tag) => {
      const row = byTag.get(tag);
      if (row === undefined) return [];
      return [
        {
          tag,
          points: row.points,
          amount: graphType === "bar-sum" ? row.amount : null,
          perBin:
            !binned || graphType === "bar-daily-mean"
              ? null
              : (graphType === "bar-sum" ? row.amount : row.points) / bins.length,
          share: bySum ? row.weight / totalWeight : row.points / points,
        },
      ];
    });
  }

  return {
    bins: bins.length,
    points,
    total: graphType === "bar-sum" ? sum(allValues) : null,
    perBin: binned && graphType !== "box" && bins.length > 0 ? sum(bars) / bins.length : null,
    mean: (graphType === "box" || (!binned && graphType === "bar-sum")) && points > 0 ? sum(allValues) / points : null,
    regression,
    trend: regression === null ? null : regression.slope * binDays(binSize),
    rows,
  };
};
