import { test, describe } from "node:test";
import assert from "node:assert/strict";

import { recentDaysWithPoints } from "./Recent.ts";
import { day } from "./Date.ts";
import type { DataPoint } from "./StoreTypes";

const points = (dates: string[]): DataPoint[] => dates.map((date, i) => ({ uuid: `p${i}`, date }) as DataPoint);

describe("recentDaysWithPoints", () => {
  const today = day(2026, 12, 23);

  test("marks the days with any point, oldest first, today last", () => {
    const dps = points(["2026-12-01", "2026-12-17", "2026-12-19", "2026-12-19", "2026-12-23"]);
    assert.deepEqual(recentDaysWithPoints(dps, today, 7), [true, false, true, false, false, false, true]);
  });

  test("leaves out points after today, and is all false with no points", () => {
    assert.deepEqual(recentDaysWithPoints(points(["2026-12-24"]), today, 3), [false, false, false]);
    assert.deepEqual(recentDaysWithPoints([], today, 2), [false, false]);
  });
});
