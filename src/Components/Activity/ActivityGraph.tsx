import React, { useState, useMemo } from "react";
import { View, Text, useWindowDimensions, StyleSheet, ToastAndroid, Pressable } from "react-native";
import Menu from "../Menu";
import useStore from "../../Model/Store";
import {
  DataPoint,
  ActivityType,
  GraphType,
  WeekStart,
  ISODate,
  dayFromISO,
  SubUnit,
  GraphProps,
  Unit,
  BinSize,
  BinnableSize,
  State,
  TagGroup,
  TagName,
  StatPeriod,
} from "../../Model/StoreTypes";
import { colorHowOfGraph, colorShares } from "../../Model/Coloring";
import { ColorLegend, ColoringButton, shareColor } from "../TagColoring";
import { binStart, binTimeSeries } from "../../Model/Activity";
import { extractValue, isPointFilterActive, listFilterOf } from "../../Model/Filter";
import { selectionPeriod } from "../../Model/Period";
import { FilterButton } from "../FilterLabel";
import * as D from "../../Model/Date";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import SubUnitMenu from "../SubUnitMenu";
import DropdownMenu from "../DropdownMenu";
import RenameDialog from "../RenameDialog";
import { useAppTheme, useThemePalette, FUTURE_OPACITY } from "../../Model/Theme";
import FlatListChart, { BarChart, BoxChart, barBoundingBox, ViewDimensions } from "../Chart/FlatListChart";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { renderLongFormValue, isSummable } from "../../Model/Unit";
import { ChevronDownIcon, Button, CopyButton } from "../Element";
import { useToday } from "../../Model/useToday";

