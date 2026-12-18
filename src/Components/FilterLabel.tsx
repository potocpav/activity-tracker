import React from "react";
import { Pressable, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { ActivityType, PointFilter } from "../Model/StoreTypes";
import { describeFilter, isPointFilterActive } from "../Model/Filter";
import { Theme } from "../Model/Theme";
import { Button } from "./Element";

/**
 * What a graph's or calendar's filter counts, centered under it: "running · ≥ 5 km".
 * Nothing when nothing is filtered. With `onClear`, a "clear filter" link sits on the right,
 * centered beside the label however many lines it wraps to.
 */
export const FilterLabel = ({
  activity,
  filter,
  theme,
  periodLabel = null,
  onClear,
}: {
  activity: ActivityType;
  filter: PointFilter;
  theme: Theme;
  periodLabel?: string | null;
  onClear?: () => void;
}) => {
  if (!isPointFilterActive(filter) && periodLabel === null) {
    return null;
  }
  return (
    <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingVertical: 4, gap: 8 }}>
      <Text style={{ flex: 1, textAlign: "center", color: theme.onSurfaceVariant, fontSize: 13 }}>
        {describeFilter(filter, activity, periodLabel)}
      </Text>
      {onClear !== undefined && (
        <Pressable onPress={onClear} hitSlop={8}>
          <Text style={{ color: theme.primary, fontSize: 13, fontWeight: "500" }}>clear filter</Text>
        </Pressable>
      )}
    </View>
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
