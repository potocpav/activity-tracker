import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as T from "./Tags.ts";
import type { ActivityType, DataPoint, SetTagGroup, Tag, TagGroup } from "./StoreTypes";
import type { Env } from "./Uuid";

const testEnv = (): Env => {
  let n = 0;
  return { newUuid: () => `u${++n}`, now: () => "2026-12-18T10:00:00.000Z" };
};

const tag = (name: string): Tag => ({ uuid: `t-${name}`, name, color: 0 });
const group = (uuid: string, ...names: string[]): TagGroup => ({ uuid, tags: names.map(tag) });
const point = (uuid: string, tags?: string[]): DataPoint => ({ uuid, date: "2026-12-18", ...(tags ? { tags } : {}) });

/** [OS | Flash | RP], [Attempt], [Indoor | Kras] */
const climbing = [group("style", "OS", "Flash", "RP"), group("attempt", "Attempt"), group("place", "Indoor", "Kras")];

describe("fitTagsToGroups", () => {
  test("keeps the leftmost tag of each group, in group order", () => {
    assert.deepEqual(T.fitTagsToGroups(["Kras", "RP", "OS", "Attempt"], climbing), ["OS", "Attempt", "Kras"]);
  });

  test("drops names in no group", () => {
    assert.deepEqual(T.fitTagsToGroups(["gone", "Flash"], climbing), ["Flash"]);
  });

  test("a point left without tags has no tags property", () => {
    assert.deepEqual(T.fitPointTags(point("p", ["gone"]), climbing), point("p"));
    const untouched = point("q", ["OS"]);
    assert.equal(T.fitPointTags(untouched, climbing), untouched);
  });
});

describe("findTagConflicts", () => {
  test("counts each combination of one group's tags on a point", () => {
    const points = [
      point("1", ["OS", "RP"]),
      point("2", ["RP", "OS"]),
      point("3", ["OS", "Flash", "RP"]),
      point("4", ["OS"]),
    ];
    assert.deepEqual(T.findTagConflicts(points, climbing), [
      { groupUuid: "style", tags: ["OS", "RP"], count: 2 },
      { groupUuid: "style", tags: ["OS", "Flash", "RP"], count: 1 },
    ]);
  });
});

describe("matchesTagFilters", () => {
  const matches = (tags: string[] | undefined, filters: any[]) =>
    T.matchesTagFilters(point("p", tags), filters, climbing);

  test("allows any of the listed tags", () => {
    const filters = [{ groupUuid: "style", tags: ["OS", "Flash"] }];
    assert.equal(matches(["Flash"], filters), true);
    assert.equal(matches(["RP"], filters), false);
    assert.equal(matches(undefined, filters), false);
  });

  test("null allows no tag of the group, alone or with tags", () => {
    assert.equal(matches(["Kras"], [{ groupUuid: "style", tags: [null] }]), true);
    assert.equal(matches(["OS"], [{ groupUuid: "style", tags: [null] }]), false);
    assert.equal(matches(["OS"], [{ groupUuid: "style", tags: ["OS", null] }]), true);
    assert.equal(matches([], [{ groupUuid: "style", tags: ["OS", null] }]), true);
  });

  test("every group's filter must allow the point; a missing group allows anything", () => {
    const filters = [
      { groupUuid: "style", tags: ["OS"] },
      { groupUuid: "place", tags: ["Kras"] },
      { groupUuid: "gone", tags: ["x"] },
    ];
    assert.equal(matches(["OS", "Kras"], filters), true);
    assert.equal(matches(["OS", "Indoor"], filters), false);
  });
});

describe("describeTagFilters", () => {
  test("joins allowed tags in group order, and writes none as ¬", () => {
    const filters = [
      { groupUuid: "place", tags: [null] },
      { groupUuid: "attempt", tags: [null] },
      { groupUuid: "style", tags: ["RP", null, "OS"] },
    ];
    assert.deepEqual(T.describeTagFilters(filters, climbing), ["OS|RP|none", "¬Attempt", "¬(Indoor|Kras)"]);
  });
});

