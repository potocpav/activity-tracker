import React, { Fragment, useContext, useState, useMemo } from "react";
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
import { binStart, binTimeSeries, formatDayRange } from "../../Model/Activity";
import { summarizeSelection, type SelectionSummary } from "../../Model/GraphSelection";
import { SelectedGraphContext } from "../../Model/SelectedGraph";
import { extractValue, isPointFilterActive, listFilterOf } from "../../Model/Filter";
import { selectionPeriod } from "../../Model/Period";
import { FilterButton } from "../FilterLabel";
import * as D from "../../Model/Date";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import SubUnitMenu from "../SubUnitMenu";
import DropdownMenu from "../DropdownMenu";
import RenameDialog from "../RenameDialog";
import { useAppTheme, useThemePalette, withAlpha, FUTURE_OPACITY } from "../../Model/Theme";
import FlatListChart, { BarChart, BoxChart, barBoundingBox, ViewDimensions } from "../Chart/FlatListChart";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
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
          title={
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
          }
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

// The words for a graph's bins, one and several
const binWords: Record<BinSize, [string, string]> = {
  point: ["point", "points"],
  day: ["day", "days"],
  week: ["week", "weeks"],
  month: ["month", "months"],
  quarter: ["quarter", "quarters"],
  year: ["year", "years"],
};

/**
 * What the selected bars add up to, floating above the graph's title over whatever is
 * above it, so it never hangs below the page's end and can grow (with a row per tag)
 * without moving the graph under the finger that selects.
 */