const ActivityGraph = ({
  navigation,
  activityUuid,
  graphIndex,
}: {
  navigation: any;
  activityUuid: string;
  graphIndex: number;
}) => {
  const activity: ActivityType = useStore((state: State) => state.activities[activityUuid]);
  const graph = activity.graphs[graphIndex];
  const weekStart = useStore((state: any) => state.weekStart);
  const theme = useAppTheme(activity.color);

  const setActivityGraph = useStore((state: any) => state.setActivityGraph);
  const cloneActivityGraph = useStore((state: any) => state.cloneActivityGraph);
  const deleteActivityGraph = useStore((state: any) => state.deleteActivityGraph);

  const styles = getStyles(theme);

  const subUnitNames = activity.unit.type === "multiple" ? activity.unit.values.map((u) => u.name) : null;

  const [binMenuVisible, setBinMenuVisible] = useState(false);
  const [subUnitMenuVisible, setSubUnitMenuVisible] = useState(false);
  const [graphTypeMenuVisible, setGraphTypeMenuVisible] = useState(false);

  const [graphDialogVisible, setGraphDialogVisible] = useState(false);
  const [graphDialogNameInput, setGraphDialogNameInput] = useState(graph.label);

  const graphLabel = (gType: any) => {
    if (gType === "box") {
      return (
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <MaterialCommunityIcons name="chart-waterfall" size={24} color={theme.onSurfaceVariant} />
          <Text style={{ marginLeft: 6, color: theme.onSurfaceVariant }}>Box</Text>
        </View>
      );
    } else if (gType === "bar-count") {
      return (
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <MaterialCommunityIcons name="chart-bar" size={24} color={theme.onSurfaceVariant} />
          <Text style={{ marginLeft: 6, color: theme.onSurfaceVariant }}>Count</Text>
        </View>
      );
    } else if (gType === "bar-daily-mean") {
      return (
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <MaterialCommunityIcons name="chart-bar" size={24} color={theme.onSurfaceVariant} />
          <Text style={{ marginLeft: 6, color: theme.onSurfaceVariant }}>Daily Mean</Text>
        </View>
      );
    } else if (gType === "bar-sum") {
      return (
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <MaterialCommunityIcons name="chart-bar" size={24} color={theme.onSurfaceVariant} />
          <Text style={{ marginLeft: 6, color: theme.onSurfaceVariant }}>Sum</Text>
        </View>
      );
    } else if (gType === "line-mean") {
      return (
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <MaterialCommunityIcons name="chart-line" size={24} color={theme.onSurfaceVariant} />
          <Text style={{ marginLeft: 6, color: theme.onSurfaceVariant }}>Mean</Text>
        </View>
      );
    }
  };

  let binningLabels;
  if (activity.unit.type === "none") {
    binningLabels = {
      day: "Day",
      week: "Week",
      month: "Month",
      quarter: "Quarter",
      year: "Year",
    };
  } else {
    binningLabels = {
      point: "Point",
      day: "Day",
      week: "Week",
      month: "Month",
      quarter: "Quarter",
      year: "Year",
    };
  }
  const binningOptions = Object.entries(binningLabels).map(([key, label]) => ({ key, label }));

  const graphTypes = activity.unit.type === "none" ? ["bar-count", "bar-daily-mean"] : ["box", "bar-count", "bar-sum"];
  const palette = useThemePalette();
  // Box plots aren't colored, so they show neither the button nor a legend
  const colorable = graph.graphType !== "box" && activity.tagGroups.length > 0;
  const legendGroup = colorable ? (activity.tagGroups.find((group) => group.uuid === graph.colorGroup) ?? null) : null;

  return (
    <View style={styles.container}>
      <View style={styles.titleRow}>
        <Button onPress={() => setGraphDialogVisible(true)}>
          <Text style={styles.headerText}>{graph.label}</Text>
        </Button>
        <CopyButton
          onPress={() => {
            cloneActivityGraph(activityUuid, graphIndex);
            ToastAndroid.show("Graph duplicated", ToastAndroid.SHORT);
          }}
          color={theme.onSurfaceVariant}
        />
      </View>
      <View key="activityGraph">
        <ActivityChart
          key={`activityChart-${graph.binSize}`}
          height={300}
          graph={graph}
          dataPoints={activity.dataPoints}
          activityUnit={activity.unit}
          tagGroups={activity.tagGroups}
          weekStart={weekStart}
          theme={theme}
          onShowPoints={(period: StatPeriod) =>
            navigation.navigate("ActivityData", { activityUuid, filter: listFilterOf(graph.filter, period) })
          }
        />
      </View>
      {legendGroup !== null && <ColorLegend group={legendGroup} palette={palette} theme={theme} />}
      <View
        key="menusRow"
        style={{ flexDirection: "row", justifyContent: "center", alignItems: "center", flexWrap: "wrap" }}
      >
        {/* Filter */}
        <FilterButton
          active={isPointFilterActive(graph.filter)}
          theme={theme}
          onPress={() =>
            navigation.navigate("EditFilter", { activityUuid, target: { type: "graph", index: graphIndex } })
          }
        />
        {/* Coloring by a tag group */}
        {colorable && (
          <ColoringButton
            groups={activity.tagGroups}
            colorGroup={graph.colorGroup}
            onChange={(colorGroup) => setActivityGraph(activityUuid, graphIndex, { ...graph, colorGroup })}
            theme={theme}
          />
        )}
        {/* Binning menu */}
        <DropdownMenu
          options={binningOptions}
          selectedKey={graph.binSize}
          onSelect={(key) => {
            setActivityGraph(activityUuid, graphIndex, { ...graph, binSize: key as BinSize });
          }}
          visible={binMenuVisible}
          setVisible={setBinMenuVisible}
          theme={theme}
        />
        {/* SubUnit menu */}
        <SubUnitMenu
          subUnitNames={subUnitNames}
          subUnitName={graph.subUnit}
          setSubUnitName={(name) => setActivityGraph(activityUuid, graphIndex, { ...graph, subUnit: name })}
          menuVisible={subUnitMenuVisible}
          setMenuVisible={setSubUnitMenuVisible}
          theme={theme}
        />
        {/* Graph type menu */}
        <Menu
          visible={graphTypeMenuVisible}
          onDismiss={() => setGraphTypeMenuVisible(false)}
          anchor={
            <Button onPress={() => setGraphTypeMenuVisible(true)}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                {graphLabel(graph.graphType)}
                <ChevronDownIcon color={theme.onSurfaceVariant} />
              </View>
            </Button>
          }
        >
          {graphTypes.map((type) => (
            <Menu.Item
              key={type}
              onPress={() => {
                setGraphTypeMenuVisible(false);
                setActivityGraph(activityUuid, graphIndex, { ...graph, graphType: type as GraphType });
              }}
              title={<View style={{ flexDirection: "row", alignItems: "center" }}>{graphLabel(type)}</View>}
              trailingIcon={graph.graphType === type ? "check" : undefined}
            />
          ))}
        </Menu>
      </View>
      <RenameDialog
        visible={graphDialogVisible}
        onDismiss={() => setGraphDialogVisible(false)}
        label="Graph Name"
        nameInput={graphDialogNameInput}
        onChangeName={setGraphDialogNameInput}
        onDelete={
          activity.graphs.length > 1
            ? () => {
                deleteActivityGraph(activityUuid, graphIndex);
                setGraphDialogVisible(false);
                ToastAndroid.show("Graph deleted", ToastAndroid.SHORT);
              }
            : undefined
        }
        onConfirm={() => {
          setActivityGraph(activityUuid, graphIndex, { ...graph, label: graphDialogNameInput });
          setGraphDialogVisible(false);
        }}
        theme={theme}
      />
    </View>
  );
};

