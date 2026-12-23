import { test, describe } from "node:test";
import assert from "node:assert/strict";

import {
  MAX_DRAFTS_PER_ACTIVITY,
  activityDrafts,
  describeDraft,
  draftKey,
  draftTarget,
  pruneDrafts,
  putDraft,
  removeDraft,
  reopenInputData,
  sameInput,
  type DraftInput,
  type Drafts,
  type EditDraft,
} from "./EditDraft.ts";

const dp = (uuid: string) => ({ uuid, date: "2026-01-01" });

describe("draftKey", () => {
  test("does not depend on the order of the edited data points", () => {
    assert.equal(
      draftKey("a", { type: "edit", uuids: ["1", "2"] }),
      draftKey("a", { type: "edit", uuids: ["2", "1"] }),
    );
  });

  test("tells targets apart", () => {
    const keys = [
      draftKey("a", { type: "new", dataPoint: { date: "2026-01-01" } }),
      draftKey("b", { type: "new", dataPoint: { date: "2026-01-01" } }),
      draftKey("a", { type: "edit", uuids: ["1"] }),
      draftKey("a", { type: "edit", uuids: ["1", "2"] }),
      draftKey("b", { type: "edit", uuids: ["1"] }),
    ];
    assert.equal(new Set(keys).size, keys.length);
  });

  test("a new data point matches its starting day and tags", () => {
    assert.equal(
      draftKey("a", { type: "new", dataPoint: { date: "2026-01-01", tags: ["x", "y"] } }),
      draftKey("a", { type: "new", dataPoint: { date: "2026-01-01", tags: ["y", "x"] } }),
    );
    assert.notEqual(
      draftKey("a", { type: "new", dataPoint: { date: "2026-01-01" } }),
      draftKey("a", { type: "new", dataPoint: { date: "2026-01-01", tags: ["x"] } }),
    );
    assert.notEqual(
      draftKey("a", { type: "new", dataPoint: { date: "2026-01-01" } }),
      draftKey("a", { type: "new", dataPoint: { date: "2026-01-02" } }),
    );
  });
});

describe("sameInput", () => {
  const base: DraftInput = { day: "2026-01-01", note: "hi", tags: ["a", "b"], values: { "": "1" } };

  test("equal inputs", () => {
    assert.ok(sameInput(base, { ...base }));
  });

  test("ignores tag order", () => {
    assert.ok(sameInput(base, { ...base, tags: ["b", "a"] }));
  });

  test("a missing value equals an empty one", () => {
    assert.ok(sameInput({ ...base, values: { x: "" } }, { ...base, values: {} }));
  });

  test("notices every field", () => {
    assert.ok(!sameInput(base, { ...base, day: null }));
    assert.ok(!sameInput(base, { ...base, note: "hi!" }));
    assert.ok(!sameInput(base, { ...base, tags: ["a"] }));
    assert.ok(!sameInput(base, { ...base, values: { "": "2" } }));
  });
});

const draft = (key: string, activityUuid: string, savedAt: number, extra: Partial<EditDraft> = {}): EditDraft => ({
  key,
  activityUuid,
  savedAt,
  target: { type: "new", date: "2026-12-20", tags: [] },
  unit: { type: "none" },
  day: "2026-12-20",
  note: "",
  tags: [],
  values: {},
  ...extra,
});

describe("several drafts", () => {
  test("each activity keeps its newest few", () => {
    let drafts: Drafts = {};
    for (let i = 0; i < MAX_DRAFTS_PER_ACTIVITY + 2; i++) {
      drafts = putDraft(drafts, draft(`a${i}`, "a", i));
    }
    drafts = putDraft(drafts, draft("b0", "b", 0));
    const kept = activityDrafts(drafts, "a").map((d) => d.key);
    assert.equal(kept.length, MAX_DRAFTS_PER_ACTIVITY);
    assert.equal(kept[0], `a${MAX_DRAFTS_PER_ACTIVITY + 1}`);
    assert.ok(!kept.includes("a0") && !kept.includes("a1"));
    assert.deepEqual(
      activityDrafts(drafts, "b").map((d) => d.key),
      ["b0"],
    );
  });

  test("writing a draft again replaces it and makes it the newest", () => {
    let drafts = putDraft(putDraft({}, draft("x", "a", 1)), draft("y", "a", 2));
    drafts = putDraft(drafts, draft("x", "a", 3, { note: "later" }));
    assert.deepEqual(
      activityDrafts(drafts, "a").map((d) => [d.key, d.note]),
      [
        ["x", "later"],
        ["y", ""],
      ],
    );
  });

  test("removing and pruning", () => {
    const drafts = putDraft(putDraft({}, draft("x", "a", 1)), draft("y", "b", 2));
    assert.deepEqual(Object.keys(removeDraft(drafts, "x")), ["y"]);
    assert.equal(removeDraft(drafts, "zzz"), drafts);
    assert.deepEqual(Object.keys(pruneDrafts(drafts, new Set(["b"]))), ["y"]);
    assert.equal(pruneDrafts(drafts, new Set(["a", "b"])), drafts);
  });
});

describe("reopening a draft", () => {
  const points = [
    { uuid: "1", date: "2026-12-18" },
    { uuid: "2", date: "2026-12-18" },
  ];

  test("a new point starts as it did", () => {
    const target = draftTarget({ type: "new", dataPoint: { date: "2026-12-20", tags: ["x"] } });
    assert.deepEqual(reopenInputData(draft("k", "a", 0, { target }), points), {
      type: "new",
      dataPoint: { date: "2026-12-20", tags: ["x"] },
    });
  });

  test("an edit continues on the points that are left", () => {
    const target = draftTarget({ type: "edit", uuids: [points[0].uuid, "gone"] });
    assert.deepEqual(reopenInputData(draft("k", "a", 0, { target }), points), {
      type: "edit",
      uuids: [points[0].uuid],
    });
  });

  test("a multi-point draft reopens as one, even with one point left", () => {
    const target = draftTarget({ type: "edit", uuids: [points[0].uuid, "gone"] });
    assert.deepEqual(reopenInputData(draft("k", "a", 0, { target, edited: ["note"] }), points), {
      type: "edit",
      uuids: [points[0].uuid],
      multi: true,
    });
  });

  test("an edit of points all gone becomes a new point", () => {
    const target = draftTarget({ type: "edit", uuids: ["gone"] });
    assert.deepEqual(reopenInputData(draft("k", "a", 0, { target, day: "2026-12-18", tags: ["y"] }), points), {
      type: "new",
      dataPoint: { date: "2026-12-18", tags: ["y"] },
    });
  });

  test("described for the activity screen", () => {
    assert.equal(
      describeDraft(draft("k", "a", 0, { tags: ["OS", "Flash"] })),
      "New point · Sun, 20 Dec 2026 · OS, Flash",
    );
    const target = draftTarget({ type: "edit", uuids: points.map((p) => p.uuid) });
    assert.equal(describeDraft(draft("k", "a", 0, { target, day: null })), "Edit of 2 points");
  });
});