describe("toggles", () => {
  test("single: selecting a tag replaces the group's other, and tapping it again clears it", () => {
    const style = climbing[0];
    assert.deepEqual(T.toggleSingle(["OS", "Kras"], style, "RP"), ["Kras", "RP"]);
    assert.deepEqual(T.toggleSingle(["OS", "Kras"], style, "OS"), ["Kras"]);
  });

  test("multi: tags toggle, and an emptied group leaves the filter", () => {
    let filters = T.toggleMulti([], "style", "OS");
    filters = T.toggleMulti(filters, "style", "RP");
    assert.deepEqual(filters, [{ groupUuid: "style", tags: ["OS", "RP"] }]);
    filters = T.toggleMulti(filters, "style", "OS");
    filters = T.toggleMulti(filters, "style", "RP");
    assert.deepEqual(filters, []);
  });

  test("multi: none excludes the tags, both ways", () => {
    let filters = T.toggleMulti([], "style", "OS");
    filters = T.toggleMulti(filters, "style", null);
    assert.deepEqual(filters, [{ groupUuid: "style", tags: [null] }]);
    filters = T.toggleMulti(filters, "style", "RP");
    assert.deepEqual(filters, [{ groupUuid: "style", tags: ["RP"] }]);
    filters = T.toggleMulti(filters, "style", null);
    filters = T.toggleMulti(filters, "style", null);
    assert.deepEqual(filters, []);
  });

  test("required tags are the groups pinned to one tag", () => {
    const filters = [
      { groupUuid: "style", tags: ["OS"] },
      { groupUuid: "place", tags: ["Kras", "Indoor"] },
      { groupUuid: "attempt", tags: [null] },
    ];
    assert.deepEqual(T.requiredTags(filters), ["OS"]);
  });
});

/** An activity with tags OS, RP, Kras in groups of their own, as right after migration */
const activity = (): ActivityType =>
  ({
    uuid: "act",
    tagGroups: [group("g-os", "OS"), group("g-rp", "RP"), group("g-kras", "Kras")],
    dataPoints: [point("1", ["OS", "RP"]), point("2", ["RP", "Kras"]), point("3")],
    stats: [{ label: "Sends", filter: { tagFilters: [{ groupUuid: "g-os", tags: ["OS"] }] } }],
    calendars: [{ label: "Kras", filter: { tagFilters: [{ groupUuid: "g-kras", tags: ["Kras"] }] } }],
    graphs: [],
    dataFilter: { tagFilters: [{ groupUuid: "g-rp", tags: [null] }] },
  }) as unknown as ActivityType;

/** The editor's view of an activity's groups */
const edit = (a: ActivityType): SetTagGroup[] =>
  a.tagGroups.map((g) => ({
    uuid: g.uuid,
    tags: g.tags.map((t) => ({ oldTagName: t.name, name: t.name, color: t.color })),
  }));

