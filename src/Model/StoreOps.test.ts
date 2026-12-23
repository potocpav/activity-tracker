import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as Ops from "./StoreOps.ts";
import * as Tags from "./Tags.ts";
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
    tagGroups: [],
    color: 0,
    stats: [],
    calendars: [],
    graphs: [],
    dataFilter: { tagFilters: [] } as any,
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
    model = Ops.createActivity(model, tab, activity(name));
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

/** abcd(), plus a second tab "two" holding x, and an empty third tab "three". */
const threeTabs = () => {
  const { env, model, tab } = abcd();
  let m = Ops.addTab(model, "two", [], env, "two");
  m = Ops.createActivity(m, "two", activity("x"));
  m = Ops.addTab(m, "three", [], env, "three");
  return { env, model: { ...m, currentTabUuid: tab }, tab };
};

const tabNames = (model: Ops.Model) => model.tabs.map((t) => t.name);

describe("creating activities", () => {
  test("appends to the tab and makes it current", () => {
    const { model, tab } = abcd();
    assert.deepEqual(names(model, tab), ["a", "b", "c", "d"]);
    assert.equal(model.currentTabUuid, tab);
    assert.equal(model.activities["a"].tabUuid, tab);
  });

  test("falls back to the first tab when the tab does not exist", () => {
    const { model, tab } = abcd();
    const after = Ops.createActivity(model, "gone", activity("x"));
    assert.equal(after.activities["x"].tabUuid, tab);
  });
});

describe("tabs", () => {
  test("a new tab goes last, empty or holding the given activities in order", () => {
    const { env, model } = abcd();
    let m = Ops.addTab(model, "two", [], env, "two");
    m = Ops.addTab(m, "imported", [activity("p"), activity("q")], env, "imp");
    assert.deepEqual(tabNames(m), ["Activities", "two", "imported"]);
    assert.ok(compareOrder(m.tabs[1].order, m.tabs[2].order) < 0);
    assert.deepEqual(names(m, "two"), []);
    assert.deepEqual(names(m, "imp"), ["p", "q"]);
  });

  test("renaming keeps the uuid and order", () => {
    const { model } = threeTabs();
    const after = Ops.renameTab(model, "two", "Sport");
    assert.deepEqual(after.tabs[1], { ...model.tabs[1], name: "Sport" });
  });

  test("a tab starts as a list, or as given, and its layout changes alone", () => {
    const { env, model } = abcd();
    let m = Ops.addTab(model, "two", [], env, "two");
    m = Ops.addTab(m, "grid", [], env, "grid", "tiles");
    assert.deepEqual(
      m.tabs.map((tab) => tab.layout),
      ["list", "list", "tiles"],
    );
    const after = Ops.setTabLayout(m, "two", "tiles");
    assert.deepEqual(after.tabs[1], { ...m.tabs[1], layout: "tiles" });
    assert.deepEqual(after.tabs[2], m.tabs[2]);
  });

  test("moving a tab changes only its key", () => {
    const { model } = threeTabs();
    const down = Ops.moveTab(model, model.tabs[0].uuid, "three");
    assert.deepEqual(tabNames(down), ["two", "three", "Activities"]);
    assert.equal(down.tabs[0].order, model.tabs[1].order);
    assert.equal(down.tabs[1].order, model.tabs[2].order);
    const up = Ops.moveTab(model, "three", "two");
    assert.deepEqual(tabNames(up), ["Activities", "three", "two"]);
  });

  test("deleting a tab deletes its activities, with tombstones for all", () => {
    const { env, model } = threeTabs();
    const after = Ops.deleteTab(model, "two", env);
    assert.deepEqual(tabNames(after), ["Activities", "three"]);
    assert.equal(after.activities["x"], undefined);
    assert.deepEqual(
      after.deletedTabs.map((t) => t.uuid),
      ["two"],
    );
    assert.deepEqual(
      after.deletedActivities.map((t) => t.uuid),
      ["x"],
    );
    assert.deepEqual(Object.keys(after.activities).sort(), ["a", "b", "c", "d"]);
  });

  test("deleting the current tab selects the next one, or else the previous one", () => {
    const { env, model } = threeTabs();
    assert.equal(Ops.deleteTab({ ...model, currentTabUuid: "two" }, "two", env).currentTabUuid, "three");
    assert.equal(Ops.deleteTab({ ...model, currentTabUuid: "three" }, "three", env).currentTabUuid, "two");
    assert.equal(Ops.deleteTab(model, "two", env).currentTabUuid, model.currentTabUuid);
  });

  test("the last tab cannot be deleted", () => {
    const { env, model, tab } = abcd();
    assert.equal(Ops.deleteTab(model, tab, env), model);
  });
});

