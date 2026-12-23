import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as M from "./MultiEdit.ts";
import type { DataPoint, TagGroup, Unit } from "./StoreTypes";

const single: Unit = { type: "single", unit: { type: "count" } };
const multiple: Unit = {
  type: "multiple",
  values: [
    { name: "Load", unit: { type: "weight", unit: "kg" } },
    { name: "Reps", unit: { type: "count" } },
  ],
};
const groups: TagGroup[] = [
  {
    uuid: "style",
    tags: [
      { uuid: "1", name: "OS", color: 0 },
      { uuid: "2", name: "RP", color: 1 },
    ],
  },
  { uuid: "place", tags: [{ uuid: "3", name: "Indoor", color: 2 }] },
];
const p = (uuid: string, date: string, extra: Partial<DataPoint> = {}): DataPoint => ({ uuid, date, ...extra });

describe("editDataPoints", () => {
  const points = [
    p("a", "2026-12-01", { value: 3, note: "x", tags: ["OS", "Indoor"] }),
    p("b", "2026-12-02", { value: 5 }),
  ];

  test("changes nothing without edits", () => {
    assert.deepEqual(M.editDataPoints(points, {}, single, groups), points);
  });

  test("sets the date, the note or the value on every point", () => {
    assert.deepEqual(
      M.editDataPoints(points, { date: "2026-12-10" }, single, groups).map((x) => x.date),
      ["2026-12-10", "2026-12-10"],
    );
    assert.deepEqual(
      M.editDataPoints(points, { note: "done" }, single, groups).map((x) => x.note),
      ["done", "done"],
    );
    assert.deepEqual(
      M.editDataPoints(points, { values: { "": 7 } }, single, groups).map((x) => x.value),
      [7, 7],
    );
  });

  test("an empty note or value removes it", () => {
    const edited = M.editDataPoints(points, { note: "", values: { "": null } }, single, groups);
    assert.ok(edited.every((x) => !("note" in x) && !("value" in x)));
  });

  test("changes one value of several, keeping the others", () => {
    const sets = [p("a", "2026-12-01", { value: { Load: 20, Reps: 5 } }), p("b", "2026-12-01", { value: { Reps: 8 } })];
    assert.deepEqual(
      M.editDataPoints(sets, { values: { Load: 25 } }, multiple, groups).map((x) => x.value),
      [
        { Load: 25, Reps: 5 },
        { Load: 25, Reps: 8 },
      ],
    );
    assert.deepEqual(
      M.editDataPoints(sets, { values: { Reps: null } }, multiple, groups).map((x) => x.value),
      [{ Load: 20 }, undefined],
    );
  });

  test("sets or clears one group's tag, keeping the other groups' tags", () => {
    assert.deepEqual(
      M.editDataPoints(points, { tags: { style: "RP" } }, single, groups).map((x) => x.tags),
      [["RP", "Indoor"], ["RP"]],
    );
    assert.deepEqual(
      M.editDataPoints(points, { tags: { style: null } }, single, groups).map((x) => x.tags),
      [["Indoor"], undefined],
    );
  });

  test("keeps uuids", () => {
    assert.deepEqual(
      M.editDataPoints(points, { date: "2027-01-01", note: "n" }, single, groups).map((x) => x.uuid),
      ["a", "b"],
    );
  });
});

describe("sharedValue", () => {
  test("is the value all share, or undefined", () => {
    assert.deepEqual(M.sharedValue([3, 3]), { value: 3 });
    assert.deepEqual(M.sharedValue([undefined, undefined]), { value: undefined });
    assert.equal(M.sharedValue([3, 4]), undefined);
  });
});

describe("replaceDataPoints", () => {
  const list = [p("a", "2026-12-01"), p("b", "2026-12-02"), p("c", "2026-12-02"), p("d", "2026-12-05")];

  test("keeps the place of points that keep their date", () => {
    const result = M.replaceDataPoints(list, [p("b", "2026-12-02", { note: "n" })]);
    assert.deepEqual(
      result.map((x) => x.uuid),
      ["a", "b", "c", "d"],
    );
    assert.equal(result[1].note, "n");
  });

  test("moves points to the end of their new day, in order", () => {
    const result = M.replaceDataPoints(list, [p("a", "2026-12-02"), p("d", "2026-12-02")]);
    assert.deepEqual(
      result.map((x) => x.uuid),
      ["b", "c", "a", "d"],
    );
    const later = M.replaceDataPoints(list, [p("a", "2026-12-09"), p("b", "2026-12-03")]);
    assert.deepEqual(
      later.map((x) => x.uuid),
      ["c", "b", "d", "a"],
    );
  });
});
