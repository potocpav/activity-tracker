import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as B from "./BackupFormat.ts";
import { darkPalette, lightPalette } from "./Color.ts";
import { readBackup } from "./Restore.ts";
import type { ActivityTab, ActivityType } from "./StoreTypes";

const STORE_VERSION = 47;

const tab: ActivityTab = { uuid: "t1", name: "Sport", layout: "list", order: "a0" };
const filter = {
  tagFilters: [{ groupUuid: "g1", tags: ["OS", null] }],
  valueConstraints: [{ subUnit: null, min: 1, max: null }],
  onlyWithNote: false,
  noteSearch: "",
};

/** An activity using every field the app writes */
const climbing: ActivityType = {
  uuid: "a1",
  name: "Climbing",
  description: "Routes",
  unit: { type: "single", unit: { type: "climbing_grade", grade: "french" } },
  dataPoints: [{ uuid: "p1", date: "2026-12-01", value: 6.5, note: "nice", tags: ["OS"] }],
  tagGroups: [{ uuid: "g1", tags: [{ uuid: "tg1", name: "OS", color: 7 }] }],
  color: 3,
  stats: [
    {
      uuid: "s1",
      label: "Max",
      value: "max",
      subUnit: null,
      filter: { ...filter, period: { type: "relative", unit: "month", from: 0, to: 0 } },
    },
  ],
  calendars: [{ uuid: "c1", label: "Days", value: "max", subUnit: null, filter, colorGroup: "g1" }],
  graphs: [
    { uuid: "gr1", label: "Grades", filter, subUnit: null, graphType: "box", binSize: "month", colorGroup: null },
  ],
  dataFilter: {
    ...filter,
    period: { type: "absolute", unit: "day", from: "2026-12-01", to: "2026-12-01" },
    sort: { key: "date", subUnit: null, direction: "descending" },
  },
  special: null,
  locked: false,
  tabUuid: "t1",
  order: "a0",
};
const gym: ActivityType = {
  ...climbing,
  uuid: "a2",
  name: "Gym",
  unit: { type: "multiple", values: [{ name: "Load", unit: { type: "weight", unit: "kg" } }] },
  dataPoints: [{ uuid: "p2", date: "2026-12-02", value: { Load: 60 } }],
};
const tombstone = { uuid: "x", deletedAt: "2026-12-01T10:00:00.000Z" };

/** The persisted store, as `partialize` writes it */
const persisted = {
  bleScaleWorkoutState: null,
  currentTabUuid: "t1",
  tabs: [tab],
  activities: { a1: climbing, a2: gym },
  deletedTabs: [tombstone],
  deletedActivities: [tombstone],
  deletedDataPoints: [tombstone],
  deletedTags: [tombstone],
  theme: "system",
  blackBackground: false,
  weekStart: "monday",
  dayEndHour: 0,
  hideLockedActivities: false,
  forceBiometrics: false,
  exportLockedActivities: false,
  activeHints: [],
  showHints: true,
  experimentalFeatures: false,
};

/** Every path to a value: object keys joined by dots, list items as `[]`, activities' keys as `*` */
const paths = (value: unknown, path = ""): string[] => {
  if (Array.isArray(value)) {
    return [path, ...value.flatMap((item) => paths(item, `${path}[]`))];
  }
  if (typeof value === "object" && value !== null) {
    return [
      ...(path === "" ? [] : [path]),
      ...Object.entries(value).flatMap(([key, item]) =>
        paths(item, path === "activities" ? `${path}.*` : path === "" ? key : `${path}.${key}`),
      ),
    ];
  }
  return [path];
};

const covers = (field: string, path: string) =>
  path === field || path.startsWith(`${field}.`) || path.startsWith(`${field}[`);