const xLabel = (day: D.Day, binSize: BinSize, dayIndex?: number) => {
  const { year, month, dayOfMonth } = D.dayParts(day)!;
  // The month name only comes from Date, for the locale's own abbreviation
  const monthName = () => D.toDate(day)!.toLocaleString("default", { month: "short" });
  switch (binSize) {
    case "point": {
      if (dayIndex !== undefined && dayIndex === 0) {
        return dayOfMonth > 1 ? `${dayOfMonth}` : `${dayOfMonth}\n${monthName()}`;
      } else {
        return "";
      }
    }
    case "day": {
      return dayOfMonth > 1 ? `${dayOfMonth}` : `${dayOfMonth}\n${monthName()}`;
    }
    case "week": {
      return dayOfMonth > 7 ? `${dayOfMonth}` : `${dayOfMonth}\n${monthName()}`;
    }
    case "month": {
      return month > 1 ? `${month}` : `${month}\n'${year % 100}`;
    }
    case "quarter": {
      const q = (month - 1) / 3 + 1;
      return q > 1 ? `q${q}` : `q${q}\n'${year % 100}`;
    }
    case "year": {
      return `'${year % 100}`;
    }
  }
};

const StatBox = ({
  theme,
  unit,
  stats,
  onPress,
  onShowPoints,
}: {
  theme: any;
  unit: SubUnit;
  stats: Stats;
  onPress: () => void;
  onShowPoints: (() => void) | null;
}) => {
  return (
    <View style={{ position: "relative" }}>
      <Animated.View
        key="stats"
        entering={FadeInUp}
        exiting={FadeOutUp}
        style={{
          position: "absolute",
          top: 0,
          right: 0,
          left: 0,
          minHeight: 60,
          borderWidth: 1,
          borderColor: theme.outline,
          borderRadius: 8,
          padding: 8,
          backgroundColor: theme.surface,
          elevation: 1,
          flexDirection: "column",
          zIndex: 1,
        }}
      >
        <Pressable style={{ flex: 1 }} onPress={onPress}>
          <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
            <View style={{ flex: 1, minWidth: 100 }}>
              <Text style={{ color: theme.onSurface }} numberOfLines={1}>
                Count: {Math.round(stats.count)}
              </Text>
            </View>
            <View style={{ flex: 1, minWidth: 100 }}>
              <Text style={{ color: theme.onSurface }} numberOfLines={1}>
                Mean: {isFinite(stats.mean) ? renderLongFormValue(stats.mean, unit) : "-"}
              </Text>
            </View>
          </View>
          {stats.regression && (
            <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
              <View style={{ flex: 1, minWidth: 100 }}>
                <Text style={{ color: theme.onSurface }} numberOfLines={1}>
                  {/* The regression runs over day numbers, so a month is 30 of them */}
                  {`${stats.regression.slope >= 0 ? "+" : ""}${renderLongFormValue(stats.regression.slope * 30, unit)} per month`}
                </Text>
              </View>
            </View>
          )}
          {onShowPoints !== null && (
            <View style={{ flexDirection: "row", justifyContent: "flex-end" }}>
              <Pressable
                onPress={onShowPoints}
                accessibilityRole="button"
                style={{ paddingVertical: 4, paddingLeft: 12 }}
              >
                <Text style={{ color: theme.primary, fontWeight: "500" }}>Show points</Text>
              </Pressable>
            </View>
          )}
        </Pressable>
      </Animated.View>
    </View>
  );
};

