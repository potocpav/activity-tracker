import React from "react";
import { ToastAndroid, View } from "react-native";
import Menu from "./Menu";
import { DotsIconButton } from "./Element";
import useStore from "../Model/Store";
import { ActivityType, StatFilter } from "../Model/StoreTypes";
import { pointFilterOf } from "../Model/Filter";

export type FilterSource = "data" | "stat" | "calendar" | "graph";

/** Where the Activity screen scrolls to when it opens: a stat, calendar or graph just added */
export type Reveal = { kind: "stat" | "calendar" | "graph"; index: number };

const kindLabel = { stat: "stat", calendar: "calendar", graph: "graph" } as const;

/**
 * A "⋯" menu that reuses a filter elsewhere: show the data it matches, or add it as a new
 * stat, calendar or graph. Adding returns to the Activity screen, scrolled to the new item.
 */
const FilterActions = ({
  activity,
  navigation,
  source,
  filter,
  subUnit,
  color,
  onShowData,
}: {
  activity: ActivityType;
  navigation: any;
  source: FilterSource;
  // The filter as it is on screen, applied or not
  filter: StatFilter;
  // The sub-unit a new item should count
  subUnit: string | null;
  color: string;
  // Run before leaving for the data screen, e.g. to discard an edit
  onShowData?: () => void;
}) => {
  const [visible, setVisible] = React.useState(false);
  const addFromFilter = useStore((state: any) => state.addFromFilter);
  const setActivityDataFilter = useStore((state: any) => state.setActivityDataFilter);

  const addAs = (kind: Reveal["kind"]) => {
    setVisible(false);
    const index: number = addFromFilter(activity.uuid, kind, filter, subUnit);
    if (index < 0) return;
    ToastAndroid.show(`Added a ${kindLabel[kind]}`, ToastAndroid.SHORT);
    const reveal: Reveal = { kind, index };
    navigation.popTo("Activity", { activityUuid: activity.uuid, reveal });
  };

  const showData = () => {
    setVisible(false);
    onShowData?.();
    // A graph's or calendar's points over all time; a stat's over its own period
    setActivityDataFilter(activity.uuid, {
      ...activity.dataFilter,
      ...pointFilterOf(filter),
      period: source === "stat" ? filter.period : "all_time",
    });
    navigation.popTo("Activity", { activityUuid: activity.uuid });
    navigation.navigate("ActivityData", { activityUuid: activity.uuid });
  };

  const kinds = (["stat", "calendar", "graph"] as const).filter((kind) => kind !== source);
  return (
    <Menu
      visible={visible}
      onDismiss={() => setVisible(false)}
      anchor={
        <View>
          <DotsIconButton onPress={() => setVisible(true)} color={color} />
        </View>
      }
    >
      {source !== "data" && <Menu.Item onPress={showData} leadingIcon="text" title="Show data" />}
      {kinds.map((kind) => (
        <Menu.Item
          key={kind}
          onPress={() => addAs(kind)}
          leadingIcon={kind === "stat" ? "numeric" : kind === "calendar" ? "calendar-month" : "chart-bar"}
          title={`Add as ${kindLabel[kind]}`}
        />
      ))}
    </Menu>
  );
};

export default FilterActions;
