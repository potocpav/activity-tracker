import {
  requestPermissions,
  connectToDevice,
  disconnectDevice,
  scanForPeripherals,
  extractData,
  tareScale,
  shutdown,
  stopMeasurement as stopMeasurementCommand,
  sampleBatteryVoltage,
  startStreamingData,
  startMeasurement as startMeasurementCommand,
} from "./Ble";

import { replaceDataPoints } from "./MultiEdit";
import { setDayEndHour } from "./useToday";
import { Device } from "react-native-ble-plx";
import { create } from "zustand";
import {
  CalendarProps,
  Unit,
  GraphProps,
  Stat,
  PointFilter,
  StatFilter,
  ActivityType,
  DataPoint,
  ISODate,
  dayFromISO,
  SetTagGroup,
  TagName,
  State,
  HintType,
  allHints,
  BleScaleWorkoutState,
  StatValue,
  GraphType,
  DataFilter,
  NewActivity,
} from "./StoreTypes";
import { areUnitsEqual } from "./Unit";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { findZeroSlice, dayCmp } from "./Activity";
import { matchesPointFilter, pointFilterOf, pruneFilter } from "./Filter";
import { calendarFromFilter, graphFromFilter, statFromFilter } from "./DefaultActivity";
import { applyTagGroups, fitPointTags } from "./Tags";
import * as D from "./Date";
import { version, migrate } from "./Migrations";
import { env } from "./Uuid";
import * as Ops from "./StoreOps";
import { mapActivity } from "./StoreOps";
import { applyRestore, Backup, RestoreOptions } from "./Restore";

// Save only the state that is needed to be saved
export const partialize = (state: State) => ({
  bleScaleWorkoutState: state.bleScaleWorkoutState,
  currentTabUuid: state.currentTabUuid,
  tabs: state.tabs,
  activities: state.activities,
  deletedTabs: state.deletedTabs,
  deletedActivities: state.deletedActivities,
  deletedDataPoints: state.deletedDataPoints,
  deletedTags: state.deletedTags,
  theme: state.theme,
  blackBackground: state.blackBackground,
  weekStart: state.weekStart,
  dayEndHour: state.dayEndHour,
  hideLockedActivities: state.hideLockedActivities,
  forceBiometrics: state.forceBiometrics,
  exportLockedActivities: state.exportLockedActivities,
  activeHints: state.activeHints,
  showHints: state.showHints,
  experimentalFeatures: state.experimentalFeatures,
});