const SelectedRangeBox = ({
  theme,
  selectedRange,
  index,
  view,
  cornerRadius,
}: {
  theme: any;
  selectedRange: { min: number; max: number };
  index: number;
  view: ViewDimensions;
  cornerRadius: number;
}) => {
  return (
    <View
      style={{
        position: "absolute",
        ...view,
        borderTopWidth: 1,
        borderBottomWidth: 1,
        borderRightWidth: index === selectedRange.min ? 1 : 0,
        borderLeftWidth: index === selectedRange.max ? 1 : 0,
        borderTopRightRadius: index === selectedRange.min ? cornerRadius : 0,
        borderBottomLeftRadius: index === selectedRange.max ? cornerRadius : 0,
        borderTopLeftRadius: index === selectedRange.max ? cornerRadius : 0,
        borderBottomRightRadius: index === selectedRange.min ? cornerRadius : 0,
        borderColor: theme.outline,
        borderWidth: 1,
        opacity: selectedRange.max >= index && selectedRange.min <= index ? 1 : 0,
      }}
    />
  );
};

type Stats = {
  regression: { slope: number; intercept: number } | null;
  mean: number;
  count: number;
};

const RegressionLine = ({
  theme,
  regression,
  day,
  view,
  weekStart,
  binSize,
}: {
  theme: any;
  regression: { slope: number; intercept: number };
  day: D.Day;
  view: ViewDimensions;
  weekStart: WeekStart;
  binSize: BinnableSize;
}) => {
  const x0 = binStart(binSize, day, -1, weekStart).value;
  const x1 = binStart(binSize, day, 1, weekStart).value;
  const y0 = view.yToPx(regression.intercept + regression.slope * x0);
  const y1 = view.yToPx(regression.intercept + regression.slope * x1);
  // The line runs from the previous bin's middle (y0) to the next one's (y1); this cell
  // shows its middle half, as a thin view turned to the line's slope. A plain view, as
  // separate Skia canvases, one per cell, did not always draw
  const dy = (y1 - y0) / 2;
  const length = Math.hypot(view.width, dy);
  return (
    <View style={{ position: "absolute", ...view, overflow: "hidden" }}>
      <View
        style={{
          position: "absolute",
          left: (view.width - length) / 2,
          top: (y0 + y1) / 2 - 1,
          width: length,
          height: 2,
          borderRadius: 1,
          backgroundColor: theme.outline,
          transform: [{ rotate: `${Math.atan2(dy, view.width)}rad` }],
        }}
      />
    </View>
  );
};

type ActivityChart = {
  height: number;
  graph: GraphProps;
  dataPoints: DataPoint[];
  activityUnit: Unit;
  tagGroups: TagGroup[];
  weekStart: WeekStart;
  theme: any;
  // Opens the points the selected bars count
  onShowPoints: (period: StatPeriod) => void;
};

const linearRegression = (values: { x: number; y: number }[]) => {
  const sum = (v: number[]) => v.reduce((acc, v) => acc + v, 0);
  const sx = sum(values.map((v) => v.x));
  const sy = sum(values.map((v) => v.y));
  const sxx = sum(values.map((v) => v.x * v.x));
  const syy = sum(values.map((v) => v.y * v.y));
  const sxy = sum(values.map((v) => v.x * v.y));
  const n = values.length;
  const slope = (n * sxy - sx * sy) / (n * sxx - sx * sx);
  const intercept = (sy - slope * sx) / n;
  return { slope, intercept };
};

