import React, { useMemo, useState } from "react";
import { Alert, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Animated, { useAnimatedRef } from "react-native-reanimated";
import Sortable from "react-native-sortables";
import useStore from "../Model/Store";
import { ActivityTab, ActivityType } from "../Model/StoreTypes";
import { Theme, useAppTheme } from "../Model/Theme";
import { SystemBars } from "../Components/SystemBars";
import { Button, PlusIconButton } from "../Components/Element";
import TabDialog, { tabLayouts } from "../Components/TabDialog";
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
  const setTabLayout = useStore((state: any) => state.setTabLayout);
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

  const itemHeight = 56 * dimensions.fontScale;
  // Scrolled by the drag near its edges
  const scrollRef = useAnimatedRef<Animated.ScrollView>();

  const renderTab = ({ item: tab }: { item: ActivityTab }) => {
    const count = tabActivities[tab.uuid]?.length ?? 0;
    return (
      <Pressable
        style={[styles.row, { minHeight: itemHeight }]}
        android_ripple={{ color: theme.elevation3 }}
        onPress={() => setDialog({ type: "rename", tab })}
      >
        {/* The drag starts here at once; the rest of the row renames the tab */}
        <Sortable.Handle style={styles.handle}>
          <MaterialCommunityIcons name="drag" size={24} color={theme.onSurfaceVariant} />
        </Sortable.Handle>
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={styles.name}>
            {tab.name}
          </Text>
          <Text style={styles.count}>{count === 1 ? "1 activity" : `${count} activities`}</Text>
        </View>
        {/* The tab's layout: tapping switches between list and tiles (the dialog sets it too) */}
        <Button onPress={() => setTabLayout(tab.uuid, tab.layout === "tiles" ? "list" : "tiles")}>
          <MaterialCommunityIcons
            name={tabLayouts.find((option) => option.layout === tab.layout)?.icon ?? "view-agenda-outline"}
            size={24}
            color={theme.onSurfaceVariant}
            accessibilityLabel={
              tab.layout === "tiles" ? "Tiles layout, switch to list" : "List layout, switch to tiles"
            }
          />
        </Button>
        {tabs.length > 1 && (
          <Button onPress={() => confirmDelete(tab)}>
            <MaterialCommunityIcons name="delete-outline" size={24} color={theme.onSurfaceVariant} />
          </Button>
        )}
      </Pressable>
    );
  };

  return (
    <SafeAreaView style={styles.container} edges={["left", "right"]}>
      <SystemBars style={theme.variant == "light" ? "dark" : "light"} />
      <Animated.ScrollView ref={scrollRef}>
        <Text style={styles.help}>
          Tap a tab to rename it. Tap the layout icon to switch between a list and tiles. Drag the handle to reorder.
        </Text>
        <Sortable.Grid
          columns={1}
          data={tabs}
          keyExtractor={(tab) => tab.uuid}
          renderItem={renderTab}
          customHandle
          dragActivationDelay={0}
          activeItemScale={1}
          inactiveItemOpacity={1}
          scrollableRef={scrollRef}
          onDragEnd={({ fromIndex, toIndex }) => {
            if (fromIndex !== toIndex) moveTab(tabs[fromIndex].uuid, tabs[toIndex].uuid);
          }}
        />
        <Inset type="bottom" />
      </Animated.ScrollView>
      <TabDialog
        visible={dialog !== null}
        title={dialog?.type === "rename" ? "Edit tab" : "New tab"}
        initialName={dialog?.type === "rename" ? dialog.tab.name : ""}
        initialLayout={dialog?.type === "rename" ? dialog.tab.layout : "list"}
        onDismiss={() => setDialog(null)}
        onSave={(name, layout) => {
          if (dialog?.type === "rename") {
            setTabName(dialog.tab.uuid, name);
            setTabLayout(dialog.tab.uuid, layout);
          } else {
            addTab(name, layout);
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