describe("applyTagGroups", () => {
  test("merging groups reports conflicts, keeps the leftmost tag, and clears filters on changed groups", () => {
    const a = activity();
    const [os, rp, kras] = edit(a);
    const merged = [{ uuid: os.uuid, tags: [...os.tags, ...rp.tags] }, kras];
    const change = T.applyTagGroups(a, merged, testEnv())!;
    assert.deepEqual(change.conflicts, [{ groupUuid: "g-os", tags: ["OS", "RP"], count: 1 }]);
    assert.deepEqual(
      change.activity.dataPoints.map((dp) => dp.tags),
      [["OS"], ["RP", "Kras"], undefined],
    );
    // The OS group gained RP, and the RP group is gone: both filters lose their conditions
    assert.deepEqual(change.clearedFilters, ['Stat "Sends"', "Data list"]);
    assert.deepEqual(change.activity.stats[0].filter.tagFilters, []);
    assert.deepEqual(change.activity.dataFilter.tagFilters, []);
    assert.deepEqual(change.activity.calendars[0].filter.tagFilters, [{ groupUuid: "g-kras", tags: ["Kras"] }]);
  });

  test("renaming a tag renames it on points and in filters", () => {
    const a = activity();
    const groups = edit(a);
    groups[0].tags[0].name = "Onsight";
    const change = T.applyTagGroups(a, groups, testEnv())!;
    assert.deepEqual(change.activity.dataPoints[0].tags, ["Onsight", "RP"]);
    assert.deepEqual(change.activity.stats[0].filter.tagFilters, [{ groupUuid: "g-os", tags: ["Onsight"] }]);
    assert.deepEqual(change.clearedFilters, []);
    assert.equal(change.activity.tagGroups[0].tags[0].uuid, "t-OS");
  });

  test("deleting a tag removes it from points and filters, with a tombstone", () => {
    const a = activity();
    const groups = edit(a).filter((g) => g.uuid !== "g-kras");
    const change = T.applyTagGroups(a, groups, testEnv())!;
    assert.deepEqual(change.activity.dataPoints[1].tags, ["RP"]);
    assert.deepEqual(change.activity.calendars[0].filter.tagFilters, []);
    assert.deepEqual(change.removedTagUuids, ["t-Kras"]);
  });

  test("adding a new tag to a group keeps that group's filters", () => {
    const a = activity();
    const groups = edit(a);
    groups[0].tags.push({ oldTagName: null, name: "Flash", color: 1 });
    const change = T.applyTagGroups(a, groups, testEnv())!;
    assert.deepEqual(change.clearedFilters, []);
    assert.deepEqual(
      change.activity.tagGroups[0].tags.map((t) => t.name),
      ["OS", "Flash"],
    );
  });

  test("a new group gets a uuid, and duplicate names are refused", () => {
    const a = activity();
    const groups = [...edit(a), { uuid: null, tags: [{ oldTagName: null, name: "Attempt", color: 0 }] }];
    assert.equal(T.applyTagGroups(a, groups, testEnv())!.activity.tagGroups[3].uuid, "u2");
    const dup = [...edit(a), { uuid: null, tags: [{ oldTagName: null, name: "OS", color: 0 }] }];
    assert.equal(T.applyTagGroups(a, dup, testEnv()), null);
  });

  test("the conflict filter finds a conflict's points among the saved groups", () => {
    const a = activity();
    assert.deepEqual(T.conflictFilter(["OS", "RP"], a.tagGroups), [
      { groupUuid: "g-os", tags: ["OS"] },
      { groupUuid: "g-rp", tags: ["RP"] },
    ]);
  });
});

describe("migrateTagGroups", () => {
  test("puts each tag in a group of its own, and converts filters exactly", () => {
    let n = 0;
    const legacy: any = {
      tags: [tag("OS"), tag("Kras")],
      dataPoints: [point("1", ["OS", "gone"])],
      stats: [{ filter: { tagFilters: [{ name: "OS", state: "yes" }] } }],
      calendars: [{ filter: { tagFilters: [{ name: "Kras", state: "no" }] } }],
      graphs: [{ filter: { tagFilters: [{ name: "gone", state: "yes" }] } }],
      dataFilter: { tagFilters: [] },
    };
    T.migrateTagGroups(legacy, () => `g${++n}`);
    assert.ok(!("tags" in legacy));
    assert.deepEqual(legacy.tagGroups, [group("g1", "OS"), group("g2", "Kras")]);
    assert.deepEqual(legacy.stats[0].filter.tagFilters, [{ groupUuid: "g1", tags: ["OS"] }]);
    assert.deepEqual(legacy.calendars[0].filter.tagFilters, [{ groupUuid: "g2", tags: [null] }]);
    assert.deepEqual(legacy.graphs[0].filter.tagFilters, []);
    assert.deepEqual(legacy.dataPoints[0].tags, ["OS"]);
  });
});

describe("nextTagInGroup", () => {
  const hands: TagGroup = {
    uuid: "g",
    tags: [
      { name: "Left", color: 0 },
      { name: "Right", color: 1 },
      { name: "Both", color: 2 },
    ] as Tag[],
  };
  test("moves on to the next tag, and from the last back to the first", () => {
    assert.deepEqual(T.nextTagInGroup(["Left", "Crimp"], hands), ["Right", "Crimp"]);
    assert.deepEqual(T.nextTagInGroup(["Right"], hands), ["Both"]);
    assert.deepEqual(T.nextTagInGroup(["Both"], hands), ["Left"]);
  });
  test("leaves the tags alone when none of the group's is selected", () => {
    assert.deepEqual(T.nextTagInGroup(["Crimp"], hands), ["Crimp"]);
    assert.deepEqual(T.nextTagInGroup([], hands), []);
  });
});
