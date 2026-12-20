import React, { useEffect, useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useAppTheme } from "../Model/Theme";

/**
 * Tabs side by side, scrolling sideways, the current one underlined. With `onEdit`, a
 * button after them (and a long press on a tab) opens "Edit tabs". `badges` adds a short
 * note after a tab's name, such as how many of its activities are chosen.
 */
const TabStrip = ({
  tabs,
  currentTabUuid,
  onSelect,
  onEdit,
  badges,
}: {
  tabs: { uuid: string; name: string }[];
  currentTabUuid: string;
  onSelect: (tabUuid: string) => void;
  onEdit?: () => void;
  badges?: Record<string, string>;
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
          const badge = badges?.[tab.uuid];
          return (
            <Pressable
              key={tab.uuid}
              onPress={() => onSelect(tab.uuid)}
              onLongPress={onEdit}
              onLayout={(event) => {
                tabX.current[tab.uuid] = event.nativeEvent.layout.x;
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: current }}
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
                {badge !== undefined && <Text style={{ fontSize: 13, fontWeight: "400" }}> {badge}</Text>}
              </Text>
            </Pressable>
          );
        })}
        {onEdit !== undefined && (
          <Pressable
            onPress={onEdit}
            android_ripple={{ color: theme.elevation3, borderless: true }}
            style={{ paddingHorizontal: 14, justifyContent: "center" }}
            accessibilityLabel="Edit tabs"
          >
            <MaterialCommunityIcons name="dots-horizontal" size={20} color={theme.onSurfaceVariant} />
          </Pressable>
        )}
      </ScrollView>
    </View>
  );
};

export default TabStrip;
