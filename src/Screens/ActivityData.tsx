import React, { useState, ReactElement } from "react";
import { StyleSheet, Text, View, SectionList, Alert, BackHandler } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import useStore from "../Model/Store";
import { useShallow } from "zustand/react/shallow";
import {
  DataFilter,
  DataPoint,
  ActivityType,
  Tag,
  ISODate,
  dayFromISO,
  State,
  dayToISO,
  isDataFilterActive,
  defaultDataFilter,
  isDataSortActive,
} from "../Model/StoreTypes";
import { filterDataPoints, formatDate } from "../Model/Activity";
import { periodLabel } from "../Model/Period";
import { RenderTags } from "../Components/Tags";
import { renderLongFormValue } from "../Model/Unit";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useThemePalette, withAlpha } from "../Model/Theme";
import { useAppTheme } from "../Model/Theme";
import { SafeAreaView } from "react-native-safe-area-context";
import { SystemBars } from "../Components/SystemBars";
import EmptyPagePlaceholder from "../Components/EmptyPagePlaceholder";
import { FilterLabel } from "../Components/FilterLabel";
import { allTags, requiredTags } from "../Model/Tags";
import Inset from "../Components/SafeAreaInset";
import { ButtonRow, DeleteIcon, Button, Divider } from "../Components/Element";
import { Gesture, GestureDetector, Pressable } from "react-native-gesture-handler";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
  withSpring,
  cancelAnimation,
  ReduceMotion,
  LinearTransition,
} from "react-native-reanimated";
import { scheduleOnRN } from "react-native-worklets";
import { useToday } from "../Model/useToday";
import { withActivityLock } from "../Components/LockedActivity";

type ActivityDataProps = {
  navigation: any;
  route: any;
};

const ITEM_HEIGHT = 60;

export const DataPointContainer = (props: {
  children: React.ReactNode;
  onDelete?: () => void;
  onPress?: () => void;
  onLongPress?: () => void;
  selected: boolean;
  // In selection mode a card shows a circle, filled and checked when it is selected
  selectMode?: boolean;
  enableSwipeToDelete: boolean;
  style?: any;
  theme: any;
}) => {
  const position = useSharedValue(0);
  const isPanning = useSharedValue(false);
  const THRESHOLD = 200;
  const TOLERANCE = 10;
  const onDelete = props.onDelete;

  const panGesture = Gesture.Pan()
    .enabled(props.enableSwipeToDelete)
    .activeOffsetX([-TOLERANCE, TOLERANCE])
    .failOffsetY([-TOLERANCE, TOLERANCE])
    .onStart((e) => {
      position.set(e.translationX);
      isPanning.set(true);
    })
    .onUpdate((e) => {
      position.set(e.translationX);
    })
    .onEnd((event) => {
      position.set(
        withDecay({
          velocity: event.velocityX,
          rubberBandEffect: true,
          reduceMotion: ReduceMotion.Never,
          clamp: [0, 0],
        }),
      );
      isPanning.set(false);
    });

  useAnimatedReaction(
    () => ({
      position: position.value,
      isPanning: isPanning.value,
    }),
    (value, oldValue) => {
      if (
        Math.abs(value.position) > THRESHOLD &&
        ((Math.abs(oldValue?.position ?? 0) <= THRESHOLD && !value.isPanning) ||
          (!value.isPanning && oldValue?.isPanning))
      ) {
        if (onDelete) {
          cancelAnimation(position);
          position.set(withSpring(1000 * Math.sign(value.position)));
          scheduleOnRN(onDelete);
        }
      }
    },
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: position.value }],
  }));

  const theme = props.theme;
  // A selected card is outlined and tinted in the activity's color. In the black theme
  // every card has an outline, as its fill is the background's
  const borderWidth = props.selected ? 2 : theme.black ? 1 : 0;
  const pressableChildren = (
    <Pressable
      onPress={props.onPress}
      onLongPress={props.onLongPress}
      android_ripple={{ color: theme.primary, foreground: true }}
      style={[
        {
          paddingVertical: 10 - borderWidth,
          paddingHorizontal: 12 - borderWidth,
          backgroundColor: props.selected
            ? withAlpha(theme.primary, theme.variant === "light" ? 0.12 : 0.16)
            : theme.black
              ? theme.background
              : theme.elevation2,
          marginHorizontal: 8,
          marginVertical: 4,
          borderRadius: 12,
          overflow: "hidden",
          borderWidth,
          borderColor: props.selected ? theme.primary : theme.outlineVariant,
        },
        props.style,
      ]}
    >
      {props.selectMode ? (
        <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}>
          <View style={{ flex: 1, minWidth: 0 }}>{props.children}</View>
          <SelectionMark selected={props.selected} theme={theme} />
        </View>
      ) : (
        props.children
      )}
    </Pressable>
  );

  if (props.onDelete) {
    return (
      <GestureDetector gesture={panGesture}>
        <Animated.View style={animatedStyle} layout={LinearTransition}>
          {pressableChildren}
        </Animated.View>
      </GestureDetector>
    );
  } else {
    return pressableChildren;
  }
};

