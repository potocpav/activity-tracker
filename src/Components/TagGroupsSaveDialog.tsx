import React from "react";
import { ScrollView, Text, View } from "react-native";
import SmallDialog from "./SmallDialog";
import { Button } from "./Element";
import { TagConflict } from "../Model/Tags";
import { Theme } from "../Model/Theme";

/**
 * What saving edited tag groups will do to existing data: points that carry several tags
 * of one group keep only the leftmost, and filters on changed groups lose their tag
 * conditions. Each conflict can be opened in the data list.
 */
const TagGroupsSaveDialog = ({
  visible,
  conflicts,
  clearedFilters,
  onShow,
  onCancel,
  onSave,
  theme,
}: {
  visible: boolean;
  conflicts: TagConflict[];
  clearedFilters: string[];
  onShow: (conflict: TagConflict) => void;
  onCancel: () => void;
  onSave: () => void;
  theme: Theme;
}) => (
  <SmallDialog visible={visible} onDismiss={onCancel} theme={theme}>
    <ScrollView style={{ maxHeight: 400 }}>
      <View style={{ gap: 12 }}>
        {conflicts.length > 0 && (
          <View style={{ gap: 4 }}>
            <Text style={{ color: theme.onSurface, fontSize: 16 }}>Grouped tags appear together</Text>
            <Text style={{ color: theme.onSurfaceVariant, fontSize: 12 }}>
              Each point will keep only its leftmost tag of each group.
            </Text>
            {conflicts.map((conflict) => (
              <View
                key={`${conflict.groupUuid}:${conflict.tags.join("+")}`}
                style={{ flexDirection: "row", alignItems: "center", gap: 6 }}
              >
                <Text style={{ color: theme.onSurface }}>•</Text>
                <Text style={{ flex: 1, color: theme.onSurface }}>
                  {conflict.tags.join(" + ")} — {conflict.count} {conflict.count === 1 ? "point" : "points"}
                </Text>
                {/* Flat, so the rows sit as close as the filter lines below */}
                <Button onPress={() => onShow(conflict)} style={{ paddingVertical: 0 }}>
                  <Text style={{ color: theme.primary }}>Show</Text>
                </Button>
              </View>
            ))}
          </View>
        )}
        {clearedFilters.length > 0 && (
          <View style={{ gap: 4 }}>
            <Text style={{ color: theme.onSurface, fontSize: 16 }}>Some filters will lose their tag conditions</Text>
            <Text style={{ color: theme.onSurfaceVariant, fontSize: 12 }}>
              Reason: tag groups have changed.
            </Text>
            {clearedFilters.map((label, i) => (
              <View key={i} style={{ flexDirection: "row", gap: 6 }}>
                <Text style={{ color: theme.onSurface }}>•</Text>
                <Text style={{ flex: 1, color: theme.onSurface }}>{label}</Text>
              </View>
            ))}
          </View>
        )}
      </View>
    </ScrollView>
    <SmallDialog.Actions>
      <Button onPress={onCancel}>
        <Text style={{ color: theme.onSurface }}>Cancel</Text>
      </Button>
      <Button onPress={onSave}>
        <Text style={{ color: theme.primary }}>Save</Text>
      </Button>
    </SmallDialog.Actions>
  </SmallDialog>
);

export default TagGroupsSaveDialog;
