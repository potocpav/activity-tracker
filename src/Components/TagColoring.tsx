import React from "react";
import { Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import Menu from "./Menu";
import { Button } from "./Element";
import { TagGroup, TagName } from "../Model/StoreTypes";
import { Theme } from "../Model/Theme";

/** The color of a tag's part of a day or bar; points without a tag of the group are gray */
export const shareColor = (tag: TagName | null, group: TagGroup, palette: string[], theme: Theme): string => {
  if (tag === null) return noneColor(theme);
  const found = group.tags.find((t) => t.name === tag);
  return found === undefined ? noneColor(theme) : palette[found.color];
};

/** Solid, so it is told apart from the faded gray of days without data */
export const noneColor = (theme: Theme): string => theme.onSurfaceVariant;

/**
 * The palette that picks the tag group a graph or calendar is colored by, or none. In
 * the activity's color while coloring is on, like the filter funnel.
 */
export const ColoringButton = ({
  groups,
  colorGroup,
  onChange,
  theme,
}: {
  groups: TagGroup[];
  colorGroup: string | null;
  onChange: (colorGroup: string | null) => void;
  theme: Theme;
}) => {
  const [visible, setVisible] = React.useState(false);
  const active = colorGroup !== null && groups.some((group) => group.uuid === colorGroup);
  const choose = (uuid: string | null) => {
    setVisible(false);
    onChange(uuid);
  };
  return (
    <Menu
      visible={visible}
      onDismiss={() => setVisible(false)}
      anchor={
        <Button onPress={() => setVisible(true)}>
          <MaterialCommunityIcons
            name={active ? "palette" : "palette-outline"}
            size={20}
            color={active ? theme.primary : theme.onSurfaceVariant}
          />
        </Button>
      }
    >
      <Menu.Item onPress={() => choose(null)} title="No coloring" trailingIcon={active ? undefined : "check"} />
      {groups.map((group) => (
        <Menu.Item
          key={group.uuid}
          onPress={() => choose(group.uuid)}
          title={group.tags.map((tag) => tag.name).join(" | ")}
          trailingIcon={group.uuid === colorGroup ? "check" : undefined}
        />
      ))}
    </Menu>
  );
};

/** Which color is which tag, under a colored graph or calendar */
export const ColorLegend = ({ group, palette, theme }: { group: TagGroup; palette: string[]; theme: Theme }) => (
  <View
    style={{
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      columnGap: 12,
      rowGap: 4,
      paddingHorizontal: 16,
      paddingVertical: 4,
    }}
  >
    {[...group.tags.map((tag) => tag.name), null].map((tag) => (
      <View key={tag ?? "\u0000none"} style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
        <View
          style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: shareColor(tag, group, palette, theme) }}
        />
        <Text style={{ color: theme.onSurfaceVariant, fontSize: 12 }}>{tag ?? "None"}</Text>
      </View>
    ))}
  </View>
);
