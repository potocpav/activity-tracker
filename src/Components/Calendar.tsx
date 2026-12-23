import React from "react";
import { View, Text, StyleSheet, TouchableOpacity, FlatList, useWindowDimensions, PixelRatio } from "react-native";
import {
  ISODate,
  dayFromISO,
  dayToISO,
  ActivityType,
  PointFilter,
  SubUnit,
  statValueUnit,
  State,
} from "../Model/StoreTypes";
import { findZeroSlice, dayCmp, extractStatValue, binStart, FUTURE_HORIZON_DAYS } from "../Model/Activity";
import { extractValue, listFilterOf, shownValue } from "../Model/Filter";
import { absolutePeriod } from "../Model/Period";
import { ColorPoint, colorHowOfStat, colorShares } from "../Model/Coloring";
import { shareColor } from "./TagColoring";
import { requiredTags } from "../Model/Tags";
import * as D from "../Model/Date";
import useStore from "../Model/Store";
import { useAppTheme, useThemePalette, FUTURE_OPACITY } from "../Model/Theme";
import { useToday } from "../Model/useToday";
import { renderShortFormValue } from "../Model/Unit";
import * as Crypto from "expo-crypto";

type CalendarComponentProps = {
  navigation: any;
  activityUuid: string;
  calendarIndex: number;
};

const ITEM_MARGIN = 2;

// A length rounded to whole screen pixels: the squares, the gaps between them and the
// month labels above, so that every gap is the same number of pixels, rather than each
// edge rounding on its own and some gaps coming out a pixel wider
const toPixels = (length: number) => PixelRatio.roundToNearestPixel(length);
/** Weeks the calendar always keeps scrollable ahead of this week, to plan into */
const MIN_FUTURE_WEEKS = 4;
/** Weeks it always keeps scrollable behind this week, however little data reaches back */
const MIN_PAST_WEEKS = 44;

type CalendarDayValue = {
  day: D.Day;
  hasData: boolean;
  hasFilteredData: boolean;
  value: number | null;
  isWeekend: boolean;
  hasNotes: boolean;
  // The day's value split by the tags of the coloring group, bottom up; null when not colored
  bands: Band[] | null;
};

type Band = { color: string; share: number };

const sameBands = (a: Band[] | null, b: Band[] | null): boolean =>
  a === b ||
  (a !== null &&
    b !== null &&
    a.length === b.length &&
    a.every((band, i) => band.color === b[i].color && band.share === b[i].share));

type WeekColumnProps = {
  weekIdx: number;
  now: D.Day;
  dayValues: CalendarDayValue[];
  navigation: any;
  activityUuid: string;
  theme: ReturnType<typeof useAppTheme>;
  styles: ReturnType<typeof getStyles>;
  dayBackground: string;
  subUnit: SubUnit;
  positiveTags: string[];
  filter: PointFilter;
};

