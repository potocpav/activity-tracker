import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as C from "./Coloring.ts";
import * as T from "./Tags.ts";
import * as Ops from "./StoreOps.ts";
import type { ActivityType, NewActivity, SetTagGroup, Tag, TagGroup } from "./StoreTypes";
import type { Env } from "./Uuid";

const tag = (name: string): Tag => ({ uuid: `t-${name}`, name, color: 0 });
/** [OS | RP] */
const style: TagGroup = { uuid: "style", tags: [tag("OS"), tag("RP")] };
const p = (value: number, ...tags: string[]): C.ColorPoint => ({ value, tags });

describe("colorShares", () => {
  test("count: by points, in group order with none last", () => {
    assert.deepEqual(C.colorShares([p(5), p(1, "RP"), p(1, "OS"), p(1, "RP")], style, "count"), [
      { tag: "OS", share: 0.25 },
      { tag: "RP", share: 0.5 },
      { tag: null, share: 0.25 },
    ]);
  });

  test("sum: by values, leaving out tags without points", () => {
    assert.deepEqual(C.colorShares([p(3, "OS"), p(1)], style, "sum"), [
      { tag: "OS", share: 0.75 },
      { tag: null, share: 0.25 },
    ]);
  });

  test("sum: absolute values, and zeros split by count", () => {
    assert.deepEqual(C.colorShares([p(-3, "OS"), p(1, "RP")], style, "sum"), [
      { tag: "OS", share: 0.75 },
      { tag: "RP", share: 0.25 },
    ]);
    assert.deepEqual(C.colorShares([p(0, "OS"), p(0, "RP")], style, "sum"), [
      { tag: "OS", share: 0.5 },
      { tag: "RP", share: 0.5 },
    ]);
  });

  test("max and min: the points reaching the value share it", () => {
    const points = [p(8, "OS"), p(8, "OS"), p(8, "RP"), p(5)];
    assert.deepEqual(C.colorShares(points, style, "max"), [
      { tag: "OS", share: 2 / 3 },
      { tag: "RP", share: 1 / 3 },
    ]);
    assert.deepEqual(C.colorShares(points, style, "min"), [{ tag: null, share: 1 }]);
  });

  test("max: ties as shown", () => {
    const rounded = (v: number) => Math.round(v);
    assert.deepEqual(C.colorShares([p(7.999, "OS"), p(8, "RP")], style, "max", rounded), [
      { tag: "OS", share: 0.5 },
      { tag: "RP", share: 0.5 },
    ]);
    assert.deepEqual(C.colorShares([p(7.999, "OS"), p(8, "RP")], style, "max"), [{ tag: "RP", share: 1 }]);
  });

  test("last: the last point", () => {
    assert.deepEqual(C.colorShares([p(1, "RP"), p(2, "OS")], style, "last"), [{ tag: "OS", share: 1 }]);
  });

  test("no points, no shares", () => {
    assert.deepEqual(C.colorShares([], style, "sum"), []);
  });

  test("how a value splits, by stat value and graph type", () => {
    assert.equal(C.colorHowOfStat("mean"), "sum");
    assert.equal(C.colorHowOfStat("n_points"), "count");
    assert.equal(C.colorHowOfStat("max"), "max");
    assert.equal(C.colorHowOfGraph("bar-count"), "count");
    assert.equal(C.colorHowOfGraph("bar-daily-mean"), "sum");
  });
});

describe("color groups", () => {
  const activity = (): ActivityType =>
    ({
      uuid: "act",
      tagGroups: [style, { uuid: "place", tags: [tag("Kras")] }],
      dataPoints: [],
      stats: [],
      calendars: [{ label: "C", filter: { tagFilters: [] }, colorGroup: "place" }],
      graphs: [{ label: "G", filter: { tagFilters: [] }, colorGroup: "style" }],
      dataFilter: { tagFilters: [] },
    }) as unknown as ActivityType;
  const edit = (a: ActivityType): SetTagGroup[] =>
    a.tagGroups.map((g) => ({
      uuid: g.uuid,
      tags: g.tags.map((t) => ({ oldTagName: t.name, name: t.name, color: t.color })),
    }));
  let n = 0;
  const env: Env = { newUuid: () => `u${++n}`, now: () => "2026-12-20T10:00:00.000Z" };

  test("coloring by a deleted group goes back to none; a changed group keeps it", () => {
    const a = activity();
    const [s, place] = edit(a);
    // Kras moves into the style group, and the place group is gone
    const change = T.applyTagGroups(a, [{ uuid: s.uuid, tags: [...s.tags, ...place.tags] }], env)!;
    assert.equal(change.activity.calendars[0].colorGroup, null);
    assert.equal(change.activity.graphs[0].colorGroup, "style");
  });

  test("a duplicate colors by its own groups", () => {
    const copy = Ops.copyWithNewUuids(activity() as unknown as NewActivity, env);
    const graphGroup = copy.graphs[0].colorGroup;
    assert.notEqual(graphGroup, "style");
    assert.equal(copy.tagGroups.find((g) => g.uuid === graphGroup)?.tags[0].name, "OS");
  });

  test("migration starts every calendar and graph uncolored", () => {
    const old: any = { calendars: [{}], graphs: [{}, { colorGroup: "kept" }] };
    C.migrateColorGroups(old);
    assert.equal(old.calendars[0].colorGroup, null);
    assert.equal(old.graphs[0].colorGroup, null);
    assert.equal(old.graphs[1].colorGroup, "kept");
  });
});