const SelectionMark = ({ selected, theme }: { selected: boolean; theme: any }) =>
  selected ? (
    <View
      accessibilityLabel="Selected"
      style={{
        width: 24,
        height: 24,
        borderRadius: 12,
        backgroundColor: theme.primary,
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <MaterialCommunityIcons
        name="check-bold"
        size={16}
        color={theme.variant === "light" ? "#FFFFFF" : theme.background}
      />
    </View>
  ) : (
    <View
      accessibilityLabel="Not selected"
      style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: theme.onSurfaceVariant }}
    />
  );

export const DataPointCardMultiContainer = (props: {
  children: React.ReactNode[];
  tags: ReactElement<any, any> | undefined;
  note: React.ReactNode | undefined;
  theme: any;
  onPress?: () => void;
  onDelete?: () => void;
  onLongPress?: () => void;
  style?: any;
  selected: boolean;
  selectMode: boolean;
  enableSwipeToDelete: boolean;
}) => {
  return (
    <DataPointContainer
      onPress={props.onPress}
      onLongPress={props.onLongPress}
      onDelete={props.onDelete}
      theme={props.theme}
      style={props.style}
      selected={props.selected}
      selectMode={props.selectMode}
      enableSwipeToDelete={props.enableSwipeToDelete}
    >
      <View style={{ gap: 4 }}>
        <View
          key="children"
          style={{ flexDirection: "row", gap: 6, alignItems: "flex-start", justifyContent: "space-between" }}
        >
          {props.children}
        </View>
        {(props.tags || props.note) && <Divider key="divider" />}
        {props.tags && (
          <View key="tags" style={{ marginHorizontal: 0, marginTop: 1 }}>
            {props.tags}
          </View>
        )}
        {props.note && (
          <View key="note" style={{ marginHorizontal: 5 }}>
            {props.note}
          </View>
        )}
      </View>
    </DataPointContainer>
  );
};

export const DataPointCardSingleContainer = (props: {
  variant: "single" | "no-value";
  children: React.ReactNode;
  tags: ReactElement<any, any> | undefined;
  note: React.ReactNode | undefined;
  theme: any;
  onPress?: () => void;
  onLongPress?: () => void;
  onDelete?: () => void;
  style?: any;
  selected: boolean;
  selectMode: boolean;
  enableSwipeToDelete: boolean;
}) => {
  return (
    <DataPointContainer
      onPress={props.onPress}
      onLongPress={props.onLongPress}
      onDelete={props.onDelete}
      theme={props.theme}
      style={props.style}
      selected={props.selected}
      selectMode={props.selectMode}
      enableSwipeToDelete={props.enableSwipeToDelete}
    >
      <View style={{ flexDirection: "row", gap: 6, alignItems: "flex-start", justifyContent: "space-between" }}>
        <View
          key="children"
          style={{
            width: props.variant === "single" ? ITEM_HEIGHT * 1.6 : ITEM_HEIGHT * 0.8,
            flexDirection: "row",
            gap: 6,
            alignItems: "flex-start",
            justifyContent: "space-between",
          }}
        >
          {props.children}
        </View>
        <View key="divider" style={{ width: 0.5, height: "100%", backgroundColor: props.theme.outline }} />
        <View key="content" style={{ flex: 1, gap: 6, justifyContent: "space-between" }}>
          {props.tags && (
            <View key="tags" style={{}}>
              {props.tags}
            </View>
          )}
          {props.note && (
            <View key="note" style={{ marginHorizontal: 5 }}>
              {props.note}
            </View>
          )}
        </View>
      </View>
    </DataPointContainer>
  );
};

