import { GraphProps, HintType, allHints, ISODate, dayToISO, defaultDataFilter } from "./StoreTypes";
import { day, fromISODate } from "./Date";
import { newUuid } from "./Uuid";
import { normalizeLegacyState } from "./Normalize";
import { migrateActivityFilters, migrateNoteSearch } from "./Filter";
import { migrateTagGroups } from "./Tags";
import { migrateColorGroups } from "./Coloring";
import { migratePeriods } from "./Period";

/**
 * Gives a uuid to every tab, activity and data point that lacks one, in place. Works on
 * the nested shape that states before version 40 have.
 */
const fillMissingUuidsLegacy = (persisted: any) => {
  persisted.activities.forEach((tab: any) => {
    tab.uuid ??= newUuid();
    tab.activities.forEach((activity: any) => {
      activity.uuid ??= newUuid();
      activity.dataPoints.forEach((dp: any) => {
        dp.uuid ??= newUuid();
      });
    });
  });
};

export const version = 49;

export const migrate = (persisted: any, version: number) => {
  if (version < 6) {
    persisted.goals.forEach((goal: any) => {
      goal.graph.binSize = "day";
    });
  }
  if (version < 8) {
    persisted.goals.forEach((goal: any) => {
      if (goal.stats.length > 0 && typeof goal.stats[0] === "object") {
        goal.stats = [goal.stats];
      }
    });
  }
  if (version < 9) {
    persisted.weekStart = "monday";
  }
  if (version < 10) {
    persisted.activities = persisted.goals;
    delete persisted.goals;
  }
  if (version < 11) {
    persisted.activities.forEach((activity: any) => {
      activity.stats = activity.stats.flat(1);
    });
  }
  if (version < 12) {
    persisted.activities.forEach((activity: any) => {
      activity.dataPoints = activity.dataPoints.map((dp: any) => ({
        ...dp,
        date: [dp.date[0], dp.date[1] + 1, dp.date[2]],
      }));
    });
  }
  if (version < 14) {
    persisted.activities.forEach((activity: any) => {
      activity.calendars = [activity.calendar];
      activity.graphs = [activity.graph];
      delete activity.calendar;
      delete activity.graph;
    });
  }
  if (version < 15) {
    persisted.activities.forEach((activity: any) => {
      activity.calendars.forEach((calendar: any) => {
        calendar.label = calendar.label == "Count" ? "Calendar" : calendar.label;
      });
      activity.graphs.forEach((graph: any) => {
        graph.label = graph.label || "Graph";
      });
    });
  }
  if (version < 16) {
    persisted.activities.forEach((activity: any) => {
      if (activity.unit === null) {
        activity.unit = { type: "none" };
      } else if (typeof activity.unit === "string") {
        activity.unit = { type: "single", unit: { type: "number", symbol: activity.unit } };
      } else if (Array.isArray(activity.unit)) {
        activity.unit = {
          type: "multiple",
          values: activity.unit.map((u: any) => ({ name: u.name, unit: { type: "number", symbol: u.symbol } })),
        };
      } else {
        console.error("Unknown unit type", activity.unit);
      }
    });
  }
  if (version < 17) {
    persisted.activeHints = ["add_data_point"];
  }
  if (version < 18) {
    persisted.showHints = true;
  }
  if (version < 19) {
    persisted.activeHints = allHints;
  }
  if (version < 20) {
    persisted.activeHints = persisted.activeHints.filter(
      (h: HintType | "duplicate_calendar") => h !== "duplicate_calendar",
    );
  }
  if (version < 21) {
    persisted.activities.forEach((activity: any) => {
      activity.graphs = activity.graphs.map((graph: GraphProps) => ({
        ...graph,
        graphType: (graph.graphType as any) === "line-mean" ? "box" : graph.graphType,
      }));
    });
  }
  if (version < 22) {
    persisted.experimentalFeatures = false;
  }
  if (version < 23) {
    persisted.activities.forEach((activity: any) => {
      activity.special = null;
    });
  }
  if (version < 24) {
    persisted.activeHints = persisted.activeHints.filter(
      (h: HintType | "activity_value_help") => h !== "activity_value_help",
    );
  }
  if (version < 25) {
    persisted.activities.forEach((activity: any) => {
      switch (activity.special as string | null) {
        case "ble_scale":
          activity.special = { type: "ble_scale", minWeight: 2 };
          break;
        case null:
          activity.special = null;
          break;
      }
    });
  }
  if (version < 26) {
    persisted.workoutState = null;
  }
  if (version < 27) {
    persisted.bleScaleWorkoutState = null;
    delete persisted.workoutState;
  }
  if (version < 28) {
    persisted.activities = [
      {
        tabName: "Activities",
        activities: persisted.activities,
      },
    ];
  }
  if (version < 30) {
    fillMissingUuidsLegacy(persisted);
  }
  if (version < 31) {
    persisted.activeHints = persisted.activeHints.filter(
      (h: HintType | "quickly_add_point") => h !== "quickly_add_point",
    );
  }
  if (version < 32) {
    persisted.currentTabId = 0;
  }
  if (version < 33) {
    if (persisted.activities.length === 0) {
      persisted.activities = [{ tabName: "Activities", activities: [] }];
    }
  }
  if (version < 34) {
    persisted.hideLockedActivities = false;
    persisted.forceBiometrics = false;
    persisted.activities.forEach((tab: any) => {
      tab.activities.forEach((activity: any) => {
        activity.locked = false;
      });
    });
  }
  if (version < 35) {
    // A hint added after the user's hints were first seeded: activate it for them too
    persisted.activeHints = [...persisted.activeHints, "lock_activity"];
  }
  if (version < 36) {
    // Days were [year, month, day] triples, with the month 1-indexed; they are now
    // `YYYY-MM-DD` strings. Going through `day` normalises any triple that drifted out
    // of range, the way the old `normalizeDateList` did.
    const toISODate = (date: [number, number, number]): ISODate => dayToISO(day(date[0], date[1], date[2]));
    persisted.activities.forEach((tab: any) => {
      tab.activities.forEach((activity: any) => {
        activity.dataPoints.forEach((dp: any) => {
          dp.date = toISODate(dp.date as unknown as [number, number, number]);
        });
      });
    });
    if (persisted.bleScaleWorkoutState !== null) {
      persisted.bleScaleWorkoutState.date = toISODate(persisted.bleScaleWorkoutState.date);
    }
  }
  if (version < 37) {
    // The data list grew a persisted filter, replacing the tag filter it kept in screen state
    persisted.activities.forEach((tab: any) => {
      tab.activities.forEach((activity: any) => {
        activity.dataFilter = defaultDataFilter();
      });
    });
  }
  if (version < 38) {
    // A date that does not parse has no calendar position, so the point carrying it can
    // be neither placed nor binned — it used to hang the graphs that tried. The date is
    // the only record of when the value was taken, so there is nothing to repair it
    // from, and the point goes with it.
    persisted.activities.forEach((tab: any) => {
      tab.activities.forEach((activity: any) => {
        activity.dataPoints = activity.dataPoints.filter((dp: any) => fromISODate(dp.date) !== null);
      });
    });
  }
  if (version < 39) {
    // Activity tabs get uuids, like activities and data points, so that exports can be merged
    fillMissingUuidsLegacy(persisted);
  }
  if (version < 40) {
    // Tabs and activities by uuid, positions as fractional keys, tags with uuids, and
    // tombstones for deletions: the model that exports can be merged on.
    persisted = normalizeLegacyState(persisted, newUuid);
  }
  if (version < 41) {
    // A hint added after the user's hints were first seeded: activate it for them too
    persisted.activeHints = [...(persisted.activeHints ?? []), "group_tabs"];
  }
  if (version < 42) {
    // Graphs, calendars and stats filter points the way the data list does: by tags, value
    // bounds and notes. A stat's period becomes part of its filter.
    Object.values(persisted.activities as Record<string, any>).forEach(migrateActivityFilters);
  }
  if (version < 43) {
    // Tags in groups, of which a point carries at most one tag each. Every tag starts in a
    // group of its own, so no tag becomes exclusive by itself.
    Object.values(persisted.activities as Record<string, any>).forEach((activity: any) =>
      migrateTagGroups(activity, newUuid),
    );
  }
  if (version < 44) {
    // Days last until midnight, as before
    persisted.dayEndHour = 0;
  }
  if (version < 45) {
    // Filters can search notes
    Object.values(persisted.activities as Record<string, any>).forEach(migrateNoteSearch);
  }
  if (version < 46) {
    // Calendars and graphs can be colored by a tag group; none is, to start with
    Object.values(persisted.activities as Record<string, any>).forEach(migrateColorGroups);
  }
  if (version < 47) {
    // Periods are relative or absolute runs of calendar units, instead of a fixed list
    Object.values(persisted.activities as Record<string, any>).forEach(migratePeriods);
  }
  if (version < 48) {
    // Stats, calendars and graphs get uuids, so that they keep their identity when reordered
    Object.values(persisted.activities as Record<string, any>).forEach((activity: any) => {
      for (const item of [...(activity.stats ?? []), ...(activity.calendars ?? []), ...(activity.graphs ?? [])]) {
        item.uuid ??= newUuid();
      }
    });
  }
  if (version < 49) {
    // Tabs choose how they show their activities; they all showed a list until now
    (persisted.tabs ?? []).forEach((tab: any) => {
      tab.layout ??= "list";
    });
  }
  return persisted;
};
