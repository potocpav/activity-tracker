import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { summarizeSelection, type SelectionBin } from "./GraphSelection.ts";
import type { TagGroup } from "./StoreTypes";

const group = {
  uuid: "g",
  name: "Kind",
  tags: [
    { uuid: "b", name: "Boulder", color: 0 },
    { uuid: "l", name: "Lead", color: 1 },
  ],
} as unknown as TagGroup;

// A week per bin, a day number per week
const week = (i: number, points: [number, string?][]): SelectionBin => ({
  day: { value: 1000 + 7 * i },
  values: points.map(([v]) => v),
  tags: points.map(([, tag]) => (tag === undefined ? undefined : [tag])),
  nDays: 7,
});

describe("summarizeSelection", () => {
  const bins = [
    week(0, [
      [1, "Boulder"],
      [1, "Lead"],
    ]),
    week(1, [[1, "Boulder"], [1, "Boulder"], [1]]),
    week(2, [
      [1, "Lead"],
      [1, "Boulder"],
      [1, "Boulder"],
      [1, "Lead"],
    ]),
  ];

  test("a count graph: points, points a week, a trend a week, and a row per tag", () => {
    const s = summarizeSelection(bins, "bar-count", "week", group, true);
    assert.equal(s.points, 9);
    assert.equal(s.perBin, 3);
    assert.equal(s.total, null);
    assert.ok(Math.abs(s.trend! - 1) < 1e-9);
    assert.deepEqual(s.rows, [
      { tag: "Boulder", points: 5, amount: null, perBin: 5 / 3, share: 5 / 9 },
      { tag: "Lead", points: 3, amount: null, perBin: 1, share: 3 / 9 },
      { tag: null, points: 1, amount: null, perBin: 1 / 3, share: 1 / 9 },
    ]);
  });

  test("a sum graph shares by amount, and a box plot has a mean but no rows", () => {
    const sums = [
      week(0, [
        [4, "Boulder"],
        [1, "Lead"],
      ]),
      week(1, [[5, "Lead"]]),
    ];
    const s = summarizeSelection(sums, "bar-sum", "week", group, true);
    assert.equal(s.total, 10);
    assert.deepEqual(
      s.rows?.map((r) => [r.tag, r.amount, r.share]),
      [
        ["Boulder", 4, 0.4],
        ["Lead", 6, 0.6],
      ],
    );
    const box = summarizeSelection(sums, "box", "week", group, true);
    assert.equal(box.mean, 10 / 3);
    assert.equal(box.rows, null);
    assert.equal(box.perBin, null);
  });

  test("no trend for one bin, for single points, or for values that don't add up", () => {
    assert.equal(summarizeSelection(bins.slice(0, 1), "bar-count", "week", null, true).trend, null);
    assert.equal(summarizeSelection(bins, "bar-count", "point", null, true).trend, null);
    assert.equal(summarizeSelection(bins, "bar-count", "week", null, false).trend, null);
  });
});
