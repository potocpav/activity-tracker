import React from "react";
import { Text, View, StyleSheet } from "react-native";
import { ActivityType, Stat } from "../Model/StoreTypes";
import { renderStatValue } from "../Model/Activity";
import useStore from "../Model/Store";
import { useAppTheme } from "../Model/Theme";

/** A stat's value and label */
const StatView = ({ stat, activity }: { stat: Stat; activity: ActivityType }) => {
  const theme = useAppTheme(activity.color);
  const weekStart = useStore((state: any) => state.weekStart);
  const styles = getStyles(theme);

  return (
    <View style={styles.container}>
      <View style={{ flex: 1, flexDirection: "column", alignItems: "center" }}>
        <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
          {renderStatValue(stat, activity, weekStart)}
        </Text>
        <Text style={styles.label} numberOfLines={2} adjustsFontSizeToFit>
          {stat.label}
        </Text>
      </View>
    </View>
  );
};

const getStyles = (theme: any) =>
  StyleSheet.create({
    container: {
      width: 110,
      // flex: 1,
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "flex-start",
      paddingVertical: 18,
    },
    label: {
      fontSize: 16,
      color: theme.onSurfaceVariant,
    },
    value: {
      fontSize: 24,
      fontWeight: "bold",
      color: theme.primary,
    },
  });

export default StatView;