describe("deleting activities", () => {
  test("records a tombstone and leaves the tab", () => {
    const { env, model, tab } = abcd();
    const after = Ops.deleteActivity(model, "b", env);
    assert.deepEqual(names(after, tab), ["a", "c", "d"]);
    assert.deepEqual(after.deletedActivities, [{ uuid: "b", deletedAt: "2026-12-16T10:00:00.000Z" }]);
    assert.equal(Ops.deleteActivities(after, ["a", "c", "d"], env).tabs.length, 1);
  });

  test("deletes several at once, ignoring unknown ones", () => {
    const { env, model, tab } = abcd();
    const after = Ops.deleteActivities(model, ["d", "gone", "a"], env);
    assert.deepEqual(names(after, tab), ["b", "c"]);
    assert.deepEqual(
      after.deletedActivities.map((t) => t.uuid),
      ["d", "a"],
    );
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
      tagGroups: [{ uuid: "g", tags: [tag] }],
      dataFilter: { tagFilters: [{ groupUuid: "g", tags: ["gym"] }] } as any,
      dataPoints: [{ uuid: "p", date: "2026-01-01", tags: ["gym"] }],
    }));
    const after = Ops.duplicateActivity(withData, "b", env);
    assert.deepEqual(names(after, tab), ["a", "b", "b", "c", "d"]);
    const copy = Ops.tabActivities(after.activities, tab)[2];
    assert.notEqual(copy.uuid, "b");
    assert.notEqual(copy.dataPoints[0].uuid, "p");
    assert.notEqual(copy.tagGroups[0].tags[0].uuid, "t");
    // The copy's filters follow its own groups
    assert.notEqual(copy.tagGroups[0].uuid, "g");
    assert.equal(copy.dataFilter.tagFilters[0].groupUuid, copy.tagGroups[0].uuid);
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
    const { model, tab } = threeTabs();
    const m = Ops.moveActivitiesToTab(model, ["d", "b"], "two");
    assert.deepEqual(names(m, tab), ["a", "c"]);
    assert.deepEqual(names(m, "two"), ["x", "b", "d"]);
  });

  test("keeps the emptied source tab", () => {
    const { model, tab } = threeTabs();
    const m = Ops.moveActivitiesToTab(model, ["x"], tab);
    assert.equal(m.tabs.length, 3);
    assert.deepEqual(names(m, "two"), []);
    assert.deepEqual(m.deletedTabs, []);
  });

  test("ignores a tab that does not exist", () => {
    const { model } = threeTabs();
    assert.equal(Ops.moveActivitiesToTab(model, ["a"], "gone"), model);
  });
});

describe("tags", () => {
  const current: Tag[] = [
    { uuid: "t1", name: "gym", color: 1 },
    { uuid: "t2", name: "run", color: 2 },
  ];

  test("a renamed tag keeps its uuid; a new one gets one; a dropped one is reported", () => {
    const env = testEnv();
    const result = Tags.resolveTags(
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
    const result = Tags.resolveTags(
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

  test("by uuid removes only the given points", () => {
    const { env, model } = abcd();
    const m = Ops.mapActivity(model, "a", (a) => ({
      ...a,
      dataPoints: [
        { uuid: "p1", date: "2026-01-01" },
        { uuid: "p2", date: "2026-01-02" },
      ],
    }));
    const after = Ops.deleteDataPointsByUuid(m, "a", ["p2"], env);
    assert.deepEqual(
      after.activities["a"].dataPoints.map((dp) => dp.uuid),
      ["p1"],
    );
  });

  test("by uuid never matches a missing uuid", () => {
    const { env, model } = abcd();
    const m = Ops.mapActivity(model, "a", (a) => ({
      ...a,
      dataPoints: [{ date: "2026-01-01" }, { date: "2026-01-02" }, { uuid: "", date: "2026-01-03" }] as any,
    }));
    assert.equal(Ops.deleteDataPointsByUuid(m, "a", [undefined as any], env), m);
    assert.equal(Ops.deleteDataPointsByUuid(m, "a", [""], env), m);
    assert.equal(Ops.deleteDataPointsByUuid(m, "a", ["p1"], env), m);
  });

  test("leaves the model unchanged when nothing matches", () => {
    const { env, model } = abcd();
    assert.equal(
      Ops.deleteDataPoints(model, "a", () => true, env),
      model,
    );
  });
});
