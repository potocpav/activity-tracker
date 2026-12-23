import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import SmallDialog from "./SmallDialog";
import TextField from "./TextField";
import { ButtonRow, CheckButton, CloseButton } from "./Element";
import { useAppTheme, withAlpha } from "../Model/Theme";
import { TabLayout } from "../Model/StoreTypes";

/** Each layout's icon and name, as the tab dialog and Edit Tabs show them */
export const tabLayouts: { layout: TabLayout; icon: "view-agenda-outline" | "view-grid-outline"; label: string }[] = [
  { layout: "list", icon: "view-agenda-outline", label: "List" },
  { layout: "tiles", icon: "view-grid-outline", label: "Tiles" },
];

/** A dialog for a tab's name and layout. Saving an empty name is not offered. */
const TabDialog = ({
  visible,
  title,
  initialName,
  initialLayout,
  onDismiss,
  onSave,
}: {
  visible: boolean;
  title: string;
  initialName: string;
  initialLayout: TabLayout;
  onDismiss: () => void;
  onSave: (name: string, layout: TabLayout) => void;
}) => {
  const theme = useAppTheme();
  const [name, setName] = useState(initialName);
  const [layout, setLayout] = useState<TabLayout>(initialLayout);
  useEffect(() => {
    if (visible) {
      setName(initialName);
      setLayout(initialLayout);
    }
  }, [visible, initialName, initialLayout]);
  const trimmed = name.trim();

  return (
    <SmallDialog visible={visible} onDismiss={onDismiss} theme={theme}>
      <Text style={{ color: theme.onSurface, fontSize: 20, marginBottom: 16 }}>{title}</Text>
      <TextField label="Name" defaultValue={initialName} onChangeText={setName} autoFocus selectTextOnFocus />
      <Text style={{ color: theme.onSurfaceVariant, fontSize: 14, marginTop: 16, marginBottom: 8 }}>Layout</Text>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {tabLayouts.map((option) => {
          const selected = option.layout === layout;
          return (
            <Pressable
              key={option.layout}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              onPress={() => setLayout(option.layout)}
              android_ripple={{ color: theme.elevation3, foreground: true }}
              style={{
                flex: 1,
                alignItems: "center",
                gap: 6,
                paddingVertical: 14,
                borderRadius: 12,
                overflow: "hidden",
                borderWidth: selected ? 2 : 1,
                borderColor: selected ? theme.primary : theme.outlineVariant,
                backgroundColor: selected ? withAlpha(theme.primary, 0.12) : "transparent",
              }}
            >
              <MaterialCommunityIcons
                name={option.icon}
                size={28}
                color={selected ? theme.primary : theme.onSurfaceVariant}
              />
              <Text style={{ color: selected ? theme.primary : theme.onSurface, fontSize: 14, fontWeight: "500" }}>
                {option.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <SmallDialog.Actions>
        <ButtonRow>
          <CloseButton onPress={onDismiss} color={theme.onSurface} />
          <CheckButton
            onPress={() => {
              if (trimmed !== "") {
                onSave(trimmed, layout);
              }
            }}
            color={trimmed === "" ? theme.outline : theme.onSurface}
          />
        </ButtonRow>
      </SmallDialog.Actions>
    </SmallDialog>
  );
};

export default TabDialog;
