import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as F from "./Filter.ts";
import type { DataPoint, PointFilter, Tag, TagGroup, Unit } from "./StoreTypes";

const tag = (name: string): Tag => ({ uuid: name, name, color: 0 });
const point = (extra: Partial<DataPoint> = {}): DataPoint => ({ uuid: "p", date: "2026-12-18", ...extra });
const filter = (extra: Partial<PointFilter> = {}): PointFilter => ({ ...F.emptyPointFilter(), ...extra });

const km: Unit = { type: "single", unit: { type: "distance", unit: "km" } };
const mi: Unit = { type: "single", unit: { type: "distance", unit: "mi" } };
const run: Unit = {
  type: "multiple",
  values: [
    { name: "distance", unit: { type: "distance", unit: "km" } },
    { name: "time", unit: { type: "time", unit: "seconds" } } as any,
  ],
};

/** Two groups: [a | c], and [b] */
const groups: TagGroup[] = [
  { uuid: "g1", tags: [tag("a"), tag("c")] },
  { uuid: "g2", tags: [tag("b")] },
];
const ctx = (unit: Unit) => ({ unit, tagGroups: groups });

describe("matchesPointFilter", () => {
  test("allows tags per group, and none of a group", () => {
    const f = filter({
      tagFilters: [
        { groupUuid: "g1", tags: ["a"] },
        { groupUuid: "g2", tags: [null] },
      ],
    });
    assert.equal(F.matchesPointFilter(point({ tags: ["a"] }), f, ctx(km)), true);
    assert.equal(F.matchesPointFilter(point({ tags: ["a", "b"] }), f, ctx(km)), false);
    assert.equal(F.matchesPointFilter(point(), f, ctx(km)), false);
  });

  test("bounds values, and a point without the value fails a bound", () => {
    const f = filter({ valueConstraints: [{ subUnit: null, min: 5, max: 10 }] });
    assert.equal(F.matchesPointFilter(point({ value: 5 }), f, ctx(km)), true);
    assert.equal(F.matchesPointFilter(point({ value: 11 }), f, ctx(km)), false);
    assert.equal(F.matchesPointFilter(point(), f, ctx(km)), false);
  });

  test("bounds one value of a multi-valued point", () => {
    const f = filter({ valueConstraints: [{ subUnit: "distance", min: 5, max: null }] });
    assert.equal(F.matchesPointFilter(point({ value: { distance: 6, time: 1 } }), f, ctx(run)), true);
    assert.equal(F.matchesPointFilter(point({ value: { distance: 4, time: 100 } }), f, ctx(run)), false);
  });

  test("only with a note", () => {
    const f = filter({ onlyWithNote: true });
    assert.equal(F.matchesPointFilter(point({ note: "x" }), f, ctx(km)), true);
    assert.equal(F.matchesPointFilter(point({ note: "" }), f, ctx(km)), false);
    assert.equal(F.matchesPointFilter(point(), f, ctx(km)), false);
  });
});

