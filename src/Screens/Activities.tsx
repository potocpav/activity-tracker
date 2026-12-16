import React, { useState, useRef, useLayoutEffect, useMemo, useEffect } from "react";
import {
  Alert,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  FlatList,
  ToastAndroid,
  ScrollView,
  Pressable as RNPressable,
} from "react-native";
import useStore from "../Model/Store";
import { ActivityType, dayToISO, Stat, ActivityTab } from "../Model/StoreTypes";
import { byOrder } from "../Model/Order";
import { dayCmp, findZeroSlice, renderStatValue } from "../Model/Activity";
import { useAppTheme, useThemePalette, useWideDisplay } from "../Model/Theme";
import { useToday } from "../Model/useToday";
import { SystemBars } from "../Components/SystemBars";
import { SafeAreaView } from "react-native-safe-area-context";
import EmptyPagePlaceholder from "../Components/EmptyPagePlaceholder";
import Hint from "../Components/Hint";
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
  useSharedValue,
} from "react-native-reanimated";
import { GestureDetector, PanGesture, Pressable, usePanGesture } from "react-native-gesture-handler";
import SettingsButton from "../Components/SettingsButton";
import Menu from "../Components/Menu";
import NameDialog from "../Components/NameDialog";
import DraggableItem, { DragState } from "../Components/DraggableItem";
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
  dragGesture,
}: {
  activityUuid: string;
  navigation: any;
  selectedActivities: string[];
  setSelectedActivities: (activities: (activities: string[]) => string[]) => void;
  // The card's drag-to-reorder gesture: the presses must not block it
  dragGesture: PanGesture;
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

  return (
    <Animated.View
      style={[styles.activityCard, { borderWidth: isSelected ? 2 : 0, borderColor: palette[activity.color] }]}
    >
      <Pressable
        simultaneousWith={dragGesture}
        onLongPress={() => {
          toggleSelected();
        }}
        delayLongPress={300}
        onPress={() => {
          if (selectedActivities.length === 0) {
            if (activity.locked && !authenticated) {
              authenticate();
            }
            navigation.navigate("Activity", { activityUuid });
          } else {
            toggleSelected();
          }
        }}
        android_ripple={{ foreground: true, color: theme.elevation3 }}
        style={styles.activityRow}
      >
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
      <Pressable
        simultaneousWith={dragGesture}
        onPress={() => {
          if (selectedActivities.length === 0) {
            if (activity.locked && !authenticated) {
              authenticate();
            }
            if (activity.unit.type === "none") {
              if (todayNPoints > 0) {
                navigation.navigate("EditDataPoint", {
                  activityUuid,
                  inputData: { type: "edit", dataPoints: [lastTodayPoint] },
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
        delayLongPress={300}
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
        style={({ pressed }) => [
          styles.addDataPointButton,
          {
            opacity: pressed ? 0.5 : 1,
          },
        ]}
      >
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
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
        </View>
      </Pressable>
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
  const isHidden = (activity: ActivityType) => activity.locked && hideLockedActivities && !authenticated;
  const visibleActivities = useMemo(
    () => byOrder(Object.values(activities).filter((a) => a.tabUuid === currentTab.uuid)).filter((a) => !isHidden(a)),
    [activities, currentTab.uuid, hideLockedActivities, authenticated],
  );

  // Which side the current tab came from, for the list's entering animation
  const tabIndex = tabs.indexOf(currentTab);
  const previousTabIndex = useRef(tabIndex);
  const tabDirection = tabIndex >= previousTabIndex.current ? "right" : "left";
  useEffect(() => {
    previousTabIndex.current = tabIndex;
  }, [tabIndex]);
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

  const dragState = useSharedValue<DragState | null>(null);
  const itemHeight = 40 * dimensions.fontScale;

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

  // Once the reordered list is committed, end the drop. A layout effect runs before the
  // cards' animated styles pick up their new positions (those update in passive effects).
  useLayoutEffect(() => {
    dragState.set(null);
  }, [activities, dragState]);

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
        <View style={{ flex: 1 }} collapsable={false}>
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
                <FlatList
                  // A fresh list per tab, so that switching tabs starts at the top
                  key={currentTab.uuid}
                  data={visibleActivities}
                  renderItem={({ item, index }) => (
                    <DraggableItem
                      dragState={dragState}
                      index={index}
                      itemKey={item.uuid}
                      onMove={(from: number, to: number) => {
                        moveActivity(visibleActivities[from].uuid, visibleActivities[to].uuid);
                        setSelectedActivities([]);
                      }}
                      itemHeight={itemHeight}
                      numberOfItems={visibleActivities.length}
                    >
                      {(dragGesture) => (
                        <ActivityCard
                          activityUuid={item.uuid}
                          navigation={navigation}
                          selectedActivities={selectedActivities}
                          setSelectedActivities={setSelectedActivities}
                          dragGesture={dragGesture}
                        />
                      )}
                    </DraggableItem>
                  )}
                  keyExtractor={(item) => item.uuid}
                  contentContainerStyle={styles.listContainer}
                  ListFooterComponent={() => <Inset type="bottom" />}
                />
              )}
            </Animated.View>
          </LayoutAnimationConfig>
        </View>
      </GestureDetector>
      <NameDialog
        visible={newTabDialogVisible}
        title="New tab"
        initialName=""
        onDismiss={() => setNewTabDialogVisible(false)}
        onSave={(name) => {
          setNewTabDialogVisible(false);
          const tabUuid = addTab(name);
          moveSelectedTo(tabUuid);
          setCurrentTabUuid(tabUuid);
        }}
      />
    </SafeAreaView>
  );
};

/** The tabs, side by side and scrolling sideways, then a button that opens "Edit tabs". */
const TabStrip = ({
  tabs,
  currentTabUuid,
  onSelect,
  onEdit,
}: {
  tabs: ActivityTab[];
  currentTabUuid: string;
  onSelect: (tabUuid: string) => void;
  onEdit: () => void;
}) => {
  const theme = useAppTheme();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const tabX = useRef<Record<string, number>>({});
  // Bring the current tab into view, say after it was switched to from elsewhere
  useEffect(() => {
    const x = tabX.current[currentTabUuid];
    if (x !== undefined) {
      scrollRef.current?.scrollTo({ x: Math.max(0, x - 48), animated: true });
    }
  }, [currentTabUuid]);

  return (
    <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.outlineVariant }}>
      <ScrollView ref={scrollRef} horizontal showsHorizontalScrollIndicator={false}>
        {tabs.map((tab) => {
          const current = tab.uuid === currentTabUuid;
          return (
            <RNPressable
              key={tab.uuid}
              onPress={() => onSelect(tab.uuid)}
              onLongPress={onEdit}
              onLayout={(event) => {
                tabX.current[tab.uuid] = event.nativeEvent.layout.x;
              }}
              android_ripple={{ color: theme.elevation3 }}
              style={{
                paddingHorizontal: 16,
                paddingVertical: 10,
                borderBottomWidth: 3,
                borderBottomColor: current ? theme.primary : "transparent",
              }}
            >
              <Text
                numberOfLines={1}
                style={{
                  color: current ? theme.primary : theme.onSurfaceVariant,
                  fontSize: 15,
                  fontWeight: current ? "600" : "400",
                }}
              >
                {tab.name}
              </Text>
            </RNPressable>
          );
        })}
        <RNPressable
          onPress={onEdit}
          android_ripple={{ color: theme.elevation3, borderless: true }}
          style={{ paddingHorizontal: 14, justifyContent: "center" }}
          accessibilityLabel="Edit tabs"
        >
          <MaterialCommunityIcons name="dots-horizontal" size={20} color={theme.onSurfaceVariant} />
        </RNPressable>
      </ScrollView>
    </View>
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
      padding: 2,
    },
    activityCard: {
      flex: 1,
      backgroundColor: theme.elevation1,
      elevation: 1,
      margin: 2,
      borderRadius: 2,
      flexDirection: "row",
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
