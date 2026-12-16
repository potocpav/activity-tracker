import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as Ops from "./StoreOps.ts";
import { compareOrder, keyBetween, keysBetween } from "./Order.ts";
import type { NewActivity, Tag } from "./StoreTypes";
import type { Env } from "./Uuid";

/** Predictable uuids ("u1", "u2", ...) and a fixed clock. */
const testEnv = (): Env => {
  let n = 0;
  return { newUuid: () => `u${++n}`, now: () => "2026-12-16T10:00:00.000Z" };
};

const activity = (uuid: string, extra: Partial<NewActivity> = {}): NewActivity =>
  ({
    uuid,
    name: uuid,
    description: "",
    unit: { type: "none" },
    dataPoints: [],
    tags: [],
    color: 0,
    stats: [],
    calendars: [],
    graphs: [],
    dataFilter: {} as any,
    special: null,
    locked: false,
    ...extra,
  }) as NewActivity;

/** The names of a tab's activities, in order. */
const names = (model: Ops.Model, tabUuid: string) => Ops.tabActivities(model.activities, tabUuid).map((a) => a.name);

/** A model with one tab holding activities a, b, c, d. */
const abcd = () => {
  const env = testEnv();
  let model = Ops.emptyModel(env);
  const tab = model.tabs[0].uuid;
  for (const name of ["a", "b", "c", "d"]) {
    model = Ops.createActivity(model, { type: "tab", tabUuid: tab }, activity(name), env);
  }
  return { env, model, tab };
};

describe("order keys", () => {
  test("a key between two sorts between them", () => {
    const [a, b] = keysBetween(null, null, 2);
    const mid = keyBetween(a, b);
    assert.ok(compareOrder(a, mid) < 0 && compareOrder(mid, b) < 0);
  });

  test("many keys come out ascending and distinct", () => {
    const keys = keysBetween(null, null, 50);
    assert.deepEqual([...keys].sort(compareOrder), keys);
    assert.equal(new Set(keys).size, 50);
  });

  test("repeatedly inserting at the same spot keeps keys ordered", () => {
    let low = keyBetween(null, null);
    const high = keyBetween(low, null);
    for (let i = 0; i < 100; i++) {
      const next = keyBetween(low, high);
      assert.ok(compareOrder(low, next) < 0 && compareOrder(next, high) < 0);
      low = next;
    }
  });
});

describe("creating activities", () => {
  test("appends to the tab and makes it current", () => {
    const { model, tab } = abcd();
    assert.deepEqual(names(model, tab), ["a", "b", "c", "d"]);
    assert.equal(model.currentTabUuid, tab);
    assert.equal(model.activities["a"].tabUuid, tab);
  });

  test("creates a new first or last tab", () => {
    const { env, model, tab } = abcd();
    const first = Ops.createActivity(model, { type: "newTab", position: "first" }, activity("x"), env);
    assert.equal(first.tabs.length, 2);
    assert.equal(first.tabs[1].uuid, tab);
    assert.ok(compareOrder(first.tabs[0].order, first.tabs[1].order) < 0);
    assert.deepEqual(names(first, first.tabs[0].uuid), ["x"]);
    assert.equal(first.currentTabUuid, first.tabs[0].uuid);

    const last = Ops.createActivity(model, { type: "newTab", position: "last" }, activity("y"), env);
    assert.equal(last.tabs[0].uuid, tab);
    assert.ok(compareOrder(last.tabs[0].order, last.tabs[1].order) < 0);
    assert.deepEqual(names(last, last.tabs[1].uuid), ["y"]);
  });
});

