import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { normalizeLegacyState } from "./Normalize.ts";
import { compareOrder } from "./Order.ts";

const counter = () => {
  let n = 0;
  return () => `new${++n}`;
};

/** State in the nested shape, as versions before 40 store and export it. */
const legacy = () => ({
  theme: "dark",
  currentTabId: 1,
  activities: [
    {
      tabName: "Health",
      activities: [
        {
          uuid: "a1",
          name: "Weight",
          tags: [
            { name: "morning", color: 1 },
            { name: "morning", color: 2 },
          ],
          dataPoints: [
            { uuid: "p1", date: "2026-01-01", value: 80 },
            { date: "2026-01-02", value: 79 },
          ],
        },
        { name: "Sleep", tags: [], dataPoints: [] },
      ],
    },
    {
      uuid: "t2",
      tabName: "Sport",
      activities: [
        // a copy made by duplicating an activity before copies got new uuids
        { uuid: "a3", name: "Run", tags: [], dataPoints: [{ uuid: "p1", date: "2026-01-01" }] },
      ],
    },
  ],
});

describe("normalising legacy state", () => {
  test("lists tabs and activities in their original order", () => {
    const state = normalizeLegacyState(legacy(), counter());
    assert.deepEqual(
      state.tabs.map((t: any) => t.name),
      ["Health", "Sport"],
    );
    assert.ok(compareOrder(state.tabs[0].order, state.tabs[1].order) < 0);
    const health = Object.values(state.activities)
      .filter((a: any) => a.tabUuid === state.tabs[0].uuid)
      .sort((a: any, b: any) => compareOrder(a.order, b.order))
      .map((a: any) => a.name);
    assert.deepEqual(health, ["Weight", "Sleep"]);
  });

  test("keeps existing uuids and fills in missing ones", () => {
    const state = normalizeLegacyState(legacy(), counter());
    assert.equal(state.tabs[1].uuid, "t2");
    assert.ok(state.activities["a1"]);
    assert.equal(state.activities["a1"].dataPoints[0].uuid, "p1");
    assert.ok(state.activities["a1"].dataPoints[1].uuid.startsWith("new"));
    assert.ok(state.tabs[0].uuid.startsWith("new"));
  });

  test("makes repeated uuids unique, keeping the first", () => {
    const state = normalizeLegacyState(legacy(), counter());
    assert.equal(state.activities["a1"].dataPoints[0].uuid, "p1");
    assert.notEqual(state.activities["a3"].dataPoints[0].uuid, "p1");
  });

  test("gives tags uuids and keeps the first tag of a repeated name", () => {
    const state = normalizeLegacyState(legacy(), counter());
    const tags = state.activities["a1"].tags;
    assert.equal(tags.length, 1);
    assert.equal(tags[0].color, 1);
    assert.ok(tags[0].uuid);
  });

  test("maps the current tab, keeps other fields, and starts with no tombstones", () => {
    const state = normalizeLegacyState(legacy(), counter());
    assert.equal(state.currentTabUuid, "t2");
    assert.equal(state.theme, "dark");
    assert.equal(state.currentTabId, undefined);
    assert.deepEqual(
      [state.deletedTabs, state.deletedActivities, state.deletedDataPoints, state.deletedTags],
      [[], [], [], []],
    );
  });

  test("every uuid is unique across tabs, activities, data points and tags", () => {
    const state = normalizeLegacyState(legacy(), counter());
    const all = [
      ...state.tabs.map((t: any) => t.uuid),
      ...Object.values(state.activities).flatMap((a: any) => [
        a.uuid,
        ...a.dataPoints.map((dp: any) => dp.uuid),
        ...a.tags.map((t: any) => t.uuid),
      ]),
    ];
    assert.equal(new Set(all).size, all.length);
  });

  test("creates a tab when there is none", () => {
    const state = normalizeLegacyState({ activities: [], currentTabId: 0 }, counter());
    assert.equal(state.tabs.length, 1);
    assert.equal(state.currentTabUuid, state.tabs[0].uuid);
  });
});
