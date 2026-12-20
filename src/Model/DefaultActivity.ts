import { CalendarProps, GraphProps, PointFilter, Stat, StatFilter, Unit } from "./StoreTypes";
import { emptyPointFilter } from "./Filter";

const firstSubUnitName = (unit: Unit): string | null => {
  if (unit.type === "none" || unit.type === "single") {
    return null;
  }
  return unit.values[0].name;
};

export const defaultStats = (unit: Unit): Stat[] => {
  if (unit.type === "none") {
    return [
      {
        label: "Count",
        value: "n_points",
        subUnit: null,
        filter: { ...emptyPointFilter(), period: { type: "all" } },
      },
      {
        label: "Last 30 Days",
        value: "daily_mean",
        subUnit: null,
        filter: { ...emptyPointFilter(), period: { type: "relative", unit: "day", from: -29, to: 0 } },
      },
    ];
  } else {
    return [
      {
        label: "Count",
        value: "n_points",
        subUnit: firstSubUnitName(unit),
        filter: { ...emptyPointFilter(), period: { type: "all" } },
      },
      {
        label: "Mean",
        value: "mean",
        subUnit: firstSubUnitName(unit),
        filter: { ...emptyPointFilter(), period: { type: "all" } },
      },
      {
        label: "Last",
        value: "last",
        subUnit: firstSubUnitName(unit),
        filter: { ...emptyPointFilter(), period: { type: "last_active_day" } },
      },
    ];
  }
};

export const defaultCalendar = (unit: Unit): CalendarProps => {
  return {
    label: "Calendar",
    value: unit.type === "none" ? "n_points" : "mean",
    subUnit: firstSubUnitName(unit),
    filter: emptyPointFilter(),
    colorGroup: null,
  };
};

export const defaultGraphs = (unit: Unit): GraphProps[] => {
  if (unit.type === "none") {
    return [
      {
        label: "Graph",
        subUnit: null,
        filter: emptyPointFilter(),
        colorGroup: null,
        graphType: "bar-count",
        binSize: "week",
      },
    ];
  } else {
    return [
      {
        label: "Graph",
        subUnit: firstSubUnitName(unit),
        filter: emptyPointFilter(),
        colorGroup: null,
        graphType: "box",
        binSize: "week",
      },
      {
        label: "Counts",
        subUnit: firstSubUnitName(unit),
        filter: emptyPointFilter(),
        colorGroup: null,
        graphType: "bar-count",
        binSize: "week",
      },
    ];
  }
};

export const defaultBleScaleGraphs = (unit: Unit): GraphProps[] => {
  return [
    {
      label: "Measurements",
      subUnit: firstSubUnitName(unit),
      filter: emptyPointFilter(),
      colorGroup: null,
      graphType: "bar-sum",
      binSize: "point",
    },
    {
      label: "Daily stats",
      subUnit: firstSubUnitName(unit),
      filter: emptyPointFilter(),
      colorGroup: null,
      graphType: "box",
      binSize: "day",
    },
  ];
};

/**
 * The sub-unit a new graph, calendar or stat counts: `preferred` if the activity has it,
 * else its first. Null for an activity with at most one value.
 */
export const subUnitFor = (unit: Unit, preferred: string | null): string | null =>
  unit.type === "multiple" ? (unit.values.find((v) => v.name === preferred)?.name ?? unit.values[0].name) : null;

/** A new stat counting the points of a filter, as "Add as stat" makes it */
export const statFromFilter = (unit: Unit, filter: StatFilter, subUnit: string | null): Stat => ({
  label: "Filtered",
  value: unit.type === "none" ? "n_points" : "mean",
  subUnit: subUnitFor(unit, subUnit),
  filter,
});

export const calendarFromFilter = (unit: Unit, filter: PointFilter, subUnit: string | null): CalendarProps => ({
  ...defaultCalendar(unit),
  label: "Filtered",
  subUnit: subUnitFor(unit, subUnit),
  filter,
  colorGroup: null,
});

export const graphFromFilter = (unit: Unit, filter: PointFilter, subUnit: string | null): GraphProps => ({
  ...defaultGraphs(unit)[0],
  label: "Filtered",
  subUnit: subUnitFor(unit, subUnit),
  filter,
  colorGroup: null,
});
