import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as R from "./Restore.ts";
import type { Model } from "./StoreOps.ts";
import { tabActivities } from "./StoreOps.ts";
import type { ActivityType } from "./StoreTypes";
import type { Env } from "./Uuid";

const testEnv = (): Env => {
  let n = 0;
  return { newUuid: () => `u${++n}`, now: () => "2026-12-18T10:00:00.000Z" };
};

const act = (uuid: string, tabUuid: string, order: string, extra: Partial<ActivityType> = {}): ActivityType =>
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
    tabUuid,
    order,
    ...extra,
  }) as ActivityType;

const model = (tabs: [string, string, string][], activities: ActivityType[], extra: Partial<Model> = {}): Model => ({
  tabs: tabs.map(([uuid, name, order]) => ({ uuid, name, layout: "list" as const, order })),
  activities: Object.fromEntries(activities.map((a) => [a.uuid, a])),
  currentTabUuid: tabs[0]?.[0] ?? null,
  deletedTabs: [],
  deletedActivities: [],
  deletedDataPoints: [],
  deletedTags: [],
  ...extra,
});

const names = (m: Model, tabUuid: string) => tabActivities(m.activities, tabUuid).map((a) => a.name);
const tabNames = (m: Model) => m.tabs.map((t) => t.name);
const point = (date: string) => ({ uuid: date, date, value: 1, tags: [] }) as any;

/** This device: tab T with a, b, c; tab L with x. */
const local = () =>
  model(
    [
      ["T", "Main", "a0"],
      ["L", "Local", "a1"],
    ],
    [
      act("a", "T", "a0"),
      act("b", "T", "a1", { dataPoints: [point("2026-12-01")] }),
      act("c", "T", "a2"),
      act("x", "L", "a0"),
    ],
  );

/** The backup: tab T (renamed) with a, b (more points), d (new); tab N with e (new); c deleted. */
const backup = () =>
  model(
    [
      ["T", "Main (old)", "a0"],
      ["N", "New tab", "a2"],
    ],
    [
      act("a", "T", "a0"),
      act("b", "T", "a1", { dataPoints: [point("2026-11-01"), point("2026-12-01")] }),
      act("d", "T", "a3"),
      act("e", "N", "a0"),
    ],
    { deletedActivities: [{ uuid: "c", deletedAt: "2026-12-10T00:00:00.000Z" }] },
  );

const all = (b: Model) => [...Object.keys(b.activities), "c"];

describe("restoreRows", () => {
  test("marks new, changed, same and deleted activities", () => {
    const rows = R.restoreRows(local(), backup());
    assert.deepEqual(
      rows.map((r) => [r.uuid, r.kind, r.tabName]),
      [
        ["a", "same", "Main (old)"],
        ["b", "changed", "Main (old)"],
        ["d", "new", "Main (old)"],
        ["e", "new", "New tab"],
        ["c", "deleted", "Main (old)"],
      ],
    );
  });

  test("an activity moved to another position counts as changed", () => {
    const b = backup();
    b.activities.a = { ...b.activities.a, order: "a5" };
    assert.equal(R.restoreRows(local(), b)[0].kind, "changed");
  });

  test("a tombstone for an activity this device doesn't have lists nothing", () => {
    const b = backup();
    b.deletedActivities.push({ uuid: "zzz", deletedAt: "2026-12-10T00:00:00.000Z" });
    assert.ok(!R.restoreRows(local(), b).some((r) => r.uuid === "zzz"));
  });
});

