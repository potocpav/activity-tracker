import React from "react";
import { Pressable, Text, View } from "react-native";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useShallow } from "zustand/react/shallow";
import { ActivityType } from "../Model/StoreTypes";
import { Theme } from "../Model/Theme";
import { EditDraft, activityDrafts, describeDraft, reopenInputData } from "../Model/EditDraft";
import useEditDraftStore from "../Model/EditDraftStore";
import { CloseButton } from "./Element";

/**
 * The activity's unsaved data point drafts, newest first: each can be opened again or
 * thrown away. Drafts only come from an editor left without saving or discarding, such
 * as the app being killed, so there are seldom any.
 */
const DraftNotes = ({ activity, navigation, theme }: { activity: ActivityType; navigation: any; theme: Theme }) => {
  const drafts = useEditDraftStore(useShallow((state) => activityDrafts(state.drafts, activity.uuid)));
  const clearDraft = useEditDraftStore((state) => state.clearDraft);
  if (drafts.length === 0) return null;

  const open = (draft: EditDraft) =>
    navigation.navigate("EditDataPoint", {
      activityUuid: activity.uuid,
      inputData: reopenInputData(draft, activity.dataPoints),
      draftKey: draft.key,
    });

  return (
    <View style={{ marginHorizontal: 10, marginTop: 10, gap: 6 }}>
      {drafts.map((draft) => (
        <View
          key={draft.key}
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingLeft: 12,
            borderRadius: 12,
            backgroundColor: theme.elevation2,
            borderWidth: theme.black ? 1 : 0,
            borderColor: theme.outlineVariant,
          }}
        >
          <MaterialCommunityIcons name="file-document-edit-outline" size={20} color={theme.onSurfaceVariant} />
          <View style={{ flex: 1, paddingVertical: 8 }}>
            <Text style={{ color: theme.onSurface, fontSize: 14 }}>Unsaved data point</Text>
            <Text style={{ color: theme.onSurfaceVariant, fontSize: 12 }} numberOfLines={2}>
              {describeDraft(draft)}
            </Text>
          </View>
          <Pressable
            onPress={() => open(draft)}
            accessibilityRole="button"
            android_ripple={{ foreground: true, color: theme.elevation3 }}
            style={{ paddingHorizontal: 10, paddingVertical: 12 }}
          >
            <Text style={{ color: theme.primary, fontWeight: "500" }}>Open</Text>
          </Pressable>
          <CloseButton onPress={() => clearDraft(draft.key)} color={theme.onSurfaceVariant} />
        </View>
      ))}
    </View>
  );
};

export default DraftNotes;