export const LabeledValue = (props: { label: string; children: React.ReactNode; theme: any }) => {
  return (
    <View key={props.label} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
      {props.children}
      <Text style={{ color: props.theme.onSurfaceVariant, fontSize: 12, textAlign: "center" }}>{props.label}</Text>
    </View>
  );
};

export const TextValue = (props: { children: string; theme: any }) => {
  return <Text style={{ color: props.theme.onSurface, fontSize: 20, fontWeight: "500" }}>{props.children}</Text>;
};

export const DataPointCard = ({
  activityUuid,
  i,
  repNumber = undefined,
  navigation,
  selectModeActive,
  isSelected,
  toggleSelection,
  enableSwipeToDelete,
}: {
  activityUuid: string;
  i: number;
  repNumber?: number;
  navigation: any;
  selectModeActive: boolean;
  isSelected: boolean;
  toggleSelection: (uuids: string[]) => void;
  enableSwipeToDelete: boolean;
}) => {
  const { dataPoint, tagGroups, unit, color } = useStore(
    useShallow((state: State) => {
      const activity = state.activities[activityUuid];
      return {
        dataPoint: activity.dataPoints[i],
        tagGroups: activity.tagGroups,
        unit: activity.unit,
        color: activity.color,
      };
    }),
  );
  const theme = useAppTheme(color);
  const palette = useThemePalette();
  const deleteActivityDataPoint = useStore((state: any) => state.deleteActivityDataPoint);

  const toggleThisSelection = () => toggleSelection([dataPoint.uuid]);

  const tags = dataPoint.tags && (
    <RenderTags
      tags={allTags(tagGroups).filter((t: Tag) => (dataPoint.tags ?? []).includes(t.name))}
      theme={theme}
      palette={palette}
    />
  );

  const note = dataPoint.note && <Text style={{ color: theme.onSurface }}>{dataPoint.note}</Text>;

  const onPress = () => {
    if (selectModeActive) {
      toggleThisSelection();
    } else {
      navigation.navigate("EditDataPoint", { activityUuid, inputData: { type: "edit", uuids: [dataPoint.uuid] } });
    }
  };

  const deleteDataPoint = () => deleteActivityDataPoint(activityUuid, i);

  const renderSingleValue = () => (
    <DataPointCardSingleContainer
      variant={unit.type === "none" ? "no-value" : "single"}
      onPress={onPress}
      onLongPress={toggleThisSelection}
      onDelete={deleteDataPoint}
      tags={tags}
      note={note}
      theme={theme}
      selected={isSelected}
      selectMode={selectModeActive}
      enableSwipeToDelete={enableSwipeToDelete}
    >
      <LabeledValue label="Value" theme={theme}>
        <TextValue theme={theme}>
          {typeof dataPoint.value === "number" && unit.type === "single"
            ? renderLongFormValue(dataPoint.value, unit.unit)
            : "✓"}
        </TextValue>
      </LabeledValue>
    </DataPointCardSingleContainer>
  );

  const renderMultipleValues = () => {
    let renderedValues: React.ReactNode[] = [];

    if (repNumber !== undefined) {
      renderedValues.push(
        <LabeledValue key="__rep__" label="Rep" theme={theme}>
          <TextValue theme={theme}>{repNumber.toString()}</TextValue>
        </LabeledValue>,
      );
    }
    if (unit.type === "multiple") {
      unit.values.forEach(({ name, unit }) => {
        const value = (dataPoint.value as any)[name];
        const renderedValue = value !== undefined ? renderLongFormValue(value, unit) : "-";
        renderedValues.push(
          <LabeledValue key={name} label={name} theme={theme}>
            <TextValue theme={theme}>{renderedValue}</TextValue>
          </LabeledValue>,
        );
      });
    }
    return (
      <DataPointCardMultiContainer
        onPress={onPress}
        onLongPress={toggleThisSelection}
        onDelete={deleteDataPoint}
        tags={tags}
        note={note}
        theme={theme}
        selected={isSelected}
        selectMode={selectModeActive}
        enableSwipeToDelete={enableSwipeToDelete}
      >
        {renderedValues}
      </DataPointCardMultiContainer>
    );
  };

  switch (unit.type) {
    case "none":
      return renderSingleValue();
    case "single":
      return renderSingleValue();
    case "multiple":
      return renderMultipleValues();
  }
};

