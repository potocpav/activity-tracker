import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { checkImport, nearestPaletteColor } from "./ImportCheck.ts";
import * as R from "./Restore.ts";
import { lightPalette } from "./Color.ts";
import type { ActivityType } from "./StoreTypes";
import type { Model } from "./StoreOps.ts";

const gen = () => {
  let n = 0;
  return () => `gen${++n}`;
};
const tab = { uuid: "T", name: "Sport", layout: "list" as const, order: "a0" };
const groups = [
  {
    uuid: "g1",
    tags: [
      { uuid: "t1", name: "OS", color: 7 },
      { uuid: "t2", name: "Flash", color: 3 },
    ],
  },
  { uuid: "g2", tags: [{ uuid: "t3", name: "Indoor", color: 17 }] },
];

/** A complete activity, as the app writes one */
const activity = (uuid: string, extra: Record<string, unknown> = {}) => ({
  uuid,
  name: uuid,
  description: "",
  unit: { type: "single", unit: { type: "count" } },
  dataPoints: [],
  tagGroups: groups,
  color: 0,
  stats: [],
  calendars: [],
  graphs: [],
  dataFilter: {
    period: { type: "all" },
    tagFilters: [],
    valueConstraints: [],
    onlyWithNote: false,
    noteSearch: "",
    sort: { key: "date", subUnit: null, direction: "descending" },
  },
  special: null,
  locked: false,
  tabUuid: "T",
  order: "a0",
  ...extra,
});

describe("checkImport", () => {
  test("gives a tab without a known layout a list, silently", () => {
    const { layout, ...old } = tab;
    const checked = checkImport([old, { ...tab, uuid: "U", layout: "carousel" }], { a: activity("a") }, gen());
    assert.deepEqual(
      checked.tabs.map((t) => t.layout),
      ["list", "list"],
    );
    assert.deepEqual(checked.warnings, []);
    assert.equal(layout, "list");
  });

  test("passes a complete activity through untouched, without warnings", () => {
    const raw = activity("a", { dataPoints: [{ uuid: "p", date: "2026-12-01", value: 3, tags: ["OS", "Indoor"] }] });
    const checked = checkImport([tab], { a: raw }, gen());
    assert.deepEqual(checked.warnings, []);
    assert.deepEqual(checked.activities.a, raw);
  });

  test("gives stats, calendars and graphs without a uuid, or with one used twice, a new one", () => {
    const stat = { label: "Max", value: "max", subUnit: null, filter: {} };
    const raw = activity("a", {
      stats: [{ ...stat, uuid: "s1" }, stat, { ...stat, uuid: "s1" }],
      calendars: [{ label: "Days", uuid: "c1" }],
      graphs: [{ label: "Grades" }],
    });
    const checked = checkImport([tab], { a: raw }, gen());
    const a = checked.activities.a;
    assert.deepEqual(
      a.stats.map((s) => s.uuid),
      ["s1", "gen1", "gen2"],
    );
    assert.equal(a.calendars[0].uuid, "c1");
    assert.equal(a.graphs[0].uuid, "gen3");
    assert.equal(a.stats[1].label, "Max");
    assert.deepEqual(checked.warnings, [
      "a: a stat had no uuid; a new one was made.",
      "a: a stat had a uuid used twice; a new one was made.",
      "a: a graph had no uuid; a new one was made.",
    ]);
  });

  test("drops unknown fields, counting repeats", () => {
    const raw = activity("a", {
      emoji: "🧗",
      dataPoints: [
        { uuid: "p1", date: "2026-12-01", notes: "x" },
        { uuid: "p2", date: "2026-12-02", notes: "y" },
      ],
    });
    const checked = checkImport([{ ...tab, icon: "x" }], { a: raw }, gen());
    assert.deepEqual(checked.warnings, [
      "Tabs: a tab had unknown field 'icon' (ignored).",
      "a: 2 points had unknown field 'notes' (ignored).",
      "a: unknown field 'emoji' (ignored).",
    ]);
    assert.ok(!("emoji" in checked.activities.a));
    assert.ok(!("notes" in checked.activities.a.dataPoints[0]));
    assert.ok(!("icon" in checked.tabs[0]));
  });

  test("makes missing and repeated uuids", () => {
    const raw = activity("a", {
      dataPoints: [{ date: "2026-12-01" }, { uuid: "p", date: "2026-12-02" }, { uuid: "p", date: "2026-12-03" }],
      tagGroups: [{ tags: [{ name: "New", color: 1 }] }],
    });
    const checked = checkImport([tab], { a: raw }, gen());
    const a = checked.activities.a;
    assert.deepEqual(
      a.dataPoints.map((p) => p.uuid),
      ["gen3", "p", "gen4"],
    );
    assert.equal(a.tagGroups[0].uuid, "gen1");
    assert.equal(a.tagGroups[0].tags[0].uuid, "gen2");
    assert.equal(checked.warnings.length, 4);
  });

  test("fits tags to the groups, saying what it dropped", () => {
    const raw = activity("a", {
      dataPoints: [
        { uuid: "p1", date: "2026-12-01", tags: ["OS", "Flash", "Indoor"] },
        { uuid: "p2", date: "2026-12-02", tags: ["Redpoint"] },
      ],
    });
    const checked = checkImport([tab], { a: raw }, gen());
    assert.deepEqual(checked.activities.a.dataPoints[0].tags, ["OS", "Indoor"]);
    assert.equal(checked.activities.a.dataPoints[1].tags, undefined);
    assert.deepEqual(checked.warnings, [
      "a: a point had several tags of one group (only one is kept).",
      "a: a point had tag 'Redpoint', which is in none of the activity's tag groups (dropped).",
    ]);
  });

  test("maps hex colors to the nearest palette color", () => {
    assert.equal(nearestPaletteColor(lightPalette[11]), 11);
    assert.equal(nearestPaletteColor("#2E7D32"), 7); // a dark green
    const raw = activity("a", {
      color: "#1976d2",
      tagGroups: [{ uuid: "g", tags: [{ uuid: "t", name: "X", color: 99 }] }],
    });
    const checked = checkImport([tab], { a: raw }, gen());
    assert.equal(checked.activities.a.color, 11);
    assert.equal(checked.activities.a.tagGroups[0].tags[0].color, 0);
    assert.equal(checked.warnings.length, 2);
  });

  test("fills in what an activity may lack, and places it last in its tab", () => {
    const { uuid, name, unit, tabUuid } = activity("b");
    const checked = checkImport([tab], { a: activity("a", { order: "a5" }), b: { uuid, name, unit, tabUuid } }, gen());
    const b = checked.activities.b;
    assert.deepEqual(b.dataPoints, []);
    assert.deepEqual(b.dataFilter.period, { type: "all" });
    assert.ok(b.order > "a5");
    assert.equal(checked.warnings.length, 2);
  });
});

