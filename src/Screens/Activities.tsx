import React, { useState, useMemo, useEffect } from "react";
import { Alert, Pressable, StyleSheet, Text, View, useWindowDimensions, ToastAndroid } from "react-native";
import useStore from "../Model/Store";
import { ActivityType, dayToISO, Stat, ActivityTab, TabLayout } from "../Model/StoreTypes";
import { recentDaysWithPoints } from "../Model/Recent";
import { byOrder } from "../Model/Order";
import { dayCmp, findZeroSlice, renderStatValue } from "../Model/Activity";
import { useAppTheme, useThemePalette, useWideDisplay } from "../Model/Theme";
import { useToday } from "../Model/useToday";
import { SystemBars } from "../Components/SystemBars";
import { SafeAreaView } from "react-native-safe-area-context";
import EmptyPagePlaceholder from "../Components/EmptyPagePlaceholder";
import Hint from "../Components/Hint";
import TabStrip from "../Components/TabStrip";
import Inset from "../Components/SafeAreaInset";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import {
  ButtonRow,
  CheckIcon,
  CloseIcon,
  DoubleCheckIcon,
  PlusIcon,
  PlusIconButton,
  Button,
  BleScaleIcon,
} from "../Components/Element";
import Animated, {
  FadeOut,
  FadeIn,
  FadeInLeft,
  FadeInRight,
  LayoutAnimationConfig,
  useAnimatedRef,
} from "react-native-reanimated";
import { GestureDetector, usePanGesture } from "react-native-gesture-handler";
import Sortable from "react-native-sortables";
import SettingsButton from "../Components/SettingsButton";
import Menu from "../Components/Menu";
import TabDialog from "../Components/TabDialog";
import * as Crypto from "expo-crypto";
import { useAuthenticated, authenticate, deauthenticate } from "../Model/useAuthenticated";

// How long a tab's list takes to slide in
const TAB_ANIMATION_MS = 220;
// How far (dp) or fast (dp/s) a sideways swipe must go to switch tabs
const SWIPE_DISTANCE = 80;
const SWIPE_VELOCITY = 800;

type ActivitiesProps = {
  navigation: any;
};

