import React, { Fragment, useEffect, useRef } from "react";
import { LayoutChangeEvent, ScrollView, StyleSheet, Text, View } from "react-native";
import type { Reveal } from "../Components/FilterActions";
import useStore from "../Model/Store";
import { ActivityType, CalendarProps, GraphProps, Stat, State } from "../Model/StoreTypes";
import { RenderTagGroups } from "../Components/Tags";
import ActivityGraph from "../Components/Activity/ActivityGraph";
import ActivityCalendar from "../Components/Activity/ActivityCalendar";
import StatView from "../Components/StatView";
import { useAppTheme, useThemePalette } from "../Model/Theme";
import Sortable from "react-native-sortables";
import Hint from "../Components/Hint";
import DraftNotes from "../Components/DraftNotes";
import { Divider } from "../Components/Element";
import { RevealContext } from "../Model/Reveal";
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

  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const scrollY = useRef(0);
  // A graph's selection box grows upward over what is above the graph; scrolls up if it
  // would start above the screen's top
  const revealView = (view: React.ComponentRef<typeof View>) => {
    const content = scrollRef.current?.getInnerViewRef();
    if (!content) return;
    view.measureLayout(content, (_x, y) => {
      if (y < scrollY.current + 8) {
        scrollRef.current?.scrollTo({ y: Math.max(0, y - 8), animated: true });
      }
    });
  };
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
      <ScrollView
        ref={scrollRef}
        scrollEventThrottle={32}
        onScroll={(event) => {
          scrollY.current = event.nativeEvent.contentOffset.y;
        }}
      >
        <RevealContext value={revealView}>
          <SafeAreaView edges={["left", "right", "bottom"]}>
            {(activity.description || activity.tagGroups.length > 0) && (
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
            )}
            {/* In black the description card has no outline, so a line sets it off from the overview */}
            {theme.black && (activity.description || activity.tagGroups.length > 0) && <Divider />}

            <DraftNotes activity={activity} navigation={navigation} theme={theme} />

            <Fragment>
              <View>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                  <View style={{ paddingLeft: 10 }}>
                    <Text style={styles.sectionHeader}>Overview</Text>
                  </View>
                </View>
                {/* Long-press and drag a stat to reorder */}
                <Sortable.Flex
                  flexDirection="row"
                  flexWrap="wrap"
                  justifyContent="space-around"
                  alignItems="center"
                  onDragEnd={({ fromIndex, toIndex }) => {
                    if (fromIndex !== toIndex) moveActivityStat(activityUuid, fromIndex, toIndex);
                  }}
                >
                  {activity.stats.map((stat: Stat, index: number) => (
                    <Sortable.Touchable
                      key={stat.uuid}
                      onTap={() => {
                        dismissHint("overview_edit_hint");
                        navigation.navigate("EditStat", { activityUuid, statId: index });
                      }}
                    >
                      <StatView stat={stat} activity={activity} />
                    </Sortable.Touchable>
                  ))}
                </Sortable.Flex>
                {activity.dataPoints.length > 20 && activity.stats.length > 0 && <Hint hint="overview_edit_hint" />}
              </View>
              <Divider />
            </Fragment>

            <Fragment>
              {activity.calendars.map((calendar: CalendarProps, index: number) => (
                <View key={calendar.uuid} onLayout={onItemLayout("calendar", index)}>
                  <ActivityCalendar navigation={navigation} activityUuid={activityUuid} calendarIndex={index} />
                  <Divider />
                </View>
              ))}

              {activity.graphs.map((graph: GraphProps, index: number) => (
                <View key={graph.uuid} onLayout={onItemLayout("graph", index)}>
                  <ActivityGraph navigation={navigation} activityUuid={activityUuid} graphIndex={index} />
                  <Divider />
                </View>
              ))}
            </Fragment>
          </SafeAreaView>
        </RevealContext>
      </ScrollView>
    </View>
  );
};

const getStyles = (theme: any) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    // A flat card, like the data list's; in the black theme it has no outline
    header: {
      backgroundColor: theme.black ? theme.background : theme.elevation2,
      borderRadius: 12,
      marginHorizontal: 8,
      marginTop: 8,
      paddingHorizontal: 12,
      paddingVertical: 12,
      gap: 10,
    },
    activityInfo: {},
    activityDescription: {
      fontSize: 16,
      color: theme.onSurface,
    },
    tagsRow: {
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
  });

export default ActivitySummary;
