import type { DataPoint } from "./StoreTypes";
import { fromISODate, type Day } from "./Date.ts";

/**
 * Whether each of the `n` days up to `today` has any point, oldest first. `dataPoints` are
 * sorted by date, as an activity keeps them.
 */
export const recentDaysWithPoints = (dataPoints: DataPoint[], today: Day, n: number): boolean[] => {
  const days = new Array<boolean>(n).fill(false);
  for (let i = dataPoints.length - 1; i >= 0; i--) {
    const date = fromISODate(dataPoints[i].date);
    if (date === null) continue;
    const daysAgo = today.value - date.value;
    if (daysAgo >= n) break;
    if (daysAgo >= 0) days[n - 1 - daysAgo] = true;
  }
  return days;
};
