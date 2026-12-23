import React, { useLayoutEffect, useMemo, useState } from "react";
import { Alert, FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useSharedValue } from "react-native-reanimated";
import { GestureDetector } from "react-native-gesture-handler";
import useStore from "../Model/Store";
import { ActivityTab, ActivityType } from "../Model/StoreTypes";
import { Theme, useAppTheme } from "../Model/Theme";
import { SystemBars } from "../Components/SystemBars";
import { Button, PlusIconButton } from "../Components/Element";
import DraggableItem, { DragState } from "../Components/DraggableItem";
import NameDialog from "../Components/NameDialog";
import Inset from "../Components/SafeAreaInset";
import { authenticate } from "../Model/useAuthenticated";

/** Adds, renames, reorders and deletes the tabs of the Activities screen. */
const EditTabs = ({ navigation }: { navigation: any }) => {
  const theme = useAppTheme();
  const dimensions = useWindowDimensions();
  const styles = getStyles(theme);
  const tabs: ActivityTab[] = useStore((state: any) => state.tabs);
  const activities: Record<string, ActivityType> = useStore((state: any) => state.activities);
  const addTab = useStore((state: any) => state.addTab);
  const setTabName = useStore((state: any) => state.setTabName);
  const moveTab = useStore((state: any) => state.moveTab);
  const deleteTab = useStore((state: any) => state.deleteTab);
  const dismissHint = useStore((state: any) => state.dismissHint);

  // Which dialog is open: a new tab's, or renaming an existing one
  const [dialog, setDialog] = useState<{ type: "new" } | { type: "rename"; tab: ActivityTab } | null>(null);

  const tabActivities = useMemo(() => {
    const byTab: Record<string, ActivityType[]> = {};
    for (const activity of Object.values(activities)) {
      byTab[activity.tabUuid] = [...(byTab[activity.tabUuid] ?? []), activity];
    }
    return byTab;
  }, [activities]);

  React.useEffect(() => {
    navigation.setOptions({
      headerRight: () => <PlusIconButton onPress={() => setDialog({ type: "new" })} color={theme.onSurface} />,
    });
  }, [navigation, theme]);

  const confirmDelete = async (tab: ActivityTab) => {
    const inTab = tabActivities[tab.uuid] ?? [];
    if (inTab.length === 0) {
      deleteTab(tab.uuid);
      return;
    }
    // Locked activities may be hidden, so deleting them needs the same unlock as seeing them
    if (inTab.some((activity) => activity.locked) && !(await authenticate())) {
      return;
    }
    const count = inTab.length === 1 ? "its activity" : `its ${inTab.length} activities`;
    Alert.alert(
      `Delete "${tab.name}"`,
      `The tab and ${count}, with all their data, will be deleted:\n\n` +
        inTab.map((activity) => activity.name).join("\n") +
        "\n\nThis cannot be undone.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => deleteTab(tab.uuid) },
      ],
    );
  };

  const dragState = useSharedValue<DragState | null>(null);
  const itemHeight = 56 * dimensions.fontScale;
  // Once the reordered list is committed, end the drop (see `DraggableItem`)
  useLayoutEffect(() => {
    dragState.set(null);
  }, [tabs, dragState]);

  return (
    <SafeAreaView style={styles.container} edges={["left", "right"]}>
      <SystemBars style={theme.variant == "light" ? "dark" : "light"} />
      <FlatList
        data={tabs}
        keyExtractor={(tab) => tab.uuid}
        ListHeaderComponent={<Text style={styles.help}>Tap a tab to rename it. Drag the handle to reorder.</Text>}
        renderItem={({ item: tab, index }) => {
          const count = tabActivities[tab.uuid]?.length ?? 0;
          return (
            <DraggableItem
              dragState={dragState}
              index={index}
              itemKey={tab.uuid}
              itemHeight={itemHeight}
              numberOfItems={tabs.length}
              onMove={(from, to) => moveTab(tabs[from].uuid, tabs[to].uuid)}
              handle
            >
              {(dragGesture) => (
                <Pressable
                  style={styles.row}
                  android_ripple={{ color: theme.elevation3 }}
                  onPress={() => setDialog({ type: "rename", tab })}
                >
                  {/* The drag starts here at once; the rest of the row renames the tab */}
                  <GestureDetector gesture={dragGesture}>
                    <View style={styles.handle} collapsable={false}>
                      <MaterialCommunityIcons name="drag" size={24} color={theme.onSurfaceVariant} />
                    </View>
                  </GestureDetector>
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={styles.name}>
                      {tab.name}
                    </Text>
                    <Text style={styles.count}>{count === 1 ? "1 activity" : `${count} activities`}</Text>
                  </View>
                  {tabs.length > 1 && (
                    <Button onPress={() => confirmDelete(tab)}>
                      <MaterialCommunityIcons name="delete-outline" size={24} color={theme.onSurfaceVariant} />
                    </Button>
                  )}
                </Pressable>
              )}
            </DraggableItem>
          );
        }}
        ListFooterComponent={() => <Inset type="bottom" />}
      />
      <NameDialog
        visible={dialog !== null}
        title={dialog?.type === "rename" ? "Rename tab" : "New tab"}
        initialName={dialog?.type === "rename" ? dialog.tab.name : ""}
        onDismiss={() => setDialog(null)}
        onSave={(name) => {
          if (dialog?.type === "rename") {
            setTabName(dialog.tab.uuid, name);
          } else {
            addTab(name);
            dismissHint("group_tabs");
          }
          setDialog(null);
        }}
      />
    </SafeAreaView>
  );
};

const getStyles = (theme: Theme) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.background,
    },
    help: {
      color: theme.onSurfaceVariant,
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    row: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingLeft: 12,
      paddingRight: 4,
      backgroundColor: theme.background,
    },
    // The full height of the row, from its edge, for an easy grab
    handle: {
      alignSelf: "stretch",
      justifyContent: "center",
      marginLeft: -12,
      paddingLeft: 12,
      paddingRight: 8,
      marginRight: -8,
    },
    name: {
      color: theme.onSurface,
      fontSize: 16,
    },
    count: {
      color: theme.onSurfaceVariant,
      fontSize: 13,
    },
  });

export default EditTabs;