const useStore = create<State>()(
  persist(
    (set, get) => ({
      // Bluetooth device related state
      experimentalFeatures: false,
      allDevices: [],
      connecting: false,
      connectedDevice: null,
      subscription: null,
      bleScaleWorkoutState: null,

      // Activities related state
      ...Ops.emptyModel(env),
      theme: "system",
      blackBackground: false,
      weekStart: "monday",
      dayEndHour: 0,
      hideLockedActivities: false,
      forceBiometrics: false,
      exportLockedActivities: true,
      activeHints: allHints,
      showHints: true,

      setExperimentalFeatures: (experimentalFeatures: boolean) => {
        set({ experimentalFeatures: experimentalFeatures });
      },

      dismissHint: (hint: HintType) => {
        set((state: any) => {
          const activeHints = state.activeHints.filter((h: HintType) => h !== hint);
          return { activeHints };
        });
      },

      activateAllHints: () => {
        set((state: any) => {
          return { activeHints: allHints };
        });
      },

      setShowHints: (showHints: boolean) => {
        set({ showHints: showHints });
      },

      setState: (state: State) => {
        set(state);
      },

      // Restores whole activities from a backup (see `Model/Restore`), and optionally its settings
      restoreBackup: (backup: Backup, options: RestoreOptions & { settings: boolean }) => {
        set((state: State) => ({
          ...applyRestore(
            {
              tabs: state.tabs,
              activities: state.activities,
              currentTabUuid: state.currentTabUuid,
              deletedTabs: state.deletedTabs,
              deletedActivities: state.deletedActivities,
              deletedDataPoints: state.deletedDataPoints,
              deletedTags: state.deletedTags,
            },
            backup.model,
            options,
            env,
          ),
          ...(options.settings ? backup.settings : {}),
        }));
      },

      setTheme: (theme: "system" | "light" | "dark") => {
        set({ theme: theme });
      },

      setBlackBackground: (blackBackground: boolean) => {
        set({ blackBackground: blackBackground });
      },

      setWeekStart: (weekStart: "sunday" | "monday") => {
        set({ weekStart: weekStart });
      },

      setDayEndHour: (dayEndHour: number) => {
        set({ dayEndHour });
      },

      setHideLockedActivities: (hideLockedActivities: boolean) => {
        set({ hideLockedActivities: hideLockedActivities });
      },

      setForceBiometrics: (forceBiometrics: boolean) => {
        set({ forceBiometrics: forceBiometrics });
      },

      setExportLockedActivities: (exportLockedActivities: boolean) => {
        set({ exportLockedActivities: exportLockedActivities });
      },

      setCurrentTabUuid: (currentTabUuid: string | null) => {
        set({ currentTabUuid });
      },

      setTabName: (tabUuid: string, name: string) => {
        set((state: State) => Ops.renameTab(state, tabUuid, name));
      },

      /** Moves an activity to the position of another one in its tab (see `Ops.moveActivity`). */
      moveActivity: (fromUuid: string, toUuid: string) => {
        set((state: State) => Ops.moveActivity(state, fromUuid, toUuid));
      },

      /** Adds a tab holding the given activities (as imported), and makes it the current tab. */
      addActivityTab: (name: string, activities: NewActivity[]) => {
        const uuid = env.newUuid();
        set((state: State) => ({ ...Ops.addTab(state, name, activities, env, uuid), currentTabUuid: uuid }));
      },

      /** Adds an empty tab after all others, and returns its uuid. */
      addTab: (name: string): string => {
        const uuid = env.newUuid();
        set((state: State) => Ops.addTab(state, name, [], env, uuid));
        return uuid;
      },

      /** Deletes a tab and its activities (not the last tab). */
      deleteTab: (tabUuid: string) => {
        set((state: State) => Ops.deleteTab(state, tabUuid, env));
      },

      /** Moves a tab to the position of another one (see `Ops.moveTab`). */
      moveTab: (fromUuid: string, toUuid: string) => {
        set((state: State) => Ops.moveTab(state, fromUuid, toUuid));
      },

      duplicateActivity: (activityUuid: string) => {
        set((state: State) => Ops.duplicateActivity(state, activityUuid, env));
      },

      deleteActivity: (activityUuid: string) => {
        set((state: State) => Ops.deleteActivity(state, activityUuid, env));
      },

      deleteActivities: (activityUuids: string[]) => {
        set((state: State) => Ops.deleteActivities(state, activityUuids, env));
      },

      /** Adds an activity at the end of a tab, which becomes the current tab. */
      createActivity: (tabUuid: string, activity: NewActivity) => {
        set((state: State) => Ops.createActivity(state, tabUuid, activity));
      },

      moveActivitiesToTab: (activityUuids: string[], tabUuid: string) => {
        set((state: State) => Ops.moveActivitiesToTab(state, activityUuids, tabUuid));
      },

      /** Replaces an activity's fields, keeping where it is listed. */
      updateActivity: (activityUuid: string, activity: ActivityType) => {
        set((state: State) =>
          mapActivity(state, activityUuid, (old: ActivityType) => ({
            ...activity,
            tabUuid: old.tabUuid,
            order: old.order,
          })),
        );
      },

      setActivityCalendar: (activityUuid: string, calendarIndex: number, calendar: CalendarProps) => {
        set((state: any) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => {
            return {
              ...activity,
              calendars: activity.calendars.map((c: CalendarProps, i: number) => (i === calendarIndex ? calendar : c)),
            };
          }),
        );
      },

      cloneActivityCalendar: (activityUuid: string, calendarIndex: number) => {
        set((state: any) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => {
            return {
              ...activity,
              calendars: [
                ...activity.calendars.slice(0, calendarIndex + 1),
                activity.calendars[calendarIndex],
                ...activity.calendars.slice(calendarIndex + 1),
              ],
            };
          }),
        );
      },

      deleteActivityCalendar: (activityUuid: string, calendarIndex: number) => {
        set((state: any) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => {
            return {
              ...activity,
              calendars: [
                ...activity.calendars.slice(0, calendarIndex),
                ...activity.calendars.slice(calendarIndex + 1),
              ],
            };
          }),
        );
      },

      setActivityGraph: (activityUuid: string, graphIndex: number, graph: GraphProps) => {
        set((state: any) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => {
            return {
              ...activity,
              graphs: activity.graphs.map((g: GraphProps, i: number) => (i === graphIndex ? graph : g)),
            };
          }),
        );
      },

      cloneActivityGraph: (activityUuid: string, graphIndex: number) => {
        set((state: any) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => {
            return {
              ...activity,
              graphs: [
                ...activity.graphs.slice(0, graphIndex + 1),
                activity.graphs[graphIndex],
                ...activity.graphs.slice(graphIndex + 1),
              ],
            };
          }),
        );
      },

      deleteActivityGraph: (activityUuid: string, graphIndex: number) => {
        set((state: any) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => {
            return {
              ...activity,
              graphs: [...activity.graphs.slice(0, graphIndex), ...activity.graphs.slice(graphIndex + 1)],
            };
          }),
        );
      },

      setActivityStat: (activityUuid: string, statId: number, stat: Stat) => {
        set((state: any) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => {
            return { ...activity, stats: activity.stats.map((s: Stat, i: number) => (i === statId ? stat : s)) };
          }),
        );
      },

      cloneActivityStat: (activityUuid: string, statId: number) => {
        set((state: any) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => {
            return {
              ...activity,
              stats: [
                ...activity.stats.slice(0, statId + 1),
                activity.stats[statId],
                ...activity.stats.slice(statId + 1),
              ],
            };
          }),
        );
      },

      deleteActivityStat: (activityUuid: string, statId: number) => {
        set((state: any) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => {
            return { ...activity, stats: activity.stats.filter((s: Stat, i: number) => i !== statId) };
          }),
        );
      },

      // Appends a stat, calendar or graph counting a filter's points; returns its index
      addFromFilter: (
        activityUuid: string,
        kind: "stat" | "calendar" | "graph",
        filter: StatFilter,
        subUnit: string | null,
      ): number => {
        const activity = get().activities[activityUuid];
        if (activity === undefined) {
          return -1;
        }
        const points = pointFilterOf(filter);
        const changed: ActivityType =
          kind === "stat"
            ? { ...activity, stats: [...activity.stats, statFromFilter(activity.unit, filter, subUnit)] }
            : kind === "calendar"
              ? { ...activity, calendars: [...activity.calendars, calendarFromFilter(activity.unit, points, subUnit)] }
              : { ...activity, graphs: [...activity.graphs, graphFromFilter(activity.unit, points, subUnit)] };
        set((state: any) => mapActivity(state, activityUuid, () => changed));
        return (kind === "stat" ? changed.stats : kind === "calendar" ? changed.calendars : changed.graphs).length - 1;
      },

      setActivityDataFilter: (activityUuid: string, dataFilter: DataFilter) => {
        set((state: any) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => ({ ...activity, dataFilter })),
        );
      },

      setUnit: (activityUuid: string, unit: Unit, unitMap: { oldName: string | null; newName: string }[]) => {
        set((state: any) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => {
            // don't update unit if it's the same
            if (areUnitsEqual(activity.unit, unit)) {
              return activity;
            }

            const setSubUnitName = (oldName: string | null) => {
              switch (unit.type) {
                case "none":
                  return null;
                case "single":
                  return null;
                case "multiple":
                  switch (activity.unit.type) {
                    case "none":
                      return unit.values[0].name;
                    case "single":
                      return unit.values[0].name;
                    case "multiple":
                      return unitMap.find((u: any) => u.oldName === oldName)?.newName ?? unit.values[0].name;
                  }
              }
              console.error("Unknown unit type", unit);
              return null;
            };

            const mapDpValue = (value: undefined | number | object) => {
              let newValue;
              switch (unit.type) {
                case "none":
                  value = undefined;
                  break;
                case "single":
                  switch (activity.unit.type) {
                    case "none":
                      newValue = 1;
                      break;
                    case "single":
                      newValue = value;
                      break;
                    case "multiple":
                      newValue = (value as any)[activity.unit.values[0].name];
                      break;
                  }
                  break;
                case "multiple":
                  switch (activity.unit.type) {
                    case "none":
                      // first element is 1, the rest are undefined
                      newValue = Object.fromEntries([[unit.values[0].name, 1]]);
                      break;
                    case "single":
                      // all subunits with oldName == null are value, the rest are undefined
                      newValue = Object.fromEntries(
                        unitMap.filter((u) => u.oldName === null).map((u) => [u.newName, value]),
                      );
                      break;
                    case "multiple":
                      // all subunits with oldName are set to the appropriate previous value
                      newValue = Object.fromEntries(
                        unitMap
                          .filter((u) => typeof u.oldName === "string")
                          .map((u) => [u.newName, (value as any)[u.oldName as string]])
                          .filter((u) => u[1] !== undefined),
                      );
                      break;
                  }
                  break;
              }
              return newValue;
            };

            // update points
            // FIXME: What if the value is undefined, after converting a data point from Multiple to Single?
            const newDataPoints = activity.dataPoints.map((dp: DataPoint) => {
              let { value, ...dpValueless } = dp;
              const newDpValue = mapDpValue(dp.value);
              return {
                ...dpValueless,
                ...(newDpValue !== undefined ? { value: newDpValue } : {}),
              };
            });

            // update calendars, graphs, and stats

            const newCalendars = activity.calendars.map((calendar: CalendarProps) => {
              let newCalendarValue: StatValue;
              if (unit.type === "none") {
                newCalendarValue = "n_points";
              } else {
                newCalendarValue = calendar.value;
              }

              return {
                ...calendar,
                value: newCalendarValue,
                subUnit: setSubUnitName(calendar.subUnit),
              };
            });

            const newGraphs = activity.graphs.map((graph: GraphProps) => {
              let newGraphType: GraphType;
              let newBinSize = graph.binSize;
              if (unit.type === "none" && activity.unit.type !== "none") {
                newGraphType = "bar-count";
                if (graph.binSize === "point") {
                  newBinSize = "day";
                }
              } else if (unit.type !== "none" && activity.unit.type === "none") {
                newGraphType = "bar-count";
              } else {
                newGraphType = graph.graphType;
              }

              return {
                ...graph,
                graphType: newGraphType,
                binSize: newBinSize,
                subUnit: setSubUnitName(graph.subUnit),
              };
            });

            const newStats = activity.stats.map((stat: Stat) => ({
              ...stat,
              subUnit: setSubUnitName(stat.subUnit),
            }));

            // Value bounds follow renamed sub-units, and are dropped where the values
            // changed kind or scale (see `pruneFilter`)
            const renameSubUnit = (name: string | null): string | null | undefined => {
              if (activity.unit.type === "single" && unit.type === "single") return name;
              if (activity.unit.type === "multiple" && unit.type === "multiple") {
                return unitMap.find((u) => u.oldName === name)?.newName;
              }
              return undefined;
            };
            const prune = <F extends PointFilter>(filter: F): F =>
              pruneFilter(filter, activity.unit, unit, renameSubUnit);

            const newDataFilter: DataFilter = {
              ...prune(activity.dataFilter),
              sort:
                unit.type === "none"
                  ? { ...activity.dataFilter.sort, key: "date", subUnit: null }
                  : { ...activity.dataFilter.sort, subUnit: setSubUnitName(activity.dataFilter.sort.subUnit) },
            };

            const newActivity: ActivityType = {
              ...activity,
              unit,
              dataPoints: newDataPoints,
              calendars: newCalendars.map((calendar) => ({ ...calendar, filter: prune(calendar.filter) })),
              graphs: newGraphs.map((graph) => ({ ...graph, filter: prune(graph.filter) })),
              stats: newStats.map((stat) => ({ ...stat, filter: prune(stat.filter) })),
              dataFilter: newDataFilter,
            };
            return newActivity;
          }),
        );
      },

      // Saves edited tag groups (see `applyTagGroups`): points keep the leftmost tag of each group
      setTagGroups: (activityUuid: string, groups: SetTagGroup[]) => {
        const activity = get().activities[activityUuid];
        if (activity === undefined) {
          return;
        }
        const change = applyTagGroups(activity, groups, env);
        if (change === null) {
          console.error("Tag names must be unique");
          return;
        }
        set((state: State) =>
          Ops.recordDeletedTags(
            mapActivity(state, activityUuid, () => change.activity),
            change.removedTagUuids,
            env,
          ),
        );
      },

      updateActivityDataPoint: (
        activityUuid: string,
        dataPointUuid: string | undefined,
        updatedDataPoint: DataPoint,
      ) => {
        var insertIndex: number = NaN;
        set((state: any) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => {
            // At most one tag of each group; no `tags` at all when there are none
            updatedDataPoint = fitPointTags(updatedDataPoint, activity.tagGroups);
            const updatedDataPoints = [...activity.dataPoints];
            // The edited point, found by uuid; a missing uuid matches no point (see `Ops.isUuid`)
            const foundIndex = Ops.isUuid(dataPointUuid)
              ? updatedDataPoints.findIndex((dp: DataPoint) => dp.uuid === dataPointUuid)
              : -1;
            const dataPointIndex = foundIndex === -1 ? undefined : foundIndex;
            const updatedDay = dayFromISO(updatedDataPoint.date);
            if (dataPointIndex !== undefined) {
              if (D.compare(updatedDay, dayFromISO(updatedDataPoints[dataPointIndex].date)) == 0) {
                // if date is the same, update in place
                updatedDataPoints[dataPointIndex] = updatedDataPoint;
                insertIndex = dataPointIndex;
              } else {
                // if date is different, remove the old data point and insert the new one as the last element in the new day
                updatedDataPoints.splice(dataPointIndex, 1);
                insertIndex = findZeroSlice(updatedDataPoints, (dp: DataPoint) => dayCmp(dp, updatedDay))[1];
                updatedDataPoints.splice(insertIndex, 0, updatedDataPoint);
              }
            } else {
              // if data point index is undefined, insert the new data point as the last element in the new day
              insertIndex = findZeroSlice(updatedDataPoints, (dp: DataPoint) => dayCmp(dp, updatedDay))[1];
              updatedDataPoints.splice(insertIndex, 0, updatedDataPoint);
            }
            return { ...activity, dataPoints: updatedDataPoints };
          }),
        );
        return insertIndex;
      },

      // Replaces points edited together, matched by uuid; see `replaceDataPoints`
      replaceActivityDataPoints: (activityUuid: string, updated: DataPoint[]) => {
        set((state: State) =>
          mapActivity(state, activityUuid, (activity: ActivityType) => ({
            ...activity,
            dataPoints: replaceDataPoints(activity.dataPoints, updated),
          })),
        );
      },

      deleteActivityDataPoint: (activityUuid: string, dataPointIndex: number) => {
        set((state: State) => Ops.deleteDataPoints(state, activityUuid, (_, index) => index !== dataPointIndex, env));
      },

      deleteActivityDataPointByDate: (activityUuid: string, date: ISODate, filter: PointFilter) => {
        const activity = get().activities[activityUuid];
        if (activity === undefined) {
          return;
        }
        // The first point of the day that the filter counts, which is one the calendar shows
        const day = dayFromISO(date);
        const [dayStart, dayEnd] = findZeroSlice(activity.dataPoints, (dp) => dayCmp(dp, day));
        for (let k = dayStart; k < dayEnd; k++) {
          if (matchesPointFilter(activity.dataPoints[k], filter, activity)) {
            set((state: State) => Ops.deleteDataPoints(state, activityUuid, (_, index) => index !== k, env));
            return;
          }
        }
      },

      deleteActivityDataPoints: (activityUuid: string, dpIndices: number[]) => {
        set((state: State) => Ops.deleteDataPoints(state, activityUuid, (_, index) => !dpIndices.includes(index), env));
      },

      deleteActivityDataPointsByUuid: (activityUuid: string, uuids: string[]) => {
        set((state: State) => Ops.deleteDataPointsByUuid(state, activityUuid, uuids, env));
      },

      isAnyActivityLocked: () => {
        return Object.values(get().activities).some((activity: ActivityType) => activity.locked);
      },

      requestPermissions: requestPermissions,

      connectionStatus: (): "connected" | "disconnected" | "connecting" => {
        if (get().connecting) {
          return "connecting";
        } else if (get().connectedDevice !== null) {
          return "connected";
        } else {
          return "disconnected";
        }
      },

      connectToDevice: async (device: Device) => {
        try {
          set({ connecting: true });
          const deviceConnection = await connectToDevice(device);
          set({ connectedDevice: deviceConnection, connecting: false });
          deviceConnection.onDisconnected(async () => {
            console.warn("Device is disconnected asynchronously.");
            set({ connectedDevice: null, connecting: false });
          });
        } catch (e) {
          console.warn("FAILED TO CONNECT", e);
          set({ connecting: false, connectedDevice: null });
        }
      },

      disconnectDevice: async () => {
        const connectedDevice: any = get().connectedDevice;
        if (connectedDevice) {
          await disconnectDevice(connectedDevice);
        }
        set({ connectedDevice: null, connecting: false });
      },

      scanForPeripherals: () => {
        scanForPeripherals((device) => {
          const isDuplicteDevice = (devices: Device[], nextDevice: Device) => {
            return devices.findIndex((device) => nextDevice.id === device.id) > -1;
          };
          set((state: any) => {
            if (!isDuplicteDevice(state.allDevices, device)) {
              return { allDevices: [...state.allDevices, device] };
            } else {
              return {};
            }
          });
        });
      },

      withDevice: (callback: (device: Device) => void) => {
        const device = get().connectedDevice;
        if (device) {
          callback(device);
        } else {
          console.error("No device connected");
        }
      },

      tareScale: async () => {
        get().withDevice(async (device: Device) => {
          await tareScale(device);
        });
      },

      startMeasurement: async (onDataUpdate: (data: { w: number; t: number }[]) => void) => {
        get().withDevice(async (device: Device) => {
          await startMeasurementCommand(device);
          get().startStreamingData(onDataUpdate);
        });
      },

      stopMeasurement: async () => {
        get().withDevice(async (device: Device) => {
          await stopMeasurementCommand(device);
          get().subscription?.remove();
          set({ subscription: null });
        });
      },

      shutdown: async () => {
        get().withDevice(async (device: Device) => {
          await shutdown(device);
          await get().disconnectDevice();
        });
      },

      sampleBatteryVoltage: async () => {
        get().withDevice(async (device: Device) => {
          console.error("Sampling battery voltage");
          await sampleBatteryVoltage(device);
        });
      },

      startStreamingData: (onDataUpdate: (data: { w: number; t: number }[]) => void) => {
        get().withDevice((device: Device) => {
          const subscription = startStreamingData(device, (error, characteristic) => {
            const data = extractData(error, characteristic);
            if (data) {
              onDataUpdate(data);
            }
          });
          set({ subscription: subscription });
        });
      },

      setBleScaleWorkoutState: (bleScaleWorkoutState: BleScaleWorkoutState | null) => {
        set({ bleScaleWorkoutState: bleScaleWorkoutState });
      },
    }),
    {
      name: "store",
      storage: createJSONStorage(() => AsyncStorage),
      version: version,
      partialize: partialize,
      migrate: migrate,
    },
  ),
);

// "Today" follows the setting, also once the persisted state is loaded or restored
setDayEndHour(useStore.getState().dayEndHour);
useStore.subscribe((state: State) => setDayEndHour(state.dayEndHour));

export default useStore;
