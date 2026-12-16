import React, { useState, useRef, useLayoutEffect, useMemo, useEffect } from "react";
import { StyleSheet, Text, View, useWindowDimensions, FlatList, ToastAndroid } from "react-native";
import useStore from "../Model/Store";
import { ActivityType, dayToISO, Stat, ActivityTab, TabTarget } from "../Model/StoreTypes";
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
  CheckButton,
  CloseButton,
} from "../Components/Element";
import PagerView from "react-native-pager-view";
import Animated, {
  FadeOut,
  FadeIn,
  SharedValue,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { GestureDetector, PanGesture, Pressable, usePanGesture } from "react-native-gesture-handler";
import { scheduleOnRN } from "react-native-worklets";
import SettingsButton from "../Components/SettingsButton";
import SmallDialog from "../Components/SmallDialog";
import TextField from "../Components/TextField";
import * as Crypto from "expo-crypto";
import { useAuthenticated, authenticate, deauthenticate } from "../Model/useAuthenticated";

type ActivitiesProps = {
  navigation: any;
};

// The drag in progress, or the drop waiting for the list to be reordered.
type DragState = {
  // the dragged card's activity uuid; positions shift once the list is reordered, so the
  // dragged card must not be identified by its position
  key: string;
  // positions in the visible list, not activity indices
  from: number;
  to: number;
  // the move has been sent to the store; cards hold still until the list re-renders
  committed: boolean;
};

const DraggableCard = ({
  draggedCardIx,
  moveActivity,
  index,
  itemKey,
  itemHeight,
  numberOfItems,
  navigation,
  selectedActivities,
  setSelectedActivities,
}: {
  draggedCardIx: SharedValue<DragState | null>;
  // `from` and `to` are positions in the visible list, not activity indices
  moveActivity: (from: number, to: number) => void;
  // position in the visible list, which skips hidden (locked) activities
  index: number;
  // uuid of the activity
  itemKey: string;
  itemHeight: number;
  numberOfItems: number;
  navigation: any;
  selectedActivities: string[];
  setSelectedActivities: (activities: (activities: string[]) => string[]) => void;
}) => {
  const TOLERANCE = 100;
  const position = useSharedValue(0);
  const isPanning = useSharedValue(false);
  const alreadyMoved = useSharedValue(false);
  const panGesture = usePanGesture({
    activateAfterLongPress: 400,
    activeOffsetY: [-TOLERANCE, TOLERANCE],
    failOffsetX: [-TOLERANCE, TOLERANCE],
    onActivate: (e) => {
      position.set(e.translationY);
      isPanning.set(true);
      alreadyMoved.set(false);
    },
    onUpdate: (e) => {
      position.set(e.translationY);
      draggedCardIx.set({
        key: itemKey,
        from: index,
        to: Math.max(0, Math.min(numberOfItems - 1, Math.round(e.translationY / itemHeight) + index)),
        committed: false,
      });
    },
    onDeactivate: () => {
      isPanning.set(false);
    },
  });

  const animatedStyle = useAnimatedStyle(() => {
    const drag = draggedCardIx.value;
    if (isPanning.value) {
    } else if (drag === null) {
      position.set(0);
    } else if (drag.committed) {
      // The move is in the store; hold still until the reordered list resets the drag.
      // Recomputing here would apply the old positions to the reordered cards.
    } else if (drag.key === itemKey) {
      // dropped
      if (!alreadyMoved.value) {
        alreadyMoved.set(true);
        position.set(
          withSpring((drag.to - drag.from) * itemHeight, { stiffness: 10000, damping: 1000 }, (finished) => {
            if (!finished) {
              return;
            }
            if (drag.from !== drag.to) {
              draggedCardIx.set({ ...drag, committed: true });
              scheduleOnRN(moveActivity, drag.from, drag.to);
            } else {
              draggedCardIx.set(null);
            }
          }),
        );
      }
    } else {
      // drag in progress, but I am a non-dragged card
      if (index < drag.from && index >= drag.to) {
        position.set(withSpring(itemHeight));
      } else if (index > drag.from && index <= drag.to) {
        position.set(withSpring(-itemHeight));
      } else {
        position.set(withSpring(0));
      }
    }
    return {
      transform: [{ translateY: position.value }],
      zIndex: isPanning.value ? 1000 : 0,
    };
  });

  return (
    <GestureDetector gesture={panGesture}>
      <Animated.View style={[animatedStyle, { height: itemHeight }]}>
        <ActivityCard
          activityUuid={itemKey}
          navigation={navigation}
          selectedActivities={selectedActivities}
          setSelectedActivities={setSelectedActivities}
          dragGesture={panGesture}
        />
      </Animated.View>
    </GestureDetector>
  );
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
  const dismissHint = useStore((state: any) => state.dismissHint);
  const moveActivity = useStore((state: any) => state.moveActivity);
  const setTabName = useStore((state: any) => state.setTabName);
  const hideLockedActivities = useStore((state: any) => state.hideLockedActivities);
  const authenticated = useAuthenticated();
  const isAnyActivityLocked = useStore((state: any) => state.isAnyActivityLocked);

  const wideDisplay = useWideDisplay();
  const dimensions = useWindowDimensions();
  const styles = getStyles(theme, wideDisplay, dimensions);

  // Each tab's activities, in order
  const activitiesByTab = useMemo(() => {
    const byTab = new Map<string, ActivityType[]>(tabs.map((tab) => [tab.uuid, []]));
    for (const activity of Object.values(activities)) {
      byTab.get(activity.tabUuid)?.push(activity);
    }
    for (const [tabUuid, list] of byTab) {
      byTab.set(tabUuid, byOrder(list));
    }
    return byTab;
  }, [tabs, activities]);

  // The pager's first and last pages are empty, with no tab behind them: adding an
  // activity there creates a new first or last tab. Page `i + 1` shows `tabs[i]`.
  const currentTabUuid: string | null = useStore((state: any) => state.currentTabUuid);
  const setCurrentTabUuid = useStore((state: any) => state.setCurrentTabUuid);
  const moveActivitiesToTab = useStore((state: any) => state.moveActivitiesToTab);
  const pageOfTab = (tabUuid: string | null) => {
    const index = tabs.findIndex((tab) => tab.uuid === tabUuid);
    return index === -1 ? null : index + 1;
  };
  const [page, setPage] = useState<number>(() => pageOfTab(currentTabUuid) ?? 1);
  const currentTab: ActivityTab | undefined = tabs[page - 1];
  const currentTabActivities = (currentTab && activitiesByTab.get(currentTab.uuid)) ?? [];
  // Where a new activity goes from the current page
  const targetOfPage = (page: number): TabTarget =>
    tabs[page - 1] !== undefined
      ? { type: "tab", tabUuid: tabs[page - 1].uuid }
      : { type: "newTab", position: page <= 0 ? "first" : "last" };

  const [activityTabDialogVisible, setActivityTabDialogVisible] = useState(false);
  const [activityTabDialogNameInput, setActivityTabDialogNameInput] = useState(currentTab?.name ?? "Activities");

  const [selectedActivities, setSelectedActivities] = useState<string[]>([]);
  const pagerViewRef = useRef<PagerView>(null);

  // Keep showing the current tab when tabs are added or removed before it, and follow
  // the store when it switches tabs (as creating an activity in a new tab does).
  useEffect(() => {
    const target = pageOfTab(currentTabUuid);
    if (target !== null && target !== page) {
      pagerViewRef.current?.setPageWithoutAnimation(target);
      setPage(target);
    }
  }, [tabs, currentTabUuid]);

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

  const scrollY = useSharedValue(0);
  const draggedCardIx = useSharedValue<DragState | null>(null);
  const itemHeight = 40 * dimensions.fontScale;

  React.useEffect(() => {
    // Moving everything out of the first or last tab into a new tab beside it would only
    // shuffle the tabs, so those arrows are left out
    const someUnselected = selectedActivities.length < currentTabActivities.length;
    navigation.setOptions({
      title: "Activities",
      headerTitle:
        selectedActivities.length > 0
          ? () => (
              <Animated.View entering={FadeIn} exiting={FadeOut} style={{ flexDirection: "row" }}>
                <ButtonRow>
                  <Button onPress={() => setSelectedActivities([])}>
                    <MaterialCommunityIcons name="close" size={24} color={theme.onSurface} />
                  </Button>
                  {(page > 1 || someUnselected) && (
                    <Button
                      onPress={() => {
                        moveActivitiesToTab(selectedActivities, targetOfPage(page - 1));
                        setSelectedActivities([]);
                      }}
                    >
                      <MaterialCommunityIcons name="arrow-left" size={24} color={theme.onSurface} />
                    </Button>
                  )}
                  {(page < tabs.length || someUnselected) && (
                    <Button
                      onPress={() => {
                        moveActivitiesToTab(selectedActivities, targetOfPage(page + 1));
                        setSelectedActivities([]);
                      }}
                    >
                      <MaterialCommunityIcons name="arrow-right" size={24} color={theme.onSurface} />
                    </Button>
                  )}
                </ButtonRow>
              </Animated.View>
            )
          : () => (
              <Animated.View entering={FadeIn} exiting={FadeOut} style={{ flexDirection: "row", alignItems: "center" }}>
                <Button
                  onPress={() => {
                    if (currentTab !== undefined) {
                      setActivityTabDialogVisible(true);
                    }
                  }}
                >
                  <Text style={{ color: theme.onSurface, fontSize: 20 }}>{currentTab?.name ?? "Activities"}</Text>
                </Button>
              </Animated.View>
            ),
      headerRight:
        selectedActivities.length === 0
          ? () => (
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
                      navigation.navigate("EditActivity", { target: targetOfPage(page) });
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
            )
          : undefined,
    });
  }, [navigation, page, theme, tabs, activitiesByTab, selectedActivities, authenticated, isAnyActivityLocked]);

  const moveActivityAction = (fromUuid: string, toUuid: string) => {
    moveActivity(fromUuid, toUuid);
    setSelectedActivities([]);
  };

  // Locked activities are only listed once the user has authenticated
  const isHidden = (activity: ActivityType) => activity.locked && hideLockedActivities && !authenticated;

  // Once the reordered list is committed, end the drop. A layout effect runs before the
  // cards' animated styles pick up their new positions (those update in passive effects).
  useLayoutEffect(() => {
    draggedCardIx.set(null);
  }, [activities, draggedCardIx]);

  return (
    <SafeAreaView style={[styles.container]} edges={["left", "right"]}>
      <SystemBars style={theme.variant == "light" ? "dark" : "light"} />
      <Hint hint="hello" />
      <View style={{ position: "absolute", top: 100, left: 0, right: 0 }}>
        {currentTabActivities.length >= 6 && <Hint hint="reorder_activities" />}
      </View>
      <PagerView
        ref={pagerViewRef}
        style={{ flex: 1 }}
        initialPage={page}
        onPageSelected={(event) => {
          const position = event.nativeEvent.position;
          setPage(position);
          setCurrentTabUuid(tabs[position - 1]?.uuid ?? null);
          setActivityTabDialogNameInput(tabs[position - 1]?.name ?? "Activities");
          setSelectedActivities([]);
        }}
      >
        <View key="new-first" collapsable={false}>
          <EmptyPagePlaceholder title="No activities" subtext="Tap the + button to create an activity" />
        </View>
        {tabs.map((tab: ActivityTab) => {
          const visibleActivities = (activitiesByTab.get(tab.uuid) ?? []).filter((activity) => !isHidden(activity));
          return (
            <View key={tab.uuid} collapsable={false}>
              {visibleActivities.length === 0 ? (
                <EmptyPagePlaceholder title="No activities" subtext="Tap the + button to create an activity" />
              ) : (
                <FlatList
                  data={visibleActivities}
                  onScroll={(event) => {
                    scrollY.set(event.nativeEvent.contentOffset.y);
                  }}
                  renderItem={({ item, index }) => (
                    <DraggableCard
                      draggedCardIx={draggedCardIx}
                      index={index}
                      itemKey={item.uuid}
                      moveActivity={(from: number, to: number) =>
                        moveActivityAction(visibleActivities[from].uuid, visibleActivities[to].uuid)
                      }
                      itemHeight={itemHeight}
                      numberOfItems={visibleActivities.length}
                      navigation={navigation}
                      selectedActivities={selectedActivities}
                      setSelectedActivities={setSelectedActivities}
                    />
                  )}
                  keyExtractor={(item) => item.uuid}
                  contentContainerStyle={styles.listContainer}
                  ListFooterComponent={() => <Inset type="bottom" />}
                />
              )}
            </View>
          );
        })}
        <View key="new-last" collapsable={false}>
          <EmptyPagePlaceholder title="No activities" subtext="Tap the + button to create an activity" />
        </View>
      </PagerView>
      <SmallDialog
        visible={activityTabDialogVisible}
        onDismiss={() => setActivityTabDialogVisible(false)}
        theme={theme}
      >
        <TextField
          label="Tab Name"
          defaultValue={activityTabDialogNameInput}
          onChangeText={setActivityTabDialogNameInput}
        />
        <SmallDialog.Actions>
          <ButtonRow>
            <CloseButton onPress={() => setActivityTabDialogVisible(false)} color={theme.onSurface} />
            <CheckButton
              onPress={() => {
                if (currentTab !== undefined) {
                  setTabName(currentTab.uuid, activityTabDialogNameInput);
                }
                setActivityTabDialogVisible(false);
              }}
              color={theme.onSurface}
            />
          </ButtonRow>
        </SmallDialog.Actions>
      </SmallDialog>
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