describe("deleting activities", () => {
  test("records a tombstone", () => {
    const { env, model, tab } = abcd();
    const after = Ops.deleteActivity(model, "b", env);
    assert.deepEqual(names(after, tab), ["a", "c", "d"]);
    assert.deepEqual(after.deletedActivities, [{ uuid: "b", deletedAt: "2026-12-16T10:00:00.000Z" }]);
  });

  test("removes an emptied tab at the edge, with a tombstone, and moves the current tab", () => {
    const { env, model, tab } = abcd();
    let m = Ops.createActivity(model, { type: "newTab", position: "last" }, activity("x"), env);
    const lastTab = m.tabs[1].uuid;
    assert.equal(m.currentTabUuid, lastTab);
    m = Ops.deleteActivity(m, "x", env);
    assert.deepEqual(
      m.tabs.map((t) => t.uuid),
      [tab],
    );
    assert.deepEqual(
      m.deletedTabs.map((t) => t.uuid),
      [lastTab],
    );
    assert.equal(m.currentTabUuid, tab);
  });

  test("keeps an emptied tab in the middle", () => {
    const { env, model } = abcd();
    let m = Ops.createActivity(model, { type: "newTab", position: "last" }, activity("x"), env);
    m = Ops.createActivity(m, { type: "newTab", position: "last" }, activity("y"), env);
    const middle = m.tabs[1].uuid;
    m = Ops.deleteActivity(m, "x", env);
    assert.equal(m.tabs.length, 3);
    assert.equal(m.tabs[1].uuid, middle);
    assert.deepEqual(m.deletedTabs, []);
  });

  test("keeps the last remaining tab even when empty", () => {
    const env = testEnv();
    let m = Ops.emptyModel(env);
    m = Ops.createActivity(m, { type: "tab", tabUuid: m.tabs[0].uuid }, activity("a"), env);
    m = Ops.deleteActivity(m, "a", env);
    assert.equal(m.tabs.length, 1);
  });

  test("deleting twice keeps one tombstone", () => {
    const { env, model } = abcd();
    const once = Ops.deleteDataPoints(
      Ops.mapActivity(model, "a", (a) => ({ ...a, dataPoints: [{ uuid: "p", date: "2026-01-01" }] })),
      "a",
      () => false,
      env,
    );
    const restored = Ops.mapActivity(once, "a", (a) => ({ ...a, dataPoints: [{ uuid: "p", date: "2026-01-01" }] }));
    const twice = Ops.deleteDataPoints(restored, "a", () => false, env);
    assert.equal(twice.deletedDataPoints.length, 1);
  });
});

describe("duplicating activities", () => {
  test("inserts the copy right after the original, with new uuids", () => {
    const { env, model, tab } = abcd();
    const tag: Tag = { uuid: "t", name: "gym", color: 1 };
    const withData = Ops.mapActivity(model, "b", (a) => ({
      ...a,
      tags: [tag],
      dataPoints: [{ uuid: "p", date: "2026-01-01", tags: ["gym"] }],
    }));
    const after = Ops.duplicateActivity(withData, "b", env);
    assert.deepEqual(names(after, tab), ["a", "b", "b", "c", "d"]);
    const copy = Ops.tabActivities(after.activities, tab)[2];
    assert.notEqual(copy.uuid, "b");
    assert.notEqual(copy.dataPoints[0].uuid, "p");
    assert.notEqual(copy.tags[0].uuid, "t");
    assert.deepEqual(copy.dataPoints[0].tags, ["gym"]);
    assert.equal(after.activities["b"].dataPoints[0].uuid, "p");
  });
});

describe("reordering", () => {
  test("moving down places the activity after the target", () => {
    const { model, tab } = abcd();
    const after = Ops.moveActivity(model, "a", "c");
    assert.deepEqual(names(after, tab), ["b", "c", "a", "d"]);
  });

  test("moving up places the activity before the target", () => {
    const { model, tab } = abcd();
    const after = Ops.moveActivity(model, "d", "b");
    assert.deepEqual(names(after, tab), ["a", "d", "b", "c"]);
  });

  test("moving to either end works", () => {
    const { model, tab } = abcd();
    assert.deepEqual(names(Ops.moveActivity(model, "a", "d"), tab), ["b", "c", "d", "a"]);
    assert.deepEqual(names(Ops.moveActivity(model, "d", "a"), tab), ["d", "a", "b", "c"]);
  });

  test("changes only the moved activity's key", () => {
    const { model } = abcd();
    const after = Ops.moveActivity(model, "a", "c");
    for (const uuid of ["b", "c", "d"]) {
      assert.equal(after.activities[uuid].order, model.activities[uuid].order);
    }
    assert.notEqual(after.activities["a"].order, model.activities["a"].order);
  });
});