const ActivityChart = ({
  height,
  graph,
  dataPoints,
  activityUnit,
  tagGroups,
  weekStart,
  theme,
  onShowPoints,
}: ActivityChart) => {
  const windowDimensions = useWindowDimensions();
  const palette = useThemePalette();
  const today = useToday();

  // Every item is stamped with its first day, so one starting after today has not begun
  // yet and is drawn faded, like a future day in the calendar
  const itemOpacity = (item: { day: D.Day }) => (D.compare(item.day, today) > 0 ? FUTURE_OPACITY : 1);

  const [selectedRange, setSelectedRange] = useState<{ min: number; max: number } | null>(null);

  const filteredValues: { date: ISODate; value: number; tags?: TagName[] }[] = dataPoints
    .map((dp: DataPoint) => ({
      date: dp.date,
      value: extractValue(dp, graph.filter, graph.subUnit, { unit: activityUnit, tagGroups }),
      tags: dp.tags,
    }))
    .filter((x) => x.value !== null) as { date: ISODate; value: number; tags?: TagName[] }[];

  // Bars split by the tags of the coloring group; box plots ignore it
  const colorGroup =
    graph.graphType === "box" ? null : (tagGroups.find((group) => group.uuid === graph.colorGroup) ?? null);
  const colorHow = colorHowOfGraph(graph.graphType);
  const segments = (item: { values: number[]; tags: (TagName[] | undefined)[] }) =>
    colorGroup === null
      ? undefined
      : colorShares(
          item.values.map((value, i) => ({ value, tags: item.tags[i] })),
          colorGroup,
          colorHow,
        ).map(({ tag, share }) => ({ share, color: shareColor(tag, colorGroup, palette, theme) }));

  let items: { day: D.Day; values: any[]; tags: (TagName[] | undefined)[]; nDays: number; dayIndex?: number }[];
  if (graph.binSize === "point") {
    items = [];
    let dayIndex = 0;
    let lastDate: ISODate | null = null;
    for (let i = 0; i < filteredValues.length; i++) {
      if (lastDate === null || lastDate !== filteredValues[i].date) {
        lastDate = filteredValues[i].date;
        dayIndex = 0;
      } else {
        dayIndex++;
      }
      items.push({
        day: dayFromISO(filteredValues[i].date),
        values: [filteredValues[i].value],
        tags: [filteredValues[i].tags],
        nDays: 1,
        dayIndex,
      });
    }
    items.reverse();
  } else {
    items = binTimeSeries(graph.binSize as BinnableSize, filteredValues, weekStart).reverse();
  }

  const unit: SubUnit = useMemo(() => {
    let unit: SubUnit;
    if (graph.graphType === "bar-count") {
      unit = { type: "count" };
    } else if (graph.graphType === "bar-daily-mean") {
      unit = { type: "percentage" };
    } else {
      switch (activityUnit.type) {
        case "none":
          unit = { type: "count" };
          break;
        case "single":
          unit = activityUnit.unit;
          break;
        case "multiple":
          unit = activityUnit.values.find((u) => u.name === graph.subUnit)?.unit ?? { type: "number", symbol: "n/a" };
          break;
      }
    }
    return unit;
  }, [graph.graphType, activityUnit, graph.subUnit]);

  let selectionStats: Stats | null = null;
  // The selected bars' days, at the graph's coarseness, for the data list
  const selectedPeriod =
    selectedRange === null
      ? null
      : selectionPeriod(
          graph.binSize,
          items.slice(selectedRange.min, selectedRange.max + 1).map((item) => item.day),
          weekStart,
        );
  if (selectedRange) {
    let rangeValues: { x: number; y: number }[] = [];
    let regression: { slope: number; intercept: number } | null = null;
    const rangeItems = items.slice(selectedRange.min, selectedRange.max + 1);
    switch (graph.graphType) {
      case "bar-daily-mean":
        rangeValues = rangeItems.map((item) => ({ x: item.day.value, y: (item.values.length * 100) / item.nDays }));
        break;
      case "bar-sum":
        rangeValues = rangeItems.map((item) => ({
          x: item.day.value,
          y: item.values.reduce((a: number, b: number) => a + b, 0),
        }));
        break;
      case "bar-count":
        rangeValues = rangeItems.map((item) => ({ x: item.day.value, y: item.values.length }));
        break;
      case "box":
        rangeValues = rangeItems.map((item) => item.values.map((y) => ({ x: item.day.value, y }))).flat();
        break;
    }
    if (isSummable(unit) && rangeItems.length >= 1 && graph.binSize !== "point") {
      const { slope, intercept } = linearRegression(rangeValues);
      if (isSummable(unit) && selectedRange.max - selectedRange.min >= 1 && isFinite(slope) && isFinite(intercept)) {
        regression = { slope, intercept };
      }
    }
    selectionStats = {
      regression: regression,
      mean: rangeValues.reduce((a, b) => a + b.y, 0) / rangeValues.length,
      count: rangeItems.reduce((a, b) => a + b.values.length, 0),
    };
  }

  let renderItem;
  let itemBoundingBox;
  switch (graph.graphType) {
    case "bar-count":
    case "bar-sum":
    case "bar-daily-mean": {
      let value: (item: any) => number | null;
      switch (graph.graphType) {
        case "bar-count":
          value = (item: any) => (item.values.length > 0 ? item.values.length : null);
          break;
        case "bar-sum":
          value = (item: any) =>
            item.values.length > 0 ? item.values.reduce((a: number, b: number) => a + b, 0) : null;
          break;
        case "bar-daily-mean":
          value = (item: any) => (item.values.reduce((a: number, b: number) => a + b, 0) / item.nDays) * 100;
          break;
      }
      renderItem = ({ item, index, view }: { item: any; index: number; view: ViewDimensions }) => (
        <>
          {selectedRange && (
            <SelectedRangeBox theme={theme} selectedRange={selectedRange} index={index} view={view} cornerRadius={4} />
          )}
          {selectionStats?.regression && graph.binSize !== "point" && (
            <RegressionLine
              theme={theme}
              regression={selectionStats.regression}
              day={item.day}
              weekStart={weekStart}
              binSize={graph.binSize}
              view={view}
            />
          )}
          <BarChart
            view={view}
            value={value(item)}
            unit={unit}
            color={theme.primary}
            fontScale={windowDimensions.fontScale}
            opacity={itemOpacity(item)}
            segments={segments(item)}
            // A colored bar is many colors, so its total is neutral
            labelColor={colorGroup === null ? theme.primary : theme.onSurface}
          />
        </>
      );
      itemBoundingBox = (item: any) => barBoundingBox(value(item), windowDimensions.fontScale);
      break;
    }
    case "box": {
      renderItem = ({ item, index, view }: { item: any; index: number; view: ViewDimensions }) => (
        <>
          {selectedRange && (
            <SelectedRangeBox theme={theme} selectedRange={selectedRange} index={index} view={view} cornerRadius={10} />
          )}
          {selectionStats?.regression && graph.binSize !== "point" && (
            <RegressionLine
              theme={theme}
              regression={selectionStats.regression}
              day={item.day}
              view={view}
              weekStart={weekStart}
              binSize={graph.binSize}
            />
          )}
          <BoxChart
            view={view}
            values={item.values}
            color={theme.primary}
            surfaceColor={theme.surface}
            opacity={itemOpacity(item)}
          />
        </>
      );
      itemBoundingBox = (item: any, itemWidthPx: number) =>
        item.values.length > 0
          ? {
              min: Math.min(...item.values),
              max: Math.max(...item.values),
              padMin: itemWidthPx / 2,
              padMax: itemWidthPx / 2,
            }
          : null;
      break;
    }
  }

  return (
    <>
      <FlatListChart
        height={height}
        unit={unit}
        gridLineColor={theme.onSurfaceVariant}
        items={items}
        renderItem={renderItem}
        itemBoundingBox={itemBoundingBox}
        itemLabel={(item) => xLabel(item.day, graph.binSize, item.dayIndex)}
        setSelectedRange={setSelectedRange}
      />
      {selectionStats && (
        <StatBox
          onPress={() => setSelectedRange(null)}
          theme={theme}
          unit={unit}
          stats={selectionStats}
          onShowPoints={selectedPeriod === null ? null : () => onShowPoints(selectedPeriod)}
        />
      )}
    </>
  );
};

const getStyles = (theme: any) =>
  StyleSheet.create({
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    container: {
      flex: 1,
      marginVertical: 15,
      paddingHorizontal: 4,
    },
    headerText: {
      fontSize: 16,
      color: theme.onSurface,
    },
  });

export default ActivityGraph;