describe("applyRestore", () => {
  test("replaces and adds the chosen activities where the backup had them, keeping extras", () => {
    const m = R.applyRestore(local(), backup(), { keepExtra: true, activityUuids: ["b", "d", "e"] }, testEnv());
    assert.deepEqual(tabNames(m), ["Main (old)", "Local", "New tab"]);
    assert.deepEqual(names(m, "T"), ["a", "b", "c", "d"]);
    assert.deepEqual(names(m, "N"), ["e"]);
    assert.deepEqual(names(m, "L"), ["x"]);
    assert.equal(m.activities.b.dataPoints.length, 2);
  });

  test("leaves unchosen activities as they are, and doesn't add unchosen new ones", () => {
    const m = R.applyRestore(local(), backup(), { keepExtra: true, activityUuids: ["d"] }, testEnv());
    assert.equal(m.activities.b.dataPoints.length, 1);
    assert.ok(!("e" in m.activities));
    assert.ok(!m.tabs.some((t) => t.uuid === "N"));
  });

  test("deletes a chosen deleted activity, with a tombstone", () => {
    const m = R.applyRestore(local(), backup(), { keepExtra: true, activityUuids: ["c"] }, testEnv());
    assert.ok(!("c" in m.activities));
    assert.deepEqual(
      m.deletedActivities.map((t) => t.uuid),
      ["c"],
    );
  });

  test("moves a replaced activity to its backup tab", () => {
    const b = backup();
    b.activities.x = act("x", "N", "a1");
    const m = R.applyRestore(local(), b, { keepExtra: true, activityUuids: ["x"] }, testEnv());
    assert.deepEqual(names(m, "N"), ["x"]);
    assert.deepEqual(names(m, "L"), []);
    // Nothing was restored into T, so it keeps its name; L stays, now empty
    assert.deepEqual(tabNames(m), ["Main", "Local", "New tab"]);
  });

  test("a colliding position goes right after the kept activity", () => {
    const b = backup();
    b.activities.d = { ...b.activities.d, order: "a2" }; // c holds a2 here
    const m = R.applyRestore(local(), b, { keepExtra: true, activityUuids: ["d"] }, testEnv());
    assert.deepEqual(names(m, "T"), ["a", "b", "c", "d"]);
    assert.equal(new Set(Object.values(m.activities).map((a) => `${a.tabUuid}:${a.order}`)).size, 5);
  });

  test("without keep-extra, deletes the activities the backup doesn't have and their emptied tabs", () => {
    const env = testEnv();
    const m = R.applyRestore(local(), backup(), { keepExtra: false, activityUuids: all(backup()) }, env);
    assert.deepEqual(tabNames(m), ["Main (old)", "New tab"]);
    assert.ok(!("x" in m.activities));
    assert.deepEqual(
      m.deletedTabs.map((t) => t.uuid),
      ["L"],
    );
    assert.deepEqual(m.deletedActivities.map((t) => t.uuid).sort(), ["c", "x"]);
  });

  test("a full restore gives the backup's tabs and activities", () => {
    const b = backup();
    const m = R.applyRestore(local(), b, { keepExtra: false, activityUuids: all(b) }, testEnv());
    assert.deepEqual(m.tabs, b.tabs);
    assert.deepEqual(m.activities, b.activities);
  });

  test("without keep-extra, a local tab still holding an unchosen activity stays", () => {
    const b = backup();
    b.activities.x = act("x", "N", "a1");
    const m = R.applyRestore(local(), b, { keepExtra: false, activityUuids: [] }, testEnv());
    assert.deepEqual(names(m, "L"), ["x"]);
    assert.ok(m.tabs.some((t) => t.uuid === "L"));
  });

  test("the current tab moves to an existing one if its tab is removed", () => {
    const l = { ...local(), currentTabUuid: "L" };
    const m = R.applyRestore(l, backup(), { keepExtra: false, activityUuids: all(backup()) }, testEnv());
    assert.equal(m.currentTabUuid, "T");
  });
});

describe("restorePlan", () => {
  test("counts and flags locked activities that would be replaced or deleted", () => {
    const l = local();
    l.activities.x = { ...l.activities.x, locked: true };
    const keep = R.restorePlan(l, backup(), { keepExtra: true, activityUuids: all(backup()) });
    assert.deepEqual(keep, { replace: ["b"], add: ["d", "e"], remove: ["c"], touchesLocked: false });
    const drop = R.restorePlan(l, backup(), { keepExtra: false, activityUuids: all(backup()) });
    assert.deepEqual(drop.remove, ["c", "x"]);
    assert.equal(drop.touchesLocked, true);
  });
});

describe("readBackup", () => {
  const identity = (json: any) => json;
  let n = 0;
  const gen = () => `gen${++n}`;
  const file = (extra: object = {}) => ({ version: 41, ...backup(), theme: "dark", ...extra });

  test("reads tabs, activities and settings, sorting points by date", () => {
    const shuffled = backup();
    shuffled.activities.b.dataPoints.reverse();
    const { backup: read, problems } = R.readBackup(file(shuffled), 41, identity, gen);
    assert.deepEqual(problems, []);
    assert.deepEqual(read!.settings, { theme: "dark" });
    assert.deepEqual(
      read!.model.activities.b.dataPoints.map((dp) => dp.date),
      ["2026-11-01", "2026-12-01"],
    );
  });

  test("refuses a file without a version, or from a newer app", () => {
    assert.equal(R.readBackup({}, 41, identity, gen).backup, null);
    assert.match(R.readBackup(file({ version: 42 }), 41, identity, gen).problems[0], /newer version/);
  });

  test("reports unreadable dates and activities without a tab", () => {
    const b = backup();
    b.activities.a.dataPoints = [point("yesterday")];
    b.activities.e = { ...b.activities.e, tabUuid: "gone" };
    const { backup: read, problems } = R.readBackup(file(b), 41, identity, gen);
    assert.equal(read, null);
    assert.equal(problems.length, 2);
  });
});
