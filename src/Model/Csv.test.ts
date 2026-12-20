import { test, describe } from "node:test";
import assert from "node:assert/strict";

import * as C from "./Csv.ts";
import type { ActivityType, DataPoint, TagGroup, Unit } from "./StoreTypes";

const activity = (unit: Unit, dataPoints: DataPoint[], tagGroups: TagGroup[] = []): ActivityType =>
  ({ name: "Test", unit, dataPoints, tagGroups }) as unknown as ActivityType;
const point = (date: string, extra: Partial<DataPoint> = {}): DataPoint => ({ uuid: date, date, ...extra });
const tag = (name: string) => ({ uuid: name, name, color: 0 });

describe("csvRows", () => {
  test("date, values, note, then one column per tag group", () => {
    const groups: TagGroup[] = [
      { uuid: "g1", tags: [tag("OS"), tag("Flash"), tag("RP")] },
      { uuid: "g2", tags: [tag("Indoor")] },
    ];
    const rows = C.csvRows(
      activity(
        { type: "single", unit: { type: "weight", unit: "kg" } },
        [point("2026-12-01", { value: 72.5, tags: ["Flash", "Indoor"], note: "good" }), point("2026-12-02")],
        groups,
      ),
    );
    assert.deepEqual(rows, [
      ["Date", "Value (kg)", "Note", "Tags: OS / Flash / RP", "Tags: Indoor"],
      ["2026-12-01", 72.5, "good", "Flash", "Indoor"],
      ["2026-12-02", null, null, null, null],
    ]);
  });

  test("several values are named by their sub-units", () => {
    const rows = C.csvRows(
      activity(
        {
          type: "multiple",
          values: [
            { name: "Reps", unit: { type: "count" } },
            { name: "Pulse", unit: { type: "number", symbol: "bpm" } },
            { name: "Time", unit: { type: "time", unit: "hours" } },
          ],
        },
        [point("2026-12-01", { value: { Reps: 8, Time: 1.5 } })],
      ),
    );
    assert.deepEqual(rows[0], ["Date", "Reps (count)", "Pulse (bpm)", "Time (hours, decimal)", "Note"]);
    assert.deepEqual(rows[1], ["2026-12-01", 8, null, 1.5, null]);
  });

  test("a climbing grade is written out, with the stored number beside it", () => {
    const rows = C.csvRows(
      activity({ type: "single", unit: { type: "climbing_grade", grade: "french" } }, [
        point("2026-12-01", { value: 6.5 }),
        point("2026-12-02"),
      ]),
    );
    assert.deepEqual(rows[0], ["Date", "Value (French)", "Value (French, numeric: higher is harder)", "Note"]);
    assert.deepEqual(rows[1], ["2026-12-01", "6b+", 6.5, null]);
    assert.deepEqual(rows[2], ["2026-12-02", null, null, null]);
  });

  test("ratings with named steps get a label", () => {
    const likert = C.csvRows(
      activity({ type: "single", unit: { type: "rating", rating: "likert-scale", levels: 5 } }, [
        point("2026-12-01", { value: 4 }),
      ]),
    );
    assert.deepEqual(likert[0], ["Date", "Value (Likert 1–5)", "Value (label)", "Note"]);
    assert.deepEqual(likert[1], ["2026-12-01", 4, "Agree", null]);
    const grading = C.csvRows(
      activity({ type: "single", unit: { type: "rating", rating: "grading", scale: "A-F" } }, [
        point("2026-12-01", { value: 2 }),
      ]),
    );
    assert.deepEqual(grading[1], ["2026-12-01", 2, "B", null]);
    const stars = C.csvRows(
      activity({ type: "single", unit: { type: "rating", rating: "stars", stars: 5, half_stars: true } }, []),
    );
    assert.deepEqual(stars[0], ["Date", "Value (stars 0–5, halves)", "Note"]);
  });

  test("a valueless activity has just the date, note and tags", () => {
    assert.deepEqual(C.csvRows(activity({ type: "none" }, []))[0], ["Date", "Note"]);
  });
});

describe("renderCsv", () => {
  test("quotes only what must be quoted, numbers with a decimal point, empty for missing", () => {
    assert.equal(
      C.renderCsv([
        ["a", 1.25, null, "x, y", 'say "hi"', "two\nlines"],
        ["b", 2, null, "", "plain", "č"],
      ]),
      'a,1.25,,"x, y","say ""hi""","two\nlines"\r\nb,2,,,plain,č',
    );
  });
});

describe("csvFileName", () => {
  test("the activity's name, plain, and the day", () => {
    assert.equal(C.csvFileName("Climbing", "2026-12-20"), "climbing-2026-12-20.csv");
    assert.equal(C.csvFileName("Běh & plavání!", "2026-12-20"), "beh-plavani-2026-12-20.csv");
    assert.equal(C.csvFileName("🙂", "2026-12-20"), "activity-2026-12-20.csv");
  });
});