const WeekColumnImpl: React.FC<WeekColumnProps> = ({
  weekIdx,
  now,
  dayValues,
  navigation,
  activityUuid,
  theme,
  styles,
  dayBackground,
  subUnit,
  positiveTags,
  filter,
}) => {
  const weekStart = useStore((state: any) => state.weekStart);
  const unitType = useStore((state: State) => state.activities[activityUuid]?.unit.type);
  const updateActivityDataPoint = useStore((state: any) => state.updateActivityDataPoint);
  const deleteActivityDataPointByDate = useStore((state: any) => state.deleteActivityDataPointByDate);
  const dismissHint = useStore((state: any) => state.dismissHint);
  const itemWeekStart = binStart("week", now, -weekIdx, weekStart);
  const todayDay = useToday();
  // The label marks the week a month starts in, so it only shows on the week holding the 1st
  const weekStartParts = D.dayParts(itemWeekStart)!;
  const startsMonth = weekStartParts.dayOfMonth <= 7;
  return (
    <View style={styles.weekColumn}>
      <View style={styles.monthLabelContainer}>
        {startsMonth && weekStartParts.month > 1 && (
          <Text
            style={[styles.monthLabel, { color: theme.onSurfaceVariant }]}
          >{`${D.toDate(itemWeekStart)!.toLocaleDateString("en-US", { month: "short" })}`}</Text>
        )}
        {startsMonth && weekStartParts.month === 1 && (
          <Text style={[styles.monthLabel, { color: theme.onSurfaceVariant }]}>{`${weekStartParts.year}`}</Text>
        )}
      </View>
      {dayValues.map(({ day, hasData, hasFilteredData, value, isWeekend, hasNotes, bands }, dayIdx) => {
        const isToday = D.compare(todayDay, day) === 0;
        const isFuture = D.compare(day, todayDay) > 0;
        return (
          <TouchableOpacity
            key={dayIdx}
            onLongPress={() => {
              if (unitType === "none") {
                dismissHint("quick_check_daily_activity");
                if (hasFilteredData) {
                  deleteActivityDataPointByDate(activityUuid, dayToISO(day), filter);
                } else {
                  updateActivityDataPoint(activityUuid, undefined, {
                    date: dayToISO(day),
                    tags: positiveTags,
                    uuid: Crypto.randomUUID(),
                  });
                }
              }
            }}
            onPress={() => {
              if (hasData) {
                // The day's points as this calendar counts them
                navigation.navigate("ActivityData", {
                  activityUuid,
                  filter: listFilterOf(filter, absolutePeriod("day", day, day, weekStart)),
                });
              } else {
                navigation.navigate("EditDataPoint", {
                  activityUuid,
                  inputData: { type: "new", dataPoint: { date: dayToISO(day), tags: positiveTags } },
                });
              }
            }}
            activeOpacity={0.3}
          >
            {dayIdx == 0 && (
              <Text
                style={[
                  styles.dayNumber,
                  { color: theme.outline, backgroundColor: theme.background, zIndex: 10 },
                  isFuture && styles.future,
                ]}
              >
                {D.dayParts(day)!.dayOfMonth}
              </Text>
            )}

            <View style={[styles.daySquare, isFuture && styles.future]}>
              <View
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  borderColor: theme.background,
                  borderWidth: isToday ? 3 : 0,
                }}
              >
                <View
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    right: 0,
                    bottom: 0,
                    backgroundColor: hasData ? dayBackground : "#888888",
                    opacity: hasFilteredData ? 1 : hasData ? (isWeekend ? 0.6 : 0.4) : isWeekend ? 0.5 : 0.3,
                    borderRadius: isToday ? 5 : 8,
                    alignItems: "center",
                    justifyContent: "center",
                    overflow: "hidden",
                  }}
                >
                  {hasFilteredData && bands !== null && (
                    // The fill split into horizontal bands, one per tag, stacked from the bottom
                    // Each reaches up from the bottom, inner ones drawn over outer, so that
                    // no hairline gap opens where two meet at a fractional pixel
                    <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}>
                      {bands
                        .map((band, i) => (
                          <View
                            key={i}
                            style={{
                              position: "absolute",
                              left: 0,
                              right: 0,
                              bottom: 0,
                              height: `${bands.slice(0, i + 1).reduce((sum, b) => sum + b.share, 0) * 100}%`,
                              backgroundColor: band.color,
                            }}
                          />
                        ))
                        .reverse()}
                    </View>
                  )}
                  {hasFilteredData && (
                    <Text
                      style={[styles.value, { color: theme.background }]}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.5}
                    >
                      {value !== null
                        ? unitType === "none" && value === 1
                          ? "✓"
                          : renderShortFormValue(value, subUnit)
                        : "-"}
                    </Text>
                  )}
                </View>
                {hasNotes && (
                  <View style={styles.noteDot}>
                    <View style={styles.noteDotInner} />
                  </View>
                )}
              </View>
              <View
                style={{
                  position: "absolute",
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  borderRadius: 8,
                  borderColor: theme.primary,
                  borderWidth: isToday ? 2 : 0,
                }}
              />
            </View>
          </TouchableOpacity>
        );
      })}
    </View>
  );
};