describe("moving activities between tabs", () => {
  test("appends them to the target, keeping their relative order", () => {
    const { env, model, tab } = abcd();
    let m = Ops.createActivity(model, { type: "newTab", position: "last" }, activity("x"), env);
    const other = m.tabs[1].uuid;
    m = Ops.moveActivitiesToTab(m, ["d", "b"], { type: "tab", tabUuid: other }, env);
    assert.deepEqual(names(m, tab), ["a", "c"]);
    assert.deepEqual(names(m, other), ["x", "b", "d"]);
  });

  test("removes the source tab when emptied at the edge, with a tombstone", () => {
    const env = testEnv();
    let m = Ops.emptyModel(env);
    const first = m.tabs[0].uuid;
    m = Ops.createActivity(m, { type: "tab", tabUuid: first }, activity("a"), env);
    m = Ops.createActivity(m, { type: "newTab", position: "last" }, activity("b"), env);
    const second = m.tabs[1].uuid;
    m = Ops.moveActivitiesToTab(m, ["b"], { type: "tab", tabUuid: first }, env);
    assert.deepEqual(
      m.tabs.map((t) => t.uuid),
      [first],
    );
    assert.deepEqual(
      m.deletedTabs.map((t) => t.uuid),
      [second],
    );
    assert.deepEqual(names(m, first), ["a", "b"]);
  });

  test("into a new first tab, keeping the emptied source now between two tabs", () => {
    const env = testEnv();
    let m = Ops.emptyModel(env);
    const first = m.tabs[0].uuid;
    m = Ops.createActivity(m, { type: "tab", tabUuid: first }, activity("a"), env);
    m = Ops.createActivity(m, { type: "newTab", position: "last" }, activity("b"), env);
    m = Ops.moveActivitiesToTab(m, ["a"], { type: "newTab", position: "first" }, env);
    assert.equal(m.tabs.length, 3);
    assert.equal(m.tabs[1].uuid, first);
    assert.deepEqual(names(m, m.tabs[0].uuid), ["a"]);
    assert.deepEqual(names(m, first), []);
  });
});

describe("tags", () => {
  const current: Tag[] = [
    { uuid: "t1", name: "gym", color: 1 },
    { uuid: "t2", name: "run", color: 2 },
  ];

  test("a renamed tag keeps its uuid; a new one gets one; a dropped one is reported", () => {
    const env = testEnv();
    const result = Ops.resolveTags(
      current,
      [
        { oldTagName: "gym", name: "weights", color: 1 },
        { oldTagName: null, name: "swim", color: 3 },
      ],
      env,
    );
    assert.ok(result !== null);
    assert.deepEqual(result.tags, [
      { uuid: "t1", name: "weights", color: 1 },
      { uuid: "u1", name: "swim", color: 3 },
    ]);
    assert.deepEqual(result.removedUuids, ["t2"]);
  });

  test("rejects repeated names", () => {
    const result = Ops.resolveTags(
      current,
      [
        { oldTagName: "gym", name: "x", color: 1 },
        { oldTagName: "run", name: "x", color: 2 },
      ],
      testEnv(),
    );
    assert.equal(result, null);
  });
});

describe("deleting data points", () => {
  test("records tombstones for the removed points only", () => {
    const { env, model } = abcd();
    const m = Ops.mapActivity(model, "a", (a) => ({
      ...a,
      dataPoints: [
        { uuid: "p1", date: "2026-01-01" },
        { uuid: "p2", date: "2026-01-02" },
        { uuid: "p3", date: "2026-01-03" },
      ],
    }));
    const after = Ops.deleteDataPoints(m, "a", (dp) => dp.uuid !== "p2", env);
    assert.deepEqual(
      after.activities["a"].dataPoints.map((dp) => dp.uuid),
      ["p1", "p3"],
    );
    assert.deepEqual(
      after.deletedDataPoints.map((t) => t.uuid),
      ["p2"],
    );
  });

  test("leaves the model unchanged when nothing matches", () => {
    const { env, model } = abcd();
    assert.equal(
      Ops.deleteDataPoints(model, "a", () => true, env),
      model,
    );
  });
});
