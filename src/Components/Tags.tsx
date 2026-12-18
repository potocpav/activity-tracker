import { Tag, TagGroup } from "../Model/StoreTypes";
import { View, Text, StyleSheet } from "react-native";

// TODO: make into a component
export const RenderTags = ({ tags, theme, palette }: { tags: Tag[]; theme: any; palette: string[] }) => {
  if (tags.length === 0) return null;
  return (
    <View style={styles.tagsContainer}>
      {tags.map((tag, index) => (
        <View key={index} style={[styles.tag, { backgroundColor: palette[tag.color], borderColor: theme.surface }]}>
          <Text style={[styles.tagText, { color: theme.surface }]}>{tag.name}</Text>
        </View>
      ))}
    </View>
  );
};

/** One group's tags as a single segmented badge */
const RenderTagGroup = ({ tags, theme, palette }: { tags: Tag[]; theme: any; palette: string[] }) => (
  <View style={{ flexDirection: "row" }}>
    {tags.map((tag, index) => (
      <View
        key={tag.uuid}
        style={[
          styles.tag,
          {
            backgroundColor: palette[tag.color],
            borderColor: theme.surface,
            // Square inside the badge, and one divider between segments
            borderTopLeftRadius: index === 0 ? 12 : 0,
            borderBottomLeftRadius: index === 0 ? 12 : 0,
            borderTopRightRadius: index === tags.length - 1 ? 12 : 0,
            borderBottomRightRadius: index === tags.length - 1 ? 12 : 0,
            borderLeftWidth: index === 0 ? 1 : 0,
          },
        ]}
      >
        <Text style={[styles.tagText, { color: theme.surface }]}>{tag.name}</Text>
      </View>
    ))}
  </View>
);

/** An activity's tags, a segmented badge per group */
export const RenderTagGroups = ({ groups, theme, palette }: { groups: TagGroup[]; theme: any; palette: string[] }) => (
  <View style={styles.tagsContainer}>
    {groups.map((group) => (
      <RenderTagGroup key={group.uuid} tags={group.tags} theme={theme} palette={palette} />
    ))}
  </View>
);

const styles = StyleSheet.create({
  tagsContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 4,
  },
  tag: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  tagText: {
    fontSize: 12,
    fontWeight: "500",
  },
});