const DataPointSectionHeader = ({
  date,
  toggleStatus,
  selectMode,
  uuids,
  theme,
  toggleSelection,
}: {
  date: ISODate;
  toggleStatus: "none" | "some" | "all";
  selectMode: boolean;
  uuids: string[];
  theme: any;
  toggleSelection: (uuids: string[]) => void;
}) => {
  // In selection mode, a checkbox for the whole day: empty, partly or fully selected
  const toggleIcon: keyof typeof MaterialCommunityIcons.glyphMap =
    toggleStatus === "all" ? "checkbox-marked" : toggleStatus === "some" ? "minus-box" : "checkbox-blank-outline";
  const styles = getStyles(theme);
  return (
    <View style={styles.sectionHeader}>
      <Text style={styles.sectionDate}>{formatDate(dayFromISO(date))}</Text>
      {/* Kept without its icon for a day of a single point, whose own check does the same,
          so that the header keeps its height */}
      <Button onPress={() => uuids.length > 1 && toggleSelection(uuids)} style={{ paddingVertical: 0, height: 26 }}>
        {selectMode && uuids.length > 1 ? (
          <MaterialCommunityIcons
            name={toggleIcon}
            size={24}
            color={toggleStatus === "none" ? theme.onSurfaceVariant : theme.primary}
          />
        ) : (
          <></>
        )}
      </Button>
    </View>
  );
};