const dayValuesEqual = (a: CalendarDayValue[], b: CalendarDayValue[]): boolean => {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i],
      y = b[i];
    if (
      x.hasData !== y.hasData ||
      x.hasFilteredData !== y.hasFilteredData ||
      x.value !== y.value ||
      x.isWeekend !== y.isWeekend ||
      x.hasNotes !== y.hasNotes ||
      x.day.value !== y.day.value ||
      !sameBands(x.bands, y.bands)
    ) {
      return false;
    }
  }
  return true;
};

const WeekColumn = React.memo(
  WeekColumnImpl,
  (prev, next) =>
    prev.weekIdx === next.weekIdx &&
    prev.now === next.now &&
    prev.navigation === next.navigation &&
    prev.activityUuid === next.activityUuid &&
    prev.theme === next.theme &&
    prev.styles === next.styles &&
    prev.dayBackground === next.dayBackground &&
    prev.subUnit === next.subUnit &&
    prev.positiveTags === next.positiveTags &&
    prev.filter === next.filter &&
    dayValuesEqual(prev.dayValues, next.dayValues),
);

const Calendar: React.FC<CalendarComponentProps> = ({ navigation, activityUuid, calendarIndex }) => {
  const activity: ActivityType = useStore((state: State) => state.activities[activityUuid]);
  const calendar = activity.calendars[calendarIndex];
  const theme = useAppTheme(activity.color);
  const dayBackground = theme.primary;
  const palette = useThemePalette();
  const colorGroup = activity.tagGroups.find((group) => group.uuid === calendar.colorGroup) ?? null;
  const weekStart = useStore((state: any) => state.weekStart);
  const dimensions = useWindowDimensions();

  const itemWidth = toPixels(35 * dimensions.fontScale);
  // A point can be planned up to the horizon, and the calendar has to be able to reach it
  const maxFutureWeeks = Math.ceil(FUTURE_HORIZON_DAYS / 7);
  const maxWeekCount = 52 * 11;

  const styles = getStyles(itemWidth, dimensions, theme);
  const now = useToday();

  const firstDpDate: ISODate | null = activity.dataPoints[0]?.date || null;
  const lastDpDate: ISODate | null = activity.dataPoints[activity.dataPoints.length - 1]?.date || null;

  // Weeks are indexed, so the distance between two of them is a subtraction
  const weekOf = (date: ISODate) => D.week(weekStart, dayFromISO(date));
  const thisWeek = D.week(weekStart, now);
  const firstDataWeek = firstDpDate ? weekOf(firstDpDate) : thisWeek;
  const lastDataWeek = lastDpDate ? weekOf(lastDpDate) : thisWeek;

  // Weeks drawn either side of this one: the minimums always, stretched to reach the
  // first and last points when the data runs further out. A point can only be planned up
  // to the horizon, and the total is capped at maxWeekCount, which trims the oldest weeks.
  const futureWeeks = Math.min(maxFutureWeeks, Math.max(MIN_FUTURE_WEEKS, lastDataWeek.value - thisWeek.value));
  // A negative span, from an activity whose only points are planned ones, falls back to
  // the minimum
  const pastWeeks = Math.max(MIN_PAST_WEEKS, thisWeek.value - firstDataWeek.value);
  const weekCount = Math.min(maxWeekCount, futureWeeks + pastWeeks + 1);
  const positiveTags = requiredTags(calendar.filter.tagFilters);

  let subUnit: SubUnit;
  switch (activity.unit.type) {
    case "none":
      subUnit = { type: "count" };
      break;
    case "single":
      subUnit = statValueUnit(calendar.value, activity.unit.unit);
      break;
    case "multiple":
      subUnit = statValueUnit(
        calendar.value,
        (activity.unit.values as any).find((u: { name: string; unit: SubUnit }) => u.name === calendar.subUnit)?.unit,
      );
      break;
  }

  // The unit the points' values are shown in, so that max and min ties count as shown
  const valueUnit: SubUnit | null =
    activity.unit.type === "single"
      ? activity.unit.unit
      : activity.unit.type === "multiple"
        ? (activity.unit.values.find((u) => u.name === calendar.subUnit)?.unit ?? null)
        : null;
  const shown = (value: number) => (valueUnit === null ? value : shownValue(value, valueUnit));
  const colorHow = colorHowOfStat(calendar.value);

  const computeWeekDayValues = (weekIdx: number): CalendarDayValue[] => {
    const itemWeekStart = D.firstDay(D.sub(weekIdx, thisWeek));
    const days: CalendarDayValue[] = [];
    for (let dayIdx = 0; dayIdx < 7; dayIdx++) {
      const day = D.add(dayIdx, itemWeekStart);
      const [dayStart, dayEnd] = findZeroSlice(activity.dataPoints, (dp) => dayCmp(dp, day));
      const filtered: [ISODate, number][] = [];
      const colorPoints: ColorPoint[] = [];
      let hasNotes = false;
      for (let k = dayStart; k < dayEnd; k++) {
        const dp = activity.dataPoints[k];
        const v = extractValue(dp, calendar.filter, calendar.subUnit, activity);
        if (v !== null) {
          filtered.push([dp.date, v]);
          colorPoints.push({ value: v, tags: dp.tags });
        }
        if (dp.note !== undefined) {
          hasNotes = true;
        }
      }
      days.push({
        day,
        hasData: dayEnd > dayStart,
        hasFilteredData: filtered.length > 0,
        value: extractStatValue(filtered, calendar.value, 1),
        isWeekend: ["saturday", "sunday"].includes(D.weekday(day)!),
        hasNotes,
        bands:
          colorGroup === null
            ? null
            : colorShares(colorPoints, colorGroup, colorHow, shown).map(({ tag, share }) => ({
                color: shareColor(tag, colorGroup, palette, theme),
                share,
              })),
      });
    }
    return days;
  };

  return (
    <FlatList
      data={Array.from({ length: weekCount }, (_, i) => i - futureWeeks)}
      keyExtractor={(weekIdx) => weekIdx.toString()}
      style={styles.scrollView}
      extraData={activity.dataPoints}
      removeClippedSubviews={true}
      inverted={true}
      windowSize={2}
      horizontal={true}
      getItemLayout={(_, index) => ({ length: itemWidth, offset: itemWidth * index, index })}
      // The list is inverted, so index 0 sits at the right edge: start on the current
      // week and leave the weeks ahead of it off screen to the right
      initialScrollIndex={futureWeeks}
      renderItem={({ item: weekIdx }) => (
        <WeekColumn
          weekIdx={weekIdx}
          now={now}
          dayValues={computeWeekDayValues(weekIdx)}
          navigation={navigation}
          activityUuid={activityUuid}
          theme={theme}
          styles={styles}
          dayBackground={dayBackground}
          subUnit={subUnit}
          positiveTags={positiveTags}
          filter={calendar.filter}
        />
      )}
    />
  );
};