const ActivityCard = ({
  activityUuid,
  navigation,
  selectedActivities,
  setSelectedActivities,
  height,
  layout,
}: {
  activityUuid: string;
  navigation: any;
  selectedActivities: string[];
  setSelectedActivities: (activities: (activities: string[]) => string[]) => void;
  height: number;
  layout: TabLayout;
}) => {
  const activity = useStore((state: any) => state.activities[activityUuid]) as ActivityType | undefined;
  const deleteActivityDataPoint = useStore((state: any) => state.deleteActivityDataPoint);
  const updateActivityDataPoint = useStore((state: any) => state.updateActivityDataPoint);
  const weekStart = useStore((state: any) => state.weekStart);
  const authenticated = useAuthenticated();
  const wideDisplay = useWideDisplay();
  const palette = useThemePalette();
  const today = useToday();
  const theme = useAppTheme();
  const dimensions = useWindowDimensions();
  const styles = getStyles(theme, wideDisplay, dimensions);

  if (!activity) {
    return null;
  }

  let stats;
  if (wideDisplay) {
    stats = activity.stats.slice(0, 3);
  } else {
    stats = activity.stats.slice(0, 1);
  }
  const statValues = stats.map((stat: Stat) => renderStatValue(stat, activity, weekStart));

  // for none unit type, we need to count the number of data points for today
  const [start, end] = findZeroSlice(activity.dataPoints, (dp) => dayCmp(dp, today));
  const lastTodayPoint = activity.dataPoints[end - 1];
  const todayNPoints = end - start;

  const isSelected = selectedActivities.includes(activityUuid);

  const toggleSelected = () => {
    setSelectedActivities((selected) => {
      if (selected.includes(activityUuid)) {
        return selected.filter((uuid) => uuid !== activityUuid);
      } else {
        return [...selected, activityUuid];
      }
    });
  };

  const color = palette[activity.color];
  const firstStat: Stat | undefined = activity.stats[0];
  const cardStyle = {
    // In light, white cards on the list's grey; in dark, the cards lighter than the page
    backgroundColor: theme.black || theme.variant === "light" ? theme.background : theme.elevation2,
    borderRadius: layout === "tiles" ? 12 : 8,
  };
  // The 7-day bar's days without points; the black theme's surface variant is black
  const emptyDay = theme.black ? theme.elevation2 : theme.surfaceVariant;
  const selectedBorder = isSelected ? { borderWidth: 2, borderColor: color } : null;

  // Adds a point for today, or for yes/no activities toggles today; the same on a list card and a tile
  const addButton = (addButtonStyle: object) => (
    <Sortable.Touchable
      onTap={() => {
        if (selectedActivities.length === 0) {
          if (activity.locked && !authenticated) {
            authenticate();
          }
          if (activity.unit.type === "none") {
            if (todayNPoints > 0) {
              navigation.navigate("EditDataPoint", {
                activityUuid,
                inputData: { type: "edit", uuids: [lastTodayPoint.uuid] },
              });
            } else {
              navigation.navigate("EditDataPoint", {
                activityUuid,
                inputData: { type: "new", dataPoint: { date: dayToISO(today) } },
              });
            }
          } else {
            switch (activity.special?.type ?? null) {
              case "ble_scale":
                navigation.navigate("BleScaleInput", { activityUuid });
                break;
              case null:
                navigation.navigate("EditDataPoint", {
                  activityUuid,
                  inputData: { type: "new", dataPoint: { date: dayToISO(today) } },
                });
                break;
            }
          }
        } else {
          toggleSelected();
        }
      }}
      onLongPress={() => {
        if (selectedActivities.length > 0) {
          return;
        }
        if ((authenticated || !activity.locked) && activity.unit.type === "none") {
          if (todayNPoints > 0) {
            deleteActivityDataPoint(activityUuid, end - 1);
          } else {
            updateActivityDataPoint(activityUuid, undefined, { date: dayToISO(today), uuid: Crypto.randomUUID() });
          }
        }
      }}
      style={addButtonStyle}
    >
      {/* Only the pressed look: the touchable around it takes the presses */}
      <Pressable
        style={({ pressed }) => ({
          flex: 1,
          alignItems: "center",
          justifyContent: "center",
          opacity: pressed ? 0.5 : 1,
        })}
      >
        {(() => {
          if (activity.unit.type === "none") {
            if (todayNPoints > 1) {
              return <DoubleCheckIcon color={palette[activity.color]} />;
            } else if (todayNPoints === 1) {
              return <CheckIcon color={palette[activity.color]} />;
            } else {
              return <CloseIcon color={palette[activity.color]} />;
            }
          } else {
            switch (activity.special?.type ?? null) {
              case "ble_scale":
                return <BleScaleIcon color={palette[activity.color]} />;
              case null:
                return <PlusIcon color={palette[activity.color]} />;
            }
          }
        })()}
      </Pressable>
    </Sortable.Touchable>
  );

  if (layout === "list") {
    return (
      <Animated.View style={[styles.activityCard, cardStyle, { height }, selectedBorder]}>
        {/* Presses alongside the list's drag to reorder, which starts on a short hold */}
        <Sortable.Touchable
          onLongPress={() => {
            toggleSelected();
          }}
          onTap={() => {
            if (selectedActivities.length === 0) {
              if (activity.locked && !authenticated) {
                authenticate();
              }
              navigation.navigate("Activity", { activityUuid });
            } else {
              toggleSelected();
            }
          }}
          style={{ flex: 1 }}
        >
          {/* Only the ripple: the touchable around it takes the presses */}
          <Pressable android_ripple={{ foreground: true, color: theme.elevation3 }} style={styles.activityRow}>
            <View style={styles.activityTitleContainer}>
              <View style={styles.activityTitleRow}>
                {activity.locked && authenticated && (
                  <MaterialCommunityIcons name="lock-open-variant" size={16} color={palette[activity.color]} />
                )}
                <Text numberOfLines={1} style={[styles.activityTitle, { color: palette[activity.color] }]}>
                  {activity.name}
                </Text>
              </View>
            </View>
            {statValues.map((value, index) => (
              <View key={index} style={styles.activityValueContainer}>
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  style={[styles.activityValue, { color: palette[activity.color] }]}
                >
                  {value}
                </Text>
              </View>
            ))}
          </Pressable>
        </Sortable.Touchable>
        {addButton(styles.addDataPointButton)}
      </Animated.View>
    );
  }

  const name = (
    <View style={styles.activityTitleRow}>
      {activity.locked && authenticated && <MaterialCommunityIcons name="lock-open-variant" size={16} color={color} />}
      <Text numberOfLines={1} style={[styles.tileName, { color }]}>
        {activity.name}
      </Text>
    </View>
  );
  return (
    <Animated.View
      style={[
        styles.tile,
        cardStyle,
        { height, borderTopColor: color },
        theme.black
          ? {
              borderWidth: StyleSheet.hairlineWidth,
              borderTopWidth: 4,
              borderColor: theme.outlineVariant,
              borderTopColor: color,
            }
          : null,
        selectedBorder,
      ]}
    >
      <Sortable.Touchable
        onLongPress={() => {
          toggleSelected();
        }}
        onTap={() => {
          if (selectedActivities.length === 0) {
            if (activity.locked && !authenticated) {
              authenticate();
            }
            navigation.navigate("Activity", { activityUuid });
          } else {
            toggleSelected();
          }
        }}
        style={{ flex: 1 }}
      >
        {/* Only the ripple: the touchable around it takes the presses */}
        <Pressable android_ripple={{ foreground: true, color: theme.elevation3 }} style={styles.tileBody}>
          {name}
          <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.tileValue, { color }]}>
            {firstStat === undefined ? "" : renderStatValue(firstStat, activity, weekStart)}
          </Text>
          <Text numberOfLines={1} style={styles.tileLabel}>
            {firstStat?.label ?? ""}
          </Text>
          <View style={{ flex: 1 }} />
          {/* The last 7 days, today last: which have any point */}
          <View style={styles.tileWeek}>
            {recentDaysWithPoints(activity.dataPoints, today, 7).map((hasPoint, i) => (
              <View key={i} style={[styles.tileDay, { backgroundColor: hasPoint ? color : emptyDay }]} />
            ))}
          </View>
        </Pressable>
      </Sortable.Touchable>
      {addButton(styles.tileAddButton)}
    </Animated.View>
  );
};