const ActivityData = ({ navigation, route }: ActivityDataProps) => {
  // A list opened with a filter of its own (from a calendar day, a graph selection, ...)
  // uses it instead of the activity's saved one, and never saves it
  const { activityUuid, filter: temporaryFilter }: { activityUuid: string; filter?: DataFilter } = route.params;
  const activity: ActivityType = useStore((state: State) => state.activities[activityUuid]);
  const weekStart = useStore((state: State) => state.weekStart);
  const deleteActivityDataPoints = useStore((state: any) => state.deleteActivityDataPoints);
  const theme = useAppTheme(activity.color);
  const [selectedPointUuids, setSelectedPointUuids] = useState<string[]>([]);
  const selectModeActive = selectedPointUuids.length > 0;
  // Saving or deleting the selected points ends the selection
  const dataPoints = useStore((state: State) => state.activities[activityUuid].dataPoints);
  React.useEffect(() => {
    setSelectedPointUuids([]);
  }, [dataPoints]);
  const today = useToday();

  const styles = getStyles(theme);

  // Which points are listed, and in what order, is the activity's persisted filter,
  // edited on the `EditFilter` screen, unless the list came with a filter of its own
  const filter = temporaryFilter ?? activity.dataFilter;
  const setActivityDataFilter = useStore((state: any) => state.setActivityDataFilter);
  const setFilter = (next: DataFilter) =>
    temporaryFilter !== undefined ? navigation.setParams({ filter: next }) : setActivityDataFilter(activity.uuid, next);
  // A list of one day, as a calendar day opens it, is titled by the day and adds points to it
  const day: ISODate | undefined =
    filter.period.type === "absolute" && filter.period.unit === "day" && filter.period.from === filter.period.to
      ? filter.period.from
      : undefined;
  const filterActive = isDataFilterActive(filter) || isDataSortActive(filter);
  const startingTags = requiredTags(filter.tagFilters);

  const filteredDataPoints: [DataPoint, number][] = filterDataPoints(
    activity.dataPoints,
    activity,
    filter,
    today,
    weekStart,
  );

  const toggleSelection = (uuids: string[]) => {
    // If all `uuids` are selected, deselect them; otherwise select the rest of them
    setSelectedPointUuids((selectedPointUuids: string[]): string[] => {
      const unselected = uuids.filter((uuid) => !selectedPointUuids.includes(uuid));
      if (unselected.length === 0) {
        return selectedPointUuids.filter((u) => !uuids.includes(u));
      } else {
        return [...selectedPointUuids, ...unselected];
      }
    });
  };

  let sections = filteredDataPoints.reduce((acc: any, [dataPoint, i]) => {
    const lastDate = acc[acc.length - 1]?.date ?? null;
    const newPoint = {
      dataPoint,
      index: i,
      selected: selectModeActive ? selectedPointUuids.includes(dataPoint.uuid) : false,
    };
    if (lastDate && dataPoint.date === lastDate) {
      acc[acc.length - 1].data.push(newPoint);
    } else {
      acc.push({
        date: dataPoint.date,
        toggleStatus: "none",
        data: [newPoint],
      });
    }
    return acc;
  }, []);

  // update selected section selection status
  if (selectModeActive) {
    sections.forEach((section: any) => {
      let numSelected = section.data.filter((item: any) => item.selected).length;
      section.toggleStatus = numSelected === section.data.length ? "all" : numSelected > 0 ? "some" : "none";
    });
  }

  // Android back button behavior with selection active
  useFocusEffect(
    React.useCallback(() => {
      const onBackPress = () => {
        if (selectModeActive) {
          setSelectedPointUuids([]);
          return true;
        } else {
          return false;
        }
      };

      const subscription = BackHandler.addEventListener("hardwareBackPress", onBackPress);

      return () => subscription.remove();
    }, [selectModeActive]),
  );

  React.useEffect(() => {
    const normalButtons = () => (
      <ButtonRow>
        {filteredDataPoints.length > 0 && day && (
          <Button
            onPress={() => {
              Alert.alert("Delete all listed data?", "This action cannot be undone.", [
                {
                  text: "Cancel",
                  style: "cancel",
                },
                {
                  text: "Delete",
                  style: "destructive",
                  onPress: () => {
                    deleteActivityDataPoints(
                      activityUuid,
                      filteredDataPoints.map(([_, i]) => i),
                    );
                  },
                },
              ]);
            }}
          >
            <DeleteIcon color={theme.onHeader} />
          </Button>
        )}
        <Button
          onPress={() =>
            navigation.navigate("EditFilter", {
              activityUuid,
              target: {
                type: "data",
                temporary: temporaryFilter === undefined ? undefined : { filter: temporaryFilter, routeKey: route.key },
              },
            })
          }
        >
          <MaterialCommunityIcons
            name={filterActive ? "filter" : "filter-outline"}
            size={24}
            // In the light theme the header itself wears the activity's color
            color={filterActive && theme.header !== theme.primary ? theme.primary : theme.onHeader}
          />
        </Button>
        <Button
          onPress={() =>
            navigation.navigate("EditDataPoint", {
              activityUuid,
              inputData: { type: "new", dataPoint: { date: day ?? dayToISO(today), tags: startingTags } },
            })
          }
        >
          <MaterialCommunityIcons name="plus" size={26} color={theme.onHeader} />
        </Button>
      </ButtonRow>
    );

    const selectModeButtons = () => (
      <ButtonRow>
        <Button
          onPress={() =>
            navigation.navigate("EditDataPoint", {
              activityUuid,
              inputData: { type: "edit", uuids: selectedPointUuids },
            })
          }
        >
          <MaterialCommunityIcons name="pencil" size={24} color={theme.onHeader} />
        </Button>
        {filteredDataPoints.length > selectedPointUuids.length && (
          <Button
            onPress={() => setSelectedPointUuids(filteredDataPoints.map(([_, i]) => activity.dataPoints[i].uuid))}
          >
            <MaterialCommunityIcons name="minus-box" size={24} color={theme.onHeader} />
          </Button>
        )}
        <Button onPress={() => setSelectedPointUuids([])}>
          <MaterialCommunityIcons name="close" size={24} color={theme.onHeader} />
        </Button>
      </ButtonRow>
    );

    navigation.setOptions({
      title: day
        ? formatDate(dayFromISO(day))
        : selectModeActive
          ? selectedPointUuids.length + " selected"
          : pointCount(filteredDataPoints.length, activity.dataPoints.length),
      headerStyle: { backgroundColor: theme.header },
      headerTintColor: theme.onHeader,
      headerBackVisible: !selectModeActive,
      headerRight: selectModeActive ? selectModeButtons : normalButtons,
    });
  }, [navigation, theme, activity, filter, day, filterActive, selectModeActive, selectedPointUuids, today]);

  return (
    <SafeAreaView style={[styles.container]} edges={["left", "right"]}>
      <SystemBars style={{ statusBar: "light", navigationBar: theme.variant == "light" ? "dark" : "light" }} />
      {isDataFilterActive(filter) && (
        <FilterLabel
          activity={activity}
          filter={filter}
          theme={theme}
          periodLabel={filter.period.type !== "all" ? periodLabel(filter.period, weekStart) : null}
          // Clears the filter and the sort order, as the filter screen's clear button does
          onClear={() => setFilter(defaultDataFilter())}
        />
      )}
      {sections.length === 0 ? (
        <EmptyPagePlaceholder
          title="No data"
          subtext={
            isDataFilterActive(filter) && activity.dataPoints.length > 0
              ? "No data point matches the filter"
              : "Tap the + button to create a data point"
          }
        />
      ) : (
        <SectionList
          style={styles.scrollView}
          sections={sections}
          keyExtractor={(item) => item.dataPoint.uuid}
          windowSize={11}
          ListFooterComponent={() => <Inset type="bottom" />}
          renderSectionHeader={({ section: { date, toggleStatus, data } }) => (
            <DataPointSectionHeader
              date={date as ISODate}
              toggleStatus={toggleStatus}
              selectMode={selectModeActive}
              uuids={data.map((item: any) => item.dataPoint.uuid)}
              theme={theme}
              toggleSelection={toggleSelection}
            />
          )}
          renderItem={({ item: item }) => (
            <DataPointCard
              activityUuid={activityUuid}
              i={item.index}
              navigation={navigation}
              selectModeActive={selectModeActive}
              isSelected={item.selected}
              toggleSelection={toggleSelection}
              enableSwipeToDelete={false}
            />
          )}
        />
      )}
    </SafeAreaView>
  );
};

// "12 Points", or "5/12 Points" when the filter hides some
const pointCount = (shown: number, total: number) =>
  `${shown === total ? "" : `${shown}/`}${total} ${total === 1 ? "Point" : "Points"}`;

const getStyles = (theme: any) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    sectionHeader: {
      // Lined up with the cards' contents
      paddingLeft: 20,
      paddingTop: 8,
      paddingBottom: 2,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    sectionDate: {
      color: theme.onSurfaceVariant,
      fontSize: 13,
      fontWeight: "500",
      letterSpacing: 0.2,
    },
    headerMenu: {
      paddingHorizontal: 10,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "flex-start",

      backgroundColor: theme.elevation2,
      elevation: 2,
      borderRadius: 2,
      marginBottom: 2,
    },
    scrollView: {
      flex: 1,
    },
    listContainer: {
      padding: 2,
    },
    activityCard: {
      padding: 4,
      backgroundColor: theme.elevation2,
      margin: 4,
      borderRadius: 15,
      elevation: 2,
    },
  });

export default withActivityLock(ActivityData);