describe("bounds count a value as it is shown", () => {
  const grade = (g: string): Unit => ({ type: "single", unit: { type: "climbing_grade", grade: g } as any });
  const uiaa = grade("uiaa");
  const at = (min: number | null, max: number | null) => filter({ valueConstraints: [{ subUnit: null, min, max }] });

  test("a grade stored a hair below the bound shows as it, and matches", () => {
    assert.equal(F.matchesPointFilter(point({ value: 7.999 }), at(8, null), ctx(uiaa)), true);
    assert.equal(F.matchesPointFilter(point({ value: 8.01 }), at(null, 8), ctx(uiaa)), true);
    assert.equal(F.matchesPointFilter(point({ value: 7.999 }), at(8, 8), ctx(uiaa)), true);
  });

  test("a grade shown as the next label stays out", () => {
    // 8.33 is 8+, 7.67 is 8-
    assert.equal(F.matchesPointFilter(point({ value: 8.33 }), at(null, 8), ctx(uiaa)), false);
    assert.equal(F.matchesPointFilter(point({ value: 7.67 }), at(8, null), ctx(uiaa)), false);
  });

  test("plain numbers tolerate float noise, and nothing visible", () => {
    assert.equal(F.matchesPointFilter(point({ value: 7.9999999999 }), at(8, null), ctx(km)), true);
    assert.equal(F.matchesPointFilter(point({ value: 7.999 }), at(8, null), ctx(km)), false);
  });

  test("time rounds to the editor's precision", () => {
    const seconds: Unit = { type: "single", unit: { type: "time", unit: "seconds" } };
    assert.equal(F.matchesPointFilter(point({ value: 59.999 }), at(60, null), ctx(seconds)), true);
  });

  // Snapping keeps order, so counting a value as shown never drops a point that is
  // numerically within a bound typed as a shown value
  const sweep = (unit: Unit, from: number, to: number, step: number) => {
    const sub = (unit as any).unit;
    let last = -Infinity;
    for (let v = from; v <= to; v += step) {
      const shown = F.shownValue(v, sub);
      assert.ok(shown >= last, `${JSON.stringify(sub)}: ${v} shows as ${shown}, below ${last}`);
      last = shown;
    }
  };
  for (const g of ["uiaa", "french", "yds", "font", "v-scale"]) {
    test(`${g} grades snap in order`, () => sweep(grade(g), 0, 20, 0.0037));
  }
  test("times snap in order", () => {
    sweep({ type: "single", unit: { type: "time", unit: "seconds" } }, 0, 7300, 0.37);
    sweep({ type: "single", unit: { type: "time", unit: "hours" } }, 0, 30, 0.00037);
  });
});

describe("extractValue", () => {
  test("gives the value of a matching point, null for others", () => {
    const f = filter({ valueConstraints: [{ subUnit: null, min: 5, max: null }] });
    assert.equal(F.extractValue(point({ value: 7 }), f, null, ctx(km)), 7);
    assert.equal(F.extractValue(point({ value: 3 }), f, null, ctx(km)), null);
  });

  test("counts a valueless point as 1", () => {
    assert.equal(F.extractValue(point(), filter(), null, ctx({ type: "none" })), 1);
  });
});

describe("note search", () => {
  test("normalizes accents, case and whitespace", () => {
    assert.equal(F.normalizeText("  Čeřý   ŽLUŤOUČKÝ\tkůň "), "cery zlutoucky kun");
  });

  test("matches a substring of the note, ignoring accents and case", () => {
    const f = filter({ noteSearch: " RUN " });
    assert.equal(F.matchesPointFilter(point({ note: "Running in the rain" }), f, ctx(km)), true);
    assert.equal(F.matchesPointFilter(point({ note: "walk" }), f, ctx(km)), false);
    assert.equal(F.matchesPointFilter(point(), f, ctx(km)), false);
    const czech = filter({ noteSearch: "skala" });
    assert.equal(F.matchesPointFilter(point({ note: "Nová Skála" }), czech, ctx(km)), true);
  });

  test("an empty or blank search matches every point and is not a filter", () => {
    const f = filter({ noteSearch: "   " });
    assert.equal(F.matchesPointFilter(point(), f, ctx(km)), true);
    assert.equal(F.isPointFilterActive(f), false);
    assert.equal(F.isPointFilterActive(filter({ noteSearch: "x" })), true);
  });

  test("combines with tags", () => {
    const f = filter({ noteSearch: "rain", tagFilters: [{ groupUuid: "g1", tags: ["a"] }] });
    assert.equal(F.matchesPointFilter(point({ note: "rain", tags: ["a"] }), f, ctx(km)), true);
    assert.equal(F.matchesPointFilter(point({ note: "rain", tags: ["c"] }), f, ctx(km)), false);
  });

  test("the label quotes the search, which stands for the note switch too", () => {
    assert.equal(F.describeFilter(filter({ noteSearch: " rain ", onlyWithNote: true }), ctx(km)), '"rain"');
    assert.equal(F.describeFilter(filter({ onlyWithNote: true }), ctx(km)), "with a note");
  });

  test("migration gives every filter an empty search", () => {
    const old = (): any => ({ tagFilters: [], valueConstraints: [], onlyWithNote: false });
    const activity: any = {
      stats: [{ filter: old() }],
      calendars: [{ filter: old() }],
      graphs: [{ filter: { ...old(), noteSearch: "kept" } }],
      dataFilter: old(),
    };
    F.migrateNoteSearch(activity);
    assert.equal(activity.stats[0].filter.noteSearch, "");
    assert.equal(activity.calendars[0].filter.noteSearch, "");
    assert.equal(activity.graphs[0].filter.noteSearch, "kept");
    assert.equal(activity.dataFilter.noteSearch, "");
  });
});

