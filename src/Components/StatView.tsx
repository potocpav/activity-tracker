import React from "react";
import { Text, View, StyleSheet } from "react-native";
import { PanGesture, Pressable } from "react-native-gesture-handler";
import { ActivityType, Stat } from "../Model/StoreTypes";
import { renderStatValue } from "../Model/Activity";
import useStore from "../Model/Store";
import { useAppTheme } from "../Model/Theme";
import Animated, { LinearTransition, FadeIn, FadeOut } from "react-native-reanimated";

const StatView = ({
  stat,
  activity,
  onPress,
  sharedTransitionTag,
  dragGesture,
}: {
  stat: Stat;
  activity: ActivityType;
  onPress: () => void;
  sharedTransitionTag?: string;
  // The stat's drag-to-reorder gesture: the press must not block it
  dragGesture?: PanGesture;
}) => {
  const theme = useAppTheme(activity.color);
  const weekStart = useStore((state: any) => state.weekStart);
  const styles = getStyles(theme);

  return (
    <Animated.View layout={LinearTransition} style={styles.container} entering={FadeIn} exiting={FadeOut}>
      <Pressable
        onPress={onPress}
        simultaneousWith={dragGesture}
        // A long press starts the drag; it mustn't end as a press that opens the stat
        onLongPress={dragGesture === undefined ? undefined : () => {}}
        delayLongPress={300}
        style={({ pressed }) => [
          {
            flexDirection: "row",
            opacity: pressed ? 0.5 : 1,
          },
        ]}
      >
        <View style={{ flex: 1, flexDirection: "column", alignItems: "center" }}>
          <Text style={styles.value} numberOfLines={1} adjustsFontSizeToFit>
            {renderStatValue(stat, activity, weekStart)}
          </Text>
          <Text style={styles.label} numberOfLines={2} adjustsFontSizeToFit>
            {stat.label}
          </Text>
        </View>
      </Pressable>
    </Animated.View>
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