describe("format notes", () => {
  const file = B.fullBackupFile(persisted, STORE_VERSION, "4.1.0");
  const written = [...new Set(paths({ ...file, _format: undefined }).filter((p) => p !== "_format"))];

  test("describe every field the app writes", () => {
    const undescribed = written.filter((path) => !Object.keys(B.FIELDS).some((field) => covers(field, path)));
    assert.deepEqual(undescribed, []);
  });

  test("describe no field the app does not write", () => {
    const stale = Object.keys(B.FIELDS).filter((field) => !written.some((path) => covers(field, path)));
    assert.deepEqual(stale, []);
  });

  test("come first, with the version and a link at that release", () => {
    assert.deepEqual(Object.keys(file).slice(0, 2), ["_format", "version"]);
    assert.match(file._format.about, /store format version 47/);
    assert.match(file._format.about, /blob\/v4\.1\.0\/src\/Model\/StoreTypes\.ts/);
  });

  test("name every palette color", () => {
    assert.equal(B.COLOR_NAMES.length, lightPalette.length);
    assert.equal(darkPalette.length, lightPalette.length);
    assert.equal(file._format.colors[7], `7 green (${lightPalette[7]} / ${darkPalette[7]})`);
  });

  test("list the climbing grade numbers of the scales in the file", () => {
    assert.deepEqual(Object.keys(file._format.climbingGrades ?? {}), ["french"]);
    assert.match(B.gradeTable("french"), /6b\+ = 6\.5/);
    assert.match(B.gradeTable("v-scale"), /V5 = 5/);
    assert.equal(B.formatNotes(STORE_VERSION, "4.1.0", [gym]).climbingGrades, undefined);
  });

  test("never reach the restored data", () => {
    const { backup, problems } = readBackup(
      JSON.parse(JSON.stringify(file)),
      STORE_VERSION,
      (json) => json,
      () => "gen",
    );
    assert.deepEqual(problems, []);
    assert.ok(!("_format" in backup!.model));
    assert.ok(!("_format" in backup!.settings));
  });
});

describe("export files", () => {
  test("hold the chosen activities and their tabs, and settings only when asked", () => {
    const other: ActivityTab = { uuid: "t2", name: "Other", layout: "list", order: "a1" };
    const file = B.exportFile([tab, other], [gym], null, STORE_VERSION, "4.1.0");
    assert.deepEqual(file.tabs, [tab]);
    assert.deepEqual(Object.keys(file.activities), ["a2"]);
    assert.ok(!("weekStart" in file));
    assert.ok(!("deletedActivities" in file));
    const withSettings = B.exportFile([tab], [gym], { weekStart: "sunday" }, STORE_VERSION, "4.1.0");
    assert.equal((withSettings as any).weekStart, "sunday");
  });

  test("are named by kind and day", () => {
    assert.equal(B.exportFileName("backup", "2026-12-20"), "activities-backup-2026-12-20.json");
    assert.equal(B.exportFileName("export", "2026-12-20"), "activities-export-2026-12-20.json");
  });
});

describe("exportRows", () => {
  test("lists activities by tab, leaving locked ones out unless asked", () => {
    const later: ActivityTab = { uuid: "t0", name: "First", layout: "list", order: "a" };
    const locked = { ...gym, uuid: "a3", name: "Diary", locked: true, order: "b" };
    const first = { ...climbing, uuid: "a4", tabUuid: "t0" };
    const activities = { a1: climbing, a3: locked, a4: first };
    assert.deepEqual(
      B.exportRows([tab, later], activities, false).map((r) => [r.tabName, r.uuid]),
      [
        ["First", "a4"],
        ["Sport", "a1"],
      ],
    );
    assert.deepEqual(
      B.exportRows([tab, later], activities, true).map((r) => r.uuid),
      ["a4", "a1", "a3"],
    );
  });
});

describe("extractJson", () => {
  test("reads plain JSON, a code block from a chat, or the outermost braces", () => {
    assert.deepEqual(B.extractJson(' {"version": 47} '), { version: 47 });
    assert.deepEqual(
      B.extractJson('Here is the merged file:\n\n```json\n{"version": 47, "tabs": []}\n```\n\nRestore it with…'),
      { version: 47, tabs: [] },
    );
    assert.deepEqual(B.extractJson('Sure! {"version": 47} Done.'), { version: 47 });
  });

  test("gives null for anything else", () => {
    assert.equal(B.extractJson("hello"), null);
    assert.equal(B.extractJson("[1, 2]"), null);
    assert.equal(B.extractJson("{ broken"), null);
  });
});
