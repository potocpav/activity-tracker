import React, { Fragment, useEffect, useLayoutEffect, useRef } from "react";
import { LayoutChangeEvent, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Reveal } from "../Components/FilterActions";
import useStore from "../Model/Store";
import { ActivityType, CalendarProps, GraphProps, Stat, State } from "../Model/StoreTypes";
import { RenderTagGroups } from "../Components/Tags";
import ActivityGraph from "../Components/Activity/ActivityGraph";
import ActivityCalendar from "../Components/Activity/ActivityCalendar";
import StatView from "../Components/StatView";
import { useAppTheme, useThemePalette } from "../Model/Theme";
import Animated, { LinearTransition, useSharedValue } from "react-native-reanimated";
import DraggableGridItem, { GridCenter } from "../Components/DraggableGridItem";
import { DragState } from "../Components/DraggableItem";
import Hint from "../Components/Hint";
import DraftNotes from "../Components/DraftNotes";
import { Divider } from "../Components/Element";
import { SafeAreaView } from "react-native-safe-area-context";

const ActivitySummary = ({
  navigation,
  activityUuid,
  reveal,
  onRevealed,
}: {
  navigation: any;
  activityUuid: string;
  // A stat, calendar or graph to scroll to once it is laid out, e.g. one just added
  reveal?: Reveal;
  onRevealed?: () => void;
}) => {
  const activity: ActivityType = useStore((state: State) => state.activities[activityUuid]);
  const dismissHint = useStore((state: any) => state.dismissHint);
  const moveActivityStat = useStore((state: any) => state.moveActivityStat);
  const theme = useAppTheme(activity.color);
  const palette = useThemePalette();
  const styles = getStyles(theme);

  // Stats are reordered by long-pressing and dragging them
  const statDrag = useSharedValue<DragState | null>(null);
  const statCenters = useSharedValue<GridCenter[]>([]);
  // Once the reordered stats are committed, end the drop, before the stats move back
  useLayoutEffect(() => {
    statDrag.set(null);
  }, [activity.stats, statDrag]);

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // Scrolls to the revealed item when it reports its position
  const onItemLayout = (kind: Reveal["kind"], index: number) => (event: LayoutChangeEvent) => {
    if (reveal !== undefined && reveal.kind === kind && reveal.index === index) {
      scrollRef.current?.scrollTo({ y: Math.max(0, event.nativeEvent.layout.y - 8), animated: true });
      onRevealed?.();
    }
  };

  // The stats are at the top
  useEffect(() => {
    if (reveal?.kind === "stat") {
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      onRevealed?.();
    }
  }, [reveal]);

  return (
    <View style={styles.container}>
      <ScrollView ref={scrollRef}>
        <SafeAreaView edges={["left", "right", "bottom"]}>
          <Fragment>
            <View style={styles.header}>
              {activity.description && (
                <View key="activity-description" style={styles.activityInfo}>
                  <Text style={styles.activityDescription}>{activity.description}</Text>
                </View>
              )}

              {activity.tagGroups.length > 0 && (
                <View key="activity-tags" style={styles.tagsRow}>
                  <RenderTagGroups groups={activity.tagGroups} theme={theme} palette={palette} />
                </View>
              )}
            </View>
          </Fragment>

          <DraftNotes activity={activity} navigation={navigation} theme={theme} />

          <Fragment>
            <View>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <View style={{ paddingLeft: 10 }}>
                  <Text style={styles.sectionHeader}>Overview</Text>
                </View>
              </View>
              <Animated.View layout={LinearTransition} style={styles.statsContainer}>
                {activity.stats.map((stat: Stat, index: number) => (
                  <DraggableGridItem
                    key={index}
                    dragState={statDrag}
                    centers={statCenters}
                    index={index}
                    itemKey={String(index)}
                    numberOfItems={activity.stats.length}
                    onMove={(from, to) => moveActivityStat(activityUuid, from, to)}
                  >
                    {(dragGesture) => (
                      <StatView
                        stat={stat}
                        activity={activity}
                        onPress={() => {
                          dismissHint("overview_edit_hint");
                          navigation.navigate("EditStat", { activityUuid, statId: index });
                        }}
                        sharedTransitionTag={index == 0 ? "tag" : undefined}
                        dragGesture={dragGesture}
                      />
                    )}
                  </DraggableGridItem>
                ))}
              </Animated.View>
              {activity.dataPoints.length > 20 && activity.stats.length > 0 && <Hint hint="overview_edit_hint" />}
            </View>
            <Divider />
          </Fragment>

          <Fragment>
            {activity.calendars.map((_: CalendarProps, index: number) => (
              <View key={`calendar-${index}`} onLayout={onItemLayout("calendar", index)}>
                <ActivityCalendar navigation={navigation} activityUuid={activityUuid} calendarIndex={index} />
                <Divider />
              </View>
            ))}

            {activity.graphs.map((_: GraphProps, index: number) => (
              <View key={`graph-${index}`} onLayout={onItemLayout("graph", index)}>
                <ActivityGraph navigation={navigation} activityUuid={activityUuid} graphIndex={index} />
                <Divider />
              </View>
            ))}
          </Fragment>
        </SafeAreaView>
      </ScrollView>
    </View>
  );
};

const getStyles = (theme: any) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    header: {
      backgroundColor: theme.elevation1,
      elevation: 2,
      marginHorizontal: 4,
      borderBottomLeftRadius: 4,
      borderBottomRightRadius: 4,
    },
    activityInfo: {
      padding: 15,
    },
    activityDescription: {
      fontSize: 16,
      color: theme.onSurface,
    },
    tagsRow: {
      padding: 10,
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "flex-start",
    },
    sectionHeader: {
      fontSize: 16,
      color: theme.onSurface,
      marginHorizontal: 8,
      marginTop: 16,
      marginBottom: 8,
    },
    addStat: {
      padding: 10,
    },
    statsContainer: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-around",
      flexWrap: "wrap",
    },
  });

export default ActivitySummary;