describe("describeFilter", () => {
  test("is empty when nothing is filtered", () => {
    assert.equal(F.describeFilter(filter(), ctx(km)), "");
    assert.equal(F.isPointFilterActive(filter()), false);
  });

  test("lists period, tags, bounds and notes", () => {
    const f = filter({
      tagFilters: [
        { groupUuid: "g2", tags: [null] },
        { groupUuid: "g1", tags: ["c", "a"] },
      ],
      valueConstraints: [{ subUnit: null, min: 5, max: null }],
      onlyWithNote: true,
    });
    assert.equal(F.describeFilter(f, ctx(km), "Last 30 Days"), "Last 30 Days · a|c ∧ ¬b · ≥ 5 km · with a note");
  });

  test("names the sub-unit of a multi-valued activity, and shows a range", () => {
    const f = filter({ valueConstraints: [{ subUnit: "distance", min: 5, max: 10 }] });
    assert.equal(F.describeFilter(f, ctx(run)), "distance 5 km – 10 km");
  });
});

describe("pruneFilter", () => {
  const bounded = filter({ valueConstraints: [{ subUnit: null, min: 5, max: null }] });

  test("keeps bounds when the value keeps its kind and scale", () => {
    assert.equal(F.pruneFilter(bounded, km, km), bounded);
  });

  test("drops bounds when the scale changes", () => {
    assert.deepEqual(F.pruneFilter(bounded, km, mi).valueConstraints, []);
  });

  test("follows a renamed sub-unit and drops a removed one", () => {
    const f = filter({
      valueConstraints: [
        { subUnit: "distance", min: 5, max: null },
        { subUnit: "time", min: 1, max: null },
      ],
    });
    const renamedRun: Unit = { type: "multiple", values: [{ name: "km", unit: { type: "distance", unit: "km" } }] };
    const pruned = F.pruneFilter(f, run, renamedRun, (name) => (name === "distance" ? "km" : undefined));
    assert.deepEqual(pruned.valueConstraints, [{ subUnit: "km", min: 5, max: null }]);
  });

  test("drops bounds when the activity loses its values", () => {
    assert.deepEqual(F.pruneFilter(bounded, km, { type: "none" }, () => undefined).valueConstraints, []);
  });
});

describe("migrateActivityFilters", () => {
  test("moves tag filters, and a stat's period, into filters", () => {
    const tags = [{ name: "a", state: "yes" }];
    const activity: any = {
      stats: [{ label: "S", value: "mean", subUnit: null, period: "last_7_days", tagFilters: tags }],
      calendars: [{ label: "C", value: "mean", subUnit: null, tagFilters: tags }],
      graphs: [{ label: "G", subUnit: null, graphType: "box", binSize: "week", tagFilters: [] }],
    };
    F.migrateActivityFilters(activity);
    assert.deepEqual(activity.stats[0], {
      label: "S",
      value: "mean",
      subUnit: null,
      filter: { tagFilters: tags, valueConstraints: [], onlyWithNote: false, period: "last_7_days" },
    });
    assert.deepEqual(activity.calendars[0].filter, { tagFilters: tags, valueConstraints: [], onlyWithNote: false });
    assert.ok(!("tagFilters" in activity.graphs[0]));
    assert.deepEqual(activity.graphs[0].filter, { tagFilters: [], valueConstraints: [], onlyWithNote: false });
  });
});

describe("listFilterOf", () => {
  test("a place's points over a period, newest first", () => {
    const tagFilters = [{ groupUuid: "g", tags: ["OS"] }];
    const listed = F.listFilterOf(
      { ...F.emptyPointFilter(), tagFilters, onlyWithNote: true },
      { type: "absolute", unit: "day", from: "2026-12-18", to: "2026-12-18" },
    );
    assert.deepEqual(listed, {
      tagFilters,
      valueConstraints: [],
      onlyWithNote: true,
      noteSearch: "",
      period: { type: "absolute", unit: "day", from: "2026-12-18", to: "2026-12-18" },
      sort: { key: "date", subUnit: null, direction: "descending" },
    });
  });
});
