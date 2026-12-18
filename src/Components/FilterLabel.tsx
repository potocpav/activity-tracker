import React from "react";
import { Text } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { ActivityType, PointFilter } from "../Model/StoreTypes";
import { describeFilter, isPointFilterActive } from "../Model/Filter";
import { Theme } from "../Model/Theme";
import { Button } from "./Element";

/**
 * What a graph's or calendar's filter counts, centered under it: "running · ≥ 5 km".
 * Nothing when nothing is filtered.
 */
export const FilterLabel = ({
  activity,
  filter,
  theme,
  periodLabel = null,
}: {
  activity: ActivityType;
  filter: PointFilter;
  theme: Theme;
  periodLabel?: string | null;
}) => {
  if (!isPointFilterActive(filter) && periodLabel === null) {
    return null;
  }
  return (
    <Text
      style={{
        textAlign: "center",
        color: theme.onSurfaceVariant,
        fontSize: 13,
        paddingHorizontal: 16,
        paddingVertical: 4,
      }}
    >
      {describeFilter(filter, activity, periodLabel)}
    </Text>
  );
};

/** The funnel that opens a filter, in the activity's color when the filter is active */
export const FilterButton = ({ active, theme, onPress }: { active: boolean; theme: Theme; onPress: () => void }) => (
  <Button onPress={onPress}>
    <MaterialCommunityIcons
      name={active ? "filter" : "filter-outline"}
      size={20}
      color={active ? theme.primary : theme.onSurfaceVariant}
    />
  </Button>
);
