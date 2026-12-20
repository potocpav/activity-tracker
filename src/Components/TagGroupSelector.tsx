import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { TagFilter, TagGroup, TagName } from "../Model/StoreTypes";
import { Theme } from "../Model/Theme";
import { toggleMulti, toggleSingle } from "../Model/Tags";

type Segment = { key: string; label: string; color: string; selected: boolean; onPress: () => void };

/**
 * One group: its segments merged into one outlined box. A group too wide for the screen
 * wraps onto more lines, each stretched to the full width, with lines between them too.
 */
const GroupRow = ({ segments, theme }: { segments: Segment[]; theme: Theme }) => (
  <View style={[styles.group, { borderColor: theme.outline }]}>
    {/* Every segment draws its right and bottom divider; the inner box reaches under the
        outline on those sides, so the dividers along the edges fall on the outline */}
    <View style={styles.segments}>
      {segments.map((segment) => (
        <Pressable
          key={segment.key}
          onPress={segment.onPress}
          accessibilityRole="button"
          accessibilityState={{ selected: segment.selected }}
          android_ripple={{ foreground: true, color: theme.elevation3 }}
          style={[
            styles.segment,
            {
              backgroundColor: segment.selected ? segment.color : theme.surface,
              borderColor: theme.outline,
            },
          ]}
        >
          <Text style={[styles.label, { color: segment.selected ? theme.surface : segment.color }]}>
            {segment.label}
          </Text>
        </Pressable>
      ))}
    </View>
  </View>
);

type Props = {
  groups: TagGroup[];
  palette: string[];
  theme: Theme;
  justifyContent?: "flex-start" | "center" | "flex-end";
} & (
  | {
      // A data point's tags: at most one per group, tapping the selected one clears it
      mode: "single";
      selected: TagName[];
      onChange: (selected: TagName[]) => void;
    }
  | {
      // A filter: tags toggle on their own, and a trailing "None" excludes them
      mode: "multi";
      filters: TagFilter[];
      onChange: (filters: TagFilter[]) => void;
    }
);

/** Tag groups as rows of segmented buttons, for picking a point's tags or a filter's */
const TagGroupSelector = (props: Props) => {
  const { groups, palette, theme, justifyContent = "flex-start" } = props;
  if (groups.length === 0) {
    return null;
  }
  return (
    <View style={[styles.row, { justifyContent }]}>
      {groups.map((group) => {
        let segments: Segment[];
        if (props.mode === "single") {
          segments = group.tags.map((tag) => ({
            key: tag.uuid,
            label: tag.name,
            color: palette[tag.color],
            selected: props.selected.includes(tag.name),
            onPress: () => props.onChange(toggleSingle(props.selected, group, tag.name)),
          }));
        } else {
          const allowed = props.filters.find((f) => f.groupUuid === group.uuid)?.tags ?? [];
          segments = [
            ...group.tags.map((tag) => ({
              key: tag.uuid,
              label: tag.name,
              color: palette[tag.color],
              selected: allowed.includes(tag.name),
              onPress: () => props.onChange(toggleMulti(props.filters, group.uuid, tag.name)),
            })),
            {
              key: "none",
              // For a single tag, "None" reads as its negation
              label: group.tags.length === 1 ? "Not" : "None",
              color: theme.onSurfaceVariant,
              selected: allowed.includes(null),
              onPress: () => props.onChange(toggleMulti(props.filters, group.uuid, null)),
            },
          ];
        }
        return <GroupRow key={group.uuid} segments={segments} theme={theme} />;
      })}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  group: {
    borderWidth: 1,
    borderRadius: 8,
    overflow: "hidden",
  },
  segments: {
    flexDirection: "row",
    flexWrap: "wrap",
    marginRight: -1,
    marginBottom: -1,
  },
  segment: {
    // Wrapped lines fill the width
    flexGrow: 1,
    minHeight: 32,
    paddingHorizontal: 12,
    alignItems: "center",
    justifyContent: "center",
    borderRightWidth: 1,
    borderBottomWidth: 1,
  },
  label: {
    fontWeight: "500",
  },
});

export default TagGroupSelector;