const Activities: React.FC<ActivitiesProps> = ({ navigation }) => {
  const theme = useAppTheme();
  const tabs: ActivityTab[] = useStore((state: any) => state.tabs);
  const activities: Record<string, ActivityType> = useStore((state: any) => state.activities);
  const currentTabUuid: string | null = useStore((state: any) => state.currentTabUuid);
  const setCurrentTabUuid = useStore((state: any) => state.setCurrentTabUuid);
  const moveActivitiesToTab = useStore((state: any) => state.moveActivitiesToTab);
  const deleteActivities = useStore((state: any) => state.deleteActivities);
  const addTab = useStore((state: any) => state.addTab);
  const dismissHint = useStore((state: any) => state.dismissHint);
  const moveActivity = useStore((state: any) => state.moveActivity);
  const hideLockedActivities = useStore((state: any) => state.hideLockedActivities);
  const authenticated = useAuthenticated();
  const isAnyActivityLocked = useStore((state: any) => state.isAnyActivityLocked);

  const wideDisplay = useWideDisplay();
  const dimensions = useWindowDimensions();
  const styles = getStyles(theme, wideDisplay, dimensions);

  // The current tab; a stale uuid (say, from before an import) falls back to the first tab
  const currentTab: ActivityTab = tabs.find((tab) => tab.uuid === currentTabUuid) ?? tabs[0];
  // Locked activities are only listed once the user has authenticated
  const visibleActivities = useMemo(() => {
    const isHidden = (activity: ActivityType) => activity.locked && hideLockedActivities && !authenticated;
    return byOrder(Object.values(activities).filter((a) => a.tabUuid === currentTab.uuid)).filter((a) => !isHidden(a));
  }, [activities, currentTab.uuid, hideLockedActivities, authenticated]);

  // Which side the current tab came from, for the list's entering animation
  const tabIndex = tabs.indexOf(currentTab);
  // Kept in state, updated during render when the tab changes (a ref read during render
  // keeps the React Compiler from this screen)
  const [tabMove, setTabMove] = useState<{ index: number; direction: "left" | "right" }>({
    index: tabIndex,
    direction: "right",
  });
  if (tabMove.index !== tabIndex) {
    setTabMove({ index: tabIndex, direction: tabIndex >= tabMove.index ? "right" : "left" });
  }
  const tabDirection = tabMove.index !== tabIndex ? (tabIndex >= tabMove.index ? "right" : "left") : tabMove.direction;
  // The list is drawn as one layer only while it slides in (see below): kept on, it would
  // have to be redrawn on every frame of scrolling
  const [compositedTab, setCompositedTab] = useState<string | null>(null);
  const compositing = compositedTab === currentTab.uuid;
  useEffect(() => {
    if (compositedTab === null) {
      return;
    }
    const timeout = setTimeout(() => setCompositedTab(null), TAB_ANIMATION_MS + 50);
    return () => clearTimeout(timeout);
  }, [compositedTab]);

  const [selectedActivities, setSelectedActivities] = useState<string[]>([]);
  const [moveMenuVisible, setMoveMenuVisible] = useState(false);
  const [newTabDialogVisible, setNewTabDialogVisible] = useState(false);

  const switchTab = (tabUuid: string) => {
    setCompositedTab(tabUuid);
    setCurrentTabUuid(tabUuid);
    setSelectedActivities([]);
  };

  // Swiping sideways over the list switches to the neighbouring tab, as a flick or a
  // longer drag. It gives way to vertical movement: scrolling and dragging cards.
  const swipeGesture = usePanGesture({
    runOnJS: true,
    enabled: tabs.length > 1,
    activeOffsetX: [-25, 25],
    failOffsetY: [-25, 25],
    onDeactivate: (event) => {
      if (event.canceled) {
        return;
      }
      const step =
        event.translationX < -SWIPE_DISTANCE || event.velocityX < -SWIPE_VELOCITY
          ? 1
          : event.translationX > SWIPE_DISTANCE || event.velocityX > SWIPE_VELOCITY
            ? -1
            : 0;
      const next = tabs[tabIndex + step];
      if (step !== 0 && next !== undefined) {
        switchTab(next.uuid);
      }
    },
  });

  const toggleAuthentication = async () => {
    if (authenticated) {
      deauthenticate();
      setSelectedActivities([]);
      ToastAndroid.show("Activities locked", ToastAndroid.SHORT);
    } else if (await authenticate()) {
      setSelectedActivities([]);
      ToastAndroid.show("Activities unlocked", ToastAndroid.SHORT);
    }
  };

  const moveSelectedTo = (tabUuid: string) => {
    moveActivitiesToTab(selectedActivities, tabUuid);
    setSelectedActivities([]);
    dismissHint("group_tabs");
  };

  const deleteSelected = () => {
    const count = selectedActivities.length;
    const names = selectedActivities.map((uuid) => activities[uuid]?.name).filter((name) => name !== undefined);
    Alert.alert(
      count === 1 ? `Delete "${names[0]}"` : `Delete ${count} activities`,
      (count === 1
        ? "The activity and all its data will be deleted."
        : `These activities and all their data will be deleted:\n\n${names.join("\n")}`) + "\n\nThis cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            deleteActivities(selectedActivities);
            setSelectedActivities([]);
          },
        },
      ],
    );
  };

  const itemHeight = 40 * dimensions.fontScale;
  const layout: TabLayout = currentTab.layout ?? "list";
  const tileHeight = 136 * dimensions.fontScale;
  // Two tiles a row on a phone; more on a wide display
  const tileColumns = wideDisplay ? (dimensions.width > 900 ? 4 : 3) : 2;
  // Scrolled by the drag near its edges
  const scrollRef = useAnimatedRef<Animated.ScrollView>();

  React.useEffect(() => {
    navigation.setOptions({
      title: "Activities",
      headerTitle:
        selectedActivities.length > 0
          ? () => (
              <Animated.View entering={FadeIn} exiting={FadeOut} style={{ flexDirection: "row", alignItems: "center" }}>
                <Button onPress={() => setSelectedActivities([])}>
                  <MaterialCommunityIcons name="close" size={24} color={theme.onSurface} />
                </Button>
                <Text style={{ color: theme.onSurface, fontSize: 20, marginLeft: 8 }}>{selectedActivities.length}</Text>
              </Animated.View>
            )
          : undefined,
      headerRight:
        selectedActivities.length > 0
          ? () => (
              <Animated.View key="selected" entering={FadeIn} exiting={FadeOut}>
                <ButtonRow>
                  <Menu
                    visible={moveMenuVisible}
                    onDismiss={() => setMoveMenuVisible(false)}
                    anchor={
                      <Button onPress={() => setMoveMenuVisible(true)}>
                        <MaterialCommunityIcons name="folder-move-outline" size={24} color={theme.onSurface} />
                      </Button>
                    }
                  >
                    {tabs
                      .filter((tab) => tab.uuid !== currentTab.uuid)
                      .map((tab) => (
                        <Menu.Item
                          key={tab.uuid}
                          title={tab.name}
                          leadingIcon="tab"
                          onPress={() => {
                            setMoveMenuVisible(false);
                            moveSelectedTo(tab.uuid);
                          }}
                        />
                      ))}
                    <Menu.Item
                      title="New tab…"
                      leadingIcon="tab-plus"
                      onPress={() => {
                        setMoveMenuVisible(false);
                        setNewTabDialogVisible(true);
                      }}
                    />
                  </Menu>
                  <Button onPress={deleteSelected}>
                    <MaterialCommunityIcons name="delete-outline" size={24} color={theme.onSurface} />
                  </Button>
                </ButtonRow>
              </Animated.View>
            )
          : () => (
              <Animated.View key="unselected" entering={FadeIn} exiting={FadeOut}>
                <ButtonRow>
                  {authenticated && (
                    <Button onPress={toggleAuthentication}>
                      <MaterialCommunityIcons name="lock-open-variant" size={24} color={theme.onSurface} />
                    </Button>
                  )}
                  <PlusIconButton
                    onPress={() => {
                      dismissHint("hello");
                      navigation.navigate("EditActivity", { tabUuid: currentTab.uuid });
                    }}
                    color={theme.onSurface}
                  />
                  <SettingsButton
                    onPress={() => {
                      dismissHint("hello");
                      navigation.navigate("Settings");
                    }}
                    onDragDown={isAnyActivityLocked() ? toggleAuthentication : undefined}
                    color={theme.onSurface}
                  />
                </ButtonRow>
              </Animated.View>
            ),
    });
  }, [navigation, theme, tabs, currentTab, activities, selectedActivities, moveMenuVisible, authenticated]);

  const activityCount = Object.keys(activities).length;

  return (
    <SafeAreaView style={[styles.container]} edges={["left", "right"]}>
      <SystemBars style={theme.variant == "light" ? "dark" : "light"} />
      {tabs.length > 1 && (
        <TabStrip
          tabs={tabs}
          currentTabUuid={currentTab.uuid}
          onSelect={switchTab}
          onEdit={() => navigation.navigate("EditTabs")}
        />
      )}
      <Hint hint="hello" />
      <View style={{ position: "absolute", top: 100, left: 0, right: 0 }}>
        {visibleActivities.length >= 6 && <Hint hint="reorder_activities" />}
        {tabs.length === 1 && activityCount >= 8 && <Hint hint="group_tabs" />}
      </View>
      <GestureDetector gesture={swipeGesture}>
        <View
          // In light, the list is grey, under white cards; the tab strip stays on the page's white
          style={{ flex: 1, backgroundColor: theme.variant === "light" && !theme.black ? theme.elevation2 : undefined }}
          collapsable={false}
        >
          <LayoutAnimationConfig skipEntering>
            {/* A fresh view per tab, sliding in from the side the tab is on. The old tab's
            list goes at once: overlapping lists would stack the cards' shadows. Fading is
            done on one composited layer, as Android draws elevation shadows at full
            strength under a fading parent otherwise. */}
            <Animated.View
              key={currentTab.uuid}
              style={{ flex: 1 }}
              entering={(tabDirection === "right" ? FadeInRight : FadeInLeft).duration(TAB_ANIMATION_MS)}
              needsOffscreenAlphaCompositing={compositing}
              renderToHardwareTextureAndroid={compositing}
            >
              {visibleActivities.length === 0 ? (
                <EmptyPagePlaceholder title="No activities" subtext="Tap the + button to create an activity" />
              ) : (
                <Animated.ScrollView
                  ref={scrollRef}
                  contentContainerStyle={[styles.listContainer, layout === "tiles" && { paddingTop: 8 }]}
                >
                  {/* Hold a card briefly and drag it to reorder */}
                  <Sortable.Grid
                    // A fresh grid when the layout changes, so that it measures its items anew
                    key={layout}
                    columns={layout === "tiles" ? tileColumns : 1}
                    rowGap={layout === "tiles" ? 8 : 4}
                    columnGap={8}
                    data={visibleActivities}
                    keyExtractor={(activity) => activity.uuid}
                    renderItem={({ item }) => (
                      <ActivityCard
                        activityUuid={item.uuid}
                        navigation={navigation}
                        selectedActivities={selectedActivities}
                        setSelectedActivities={setSelectedActivities}
                        height={layout === "tiles" ? tileHeight : itemHeight}
                        layout={layout}
                      />
                    )}
                    // List cards move only up and down; tiles anywhere in the grid
                    overDrag={layout === "tiles" ? "both" : "vertical"}
                    enableActiveItemSnap={false}
                    activeItemScale={1.03}
                    inactiveItemOpacity={1}
                    scrollableRef={scrollRef}
                    onDragEnd={({ fromIndex, toIndex }) => {
                      if (fromIndex === toIndex) return;
                      moveActivity(visibleActivities[fromIndex].uuid, visibleActivities[toIndex].uuid);
                      setSelectedActivities([]);
                    }}
                  />
                  <Inset type="bottom" />
                </Animated.ScrollView>
              )}
            </Animated.View>
          </LayoutAnimationConfig>
        </View>
      </GestureDetector>
      <TabDialog
        visible={newTabDialogVisible}
        title="New tab"
        initialName=""
        initialLayout="list"
        onDismiss={() => setNewTabDialogVisible(false)}
        onSave={(name, layout) => {
          setNewTabDialogVisible(false);
          const tabUuid = addTab(name, layout);
          moveSelectedTo(tabUuid);
          setCurrentTabUuid(tabUuid);
        }}
      />
    </SafeAreaView>
  );
};

