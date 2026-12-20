import React from "react";
import { KeyboardAvoidingView, ScrollView, Text } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { SafeAreaView } from "react-native-safe-area-context";
import { SystemBars } from "../Components/SystemBars";
import useStore from "../Model/Store";
import { CommonActions } from "@react-navigation/native";
import { ActivityType, DataFilter, State, defaultDataFilter } from "../Model/StoreTypes";
import { filterDataPoints } from "../Model/Activity";
import { pointFilterOf } from "../Model/Filter";
import { subUnitFor } from "../Model/DefaultActivity";
import FilterEditor from "../Components/FilterEditor";
import FilterActions from "../Components/FilterActions";
import { Button, ButtonRow, CheckButton } from "../Components/Element";
import { useAppTheme } from "../Model/Theme";
import { useToday } from "../Model/useToday";
import { withActivityLock } from "../Components/LockedActivity";

/**
 * Whose filter the screen edits: the data list's, a graph's or a calendar's. A data list
 * opened with a filter of its own (from a calendar day, a graph selection, ...) passes it
 * as `temporary`, with the key of its route: the edited filter goes back to that list
 * and is never saved.
 */
export type FilterTarget =
  | { type: "data"; temporary?: { filter: DataFilter; routeKey: string } }
  | { type: "graph"; index: number }
  | { type: "calendar"; index: number };

/**
 * Edits a filter. The data list's has a sort order and a period; a graph's or calendar's
 * only says which points count, so those sections are left out.
 */
const EditFilter = ({ navigation, route }: { navigation: any; route: any }) => {
  const { activityUuid, target = { type: "data" } }: { activityUuid: string; target?: FilterTarget } = route.params;
  const temporary = target.type === "data" ? target.temporary : undefined;
  const activity: ActivityType = useStore((state: State) => state.activities[activityUuid]);
  const weekStart = useStore((state: State) => state.weekStart);
  const setActivityDataFilter = useStore((state: any) => state.setActivityDataFilter);
  const setActivityGraph = useStore((state: any) => state.setActivityGraph);
  const setActivityCalendar = useStore((state: any) => state.setActivityCalendar);
  const theme = useAppTheme(activity.color);
  const today = useToday();

  const item =
    target.type === "graph"
      ? activity.graphs[target.index]
      : target.type === "calendar"
        ? activity.calendars[target.index]
        : null;
  const isData = target.type === "data";

  const initial = (): DataFilter =>
    item === null
      ? (temporary?.filter ?? activity.dataFilter)
      : { ...defaultDataFilter(), ...(item && pointFilterOf(item.filter)) };
  const [input, setInput] = React.useState<DataFilter>(initial);

  // What the filter would count, so the user sees it bite before applying it. A graph or
  // calendar counts its points over all time.
  const counted: DataFilter = isData ? input : { ...input, period: { type: "all" } };
  const nListed = filterDataPoints(activity.dataPoints, activity, counted, today, weekStart).length;

  const apply = (filter: DataFilter) => {
    if (temporary !== undefined) {
      navigation.dispatch({ ...CommonActions.setParams({ filter }), source: temporary.routeKey });
    } else if (target.type === "data") {
      setActivityDataFilter(activityUuid, filter);
    } else if (target.type === "graph") {
      setActivityGraph(activityUuid, target.index, { ...activity.graphs[target.index], filter: pointFilterOf(filter) });
    } else {
      setActivityCalendar(activityUuid, target.index, {
        ...activity.calendars[target.index],
        filter: pointFilterOf(filter),
      });
    }
    navigation.goBack();
  };

  const handleApply = () => apply(input);

  // Clears the filter and leaves, as applying an empty filter would
  const handleReset = () => {
    const reset = defaultDataFilter();
    // Reset leaves alone what this screen doesn't show
    apply(isData ? reset : { ...input, ...pointFilterOf(reset) });
  };

  // The sub-unit a graph, calendar or stat made from this filter counts
  const subUnit =
    item !== null ? item.subUnit : input.sort.key === "value" ? input.sort.subUnit : subUnitFor(activity.unit, null);

  React.useEffect(() => {
    navigation.setOptions({
      title: isData ? "Filter & Sort" : "Filter",
      headerStyle: { backgroundColor: theme.header },
      headerTintColor: theme.onHeader,
      headerRight: () => (
        <ButtonRow>
          <Button onPress={handleReset}>
            <MaterialCommunityIcons name="filter-remove" size={22} color={theme.onHeader} />
          </Button>
          <CheckButton onPress={handleApply} color={theme.onHeader} />
          <FilterActions
            activity={activity}
            navigation={navigation}
            source={target.type}
            filter={isData ? input : { ...input, period: { type: "all" } }}
            subUnit={subUnit}
            color={theme.onHeader}
          />
        </ButtonRow>
      ),
    });
  }, [navigation, theme, activity, input]);

  if (item === undefined) {
    // The graph or calendar is gone
    return null;
  }

  return (
    // Edge to edge, the window doesn't shrink for the keyboard: make room for it here, as
    // the data point editor does, so the note search and value bounds stay visible
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={100}>
      <SystemBars style={{ statusBar: "light", navigationBar: theme.variant == "light" ? "dark" : "light" }} />
      {/* The count stays in sight while the filter scrolls under it */}
      <SafeAreaView edges={["left", "right"]} style={{ paddingHorizontal: 10, paddingVertical: 8 }}>
        <Text style={{ color: theme.onSurfaceVariant, fontSize: 16, textAlign: "center" }}>
          {nListed} of {activity.dataPoints.length} {activity.dataPoints.length === 1 ? "point" : "points"}
        </Text>
      </SafeAreaView>
      <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1 }}>
        <SafeAreaView edges={["left", "right", "bottom"]} style={{ gap: 10, paddingHorizontal: 10, paddingBottom: 10 }}>
          <FilterEditor
            activity={activity}
            value={input}
            onChange={setInput}
            showSort={isData}
            showPeriod={isData}
          />
        </SafeAreaView>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

export default withActivityLock(EditFilter);