const SelectionBox = ({
  theme,
  unit,
  summary,
  period,
  binSize,
  group,
  palette,
  onClose,
  onShowPoints,
}: {
  theme: any;
  unit: SubUnit;
  summary: SelectionSummary;
  period: string;
  binSize: BinSize;
  group: TagGroup | null;
  palette: string[];
  onClose: () => void;
  onShowPoints: (() => void) | null;
}) => {
  const [one, several] = binWords[binSize];
  const value = (v: number) => renderLongFormValue(v, unit);
  const signed = (v: number) => (v > 0 ? "+" : "") + value(v);
  const strong = (text: string) => <Text style={{ fontWeight: "500" }}>{text}</Text>;
  const dot = <Text style={{ color: theme.onSurfaceVariant }}>{"  ·  "}</Text>;
  const pieces: React.ReactNode[] = [
    <Text key="points">
      {strong(String(summary.points))} {summary.points === 1 ? "point" : "points"}
    </Text>,
  ];
  if (summary.total !== null) pieces.push(<Text key="total">{strong(value(summary.total))} in all</Text>);
  if (summary.perBin !== null)
    pieces.push(
      <Text key="perBin">
        {strong(value(summary.perBin))} a {one}
      </Text>,
    );
  if (summary.mean !== null) pieces.push(<Text key="mean">mean {strong(value(summary.mean))}</Text>);
  if (summary.trend !== null)
    pieces.push(
      <Text key="trend">
        <MaterialCommunityIcons
          name={summary.trend > 0 ? "trending-up" : summary.trend < 0 ? "trending-down" : "trending-neutral"}
          size={15}
          color={theme.onSurface}
        />{" "}
        {strong(signed(summary.trend))} a {one}
      </Text>,
    );
  const rows = summary.rows;
  const showAmount = rows?.some((row) => row.amount !== null) ?? false;
  const showPerBin = rows?.some((row) => row.perBin !== null) ?? false;
  const cell = { flex: 1, textAlign: "right" as const, fontVariant: ["tabular-nums" as const] };
  const headerCell = { ...cell, fontSize: 12, color: theme.onSurfaceVariant };

  return (
    <Animated.View
      entering={FadeIn.duration(150)}
      exiting={FadeOut.duration(150)}
      // The card on a band of the page's background, spanning the screen's width (past
      // the graph's 4 px inset) and 8 px above and below it, which sets it off from whatever
      // it covers
      style={{
        position: "absolute",
        left: -4,
        right: -4,
        bottom: 0,
        paddingHorizontal: 4,
        paddingVertical: 8,
        // Partly see-through, so what it covers still shows, faintly
        backgroundColor: withAlpha(theme.background, 0.8),
      }}
    >
      <View
        style={{
          borderRadius: 12,
          // In black, an outline sets it off from what it covers
          borderWidth: theme.black ? 1 : 0,
          borderColor: theme.outlineVariant,
          // Opaque: it covers what is above the graph
          backgroundColor: theme.black ? theme.elevation2 : theme.elevation3,
          paddingLeft: 12,
          paddingRight: 4,
          paddingTop: 2,
          paddingBottom: 10,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          <Text style={{ flex: 1, fontSize: 14, fontWeight: "500", color: theme.onSurface }} numberOfLines={1}>
            {period}
            {binSize !== "point" && (
              <Text style={{ fontWeight: "400", color: theme.onSurfaceVariant }}>
                {"  ·  "}
                {summary.bins} {summary.bins === 1 ? one : several}
              </Text>
            )}
          </Text>
          {onShowPoints !== null && (
            <Pressable
              onPress={onShowPoints}
              accessibilityRole="button"
              accessibilityLabel="Show the points"
              style={styles.boxButton}
            >
              <MaterialCommunityIcons name="format-list-bulleted" size={22} color={theme.onSurface} />
            </Pressable>
          )}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Clear the selection"
            style={styles.boxButton}
          >
            <MaterialCommunityIcons name="close" size={22} color={theme.onSurface} />
          </Pressable>
        </View>
        <Text style={{ fontSize: 14, color: theme.onSurface, paddingRight: 8 }}>
          {pieces.flatMap((piece, k) => (k === 0 ? [piece] : [<Fragment key={k}>{dot}</Fragment>, piece]))}
        </Text>
        {rows !== null && group !== null && rows.length > 0 && (
          <View
            style={{
              marginTop: 8,
              paddingTop: 8,
              paddingRight: 8,
              gap: 6,
              borderTopWidth: StyleSheet.hairlineWidth,
              borderColor: theme.outlineVariant,
            }}
          >
            <View style={{ flexDirection: "row" }}>
              <Text style={{ ...headerCell, flex: 2, textAlign: "left" }} numberOfLines={1}>
                Tag
              </Text>
              <Text style={headerCell}>Points</Text>
              {showAmount && <Text style={headerCell}>Sum</Text>}
              {showPerBin && <Text style={headerCell}>A {one}</Text>}
              <Text style={headerCell}>Share</Text>
            </View>
            {rows.map((row) => (
              <View key={row.tag ?? "\u0000none"} style={{ flexDirection: "row", alignItems: "center" }}>
                <View style={{ flex: 2, flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <View
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 5,
                      backgroundColor: shareColor(row.tag, group, palette, theme),
                    }}
                  />
                  <Text style={{ flexShrink: 1, fontSize: 14, color: theme.onSurface }} numberOfLines={1}>
                    {row.tag ?? "No tag"}
                  </Text>
                </View>
                <Text style={[cell, { fontSize: 14, color: theme.onSurface }]}>{row.points}</Text>
                {showAmount && (
                  <Text style={[cell, { fontSize: 14, color: theme.onSurface }]} numberOfLines={1}>
                    {row.amount === null ? "" : value(row.amount)}
                  </Text>
                )}
                {showPerBin && (
                  <Text style={[cell, { fontSize: 14, color: theme.onSurface }]} numberOfLines={1}>
                    {row.perBin === null ? "" : value(row.perBin)}
                  </Text>
                )}
                <Text style={[cell, { fontSize: 14, color: theme.onSurface }]}>{Math.round(row.share * 100)} %</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </Animated.View>
  );
};

// The selection: a soft band behind the selected bars and their dates, rounded at its ends
const SelectionBand = ({
  color,
  selectedRange,
  index,
  view,
  labelHeight,
}: {
  color: string;
  selectedRange: { min: number; max: number };
  index: number;
  view: ViewDimensions;
  labelHeight: number;
}) => {
  if (index < selectedRange.min || index > selectedRange.max) return null;
  // The newest bar is index 0, drawn rightmost
  const right = index === selectedRange.min ? 8 : 0;
  const left = index === selectedRange.max ? 8 : 0;
  return (
    <View
      style={{
        position: "absolute",
        left: 0,
        top: 0,
        width: view.width,
        height: view.height + labelHeight,
        backgroundColor: color,
        borderTopRightRadius: right,
        borderBottomRightRadius: right,
        borderTopLeftRadius: left,
        borderBottomLeftRadius: left,
      }}
    />
  );
};

const RegressionLine = ({
  theme,
  regression,
  day,
  view,
  weekStart,
  binSize,
  selected,
}: {
  theme: any;
  regression: { slope: number; intercept: number };
  day: D.Day;
  view: ViewDimensions;
  weekStart: WeekStart;
  binSize: BinnableSize;
  // Over the selection the line is solid; beyond it, where it is extrapolated, dashed
  selected: boolean;
}) => {
  const x0 = binStart(binSize, day, -1, weekStart).value;
  const x1 = binStart(binSize, day, 1, weekStart).value;
  const y0 = view.yToPx(regression.intercept + regression.slope * x0);
  const y1 = view.yToPx(regression.intercept + regression.slope * x1);
  // The line runs from the previous bin's middle (y0) to the next one's (y1); this cell
  // shows its middle half, as a thin view turned to the line's slope. Plain views, as
  // separate Skia canvases, one per cell, did not always draw. A dashed piece has two
  // dashes, each a quarter of it, so the dashes run on evenly from cell to cell
  const dy = (y1 - y0) / 2;
  const length = Math.hypot(view.width, dy);
  // Placed by its transform alone: layout rounds each cell's piece to whole pixels on its
  // own, which set neighboring pieces a pixel apart, while a transform keeps the fraction
  const line = {
    position: "absolute" as const,
    left: 0,
    top: 0,
    width: length,
    height: 2,
    transform: [
      { translateX: (view.width - length) / 2 },
      { translateY: (y0 + y1) / 2 - 1 },
      { rotate: `${Math.atan2(dy, view.width)}rad` },
    ],
  };
  const dash = (left: number) => ({
    position: "absolute" as const,
    left,
    top: 0.25,
    width: length / 4,
    height: 1.5,
    borderRadius: 1,
    backgroundColor: theme.onSurface,
  });
  return (
    <View style={{ position: "absolute", ...view, overflow: "hidden" }}>
      {selected ? (
        <View style={[line, { borderRadius: 1, backgroundColor: theme.onSurface }]} />
      ) : (
        <View style={[line, { opacity: 0.6 }]}>
          <View style={dash(0)} />
          <View style={dash(length / 2)} />
        </View>
      )}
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
  // The graph's title row, which the selection's box floats above
  title: React.ReactNode;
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
  title,
}: ActivityChart) => {
  const windowDimensions = useWindowDimensions();
  const palette = useThemePalette();
  const today = useToday();

  // Every item is stamped with its first day, so one starting after today has not begun
  // yet and is drawn faded, like a future day in the calendar
  const itemOpacity = (item: { day: D.Day }) => (D.compare(item.day, today) > 0 ? FUTURE_OPACITY : 1);

  const [ownRange, setOwnRange] = useState<{ min: number; max: number } | null>(null);
  // Another graph's selection clears this one's
  const selectedGraph = useContext(SelectedGraphContext);
  const selectedRange = selectedGraph.selected === null || selectedGraph.selected === graph.uuid ? ownRange : null;
  // ... for good: it doesn't come back when that one's selection ends
  React.useEffect(() => {
    if (selectedGraph.selected !== null && selectedGraph.selected !== graph.uuid) setOwnRange(null);
  }, [selectedGraph.selected]);
  const setSelectedRange = (range: { min: number; max: number } | null) => {
    setOwnRange(range);
    if (range !== null) selectedGraph.setSelected(graph.uuid);
    else if (selectedGraph.selected === graph.uuid) selectedGraph.setSelected(null);
  };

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

  // The selected bars' days, at the graph's coarseness, for the data list
  const selectedPeriod =
    selectedRange === null
      ? null
      : selectionPeriod(
          graph.binSize,
          items.slice(selectedRange.min, selectedRange.max + 1).map((item) => item.day),
          weekStart,
        );
  const selectedItems = selectedRange === null ? [] : items.slice(selectedRange.min, selectedRange.max + 1);
  const summary: SelectionSummary | null =
    selectedRange === null
      ? null
      : summarizeSelection(selectedItems, graph.graphType, graph.binSize, colorGroup, isSummable(unit));
  const regression = summary?.regression ?? null;
  const inSelection = (index: number) =>
    selectedRange !== null && index >= selectedRange.min && index <= selectedRange.max;
  // Outside a selection the bars fade, so that the selected ones stand out
  const selectionOpacity = (index: number) => (selectedRange === null || inSelection(index) ? 1 : 0.35);
  // A colored graph's band is neutral: the activity's color would be one more color among the tags'
  const bandColor = colorGroup === null ? withAlpha(theme.primary, 0.14) : withAlpha(theme.onSurface, 0.08);
  const labelHeight = 20 * windowDimensions.fontScale;
  // The days the selection spans, from its first bar's first day to its last bar's last
  const selectionDays = (() => {
    if (selectedItems.length === 0) return "";
    const first = selectedItems[selectedItems.length - 1].day;
    const lastStart = selectedItems[0].day;
    const last =
      graph.binSize === "point"
        ? lastStart
        : D.add(-1, binStart(graph.binSize as BinnableSize, lastStart, 1, weekStart));
    return formatDayRange(first, last, today);
  })();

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
            <SelectionBand
              color={bandColor}
              selectedRange={selectedRange}
              index={index}
              view={view}
              labelHeight={labelHeight}
            />
          )}
          {regression && graph.binSize !== "point" && (
            <RegressionLine
              theme={theme}
              selected={inSelection(index)}
              regression={regression}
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
            opacity={itemOpacity(item) * selectionOpacity(index)}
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
            <SelectionBand
              color={bandColor}
              selectedRange={selectedRange}
              index={index}
              view={view}
              labelHeight={labelHeight}
            />
          )}
          {regression && graph.binSize !== "point" && (
            <RegressionLine
              theme={theme}
              selected={inSelection(index)}
              regression={regression}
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
            opacity={itemOpacity(item) * selectionOpacity(index)}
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
      {/* Holds the selection's box, which grows upward from the title */}
      <View style={{ zIndex: 1 }}>
        {summary !== null && (
          <SelectionBox
            theme={theme}
            unit={unit}
            summary={summary}
            period={selectionDays}
            binSize={graph.binSize}
            group={colorGroup}
            palette={palette}
            onClose={() => setSelectedRange(null)}
            onShowPoints={selectedPeriod === null ? null : () => onShowPoints(selectedPeriod)}
          />
        )}
      </View>
      {title}
      <FlatListChart
        height={height}
        unit={unit}
        gridLineColor={theme.onSurfaceVariant}
        items={items}
        renderItem={renderItem}
        itemBoundingBox={itemBoundingBox}
        itemLabel={(item) => xLabel(item.day, graph.binSize, item.dayIndex)}
        setSelectedRange={setSelectedRange}
        selectedRange={selectedRange}
        highlightColor={colorGroup === null ? theme.primary : theme.onSurface}
      />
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

const styles = StyleSheet.create({
  boxButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});

export default ActivityGraph;