const getStyles = (theme: any, wideDisplay: boolean, dimensions: any) =>
  StyleSheet.create({
    menuContainer: {
      position: "absolute",
      top: 10,
      right: 0,
    },
    container: {
      flex: 1,
      backgroundColor: theme.background,
      paddingTop: 2,
    },
    listContainer: {
      padding: 4,
    },
    activityCard: {
      flexDirection: "row",
      overflow: "hidden",
    },
    tile: {
      borderTopWidth: 4,
      overflow: "hidden",
    },
    tileBody: {
      flex: 1,
      paddingTop: 8,
      paddingBottom: 10,
      paddingLeft: 12,
      paddingRight: 8,
    },
    tileName: {
      fontSize: 15,
      fontWeight: "500",
      flexShrink: 1,
      // Clear of the add button in the corner
      marginRight: 36,
      lineHeight: 28,
    },
    tileValue: {
      fontSize: 28,
      fontWeight: "500",
      marginTop: 2,
    },
    tileLabel: {
      fontSize: 12,
      color: theme.onSurfaceVariant,
    },
    tileWeek: {
      flexDirection: "row",
      gap: 4,
    },
    tileDay: {
      flex: 1,
      height: 6,
      borderRadius: 3,
    },
    tileAddButton: {
      position: "absolute",
      top: 0,
      right: 0,
      width: 44,
      height: 44,
    },
    activityRow: {
      paddingHorizontal: 10 * dimensions.fontScale,
      flex: 1,
      flexDirection: "row",
      gap: 4,
    },
    activityTitleContainer: {
      flex: 1,
      justifyContent: "center",
    },
    activityTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    activityValueContainer: {
      width: wideDisplay ? "10%" : "25%",
      alignItems: "center",
      justifyContent: "center",
    },
    addDataPointButton: {
      width: 45,
    },
    activityTitle: {
      fontSize: 16,
      width: "60%",
    },
    activityValue: {
      fontSize: 16,
    },
    menuAnchor: {
      width: 1,
      height: 1,
    },
  });

export default Activities;
