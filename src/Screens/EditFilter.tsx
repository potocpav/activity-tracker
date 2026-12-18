import React, { Fragment } from "react";
import { ScrollView, Text } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { SafeAreaView } from "react-native-safe-area-context";
import { SystemBars } from "../Components/SystemBars";
import useStore from "../Model/Store";
import { ActivityType, DataFilter, ISODate, State, defaultDataFilter } from "../Model/StoreTypes";
import { filterDataPoints } from "../Model/Activity";
import { pointFilterOf } from "../Model/Filter";
import { subUnitFor } from "../Model/DefaultActivity";
import FilterEditor from "../Components/FilterEditor";
import FilterActions from "../Components/FilterActions";
import { Button, ButtonRow, CheckButton } from "../Components/Element";
import { useAppTheme } from "../Model/Theme";
import { useToday } from "../Model/useToday";
import { withActivityLock } from "../Components/LockedActivity";

/** Whose filter the screen edits: the data list's (optionally pinned to a day), a graph's or a calendar's */
export type FilterTarget =
  { type: "data"; day?: ISODate } | { type: "graph"; index: number } | { type: "calendar"; index: number };

/**
 * Edits a filter. The data list's has a sort order and a period; a graph's or calendar's
 * only says which points count, so those sections are left out.
 */
const EditFilter = ({ navigation, route }: { navigation: any; route: any }) => {
  const { activityUuid, target = { type: "data" } }: { activityUuid: string; target?: FilterTarget } = route.params;
  const day = target.type === "data" ? target.day : undefined;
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
    item === null ? activity.dataFilter : { ...defaultDataFilter(), ...(item && pointFilterOf(item.filter)) };
  const [input, setInput] = React.useState<DataFilter>(initial);
  // Remounts the editor, so that its typed bounds reload after a reset
  const [editorKey, setEditorKey] = React.useState(0);

  // What the filter would count, so the user sees it bite before applying it. A graph or
  // calendar counts its points over all time.
  const counted = isData ? input : { ...input, period: "all_time" as const };
  const nListed = filterDataPoints(activity.dataPoints, activity, counted, today, weekStart, day).length;

  const handleApply = () => {
    if (target.type === "data") {
      setActivityDataFilter(activityUuid, input);
    } else if (target.type === "graph") {
      setActivityGraph(activityUuid, target.index, { ...activity.graphs[target.index], filter: pointFilterOf(input) });
    } else {
      setActivityCalendar(activityUuid, target.index, {
        ...activity.calendars[target.index],
        filter: pointFilterOf(input),
      });
    }
    navigation.goBack();
  };

  const handleReset = () => {
    const reset = defaultDataFilter();
    // Reset leaves alone what this screen doesn't show
    setInput(isData ? reset : { ...input, ...pointFilterOf(reset) });
    setEditorKey((key) => key + 1);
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
            filter={isData ? input : { ...input, period: "all_time" }}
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
    <Fragment>
      <SystemBars style={{ statusBar: "light", navigationBar: theme.variant == "light" ? "dark" : "light" }} />
      <ScrollView>
        <SafeAreaView edges={["left", "right", "bottom"]} style={{ gap: 10, padding: 10 }}>
          <Text style={{ color: theme.onSurfaceVariant, fontSize: 16, textAlign: "center" }}>
            {nListed} of {activity.dataPoints.length} {activity.dataPoints.length === 1 ? "point" : "points"}
          </Text>
          <FilterEditor
            key={editorKey}
            activity={activity}
            value={input}
            onChange={setInput}
            showSort={isData}
            showPeriod={isData}
            day={day}
          />
        </SafeAreaView>
      </ScrollView>
    </Fragment>
  );
};

export default withActivityLock(EditFilter);