const getStyles = (itemWidth: number, dimensions: any, theme: ReturnType<typeof useAppTheme>) =>
  StyleSheet.create({
    calendarContainer: {
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      marginVertical: 16,
    },
    weekColumn: {
      flexDirection: "column",
      width: itemWidth,
    },
    daySquare: {
      width: itemWidth - toPixels(ITEM_MARGIN),
      height: itemWidth - toPixels(ITEM_MARGIN),
      marginBottom: toPixels(ITEM_MARGIN),
    },
    // Nested opacity composites, so this fades a day's fill, value and note dot alike
    future: {
      opacity: FUTURE_OPACITY,
    },
    dayNumber: {
      position: "absolute",
      fontSize: 8 * dimensions.fontScale,
      top: -5 * dimensions.fontScale,
      left: -3 * dimensions.fontScale,
      paddingHorizontal: 3,
      paddingVertical: 1,
      borderRadius: 4,
    },
    value: {
      position: "absolute",
      fontSize: 15 * dimensions.fontScale,
    },
    monthLabelContainer: {
      height: toPixels(25 * dimensions.fontScale),
      alignItems: "center",
      justifyContent: "flex-start",
      marginRight: 4 * dimensions.fontScale,
    },
    monthLabel: {
      fontSize: 12,
      color: "#888",
    },
    scrollView: {
      flex: 1,
    },
    noteDot: {
      position: "absolute",
      top: 3,
      right: 3,
    },
    noteDotInner: {
      width: 4,
      height: 4,
      borderRadius: 2.5,
      backgroundColor: theme.background,
    },
  });

export default Calendar;