describe("a partial file that merges two activities", () => {
  const act = (uuid: string, points: string[]) =>
    ({
      ...activity(uuid),
      dataPoints: points.map((date) => ({ uuid: `${uuid}-${date}`, date })),
    }) as unknown as ActivityType;
  const local: Model = {
    tabs: [tab],
    activities: {
      a: act("a", ["2026-12-01"]),
      b: act("b", ["2026-12-02"]),
      c: act("c", ["2026-12-03"]),
    },
    currentTabUuid: "T",
    deletedTabs: [],
    deletedActivities: [],
    deletedDataPoints: [],
    deletedTags: [],
  };

  test("replaces the kept one, deletes the merged one, and leaves the rest", () => {
    // As an AI chat would write it: only the merged activity, its tab, and b's deletion
    const file = {
      version: 47,
      tabs: [tab],
      activities: {
        a: {
          ...act("a", ["2026-12-01"]),
          dataPoints: [...act("a", ["2026-12-01"]).dataPoints, ...act("b", ["2026-12-02"]).dataPoints],
        },
      },
      deletedActivities: [{ uuid: "b", deletedAt: "2026-12-20T10:00:00.000Z" }],
    };
    const read = R.readBackup(JSON.parse(JSON.stringify(file)), 47, (json) => json, gen());
    assert.deepEqual(read.problems, []);
    assert.deepEqual(read.warnings, []);
    const rows = R.restoreRows(local, read.backup!.model);
    const options = { keepExtra: true, activityUuids: rows.map((row) => row.uuid) };
    const env = { newUuid: gen(), now: () => "2026-12-20T10:00:00.000Z" };
    const restored = R.applyRestore(local, read.backup!.model, options, env);
    assert.deepEqual(Object.keys(restored.activities).sort(), ["a", "c"]);
    assert.equal(restored.activities.a.dataPoints.length, 2);
    assert.ok(restored.deletedActivities.some((t) => t.uuid === "b"));
  });
});
